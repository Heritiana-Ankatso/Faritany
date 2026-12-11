// The computer player, seen from the app. A level's search runs in one to four
// workers (the level's parallel searches, fewer on a device with few cores),
// each with its own copy of the engine; their root statistics are merged as
// the native engine merges its threads (engine/src/search.rs).
import type { Game } from '@faritany/rules';
import type { RootMove, SearchJob, SearchReply } from './engine-worker';
import { LEVEL_THREADS } from './levels';
import { cancelKd } from './kd-client';
import wasmUrl from '../../../engine/wasm/faritany_engine.wasm?url';

/** Below this many visits for the most visited move, choose by estimated value (as the engine does). */
const MIN_VISITS_TO_RANK = 16;

export interface Choice {
  move: number;
  /** Estimated chance of winning for the player to move, 0 to 1. */
  rate: number;
  playouts: number;
}

const pool: Worker[] = [];
let nextId = 1;
let generation = 0;

function worker(k: number): Worker {
  pool[k] ??= new Worker(new URL('./engine-worker.ts', import.meta.url), { type: 'module' });
  return pool[k];
}

/** Parallel searches for `level` on this device. */
export function searchesFor(level: number): number {
  const cores = Math.max(1, (navigator.hardwareConcurrency || 2) - 1);
  return Math.max(1, Math.min(LEVEL_THREADS[level - 1] ?? 1, cores));
}

function ask(w: Worker, job: SearchJob): Promise<SearchReply> {
  return new Promise((resolve) => {
    const done = (r: SearchReply) => {
      w.removeEventListener('message', onMessage);
      w.removeEventListener('error', onError);
      resolve(r);
    };
    const onMessage = (e: MessageEvent<SearchReply>) => {
      if (e.data.id === job.id) done(e.data);
    };
    const onError = (e: ErrorEvent) => {
      // A worker that failed (to load, say) would never answer again: replace it next time.
      const k = pool.indexOf(w);
      if (k >= 0) delete pool[k];
      w.terminate();
      done({ id: job.id, ok: false, error: e.message || 'worker error' });
    };
    w.addEventListener('message', onMessage);
    w.addEventListener('error', onError);
    w.postMessage(job);
  });
}

/** Merge the root statistics of parallel searches and choose, as the engine does. */
export function merge(results: RootMove[][]): { move: number; rate: number } | null {
  const by = new Map<number, { visits: number; wins: number; value: number; weight: number }>();
  for (const root of results) {
    for (const [m, visits, rate, value] of root) {
      const s = by.get(m) ?? { visits: 0, wins: 0, value: 0, weight: 0 };
      s.visits += visits;
      s.wins += rate * visits;
      s.value += value * (visits + 1);
      s.weight += visits + 1;
      by.set(m, s);
    }
  }
  const all = [...by].map(([m, s]) => ({ m, visits: s.visits, rate: s.visits ? s.wins / s.visits : 0, value: s.value / s.weight }));
  if (!all.length) return null;
  all.sort((a, b) => b.visits - a.visits || b.rate - a.rate);
  const best = all[0].visits >= MIN_VISITS_TO_RANK ? all[0] : all.reduce((a, b) => (b.value > a.value ? b : a));
  return { move: best.m, rate: best.visits ? best.rate : best.value };
}

/** The computer's move for the player to move in `game`, or null if cancelled or failed. */
export async function chooseMove(game: Game, level: number): Promise<Choice | null> {
  const mine = generation;
  const k = searchesFor(level);
  const o = game.options;
  const seed = Math.floor(Math.random() * 2 ** 31);
  const replies = await Promise.all(
    Array.from({ length: k }, (_, j) =>
      ask(worker(j), {
        id: nextId++, width: o.width, height: o.height, captureAgain: o.captureAgain, cross: o.start === 'cross',
        moves: game.moves, level, share: k, seed: seed + j * 7919,
      }),
    ),
  );
  if (mine !== generation) return null;
  const ok = replies.filter((r): r is Extract<SearchReply, { ok: true }> => r.ok);
  if (!ok.length) {
    console.warn('computer player failed:', replies.map((r) => (r.ok ? '' : r.error)).join('; '));
    return null;
  }
  const best = merge(ok.map((r) => r.root));
  if (!best) return null;
  return { ...best, playouts: ok.reduce((n, r) => n + r.playouts, 0) };
}

/** Stop every search in progress (undo, new game, leaving the game). */
export function cancelSearch(): void {
  cancelKd();
  generation++;
  for (const w of pool.splice(0)) w?.terminate();
}

/** Load the worker and the engine ahead of time, so that they are in the offline cache. */
export function warmUp(): void {
  worker(0);
  void fetch(wasmUrl).catch(() => {});
}
