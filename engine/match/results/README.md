# Tournament of 4-5 December 2026

Game records of the first tournament (`runner.ts`, referee `packages/rules`). One JSON
line per game; see `../README.md`.

These games were played before the rule of 5 December 2026 that closes everything inside
a captured area, so replaying a few of them under the current rules can differ.

Conditions: alternation only, games to a full board, cross openings (each played twice
with colours swapped), same time per move for both engines, no pondering. Draft and
oppai-rs: 2 CPU threads each. KataGoDots: OpenCL on an RTX 2050 laptop GPU (4 GB),
8 search threads (about one CPU core), grounding removed from its search;
roughly 60 visits per second on 13 × 13 and fewer on bigger boards. Up to 5 CPU games and
1 KataGo game ran at the same time on 16 threads.

Score and Elo are for the first engine named; the interval is 95 %.

| Pairing | Board | ms/move | Games | W-D-L | Score | Elo | Mean margin | Median margin |
|---|---|---|---|---|---|---|---|---|
| draft vs oppai | 13x13 | 300 | 600 | 511-6-83 | 85.7% | +311 [+274, +354] | +0.1 | +2 |
| draft vs oppai | 13x13 | 1000 | 100 | 55-2-43 | 56.0% | +42 [-26, +113] | -6.8 | +1 |
| draft vs oppai | 20x24 | 300 | 150 | 150-0-0 | 100% | +inf | +6.9 | +6 |
| draft vs oppai | 32x39 | 300 | 20 | 20-0-0 | 100% | +inf | +31.8 | +19 |
| draft vs katago | 13x13 | 300 | 60 | 22-2-36 | 38.3% | -83 [-180, +4] | -13.0 | -7 |
| draft vs katago | 20x24 | 300 | 16 | 3-0-13 | 18.8% | -255 [-inf, -81] | -51.4 | -66 |
| draft vs katago | 32x39 | 300 | 4 | 0-0-4 | 0% | -inf | -191.8 | -162 |
| oppai vs katago | 13x13 | 300 | 60 | 0-4-56 | 3.3% | -585 [-1128, -463] | -2.7 | -2 |
| oppai vs katago | 20x24 | 300 | 16 | 0-0-16 | 0% | -inf | -16.2 | -16 |

No crash, time-out or illegal move in any game. One rules mismatch: oppai refused one
move (an empty point closed by the mover's own dots inside its own territory, see
`docs/rules.md` A4/A5). KataGo offered no Faritany move 425 times at the very end of
games; the runner then played a random legal move for it (a safe point when there was
one; in most cases every free point was inside an enemy trap).

KataGo and the forced filling at the end: scored at the moment the player to move had
only points inside enemy traps left, KataGo would have been 55-4-1 (not 36-2-22) against
the draft on 13 × 13 and 16-0-0 (not 13-0-3) on 20 × 24; see `../endgame.ts` and
`../fill.ts`.

`discarded-draft-katago-13x13-grounding-substitutes.jsonl`: first 20 KataGo games,
discarded; KataGo was still allowed to choose grounding and its second choice was
played instead.
