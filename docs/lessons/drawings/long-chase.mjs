// The owner's chase started `k` rows farther from the outer line.
import { newGame, play, isLegal, score } from '../../../packages/rules/src/index.ts';
import { threats } from '../../../packages/study/src/patterns.ts';
const W = 28, H = 24;
for (const k of [0, 2, 4, 6, 8, 10]) {
  const at = ([c, r]) => (r + k) * W + c + 6;
  let g = newGame({ width: W, height: H });
  for (const p of [[0,3],[3,3],[1,4],[2,4],[1,2]]) g.dots[at(p)] = 2;
  for (const p of [[1,3],[2,3],[0,4],[0,5],[1,5]]) g.dots[at(p)] = 1;
  g = play(g, at([2, 2]));
  let ok = true, chased = 0;
  // Each pair of steps climbs one row; stop when Blue stands on the outer line.
  for (let j = 0; ok && 1 - j + k >= 0; j++) {
    for (const [red, blue] of [[[2 + j, 1 - j], [3 + j, 2 - j]], [[4 + j, 2 - j], [3 + j, 1 - j]]]) {
      if (red[1] + k < 0 || blue[1] + k < 0 || !isLegal(g, at(red))) break;
      g = play(g, at(red));
      const t = threats(g, 2);
      if (!(t.length === 1 && t[0].at === at(blue)) || !isLegal(g, at(blue))) { ok = false; break; }
      g = play(g, at(blue));
      chased++;
    }
  }
  // Red to move. Which points give Blue two separate captures, and how large?
  let points = 0; const prey = new Set();
  for (let i = 0; i < g.dots.length; i++) {
    if (!isLegal(g, i)) continue;
    const t = threats(play({ ...g, turn: 1 }, i), 1);
    if (t.some((a) => t.some((b) => !a.dots.some((d) => b.dots.includes(d))))) { points++; t.forEach((x) => x.dots.forEach((d) => prey.add(d))); }
  }
  console.log(`${k} rows farther: chase of ${chased} red moves ${ok ? 'all forcing' : 'BROKE'}; Red to play, Blue has ${points} mampisafidy points reaching ${prey.size} red dots; red now threatens ${threats({ ...g, turn: 2 }, 2).length}`);
}
