// Studies the race along a wall: the defender (Red) may cap the runner (Blue)
// directly or jump ahead. For each wall length, stage of the race and Red move,
// every nearby Blue reply is tested for a forced capture with the engine's solver.
//
//   node packages/study/src/race.ts path/to/faritany-engine out.jsonl
//
// "wins" means every reply tried was refuted. "escapes" lists replies for which
// the solver found nothing within its horizon, which is not proof of an escape.

import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { isLegal, newGame, play } from '../../rules/src/index.ts';

const [binary, out] = process.argv.slice(2);
const W = 28;
const H = 18;
type P = [number, number];
const at = ([x, y]: P) => y * W + x;
const xy = (i: number): P => [i % W, Math.floor(i / W)];

const engine = spawn(binary, [], { stdio: ['pipe', 'pipe', 'inherit'] });
const waiting: ((line: string) => void)[] = [];
createInterface({ input: engine.stdout }).on('line', (l) => {
  if (l.startsWith('=') || l.startsWith('?')) waiting.shift()?.(l);
});
const ask = (cmd: string) => new Promise<string>((res) => {
  waiting.push((l) => res(l.slice(1).trim()));
  engine.stdin.write(cmd + '\n');
});

const BRK: P = [11, 6];
const blue: P[] = [[10, 7], [9, 8], [9, 9], [9, 10], BRK];
const red = (wall: number): P[] => [[10, 6], ...Array.from({ length: wall }, (_, k): P => [11 + k, 7])];

/** The race after `stage` direct caps: Blue's head is at (12 + stage, 6), Red to play. */
function line(stage: number): P[] {
  const moves: P[] = [[11, 5], [12, 6]];
  for (let k = 1; k <= stage; k++) moves.push([11 + k, 5], [12 + k, 6]);
  return moves;
}

/** Red's choices relative to the head of the runner at (h, 6). */
const CHOICES: [string, number, number][] = [
  ['cap', 0, -1], ['jump 1', 1, -1], ['jump 2', 2, -1], ['jump 3', 3, -1],
  ['high jump 1', 1, -2], ['high jump 2', 2, -2], ['block ahead', 2, 0],
];

const done = new Set(existsSync(out) ? readFileSync(out, 'utf8').split('\n').filter(Boolean)
  .map((l) => { const r = JSON.parse(l); return `${r.wall} ${r.stage} ${r.choice}`; }) : []);

async function refuted(wall: number, moves: P[]): Promise<boolean> {
  await ask(`newgame ${W} ${H}`);
  for (const p of blue) await ask(`put ${p.join(' ')} 1`);
  for (const p of red(wall)) await ask(`put ${p.join(' ')} 2`);
  await ask('toplay 2');
  for (const m of moves) await ask(`play ${m.join(' ')}`);
  const b = BRK.join(' ');
  for (const q of ['moves 1', 'moves 3', `moves 3 quiet 2 target ${b}`, `moves 4 quiet 2 target ${b}`,
    `moves 5 quiet 3 target ${b}`]) {
    if ((await ask(`solve for 2 nodes 400000 ${q}`)).startsWith('forced')) return true;
  }
  return false;
}

for (const wall of [4, 3, 5, 6, 7]) {
  for (const stage of [0, 1, 2, 3]) {
    for (const [choice, dx, dy] of CHOICES) {
      if (done.has(`${wall} ${stage} ${choice}`)) continue;
      const head = 12 + stage;
      const jump: P = [head + dx, 6 + dy];
      const moves = [...line(stage), jump];
      let g = newGame({ width: W, height: H });
      for (const p of blue) g.dots[at(p)] = 1;
      for (const p of red(wall)) g.dots[at(p)] = 2;
      g = { ...g, turn: 2 };
      // A stage that runs into the wall's own dots does not exist.
      if (!moves.every((m) => { const ok = isLegal(g, at(m)); if (ok) g = play(g, at(m)); return ok; })) continue;
      const near = [...g.dots.keys()].filter((i) => isLegal(g, i) && g.dots.some((d, j) => {
        const [x, y] = xy(j);
        return d === 1 && y <= 7 && Math.max(Math.abs(x - xy(i)[0]), Math.abs(y - xy(i)[1])) <= 3;
      }));
      // The most likely escapes first, so that a failing choice is found quickly.
      near.sort((a, b) => Math.hypot(xy(a)[0] - head, xy(a)[1] - 6) - Math.hypot(xy(b)[0] - head, xy(b)[1] - 6));
      const escapes: P[] = [];
      let tried = 0;
      for (const reply of near) {
        tried++;
        if (!(await refuted(wall, [...moves, xy(reply)]))) escapes.push(xy(reply));
        if (escapes.length >= 3) break;
      }
      const record = { wall, stage, choice, jump, wins: escapes.length === 0, tried, replies: near.length, escapes };
      appendFileSync(out, JSON.stringify(record) + '\n');
      console.log(`wall ${wall} stage ${stage} ${choice} (${jump}): ${record.wins ? 'wins' : 'escapes ' + JSON.stringify(escapes)}`);
    }
  }
}
engine.stdin.end();
