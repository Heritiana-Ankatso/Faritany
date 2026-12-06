import { describe, expect, it } from 'vitest';
import { newGame } from '@faritany/rules';
import { captureMoves, nextCapture, previousCapture } from '../src/capture-jump';

const options = { width: 7, height: 7, captureAgain: false, start: 'empty' as const };
const at = (x: number, y: number) => y * options.width + x;

// Blue closes a diamond around Red's (2,2) with move 7; Red closes one around Blue's (5,4) with move 12.
const moves = [
  at(2, 1), at(2, 2), at(1, 2), at(5, 5), at(2, 3), at(5, 0), at(3, 2),
  at(5, 3), at(5, 4), at(4, 4), at(0, 6), at(6, 4),
];

describe('capture moves', () => {
  it('finds the position just after each capturing move', () => {
    expect(captureMoves(options, moves)).toEqual([7, 12]);
  });

  it('finds nothing in a game without captures', () => {
    expect(captureMoves(options, moves.slice(0, 6))).toEqual([]);
    expect(captureMoves(newGame(options).options, [])).toEqual([]);
  });

  it('steps to the previous and next capture from any position', () => {
    const caps = [7, 12];
    expect(previousCapture(caps, 12)).toBe(7);
    expect(previousCapture(caps, 13)).toBe(12);
    expect(previousCapture(caps, 7)).toBeNull();
    expect(previousCapture(caps, 0)).toBeNull();
    expect(nextCapture(caps, 0)).toBe(7);
    expect(nextCapture(caps, 7)).toBe(12);
    expect(nextCapture(caps, 12)).toBeNull();
    expect(nextCapture([], 3)).toBeNull();
  });
});
