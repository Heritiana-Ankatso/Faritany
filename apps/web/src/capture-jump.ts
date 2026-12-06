// Review: jumping to the moves where a capture happened.
import { type Options, newGame, play } from '@faritany/rules';

/**
 * The review positions (number of moves shown) just after each move that made a
 * capture, in increasing order. A move captures when the set of captures changes
 * (a new capture, or a larger one swallowing older ones).
 */
export function captureMoves(options: Options, moves: readonly number[]): number[] {
  const found: number[] = [];
  let g = newGame(options);
  moves.forEach((m, k) => {
    const before = g.captures;
    g = play(g, m);
    if (g.captures.length !== before.length || g.captures.some((c, j) => c !== before[j])) found.push(k + 1);
  });
  return found;
}

/** The capture position before `at`, or null if there is none. */
export function previousCapture(captures: readonly number[], at: number): number | null {
  for (let k = captures.length - 1; k >= 0; k--) if (captures[k] < at) return captures[k];
  return null;
}

/** The capture position after `at`, or null if there is none. */
export function nextCapture(captures: readonly number[], at: number): number | null {
  for (const k of captures) if (k > at) return k;
  return null;
}
