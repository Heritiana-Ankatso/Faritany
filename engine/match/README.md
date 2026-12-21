# Engine matches

`runner.ts` plays engine against engine. The referee is the TypeScript rules core
(`packages/rules`): every move is checked with `isLegal` and played with `play`, and
the score of every game is the referee's. Engines are told every move, their own
included, and never play a move by themselves, so a rules mismatch shows up as an
engine refusing a move the referee accepted (logged as an event).

```sh
node engine/match/runner.ts --pair draft:oppai --size 13x13 --ms 300 --games 100 \
  --concurrency 5 --threads 2 --out results.jsonl \
  --draft-opts tactics=1 \
  --oppai /path/to/oppai-cli \
  --katago /path/to/katago --katago-model /path/to/model.bin.gz \
  --katago-home /path/to/katago-home --katago-threads 8
python3 -I engine/match/stats.py results.jsonl     # table, Elo, failures, events
node engine/match/show.ts results.jsonl 7 20       # game 7, a board every 20 moves
```

- **Openings.** Each opening is the usual cross of four dots near the centre (position
  and orientation vary) plus one random dot for each player within 3 points. Opening
  `k` is played by games `2k` and `2k + 1` with colours swapped. Blue moves first.
- **Turns.** Alternation; `--again 1` plays with *capturer plays again* (our own engines only: the external engines do not know this rule).
- **End.** A game ends when no free point is left (rule 6); there is no agreement to
  stop and no grounding.
- **Time.** The same time per move for every engine; no pondering.
- **Failures.** An engine that crashes, times out or offers only illegal moves loses
  the game; the record says so. When KataGo's only offer is grounding (a pass, which
  Faritany does not have), its best other move is played, or a random legal move if
  it listed none, and the event is logged.

Engines:

| Name | What | Protocol |
| --- | --- | --- |
| `draft` | `engine/` (ours) | text protocol, `bestmove` |
| `base` | a second build or setting of ours (`--base PATH`, `--base-opts`) | as `draft` |
| `oppai` | [oppai-rs](https://github.com/pointsgame/oppai-rs) `oppai-cli`, UCT solver | JSON lines |
| `kd` | KataGoDots as the app runs it: `engine/katagodots/kd-native` (`build-native.sh`), net given by `--kd-model`, a fixed `--kd-visits` per move (default 32) | as `draft` |
| `katago` | [KataGoDots](https://github.com/KvanTTT/KataGoDots) `katago gtp` with `katago_dots.cfg` | GTP with Dots extensions |

Records are JSON lines: board size, time per move, opening, colours, all moves as point
indices (`y * width + x`), final score, result, failure if any, and logged events.
