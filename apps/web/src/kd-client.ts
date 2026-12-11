// KataGoDots as the computer player, seen from the app (see kd-worker.ts).
import { Capacitor } from '@capacitor/core';
import { newGame, play, type Game, type Player } from '@faritany/rules';
import type { Choice } from './engine-client';
import type { KdJob, KdReply } from './kd-worker';

/** The live site, where the Android app finds the net (it is too big to ship in the APK). */
const LIVE_SITE = 'https://heritiana-ankatso.github.io/Faritany/';

/** Thinking times offered, in seconds. */
export const KD_TIMES = [3, 8, 20] as const;
export const DEFAULT_KD_TIME = 1;

let worker: Worker | null = null;
let nextId = 1;
let generation = 0;
/** Called with the share of the net downloaded (0 to 1) while it is fetched. */
export let onKdProgress: ((share: number) => void) | null = null;
export function setKdProgress(f: ((share: number) => void) | null): void { onKdProgress = f; }

/** Where the net comes from: this site, or, inside the Android app, the live site. */
export function modelUrl(): string {
  const base = Capacitor.isNativePlatform() ? LIVE_SITE : new URL('./', location.href).href;
  return base + 'katagodots/net.dat';
}

function get(): Worker {
  worker ??= new Worker(new URL('./kd-worker.ts', import.meta.url), { type: 'module' });
  return worker;
}

/** Moves of `game` with the player of each, and the start dots. */
function describe(game: Game): Pick<KdJob, 'stones' | 'moves'> {
  const o = game.options;
  const start = newGame(o);
  const stones: KdJob['stones'] = [];
  for (let i = 0; i < start.dots.length; i++) if (start.dots[i]) stones.push([i % o.width, Math.floor(i / o.width), start.dots[i] as Player]);
  const moves: KdJob['moves'] = [];
  let g = start;
  for (const i of game.moves) {
    moves.push([i % o.width, Math.floor(i / o.width), g.turn]);
    g = play(g, i);
  }
  return { stones, moves };
}

/** KataGoDots' move for the player to move in `game`, or null if cancelled or failed. */
export function chooseKdMove(game: Game, seconds: number): Promise<Choice | null> {
  const mine = generation;
  const w = get();
  const id = nextId++;
  const o = game.options;
  const job: KdJob = {
    id, type: 'search', modelUrl: modelUrl(), width: o.width, height: o.height, captureAgain: o.captureAgain,
    ...describe(game), maxMs: seconds * 1000, maxVisits: 400,
  };
  return new Promise((resolve) => {
    const done = (c: Choice | null) => {
      w.removeEventListener('message', onMessage);
      w.removeEventListener('error', onError);
      onKdProgress?.(1);
      resolve(mine === generation ? c : null);
    };
    const onMessage = (e: MessageEvent<KdReply>) => {
      const r = e.data;
      if (r.id !== id) return;
      if (r.type === 'progress') onKdProgress?.(r.loaded / r.total);
      else if (r.type === 'result') done({ move: r.y * o.width + r.x, rate: r.rate, playouts: r.playouts });
      else { console.warn('KataGoDots failed:', r.error); done(null); }
    };
    const onError = (e: ErrorEvent) => {
      console.warn('KataGoDots worker failed:', e.message);
      if (worker === w) worker = null;
      w.terminate();
      done(null);
    };
    w.addEventListener('message', onMessage);
    w.addEventListener('error', onError);
    w.postMessage(job);
  });
}

/** Stop a search in progress. The net stays in memory only if the worker is kept, so it is not. */
export function cancelKd(): void {
  generation++;
  if (worker) { worker.terminate(); worker = null; }
}
