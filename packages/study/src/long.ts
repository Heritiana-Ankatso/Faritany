// Long-sighted patterns: a move after which a capture is forced although the
// defender moves first and nothing is closable in the usual two ways yet.
//   long-naiza  some enemy dot is doomed on its own
//   long-fork   no single enemy dot is: the defender picks which group to lose
// The engine's solver judges "forced" (against the defences it tries).
//
//   node packages/study/src/long.ts path/to/faritany-engine out.jsonl records.jsonl...

import { spawn } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { createInterface } from 'node:readline';
import { newGame, play, type Game } from '../../rules/src/index.ts';
import { classify, distance } from './patterns.ts';

const [binary, out, ...files] = process.argv.slice(2);
const engine = spawn(binary, [], { stdio: ['pipe', 'pipe', 'inherit'] });
const waiting: ((line: string) => void)[] = [];
createInterface({ input: engine.stdout }).on('line', (l) => {
  if (l.startsWith('=') || l.startsWith('?')) waiting.shift()?.(l);
});
const ask = (cmd: string) => new Promise<string>((res) => {
  waiting.push((l) => res(l.slice(1).trim()));
  engine.stdin.write(cmd + '\n');
});
const forced = async (query: string) => (await ask(`solve nodes 200000 ${query}`)).startsWith('forced');

/** A match record (point indices from an empty board) or a practice-app game (a set-up position). */
interface Record_ {
  id?: number;
  size?: [number, number];
  setup?: { blue: [number, number][]; red: [number, number][] };
  moves: (number | [number, number])[];
}

let found = 0;
for (const file of files) {
  for (const text of readFileSync(file, 'utf8').split('\n')) {
    if (!text.startsWith('{')) continue;
    const rec: Record_ = JSON.parse(text);
    const [w, h] = rec.size ?? [28, 18];
    const xy = (i: number) => `${i % w} ${Math.floor(i / w)}`;
    let g: Game = newGame({ width: w, height: h });
    await ask(`newgame ${w} ${h}`);
    if (rec.setup) {
      for (const p of [1, 2] as const) {
        for (const [x, y] of p === 1 ? rec.setup.blue : rec.setup.red) {
          g.dots[y * w + x] = p;
          await ask(`put ${x} ${y} ${p}`);
        }
      }
      g = { ...g, turn: 2 }; // the practice app starts with Red to play
      await ask('toplay 2');
    }
    const holding = [false, false, false]; // per player: a forced capture was already seen
    for (let k = 0; k < rec.moves.length; k++) {
      const move = rec.moves[k];
      const m = typeof move === 'number' ? move : move[1] * w + move[0];
      const attacker = g.turn;
      const defender = attacker === 1 ? 2 : 1;
      try {
        g = play(g, m);
      } catch {
        break;
      }
      await ask(`play ${xy(m)}`);
      if (g.over || g.turn === attacker) continue;
      const now = !(await forced(`for ${defender} moves 1`)) && (await forced(`for ${attacker} moves 3 answer 1`));
      const isNew = now && !holding[attacker];
      holding[attacker] = now;
      if (!isNew || classify(g, attacker, (i) => distance(w, i, m) <= 4)) continue;
      let alone = false;
      for (let i = 0; i < g.dots.length && !alone; i++) {
        if (g.dots[i] !== defender || g.territory[i] || distance(w, i, m) > 6) continue;
        const target = `for ${attacker} moves 3 answer 1 target ${xy(i)}`;
        // Quiet moves matter here: without them a doomed group can pass for safe.
        alone = (await forced(target)) || (await forced(`${target} quiet 2`));
      }
      found++;
      appendFileSync(out, JSON.stringify({ kind: alone ? 'long-naiza' : 'long-fork', file: basename(file), game: rec.id ?? null, move: k + 1, board: [w, h], at: [m % w, Math.floor(m / w)] }) + '\n');
    }
  }
}
engine.stdin.end();
console.log(`${found} long-sighted patterns`);
