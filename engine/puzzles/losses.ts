// A benchmark from the owner's own games against the level-7 engine (6 December
// 2026: 46-0, 91-0, 43-0). Positions, not results: does an engine build avoid the
// failures that lost those games? See README-losses.md.
//
//   node engine/puzzles/losses.ts build ENGINE GAME.txt...   rewrites owner-losses.jsonl
//   node engine/puzzles/losses.ts --bin ENGINE --opts "level=7,threads=2,tactics=46" --seeds 3
//        [--jobs 2] [--limit N] [--failures]
//
// Kinds of position (the engine always plays the side the engine played, except ATTACK
// positions taken from the owner's moves, where it plays the owner's side):
//   SAVE    the engine moved, then the owner captured within 12 plies; the reader proves
//           the capture forced after the engine's move, but finds moves that stop it.
//           Pass: the engine plays one of those saving moves.
//   DOOMED  the same, but the reader proves the capture forced whatever the engine plays.
//           Pass: the engine does not play inside the lost area (a point the owner's
//           capture enclosed, or a free point touching one in the 8 directions).
//   ATTACK  a capture the reader proves forced for the side to move (the owner's
//           captures, the engine's missed ones, and the owner's labelled moves).
//           Pass: the engine plays one of the winning first moves.
//
// The reader is the engine's `solve` (tactics.rs); "proved" means proved by it, which
// is only as complete as its move lists (see README-losses.md).

import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { newGame, play, requestStop, type Game, type Player } from '../../packages/rules/src/index.ts';

const FILE = new URL('owner-losses.jsonl', import.meta.url);
const SOLVE = 'nodes 3000000 quiet 2';
const MOVES = 4;      // attacker moves for every proof
const WINDOW = 12;    // plies after the engine's move in which the owner captures
const NEAR = 3;       // candidate answers: free points within this of the lost area

interface GameRec { name: string; w: number; h: number; moves: number[]; engine: Player }
interface Position {
  id: string; kind: 'SAVE' | 'DOOMED' | 'ATTACK' | 'LABEL'; size: [number, number];
  moves: [number, number][];           // the game up to the position (0-based x, y)
  toPlay: Player; target: [number, number];
  /** SAVE: saving moves; ATTACK: winning first moves. */
  good?: [number, number][];
  /** DOOMED: the lost area (points the owner's capture enclosed). */
  area?: [number, number][];
  played: [number, number];            // what was played in the game
  source: string;                      // engine-loss | owner-capture | engine-missed | owner-label
  andro?: number;
}

// ---------- game records ----------

function readExport(path: string): GameRec {
  const text = readFileSync(path, 'utf8');
  const tags: Record<string, string> = {};
  const body = text.replace(/\[(\w+)\s+"([^"]*)"\]/g, (_, k: string, v: string) => { tags[k] = v; return ' '; });
  const [w, h] = tags.Board.split('x').map(Number);
  let g = newGame({ width: w, height: h, captureAgain: tags.AfterCapture === 'again', start: tags.Start === 'cross' ? 'cross' : 'empty' });
  let who: Player | null = null;
  for (const word of body.split(/\s+/).filter(Boolean)) {
    if (word === 'B' || word === 'R') { who = word === 'B' ? 1 : 2; continue; }
    if (word === 'stop') { g = requestStop(g, who ?? g.turn); continue; }
    const m = /^(\d+)-(\d+)$/.exec(word);
    if (!m) throw new Error(`bad word ${word}`);
    if (who !== g.turn) throw new Error(`turn mismatch at ${word}`);
    g = play(g, (Number(m[2]) - 1) * w + Number(m[1]) - 1); // records count from 1
  }
  const s1 = g.dots.filter((d, i) => d === 2 && g.territory[i] === 1).length;
  const s2 = g.dots.filter((d, i) => d === 1 && g.territory[i] === 2).length;
  if (tags.Result && tags.Result !== `${s1}-${s2}`) throw new Error(`${path}: replay gives ${s1}-${s2}, record says ${tags.Result}`);
  const engine: Player = /computer/i.test(tags.Blue ?? '') ? 1 : 2; // game 3 has no names: the owner was Blue
  const name = path.replace(/^.*faritany-/, '').replace(/\.txt$/, '');
  console.error(`${name}: ${w}x${h}, ${g.moves.length} moves, result ${s1}-${s2} reproduced`);
  return { name, w, h, moves: g.moves, engine };
}

