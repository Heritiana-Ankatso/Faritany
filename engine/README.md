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
- root parallel threads (`set threads N`), fixed time per move;
- `set tactics N` (bits, default 2): 2 runs the tactical solver at the root for both
  sides (a forced capture of ours: its first move counts as 38 wins in 40 visits; a
  forced capture of the opponent's: every point it depends on as 17 in 20). In the
  search the solver skips the defender's counter-threats (`set counterthreats 1` adds
  them; measured no better). 1 makes random games take a capture near the last two
  moves, else block one (five times slower, and no better in tests, so off). Results
  in `match/results-reading/README.md`.

## Tactical reading (`src/tactics.rs`)

Separate from the search, for use on its own and for teaching material:

- **capture points**: where a player would capture with one dot, and how many dots;
- **forced captures** (`solve`): a sequence of at most N moves of the attacker that wins
  at least G dots net (counter-captures count against it) whatever the defender does.
  The attacker's moves before the last must each threaten a capture (threats, forks,
  chases), unless `quiet R` also allows non-threatening "net" moves within R of a
  target dot. Defences tried at each step: the points the attacker's win depends on,
  every capture, every loop-closing move near them, and every move that creates a
  counter-threat; any other move counts as a pass. A one-move threat is decided
  exactly; for longer lines the answer is "forced against those defences": a quiet
  defender move that prepares a counter-capture two moves later is not tried.
  `wide R` adds every free point within R of the target as a defence, to check;
- **kinds**: `capture` (one move), `fork` (a move making two or more winning capture
  points, so the defender must choose: *mampisafidy*), `chase` (single threats in a
  row). Forced captures of two or three moves are the *n'aiza n'aiza* patterns;
- **straight runs** (`features`): the straight rows of enemy dots beside a point and
  the size of the straight-connected group, to test the owner's break-in heuristic.

`tests/tactics.rs` checks the solver on hand-made positions (including the owner's
"three spots" and "break-in" positions) and against exhaustive search on small boards
(every "forced" answer in two or three moves confirmed). `match/patterns.ts` lists the
forced captures, forks and chases found in recorded games.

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
| `set tactics N` / `set solvermoves N` / `set solvernodes N` / `set counterthreats 0 or 1` | tactics in the search (see above) |
| `put X Y P`, `toplay P` | set up a position: a dot of player P (1 Blue, 2 Red) without resolving captures; who moves |
| `threats` | `= 1: x,y:dots ...; 2: ...` capture points of both players |
| `solve [moves N] [gain G] [target X Y] [for P] [nodes K] [quiet R] [answer 1] [wide R]` | forced capture for P (default: the player to move; `answer 1`: the other side moves first). Answer: `forced KIND gain G nodes K line B:x,y(threats) R:x,y[answers] ... zone Z`, or `none` / `limit` |
| `features X Y [for P]` | straight runs of the enemy of P beside X Y: `along [n e s w] across [n e s w] group G` |
| `score` | `= blue red` (enemy dots held) |
| `turn` | `= 1` or `= 2` |
| `showboard` | text picture (x o live dots, X O held dots, + * closed empty points) |
| `quit` | ends the program |

Search statistics go to stderr.
