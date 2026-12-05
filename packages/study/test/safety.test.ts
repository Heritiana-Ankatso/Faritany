import { describe, expect, it } from 'vitest';
import { isLegal, newGame, play } from '../../rules/src/index.ts';
import { fromDots } from '../src/patterns.ts';
import { anchored, linkNature } from '../src/safety.ts';

const at = (x: number, y: number) => y * 8 + x;

describe('links and safety', () => {
  it('tells walls from links the enemy can cross', () => {
    const open = fromDots(8, 8, [at(2, 2), at(3, 3)], []);
    expect(linkNature(open, 1, at(2, 2), at(3, 3))).toBe('permeable');
    const filled = fromDots(8, 8, [at(2, 2), at(3, 3), at(3, 2)], []);
    expect(linkNature(filled, 1, at(2, 2), at(3, 3))).toBe('wall');
    expect(linkNature(filled, 1, at(2, 2), at(3, 2))).toBe('wall');
  });

  it('never loses an anchored dot, in random games on small boards', () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    let checked = 0;
    let lost = 0;
    for (let game = 0; game < 120; game++) {
      let g = newGame({ width: 4 + random(6), height: 4 + random(6) });
      const safe = [new Set<number>(), new Set<number>(), new Set<number>()];
      while (!g.over) {
        const free = [...g.dots.keys()].filter((i) => isLegal(g, i));
        g = play(g, free[random(free.length)]);
        for (const p of [1, 2] as const) {
          for (const i of safe[p]) if (g.territory[i] !== 0 && g.territory[i] !== p) lost++;
          for (const i of anchored(g, p)) safe[p].add(i);
        }
      }
      checked += safe[1].size + safe[2].size;
    }
    expect(lost).toBe(0);
    expect(checked).toBeGreaterThan(500);
  }, 30000);
});
