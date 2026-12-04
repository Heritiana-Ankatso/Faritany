// Faritany rules core. The rules are written out in docs/rules.md.

export type Player = 1 | 2;

export interface Options {
  width: number;   // points across
  height: number;  // points down
  /** A move that captures earns another move. Off: turns always alternate. */
  captureAgain: boolean;
}

export const SIZES = {
  small: { width: 13, height: 13 },
  medium: { width: 20, height: 24 },
  large: { width: 32, height: 39 },
} as const;

export const DEFAULT_OPTIONS: Options = { ...SIZES.medium, captureAgain: false };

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
}

export const other = (p: Player): Player => (p === 1 ? 2 : 1);

export function newGame(options: Partial<Options> = {}): Game {
  const o = { ...DEFAULT_OPTIONS, ...options };
  if (![o.width, o.height].every((n) => Number.isInteger(n) && n >= 3 && n <= 99)) {
    throw new Error('board sides must be whole numbers from 3 to 99');
  }
  const n = o.width * o.height;
  return {
    options: o,
    dots: new Uint8Array(n),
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

/** Capture every area of `p` that holds an enemy dot not already in `p`'s territory. */
function resolve(g: Game, p: Player, only?: number): number {
  let taken = 0;
  for (const points of enclosedAreas(g, p)) {
    if (only !== undefined && !points.includes(only)) continue;
    const fresh = points.filter((i) => g.dots[i] === other(p) && g.territory[i] !== p).length;
    if (fresh === 0) continue; // empty loop: stays open, as a trap
    taken += fresh;
    const inside = new Set(points);
    for (const i of points) g.territory[i] = p;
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

export function replay(options: Partial<Options>, moves: readonly number[]): Game {
  return moves.reduce(play, newGame(options));
}
