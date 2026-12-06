// Cross-check of the Rust engine's rules against the TypeScript rules core.
// Reads the output of `faritany-engine randgames N SEED` on stdin and replays
// every game with packages/rules, comparing the full state after every move.
//
//   engine/target/release/faritany-engine randgames 2000 1 | node engine/tools/crosscheck.ts

import { createInterface } from 'node:readline';
import { newGame, play, score, type Game } from '../../packages/rules/src/index.ts';

function state(g: Game): string {
  let s = '';
  for (let i = 0; i < g.dots.length; i++) s += String(g.dots[i] * 3 + g.territory[i]);
  return `${s} ${g.turn} ${score(g, 1)} ${score(g, 2)} ${g.over ? 1 : 0}`;
}

let g: Game | null = null;
let games = 0;
let moves = 0;
let captures = 0;
let traps = 0;
let freed = 0;
let swallowed = 0;
let bad = 0;
let header = '';
let history: number[] = [];

const rl = createInterface({ input: process.stdin });
rl.on('line', (line) => {
  const p = line.split(' ');
  if (p[0] === 'G') {
    g = newGame({ width: +p[1], height: +p[2], captureAgain: p[3] === '1', start: p[4] === '1' ? 'cross' : 'empty' });
    header = line;
    history = [];
    games++;
  } else if (p[0] === 'M' && g) {
    const prev = g;
    const i = +p[1];
    history.push(i);
    g = play(g, i);
    if (g.captures !== prev.captures && g.captures.length && g.captures[g.captures.length - 1] !== prev.captures[prev.captures.length - 1]) {
      captures++;
      const mover = prev.turn;
      if (g.territory[i] !== 0) traps++;
      if (score(g, 1) < score(prev, 1) || score(g, 2) < score(prev, 2)) freed++;
      if (g.captures.length <= prev.captures.length) swallowed++;
      void mover;
    }
    moves++;
    const want = state(g);
    const got = p.slice(2).join(' ');
    if (want !== got) {
      bad++;
      if (bad <= 5) console.log(`MISMATCH ${header} moves ${history.join(',')}\n  ts   ${want}\n  rust ${got}`);
    }
  }
});
rl.on('close', () => {
  console.log(`${games} games, ${moves} moves: ${captures} with a capture, ${traps} into a trap, ${freed} scores going down (must be 0), ${swallowed} swallowing older captures; ${bad} mismatches`);
  process.exit(bad || freed ? 1 : 0);
});
