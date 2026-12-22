// Match runner for Faritany engines. The referee is the TypeScript rules core
// (packages/rules): it validates every move and scores every game.
//
//   node engine/match/runner.ts --pair draft:oppai --size 13x13 --ms 300 \
//     --games 100 --concurrency 4 --out results/run.jsonl [engine paths...]
//
// Engines (paths are given on the command line, see engine/match/README.md):
//   draft   our engine (engine/), text protocol, command `bestmove`
//   oppai   oppai-rs `oppai-cli`, JSON lines protocol, UCT solver
//   katago  KataGoDots `katago gtp`, GTP with Dots extensions
//   kd      KataGoDots as the app runs it (engine/katagodots/kd-native), a fixed
//           number of net visits per move (`--kd-visits`, default 32)
//
// Every engine is told every move, its own included, and never applies a move
// by itself. Games start from an opening: the usual cross of four dots near the
// centre plus two random dots; each opening is played twice with colours swapped.

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { appendFileSync, createWriteStream, existsSync, readFileSync, type WriteStream } from 'node:fs';
import { resolve } from 'node:path';
import { newGame, play, isLegal, score, other, type Game, type Player } from '../../packages/rules/src/index.ts';

type Args = Record<string, string>;
function parseArgs(argv: string[]): Args {
  const a: Args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : '1';
      a[k] = v;
    }
  }
  return a;
}
const args = parseArgs(process.argv.slice(2));

// ---------------------------------------------------------------- processes

class Proc {
  private child: ChildProcessWithoutNullStreams;
  private buf = '';
  private lines: string[] = [];
  private waiter: (() => void) | null = null;
  dead = false;
  constructor(cmd: string, argv: string[], cwd: string, errLog: WriteStream | null, env: NodeJS.ProcessEnv = process.env) {
    this.child = spawn(cmd, argv, { cwd, env });
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', (d: string) => {
      this.buf += d;
      let k: number;
      while ((k = this.buf.indexOf('\n')) >= 0) {
        this.lines.push(this.buf.slice(0, k).replace(/\r$/, ''));
        this.buf = this.buf.slice(k + 1);
      }
      this.wake();
    });
    this.child.stderr.on('data', (d) => errLog?.write(d));
    this.child.on('exit', () => {
      this.dead = true;
      this.wake();
    });
    this.child.on('error', () => {
      this.dead = true;
      this.wake();
    });
  }
  private wake() {
    const w = this.waiter;
    this.waiter = null;
    w?.();
  }
  send(line: string) {
    if (!this.dead) this.child.stdin.write(line + '\n');
  }
  async readLine(timeoutMs: number): Promise<string> {
    const end = Date.now() + timeoutMs;
    while (this.lines.length === 0) {
      if (this.dead) throw new Error('engine exited');
      const left = end - Date.now();
      if (left <= 0) throw new Error('timeout');
      await new Promise<void>((res) => {
        const t = setTimeout(() => {
          this.waiter = null;
          res();
        }, left);
        this.waiter = () => {
          clearTimeout(t);
          res();
        };
      });
    }
    return this.lines.shift()!;
  }
  /** GTP-style answer: lines up to an empty line; first starts with = or ?. */
  async gtp(cmd: string, timeoutMs: number): Promise<{ ok: boolean; text: string; extra: string[] }> {
    this.send(cmd);
    const extra: string[] = [];
    for (;;) {
      const l = await this.readLine(timeoutMs);
      if (l.startsWith('=') || l.startsWith('?')) {
        const body = [l.slice(1).trim()];
        for (;;) {
          const m = await this.readLine(timeoutMs);
          if (m === '') break;
          body.push(m);
        }
        return { ok: l[0] === '=', text: body.join('\n').trim(), extra };
      }
      if (l !== '') extra.push(l);
    }
  }
  kill() {
    this.dead = true;
    try {
      this.child.stdin.end();
      this.child.kill('SIGKILL');
    } catch {
      /* already gone */
    }
  }
}

// ---------------------------------------------------------------- engines

interface Move {
  x: number;
  y: number;
}
interface Proposal {
  moves: Move[]; // best first; the runner takes the first legal one
  note?: string;
}

interface Engine {
  name: string;
  start(w: number, h: number): Promise<void>;
  newGame(w: number, h: number): Promise<void>;
  /** Tell the engine about a move. Returns false if the engine refuses it. */
  played(m: Move, p: Player): Promise<boolean>;
  propose(p: Player, ms: number): Promise<Proposal>;
  close(): void;
}

