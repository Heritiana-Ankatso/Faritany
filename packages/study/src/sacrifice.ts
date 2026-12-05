// Looks in recorded games for a possible pattern: a dot given up on purpose.
// A move whose dot is captured very soon, followed by a larger capture by the
// same player close to it.
//
//   node packages/study/src/sacrifice.ts out.json records.jsonl...

import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { newGame, play, score, type Game } from '../../rules/src/index.ts';
import { distance, taken } from './patterns.ts';

const [out, ...files] = process.argv.slice(2);
const found: object[] = [];
let games = 0;
let offered = 0; // dots played where they were then captured within two enemy moves

for (const file of files) {
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.startsWith('{')) continue;
    const rec: { id: number; size: [number, number]; moves: number[] } = JSON.parse(line);
    games++;
    const [w, h] = rec.size;
    const states: Game[] = [newGame({ width: w, height: h })];
    for (const m of rec.moves) {
      try {
        states.push(play(states[states.length - 1], m));
      } catch {
        break;
      }
    }
    const n = states.length - 1;
    for (let k = 0; k < n; k++) {
      const me = states[k].turn;
      const them = me === 1 ? 2 : 1;
      const m = rec.moves[k];
      // Captured within the next three half moves, not at once by falling in a trap.
      if (states[k + 1].territory[m] === them) continue;
      let lostAt = -1;
      for (let j = k + 2; j <= Math.min(n, k + 4); j++) {
        if (states[j].territory[m] === them) { lostAt = j; break; }
      }
      if (lostAt < 0) continue;
      offered++;
      const lost = score(states[lostAt], them) - score(states[k], them);
      for (let j = lostAt + 1; j <= Math.min(n, lostAt + 7); j++) {
        const before = states[j - 1];
        if (before.turn !== me) continue;
        const dots = taken(before, me, rec.moves[j - 1]);
        const near = dots.some((d) => distance(w, d, m) <= 3);
        if (dots.length > lost && near) {
          // Only if the capture was not already there before the gift.
          if (!dots.every((d) => taken(states[k], me, rec.moves[j - 1]).includes(d))) {
            found.push({ file: basename(file), game: rec.id, move: k + 1, board: rec.size, lost, won: dots.length, after: j - k - 1 });
          }
          break;
        }
      }
    }
  }
}
writeFileSync(out, JSON.stringify({ games, offered, found }) + '\n');
console.log(`${games} games, ${offered} dots lost soon after being played, ${found.length} followed by a larger capture nearby`);
