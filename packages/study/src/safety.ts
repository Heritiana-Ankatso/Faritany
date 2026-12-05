// Links between a player's dots, and which dots are safe for good.
//
// The owner's observation: some links let the enemy through and others form walls.
// An enemy wall can pass between two of my dots only by crossing a diagonal link.

import { other, type Game, type Player } from '../../rules/src/index.ts';

export type LinkNature =
  | 'wall'        // nothing can ever pass
  | 'permeable'   // the enemy can still cross, or already has
  | 'none';       // the two points do not touch

const mine = (g: Game, p: Player, i: number) => g.dots[i] === p && g.territory[i] !== other(p);

/** The nature of the link between two dots of `p`. */
export function linkNature(g: Game, p: Player, a: number, b: number): LinkNature {
  const w = g.options.width;
  const dx = (b % w) - (a % w);
  const dy = Math.floor(b / w) - Math.floor(a / w);
  if (Math.max(Math.abs(dx), Math.abs(dy)) !== 1) return 'none';
  if (dx === 0 || dy === 0) return 'wall'; // side by side
  // Diagonal: the enemy crosses only by holding both other corners of the square.
  const corners = [a + dx, a + dy * w];
  const closed = corners.some((c) => mine(g, p, c) || g.territory[c] === p);
  return closed ? 'wall' : 'permeable';
}

/**
 * Dots of `p` joined to the outer line by walls. A dot on the outer line can never be
 * captured, and no enemy wall can get between it and the dots walled to it.
 */
export function anchored(g: Game, p: Player): Set<number> {
  const { width: w, height: h } = g.options;
  const out = new Set<number>();
  const queue: number[] = [];
  const add = (i: number) => {
    if (!out.has(i) && mine(g, p, i)) {
      out.add(i);
      queue.push(i);
    }
  };
  for (let x = 0; x < w; x++) { add(x); add((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { add(y * w); add(y * w + w - 1); }
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    const x = i % w;
    const y = (i - x) / w;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h) continue;
        const j = i + dy * w + dx;
        if (mine(g, p, j) && linkNature(g, p, i, j) === 'wall') add(j);
      }
    }
  }
  return out;
}
