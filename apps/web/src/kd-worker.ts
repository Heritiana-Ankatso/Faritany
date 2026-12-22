/// <reference lib="webworker" />
// KataGoDots (engine/katagodots) in a worker: the net and its search, compiled to
// WebAssembly. One search at a time. The 36 MB net is fetched once and kept by the
// browser (Cache Storage) for the next visits.
import createModule from '../../../engine/katagodots/katagodots.js';
import wasmUrl from '../../../engine/katagodots/katagodots.wasm?url';

export interface KdJob {
  id: number;
  type: 'search';
  modelUrl: string;
  width: number;
  height: number;
  captureAgain: boolean;
  /** Start dots: [x, y, player 1|2]. */
  stones: [number, number, 1 | 2][];
  /** Moves so far as [x, y, player 1|2]. */
  moves: [number, number, 1 | 2][];
  maxMs: number;
  maxVisits: number;
}

export type KdReply =
  | { id: number; type: 'progress'; loaded: number; total: number }
  | { id: number; type: 'result'; x: number; y: number; rate: number; playouts: number }
  | { id: number; type: 'error'; error: string };

interface Mod {
  FS: { writeFile(path: string, data: Uint8Array): void };
  cwrap(name: string, ret: string, args: string[]): (...a: unknown[]) => number;
  UTF8ToString(p: number): string;
  _kd_new(): void;
  _kd_stone(x: number, y: number, p: number): void;
  _kd_begin(p: number): void;
  _kd_play(x: number, y: number, p: number): number;
  _kd_next(): number;
  _kd_search(visits: number, ms: number, cpuct: number, seed: number): number;
  _kd_playouts(): number;
  _kd_root_win(): number;
  _kd_error(): number;
}

const MODEL = '/model.bin.gz';
let mod: Promise<Mod> | null = null;
let modelReady = false;
let open: ((...a: unknown[]) => number) | null = null;
let openedFor = '';

async function fetchModel(url: string, job: KdJob): Promise<Uint8Array> {
  const cache = 'caches' in self ? await caches.open('faritany-katagodots').catch(() => null) : null;
  let res = cache ? await cache.match(url) : undefined;
  if (!res) {
    res = await fetch(url);
    if (!res.ok) throw new Error(`model: HTTP ${res.status}`);
    if (cache) await cache.put(url, res.clone()).catch(() => {});
  }
  const total = Number(res.headers.get('content-length')) || 36_682_297;
  const reader = res.body!.getReader();
  const parts: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    (self as unknown as Worker).postMessage({ id: job.id, type: 'progress', loaded, total } satisfies KdReply);
  }
  const all = new Uint8Array(loaded);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}

async function ready(job: KdJob): Promise<Mod> {
  mod ??= (createModule as unknown as (o: object) => Promise<Mod>)({
    locateFile: (f: string) => (f.endsWith('.wasm') ? new URL(wasmUrl, self.location.href).href : f),
    print: () => {}, printErr: () => {},
  });
  const m = await mod;
  if (!modelReady) {
    m.FS.writeFile(MODEL, await fetchModel(job.modelUrl, job));
    modelReady = true;
    open = m.cwrap('kd_open', 'number', ['string', 'number', 'number', 'number']);
  }
  return m;
}

async function run(job: KdJob): Promise<KdReply> {
  const m = await ready(job);
  // The net was trained on boards up to 39 x 32: a taller board is turned on its side.
  // KataGoDots is compiled for at most 39 points each way (kdFits in board-size.ts).
  const flip = job.height > 32 && job.width <= 32;
  const w = flip ? job.height : job.width;
  const h = flip ? job.width : job.height;
  const xy = (x: number, y: number): [number, number] => (flip ? [y, x] : [x, y]);
  const key = `${w}x${h}`;
  if (openedFor !== key + (job.captureAgain ? 'a' : '')) {
    openedFor = '';
    if (open!(MODEL, w, h, job.captureAgain ? 1 : 0) !== 0) throw new Error(m.UTF8ToString(m._kd_error()) || 'open failed');
    openedFor = key + (job.captureAgain ? 'a' : '');
  }
  m._kd_new();
  for (const [x, y, p] of job.stones) { const [a, b] = xy(x, y); m._kd_stone(a, b, p - 1); }
  m._kd_begin(0);
  for (const [x, y, p] of job.moves) {
    const [a, b] = xy(x, y);
    if (!m._kd_play(a, b, p - 1)) throw new Error('a move was refused by the net engine');
  }
  const best = m._kd_search(job.maxVisits, job.maxMs, 1.1, Math.floor(Math.random() * 2 ** 31));
  if (best < 0) throw new Error(m.UTF8ToString(m._kd_error()) || 'no move');
  const a = best % w;
  const b = Math.floor(best / w);
  const [x, y] = xy(a, b);
  return { id: job.id, type: 'result', x, y, rate: m._kd_root_win(), playouts: m._kd_playouts() };
}

self.onmessage = async (ev: MessageEvent<KdJob>) => {
  let reply: KdReply;
  try {
    reply = await run(ev.data);
  } catch (err) {
    reply = { id: ev.data.id, type: 'error', error: String(err) };
  }
  (self as unknown as Worker).postMessage(reply);
};
