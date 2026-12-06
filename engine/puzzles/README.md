# Puzzles

Tests of the engine's reading, with every correct answer computed exactly from the
rules (no engine's opinion). They start from the owner's drawings of 6 December 2026.

```sh
node engine/puzzles/generate.ts                 # rewrites puzzles.jsonl (about 7 minutes)
node engine/puzzles/run.ts engine/target/release/faritany-engine --failures
```

`oracle.ts` tries every free point for both sides. It is practical up to two attacker
moves on a small board; deeper puzzles need a faster judge.

One-andro puzzles (`make`, `stop`, `delay`) only check that nothing basic is broken: the
owner finds them of no use to anyone beyond a beginner. `reply` (3 andro) is the kind
that matters.

## Results, 6 December 2026

| Setting | delay | make | stop | reply (3 andro) |
| --- | --- | --- | --- | --- |
| default (3000 random games) | 8/8 | 117/120 | 109/120 | 0/8 |
| level 2 | 8/8 | 81/120 | 99/120 | 0/8 |
| level 4 | 8/8 | 113/120 | 104/120 | 0/8 |
| level 5 | 8/8 | 116/120 | 111/120 | 0/8 |

The reply is a move that threatens nothing at once and prepares two *n'aiza n'aiza*.

## The owner's games

`owner-games.ts` asks an engine for the owner's key moves in two games (a break-in
caught against a wall of four; a long game with *n'aiza n'aiza*), and whether its
reader can prove each one. On 6 December 2026 the reader proved all nine, but the
engine often chose something else; moves 5 (the jump) and 62 were missed at every
setting.
