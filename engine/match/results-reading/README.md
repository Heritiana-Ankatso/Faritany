# Reading experiments of 5 December 2026

Games played under the rules of 5 December 2026 (closed interiors), alternation, games
to a full board, cross openings played twice with colours swapped, `runner.ts` with the
TypeScript referee. Two CPU threads per engine; another program used about half of the
machine during these runs, the same for both sides.

`base` is the engine before the reading work (commit bad5516 of `engine-reading`'s
parent). `draft` is the engine with the change named. oppai-rs: official repository,
commit 34addcf, CLI defaults, UCT, 2 threads. Score and Elo are for the first engine
named; intervals are 95 %.

| File | Pairing | Board | ms | Games | W-D-L | Elo |
|---|---|---|---|---|---|---|
| s1-t1-vs-t0 | tactical random games vs none (same build) | 13x13 | 300 | 100 | 46-2-52 | -21 [-90, +47] |
| s2-t2-vs-t0 | root solver vs none (same build, solver without counter-threat defences) | 13x13 | 300 | 100 | 71-3-26 | +168 [+99, +253] |
| f4-final-vs-base-13-300 | root solver with counter-threat defences vs base | 13x13 | 300 | 50 | 24-4-22 | +14 [-81, +111] |
| f5-final-t2-vs-t0-13-300 | same, against the same build without the solver | 13x13 | 300 | 50 | 22-9-19 | +21 [-68, +113] |
| f6-noct-t2-vs-t0-13-300 | root solver without counter-threat defences vs none (as s2, other openings) | 13x13 | 300 | 50 | 34-2-14 | +147 [+52, +270] |
| f1-final-vs-oppai-13-1s | root solver with counter-threat defences vs oppai | 13x13 | 1000 | 60 | 42-1-17 | +154 [+66, +267] |
| f1b-base-vs-oppai-13-1s | base vs oppai | 13x13 | 1000 | 24 | 18-1-5 | +211 [+73, +470] |
| f3-final-vs-base-20x24 | root solver with counter-threat defences vs base | 20x24 | 300 | 12 | 5-0-7 | -58 [-338, +154] |

What was kept: the root solver, with the counter-threat defences turned off inside the
search (s2 and f6). Tactical random games were dropped (s1). The version measured
against oppai and on 20 × 24 (f1, f3) still had the counter-threat defences in the
search, so the kept configuration has not been measured against oppai at 1 s or on
20 × 24. The `solve` command keeps the counter-threat defences, which make its
answers sounder.

## Follow-up: the kept configuration against oppai-rs (5 December 2026)

1 s per move, oppai-rs commit 34addcf, 2 threads each. `final` is the kept
configuration, `base` the engine before the reading work. Five games ran at once
(the first 60 games of g1: three).

| File | Pairing | Board | Games | W-D-L | Elo (95 %) |
|---|---|---|---|---|---|
| g1-final-vs-oppai-13 | final vs oppai | 13x13 | 100 | 76-3-21 | +215 [+143, +309] |
| g2-base-vs-oppai-13 | base vs oppai | 13x13 | 100 | 75-2-23 | +200 [+129, +292] |
| g3-final-vs-oppai-20x24 | final vs oppai | 20x24 | 30 | 29-0-1 | +585 [+384, +inf] |
| g4-base-vs-oppai-20x24 | base vs oppai | 20x24 | 30 | 30-0-0 | unbounded |

No gain from the reading work is measurable against oppai-rs.
