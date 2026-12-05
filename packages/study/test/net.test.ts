import { describe, expect, it } from 'vitest';
import { fromDots } from '../src/patterns.ts';
import { links, netted } from '../src/net.ts';

const W = 15;
const at = ([x, y]: number[]) => y * W + x;

describe('nets', () => {
  // Eight anchors with gaps around one enemy dot in the middle.
  const anchors = [[7, 4], [9, 5], [10, 7], [9, 9], [7, 10], [5, 9], [4, 7], [5, 5]];

  it('nets a dot ringed by anchors that can each be joined two ways', () => {
    const g = fromDots(W, 15, anchors.map(at), [at([7, 7])]);
    expect(links(g, 1)).toHaveLength(8);
    expect(netted(g, 1)).toEqual([at([7, 7])]);
  });

  it('does not net it when an anchor is missing', () => {
    expect(netted(fromDots(W, 15, anchors.slice(1).map(at), [at([7, 7])]), 1)).toEqual([]);
  });
});

describe('long shots', () => {
  // Anchors three points apart: no two are near enough for a short link.
  const wide = [[9, 4], [12, 5], [14, 8], [15, 11], [14, 14], [11, 15], [8, 16], [5, 15], [4, 12], [3, 9], [4, 7], [6, 4]];

  it('needs longer links to see a wide ring of anchors', () => {
    const g = fromDots(21, 21, wide.map(([x, y]) => y * 21 + x), [10 * 21 + 9]);
    expect(netted(g, 1, 2)).toEqual([]);
    expect(netted(g, 1, 3)).toEqual([10 * 21 + 9]);
  });
});
