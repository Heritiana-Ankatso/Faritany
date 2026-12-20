import { describe, expect, it } from 'vitest';
import { newGame, play, replay, requestStop, resign, score } from '@faritany/rules';
import { exportAllOf } from '../src/history';
import { localDate, readRecord, readRecords, writeRecord } from '../src/record';

const small = { width: 5, height: 5, start: 'empty' as const, captureAgain: false };

describe('game records', () => {
  it('writes an unfinished game with Result * and no Winner', () => {
    const text = writeRecord(replay(small, [0, 6, 12]), { Blue: 'Player' });
    expect(text).toContain('[Result "*"]');
    expect(text).not.toContain('Winner');
    expect(text).toContain('B 1-1  R 2-2  B 3-3');
  });

  it('writes the score and the winner of a game both players stopped', () => {
    let g = replay(small, [0, 6]);
    g = requestStop(requestStop(g, 1), 2);
    const text = writeRecord(g, {}, [[2, 1], [2, 2]]);
    expect(text).toContain('[Result "0-0"]');
    expect(text).toContain('[Winner "Draw"]');
    expect(text.trim().endsWith('B stop  R stop')).toBe(true);
    const back = readRecord(text);
    expect(back.game.over).toBe(true);
    expect(back.record.stops).toEqual([[2, 1], [2, 2]]);
  });

  it('writes and reads a resignation', () => {
    const g = resign(replay(small, [0, 6, 12]), 2);
    const text = writeRecord(g, {});
    expect(text).toContain('[Winner "Blue"]');
    expect(text.trim().endsWith('R resign')).toBe(true);
    const back = readRecord(text);
    expect(back.game.over).toBe(true);
    expect(back.game.resigned).toBe(2);
    expect(back.game.moves).toEqual([0, 6, 12]);
    // No move after the end of the game.
    expect(() => readRecord(text + ' B 5-5')).toThrow();
  });

  it('keeps an unanswered request to stop open, as in the game', () => {
    const g = requestStop(replay(small, [0, 6]), 1);
    const back = readRecord(writeRecord(g, {}, [[2, 1]]));
    expect(back.game.over).toBe(false);
    expect(back.game.stopRequests).toEqual([1]);
  });

  it('does not let tags overwrite the result', () => {
    const text = writeRecord(replay(small, [0]), { Result: '9-9', Winner: 'Red' });
    expect(text).toContain('[Result "*"]');
    expect(text).not.toContain('9-9');
  });

  it('writes a loaded game again as it was, names and date included', () => {
    const text = writeRecord(resign(replay(small, [0, 6, 12]), 2), { Blue: 'Player', Red: 'KataGoDots 8s', Date: '2026-12-19' });
    const { record, game } = readRecord(text);
    expect(writeRecord(game, record.tags, record.stops)).toBe(text);
  });

  it('reads every game of an export of all games, and a note before them', () => {
    const a = writeRecord(replay(small, [0, 6]), { Date: '2026-12-19' });
    const b = writeRecord(resign(replay({ ...small, width: 7 }, [3, 4, 10]), 1), { Date: '2026-12-20' });
    const text = 'Games I played\n\n' + exportAllOf([a, b]);
    const read = readRecords(text);
    expect(read.length).toBe(2);
    expect(read.every((r) => r.ok)).toBe(true);
    if (read[0].ok && read[1].ok) {
      expect(read[0].game.moves).toEqual([0, 6]);
      expect(read[1].record.options.width).toBe(7);
      expect(read[1].game.resigned).toBe(1);
      expect(read[1].record.tags.Date).toBe('2026-12-20');
    }
    // A whole export cannot be read as a single game.
    expect(() => readRecord(text)).toThrow();
  });

  it('reports a broken record without losing the others', () => {
    const a = writeRecord(replay(small, [0, 6]), {});
    const read = readRecords(a + '\n[Game "Faritany"]\n[Board "5x5"]\n\nB 1-1 R 1-1\n' + a);
    expect(read.map((r) => r.ok)).toEqual([true, false, true]);
  });

  it('reads a bare list of moves as one game', () => {
    const read = readRecords('B 1-1 R 2-2');
    expect(read.length).toBe(1);
    expect(read[0].ok && read[0].game.moves.length).toBe(2);
  });

  it('round-trips a large game', () => {
    let g = newGame({ width: 32, height: 39, start: 'cross' });
    for (let k = 0; k < 200; k++) {
      const free = [...g.dots.keys()].filter((i) => g.dots[i] === 0 && g.territory[i] === 0);
      g = play(g, free[(k * 7919) % free.length]);
    }
    const back = readRecord(writeRecord(g, {}));
    expect(back.game.moves).toEqual(g.moves);
    expect(score(back.game, 1)).toBe(score(g, 1));
  });

  it('dates a game by the device clock, not by UTC', () => {
    // 01:30 on 20 December in Antananarivo (UTC+3) is still 19 December in UTC.
    const d = new Date(2026, 11, 20, 1, 30);
    expect(localDate(d)).toBe('2026-12-20');
  });
});
