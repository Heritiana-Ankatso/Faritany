import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_OPTIONS } from '@faritany/rules';
import {
  GuestClient, HELLO_MS, HostSession, PING_MS, PROTOCOL, SILENCE_MS,
  gameOf, randomCode, type Out, type ToGuest, type Transport,
} from '../src/net/protocol';
import { intentUrl, joinUrl, pageUrl, parseJoin, socketUrl } from '../src/net/join-link';
import { qrModules } from '../src/net/qr';

const options = { ...DEFAULT_OPTIONS, width: 7, height: 7 };
const KEY = 'ABCD2345';
const TOKEN = 'GUEST12345';

function host(now = () => 0) {
  return new HostSession(KEY, options, 1, now);
}
const hello = (token = TOKEN, key = KEY, v = PROTOCOL) => JSON.stringify({ t: 'hello', v, key, token });
const sent = (out: Out[], to: string): ToGuest[] => out.flatMap((o) => ('to' in o && o.to === to ? [o.msg] : []));
const closed = (out: Out[]): string[] => out.flatMap((o) => ('close' in o ? [o.close] : []));

describe('host session', () => {
  it('seats a guest with the right key and sends the game', () => {
    const h = host();
    h.onOpen('c1');
    const out = h.onText('c1', hello());
    expect(sent(out, 'c1')).toEqual([{ t: 'welcome', you: 2, state: h.state }]);
    expect(h.guestConn).toBe('c1');
  });

  it('refuses a wrong key, another version, a bad token, and a second guest', () => {
    const h = host();
    expect(sent(h.onText('c1', hello(TOKEN, 'WRONG123')), 'c1')).toEqual([{ t: 'reject', why: 'key', v: PROTOCOL }]);
    expect(sent(h.onText('c1', hello(TOKEN, KEY, 99)), 'c1')[0]).toMatchObject({ why: 'version' });
    expect(sent(h.onText('c1', hello('X')), 'c1')[0]).toMatchObject({ why: 'bad' });
    h.onText('c2', hello());
    const out = h.onText('c3', hello('OTHER12345'));
    expect(sent(out, 'c3')[0]).toMatchObject({ why: 'full' });
    expect(closed(out)).toEqual(['c3']);
    expect(h.guestConn).toBe('c2');
  });

  it('gives the seat to the same guest on a new connection, and to a newcomer once the guest is gone', () => {
    const h = host();
    h.onText('c1', hello());
    const out = h.onText('c2', hello()); // the app taking over from the browser
    expect(sent(out, 'c1')).toEqual([{ t: 'replaced' }]);
    expect(closed(out)).toEqual(['c1']);
    expect(h.guestConn).toBe('c2');
    h.onClose('c2');
    expect(sent(h.onText('c3', hello('OTHER12345')), 'c3')[0]).toMatchObject({ t: 'welcome' });
  });

  it('plays in turn and checks the guest\'s moves', () => {
    const h = host();
    h.onText('c1', hello());
    expect(h.onText('c1', JSON.stringify({ t: 'move', round: 1, n: 0, p: 10 }))).toEqual([
      { to: 'c1', msg: { t: 'state', state: h.state } },
    ]); // not the guest's turn: only the game again
    expect(h.state.moves).toEqual([]);
    expect(sent(h.hostMove(10)!, 'c1')[0]).toMatchObject({ t: 'state' });
    expect(h.hostMove(11)).toBeNull(); // the guest's turn now
    h.onText('c1', JSON.stringify({ t: 'move', round: 1, n: 1, p: 10 })); // taken
    h.onText('c1', JSON.stringify({ t: 'move', round: 1, n: 0, p: 12 })); // out of date
    expect(h.state.moves).toEqual([10]);
    h.onText('c1', JSON.stringify({ t: 'move', round: 1, n: 1, p: 12 }));
    expect(h.state.moves).toEqual([10, 12]);
    expect(h.game.turn).toBe(1);
  });

  it('ignores moves from a connection that has no seat, and nonsense', () => {
    const h = host();
    h.onText('c1', hello());
    h.hostMove(10);
    expect(h.onText('c9', JSON.stringify({ t: 'move', round: 1, n: 1, p: 12 }))).toEqual([]);
    expect(h.onText('c1', 'not json')).toEqual([]);
    expect(h.onText('c1', '{"t":"move","round":1,"n":1,"p":"12"}')).toHaveLength(1);
    expect(h.state.moves).toEqual([10]);
  });

  it('ends the game when both ask to stop, and starts the next round', () => {
    const h = host();
    h.onText('c1', hello());
    h.hostMove(10);
    h.onText('c1', JSON.stringify({ t: 'stop', round: 1, n: 1 }));
    expect(h.state.stops).toEqual([[1, 2]]);
    expect(h.state.over).toBe(false);
    h.hostStop();
    expect(h.state.over).toBe(true);
    expect(gameOf(h.state).over).toBe(true);
    expect(h.hostMove(11)).toBeNull();
    const out = h.newRound();
    expect(sent(out, 'c1')[0]).toMatchObject({ t: 'state', state: { round: 2, moves: [], over: false } });
    h.onText('c1', JSON.stringify({ t: 'stop', round: 1, n: 1 })); // from the last game: ignored
    expect(h.state.stops).toEqual([]);
  });

  it('a move cancels a request to stop, as in the rules', () => {
    const h = host();
    h.onText('c1', hello());
    h.hostStop();
    expect(h.state.stops).toEqual([[0, 1]]);
    h.hostMove(10);
    expect(h.state.stops).toEqual([]);
    expect(gameOf(h.state).stopRequests).toEqual([]);
  });

  it('pings, and drops silent or nameless connections', () => {
    let t = 0;
    const h = host(() => t);
    h.onOpen('c1');
    h.onOpen('c2');
    h.onText('c1', hello());
    t = PING_MS;
    expect(sent(h.tick(), 'c1')).toEqual([{ t: 'ping' }]);
    t = HELLO_MS + 1;
    expect(closed(h.tick())).toEqual(['c2']);
    h.onText('c1', '{"t":"pong"}');
    t = HELLO_MS + 1 + SILENCE_MS + 1;
    expect(closed(h.tick())).toEqual(['c1']);
    expect(h.guestConn).toBeNull();
    expect(h.guestToken).toBe(TOKEN); // the seat is kept for that guest
  });

  it('says goodbye when the host leaves', () => {
    const h = host();
    h.onOpen('c2');
    h.onText('c1', hello());
    const out = h.end();
    expect(sent(out, 'c1')).toEqual([{ t: 'bye' }]);
    expect(closed(out).sort()).toEqual(['c1', 'c2']);
  });
});

