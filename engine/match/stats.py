"""Tournament table from runner.ts result files.

    python3 -I engine/match/stats.py results/*.jsonl

For each file (one pairing on one board): wins, draws and losses of the first
engine named in the pairing, score margins, the Elo difference with a 95%
interval (normal approximation on the per-game score), colour split, failures
and logged events.
"""
import json
import math
import sys
from collections import Counter


def elo(p):
    p = min(max(p, 1e-4), 1 - 1e-4)
    return -400 * math.log10(1 / p - 1)


def fmt(p):
    if p <= 0:
        return "-inf"
    if p >= 1:
        return "+inf"
    return f"{elo(p):+.0f}"


def summarize(path):
    recs = []
    for l in open(path):
        if l.strip():
            try:
                recs.append(json.loads(l))
            except ValueError:
                print(f"{path}: skipped a broken line", file=sys.stderr)
    # A game replayed after a resume keeps its last record.
    recs = list({r["id"]: r for r in recs}.values())
    if not recs:
        return None
    names = sorted({recs[0]["blue"], recs[0]["red"]})
    # First engine of the pairing: the one that was Blue in game 0.
    first = next((r["blue"] for r in recs if r["id"] == 0), recs[0]["blue"])
    second = [n for n in names if n != first][0]
    w = d = l = 0
    margins = []
    pts = []
    blue_wins = blue_games = 0
    fails = Counter()
    events = Counter()
    moves = []
    secs = []
    for r in recs:
        a_is_blue = r["blue"] == first
        s_a = r["score"][0] if a_is_blue else r["score"][1]
        s_b = r["score"][1] if a_is_blue else r["score"][0]
        res = r["result"]
        if res == "draw":
            d += 1
            pts.append(0.5)
        elif (res == "blue") == a_is_blue:
            w += 1
            pts.append(1.0)
        else:
            l += 1
            pts.append(0.0)
        margins.append(s_a - s_b)
        blue_games += 1
        blue_wins += res == "blue"
        if r.get("failure"):
            fails[f'{r["failure"]["kind"]} by {r["failure"]["by"]}'] += 1
        for e in r["events"]:
            text = e.split(": ", 1)[1]
            if "refused" in text:
                events[text.split(" refused")[0] + " refused a move"] += 1
            elif text.startswith("katago chose"):
                events["katago chose " + text.split()[-1].replace("(nothing)", "nothing") + " (grounding)"] += 1
            elif text.startswith("random move"):
                events[text] += 1
            elif "first choice" in text:
                events[text.split(" first")[0] + " first choice illegal"] += 1
            elif "took" in text:
                events[text.split(" took")[0] + " slow move"] += 1
            else:
                events[text] += 1
        moves.append(len(r["moves"]))
        secs.append(r["seconds"])
    n = len(pts)
    mean = sum(pts) / n
    var = sum((x - mean) ** 2 for x in pts) / max(n - 1, 1)
    se = math.sqrt(var / n)
    lo, hi = mean - 1.96 * se, mean + 1.96 * se
    size = "x".join(map(str, recs[0]["size"]))
    margins.sort()
    return {
        "file": path.split("/")[-1],
        "pair": f"{first} vs {second}",
        "board": size,
        "ms": recs[0]["ms"],
        "games": n,
        "wdl": f"{w}-{d}-{l}",
        "score": f"{100 * mean:.1f}%",
        "elo": f"{fmt(mean)} [{fmt(lo)}, {fmt(hi)}]",
        "margin_mean": f"{sum(margins) / n:+.1f}",
        "margin_median": f"{margins[n // 2]:+d}",
        "blue_wins": f"{blue_wins}/{blue_games}",
        "moves_mean": round(sum(moves) / n),
        "seconds_mean": round(sum(secs) / n),
        "failures": dict(fails),
        "events": dict(events),
    }


def main():
    rows = [s for s in (summarize(p) for p in sys.argv[1:]) if s]
    cols = ["pair", "board", "ms", "games", "wdl", "score", "elo", "margin_mean", "margin_median", "blue_wins", "moves_mean", "seconds_mean"]
    print("| " + " | ".join(cols) + " |")
    print("|" + "---|" * len(cols))
    for r in rows:
        print("| " + " | ".join(str(r[c]) for c in cols) + " |")
    print()
    for r in rows:
        print(f'{r["pair"]} {r["board"]}: failures {r["failures"] or "none"}; events {r["events"] or "none"}')


if __name__ == "__main__":
    main()
