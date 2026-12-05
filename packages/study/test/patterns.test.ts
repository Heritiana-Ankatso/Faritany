import { describe, expect, it } from 'vitest';
import { canonical, classify, fromDots, minimise } from '../src/patterns.ts';

// The owner's drawings, moved away from the edge. Red is to play.
const W = 16;
const at = ([x, y]: number[]) => (y + 2) * W + x + 2;
const position = (blue: number[][], red: number[][]) => fromDots(W, 16, blue.map(at), red.map(at));

const naiza = () => position(
  [[2, 0], [4, 0], [1, 1], [5, 1], [1, 2], [5, 2], [2, 3], [5, 3], [3, 4], [4, 4]],
  [[2, 1], [4, 1], [2, 2], [3, 2], [4, 2], [0, 3], [1, 3], [4, 3], [0, 4], [5, 4]],
);
const fork = () => position([[1, 0], [2, 1], [1, 2], [3, 2]], [[0, 0], [1, 1], [2, 2]]);

describe('the owner\'s drawings', () => {
  it("reads the three closing spots as n'aiza n'aiza", () => {
    const p = classify(naiza(), 1)!;
    expect(p.kind).toBe('naiza');
    expect(p.threats.map((t) => t.dots.length)).toEqual([6, 6, 6]);
  });

  it('reads the two separate threats as mampisafidy', () => {
    const p = classify(fork(), 1)!;
    expect(p.kind).toBe('fork');
    expect(p.threats.map((t) => t.dots.length)).toEqual([1, 1]);
  });

  it('drops dots the pattern does not need', () => {
    const g = fork();
    const d = minimise(g, classify(g, 1)!);
    expect(d.dots.filter((c) => c[2] === 0)).toHaveLength(4);
    expect(d.dots.filter((c) => c[2] === 1)).toHaveLength(2);
    expect(d.closes).toHaveLength(2);
  });

  it('gives mirrored positions the same form', () => {
    const g = fork();
    const mirrored = position([[2, 0], [1, 1], [2, 2], [0, 2]], [[3, 0], [2, 1], [1, 2]]);
    expect(canonical(minimise(mirrored, classify(mirrored, 1)!))).toBe(canonical(minimise(g, classify(g, 1)!)));
  });

  it('sees no pattern when one move blocks the only closing point', () => {
    expect(classify(position([[1, 0], [0, 1], [2, 1]], [[1, 1]]), 1)).toBeNull();
  });
});
