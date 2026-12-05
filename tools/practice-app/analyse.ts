// For each Blue turn of a saved game: which Blue replies still avoid a forced capture, per the solver?
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { newGame, play, isLegal } from '../../packages/rules/src/index.ts';
const W = 28, H = 18, at = ([x, y]: number[]) => y * W + x, XY = (i: number) => [i % W, Math.floor(i / W)];
const rec = JSON.parse(readFileSync(process.argv[2], 'utf8'));
let g = newGame({ width: W, height: H });
for (const p of rec.setup.blue) g.dots[at(p)] = 1;
for (const p of rec.setup.red) g.dots[at(p)] = 2;
g.turn = 2;
const setup = ['newgame 28 18', ...rec.setup.blue.map((p: number[]) => `put ${p.join(' ')} 1`), ...rec.setup.red.map((p: number[]) => `put ${p.join(' ')} 2`), 'toplay 2'];
const dist = (a: number, b: number) => Math.max(Math.abs(XY(a)[0] - XY(b)[0]), Math.abs(XY(a)[1] - XY(b)[1]));
rec.moves.forEach((m: number[], k: number) => {
  g = play(g, at(m));
  const taken = [...g.dots.keys()].filter((i) => g.dots[i] === 1 && g.territory[i] === 2);
  console.log(`${k + 1} ${k % 2 ? 'B' : 'R'} (${m})${taken.length ? '  captured: ' + taken.map((i) => `(${XY(i)})`).join(' ') : ''}`);
});
// positions with Blue to play
const only = Number(process.argv[3]);
const before = rec.moves.slice(0, only);
let h = newGame({ width: W, height: H });
for (const p of rec.setup.blue) h.dots[at(p)] = 1;
for (const p of rec.setup.red) h.dots[at(p)] = 2;
h.turn = 2;
for (const m of before) h = play(h, at(m));
const anchors = [...h.dots.keys()].filter((i) => h.dots[i] === 1 && XY(i)[1] <= 7);
const queries = ['moves 1', 'moves 3', 'moves 3 quiet 2 target 11 6', 'moves 4 quiet 2 target 11 6', 'moves 5 quiet 2 target 11 6', 'moves 5 quiet 3 target 12 6', 'moves 6 quiet 2 target 11 6'];
const left: string[] = [];
const tally: Record<string, number> = {};
for (const i of h.dots.keys()) {
  if (!isLegal(h, i) || !anchors.some((a) => dist(a, i) <= 3)) continue;
  let hit = '';
  for (const q of queries) {
    const r = spawnSync('../../engine/target/release/faritany-engine', { input: [...setup, ...before.map((m: number[]) => `play ${m.join(' ')}`), `play ${XY(i).join(' ')}`, `solve for 2 nodes 4000000 ${q}`, 'quit'].join('\n') + '\n', timeout: 60000 }).stdout?.toString() ?? '';
    if (/^= forced/m.test(r)) { hit = q; break; }
  }
  tally[hit || 'not refuted'] = (tally[hit || 'not refuted'] ?? 0) + 1;
  if (!hit) left.push(`(${XY(i)})`);
}
console.log(`after move ${only}, Blue replies:`, tally, '\nnot refuted:', left.join(' '));
