"""Train the Faritany policy/value net on self-play positions.

    # data (CPU, parallel):  faritany-engine selfplay 13 13 400 6000 1 data13.txt 4
    python3 engine/nn/train_net.py --data data13.txt data20.txt --out net.bin \
        [--filters 32 --blocks 4 --epochs 20 --batch 128 --device cuda]

Fully convolutional, so one net plays every board size. Inputs (7 planes, the
player to move is "own"): own live dots, enemy live dots, free points, territory
captured by own side, territory captured by the enemy, the previous move, ones
(so the zero padding shows the edge). Outputs: a logit per point (policy: the
search's visit counts) and one value in -1..1 for the player to move (target
0.5 * result + 0.5 * tanh(margin / 10)). Batch norm is folded into the convolutions
on export (`export`), giving the plain file that `src/nn.rs` reads.
"""
import argparse, struct, math, random
import numpy as np
import torch, torch.nn as nn, torch.nn.functional as F

PLANES = 7
VALUE_CH, VALUE_HID = 8, 32
MAGIC = b"FNN1"


def planes(w, h, turn, last, dots, terr):
    d = np.frombuffer(dots.encode(), dtype=np.uint8).reshape(h, w) - 48
    t = np.frombuffer(terr.encode(), dtype=np.uint8).reshape(h, w) - 48
    me, foe = turn, 3 - turn
    x = np.zeros((PLANES, h, w), dtype=np.float32)
    x[0] = (d == me) & (t == 0)
    x[1] = (d == foe) & (t == 0)
    x[2] = (d == 0) & (t == 0)
    x[3] = t == me
    x[4] = t == foe
    if last >= 0:
        x[5, last // w, last % w] = 1
    x[6] = 1
    return x


class Block(nn.Module):
    def __init__(self, f):
        super().__init__()
        self.c1 = nn.Conv2d(f, f, 3, padding=1, bias=False); self.b1 = nn.BatchNorm2d(f)
        self.c2 = nn.Conv2d(f, f, 3, padding=1, bias=False); self.b2 = nn.BatchNorm2d(f)

    def forward(self, x):
        y = F.relu(self.b1(self.c1(x)))
        return F.relu(x + self.b2(self.c2(y)))


class Net(nn.Module):
    def __init__(self, f=32, blocks=4):
        super().__init__()
        self.f, self.nb = f, blocks
        self.cin = nn.Conv2d(PLANES, f, 3, padding=1, bias=False); self.bin = nn.BatchNorm2d(f)
        self.blocks = nn.ModuleList([Block(f) for _ in range(blocks)])
        self.pol = nn.Conv2d(f, 1, 1)
        self.vc = nn.Conv2d(f, VALUE_CH, 1)
        self.fc1 = nn.Linear(2 * VALUE_CH, VALUE_HID)
        self.fc2 = nn.Linear(VALUE_HID, 1)

    def forward(self, x):
        x = F.relu(self.bin(self.cin(x)))
        for b in self.blocks:
            x = b(x)
        p = self.pol(x).flatten(1)
        v = F.relu(self.vc(x))
        v = torch.cat([v.mean((2, 3)), v.amax((2, 3))], 1)
        v = torch.tanh(self.fc2(F.relu(self.fc1(v)))).squeeze(1)
        return p, v


def fold(conv, bn):
    w = conv.weight.detach().clone()
    b = conv.bias.detach().clone() if conv.bias is not None else torch.zeros(w.shape[0])
    if bn is not None:
        s = bn.weight.detach() / torch.sqrt(bn.running_var + bn.eps)
        w = w * s.view(-1, 1, 1, 1)
        b = bn.bias.detach() + (b - bn.running_mean) * s
    return w, b


def export(net, path):
    """File: FNN1, u32 planes, filters, blocks, value channels, value hidden;
    then f32 LE tensors: in conv (w[F][C][3][3], b), per block conv1, conv2,
    policy 1x1 (w[F], b), value 1x1 (w[V][F], b[V]), fc1 (w[H][2V], b), fc2 (w[H], b)."""
    net.eval()
    out = [MAGIC, struct.pack("<5I", PLANES, net.f, net.nb, VALUE_CH, VALUE_HID)]
    def put(*ts):
        for t in ts:
            out.append(t.detach().cpu().numpy().astype("<f4").tobytes())
    put(*fold(net.cin, net.bin))
    for b in net.blocks:
        put(*fold(b.c1, b.b1)); put(*fold(b.c2, b.b2))
    put(net.pol.weight.reshape(-1), net.pol.bias)
    put(net.vc.weight.reshape(VALUE_CH, -1), net.vc.bias)
    put(net.fc1.weight, net.fc1.bias)
    put(net.fc2.weight.reshape(-1), net.fc2.bias)
    open(path, "wb").write(b"".join(out))


def load(paths, teacher=False):
    groups = {}
    for p in paths:
        for line in open(p):
            t = line.split()
            w, h, turn, last = map(int, t[:4])
            pol = np.zeros(w * h, dtype=np.float32)
            if len(t) > 7:
                for kv in t[7].split(","):
                    a, b = kv.split(":")
                    pol[int(a)] = float(b)
            if pol.sum() == 0:
                continue
            pol /= pol.sum()
            if teacher:  # label.py: the teacher net's value for the player to move
                v = float(t[4])
            else:        # selfplay: final Blue-minus-Red score
                diff = int(t[4])
                d = diff if turn == 1 else -diff
                z = 1.0 if d > 0 else (-1.0 if d < 0 else 0.0)
                v = 0.5 * z + 0.5 * math.tanh(d / 10.0)
            groups.setdefault((w, h), []).append((planes(w, h, turn, last, t[5], t[6]), pol, v))
    return groups


def batches(groups, bs, rng):
    items = []
    for (w, h), g in groups.items():
        idx = list(range(len(g))); rng.shuffle(idx)
        for k in range(0, len(idx), bs):
            items.append((w, h, [g[i] for i in idx[k:k + bs]]))
    rng.shuffle(items)
    for w, h, chunk in items:
        x = torch.tensor(np.stack([c[0] for c in chunk]))
        p = torch.tensor(np.stack([c[1] for c in chunk]))
        v = torch.tensor([c[2] for c in chunk], dtype=torch.float32)
        yield x, p, v


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", nargs="+", required=True)
    ap.add_argument("--out", default="net.bin")
    ap.add_argument("--filters", type=int, default=32)
    ap.add_argument("--blocks", type=int, default=4)
    ap.add_argument("--epochs", type=int, default=20)
    ap.add_argument("--batch", type=int, default=128)
    ap.add_argument("--lr", type=float, default=2e-3)
    ap.add_argument("--teacher", action="store_true", help="data from label.py (teacher value)")
    ap.add_argument("--threads", type=int, default=4, help="CPU threads (laptop: keep low)")
    ap.add_argument("--amp", action="store_true", help="fp16 autocast on CUDA (about 2x faster)")
    ap.add_argument("--ckpt", default=None, help="checkpoint file: saved every epoch, resumed if it exists")
    ap.add_argument("--device", default="cuda" if torch.cuda.is_available() else "cpu")
    a = ap.parse_args()
    rng = random.Random(1)
    groups = load(a.data, a.teacher)
    # hold out a tenth for the report
    test = {k: v[::10] for k, v in groups.items()}
    train = {k: [x for i, x in enumerate(v) if i % 10] for k, v in groups.items()}
    print({k: len(v) for k, v in train.items()}, "positions for training")
    torch.set_num_threads(a.threads)
    net = Net(a.filters, a.blocks).to(a.device)
    opt = torch.optim.AdamW(net.parameters(), lr=a.lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, a.epochs)
    start = 0
    import os
    if a.ckpt and os.path.exists(a.ckpt):
        ck = torch.load(a.ckpt, map_location=a.device)
        net.load_state_dict(ck["net"]); opt.load_state_dict(ck["opt"]); sched.load_state_dict(ck["sched"])
        start = ck["epoch"]
        print("resumed from epoch", start, flush=True)
    scaler = torch.amp.GradScaler("cuda", enabled=a.amp and a.device.startswith("cuda"))
    for ep in range(start, a.epochs):
        net.train(); tl = n = 0
        for x, p, v in batches(train, a.batch, rng):
            x, p, v = x.to(a.device), p.to(a.device), v.to(a.device)
            with torch.autocast("cuda", dtype=torch.float16, enabled=scaler.is_enabled()):
                lp, pv = net(x)
            loss = -(p * F.log_softmax(lp.float(), 1)).sum(1).mean() + F.mse_loss(pv.float(), v)
            opt.zero_grad(); scaler.scale(loss).backward(); scaler.step(opt); scaler.update()
            tl += loss.item(); n += 1
        sched.step()
        net.eval(); el = [0, 0, 0]
        with torch.no_grad():
            for x, p, v in batches(test, 256, rng):
                x, p, v = x.to(a.device), p.to(a.device), v.to(a.device)
                lp, pv = net(x)
                el[0] += -(p * F.log_softmax(lp, 1)).sum(1).sum().item()
                el[1] += ((pv - v) ** 2).sum().item()
                el[2] += len(v)
        if a.ckpt:
            torch.save({"net": net.state_dict(), "opt": opt.state_dict(), "sched": sched.state_dict(), "epoch": ep + 1}, a.ckpt)
        print(f"epoch {ep + 1} train {tl / max(n, 1):.3f} test policy {el[0] / max(el[2], 1):.3f} value mse {el[1] / max(el[2], 1):.3f}", flush=True)
    export(net.cpu(), a.out)
    print("wrote", a.out)


if __name__ == "__main__":
    main()