// ---------- engine ----------

/** Run one engine process on `lines`; replies in order ("= ..." / "? ..."). */
function engine(bin: string, lines: string[]): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const p = spawn('nice', ['-n', '10', bin], { stdio: ['pipe', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('error', reject);
    p.on('close', () => resolve(out.split('\n').filter((l) => l.startsWith('=') || l.startsWith('?')).map((l) => l.slice(1).trim())));
    p.stdin.end(lines.join('\n') + '\nquit\n');
  });
}

/** Each query is setup lines + one last command; returns the last command's reply. */
async function ask(bin: string, queries: string[][], jobs: number): Promise<string[]> {
  const answers: string[] = new Array(queries.length);
  let next = 0;
  const CHUNK = 20;
  const worker = async () => {
    while (next < queries.length) {
      const start = next;
      next += CHUNK;
      const part = queries.slice(start, start + CHUNK);
      const replies = await engine(bin, part.flat());
      let k = 0;
      part.forEach((q, j) => { k += q.length; answers[start + j] = replies[k - 1]; });
      if (replies.length < k) throw new Error('engine died');
    }
  };
  await Promise.all(Array.from({ length: jobs }, worker));
  return answers;
}

const xy = (w: number, i: number): [number, number] => [i % w, Math.floor(i / w)];
const setup = (w: number, h: number, moves: [number, number][]) => [`newgame ${w} ${h}`, ...moves.map(([x, y]) => `play ${x} ${y}`)];

// ---------- building ----------

interface Capture { ply: number; by: Player; dots: number[]; points: number[] }

/** Every capture in the game: the ply, the enemy dots newly taken, the area enclosed. */
function captures(rec: GameRec): { states: Game[]; caps: Capture[] } {
  let g = newGame({ width: rec.w, height: rec.h });
  const states = [g];
  const caps: Capture[] = [];
  rec.moves.forEach((m, ply) => {
    const by = g.turn;
    const next = play(g, m);
    const dots = [...next.dots.keys()].filter((i) => next.dots[i] && next.dots[i] !== by && next.territory[i] === by && g.territory[i] !== by);
    if (dots.length) {
      const points = [...next.territory.keys()].filter((i) => next.territory[i] === by && g.territory[i] !== by);
      caps.push({ ply, by, dots, points });
    }
    g = next;
    states.push(g);
  });
  return { states, caps };
}

/** Free points within NEAR (8 directions) of `area`. */
function near(g: Game, area: number[], r = NEAR): number[] {
  const w = g.options.width, h = g.options.height;
  const out = new Set<number>();
  for (const a of area) {
    const [ax, ay] = xy(w, a);
    for (let y = Math.max(0, ay - r); y <= Math.min(h - 1, ay + r); y++)
      for (let x = Math.max(0, ax - r); x <= Math.min(w - 1, ax + r); x++)
        if (g.dots[y * w + x] === 0 && g.territory[y * w + x] === 0) out.add(y * w + x);
  }
  return [...out].sort((a, b) => a - b);
}

/** Choose the target: the taken dot that was on the board longest (a dot of the group under attack). */
function target(rec: GameRec, cap: Capture, before: number): number | null {
  const order = new Map(rec.moves.map((m, k) => [m, k]));
  const old = cap.dots.filter((i) => (order.get(i) ?? 1e9) < before).sort((a, b) => order.get(a)! - order.get(b)!);
  return old[0] ?? null;
}