const threads = Number(args.threads ?? 2);
/** `--again 1`: the capturer plays again (only our own engines know this rule). */
const again = args.again === '1';
const errDir = args.logs ?? '.';

class Draft implements Engine {
  name: string;
  proc!: Proc;
  bin: string;
  /** Extra settings, "key=value,key=value", sent as `set key value`. */
  opts: string;
  constructor(name: string, bin: string, opts: string) {
    this.name = name;
    this.bin = bin;
    this.opts = opts;
  }
  async start() {
    this.proc = new Proc(this.bin, [], errDir, null);
    await this.proc.gtp(`set threads ${threads}`, 5000);
    for (const kv of this.opts.split(',').filter((s) => s)) {
      const [k, v] = kv.split('=');
      const r = await this.proc.gtp(k === 'net' ? `loadnet ${v}` : k.startsWith('t_') ? `tune ${k.slice(2)} ${v}` : `set ${k} ${v}`, 5000);
      if (!r.ok) throw new Error(`${this.name}: set ${k} ${v}: ${r.text}`);
    }
  }
  async newGame(w: number, h: number) {
    await this.proc.gtp(`newgame ${w} ${h} ${again ? 1 : 0}`, 5000);
    await this.proc.gtp(`set seed ${Math.floor(Math.random() * 1e9)}`, 5000);
  }
  async played(m: Move) {
    return (await this.proc.gtp(`play ${m.x} ${m.y}`, 5000)).ok;
  }
  async propose(_p: Player, ms: number) {
    await this.proc.gtp(`set time ${ms}`, 5000);
    const r = await this.proc.gtp('bestmove', ms + 10000);
    if (!r.ok) throw new Error(`draft: ${r.text}`);
    const [x, y] = r.text.split(/\s+/).map(Number);
    return { moves: [{ x, y }] };
  }
  close() {
    this.proc?.kill();
  }
}

/** KataGoDots with the app's own search (kd_harness.cpp), native build. Strength is a
 *  fixed number of visits per move, so it plays the same on any machine. */
class Kd extends Draft {
  model: string;
  visits: number;
  constructor(bin: string, model: string, visits: number) {
    super(`kd${visits}`, bin, '');
    this.model = model;
    this.visits = visits;
  }
  async start() {
    this.proc = new Proc(this.bin, [], errDir, createWriteStream(`${errDir}/kd-stderr.log`, { flags: 'a' }));
    await this.proc.gtp(`open ${this.model}`, 5000);
    await this.proc.gtp(`set visits ${this.visits}`, 5000);
    await this.proc.gtp('set time 3600000', 5000);
  }
  async newGame(w: number, h: number) {
    const r = await this.proc.gtp(`newgame ${w} ${h} ${again ? 1 : 0}`, 60000);
    if (!r.ok) throw new Error(`kd: ${r.text}`);
    await this.proc.gtp(`set seed ${Math.floor(Math.random() * 1e9)}`, 5000);
  }
  async propose() {
    const r = await this.proc.gtp('bestmove', 3600000);
    if (!r.ok) throw new Error(`kd: ${r.text}`);
    if (r.text === 'none') return { moves: [], note: 'kd offered no move' };
    const [x, y] = r.text.split(/\s+/).map(Number);
    return { moves: [{ x, y }] };
  }
}

class Oppai implements Engine {
  name = 'oppai';
  proc!: Proc;
  w = 0;
  h = 0;
  bin: string;
  constructor(bin: string) {
    this.bin = bin;
  }
  async start() {
    this.proc = new Proc(this.bin, ['-t', String(threads)], errDir, null, { ...process.env, RUST_LOG: 'error' });
  }
  private async call(req: object, timeoutMs: number): Promise<any> {
    this.proc.send(JSON.stringify(req));
    for (;;) {
      const l = await this.proc.readLine(timeoutMs);
      if (l.startsWith('{')) return JSON.parse(l);
    }
  }
  async newGame(w: number, h: number) {
    this.w = w;
    this.h = h;
    await this.call({ command: 'Init', width: w, height: h }, 10000);
  }
  // Blue (1) is oppai's Black, Red (2) is oppai's Red. Only names.
  private pl(p: Player) {
    return p === 1 ? 'Black' : 'Red';
  }
  async played(m: Move, p: Player) {
    const r = await this.call({ command: 'PutPoint', coords: m, player: this.pl(p) }, 5000);
    return r.put === true;
  }
  async propose(p: Player, ms: number) {
    const r = await this.call({ command: 'Analyze', player: this.pl(p), constraint: { type: 'Time', value: ms } }, ms + 10000);
    const moves: Move[] = (r.moves ?? []).map((m: any) => ({ x: m.coords.x, y: m.coords.y }));
    return { moves };
  }
  close() {
    this.proc?.kill();
  }
}