/** A host and guests joined by in-memory transports. */
function link(h: HostSession) {
  let n = 0;
  const conns = new Map<string, { text(s: string): void; close(): void }>();
  const deliver = (out: Out[]) => {
    for (const o of out) {
      if ('close' in o) {
        const c = conns.get(o.close);
        conns.delete(o.close);
        h.onClose(o.close);
        c?.close();
      } else conns.get(o.to)?.text(JSON.stringify(o.msg));
    }
  };
  const transport = (): Transport => {
    const id = `c${++n}`;
    return {
      open(handlers) {
        conns.set(id, handlers);
        deliver(h.onOpen(id));
        queueMicrotask(() => handlers.open());
      },
      send(text) {
        if (conns.has(id)) queueMicrotask(() => deliver(h.onText(id, text)));
      },
      close() {
        if (conns.delete(id)) deliver(h.onClose(id));
      },
    };
  };
  return { transport, deliver, conns };
}

describe('guest client', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('joins, plays its moves through the host and follows the game', async () => {
    const h = host();
    const { transport, deliver } = link(h);
    const changes: string[] = [];
    const g = new GuestClient(transport, KEY, TOKEN, (c) => changes.push(c.status));
    g.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(g.status).toBe('playing');
    expect(g.you).toBe(2);
    expect(g.canMove()).toBe(false);
    deliver(h.hostMove(10)!);
    expect(g.canMove()).toBe(true);
    expect(g.move(10)).toBe(false); // taken
    expect(g.move(12)).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.state.moves).toEqual([10, 12]);
    expect(g.state!.moves).toEqual([10, 12]);
    g.stop();
  });

  it('reconnects when the connection drops, keeping its seat', async () => {
    const h = host();
    const { transport, conns } = link(h);
    const g = new GuestClient(transport, KEY, TOKEN, () => {});
    g.start();
    await vi.advanceTimersByTimeAsync(0);
    conns.get('c1')!.close(); // the network drops
    h.onClose('c1');
    expect(g.status).toBe('lost');
    await vi.advanceTimersByTimeAsync(1000);
    expect(g.status).toBe('playing');
    expect(h.guestConn).toBe('c2');
    g.stop();
  });

  it('stops trying when refused, replaced or when the host leaves', async () => {
    const h = host();
    const { transport, deliver } = link(h);
    const wrong = new GuestClient(transport, 'WRONG123', TOKEN, () => {});
    wrong.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(wrong.status).toBe('rejected');
    expect(wrong.rejected).toBe('key');

    const first = new GuestClient(transport, KEY, TOKEN, () => {});
    first.start();
    await vi.advanceTimersByTimeAsync(0);
    const second = new GuestClient(transport, KEY, TOKEN, () => {});
    second.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(first.status).toBe('replaced');
    expect(second.status).toBe('playing');
    deliver(h.end());
    expect(second.status).toBe('ended');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(second.status).toBe('ended');
  });
});

