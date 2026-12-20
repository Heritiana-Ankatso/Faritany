# Search experiments of 11 December 2026

Prompted by a human beating level 7 48-0 (the engine never saw a slow encirclement
and then played aimlessly). `base` is the engine before this change. Draft vs base,
13x13 unless noted, games to a full board, two cross openings each way, 1 thread
each, a fixed number of random games per move (equal work) unless "time".

| File | Change | Games | W-D-L | Elo (95 %) |
|---|---|---|---|---|
| scale8-13 | 16000 random games vs 2000 (same build) | 48 | 23-4-21 | +14 [-82, +113] |
| m0.7-6 | win/loss mixed with score margin (70 %, scale 6) | 48 | 20-7-21 | -7 [-102, +86] |
| l0.6-1 | 60 % of random-game moves next to the previous move | 48 | 36-4-8 | +232 [+133, +382] |
| l0.7-1 | 70 % | 48 | 36-4-8 | +232 [+133, +382] |
| v1-t300-13 | 65 % (the default now), 300 ms per move | 40 | 26-2-12 | +127 [+22, +261] |
| v1-20x24 | 65 %, 20x24, 2500 random games | 24 | 13-0-11 | +29 [-117, +187] |
| v1b-vs-v1 | capture-tie rule and a larger capture prior vs without | 48 | 21-6-21 | 0 [-95, +95] |

Findings: more random games alone does nothing (the evaluation is the limit); the
margin value did nothing measurable; replying near the last move in random games
is a large gain (the setting is flat between 60 % and 70 %; 80-90 % is worse).
`rescue.py` / `rescue_run.py` restart from positions of the lost game (the moves
are in the pull request text) and play 40 moves; every variant loses those lost
positions by about 15, so they do not separate versions.

## Second round (same day): experiments that did not help

All against the engine with local replies (v1b), equal random games (3000), 13x13
unless noted. None is in the engine; they are listed so nobody repeats them.

| File | Change | Games | W-D-L | Elo (95 %) |
|---|---|---|---|---|
| p1-13 | learned pattern policy for the local replies (65 %) | 48 | 25-4-19 | +44 [-51, +146] |
| p1-13c | same, 55 % local replies | 96 | 35-9-52 | -62 [-133, +4] |
| b2r2000 | RAVE constant 2000 (was 500) | 64 | 37-3-24 | +72 [-11, +164] |
| b3combo | RAVE 2000, UCT 0.25, expand after 8 together | 96 | 41-9-46 | -18 [-86, +49] |
| b3rad5 | random games reach 5 points from the dots (was 3), 16x16 | 64 | 29-0-35 | -33 [-123, +53] |

Also tried and within noise: UCT constant 0.2 (+38) and 0.55 (-55), RAVE 200 (-44),
expand after 2 (-27) and 10 (+33), 85 % local replies (-51).

The learned policy (`experiments/`: patch, trainer; 3x3 pattern and offset from the
previous move, trained on 160 self-play games of 13x13, 6000 random games per move)
predicts the search's own moves well (56 % first choice on held-out moves, 9 % by
chance) but, used for the replies in random games, plays no better than uniform
neighbours: a policy that imitates strong moves is not a good random-game policy,
which needs variety. A learned *value* is the part that could change the evaluation.

## Ring-gap safety (off by default: `tune safety 1`)

`ring_gaps` finds groups that enemy dots nearly enclose (flood fill where enemy dots
and one-point gaps between them block) and favours the gap points at the root. On the
lost game of 11 December it fires before the 8-dot fork (move 47) and before the 22-dot
loss (moves 123 and 125), pointing at the capture points. In play it is not
distinguishable from noise:

| File | Test | Games | W-D-L | Elo (95 %) |
|---|---|---|---|---|
| s1-13 | safety vs without, 13x13, 3000 random games | 96 | 48-4-44 | +14 [-54, +84] |
| s1-20x24 | same on 20x24, 1500 random games | 48 | 26-0-22 | +29 [-71, +134] |

The restart-from-the-lost-game test (`rescue_run.py`, 18 games each) gave -12.4
without and -13.1 with. Left in the code, off.
