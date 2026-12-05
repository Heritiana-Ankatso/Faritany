// Practice app for the owner's "break-in" drawing: Claude's engine defends the
// Blue intruder, the owner plays Red and tries to capture it.
//   node server.ts        then open http://127.0.0.1:5199
// Listens on this computer only. Every game is saved in ./games/.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { newGame, play, isLegal, type Game } from '../../packages/rules/src/index.ts';
import { threats } from '../../packages/study/src/patterns.ts';

const HERE = import.meta.dirname;
const PORT = Number(process.env.PORT ?? 5199);
const ENGINE = process.env.ENGINE ?? `${import.meta.dirname}/../../engine/target/release/faritany-engine`;
export const W = 28, H = 18;
const at = (x: number, y: number) => y * W + x;
const XY = (i: number): [number, number] => [i % W, Math.floor(i / W)];

/** The position before play: dots of each colour and Blue's break-in dot. */
interface Setup { blue: number[]; red: number[]; brk: number; first?: 1 | 2 }
interface Request_ { id: string; setup: Setup; moves: number[]; reply: boolean; you?: 'red' | 'blue' }

function checkSetup(s: Setup): Setup {
  const ok = (i: unknown) => Number.isInteger(i) && (i as number) >= 0 && (i as number) < W * H;
  const all = [...s.blue, ...s.red];
  if (!all.every(ok) || new Set(all).size !== all.length || !s.blue.includes(s.brk)) {
    throw new Error('the position needs one Blue break-in dot');
  }
  return s;
}

function position(s: Setup, moves: number[]): Game {
  const d = s;
  let g = newGame({ width: W, height: H });
  for (const i of d.blue) g.dots[i] = 1;
  for (const i of d.red) g.dots[i] = 2;
  g = { ...g, turn: s.first === 1 ? 1 : 2 };
  for (const m of moves) g = play(g, m);
  return g;
}

// ---- engine process
const engine = spawn(ENGINE, [], { stdio: ['pipe', 'pipe', 'inherit'] });
const waiting: ((line: string) => void)[] = [];
createInterface({ input: engine.stdout }).on('line', (l) => {
  if (l.startsWith('=') || l.startsWith('?')) waiting.shift()?.(l);
});
engine.on('exit', () => { console.error('engine stopped'); process.exit(1); });
function ask(cmd: string): Promise<string> {
  return new Promise((res, rej) => {
    waiting.push((l) => (l[0] === '=' ? res(l.slice(1).trim()) : rej(new Error(`${cmd}: ${l}`))));
    engine.stdin.write(cmd + '\n');
  });
}

async function load(s: Setup, moves: number[]) {
  const d = s;
  await ask(`newgame ${W} ${H}`);
  for (const i of d.blue) await ask(`put ${XY(i).join(' ')} 1`);
  for (const i of d.red) await ask(`put ${XY(i).join(' ')} 2`);
  await ask(`toplay ${d.first === 1 ? 1 : 2}`);
  for (const m of moves) await ask(`play ${XY(m).join(' ')}`);
}

const forced = async (query: string) => (await ask(`solve for 2 nodes 3000000 ${query}`)).startsWith('forced');

/** How far Red's capture is out of reach after the loaded position (higher is safer). */
async function safety(brk: number, newest: number): Promise<number> {
  const target = `target ${XY(brk).join(' ')}`;
  if (await forced('moves 1')) return 0;
  if (await forced('moves 3')) return 1;
  if (await forced(`moves 4 quiet 2 ${target}`)) return 2;
  if (await forced(`moves 4 quiet 2 target ${XY(newest).join(' ')}`)) return 2;
  if (await forced(`moves 5 quiet 2 ${target}`)) return 3;
  return 4;
}

