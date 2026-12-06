"""Train a small policy and value network on self-play positions.

    python3 engine/nn/train.py positions.jsonl model.pt [--epochs 12]

The network is fully convolutional, so it works on any board size. Policy: which
points the engine's search visited. Value: who won that game. One game in
twenty is held out, and every number reported is measured on those.
"""
import argparse
import json
import random

import numpy as np
import torch
import torch.nn.functional as F
from torch import nn

PLANES = 7
CHANNELS = 64  # default width and depth (--channels, --blocks)
BLOCKS = 6


def encode(rec):
    """Planes seen by the player to move."""
    w, h = rec["s"]
    dots = np.frombuffer(rec["d"].encode(), np.uint8) - 48
    terr = np.frombuffer(rec["t"].encode(), np.uint8) - 48
    me, them = rec["p"], 3 - rec["p"]
    x = np.zeros((PLANES, h * w), np.uint8)
    x[0] = (dots == me) & (terr == 0)
    x[1] = (dots == them) & (terr == 0)
    x[2] = terr == me
    x[3] = terr == them
    x[4] = (dots == 0) & (terr == 0)
    edge = np.zeros((h, w), np.uint8)
    edge[0, :] = edge[-1, :] = edge[:, 0] = edge[:, -1] = 1
    x[5] = edge.reshape(-1)
    if rec["l"] >= 0:
        x[6, rec["l"]] = 1
    return x.reshape(PLANES, h, w)


class Block(nn.Module):
    def __init__(self, c):
        super().__init__()
        self.a = nn.Conv2d(c, c, 3, padding=1, bias=False)
        self.an = nn.BatchNorm2d(c)
        self.b = nn.Conv2d(c, c, 3, padding=1, bias=False)
        self.bn = nn.BatchNorm2d(c)

    def forward(self, x):
        return F.relu(x + self.bn(self.b(F.relu(self.an(self.a(x))))))


class Net(nn.Module):
    def __init__(self, channels=CHANNELS, blocks=BLOCKS):
        super().__init__()
        self.stem = nn.Conv2d(PLANES, channels, 3, padding=1, bias=False)
        self.stem_n = nn.BatchNorm2d(channels)
        self.blocks = nn.Sequential(*[Block(channels) for _ in range(blocks)])
        self.policy = nn.Conv2d(channels, 1, 1)
        self.value = nn.Conv2d(channels, 8, 1)
        self.value_out = nn.Linear(8, 1)

    def forward(self, x):
        x = self.blocks(F.relu(self.stem_n(self.stem(x))))
        value = torch.tanh(self.value_out(F.relu(self.value(x)).mean((2, 3))))
        return self.policy(x).flatten(1), value.squeeze(1)


def load(path):
    sets = {"train": [], "test": []}
    with open(path) as f:
        for line in f:
            r = json.loads(line)
            sets["test" if r["g"] % 20 == 7 else "train"].append(r)
    out = {}
    for name, recs in sets.items():
        if not recs:
            raise SystemExit(f"no {name} positions: more games are needed")
        w, h = recs[0]["s"]
        recs = [r for r in recs if r["s"] == [w, h]]
        x = np.stack([encode(r) for r in recs])
        pi = np.zeros((len(recs), h * w), np.float32)
        for k, r in enumerate(recs):
            total = sum(n for _, n in r["v"])
            for i, n in r["v"]:
                pi[k, i] = n / total
        z = np.array([r["z"] for r in recs], np.float32)
        out[name] = tuple(torch.from_numpy(a) for a in (x, pi, z))
    return out


def symmetry(x, pi, k):
    """One of the board's turns and mirror images (square boards: all eight)."""
    n, h, w = x.shape[0], x.shape[2], x.shape[3]
    p = pi.view(n, h, w)
    if k & 1:
        x, p = x.flip(3), p.flip(2)
    if k & 2:
        x, p = x.flip(2), p.flip(1)
    if k & 4 and h == w:
        x, p = x.transpose(2, 3), p.transpose(1, 2)
    return x, p.reshape(n, -1)


def losses(net, x, pi, z):
    logits, value = net(x)
    legal = x[:, 4].flatten(1) > 0
    logits = logits.masked_fill(~legal, -1e4)
    policy = -(pi * F.log_softmax(logits, 1)).sum(1).mean()
    return policy, F.mse_loss(value, z), logits, value


@torch.no_grad()
def measure(net, data, device):
    net.eval()
    x, pi, z = data
    top1 = top5 = sign = decided = pl = vl = 0.0
    for s in range(0, len(x), 512):
        xb = x[s:s + 512].to(device).float()
        pb, zb = pi[s:s + 512].to(device), z[s:s + 512].to(device)
        policy, value_loss, logits, value = losses(net, xb, pb, zb)
        best = pb.argmax(1, keepdim=True)
        ranks = logits.topk(5, 1).indices
        top1 += (ranks[:, :1] == best).sum().item()
        top5 += (ranks == best).any(1).sum().item()
        sign += ((value.sign() == zb) & (zb != 0)).sum().item()
        decided += (zb != 0).sum().item()
        pl += policy.item() * len(xb)
        vl += value_loss.item() * len(xb)
    n = len(x)
    return {"policy_loss": pl / n, "value_loss": vl / n, "top1": top1 / n, "top5": top5 / n,
            "winner": sign / max(decided, 1)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("positions")
    ap.add_argument("model")
    ap.add_argument("--epochs", type=int, default=12)
    ap.add_argument("--batch", type=int, default=256)
    ap.add_argument("--channels", type=int, default=CHANNELS)
    ap.add_argument("--blocks", type=int, default=BLOCKS)
    args = ap.parse_args()
    torch.manual_seed(1)
    random.seed(1)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    data = load(args.positions)
    x, pi, z = data["train"]
    print(f"{len(x)} training and {len(data['test'][0])} held-out positions, on {device}", flush=True)
    net = Net(args.channels, args.blocks).to(device)
    steps = max(1, len(x) // args.batch)
    opt = torch.optim.AdamW(net.parameters(), lr=2e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 3e-3, total_steps=steps * args.epochs)
    for epoch in range(args.epochs):
        net.train()
        order = torch.randperm(len(x))
        for s in range(steps):
            take = order[s * args.batch:(s + 1) * args.batch]
            xb = x[take].to(device).float()
            xb, pb = symmetry(xb, pi[take].to(device), random.randrange(8))
            policy, value, _, _ = losses(net, xb, pb, z[take].to(device))
            opt.zero_grad()
            (policy + value).backward()
            opt.step()
            sched.step()
        m = measure(net, data["test"], device)
        print(f"epoch {epoch + 1}: " + " ".join(f"{k} {v:.3f}" for k, v in m.items()), flush=True)
        torch.save({"state": net.state_dict(), "channels": args.channels, "blocks": args.blocks}, args.model)


if __name__ == "__main__":
    main()
