// Owner's drawing C (mampisafidy), offset by 4 from the grid's top-left red dot.
import { newGame, play, isLegal, score, type Game, type Player } from '../../../packages/rules/src/index.ts';
const W = 12, H = 12, at = (x: number, y: number) => (y + 4) * W + x + 4;
const xy = (i: number) => `(${(i % W) - 4},${Math.floor(i / W) - 4})`;
const g: Game = newGame({ width: W, height: H });
for (const [x, y] of [[1,0],[2,1],[1,2],[3,2]]) g.dots[at(x, y)] = 1;
for (const [x, y] of [[0,0],[1,1],[2,2]]) g.dots[at(x, y)] = 2;
g.turn = 2;
const free = (h: Game) => [...h.dots.keys()].filter((i) => isLegal(h, i));
const captures = (h: Game, p: Player) => free(h)
  .map((i) => [i, score(play({ ...h, turn: p }, i), p) - score(h, p)])
  .filter(([, n]) => n > 0).map(([i, n]) => `${xy(i)}=${n}`);
console.log('blue capture points', captures(g, 1), 'red capture points', captures(g, 2));
const left: Record<string, string[]> = {};
let escapes = 0, redTakes = 0;
for (const r of free(g)) {
  const a = play(g, r);
  if (score(a, 2) > 0) redTakes++;
  const c = captures(a, 1);
  if (c.length === 0) escapes++;
  if (c.length < 2) left[xy(r)] = c;
}
console.log('red replies tried', free(g).length, 'escapes', escapes, 'red captures', redTakes);
console.log('replies that remove one threat', left);
