// Board sizes offered in the app: three named pages, or any width and height in BOARD_LIMITS.
import { type Options, SIZES } from '@faritany/rules';

export type SizeName = keyof typeof SIZES | 'custom';

/**
 * Points across and down that the player can choose. The rules core and our engine take
 * 3 to 99, but below 5 there is no room to play, and above 60 our engine's strongest
 * level needs several seconds a move on a desktop (more on a phone) and the squares are
 * too small to tap without zooming. Records of other sizes (3 to 99) still load.
 */
export const BOARD_LIMITS = { min: 5, max: 60 } as const;

/** KataGoDots is compiled for boards of at most 39 points each way (its net was trained on 39 × 32). */
export const KD_MAX = 39;

/** Can KataGoDots play on this board? */
export function kdFits(o: Pick<Options, 'width' | 'height'>): boolean {
  return o.width <= KD_MAX && o.height <= KD_MAX;
}

/** The named size of a board, or 'custom'. */
export function sizeName(o: Pick<Options, 'width' | 'height'>): SizeName {
  const found = (Object.keys(SIZES) as (keyof typeof SIZES)[]).find((k) => SIZES[k].width === o.width && SIZES[k].height === o.height);
  return found ?? 'custom';
}

/** A number typed by the player, as a whole number of points within BOARD_LIMITS. */
export function clampSide(value: unknown, fallback: number): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || String(value).trim() === '') return fallback;
  return Math.min(BOARD_LIMITS.max, Math.max(BOARD_LIMITS.min, n));
}

/** Is this side (as typed) a whole number within BOARD_LIMITS? */
export function validSide(value: unknown): boolean {
  const s = String(value ?? '').trim();
  if (!/^\d+$/.test(s)) return false;
  const n = Number(s);
  return n >= BOARD_LIMITS.min && n <= BOARD_LIMITS.max;
}

/** The width and height chosen: a named size, or the custom numbers (kept within BOARD_LIMITS). */
export function chosenSize(name: unknown, width: unknown, height: unknown, last: { width: number; height: number }): { width: number; height: number } {
  if (name === 'small' || name === 'medium' || name === 'large') return { ...SIZES[name] };
  if (name === 'custom') return { width: clampSide(width, last.width), height: clampSide(height, last.height) };
  return { ...SIZES.medium };
}