class KataGo implements Engine {
  name = 'katago';
  proc!: Proc;
  w = 0;
  h = 0;
  transpose = false;
  ms = 0;
  bin: string;
  model: string;
  cfg: string;
  home: string;
  constructor(bin: string, model: string, cfg: string, home: string) {
    this.bin = bin;
    this.model = model;
    this.cfg = cfg;
    this.home = home;
  }
  async start(w: number, h: number) {
    // KataGoDots boards are at most 39 wide and 32 high: transpose taller boards.
    this.transpose = h > 32;
    const [kw, kh] = this.transpose ? [h, w] : [w, h];
    const overrides = [
      `homeDataDir=${this.home}`,
      `numSearchThreads=${Number(args['katago-threads'] ?? threads)}`,
      'nnMaxBatchSize=16',
      'openclReTunePerBoardSize=true',
      `maxBoardXSizeForNNBuffer=${kw}`,
      `maxBoardYSizeForNNBuffer=${kh}`,
      'maxVisits=10000000',
      'maxPlayouts=10000000',
    ].join(',');
    const log = createWriteStream(`${errDir}/katago-stderr.log`, { flags: 'a' });
    this.proc = new Proc(this.bin, ['gtp', '-model', this.model, '-config', this.cfg, '-override-config', overrides], errDir, log);
    const r = await this.proc.gtp('name', 600000);
    if (!r.ok) throw new Error('katago did not start');
  }
  private loc(m: Move) {
    return this.transpose ? `(${m.y},${m.x})` : `(${m.x},${m.y})`;
  }
  async newGame(w: number, h: number) {
    this.w = w;
    this.h = h;
    const [kw, kh] = this.transpose ? [h, w] : [w, h];
    const a = await this.proc.gtp(`rectangular_boardsize ${kw} ${kh}`, 10000);
    const b = await this.proc.gtp('clear_board', 10000);
    if (!a.ok || !b.ok) throw new Error(`katago: ${a.text} ${b.text}`);
  }
  private pl(p: Player) {
    return p === 1 ? 'P1' : 'P2';
  }
  async played(m: Move, p: Player) {
    return (await this.proc.gtp(`play ${this.pl(p)} ${this.loc(m)}`, 10000)).ok;
  }
  /** "C-R" (column from 1, row from the bottom) to our coordinates. */
  private parse(s: string): Move | null {
    const k = /^(\d+)-(\d+)$/.exec(s.trim());
    if (!k) return null;
    const [kw, kh] = this.transpose ? [this.h, this.w] : [this.w, this.h];
    const kx = Number(k[1]) - 1;
    const ky = kh - Number(k[2]);
    void kw;
    return this.transpose ? { x: ky, y: kx } : { x: kx, y: ky };
  }
  async propose(p: Player, ms: number) {
    if (this.ms !== ms) {
      await this.proc.gtp(`kata-set-param maxTime ${ms / 1000}`, 5000);
      this.ms = ms;
    }
    // kata-search_analyze searches without playing and lists the candidate
    // moves. Grounding (a pass that ends the game in international Dots) does
    // not exist in Faritany, so it is removed from the whole search tree for
    // both players with `avoid ... ground <depth>`.
    const avoid = 'avoid P1 ground 100000 avoid P2 ground 100000';
    const r = await this.proc.gtp(`kata-search_analyze ${this.pl(p)} minmoves 12 ${avoid}`, ms + 30000);
    if (!r.ok) throw new Error(`katago: ${r.text}`);
    const lines = [r.text, ...r.extra].join('\n').split('\n');
    const info = lines.filter((l) => l.startsWith('info')).pop() ?? '';
    const ranked: { m: string; order: number }[] = [];
    for (const seg of info.split(/(?=info move )/)) {
      const mm = /info move (\S+) .*?order (\d+)/.exec(seg);
      if (mm) ranked.push({ m: mm[1], order: Number(mm[2]) });
    }
    ranked.sort((a, b) => a.order - b.order);
    // The final "play" line can still say "ground" with avoid in force; the
    // ranked list (order 0 first) is the search result without grounding.
    const moves = ranked.map((x) => this.parse(x.m)).filter((m): m is Move => m !== null);
    const top = ranked[0]?.m ?? '';
    const note = /^\d+-\d+$/.test(top) ? undefined : `katago chose ${top || '(nothing)'}`;
    return { moves, note };
  }
  close() {
    this.proc?.kill();
  }
}

