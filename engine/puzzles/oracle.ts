// Exact judge for small positions, using only the rules core: every free point of
// the board is tried for both players. Practical up to two attacker moves.

import { isFree, play, type Game, type Player, other } from '../../packages/rules/src/index.ts';

export const free = (g: Game) => [...g.dots.keys()].filter((i) => isFree(g, i));
export const move = (g: Game, p: Player, i: number) => play({ ...g, turn: p, over: false }, i);
/** `p` holds at least one enemy dot. */
export const holds = (g: Game, p: Player) => g.dots.some((d, i) => d === other(p) && g.territory[i] === p);

/** How many of the 8 neighbours of `i` are dots of `p`. */
function touching(g: Game, p: Player, i: number): number {
  const { width: w, height: h } = g.options;
  let n = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = (i % w) + dx;
      const y = Math.floor(i / w) + dy;
      if ((dx || dy) && x >= 0 && y >= 0 && x < w && y < h && g.dots[y * w + x] === p) n++;
    }
  }
  return n;
}

/** `a` can capture with one dot. A closing dot touches two dots of its wall. */
export const canCapture = (g: Game, a: Player) =>
  free(g).some((i) => touching(g, a, i) >= 2 && holds(move(g, a, i), a));

/** `a` to move: can it capture within `n` own moves, whatever the other does? */
export function attack(g: Game, a: Player, n: number): boolean {
  if (canCapture(g, a)) return true;
  return n > 1 && free(g).some((i) => defence(move(g, a, i), a, n - 1));
}

/** The other player to move: does every move, and passing, fail to stop `a`? */
export function defence(g: Game, a: Player, n: number): boolean {
  const still = (h: Game) => !holds(h, other(a)) && attack(h, a, n);
  return still(g) && free(g).every((i) => still(move(g, other(a), i)));
}

/** Fewest unanswered moves in which `p` captures something, up to `max`. */
export function andro(g: Game, p: Player, max: number): number | null {
  const reach = (h: Game, n: number): boolean =>
    free(h).some((i) => {
      if (!touching(h, p, i)) return false;
      const next = move(h, p, i);
      return holds(next, p) || (n > 1 && reach(next, n - 1));
    });
  for (let n = 1; n <= max; n++) if (reach(g, n)) return n;
  return null;
}
