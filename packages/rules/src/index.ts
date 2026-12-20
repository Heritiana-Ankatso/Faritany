// Faritany rules core. The rules are written out in docs/rules.md.

export type Player = 1 | 2;

export interface Options {
  width: number;   // points across
  height: number;  // points down
  /** A move that captures earns another move. Off: turns always alternate. */
  captureAgain: boolean;
  /** 'cross': four dots, two of each colour, are on the centre before play. */
  start: 'empty' | 'cross';
}

export const SIZES = {
  small: { width: 13, height: 13 },
  medium: { width: 20, height: 24 },
  large: { width: 32, height: 39 },
} as const;

export const DEFAULT_OPTIONS: Options = { ...SIZES.medium, captureAgain: false, start: 'empty' };

export interface Capture {
  owner: Player;
  /** Every point inside the wall: captured dots and empty points. */
  points: number[];
}

export interface Game {
  options: Options;
  /** Per point: 0 empty, else the colour of the dot there. */
  dots: Uint8Array;
  /** Per point: 0 free, else the player whose captured territory it lies in. */
  territory: Uint8Array;
  captures: Capture[];
  turn: Player;
  /** Point indices in the order played. */
  moves: number[];
  /** Players who have asked to stop since the last move. */
  stopRequests: Player[];
  over: boolean;
  /** The player who resigned, when the game ended that way. */
  resigned?: Player;
}

export const other = (p: Player): Player => (p === 1 ? 2 : 1);

export function newGame(options: Partial<Options> = {}): Game {
  const o = { ...DEFAULT_OPTIONS, ...options };
  if (![o.width, o.height].every((n) => Number.isInteger(n) && n >= 3 && n <= 99)) {
    throw new Error('board sides must be whole numbers from 3 to 99');
  }
  const n = o.width * o.height;
  const dots = new Uint8Array(n);
  if (o.start === 'cross') {
    const i = Math.floor((o.height - 2) / 2) * o.width + Math.floor((o.width - 2) / 2);
    dots[i] = dots[i + o.width + 1] = 1;
    dots[i + 1] = dots[i + o.width] = 2;
  }
  return {
    options: o,
    dots,
    territory: new Uint8Array(n),
    captures: [],
    turn: 1,
    moves: [],
    stopRequests: [],
    over: false,
  };
}

export const isFree = (g: Game, i: number): boolean => g.dots[i] === 0 && g.territory[i] === 0;

export const isLegal = (g: Game, i: number): boolean =>
  !g.over && Number.isInteger(i) && i >= 0 && i < g.dots.length && isFree(g, i);

/** Number of enemy dots currently held by `p`. */
export function score(g: Game, p: Player): number {
  let n = 0;
  for (let i = 0; i < g.dots.length; i++) {
    if (g.territory[i] === p && g.dots[i] === other(p)) n++;
  }
  return n;
}

export function winner(g: Game): Player | 0 {
  if (g.resigned) return other(g.resigned);
  const a = score(g, 1);
  const b = score(g, 2);
  return a === b ? 0 : a > b ? 1 : 2;
}

function neighbours4(g: Game, i: number): number[] {
  const { width: w, height: h } = g.options;
  const x = i % w;
  const y = (i - x) / w;
  const out: number[] = [];
  if (x > 0) out.push(i - 1);
  if (x < w - 1) out.push(i + 1);
  if (y > 0) out.push(i - w);
  if (y < h - 1) out.push(i + w);
  return out;
}

/**
 * Areas closed off by `p`'s walls. A wall links dots in all 8 directions, so the
 * area inside it is connected in the 4 straight directions only. Anything that
 * can walk to the edge of the board is outside: the edge is not a wall.
 */
function enclosedAreas(g: Game, p: Player): number[][] {
  const { width: w, height: h } = g.options;
  const isWall = (i: number) => g.dots[i] === p && g.territory[i] === 0;
  const seen = new Uint8Array(g.dots.length);

  const flood = (start: number): number[] => {
    const area = [start];
    seen[start] = 1;
    for (let k = 0; k < area.length; k++) {
      for (const j of neighbours4(g, area[k])) {
        if (!seen[j] && !isWall(j)) {
          seen[j] = 1;
          area.push(j);
        }
      }
    }
    return area;
  };

  for (let i = 0; i < g.dots.length; i++) {
    const x = i % w;
    const y = (i - x) / w;
    if ((x === 0 || y === 0 || x === w - 1 || y === h - 1) && !seen[i] && !isWall(i)) flood(i);
  }

  const areas: number[][] = [];
  for (let i = 0; i < g.dots.length; i++) {
    if (!seen[i] && !isWall(i)) areas.push(flood(i));
  }
  return areas;
}

