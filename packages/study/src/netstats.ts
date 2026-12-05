// How early nets announce captures in recorded games.
//
//   node packages/study/src/netstats.ts reach records.jsonl...

import { readFileSync } from 'node:fs';
import { newGame, play, type Game, type Player } from '../../rules/src/index.ts';
import { netted } from './net.ts';

let games = 0;
let nettedDots = 0;
let nettedTaken = 0;
let allDots = 0;
let allTaken = 0;
let captured = 0;
let warned = 0;
const lead: number[] = [];

const reach = Number(process.argv[2]);

for (const file of process.argv.slice(3)) {
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.startsWith('{')) continue;
    const rec = JSON.parse(line);
    const w = rec.size?.[0] ?? 28;
    let g: Game = newGame({ width: w, height: rec.size?.[1] ?? 18 });
    if (rec.setup) {
      for (const p of [1, 2] as const) for (const [x, y] of p === 1 ? rec.setup.blue : rec.setup.red) g.dots[y * w + x] = p;
      g = { ...g, turn: 2 };
    }
    games++;
    const since = new Map<number, number>(); // dot -> move at which it was first netted
    const gotAt = new Map<number, number>();
    for (let k = 0; k < rec.moves.length; k++) {
      const move = rec.moves[k];
      const p: Player = g.turn;
      try {
        g = play(g, typeof move === 'number' ? move : move[1] * w + move[0]);
      } catch {
        break;
      }
      g.dots.forEach((d, i) => {
        if (d && g.territory[i] && g.territory[i] !== d && !gotAt.has(i)) gotAt.set(i, k);
      });
      for (const i of netted(g, p, reach)) if (!since.has(i)) since.set(i, k);
    }
    g.dots.forEach((d, i) => {
      if (!d) return;
      allDots++;
      const taken = gotAt.has(i);
      if (taken) allTaken++;
      if (since.has(i)) {
        nettedDots++;
        if (taken) nettedTaken++;
      }
      if (taken) {
        captured++;
        const s = since.get(i);
        if (s !== undefined && s < gotAt.get(i)!) {
          warned++;
          lead.push(gotAt.get(i)! - s);
        }
      }
    }
    );
  }
}
lead.sort((a, b) => a - b);
const pct = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(0)}%`;
console.log(`reach ${reach}, ${games} games`);
console.log(`dots ever netted: ${nettedDots}, later captured: ${pct(nettedTaken, nettedDots)} (any dot: ${pct(allTaken, allDots)})`);
console.log(`captured dots netted beforehand: ${warned} of ${captured} (${pct(warned, captured)}), median lead ${lead[Math.floor(lead.length / 2)] ?? 0} moves, longest ${lead.at(-1) ?? 0}`);
