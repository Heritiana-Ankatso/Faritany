import { describe, expect, it } from 'vitest';
import { Game, newGame, play, requestStop, replay, resign, score, isFree, winner, Player } from '../src';

/**
 * Build a game from a picture: '.' empty, 'x' player 1, 'o' player 2.
 * Dots are set directly, so no capture is resolved until the next move.
 */
function board(rows: string[], turn: Player = 1, captureAgain = false): Game {
  const g = newGame({ width: rows[0].length, height: rows.length, captureAgain });
  rows.join('').split('').forEach((c, i) => (g.dots[i] = c === 'x' ? 1 : c === 'o' ? 2 : 0));
  g.turn = turn;
  return g;
}
const at = (g: Game, x: number, y: number) => y * g.options.width + x;
const move = (g: Game, x: number, y: number) => play(g, at(g, x, y));

describe('capture', () => {
  it('captures a dot with a four-dot diamond (diagonal links)', () => {
    let g = board(['.....', '..x..', '.xo..', '..x..', '.....']);
    g = move(g, 3, 2);
    expect(score(g, 1)).toBe(1);
    expect(g.captures).toHaveLength(1);
    expect(g.captures[0].points).toEqual([at(g, 2, 2)]);
    expect(g.turn).toBe(2);
  });

  it('does not use the edge of the board as a wall', () => {
    let g = board(['ox...', '.....', '.....']);
    g = move(g, 0, 1);
    expect(score(g, 1)).toBe(0);
  });

  it('closes empty points inside the captured area to both players', () => {
    let g = board(['......', '..xx..', '.xo...', '..xx..', '......']);
    g = move(g, 4, 2);
    expect(score(g, 1)).toBe(1);
    expect(isFree(g, at(g, 3, 2))).toBe(false);
    expect(() => move(g, 3, 2)).toThrow();
  });

  it('counts several areas closed by one dot', () => {
    let g = board(['.......', '..x.x..', '.xo.ox.', '..x.x..', '.......']);
    g = move(g, 3, 2);
    expect(score(g, 1)).toBe(2);
    expect(g.captures).toHaveLength(2);
  });
});

describe('empty loops (traps)', () => {
  const loop = ['.....', '..x..', '.x.x.', '..x..', '.....'];

  it('leaves an empty loop open', () => {
    const g = move(board(loop), 0, 0);
    expect(isFree(g, at(g, 2, 2))).toBe(true);
    expect(g.captures).toHaveLength(0);
  });

  it('captures an enemy dot played inside, even with captureAgain on', () => {
    for (const again of [false, true]) {
      const g = move(board(loop, 2, again), 2, 2);
      expect(score(g, 1)).toBe(1);
      expect(g.turn).toBe(1);
    }
  });

  it('is beaten when the dot played inside captures a wall dot', () => {
    // o at (2,2) completes a diamond round the x at (3,2).
    const start = board(['......', '..xo..', '.x.xo.', '..xo..', '......'], 2);
    const g = move(start, 2, 2);
    expect(score(g, 2)).toBe(1);
    expect(score(g, 1)).toBe(0);
  });
});

describe('capturing back', () => {
  it('keeps a captured dot with its captor when the captor is surrounded in turn', () => {
    // x at (3,3) is already held by the o diamond; x then surrounds the diamond.
    const rows = [
      '.......',
      '...x...',
      '..xox..',
      '.xo.ox.',
      '..xox..',
      '.......',
      '.......',
    ];
    let g = board(rows, 2);
    g.dots[at(g, 3, 3)] = 1;
    g.territory[at(g, 3, 3)] = 2;
    g.captures = [{ owner: 2, points: [at(g, 3, 3)] }];
    expect(score(g, 2)).toBe(1);
    g = move(g, 0, 0);
    g = move(g, 3, 5);
    expect(score(g, 1)).toBe(4);
    expect(score(g, 2)).toBe(1); // the dot at (3,3) is gone for good
    expect(g.territory[at(g, 3, 3)]).toBe(2);
  });
});

describe('inside a captured area', () => {
  // A big blue wall with a blue diamond nested in it and one red dot.
  const nested = [
    '.........',
    '.xxxxxxx.',
    '.x.....x.',
    '.x..x..x.',
    '.xox.x.x.',
    '.x..x..x.',
    '.x.....x.',
    '.xxx.xxx.',
    '.........',
  ];

  it('closes nested loops and own dots to both players', () => {
    const g = move(board(nested), 4, 7);
    expect(score(g, 1)).toBe(1);
    expect(g.captures).toHaveLength(1);
    for (const [x, y] of [[4, 4], [2, 2], [6, 6]]) expect(isFree(g, at(g, x, y))).toBe(false);
    expect(g.territory[at(g, 4, 3)]).toBe(1);
    expect(g.territory[at(g, 1, 1)]).toBe(0);
  });

  it('leaves a friendly-only loop that shares the wall open, as a trap', () => {
    const g = move(board(['.......', '..x.x..', '.xo....', '..x.x..', '.......', '.......']), 3, 2);
    expect(score(g, 1)).toBe(1);
    expect(isFree(g, at(g, 4, 2))).toBe(true);
    const h = move(board(['.......', '..x.x..', '.xox.x.', '..x.x..', '.......'], 1), 0, 0);
    expect(isFree(h, at(h, 4, 2))).toBe(true);
  });
});

describe('starting position', () => {
  it('is empty by default, or the cross on the centre', () => {
    expect(newGame({ width: 5, height: 5 }).dots.some((d) => d !== 0)).toBe(false);
    const g = newGame({ width: 6, height: 6, start: 'cross' });
    expect([at(g, 2, 2), at(g, 3, 2), at(g, 2, 3), at(g, 3, 3)].map((i) => g.dots[i])).toEqual([1, 2, 2, 1]);
    expect(g.turn).toBe(1);
    expect(g.moves).toHaveLength(0);
  });
});

describe('turns and end of game', () => {
  const nearly = ['.....', '..x..', '.xo..', '..x..', '.....'];

  it('alternates by default and repeats the turn with captureAgain', () => {
    expect(move(board(nearly, 1, false), 3, 2).turn).toBe(2);
    expect(move(board(nearly, 1, true), 3, 2).turn).toBe(1);
  });

  it('ends when both players ask to stop; a move cancels a request', () => {
    let g = requestStop(newGame(), 1);
    expect(g.over).toBe(false);
    g = play(g, 0);
    g = requestStop(g, 2);
    expect(g.over).toBe(false);
    g = requestStop(g, 1);
    expect(g.over).toBe(true);
    expect(winner(g)).toBe(0);
    expect(() => play(g, 1)).toThrow();
  });

  it('ends when a player resigns, the other winning whatever the score', () => {
    const g = resign(play(newGame(), 0), 2);
    expect(g.over).toBe(true);
    expect(g.resigned).toBe(2);
    expect(winner(g)).toBe(1);
    expect(() => play(g, 1)).toThrow();
    // Once over, nothing more happens.
    expect(resign(g, 1)).toBe(g);
    expect(requestStop(g, 1)).toBe(g);
  });

  it('ends when no free point is left', () => {
    const g = replay({ width: 3, height: 3 }, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(g.over).toBe(true);
  });

  it('replays a game without changing the earlier positions', () => {
    const first = newGame({ width: 5, height: 5 });
    play(first, 12);
    expect(first.dots[12]).toBe(0);
    expect(replay({ width: 5, height: 5 }, [12, 7]).moves).toEqual([12, 7]);
  });
});
