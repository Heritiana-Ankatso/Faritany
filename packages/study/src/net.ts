// "Nets": a capture prepared at long range. Two dots with a gap that can be
// joined at two different points are as good as joined, since the opponent can
// take only one of them. Enemy dots ringed by dots and such links are in a net
// before any wall is drawn.

import { isFree, other, type Game, type Player } from '../../rules/src/index.ts';

export interface Link {
  from: number;
  to: number;
  /** Two separate runs of private points, either of which joins the ends. */
  by: [number[], number[]];
}

function around(g: Game, i: number): number[] {
  const { width: w, height: h } = g.options;
  const x = i % w;
  const y = Math.floor(i / w);
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if ((dx || dy) && x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h) out.push((y + dy) * w + x + dx);
    }
  }
  return out;
}

/** A shortest run of free points joining `a` to `b`, or null. */
function join(g: Game, a: number, b: number, d: number, used: Set<number>): number[] | null {
  const w = g.options.width;
  const gap = (i: number, j: number) => Math.max(Math.abs((i % w) - (j % w)), Math.abs(Math.floor(i / w) - Math.floor(j / w)));
  // Each step must get one point closer to `b`.
  const walk = (from: number, left: number): number[] | null => {
    if (left === 1) return gap(from, b) === 1 ? [] : null;
    for (const j of around(g, from)) {
      if (!isFree(g, j) || used.has(j) || gap(j, a) !== d - left + 1 || gap(j, b) !== left - 1) continue;
      const rest = walk(j, left - 1);
      if (rest) return [j, ...rest];
    }
    return null;
  };
  return walk(a, d);
}

/**
 * Links of `p` between dots up to `reach` points apart that can be joined along
 * two separate runs of free points, no two links sharing a point. Closer pairs
 * are linked first.
 */
export function links(g: Game, p: Player, reach = 2): Link[] {
  const { width: w } = g.options;
  const mine = (i: number) => g.dots[i] === p && g.territory[i] !== other(p);
  const dots = [...g.dots.keys()].filter(mine);
  const out: Link[] = [];
  const used = new Set<number>();
  for (let d = 2; d <= reach; d++) {
    for (const a of dots) {
      for (const b of dots) {
        if (b <= a) continue;
        const gap = Math.max(Math.abs((a % w) - (b % w)), Math.abs(Math.floor(a / w) - Math.floor(b / w)));
        // Linked dots still get a further link: it is what closes a ring.
        if (gap !== d) continue;
        if (d === 2 && around(g, a).some((j) => mine(j) && around(g, b).includes(j))) continue;
        const first = join(g, a, b, d, used);
        if (!first) continue;
        const second = join(g, a, b, d, new Set([...used, ...first]));
        if (!second) continue;
        [...first, ...second].forEach((j) => used.add(j));
        out.push({ from: a, to: b, by: [first, second] });
      }
    }
  }
  return out;
}

/** Enemy dots that cannot walk to the edge past `walls`. */
function cutOff(g: Game, p: Player, walls: Set<number>): number[] {
  const { width: w, height: h } = g.options;
  const seen = new Uint8Array(g.dots.length);
  const queue: number[] = [];
  const visit = (i: number) => {
    if (!seen[i] && !walls.has(i)) {
      seen[i] = 1;
      queue.push(i);
    }
  };
  for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    const x = i % w;
    if (x > 0) visit(i - 1);
    if (x < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i + w < g.dots.length) visit(i + w);
  }
  const out: number[] = [];
  g.dots.forEach((d, i) => {
    if (d === other(p) && g.territory[i] !== p && !seen[i]) out.push(i);
  });
  return out;
}

/** Enemy dots netted by `p`: cut off whichever way each link is completed. */
export function netted(g: Game, p: Player, reach = 2): number[] {
  const walls: number[] = [];
  g.dots.forEach((d, i) => {
    if (d === p && g.territory[i] !== other(p)) walls.push(i);
  });
  const list = links(g, p, reach);
  const first = cutOff(g, p, new Set([...walls, ...list.flatMap((l) => l.by[0])]));
  const second = cutOff(g, p, new Set([...walls, ...list.flatMap((l) => l.by[1])]));
  return first.filter((i) => second.includes(i));
}
