// Finds the two teaching patterns in a position, with the rules core as judge.
//
// Both are about the position just after the attacker's move, defender to play:
//   naiza  ("n'aiza n'aiza")  the same dots can be closed at several points;
//   fork   ("mampisafidy")    different dots can be closed, each at its own point.
// In both, no single defending move stops every capture, and the defender has no
// capture of their own.

import { isFree, newGame, other, play, type Game, type Player } from '../../rules/src/index.ts';

export type Kind = 'naiza' | 'fork';
export interface Threat {
  at: number;
  dots: number[]; // enemy dots captured by playing there
}
export interface Pattern {
  kind: Kind;
  attacker: Player;
  threats: Threat[];
}

const AROUND = [-1, 0, 1];

function neighbours(g: Game, i: number, p: Player): number {
  const { width: w, height: h } = g.options;
  const x = i % w;
  const y = Math.floor(i / w);
  let n = 0;
  for (const dy of AROUND) {
    for (const dx of AROUND) {
      const X = x + dx;
      const Y = y + dy;
      if ((dx || dy) && X >= 0 && Y >= 0 && X < w && Y < h) {
        const j = Y * w + X;
        // A dot held by the enemy no longer builds walls.
        if (g.dots[j] === p && g.territory[j] !== other(p)) n++;
      }
    }
  }
  return n;
}

/** Chebyshev distance between two points. */
export function distance(width: number, a: number, b: number): number {
  return Math.max(Math.abs((a % width) - (b % width)), Math.abs(Math.floor(a / width) - Math.floor(b / width)));
}

/** Enemy dots `p` would newly hold by playing at `i`. */
export function taken(g: Game, p: Player, i: number): number[] {
  const next = play({ ...g, turn: p, over: false }, i);
  const out: number[] = [];
  for (let j = 0; j < next.dots.length; j++) {
    if (next.dots[j] === other(p) && next.territory[j] === p && g.territory[j] !== p) out.push(j);
  }
  return out;
}

/** Points where `p` would capture at once. A closing point touches two dots of the wall. */
export function threats(g: Game, p: Player, where?: (i: number) => boolean): Threat[] {
  const out: Threat[] = [];
  for (let i = 0; i < g.dots.length; i++) {
    if (!isFree(g, i) || (where && !where(i)) || neighbours(g, i, p) < 2) continue;
    const dots = taken(g, p, i);
    if (dots.length) out.push({ at: i, dots });
  }
  return out;
}

const overlaps = (a: number[], b: number[]) => a.some((x) => b.includes(x));

function kindOf(list: Threat[]): { kind: Kind; prey: number[]; list: Threat[] } | null {
  if (list.length < 2) return null;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      if (!overlaps(list[i].dots, list[j].dots)) {
        return { kind: 'fork', prey: [...new Set(list.flatMap((t) => t.dots))], list };
      }
    }
  }
  const common = list[0].dots.filter((d) => list.every((t) => t.dots.includes(d)));
  return common.length ? { kind: 'naiza', prey: common, list } : null;
}

/**
 * The pattern held by `attacker` in `g` (defender to play), restricted to
 * closing points accepted by `where`; null if there is none.
 */
export function classify(g: Game, attacker: Player, where?: (i: number) => boolean): Pattern | null {
  const found = kindOf(threats(g, attacker, where));
  if (!found) return null;
  const defender = other(attacker);
  if (threats(g, defender).length) return null;
  const w = g.options.width;
  const involved = [...found.prey, ...found.list.map((t) => t.at)];
  const near = (i: number) => involved.some((j) => distance(w, i, j) <= 3);
  const base: Game = { ...g, turn: defender, over: false };
  for (let r = 0; r < g.dots.length; r++) {
    if (!isFree(g, r) || !near(r)) continue;
    const after = play(base, r);
    const stillTakes = (at: number) => isFree(after, at) && taken(after, attacker, at).some((d) => found.prey.includes(d));
    if (found.list.some((t) => stillTakes(t.at))) continue;
    // The old closing points are gone; look for a new one nearby.
    if (threats(after, attacker, near).some((t) => t.dots.some((d) => found.prey.includes(d)))) continue;
    return null;
  }
  return { kind: found.kind, attacker, threats: found.list };
}

export interface Diagram {
  /** Dots as [x, y, side]: side 0 is the attacker, 1 the defender. */
  dots: [number, number, 0 | 1][];
  /** Closing points. */
  closes: [number, number][];
}

/** A position holding only the dots of a diagram, defender (Red) to play. */
export function fromDots(width: number, height: number, blue: number[], red: number[]): Game {
  const g = newGame({ width, height });
  for (const i of blue) g.dots[i] = 1;
  for (const i of red) g.dots[i] = 2;
  return { ...g, turn: 2 };
}

const signature = (p: Pattern) =>
  `${p.kind} ${p.threats.map((t) => `${t.at}:${[...t.dots].sort((a, b) => a - b)}`).sort().join(' ')}`;

/** Remove every dot the pattern does not need. */
export function minimise(g: Game, found: Pattern): Diagram {
  const { width: w, height: h } = g.options;
  const a = found.attacker;
  const involved = found.threats.flatMap((t) => [t.at, ...t.dots]);
  const wanted = signature(found);
  const points = new Set(found.threats.map((t) => t.at));
  const holds = (list: number[]) => {
    const bare = fromDots(w, h, list.filter((i) => g.dots[i] === a), list.filter((i) => g.dots[i] !== a));
    const got = classify(bare, 1, (i) => points.has(i));
    return got !== null && signature({ ...got, attacker: a }) === wanted;
  };
  let kept: number[] = [];
  for (let i = 0; i < g.dots.length; i++) {
    if (g.dots[i] && g.territory[i] === 0 && involved.some((j) => distance(w, i, j) <= 3)) kept.push(i);
  }
  if (holds(kept)) {
    for (const i of [...kept]) {
      const without = kept.filter((j) => j !== i);
      if (holds(without)) kept = without;
    }
  }
  return {
    dots: kept.map((i) => [i % w, Math.floor(i / w), g.dots[i] === a ? 0 : 1]),
    closes: [...points].map((i) => [i % w, Math.floor(i / w)]),
  };
}

/** One text form for a diagram and all its turns and mirror images. */
export function canonical(d: Diagram): string {
  let best = '';
  for (let s = 0; s < 8; s++) {
    const turn = (x: number, y: number): [number, number] => {
      const X = s & 1 ? -x : x;
      const Y = s & 2 ? -y : y;
      return s & 4 ? [Y, X] : [X, Y];
    };
    const cells = [
      ...d.dots.map(([x, y, side]) => [...turn(x, y), side === 0 ? 'A' : 'D'] as const),
      ...d.closes.map(([x, y]) => [...turn(x, y), '*'] as const),
    ];
    const minX = Math.min(...cells.map((c) => c[0]));
    const minY = Math.min(...cells.map((c) => c[1]));
    const width = Math.max(...cells.map((c) => c[0])) - minX + 1;
    const height = Math.max(...cells.map((c) => c[1])) - minY + 1;
    const rows = Array.from({ length: height }, () => Array<string>(width).fill('.'));
    for (const [x, y, ch] of cells) rows[y - minY][x - minX] = ch;
    const text = rows.map((r) => r.join('')).join('\n');
    if (!best || text < best) best = text;
  }
  return best;
}
