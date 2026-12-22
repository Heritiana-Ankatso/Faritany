"""Label positions with the KataGoDots net (the teacher) for distillation.

    python3 engine/nn/label.py --kd engine/katagodots/kd-native --net katadots.bin.gz \
        --engine engine/target/release/faritany-engine --size 13x13 --games 40 --out lab13.txt

Games are played by our engine (level 2, some random moves) and by the teacher's raw
policy (sampled), mixed; before every move the position is labelled with one net
evaluation: the teacher's policy over the legal points and its value for the player to
move. One line each: `W H turn last value dots territory p:prob,...`  (train_net.py reads
these with `--teacher`). Starts are the usual cross; games stop at --max-fill of the board.
"""
import argparse, random, subprocess, sys
from multiprocessing import Pool


class Proc:
    def __init__(self, cmd):
        self.p = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.DEVNULL, text=True, bufsize=1)

    def ask(self, line):
        self.p.stdin.write(line + "\n"); self.p.stdin.flush()
        out = []
        while True:
            x = self.p.stdout.readline()
            if x == "":
                raise RuntimeError("engine died")
            if x.strip() == "":
                if out:
                    break
                continue
            out.append(x.rstrip())
        text = out[-1]  # warnings may precede the answer
        if text.startswith("?"):
            raise RuntimeError(text)
        return text[1:].strip()

    def close(self):
        try:
            self.p.stdin.write("quit\n"); self.p.stdin.flush()
        except Exception:
            pass
        self.p.kill()


def work(a):
    args, seed = a
    part = open(f"{args.out}.part{seed % 1000}", "a")  # appended game by game: a stop loses nothing
    rnd = random.Random(seed)
    w, h = map(int, args.size.split("x"))
    eng = Proc([args.engine]); kd = Proc([args.kd])
    kd.ask(f"open {args.net}")
    lines = []
    for g in range(args.games):
        eng.ask(f"newgame {w} {h} 0"); kd.ask(f"newgame {w} {h} 0")
        eng.ask("set level 2"); eng.ask("set threads 1"); eng.ask(f"set seed {rnd.randrange(10**9)}")
        i = (h - 2) // 2 * w + (w - 2) // 2
        for k in (i, i + 1, i + w + 1, i + w):
            eng.ask(f"play {k % w} {k // w}"); kd.ask(f"play {k % w} {k // w}")
        modes = [rnd.choice(["eng", "kd", "kd"]) for _ in range(2)]  # per player (Blue, Red)
        temp = rnd.choice([0.7, 1.0, 1.3])
        ply, filled = 0, 4
        while filled < args.max_fill * w * h:
            turn = int(eng.ask("turn"))
            lab = kd.ask("label").split()
            val, pol = float(lab[0]), {}
            for t in lab[1:]:
                a_, b_ = t.split(":"); pol[int(a_)] = float(b_)
            if not pol:
                break
            st = eng.ask("state")
            lines.append(f"{st.split()[0]} {st.split()[1]} {st.split()[2]} {st.split()[3]} {val:.4f} "
                         f"{st.split()[4]} {st.split()[5]} " + ",".join(f"{k}:{v:.4f}" for k, v in pol.items()))
            mode = modes[turn - 1]
            if mode == "kd" or rnd.random() < 0.08:
                keys = list(pol)
                if rnd.random() < 0.08:
                    free = [int(x) for x in eng.ask("legal").split()] if False else keys
                    mv = rnd.choice(free)
                else:
                    wts = [pol[k] ** (1 / temp) for k in keys]
                    mv = rnd.choices(keys, wts)[0]
            else:
                r = eng.ask("bestmove").split()
                mv = int(r[1]) * w + int(r[0])
            try:
                eng.ask(f"play {mv % w} {mv // w}"); kd.ask(f"play {mv % w} {mv // w}")
            except RuntimeError:
                break
            ply += 1; filled += 1
        for l in lines:
            part.write(l + "\n")
        part.flush()
        lines = []
    eng.close(); kd.close(); part.close()
    return []


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--kd", required=True); ap.add_argument("--net", required=True)
    ap.add_argument("--engine", required=True)
    ap.add_argument("--size", default="13x13")
    ap.add_argument("--games", type=int, default=20, help="games per worker")
    ap.add_argument("--workers", type=int, default=4, help="parallel games; keep low on a laptop")
    ap.add_argument("--max-fill", type=float, default=0.6)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    with Pool(a.workers) as p:
        res = p.map(work, [(a, a.seed * 100 + k) for k in range(a.workers)])
    import glob, os
    n = 0
    with open(a.out, "a") as f:
        for part in sorted(glob.glob(a.out + ".part*")):
            for l in open(part):
                f.write(l); n += 1
            os.remove(part)
    print("wrote", n, "positions to", a.out)


if __name__ == "__main__":
    main()
