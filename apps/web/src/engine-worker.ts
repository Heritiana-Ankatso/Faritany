/// <reference lib="webworker" />
// One search of the computer player: the Rust engine compiled to WebAssembly
// (engine/wasm), in a worker so that the page never freezes. The app may run
// several of these at once (one per parallel search of the level) and merge
// their root statistics, as the native engine merges its threads.
import { FaritanyEngine } from '../../../engine/wasm/faritany-engine.js';
import wasmUrl from '../../../engine/wasm/faritany_engine.wasm?url';

export interface SearchJob {
  id: number;
  width: number;
  height: number;
  captureAgain: boolean;
  cross: boolean;
  /** Point indices played so far. */
  moves: number[];
  level: number;
  /** This search is one of `share` running at once. */
  share: number;
  seed: number;
}

/** One root move: point, visits, win rate and estimated value for the player to move. */
export type RootMove = [point: number, visits: number, rate: number, value: number];

export type SearchReply =
  | { id: number; ok: true; root: RootMove[]; playouts: number }
  | { id: number; ok: false; error: string };

let engine: Promise<FaritanyEngine> | null = null;

function run(e: FaritanyEngine, job: SearchJob): SearchReply {
  const lines = [
    `newgame ${job.width} ${job.height} ${job.captureAgain ? 1 : 0} ${job.cross ? 1 : 0}`,
    ...job.moves.map((i) => `play ${i % job.width} ${Math.floor(i / job.width)}`),
    `set level ${job.level}`,
    `set share ${job.share}`,
    `set seed ${job.seed}`,
  ];
  const setup = FaritanyEngine.replies(e.command(lines.join('\n')));
  const bad = setup.find((r) => !r.ok);
  if (bad) return { id: job.id, ok: false, error: bad.text };
  const [best, stats] = FaritanyEngine.replies(e.command('bestmove\nrootstats'));
  if (!best.ok) return { id: job.id, ok: false, error: best.text };
  // "playouts N moves x,y:visits:rate:value ..."
  const words = stats.text.split(' ');
  const root: RootMove[] = words.slice(3).map((w) => {
    const [xy, v, r, e2] = w.split(':');
    const [x, y] = xy.split(',').map(Number);
    return [y * job.width + x, Number(v), Number(r), Number(e2)];
  });
  if (!root.length) {
    // Only one move was possible: the engine answered without searching.
    const [x, y] = best.text.split(' ').map(Number);
    root.push([y * job.width + x, 1, 0.5, 0.5]);
  }
  return { id: job.id, ok: true, root, playouts: Number(words[1]) };
}

self.onmessage = async (ev: MessageEvent<SearchJob>) => {
  const job = ev.data;
  let reply: SearchReply;
  try {
    engine ??= FaritanyEngine.load(new URL(wasmUrl, self.location.href));
    reply = run(await engine, job);
  } catch (err) {
    engine = null;
    reply = { id: job.id, ok: false, error: String(err) };
  }
  (self as unknown as Worker).postMessage(reply);
};