async function build(bin: string, paths: string[], jobs: number) {
  const out: Position[] = [];
  for (const path of paths) {
    const rec = readExport(path);
    const { states, caps } = captures(rec);
    const owner: Player = rec.engine === 1 ? 2 : 1;
    const mv = (n: number) => rec.moves.slice(0, n).map((m) => xy(rec.w, m));
    const T = (i: number) => xy(rec.w, i).join(' ');

    // 1. Engine moves followed by an owner capture within WINDOW plies.
    type Cand = { ply: number; cap: Capture; t: number };
    const cands: Cand[] = [];
    for (let ply = 0; ply < rec.moves.length; ply++) {
      if (states[ply].turn !== rec.engine) continue;
      const cap = caps.find((c) => c.by === owner && c.ply > ply && c.ply <= ply + WINDOW);
      if (!cap) continue;
      const t = target(rec, cap, ply);
      if (t !== null) cands.push({ ply, cap, t });
    }
    // Proved forced after the engine's move? And with the engine to move first?
    const after = await ask(bin, cands.map((c) => [...setup(rec.w, rec.h, mv(c.ply + 1)), `solve for ${owner} moves ${MOVES} ${SOLVE} target ${T(c.t)}`]), jobs);
    const proved = cands.filter((_, k) => after[k].startsWith('forced'));
    const first = await ask(bin, proved.map((c) => [...setup(rec.w, rec.h, mv(c.ply)), `solve for ${owner} answer 1 moves ${MOVES} ${SOLVE} target ${T(c.t)}`]), jobs);
    console.error(`${rec.name}: ${cands.length} engine moves before a capture, ${proved.length} proved forced after the move`);
    for (let k = 0; k < proved.length; k++) {
      const c = proved[k];
      const g = states[c.ply];
      const base = { size: [rec.w, rec.h] as [number, number], moves: mv(c.ply), toPlay: rec.engine, target: xy(rec.w, c.t), played: xy(rec.w, rec.moves[c.ply]), source: 'engine-loss' };
      if (first[k].startsWith('forced')) {
        out.push({ id: `${rec.name}/${c.ply + 1}`, kind: 'DOOMED', ...base, area: c.cap.points.map((i) => xy(rec.w, i)) });
        continue;
      }
      if (!first[k].startsWith('none')) continue; // node limit: unknown
      const tries = near(g, c.cap.points);
      const r = await ask(bin, tries.map((m) => [...setup(rec.w, rec.h, [...mv(c.ply), xy(rec.w, m)]), `solve for ${owner} moves ${MOVES} ${SOLVE} target ${T(c.t)}`]), jobs);
      const good = tries.filter((_, j) => r[j].startsWith('none')).map((m) => xy(rec.w, m));
      if (good.length) out.push({ id: `${rec.name}/${c.ply + 1}`, kind: 'SAVE', ...base, good });
    }

    // 2. ATTACK: owner moves before their own captures (within WINDOW plies), proved forced.
    const acands: Cand[] = [];
    for (let ply = 0; ply < rec.moves.length; ply++) {
      if (states[ply].turn !== owner) continue;
      const cap = caps.find((c) => c.by === owner && c.ply >= ply && c.ply <= ply + WINDOW);
      if (!cap) continue;
      const t = target(rec, cap, ply);
      if (t !== null) acands.push({ ply, cap, t });
    }
    const ap = await ask(bin, acands.map((c) => [...setup(rec.w, rec.h, mv(c.ply)), `solve for ${owner} moves ${MOVES} ${SOLVE} target ${T(c.t)}`]), jobs);
    const aproved = acands.filter((_, k) => ap[k].startsWith('forced'));
    console.error(`${rec.name}: ${acands.length} owner moves before a capture, ${aproved.length} proved forced`);
    for (const c of aproved) {
      const good = await winners(bin, rec, states[c.ply], mv(c.ply), owner, c.t, c.cap.points, jobs);
      if (good.length) out.push({ id: `${rec.name}/${c.ply + 1}`, kind: 'ATTACK', size: [rec.w, rec.h], moves: mv(c.ply), toPlay: owner, target: xy(rec.w, c.t), played: xy(rec.w, rec.moves[c.ply]), source: 'owner-capture', good, andro: (c.cap.ply - c.ply) / 2 + 1 });
    }

    // 3. ATTACK: captures the engine could have forced (no target, so no quiet moves).
    const eplies = [...rec.moves.keys()].filter((p) => states[p].turn === rec.engine);
    const ep = await ask(bin, eplies.map((p) => [...setup(rec.w, rec.h, mv(p)), `solve for ${rec.engine} moves ${MOVES} nodes 3000000`]), jobs);
    let missed = 0;
    for (let k = 0; k < eplies.length; k++) {
      if (!ep[k].startsWith('forced')) continue;
      const p = eplies[k];
      // The line's first capture: its enemy dots are the targets; take the first.
      const line = [...ep[k].matchAll(/(\w):(\d+),(\d+)/g)].map((m) => [m[1], Number(m[2]), Number(m[3])] as const);
      let g = states[p];
      let t: number | null = null;
      const zone: number[] = [];
      for (const [, x, y] of line) {
        const i = y * rec.w + x;
        zone.push(i);
        const next = play(g, i);
        const taken = [...next.dots.keys()].filter((j) => next.dots[j] === owner && next.territory[j] === rec.engine && g.territory[j] !== rec.engine);
        g = next;
        if (taken.length) { t = taken[0]; zone.push(...[...next.territory.keys()].filter((j) => next.territory[j] === rec.engine)); break; }
      }
      if (t === null) continue;
      const good = await winners(bin, rec, states[p], mv(p), rec.engine, t, zone, jobs, '');
      if (good.length) {
        missed++;
        out.push({ id: `${rec.name}/${p + 1}`, kind: 'ATTACK', size: [rec.w, rec.h], moves: mv(p), toPlay: rec.engine, target: xy(rec.w, t), played: xy(rec.w, rec.moves[p]), source: 'engine-missed', good });
      }
    }
    console.error(`${rec.name}: ${missed} captures the engine missed`);

    // 4. The owner's labels (game 3, i.e. the 13x13 game): move 88 Red (2,5), moves 103, 105 and
    // 109-117 Blue. Kept only if the reader agrees, as ATTACK positions.
    if (rec.w === 13) {
      for (const n of [88, 103, 105, 109, 111, 113, 115, 117]) {
        const ply = n - 1;
        const side = states[ply].turn;
        const played = n === 88 ? 5 * rec.w + 2 : rec.moves[ply];
        // Target: for Red at 88, the Blue dot (3,6) the owner's line takes; for Blue,
        // the first Red dot of the capture at move 117.
        const t = n === 88 ? 6 * rec.w + 3 : target(rec, caps.find((c) => c.ply === 116)!, ply)!;
        const area = n === 88 ? near(states[ply], [t], 2) : caps.find((c) => c.ply === 116)!.points;
        const already = out.find((o) => o.id === `${rec.name}/${n}` && o.kind === 'ATTACK');
        let proof = '';
        let depth = MOVES;
        for (const moves of [4, 5, 6]) {
          depth = moves;
          [proof] = await ask(bin, [[...setup(rec.w, rec.h, mv(ply)), `solve for ${side} moves ${moves} ${SOLVE} target ${T(t)}`]], 1);
          if (proof.startsWith('forced')) break;
        }
        console.error(`label move ${n} (${side === 1 ? 'Blue' : 'Red'} ${xy(rec.w, played)}): reader: ${proof.slice(0, 90)}${already ? ' (already in the set)' : ''}`);
        if (already) { already.source = 'owner-label'; continue; }
        if (!proof.startsWith('forced')) {
          // Beyond the reader: kept on the owner's judgement, the owner's move as the answer.
          out.push({ id: `${rec.name}/${n}`, kind: 'LABEL', size: [rec.w, rec.h], moves: mv(ply), toPlay: side, target: xy(rec.w, t), played: xy(rec.w, played), source: 'owner-label', good: [xy(rec.w, played)] });
          continue;
        }
        const good = await winners(bin, rec, states[ply], mv(ply), side, t, area, jobs, SOLVE, depth);
        if (!good.some(([x, y]) => y * rec.w + x === played)) console.error(`  label move ${n}: owner's move not proved winning`);
        if (good.length) out.push({ id: `${rec.name}/${n}`, kind: 'ATTACK', size: [rec.w, rec.h], moves: mv(ply), toPlay: side, target: xy(rec.w, t), played: xy(rec.w, played), source: 'owner-label', good });
      }
    }
  }
  out.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }) || a.kind.localeCompare(b.kind));
  writeFileSync(FILE, out.map((p) => JSON.stringify(p)).join('\n') + '\n');
  const count = (k: string) => out.filter((p) => p.kind === k).length;
  console.error(`wrote ${out.length} positions: SAVE ${count('SAVE')}, DOOMED ${count('DOOMED')}, ATTACK ${count('ATTACK')}, LABEL ${count('LABEL')}`);
}