function makeEngine(name: string): Engine {
  // Two builds or settings of our engine can meet: `draft` and `base`.
  if (name === 'draft') return new Draft('draft', resolve(args.draft ?? 'engine/target/release/faritany-engine'), args['draft-opts'] ?? '');
  if (name === 'base') return new Draft('base', resolve(args.base ?? args.draft ?? 'engine/target/release/faritany-engine'), args['base-opts'] ?? '');
  if (name === 'kd') {
    if (!args['kd-model']) throw new Error('kd needs --kd-model (the KataGoDots net, see engine/katagodots/README.md)');
    return new Kd(resolve(args.kd ?? 'engine/katagodots/kd-native'), resolve(args['kd-model']), Number(args['kd-visits'] ?? 32));
  }
  if (name === 'oppai') return new Oppai(resolve(args.oppai!));
  if (name === 'katago') return new KataGo(resolve(args.katago!), resolve(args['katago-model']!), resolve(args['katago-cfg'] ?? 'engine/match/katago_dots.cfg'), resolve(args['katago-home']!));
  throw new Error(`unknown engine ${name}`);
}

// ---------------------------------------------------------------- openings

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/** Cross near the centre, then one random dot each nearby. Moves alternate from Blue. */
function opening(w: number, h: number, k: number): Move[] {
  const r = rng(1000003 * (k + 1) + w * 101 + h);
  for (;;) {
    const cx = Math.floor(w / 2) - 1 + Math.floor(r() * 3) - 1;
    const cy = Math.floor(h / 2) - 1 + Math.floor(r() * 3) - 1;
    const flip = r() < 0.5;
    const moves: Move[] = flip
      ? [{ x: cx, y: cy }, { x: cx + 1, y: cy }, { x: cx + 1, y: cy + 1 }, { x: cx, y: cy + 1 }]
      : [{ x: cx + 1, y: cy }, { x: cx, y: cy }, { x: cx, y: cy + 1 }, { x: cx + 1, y: cy + 1 }];
    for (let j = 0; j < 2; j++) {
      const x = cx + Math.floor(r() * 8) - 3;
      const y = cy + Math.floor(r() * 8) - 3;
      moves.push({ x, y });
    }
    let g = newGame({ width: w, height: h });
    let ok = true;
    for (const m of moves) {
      const i = m.y * w + m.x;
      if (m.x < 0 || m.y < 0 || m.x >= w || m.y >= h || !isLegal(g, i)) {
        ok = false;
        break;
      }
      g = play(g, i);
    }
    if (ok && g.captures.length === 0) return moves;
  }
}

// ---------------------------------------------------------------- games

interface GameRecord {
  id: number;
  size: [number, number];
  ms: number;
  opening: number;
  blue: string;
  red: string;
  moves: number[];
  score: [number, number];
  result: 'blue' | 'red' | 'draw';
  /** Set when the game ended by a failure instead of a full board. */
  failure?: { by: string; kind: string; detail: string };
  events: string[];
  seconds: number;
}

