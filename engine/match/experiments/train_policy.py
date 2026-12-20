"""Train the random-game policy (src/policy.rs) from `faritany-engine gen` records.

    python3 -I engine/match/train_policy.py OUT.bin gen1.txt gen2.txt ...

Softmax over the legal points within 2 of the previous move; score = offset
weight + 3x3 pattern weight (log weights). L2 on the weights, Adam, full batch.
Writes OUT.bin: 24 offset + 65536 pattern f32 (little endian).
"""
import sys
import numpy as np

OFFSETS, PATTERNS = 24, 65536


def load(paths):
    rows, offs, pats, chosen = [], [], [], []
    r = 0
    for p in paths:
        for line in open(p):
            t = line.split()
            c, n = int(t[0]), int(t[1])
            for k, tok in enumerate(t[2:2 + n]):
                o, q = tok.split(":")
                offs.append(int(o)); pats.append(int(q)); rows.append(r)
            chosen.append(len(offs) - n + c)
            r += 1
    return np.array(rows), np.array(offs), np.array(pats), np.array(chosen), r


def softmax_rows(z, rows, nrows):
    m = np.full(nrows, -1e30)
    np.maximum.at(m, rows, z)
    e = np.exp(z - m[rows])
    s = np.bincount(rows, weights=e, minlength=nrows)
    return e / s[rows], s, m


def loss_acc(w_off, w_pat, d):
    rows, offs, pats, chosen, nrows = d
    z = w_off[offs] + w_pat[pats]
    p, s, m = softmax_rows(z, rows, nrows)
    ll = -np.mean(np.log(p[chosen] + 1e-12))
    best = np.full(nrows, -1e30)
    np.maximum.at(best, rows, z)
    acc = np.mean(z[chosen] >= best - 1e-9)
    return ll, acc


def main():
    out, paths = sys.argv[1], sys.argv[2:]
    rows, offs, pats, chosen, nrows = load(paths)
    # hold out every 10th row
    hold = (np.arange(nrows) % 10) == 0
    def subset(mask):
        keep = mask[rows]
        newid = np.cumsum(mask) - 1
        r2 = newid[rows[keep]]
        idx = np.cumsum(keep) - 1
        ch = idx[chosen[mask]]
        return r2, offs[keep], pats[keep], ch, int(mask.sum())
    tr, te = subset(~hold), subset(hold)
    sizes = np.bincount(tr[0])
    print("rows", nrows, "train", tr[4], "test", te[4], "mean candidates", sizes.mean())
    w_off = np.zeros(OFFSETS); w_pat = np.zeros(PATTERNS)
    params = [w_off, w_pat]
    m = [np.zeros_like(p) for p in params]; v = [np.zeros_like(p) for p in params]
    lam = 2e-4
    lr = 0.05
    rows_, offs_, pats_, ch_, n_ = tr
    onehot = np.zeros(len(rows_)); onehot[ch_] = 1.0
    for it in range(1, 401):
        z = w_off[offs_] + w_pat[pats_]
        p, _, _ = softmax_rows(z, rows_, n_)
        g = (p - onehot) / n_
        g_off = np.bincount(offs_, weights=g, minlength=OFFSETS)
        g_pat = np.bincount(pats_, weights=g, minlength=PATTERNS) + lam * w_pat
        for k, (par, gr) in enumerate(((w_off, g_off), (w_pat, g_pat))):
            m[k] = 0.9 * m[k] + 0.1 * gr
            v[k] = 0.999 * v[k] + 0.001 * gr * gr
            par -= lr * (m[k] / (1 - 0.9 ** it)) / (np.sqrt(v[k] / (1 - 0.999 ** it)) + 1e-8)
        if it % 100 == 0:
            print(it, "train", loss_acc(w_off, w_pat, tr), "test", loss_acc(w_off, w_pat, te))
    base = np.mean(np.log(sizes))
    print("uniform log loss", base)
    np.concatenate([w_off, w_pat]).astype("<f4").tofile(out)


main()
