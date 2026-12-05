# The race along a wall: capping or jumping ahead

Study material for the chapter on the jump ahead. Position: Blue has just broken in
beside a straight Red wall; Red caps with the dot above, Blue steps along, and so on.
At each **stage** (the number of further caps already played) Red's choices were
tested against every nearby Blue reply (`packages/study/src/race.ts`, raw results in
`race-study.jsonl`).

| Wall | At the start | After 1 cap | After 2 caps | After 3 caps |
| --- | --- | --- | --- | --- |
| 3 dots | nothing wins | nothing wins | nothing wins | nothing wins |
| 4 dots | cap | jump 1 | nothing wins | nothing wins |
| 5 dots | cap | jump 1 | jump 1 | nothing wins |
| 6 dots | cap | jump 1 | jump 1 or 2 | jump 1 |
| 7 dots | cap | jump 1 | jump 1 or 2 | jump 1 |

*cap*: directly above the runner's head. *jump 1 / 2*: one or two points further along.

This agrees with the owner's rule: a wall of four or more catches the break-in, a
shorter one does not. "Wins" and "nothing wins" are the solver's judgement within its
search depth, not proofs.
