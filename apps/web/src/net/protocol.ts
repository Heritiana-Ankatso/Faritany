// Games on two devices: the messages, and the host's and the guest's sides of a game.
//
// The host (the Android app with "Host a game") decides everything: it keeps the game,
// checks each of the guest's moves against the rules and sends the whole game back after
// every change. The guest only shows what the host sends and asks for moves. So the two
// devices can never disagree, and a guest that reconnects simply gets the game again.
// Messages are small JSON texts over a WebSocket (see android/.../lan/LanServer.java).
// Nothing here touches the network: transports are given from outside, so it is tested.

import { type Game, type Options, type Player, isLegal, other, play, replay, requestStop } from '@faritany/rules';

/** Bumped when a change to the messages would confuse an older app. */
export const PROTOCOL = 1;
/** The host pings this often; a guest answers. */
export const PING_MS = 10_000;
/** A side that hears nothing for this long counts the connection as lost. */
export const SILENCE_MS = 30_000;
/** A new connection must say hello within this time. */
export const HELLO_MS = 10_000;

/** Everything about the game, as the host sends it. */
export interface NetState {
  /** Counts the games played in this session ("Play again" starts the next). */
  round: number;
  options: Options;
  moves: number[];
  /** Requests to stop: (moves played before, player). */
  stops: [number, Player][];
  over: boolean;
  /** The host's colour; the guest has the other. */
  host: Player;
}

export type ToHost =
  | { t: 'hello'; v: number; key: string; token: string }
  | { t: 'move'; round: number; n: number; p: number }
  | { t: 'stop'; round: number; n: number }
  | { t: 'pong' };

export type Reject = 'key' | 'full' | 'version' | 'bad';

export type ToGuest =
  | { t: 'welcome'; you: Player; state: NetState }
  | { t: 'state'; state: NetState }
  | { t: 'reject'; why: Reject; v: number }
  | { t: 'replaced' }
  | { t: 'bye' }
  | { t: 'ping' };

/** The game a state describes. */
export function gameOf(s: NetState): Game {
  let g = replay(s.options, s.moves);
  for (const [at, p] of s.stops) if (at === g.moves.length) g = requestStop(g, p);
  return s.over && !g.over ? { ...g, over: true } : g;
}

function parse<T>(text: string): T | null {
  try {
    const m = JSON.parse(text);
    return m && typeof m === 'object' && typeof m.t === 'string' ? (m as T) : null;
  } catch {
    return null;
  }
}

/** A short random code (letters and digits that cannot be confused), for keys and tokens. */
export function randomCode(length: number): string {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => abc[b % abc.length]).join('');
}

// ---------------------------------------------------------------- host

/** What the host's transport should do: send to a connection, or close it. */
export type Out = { to: string; msg: ToGuest } | { close: string };

/**
 * The host's side. Feed it the transport's events (open, text, close) and a clock tick;
 * it returns what to send. `game` is the game as it stands; `changed` counts changes so
 * that the screen knows when to redraw.
 */
export class HostSession {
  state: NetState;
  game: Game;
  /** Whether a guest is connected now. */
  guestConn: string | null = null;
  /** The guest's identity (kept by its device), once someone has joined. */
  guestToken: string | null = null;
  private pending = new Map<string, number>();
  private heard = 0;
  private pinged = 0;

  constructor(readonly key: string, options: Options, host: Player, private now: () => number = Date.now) {
    this.state = { round: 1, options, moves: [], stops: [], over: false, host };
    this.game = gameOf(this.state);
  }

  get guest(): Player {
    return other(this.state.host);
  }

  onOpen(conn: string): Out[] {
    this.pending.set(conn, this.now());
    return [];
  }

  onClose(conn: string): Out[] {
    this.pending.delete(conn);
    if (conn === this.guestConn) this.guestConn = null;
    return [];
  }

