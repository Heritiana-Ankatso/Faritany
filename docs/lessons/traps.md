# Traps: spotting, avoiding, breaking, setting

Study material for the Traps lesson in Learn (`apps/web/src/traps-data.ts`,
`traps-lesson.ts`). Rule 4 of `rules.md`: a loop around only empty points or friendly
dots is a trap; a dot played inside is captured unless the same move captures a wall
dot of the trap, which includes a friendly loop sharing part of the wall of a captured
area but lying outside it.

Every claim was replayed by `packages/study/src/traps.ts` in the TypeScript rules and
in the Rust engine, move by move (raw results in `traps-study.jsonl`):

    node packages/study/src/traps.ts engine/target/release/faritany-engine docs/lessons/traps-study.jsonl

## How the claims are checked

The engine's solver looks for forced captures. It skips the attacker's moves that fall
into a trap, so it cannot say that a move *is* a trap. Trap claims therefore rest on
the two implementations agreeing on the score after every legal move of the player to
play (all 43 and 44 moves of the exercises). The solver is asked what it can answer
and its raw output is kept: whether a move leaves a capture, and whether that capture
is forced.

## Positions

| Id | Position | Claim | Result |
| --- | --- | --- | --- |
| spot-loop | Blue loop around two empty points | Red inside is captured | yes |
| spot-own | Red's own loop, Red to play | not captured | yes |
| spot-twin | Two Blue loops sharing a dot; the left one has just captured a Red dot | right loop is still a trap | yes |
| spot-stretch | Same, but the loops share a stretch of two wall dots | right loop is still a trap | yes |
| spot-break | Red's move closes a wall round a dot of Blue's loop | not captured, Red gains 1 | yes; solver: forced capture, gain 1 |
| order | Red to threaten a Blue dot; one approach point is inside Blue's loop | only the other point works | exhaustive: one answer of 43 |
| setting | Blue to play; three corners of a diamond | only the fourth corner makes a trap | exhaustive: one answer of 44 |

## What the solver said

- `order`, the right move: with Blue passing, a forced capture of 1 (the closing move,
  safe because it captures a wall dot); with Blue answering, none. It is a **threat**,
  not a forced capture: Blue can block. The lesson says so.
- `order`, the wrong move: the dot is captured at once (Blue +1), so nothing is left to
  threaten.
- Nothing contradicted a claim.

## Found while choosing positions

A move that closes a wall round an enemy dot can never be lost to a trap that has that
dot in its wall: it captures a wall dot, so rule 4 saves it. I tried to build a
position where Blue's trap stops a forced Red capture; every attempt either put the
trap's wall inside the captured area (so the capture is safe) or stopped Red by
occupying a key point rather than by the trap. So there is no "setting a trap beats a
forced capture" exercise: the setting exercise shows the trap only as a denied point.

## Decided: loops sharing wall with a captured area

Answer from the project owner (12 December 2026): a friendly loop outside a captured
area stays a trap whether it shares one wall dot with that area or a stretch of wall
(several dots). The closing of the captured area does not spread to it. `spot-twin`
shares one dot, `spot-stretch` shares two; in both a Red dot played in the right loop
is captured.