/** Candidate Blue replies, the most natural first. */
function candidates(g: Game, brk: number, moves: number[]): number[] {
  // Blue dots connected to the intruder, newest last.
  const group = new Set([brk]);
  for (const i of group) {
    const [x, y] = XY(i);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const j = at(x + dx, y + dy);
      if (x + dx >= 0 && x + dx < W && y + dy >= 0 && y + dy < H && g.dots[j] === 1) group.add(j);
    }
  }
  const dist = (a: number, b: number) =>
    Math.max(Math.abs(XY(a)[0] - XY(b)[0]), Math.abs(XY(a)[1] - XY(b)[1]));
  const order = [...moves.filter((m) => g.dots[m] === 1)].reverse().concat(brk);
  const anchors = [...group, ...moves.slice(-1)];
  return [...g.dots.keys()]
    .filter((i) => isLegal(g, i) && anchors.some((a) => dist(a, i) <= 3))
    .map((i) => {
      const k = order.findIndex((a) => dist(a, i) === 1);
      const last = moves.length ? dist(moves[moves.length - 1], i) : 9;
      return { i, key: (k < 0 ? 100 : k * 10) + last };
    })
    .sort((a, b) => a.key - b.key)
    .map((c) => c.i);
}

async function blueMove(s: Setup, moves: number[]): Promise<{ move: number; safety: number }> {
  const g = position(s, moves);
  let best = { move: -1, safety: -1 };
  const started = Date.now();
  for (const m of candidates(g, s.brk, moves)) {
    const after = play(g, m);
    // A move that captures Red dots is taken at once.
    if (after.territory.some((t, i) => t === 1 && after.dots[i] === 2 && g.territory[i] !== 1)) {
      return { move: m, safety: 4 };
    }
    await load(s, [...moves, m]);
    const v = after.over ? 4 : await safety(s.brk, m);
    if (v > best.safety) best = { move: m, safety: v };
    if (v === 4) break;
    if (Date.now() - started > 45000 && best.safety > 0) break;
  }
  return best;
}

const blueLost = (g: Game) => g.territory.some((t, i) => t === 2 && g.dots[i] === 1);

/**
 * Red's defence when the player is the attacker. Red's own dots come first:
 * only moves after which Blue has no capture the solver can see are kept. Among
 * those: capture, start a forced capture, or leave Blue the fewest free replies.
 */
async function redMove(s: Setup, moves: number[]): Promise<number> {
  const g = position(s, moves);
  const dist = (a: number, b: number) =>
    Math.max(Math.abs(XY(a)[0] - XY(b)[0]), Math.abs(XY(a)[1] - XY(b)[1]));
  const newest = [...moves].reverse().find((m) => g.dots[m] === 1) ?? s.brk;
  const dots = [...g.dots.keys()].filter((i) => g.dots[i] && !g.territory[i]);
  const redLost = (h: Game) => h.territory.filter((t, i) => t === 1 && h.dots[i] === 2).length;
  const [nx, ny] = XY(newest);
  // Next to the runner first, then one step ahead, then around any other dot.
  const key = (i: number) => dist(i, newest) * 10 + Math.abs(XY(i)[0] - nx - 1) + Math.abs(XY(i)[1] - ny + 1);
  const legal = [...g.dots.keys()]
    .filter((i) => isLegal(g, i) && (dist(i, newest) <= 4 || dots.some((d) => dist(i, d) <= 2)))
    .sort((p, q) => key(p) - key(q));
  // A capture at once that loses nothing is taken.
  for (const r of legal) {
    const h = play(g, r);
    if (blueLost(h) && redLost(h) === redLost(g)) return r;
  }

  const blueHas = async (r: number, q: string) => {
    await load(s, [...moves, r]);
    return (await ask(`solve for 1 ${q}`)).startsWith('forced');
  };
  const noCapture: number[] = [];
  for (const r of legal) if (!(await blueHas(r, 'nodes 20000 moves 1'))) noCapture.push(r);
  const began = Date.now();
  const checked = new Map<number, boolean>();
  const safe = async (r: number) => {
    if (!checked.has(r)) {
      checked.set(r, !(await blueHas(r, 'nodes 100000 moves 3'))
        && !(await blueHas(r, `nodes 100000 moves 3 quiet 2 target ${XY(newest).join(' ')}`)));
    }
    return checked.get(r)!;
  };

  await load(s, moves);
  const b = XY(s.brk).join(' '), n = XY(newest).join(' ');
  for (const q of ['moves 3', `moves 4 quiet 2 target ${n}`, `moves 4 quiet 2 target ${b}`,
    `moves 5 quiet 2 target ${b}`]) {
    if (Date.now() - began > 8000) break;
    await load(s, moves);
    const line = (await ask(`solve for 2 nodes 250000 ${q}`)).match(/^forced.* line R:(\d+),(\d+)/);
    if (line) {
      const m = at(Number(line[1]), Number(line[2]));
      if (isLegal(g, m) && noCapture.includes(m) && (await safe(m))) return m;
    }
  }

  const pool = noCapture.length ? noCapture : legal;
  let best = { move: -1, free: Infinity };
  const started = Date.now();
  for (const r of pool) {
    if (Date.now() - started > 18000) break;
    if (!(await safe(r))) continue;
    const after = play(g, r);
    let free = 0;
    for (const reply of [...after.dots.keys()].filter((i) => isLegal(after, i) && dist(i, newest) <= 2)) {
      if (free >= best.free) break;
      if (blueLost(play(after, reply))) continue;
      await load(s, [...moves, r, reply]);
      const caught = (await ask('solve for 2 nodes 20000 moves 1')).startsWith('forced')
        || (await ask('solve for 2 nodes 20000 moves 3')).startsWith('forced');
      if (!caught) free++;
    }
    if (free < best.free) best = { move: r, free };
  }
  if (best.move >= 0) return best.move;
  // Every move loses something: leave Blue as few double threats (and as small) as possible.
  const near = (h: Game) => [...h.dots.keys()].filter((i) => isLegal(h, i) && dots.some((d) => dist(i, d) <= 2));
  let least = { move: pool[0], harm: Infinity };
  const from = Date.now();
  for (const r of pool.filter((i) => dots.some((d) => dist(i, d) <= 2))) {
    if (Date.now() - from > 20000) break;
    const after = play(g, r);
    let harm = 0;
    for (const reply of near(after)) {
      const next = play(after, reply);
      if (blueLost(next) && !blueLost(after)) continue;
      const t = threats(next, 1);
      if (t.length >= 2) harm += 10 + Math.max(...t.map((x) => x.dots.length));
      else if (t.length) harm += 1;
      if (harm >= least.harm) break;
    }
    if (harm < least.harm) least = { move: r, harm };
  }
  return least.move;
}

