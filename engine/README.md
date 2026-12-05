# Faritany engine (first draft)

Rust, no dependencies. Rules as in [docs/rules.md](../docs/rules.md), following the
TypeScript core in `packages/rules` step by step; both turn rules (alternation and
*capturer plays again*) and any board from 3 × 3 to 99 × 99.

```sh
cd engine
cargo build --release
cargo test --release
./target/release/faritany-engine            # text protocol on stdin/stdout
./target/release/faritany-engine bench 20 24 1000
```

## Checking the rules against the TypeScript core

```sh
engine/target/release/faritany-engine randgames 3000 1 | node engine/tools/crosscheck.ts
```

`randgames` plays random games biased towards captures and traps (board sides 3 to 16,
one game in ten up to 39, both turn rules) and prints the full state after every
move; `crosscheck.ts` replays each game with `packages/rules` and compares the state
point by point, plus turn, scores and end of game. The engine also replays every game
with the full-board capture scan of the TypeScript core and stops if the faster local
scan ever disagrees.

## Search

Monte Carlo tree search, UCT with RAVE (all moves as first):

- tree moves: free points within distance 2 of a dot;
- random games: moves within distance 3 of the dots at the root, played to the end of
  that set and scored with the real rules; walking into an enemy trap is mostly skipped;
- priors: a move that captures counts as 20 wins in 20 visits, a move that blocks an
  enemy capture as 18 in 20, a move into an enemy trap as 0 in 30;
- root parallel threads (`set threads N`), fixed time per move.

## Protocol

GTP-like. One command per line; each answer is `= text` or `? error` followed by an
empty line. Points are `x y` from 0, `x` across and `y` down (point index
`y * width + x`, as in `packages/rules`). The player to move follows the rules, so
`play` never names a colour.

| Command | Answer |
| --- | --- |
| `name`, `version` | engine name, version |
| `newgame W H [again] [cross]` | new board; `again` 1 turns on *capturer plays again*, `cross` 1 starts with the four crossed dots |
| `play X Y` | plays a dot for the player to move, or `? illegal move` |
| `bestmove` | searches and answers `= X Y` without playing it |
| `genmove` | searches, plays the move and answers `= X Y` |
| `set time MS` / `set playouts N` / `set threads N` / `set seed N` / `set radius N` | search settings |
| `score` | `= blue red` (enemy dots held) |
| `turn` | `= 1` or `= 2` |
| `showboard` | text picture (x o live dots, X O held dots, + * closed empty points) |
| `quit` | ends the program |

Search statistics go to stderr.
