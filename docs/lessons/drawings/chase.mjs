// Owner's drawing D: the chase to the edge. Drawing column c, row r -> board (c + 6, r); row 0 is the outer line.
import { spawnSync } from 'node:child_process';
import { newGame, play, isLegal } from '../../../packages/rules/src/index.ts';
import { threats } from '../../../packages/study/src/patterns.ts';
const W = 18, H = 14, at = ([c, r]) => r * W + c + 6, d = (i) => `(${(i % W) - 6},${Math.floor(i / W)})`;
const red = [[0,3],[3,3],[1,4],[2,4],[1,2]], blue = [[1,3],[2,3],[0,4],[0,5],[1,5]];
const moves = [[2,2],[2,1],[3,2],[4,2],[3,1],[3,0],[4,1],[5,1],[4,0]];
let g = newGame({ width: W, height: H });
for (const p of red) g.dots[at(p)] = 2;
for (const p of blue) g.dots[at(p)] = 1;
const show = (l) => l.map((t) => `${d(t.at)} takes ${t.dots.map(d).join('')}`).join('; ') || 'none';
console.log('at the start, Red can capture:', show(threats(g, 2)), '| Blue:', show(threats(g, 1)));
moves.forEach((m, k) => {
  g = play(g, at(m));
  console.log(`${k + 1} ${k % 2 ? 'Red' : 'Blue'} ${m}: Red threatens ${show(threats(g, 2))} | Blue threatens ${show(threats(g, 1))}`);
});
const setup = [`newgame ${W} ${H}`, ...red.map(([c, r]) => `put ${c + 6} ${r} 2`), ...blue.map(([c, r]) => `put ${c + 6} ${r} 1`), 'toplay 1', ...moves.map(([c, r]) => `play ${c + 6} ${r}`)];
// Each green point, if Blue gets it: what does it threaten?
const bin = new URL('../../../engine/target/release/faritany-engine', import.meta.url).pathname;
const solve = (extra, q) => spawnSync(bin, { input: [...setup, ...extra, `solve for 1 nodes 2000000 ${q}`, 'quit'].join('\n') + '\n', timeout: 60000 }).stdout?.toString().split('\n').find((l) => l.includes('nodes'))?.slice(2, 140) ?? 'timed out';
// Red plays somewhere far away, then Blue takes a green point and Red moves first.
console.log('Blue at (5,2), Red to answer:', solve(['play 0 13', 'play 11 2'], 'answer 1 moves 2'), '|', solve(['play 0 13', 'play 11 2'], 'answer 1 moves 3'));
// Red moves 10 on each green point in turn: is Blue's capture still forced?
for (const [c, r] of [[3,4],[4,3],[5,2],[1,1]]) console.log(`Red 10 at green (${c},${r}):`, solve([`play ${c + 6} ${r}`], 'moves 2'));
console.log('--- (5,2) followed up');
const after = ['play 0 13', 'play 11 2', 'play 10 3']; // Red elsewhere, Blue (5,2), Red blocks (4,3)
for (const [n, t] of [['(5,1)', '11 1'], ['(4,2)', '10 2'], ['(3,0)', '9 0']]) console.log('Red dot', n, solve(after, `moves 2 target ${t}`), '|', solve(after, `moves 3 target ${t}`));
