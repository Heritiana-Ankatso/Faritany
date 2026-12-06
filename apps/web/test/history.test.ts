import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_OPTIONS, newGame, play } from '@faritany/rules';
import { allGames, exportAll, keepGame } from '../src/history';
import { readRecord, writeRecord } from '../src/record';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    get length() { return store.size; },
    key: (i: number) => [...store.keys()][i] ?? null,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
});

const options = { ...DEFAULT_OPTIONS, width: 7, height: 7 };
const record = (n: number) => {
  let g = newGame(options);
  for (let i = 0; i < n; i++) g = play(g, g.moves.length + 10);
  return writeRecord(g, { Date: '2026-12-06' });
};

describe('game history', () => {
  it('keeps one entry per game and updates it as the game goes on', () => {
    keepGame(200, record(2));
    keepGame(100, record(1));
    keepGame(200, record(3));
    expect(allGames().map((e) => e.id)).toEqual([100, 200]);
    expect(readRecord(allGames()[1].record).game.moves).toHaveLength(3);
  });

  it('exports every game, oldest first, each readable on its own', () => {
    keepGame(200, record(2));
    keepGame(100, record(1));
    const parts = exportAll().split(/\n\n(?=\[Game )/);
    expect(parts).toHaveLength(2);
    expect(parts.map((p) => readRecord(p).game.moves.length)).toEqual([1, 2]);
  });

  it('ignores unrelated storage', () => {
    store.set('faritany.game', '{}');
    expect(allGames()).toEqual([]);
  });
});