/**
 * Everything inside the outer wall of `area`: the area itself, plus any dots and
 * loops nested within it. A loop that only shares part of the wall is outside.
 *
 * Walk in from around the area in straight steps without entering it. A step
 * along the wall is blocked when the area touches both sides of that grid line.
 */
function insideWall(g: Game, area: readonly number[]): number[] {
  const { width: w } = g.options;
  const inside = new Set(area);
  const wall = new Set<number>();
  const xs = area.map((i) => i % w);
  const ys = area.map((i) => Math.floor(i / w));
  // An enclosed area never touches the edge, so the margin stays on the board.
  const x0 = Math.min(...xs) - 1, x1 = Math.max(...xs) + 1;
  const y0 = Math.min(...ys) - 1, y1 = Math.max(...ys) + 1;
  for (const i of area) for (const j of neighbours4(g, i)) if (!inside.has(j)) wall.add(j);

  /** Does the grid square with top left corner `t` have a corner in the area? */
  const touches = (t: number) => [t, t + 1, t + w, t + w + 1].some((i) => inside.has(i));
  const blocked = (a: number, b: number) => {
    if (!wall.has(a) || !wall.has(b)) return false;
    const low = Math.min(a, b);
    return touches(low) && touches(Math.abs(a - b) === 1 ? low - w : low - 1);
  };

  const outside = new Set<number>();
  const queue: number[] = [];
  const reach = (i: number) => {
    if (!outside.has(i) && !inside.has(i)) {
      outside.add(i);
      queue.push(i);
    }
  };
  for (let x = x0; x <= x1; x++) { reach(y0 * w + x); reach(y1 * w + x); }
  for (let y = y0; y <= y1; y++) { reach(y * w + x0); reach(y * w + x1); }
  for (let k = 0; k < queue.length; k++) {
    const a = queue[k];
    for (const b of neighbours4(g, a)) {
      const x = b % w, y = Math.floor(b / w);
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && !blocked(a, b)) reach(b);
    }
  }

  const out: number[] = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) if (!outside.has(y * w + x)) out.push(y * w + x);
  }
  return out;
}

/** Capture every area of `p` that holds an enemy dot not already in `p`'s territory. */
function resolve(g: Game, p: Player, only?: number): number {
  let taken = 0;
  const fresh = (i: number) => g.dots[i] === other(p) && g.territory[i] !== p;
  for (const area of enclosedAreas(g, p)) {
    if (only !== undefined && !area.includes(only)) continue;
    if (!area.some(fresh)) continue; // empty loop: stays open, as a trap
    const points = insideWall(g, area);
    taken += points.filter(fresh).length;
    const inside = new Set(points);
    for (const i of points) {
      // A dot already captured stays with the player who captured it, even if that
      // player's walls are surrounded in turn (decided 6 December 2026).
      const captured = g.dots[i] === p && g.territory[i] === other(p);
      if (!captured) g.territory[i] = p;
    }
    // Older captures swallowed by this one disappear.
    g.captures = g.captures.filter((c) => !c.points.every((i) => inside.has(i)));
    g.captures.push({ owner: p, points });
  }
  return taken;
}

/** Play a dot at point `i` for the player to move. Returns a new game. */
export function play(game: Game, i: number): Game {
  if (!isLegal(game, i)) throw new Error(`illegal move: ${i}`);
  const g: Game = {
    ...game,
    dots: game.dots.slice(),
    territory: game.territory.slice(),
    captures: game.captures.slice(),
    moves: [...game.moves, i],
    stopRequests: [],
  };
  const me = g.turn;
  const them = other(me);
  g.dots[i] = me;

  // The mover captures first. If the new dot is still free afterwards, it may
  // have fallen into an enemy trap.
  const taken = resolve(g, me);
  if (g.territory[i] === 0) resolve(g, them, i);

  if (!(g.options.captureAgain && taken > 0)) g.turn = them;
  if (!g.dots.some((_, j) => isFree(g, j))) g.over = true;
  return g;
}

/** `p` asks to stop. The game ends when both players have asked since the last move. */
export function requestStop(game: Game, p: Player): Game {
  if (game.over || game.stopRequests.includes(p)) return game;
  const stopRequests = [...game.stopRequests, p];
  return { ...game, stopRequests, over: stopRequests.length === 2 };
}

/** `p` resigns: the game ends at once and the other player wins, whatever the score. */
export function resign(game: Game, p: Player): Game {
  if (game.over) return game;
  return { ...game, stopRequests: [], over: true, resigned: p };
}

export function replay(options: Partial<Options>, moves: readonly number[]): Game {
  return moves.reduce(play, newGame(options));
}
