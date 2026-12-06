// Exact check of the owner's n'aiza n'aiza drawings of 6 December 2026, judged by
// the rules core alone. "?" marks the owner's closing points (empty).
//   Red captures within `andro` own moves although Blue moves first, and Blue
//   needs `blueAndro` unanswered moves to capture anything.
//   node docs/lessons/drawings/naiza-check.ts
import { readFileSync } from 'node:fs';
import { isFree, newGame, play, type Game, type Player } from '../../../packages/rules/src/index.ts';

const M = 3; // empty margin round a drawing
export function load(rows: string[]) {
  const width = rows[0].length + 2 * M;
  const g = newGame({ width, height: rows.length + 2 * M });
  const marks: number[] = [];
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    const i = (y + M) * width + x + M;
    if (c === 'B') g.dots[i] = 1;
    if (c === 'R') g.dots[i] = 2;
    if (c === '?') marks.push(i);
  }));
  return { g, marks };
}

const free = (g: Game) => [...g.dots.keys()].filter((i) => isFree(g, i));
const move = (g: Game, p: Player, i: number) => play({ ...g, turn: p, over: false }, i);
const holds = (g: Game, p: Player) => g.dots.some((d, i) => d !== 0 && d !== p && g.territory[i] === p);

/** A closing point of two dots of the same wall touches at least two of them. */
function near(g: Game, p: Player, i: number): boolean {
  const w = g.options.width;
  let n = 0;
  for (const d of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) if (g.dots[i + d] === p) n++;
  return n >= 2;
}

const captureNow = (g: Game) => free(g).find((i) => near(g, 2, i) && holds(move(g, 2, i), 2));

/** Red to move: can Red capture within `n` own moves, whatever Blue does? */
function red(g: Game, n: number, order: number[]): boolean {
  if (captureNow(g) !== undefined) return true;
  if (n === 1) return false;
  return [...new Set([...order, ...free(g)])].some((i) => isFree(g, i) && blue(move(g, 2, i), n - 1, order));
}

/** Blue to move: does every Blue move (or a pass) fail to stop Red? */
function blue(g: Game, n: number, order: number[]): boolean {
  const still = (h: Game) => !holds(h, 1) && red(h, n, order);
  if (!still(g)) return false;
  return free(g).every((i) => still(move(g, 1, i)));
}

/** Fewest unanswered moves for `p` to capture something (up to `max`). */
function andro(g: Game, p: Player, max: number): number | null {
  const useful = (h: Game) => free(h).filter((i) => {
    const w = h.options.width;
    return [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1].some((d) => h.dots[i + d] === p);
  });
  const reach = (h: Game, n: number): boolean => useful(h).some((i) => {
    const next = move(h, p, i);
    return holds(next, p) || (n > 1 && reach(next, n - 1));
  });
  for (let n = 1; n <= max; n++) if (reach(g, n)) return n;
  return null;
}

const here = new URL('.', import.meta.url);
for (const d of JSON.parse(readFileSync(new URL('naiza-diagrams.json', here), 'utf8'))) {
  const { g, marks } = load(d.rows);
  const w = g.options.width;
  const xy = (i: number) => `(${(i % w) - M},${Math.floor(i / w) - M})`;
  console.log(d.name, {
    redAndro: andro(g, 2, 3),
    blueAndro: andro(g, 1, 4),
    claimedRed: d.andro,
    claimedBlue: d.blueAndro,
    redWinsWithBlueToMove: blue(g, d.andro, marks),
    ownersPoints: marks.map(xy).join(' '),
  });
}