describe('join links', () => {
  const page = joinUrl('192.168.43.1', 8765, KEY);

  it('reads the QR code\'s address and the app link', () => {
    expect(page).toBe(`http://192.168.43.1:8765/?join=${KEY}`);
    expect(parseJoin(page)).toEqual({ host: '192.168.43.1:8765', key: KEY, token: null, web: false });
    expect(parseJoin(`faritany://192.168.43.1:8765/join?key=${KEY}&token=${TOKEN}`)).toEqual({
      host: '192.168.43.1:8765', key: KEY, token: TOKEN, web: false,
    });
    expect(parseJoin(`${page}&token=${TOKEN}&web=1`)).toMatchObject({ token: TOKEN, web: true });
  });

  it('refuses addresses that are not join links', () => {
    expect(parseJoin('https://example.com/?join=ABCD2345')).toBeNull();
    expect(parseJoin('http://192.168.1.2:8765/')).toBeNull();
    expect(parseJoin('http://192.168.1.2:8765/?join=ab<script>')).toBeNull();
    expect(parseJoin('faritany://192.168.1.2/join?key=ABCD2345')).toBeNull(); // no port
    expect(parseJoin('not a url')).toBeNull();
    expect(parseJoin(`${page}&token=bad!`)!.token).toBeNull();
  });

  it('builds the socket, page and intent addresses', () => {
    const j = parseJoin(page)!;
    expect(socketUrl(j)).toBe('ws://192.168.43.1:8765/ws');
    expect(pageUrl(j, TOKEN, true)).toBe(`${page}&token=${TOKEN}&web=1`);
    const intent = intentUrl(j, TOKEN);
    expect(intent).toMatch(/^intent:\/\/192\.168\.43\.1:8765\/join\?key=ABCD2345&token=GUEST12345#Intent;scheme=faritany;/);
    const fallback = decodeURIComponent(intent.match(/S\.browser_fallback_url=([^;]*);end$/)![1]);
    expect(parseJoin(fallback)).toMatchObject({ token: TOKEN, web: true });
  });

  it('makes codes from unambiguous letters and digits', () => {
    const c = randomCode(12);
    expect(c).toMatch(/^[A-HJ-NP-Z2-9]{12}$/);
  });
});

describe('QR code', () => {
  it('fits the join address in a small code', () => {
    const { size, dark } = qrModules(`${joinUrl('192.168.100.200', 65535, 'ABCDEFGH')}`);
    expect(size).toBeLessThanOrEqual(33); // version 4 or smaller: easy to scan from a screen
    // The three finder squares are where they belong.
    for (const [r, c] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
      expect(dark(r, c) && dark(r + 6, c + 6) && !dark(r + 1, c + 1) && dark(r + 3, c + 3)).toBe(true);
    }
  });
});