  onText(conn: string, text: string): Out[] {
    const m = parse<ToHost>(text);
    if (!m) return [];
    if (m.t === 'hello') return this.hello(conn, m);
    if (conn !== this.guestConn) return []; // not the seated guest
    this.heard = this.now();
    if (m.t === 'move') {
      if (this.state.over || m.round !== this.state.round || m.n !== this.state.moves.length
        || this.game.turn !== this.guest || !Number.isInteger(m.p) || !isLegal(this.game, m.p)) {
        return this.toGuest({ t: 'state', state: this.state }); // out of date: here is the game
      }
      this.apply(play(this.game, m.p));
      return this.broadcast();
    }
    if (m.t === 'stop') {
      if (this.state.over || m.round !== this.state.round || m.n !== this.state.moves.length) return this.toGuest({ t: 'state', state: this.state });
      this.apply(requestStop(this.game, this.guest));
      return this.broadcast();
    }
    return []; // pong: heard is enough
  }

  private hello(conn: string, m: Extract<ToHost, { t: 'hello' }>): Out[] {
    this.pending.delete(conn);
    const refuse = (why: Reject): Out[] => [{ to: conn, msg: { t: 'reject', why, v: PROTOCOL } }, { close: conn }];
    if (m.v !== PROTOCOL) return refuse('version');
    if (m.key !== this.key) return refuse('key');
    if (typeof m.token !== 'string' || m.token.length < 6 || m.token.length > 64) return refuse('bad');
    const out: Out[] = [];
    if (this.guestToken !== null && m.token !== this.guestToken && this.guestConn !== null) return refuse('full');
    // The same device again (a reload, the app taking over from the browser), or the seat
    // is free: the newer connection gets the seat.
    if (this.guestConn !== null && this.guestConn !== conn) {
      out.push({ to: this.guestConn, msg: { t: 'replaced' } }, { close: this.guestConn });
    }
    this.guestToken = m.token;
    this.guestConn = conn;
    this.heard = this.now();
    out.push({ to: conn, msg: { t: 'welcome', you: this.guest, state: this.state } });
    return out;
  }

  /** The host plays at point `p`; false when it is not the host's move or not legal. */
  hostMove(p: number): Out[] | null {
    if (this.state.over || this.game.turn !== this.state.host || !isLegal(this.game, p)) return null;
    this.apply(play(this.game, p));
    return this.broadcast();
  }

  hostStop(): Out[] | null {
    if (this.state.over || this.game.stopRequests.includes(this.state.host)) return null;
    this.apply(requestStop(this.game, this.state.host));
    return this.broadcast();
  }

  /** A new game with the same two players. */
  newRound(options: Options = this.state.options): Out[] {
    this.state = { round: this.state.round + 1, options, moves: [], stops: [], over: false, host: this.state.host };
    this.game = gameOf(this.state);
    return this.broadcast();
  }

  /** The host leaves: tell the guest. */
  end(): Out[] {
    const conns = [...this.pending.keys(), ...(this.guestConn ? [this.guestConn] : [])];
    this.pending.clear();
    const out: Out[] = [];
    if (this.guestConn) out.push({ to: this.guestConn, msg: { t: 'bye' } });
    for (const c of conns) out.push({ close: c });
    this.guestConn = null;
    return out;
  }

  /** Call every second or so: pings, and drops connections that went silent. */
  tick(): Out[] {
    const now = this.now();
    const out: Out[] = [];
    for (const [conn, at] of this.pending) {
      if (now - at > HELLO_MS) {
        this.pending.delete(conn);
        out.push({ close: conn });
      }
    }
    if (this.guestConn) {
      if (now - this.heard > SILENCE_MS) {
        out.push({ close: this.guestConn });
        this.guestConn = null;
      } else if (now - this.pinged >= PING_MS) {
        this.pinged = now;
        out.push({ to: this.guestConn, msg: { t: 'ping' } });
      }
    }
    return out;
  }

  private apply(next: Game): void {
    const s = this.state;
    // Only requests since the last move count (rules: a move cancels them).
    const stops = s.stops.filter(([at]) => at === next.moves.length);
    for (const p of next.stopRequests) if (!stops.some(([at, q]) => at === next.moves.length && q === p)) stops.push([next.moves.length, p]);
    this.state = { ...s, moves: next.moves, stops, over: next.over };
    this.game = next;
  }

  private toGuest(msg: ToGuest): Out[] {
    return this.guestConn ? [{ to: this.guestConn, msg }] : [];
  }

  private broadcast(): Out[] {
    return this.toGuest({ t: 'state', state: this.state });
  }
}

// ---------------------------------------------------------------- guest