async function playGame(id: number, blue: Engine, red: Engine, w: number, h: number, ms: number, openingNo: number): Promise<GameRecord> {
  const t0 = Date.now();
  const events: string[] = [];
  let g: Game = newGame({ width: w, height: h, captureAgain: again });
  await blue.newGame(w, h);
  await red.newGame(w, h);
  const side = (p: Player) => (p === 1 ? blue : red);
  const rec: GameRecord = { id, size: [w, h], ms, opening: openingNo, blue: blue.name, red: red.name, moves: [], score: [0, 0], result: 'draw', events, seconds: 0 };
  const apply = async (m: Move) => {
    const p = g.turn;
    const i = m.y * w + m.x;
    g = play(g, i);
    rec.moves.push(i);
    for (const e of [blue, red]) {
      const ok = await e.played(m, p);
      if (!ok) events.push(`move ${rec.moves.length}: ${e.name} refused ${m.x},${m.y} (rules mismatch)`);
    }
  };
  const fail = (by: Engine, kind: string, detail: string) => {
    rec.failure = { by: by.name, kind, detail };
    rec.result = by === blue ? 'red' : 'blue';
  };
  for (const m of opening(w, h, openingNo)) await apply(m);
  while (!g.over) {
    const p = g.turn;
    const e = side(p);
    let prop: Proposal;
    const t = Date.now();
    try {
      prop = await e.propose(p, ms);
    } catch (err) {
      fail(e, 'error', String(err));
      break;
    }
    const took = Date.now() - t;
    if (took > ms * 2 + 2000) events.push(`move ${rec.moves.length + 1}: ${e.name} took ${took} ms`);
    if (prop.note) events.push(`move ${rec.moves.length + 1}: ${prop.note}`);
    const legal = prop.moves.filter((m) => m.x >= 0 && m.y >= 0 && m.x < w && m.y < h && isLegal(g, m.y * w + m.x));
    if (prop.moves.length && legal[0] !== prop.moves[0]) {
      events.push(`move ${rec.moves.length + 1}: ${e.name} first choice ${prop.moves[0].x},${prop.moves[0].y} illegal`);
    }
    if (legal.length === 0 && prop.note) {
      // The engine only offered a move Faritany does not have (KataGo's
      // grounding, or nothing at the very end): play a random legal move for it
      // and log it.
      // Prefer points where the new dot is not caught in a trap.
      let free: number[] = [];
      for (let i = 0; i < w * h; i++) if (isLegal(g, i)) free.push(i);
      const safe = free.filter((i) => score(play(g, i), other(p)) === score(g, other(p)));
      if (safe.length) free = safe;
      const i = free[Math.floor(Math.random() * free.length)];
      events.push(`move ${rec.moves.length + 1}: random move for ${e.name}`);
      legal.push({ x: i % w, y: Math.floor(i / w) });
    }
    if (legal.length === 0) {
      fail(e, 'illegal', JSON.stringify(prop.moves.slice(0, 3)));
      break;
    }
    await apply(legal[0]);
  }
  const s1 = score(g, 1);
  const s2 = score(g, 2);
  rec.score = [s1, s2];
  if (!rec.failure) rec.result = s1 === s2 ? 'draw' : s1 > s2 ? 'blue' : 'red';
  rec.seconds = Math.round((Date.now() - t0) / 1000);
  return rec;
}

async function main() {
  const [a, b] = (args.pair ?? 'draft:oppai').split(':');
  const [w, h] = (args.size ?? '13x13').split('x').map(Number);
  const ms = Number(args.ms ?? 300);
  const games = Number(args.games ?? 2);
  const conc = Number(args.concurrency ?? 1);
  const out = args.out ?? 'games.jsonl';
  const firstOpening = Number(args['first-opening'] ?? 0);
  // Resume: skip game ids already in the output file.
  const done = new Set<number>();
  if (existsSync(out)) {
    const text = readFileSync(out, 'utf8');
    for (const l of text.split('\n')) {
      if (!l.trim()) continue;
      try {
        done.add(JSON.parse(l).id);
      } catch {
        console.error(`skipping a broken line in ${out} (its game will be replayed)`);
      }
    }
    // A run cut short may leave a half-written last line: start on a new line.
    if (text.length && !text.endsWith('\n')) appendFileSync(out, '\n');
  }
  let next = 0;
  const worker = async (k: number) => {
    let ea: Engine | null = null;
    let eb: Engine | null = null;
    const boot = async () => {
      ea?.close();
      eb?.close();
      ea = makeEngine(a);
      eb = makeEngine(b);
      await ea.start(w, h);
      await eb.start(w, h);
    };
    await boot();
    for (;;) {
      const id = next++;
      if (id >= games) break;
      if (done.has(id)) continue;
      const openingNo = firstOpening + Math.floor(id / 2);
      const swap = id % 2 === 1;
      const blue = swap ? eb! : ea!;
      const red = swap ? ea! : eb!;
      let rec: GameRecord;
      try {
        rec = await playGame(id, blue, red, w, h, ms, openingNo);
      } catch (err) {
        console.error(`worker ${k} game ${id}: ${err}; restarting engines`);
        appendFileSync(out + '.errors', `${id} ${err}\n`);
        await boot();
        continue;
      }
      appendFileSync(out, JSON.stringify(rec) + '\n');
      console.log(`${id} ${rec.blue}(B) ${rec.score[0]}-${rec.score[1]} ${rec.red}(R) ${rec.result}${rec.failure ? ' ' + rec.failure.kind + ' by ' + rec.failure.by : ''} moves ${rec.moves.length} ${rec.seconds}s events ${rec.events.length}`);
      if (rec.failure && rec.failure.kind === 'error') await boot();
    }
    ea?.close();
    eb?.close();
  };
  await Promise.all(Array.from({ length: conc }, (_, k) => worker(k)));
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
