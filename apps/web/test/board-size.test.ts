import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_OPTIONS, SIZES, isLegal, newGame, play, type Game, type Options } from '@faritany/rules';
import { BOARD_LIMITS, KD_MAX, chosenSize, clampSide, kdFits, sizeName, validSide } from '../src/board-size';
import { readRecord, writeRecord } from '../src/record';
import { HostSession, PROTOCOL, gameOf } from '../src/net/protocol';

const { min, max } = BOARD_LIMITS;
/** The corners, the narrowest and widest pages, and odd shapes on either side of KataGoDots' limit. */
const SHAPES: [number, number][] = [[min, min], [max, max], [min, max], [max, min], [KD_MAX, KD_MAX], [KD_MAX + 1, 13], [17, 31]];

/** A game with dots on the four corners and a few in between, all legal. */
function cornersGame(o: Options): Game {
  const { width: w, height: h } = o;
  let g = newGame(o);
  for (const i of [0, w * h - 1, w - 1, (h - 1) * w, Math.floor(h / 2) * w + Math.floor(w / 2)]) {
    if (isLegal(g, i)) g = play(g, i);
  }
  return g;
}

describe('board size choice', () => {
  it('names the three pages and calls anything else custom', () => {
    expect(sizeName(SIZES.small)).toBe('small');
    expect(sizeName(SIZES.medium)).toBe('medium');
    expect(sizeName(SIZES.large)).toBe('large');
    expect(sizeName({ width: 39, height: 32 })).toBe('custom'); // the large page turned is another shape
    expect(sizeName({ width: 13, height: 20 })).toBe('custom');
  });

  it('takes only whole numbers within the limits as typed sides', () => {
    for (const ok of [String(min), String(max), '20', ' 24 ']) expect(validSide(ok)).toBe(true);
    for (const bad of ['', String(min - 1), String(max + 1), '12.5', '-7', '1e1', 'abc', null, undefined]) expect(validSide(bad)).toBe(false);
  });

  it('keeps a typed side within the limits, or falls back', () => {
    expect(clampSide('2', 20)).toBe(min);
    expect(clampSide('500', 20)).toBe(max);
    expect(clampSide('17.4', 20)).toBe(17);
    expect(clampSide('', 20)).toBe(20);
    expect(clampSide('x', 24)).toBe(24);
  });

  it('gives the named size, or the custom numbers', () => {
    expect(chosenSize('large', '7', '7', { width: 9, height: 9 })).toEqual(SIZES.large);
    expect(chosenSize('custom', '25', '30', { width: 9, height: 9 })).toEqual({ width: 25, height: 30 });
    expect(chosenSize('custom', '', '999', { width: 9, height: 11 })).toEqual({ width: 9, height: max });
    expect(chosenSize(null, '', '', { width: 9, height: 9 })).toEqual(SIZES.medium);
  });

  it('lets KataGoDots play up to 39 points each way, the three pages included', () => {
    for (const s of Object.values(SIZES)) expect(kdFits(s)).toBe(true);
    expect(kdFits({ width: KD_MAX, height: KD_MAX })).toBe(true);
    expect(kdFits({ width: KD_MAX + 1, height: 10 })).toBe(false);
    expect(kdFits({ width: 10, height: KD_MAX + 1 })).toBe(false);
  });
});

describe('every offered size works', () => {
  it('stays within what the rules core and the engine accept (3 to 99)', () => {
    expect(min).toBeGreaterThanOrEqual(3);
    expect(max).toBeLessThanOrEqual(99);
    expect(() => newGame({ width: max, height: max })).not.toThrow();
    expect(() => newGame({ width: min, height: min, start: 'cross' })).not.toThrow();
  });

  for (const [w, h] of SHAPES) {
    for (const start of ['empty', 'cross'] as const) {
      it(`${w} × ${h}, ${start} start: plays, saves and reads back, and goes to a second device`, () => {
        const o: Options = { ...DEFAULT_OPTIONS, width: w, height: h, start };
        const g = cornersGame(o);
        expect(g.moves.length).toBeGreaterThanOrEqual(4);
        // The cross start sits in the middle of the board.
        if (start === 'cross') expect(g.dots.filter(Boolean).length).toBe(4 + g.moves.length);

        // Game record: the size is kept and every move comes back.
        const back = readRecord(writeRecord(g, { Blue: 'A', Red: 'B' }));
        expect(back.game.options).toMatchObject({ width: w, height: h, start });
        expect(back.game.moves).toEqual(g.moves);

        // Host game: the guest sees the same board and moves.
        const host = new HostSession('ABCD2345', o, 1);
        host.onOpen('c1');
        host.onText('c1', JSON.stringify({ t: 'hello', v: PROTOCOL, key: 'ABCD2345', token: 'GUEST12345' }));
        let turn = 0;
        for (const m of g.moves) {
          if (turn++ % 2 === 0) expect(host.hostMove(m)).not.toBeNull();
          else host.onText('c1', JSON.stringify({ t: 'move', round: 1, n: host.state.moves.length, p: m }));
        }
        expect(host.state.moves).toEqual(g.moves);
        const state = JSON.parse(JSON.stringify(host.state));
        expect(gameOf(state).options).toMatchObject({ width: w, height: h });
        expect(gameOf(state).moves).toEqual(host.state.moves);
      });
    }
  }

  it('sends even a full 60 × 60 game well within one message', () => {
    const o: Options = { ...DEFAULT_OPTIONS, width: max, height: max };
    const moves = Array.from({ length: max * max }, (_, i) => i);
    const text = JSON.stringify({ t: 'state', state: { round: 1, options: o, moves, stops: [], over: false, host: 1 } });
    expect(text.length).toBeLessThan(1 << 20); // the Android LAN server's limit (WebSocket.MAX_MESSAGE)
  });
});

describe('the board view at the extremes', () => {
  // The same stand-in canvas as view.test.ts.
  const noop = new Proxy({}, { get: () => () => undefined, set: () => true });
  const canvas = (w: number, h: number) =>
    ({ clientWidth: w, clientHeight: h, width: 0, height: 0, getContext: () => noop }) as unknown as HTMLCanvasElement;
  let View: typeof import('../src/view').View;
  beforeAll(async () => {
    const g = globalThis as Record<string, unknown>;
    g.window = { devicePixelRatio: 1 };
    g.document = { documentElement: {} };
    g.getComputedStyle = () => ({ getPropertyValue: () => '' });
    globalThis.Path2D ??= class { moveTo() {} lineTo() {} closePath() {} } as unknown as typeof Path2D;
    ({ View } = await import('../src/view'));
  });

  it('fits and finds every point of the biggest and the thinnest boards', () => {
    for (const [w, h] of [[max, max], [min, max], [max, min]]) {
      const game = newGame({ width: w, height: h });
      for (const [cw, ch] of [[360, 640], [800, 360]]) {
        const v = new View(canvas(cw, ch), () => game);
        v.autoTurn = true;
        v.fit();
        expect(v.spacing).toBeGreaterThan(0);
        for (const i of [0, w - 1, (h - 1) * w, w * h - 1]) {
          const [x, y] = (v as unknown as { xy(i: number): [number, number] }).xy(i);
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(cw);
          expect(y).toBeLessThanOrEqual(ch);
          expect(v.pointAt(x, y)).toBe(i);
        }
      }
    }
  });
});