/** A connection as the guest sees it: the browser's WebSocket, or the app's plugin. */
export interface Transport {
  open(handlers: { open(): void; text(text: string): void; close(): void }): void;
  send(text: string): void;
  close(): void;
}

export type GuestStatus =
  | 'connecting' // first connection, not answered yet
  | 'playing'
  | 'lost' // connection lost; trying again
  | 'rejected' // see `rejected`
  | 'replaced' // the same device joined again elsewhere (the app took over from the browser)
  | 'ended'; // the host left

/**
 * The guest's side: connects, says hello, keeps the host's latest state, asks for moves,
 * and reconnects when the connection drops (the host keeps the seat for the same token).
 */
export class GuestClient {
  status: GuestStatus = 'connecting';
  state: NetState | null = null;
  game: Game | null = null;
  you: Player | null = null;
  rejected: Reject | null = null;
  /** The host's protocol version, when it refused ours. */
  hostVersion = 0;
  private transport: Transport | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private watch: ReturnType<typeof setInterval> | null = null;
  private heard = 0;
  private stopped = false;
  private attempts = 0;

  constructor(
    private readonly connect: () => Transport,
    readonly key: string,
    readonly token: string,
    private readonly onChange: (c: GuestClient) => void,
    private readonly now: () => number = Date.now,
  ) {}

  start(): void {
    this.stopped = false;
    this.open();
    this.watch = setInterval(() => {
      if (this.status === 'playing' && this.now() - this.heard > SILENCE_MS) this.dropped();
    }, 2000);
  }

  /** Leaves the game for good. */
  stop(): void {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
    if (this.watch) clearInterval(this.watch);
    this.retry = this.watch = null;
    const t = this.transport;
    this.transport = null;
    t?.close();
  }

  /** Asks the host to play `p`; false when it is not this player's move. */
  move(p: number): boolean {
    if (!this.canMove() || !isLegal(this.game!, p)) return false;
    return this.send({ t: 'move', round: this.state!.round, n: this.state!.moves.length, p });
  }

  stopGame(): boolean {
    if (this.status !== 'playing' || !this.state || this.state.over) return false;
    return this.send({ t: 'stop', round: this.state.round, n: this.state.moves.length });
  }

  canMove(): boolean {
    return this.status === 'playing' && !!this.game && !this.game.over && this.game.turn === this.you;
  }

  private send(m: ToHost): boolean {
    if (!this.transport) return false;
    try {
      this.transport.send(JSON.stringify(m));
      return true;
    } catch {
      return false;
    }
  }

  private open(): void {
    const t = this.connect();
    this.transport = t;
    t.open({
      open: () => {
        if (this.transport !== t) return;
        this.heard = this.now();
        this.send({ t: 'hello', v: PROTOCOL, key: this.key, token: this.token });
      },
      text: (text) => {
        if (this.transport === t) this.receive(text);
      },
      close: () => {
        if (this.transport === t) this.dropped();
      },
    });
  }

  private receive(text: string): void {
    const m = parse<ToGuest>(text);
    if (!m) return;
    this.heard = this.now();
    this.attempts = 0;
    switch (m.t) {
      case 'welcome':
        this.you = m.you;
        this.setState(m.state);
        this.status = 'playing';
        break;
      case 'state':
        this.setState(m.state);
        break;
      case 'ping':
        this.send({ t: 'pong' });
        return;
      case 'reject':
        this.rejected = m.why;
        this.hostVersion = m.v;
        return this.finish('rejected');
      case 'replaced':
        return this.finish('replaced');
      case 'bye':
        return this.finish('ended');
      default:
        return;
    }
    this.onChange(this);
  }

  private setState(s: NetState): void {
    this.state = s;
    this.game = gameOf(s);
  }

  private finish(status: GuestStatus): void {
    this.status = status;
    this.stop();
    this.onChange(this);
  }

  private dropped(): void {
    if (this.stopped) return;
    const t = this.transport;
    this.transport = null;
    t?.close();
    if (this.status === 'playing') this.status = 'lost';
    this.onChange(this);
    // Quickly at first, then every 5 seconds: the host may come back to the app.
    const wait = Math.min(5000, 1000 * 2 ** Math.min(this.attempts++, 3));
    if (this.retry) clearTimeout(this.retry);
    this.retry = setTimeout(() => {
      this.retry = null;
      if (!this.stopped) this.open();
    }, wait);
  }
}
