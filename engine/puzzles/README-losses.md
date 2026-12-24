# Benchmark from the owner's losses

On 6 December 2026 the owner beat the level-7 engine 46-0 (32x39), 91-0 (20x24) and
43-0 (13x13). Self-play Elo says little about such failures, so `losses.ts` turns
those three games into positions and asks whether an engine build avoids the engine's
characteristic mistakes there.

```sh
node engine/puzzles/losses.ts --bin ENGINE --opts "level=7,threads=2,tactics=46" --seeds 3
#   --jobs 2 (engine processes at once), --limit N (every k-th position only), --failures
node engine/puzzles/losses.ts build ENGINE GAME.txt...   # rewrites owner-losses.jsonl
```

Options are sent in the order given, as `set NAME VALUE`. `set level 7` resets threads
and tactics, so give level first. `set time 60000` is added unless a time is given:
level 7 then stops at its 16000 playouts, not at the clock, so a busy computer gives
the same moves (with two threads the search is still not exactly repeatable; three
seeds per position average that out).

## How the positions were made

The game records (app exports, moves counted from 1) are replayed with the rules core
(`packages/rules`); the replay must reproduce each recorded result (46-0, 91-0, 43-0)
or the build stops. Positions are stored as move lists (0-based x, y, as the engine
protocol) in `owner-losses.jsonl`, with the class and the answers. The proofs use the
engine's own reader: `solve for P moves 4 quiet 2 target X Y nodes 3000000`
(`tactics.rs`), with the target one of the dots the owner actually took (the one that
had been on the board longest).

- **SAVE / DOOMED.** For each engine move after which the owner captured within 12
  plies: the capture must be proved forced *after* the engine's move (else the position
  is dropped as unproved). Then, at the position *before* the engine's move, the same
  question with the engine to move first (`answer 1`): forced means **DOOMED**. Not
  found means **SAVE**: every free point within 3 (8 directions) of the area the owner
  captured is tried, and a move saves when, after it, the reader finds no forced capture
  of the target in 4 owner moves. Positions where the reader hit its node limit, or
  where no tried point saves, are dropped.
  - SAVE passes when the engine plays a saving move.
  - DOOMED passes when the engine does **not** play inside the lost area: a point the
    owner's capture enclosed, or a free point touching one of them (8 directions).
    Anything else (an attack, a move elsewhere, anchoring) counts as letting the dots
    fall. This is the owner's complaint: the engine keeps defending doomed dots.
- **ATTACK.** (a) Each owner move made at most 12 plies before one of the owner's
  captures, where the reader proves the capture of the target forced for the owner to
  move (the engine is then asked to play the owner's side). (b) Each engine turn where
  the reader (no target, so no quiet moves) finds a forced capture for the engine: the
  engine captured nothing in these games, so every one was missed. (c) The owner's
  labels in game 3 (13x13): move 88, Red should play (2,5) (3-6 in the record's
  1-based coordinates): a 3-andro attack that starts with a jump into open space, proved
  by the reader against Blue's dot (3,6); moves 109-117 (Blue), the end of a 4-andro
  position. Winning first moves: points within 3 of the area, after which the capture
  stays forced with the defender to move and 3 attacker moves left (or that capture the
  target at once). **NARROW** is the subset with at most 3 winning first moves: in many
  ATTACK positions the defence is already hopeless and a dozen moves keep the capture.
- **LABEL.** The owner's labelled moves the reader cannot prove even with 6 moves:
  game 3 moves 103 and 105 (Blue jumps into open space) and 109 (start of the 4-andro
  ending). The only answer accepted is the owner's move.

The owner's practice-app games (`owner-games.json`) are not included: there the engine
was not playing level 7, and `owner-games.ts` already tests their key moves.

Counts (build of 7 December 2026, with `strength-4fb82c9` as the reader; about 2.5
minutes on 4 processes): 126 positions.

| Class | n | close | Notes |
| --- | --- | --- | --- |
| SAVE | 15 | 5 | 1 to 11 saving moves each; the engine's game move never among them |
| DOOMED | 43 | 14 | the engine's game move was inside the lost area in 33 |
| ATTACK | 65 | 22 | 63 owner moves before an owner capture (incl. labelled moves 111-117; owner moves to the capture: 1: 20, 2: 17, 3: 12, 4-7: 14), 1 capture missed by the engine (20x24, move 146), the label at move 88 |
| NARROW | 32 | 16 | ATTACK positions with at most 3 winning first moves |
| LABEL | 3 | 0 | game 3 moves 103, 105, 109 |

Positions are not independent: consecutive engine moves before the same capture each
give a position (SAVE and DOOMED come from 18 different target dots, ATTACK from 22).

**close** = the side to move is at most 5 dots ahead or behind. The scorer prints these
separately because far ahead or far behind, the search (which counts wins, not dots)
sees every move as equal: as the owner's side 30 dots up, the engine often does not
bother to capture. The ATTACK figure over all positions mostly measures that; the close
figure measures reading.

## What the reader can and cannot prove

- *Forced* means forced against every defence the reader tries: zone points, the
  defender's captures, loop-closing moves near the zone and counter-threats. Other
  defender moves count as passes. A defence it does not think of could still save, so a
  DOOMED position may in fact be a SAVE (most of them are in big captures the owner did
  make, which supports the verdict).
- *Not found* only means no forcing line among the attacker moves it tries (moves
  next to its own dots and near enemy dots, plus quiet moves within 2 of the target) in
  4 attacker moves. A "saving" move may only push the capture beyond 4 moves or out of
  the reader's sight, so SAVE answers are generous.
- Only one target dot is checked: a saving move keeps that dot, possibly not the rest
  of the group.
- Positions whose capture the reader cannot prove (deeper, or with quiet moves farther
  from the target) are left out: the benchmark under-represents exactly the deep
  attacks the owner is best at. The LABEL class keeps three of those on the owner's
  word.

## Results, 7 December 2026

RESULTS