/** First moves after which the capture of `t` stays forced with the defender to move. */
async function winners(bin: string, rec: GameRec, g: Game, moves: [number, number][], side: Player, t: number, area: number[], jobs: number, solve = SOLVE, n = MOVES): Promise<[number, number][]> {
  const tries = near(g, area);
  const immediate = (m: number) => play(g, m).territory[t] === side;
  const q = tries.filter((m) => !immediate(m));
  const r = await ask(bin, q.map((m) => [...setup(rec.w, rec.h, [...moves, xy(rec.w, m)]), `solve for ${side} answer 1 moves ${n - 1} ${solve} target ${xy(rec.w, t).join(' ')}`]), jobs);
  const good = new Set([...tries.filter(immediate), ...q.filter((_, j) => r[j].startsWith('forced'))]);
  return tries.filter((m) => good.has(m)).map((m) => xy(rec.w, m));
}

// ---------- scoring ----------

/** Dots held by the side to move minus dots held by the other side. */
function margin(p: Position): number {
  const [w, h] = p.size;
  const g = p.moves.reduce((g, [x, y]) => play(g, y * w + x), newGame({ width: w, height: h }));
  const held = (q: Player) => g.dots.filter((d, i) => d && d !== q && g.territory[i] === q).length;
  return held(p.toPlay) - held(p.toPlay === 1 ? 2 : 1);
}