function view(g: Game, moves: number[], extra: object) {
  return {
    w: W, h: H, dots: [...g.dots], territory: [...g.territory], turn: g.turn, moves,
    caught: g.territory.some((t, i) => t === 2 && g.dots[i] === 1),
    blueCaught: g.territory.some((t, i) => t === 1 && g.dots[i] === 2),
    ...extra,
  };
}

let queue: Promise<unknown> = Promise.resolve();
async function turn(r: Request_) {
  const setup = checkSetup(r.setup);
  const moves = [...r.moves];
  let g = position(setup, moves);
  let note: { safety?: number } = {};
  const caught = g.territory[setup.brk] === 2;
  if (r.reply && r.you === 'blue' && g.turn === 2 && !caught && !g.over) {
    const m = await redMove(setup, moves);
    moves.push(m);
    g = play(g, m);
  } else if (r.reply && r.you !== 'blue' && g.turn === 1 && !caught && !g.over) {
    const b = await blueMove(setup, moves);
    if (b.move >= 0) {
      moves.push(b.move);
      g = play(g, b.move);
      note = { safety: b.safety };
    }
  }
  const out = view(g, moves, note);
  if (/^[0-9a-z]{4,20}$/.test(r.id) && moves.length) {
    mkdirSync(`${HERE}/games`, { recursive: true });
    writeFileSync(`${HERE}/games/${r.id}.json`, JSON.stringify({
      you: r.you ?? 'red', setup: { blue: setup.blue.map(XY), red: setup.red.map(XY), brk: XY(setup.brk) }, moves: moves.map(XY), caught: out.caught, lastBlueSafety: note.safety ?? null,
    }) + '\n');
  }
  return out;
}

createServer((req, res) => {
  const host = req.headers.host ?? '';
  if (host !== `127.0.0.1:${PORT}` && host !== `localhost:${PORT}`) return void res.writeHead(403).end();
  if (req.method === 'GET' && req.url?.split('?')[0] === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(readFileSync(`${HERE}/index.html`));
    return;
  }
  if (req.method === 'POST' && req.url === '/turn' && req.headers['content-type'] === 'application/json') {
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 1e5) req.destroy(); });
    req.on('end', () => {
      const job = queue.then(() => turn(JSON.parse(body)));
      queue = job.catch(() => {});
      job.then(
        (v) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(v)),
        (e) => res.writeHead(400).end(String(e.message ?? e)),
      );
    });
    return;
  }
  res.writeHead(404).end();
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}`));
