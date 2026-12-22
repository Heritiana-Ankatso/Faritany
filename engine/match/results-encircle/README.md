# Large encirclements against KataGoDots, 20-21 December 2026

Prompted by the owner's games against KataGoDots on the phone (KataGoDots plays long
diagonal lines and strong local tactics, but does not see a slow wall round a big group;
the owner won 48-3 on 32 × 39 with two such walls), and by our own losses to it: on
20 × 24 it often closes one long wall round many of our scattered dots.

`encircle.rs` counts, for every group, the fewest moves that close a wall round it
(a minimum vertex cut by maximum flow) and gives root priors to those walls, ours and the
opponent's (`engine/README.md`).

Conditions: `runner.ts`, current rules, alternation, cross openings (8 openings, each
played twice with colours swapped; the same 16 games for every row), games to a full board.
Our engine: level 6 (7000 random games a move), 1 thread. Opponent: `kd`, KataGoDots with
the app's own search (`engine/katagodots/kd-native`), 32 net visits a move (about the
app's KataGoDots at 8 s on a phone). Score and Elo are ours; interval 95 %.

| File | Engine | Games | W-D-L | Score | Elo | Mean margin | Losses by 40+ |
|---|---|---|---|---|---|---|---|
| base-kd32-20x24 | main (no encirclements) | 16 | 3-0-13 | 18.8% | -255 [-inf, -81] | -29.4 | 4 |
| enc2-kd32-20x24 | `encircle 4`, limit 10 | 16 | 0-0-16 | 0% | -inf | -13.1 | 0 |
| enc15-kd32-20x24 | `encircle 1.5`, limit 10 | 16 | 2-1-13 | 15.6% | -293 [-inf, -124] | -14.9 | 1 |
| encdef-kd32-20x24 | `encircle 4`, defence only | 16 | 3-0-13 | 18.8% | -255 [-inf, -81] | -15.9 | 1 |

Findings: the wall counting does what it is meant to: the collapses by 90 dots or more
(four of sixteen games) are gone and the mean margin halves. But it wins no more games:
we still lose most games by 5 to 20 dots in local fights, which is where KataGoDots is
strongest. No version is better in won games, so it stays off by default (`tune encircle
0`). Sixteen games per row only show large differences; none was large.

What the measurement suggests next: the losses are local reading and shape (the net's
policy and value), not the long walls; the roadmap's learned value (steps 2 and 3,
`docs/engine-roadmap.md`) is the likely way forward.
