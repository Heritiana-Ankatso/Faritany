import { beforeAll, describe, expect, it } from 'vitest';
import { newGame } from '@faritany/rules';

// The view draws on a canvas; here a canvas of a given size whose drawing does nothing.
const noop = new Proxy({}, { get: () => () => undefined, set: () => true });
function canvas(w: number, h: number) {
  return { clientWidth: w, clientHeight: h, width: 0, height: 0, getContext: () => noop } as unknown as HTMLCanvasElement;
}

let View: typeof import('../src/view').View;
beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  g.window = { devicePixelRatio: 1 };
  g.document = { documentElement: {} };
  g.getComputedStyle = () => ({ getPropertyValue: () => '' });
  globalThis.Path2D ??= class { moveTo() {} lineTo() {} closePath() {} } as unknown as typeof Path2D;
  ({ View } = await import('../src/view'));
});

type Inside = { xy(i: number): [number, number] };

describe('the board view', () => {
  it('turns a long page across a wide screen, and only when asked to', () => {
    const game = newGame({ width: 32, height: 39 });
    const wide = new View(canvas(800, 360), () => game);
    wide.fit();
    expect(wide.isTurned).toBe(false);
    wide.autoTurn = true;
    wide.fit();
    expect(wide.isTurned).toBe(true);
    // A tall screen keeps the long page upright.
    const tall = new View(canvas(390, 680), () => game);
    tall.autoTurn = true;
    tall.fit();
    expect(tall.isTurned).toBe(false);
  });

  it('finds every point where it is drawn, turned or not', () => {
    const game = newGame({ width: 7, height: 11 });
    for (const [w, h] of [[300, 500], [500, 300]]) {
      const v = new View(canvas(w, h), () => game);
      v.autoTurn = true;
      v.fit();
      expect(v.isTurned).toBe(w > h);
      for (let i = 0; i < 77; i++) {
        const [x, y] = (v as unknown as Inside).xy(i);
        expect(v.pointAt(x + 1, y - 1)).toBe(i);
      }
    }
  });

  it('turns the board anticlockwise: the top right point comes to the top left', () => {
    const game = newGame({ width: 7, height: 11 });
    const v = new View(canvas(500, 300), () => game);
    v.autoTurn = true;
    v.fit();
    const at = (i: number) => (v as unknown as Inside).xy(i);
    const [x0, y0] = at(6); // column 7, row 1
    const [x1, y1] = at(0); // column 1, row 1
    expect(x0).toBeCloseTo(x1);
    expect(y0).toBeLessThan(y1);
    expect(x0).toBeLessThan(at(7 * 10 + 6)[0]); // row 11 lies to the right of row 1
  });

  it('shows a page larger with less margin around it', () => {
    const game = newGame({ width: 20, height: 24 });
    const v = new View(canvas(393, 680), () => game);
    v.fit();
    // 393 px across 19 squares and three quarters of a square either side.
    expect(v.spacing).toBeCloseTo(393 / 20.5, 3);
  });
});
