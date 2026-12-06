// The computer's strength levels, as in the engine's LEVEL_TABLE
// (engine/src/search.rs; engine/README.md). Only what the engine really does.
import type { Key } from './i18n';

export const LEVELS = 7;
export const DEFAULT_LEVEL = 3;

/** Parallel searches of each level (the engine's threads; workers here). */
export const LEVEL_THREADS = [1, 1, 1, 1, 2, 3, 4];

/** Random games per move of each level. */
export const LEVEL_PLAYOUTS = [300, 300, 1000, 1500, 3000, 7000, 16000];

/** What each level knows, beyond one-move captures and blocks (i18n keys). */
export const LEVEL_KNOWS: Key[] = ['know1', 'know2', 'know3', 'know4', 'know5', 'know6', 'know7'];
