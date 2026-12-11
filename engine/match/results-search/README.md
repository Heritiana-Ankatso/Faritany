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
