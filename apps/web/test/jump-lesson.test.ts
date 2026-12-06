import { isLegal, play } from '@faritany/rules';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/i18n', () => ({ lang: 'en' }));
vi.mock('../src/view', () => ({ View: class {} }));
import { EXERCISES, JUDGE, WIDTH, breakIn, race } from '../src/jump-lesson';

// The study uses a larger board: the lesson's points are shifted by (6, 1). Its
// stage counts the caps after the first, so stage = caps - 1.
const study = readFileSync(new URL('../../../docs/lessons/race-study.jsonl', import.meta.url), 'utf8')
  .trim().split('\n').map((l) => JSON.parse(l));
const row = (wall: number, stage: number, [x, y]: [number, number]) =>
  study.find((r) => r.wall === wall && r.stage === stage && r.jump[0] === x + 6 && r.jump[1] === y + 1);
const position = (wall: number, caps: number) =>
  race(caps).reduce((g, [x, y]) => play(g, y * WIDTH + x), breakIn(wall));

describe('the jump-ahead lesson', () => {
  it('only claims what the race study found', () => {
    for (const x of EXERCISES) {
      const g = position(x.wall, x.caps);
      for (const a of x.answers) expect(row(x.wall, x.caps - 1, a)?.wins).toBe(true);
      for (const [move, reply] of x.wrong) {
        const r = row(x.wall, x.caps - 1, move);
        expect(r?.wins).toBe(false);
        expect(r.escapes).toContainEqual([reply[0] + 6, reply[1] + 1]);
        expect(isLegal(play(g, move[1] * WIDTH + move[0]), reply[1] * WIDTH + reply[0])).toBe(true);
      }
    }
    for (const q of JUDGE) {
      expect(study.some((r) => r.wall === q.wall && r.stage === q.caps - 1 && r.wins)).toBe(q.yes);
    }
  });
});