async function score(args: Map<string, string>, failures: boolean) {
  const bin = args.get('--bin')!;
  const seeds = Number(args.get('--seeds') ?? 3);
  const jobs = Number(args.get('--jobs') ?? 2);
  const opts = (args.get('--opts') ?? 'level=7,threads=2').split(',').filter(Boolean).map((o) => o.split('='));
  const settings = opts.map(([k, v]) => `set ${k} ${v}`);
  if (!opts.some(([k]) => k === 'time')) settings.push('set time 60000'); // the playout count decides, not the clock
  let all: Position[] = readFileSync(FILE, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const limit = Number(args.get('--limit') ?? 0);
  if (limit) all = all.filter((_, k) => k % Math.ceil(all.length / limit) === 0);
  const t0 = Date.now();
  const queries = all.flatMap((p) => Array.from({ length: seeds }, (_, s) => [...setup(p.size[0], p.size[1], p.moves), ...settings, `set seed ${s + 1}`, 'bestmove']));
  const answers = await ask(bin, queries, jobs);
  const tally = new Map<string, [number, number]>();
  all.forEach((p, k) => {
    for (let s = 0; s < seeds; s++) {
      const a = answers[k * seeds + s];
      const [x, y] = a.split(' ').map(Number);
      let ok: boolean;
      if (p.kind === 'DOOMED') {
        const inside = p.area!.some(([ax, ay]) => Math.abs(ax - x) <= 1 && Math.abs(ay - y) <= 1);
        ok = !inside;
      } else ok = p.good!.some(([gx, gy]) => gx === x && gy === y);
      // NARROW: the ATTACK positions with at most three winning first moves.
      // close: the side to move is at most 5 dots ahead or behind (far behind or ahead,
      // every move looks the same to a search that only counts wins).
      const keys = p.kind === 'ATTACK' && p.good!.length <= 3 ? ['ATTACK', 'NARROW'] : [p.kind];
      if (Math.abs(margin(p)) <= 5) keys.push(...keys.map((key) => `${key} close`));
      for (const key of keys) {
        const v = tally.get(key) ?? [0, 0];
        tally.set(key, [v[0] + (ok ? 1 : 0), v[1] + 1]);
      }
      if (!ok && failures) console.log(`miss ${p.kind} ${p.id} seed ${s + 1}: played ${x},${y}${p.good ? ` good ${p.good.map((g) => g.join(',')).join(' ')}` : ''}`);
    }
  });
  const pct = (k: string) => { const [a, b] = tally.get(k) ?? [0, 0]; return `${k} ${b ? ((100 * a) / b).toFixed(1) : '-'}% (${a}/${b})`; };
  console.log(`  close: ${['SAVE', 'DOOMED', 'ATTACK', 'NARROW'].map((k) => pct(`${k} close`)).join(' | ')}`);
  console.log(`${bin.replace(/^.*\//, '')} ${args.get('--opts') ?? ''} seeds ${seeds}: ${['SAVE', 'DOOMED', 'ATTACK', 'NARROW', 'LABEL'].map(pct).join(' | ')} | ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

const argv = process.argv.slice(2);
if (argv[0] === 'build') {
  const jobs = Number(process.env.JOBS ?? 4);
  await build(argv[1], argv.slice(2), jobs);
} else {
  const m = new Map<string, string>();
  for (let k = 0; k < argv.length; k++) if (argv[k].startsWith('--') && argv[k + 1] && !argv[k + 1].startsWith('--')) m.set(argv[k], argv[++k]);
  await score(m, argv.includes('--failures'));
}
