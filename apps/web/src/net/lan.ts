// The transports for games on two devices: the app's Lan plugin (android/.../lan/), and
// the browser's own WebSocket for a guest that plays in a browser.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { Transport } from './protocol';

export interface Address {
  /** The network's name on the device, like wlan0 (Wi-Fi) or ap0 (hotspot). */
  name: string;
  ip: string;
}

type HostEvent = { kind: 'open'; id: string; remote: string } | { kind: 'text'; id: string; text: string } | { kind: 'close'; id: string };
type ClientEvent = { kind: 'text'; conn: number; text: string } | { kind: 'close'; conn: number };

interface LanPlugin {
  startHost(): Promise<{ port: number; addresses: Address[] }>;
  stopHost(): Promise<void>;
  addresses(): Promise<{ addresses: Address[] }>;
  hostSend(o: { id: string; text: string }): Promise<{ sent: boolean }>;
  hostClose(o: { id: string }): Promise<void>;
  connect(o: { url: string }): Promise<{ conn: number }>;
  clientSend(o: { text: string }): Promise<{ sent: boolean }>;
  disconnect(): Promise<void>;
  takeJoinLink(): Promise<{ url: string | null }>;
  addListener(event: 'host', fn: (e: HostEvent) => void): Promise<PluginListenerHandle>;
  addListener(event: 'client', fn: (e: ClientEvent) => void): Promise<PluginListenerHandle>;
  addListener(event: 'joinLink', fn: (e: { url: string }) => void): Promise<PluginListenerHandle>;
}

export const Lan = registerPlugin<LanPlugin>('Lan');

/** Hosting needs the app: a browser cannot open a server. */
export const canHost = (): boolean => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Lan');

export interface HostHandlers {
  open(id: string): void;
  text(id: string, text: string): void;
  close(id: string): void;
}

/** Starts the host's server; returns its port and addresses, and a function that stops it. */
export async function startHosting(h: HostHandlers): Promise<{ port: number; addresses: Address[]; stop: () => Promise<void> }> {
  const listener = await Lan.addListener('host', (e) => {
    if (e.kind === 'open') h.open(e.id);
    else if (e.kind === 'text') h.text(e.id, e.text);
    else h.close(e.id);
  });
  try {
    const { port, addresses } = await Lan.startHost();
    return {
      port,
      addresses,
      stop: async () => {
        await listener.remove();
        await Lan.stopHost();
      },
    };
  } catch (e) {
    await listener.remove();
    throw e;
  }
}

/** The host's addresses now (they change when Wi-Fi or the hotspot is turned on or off). */
export async function listAddresses(): Promise<Address[]> {
  return (await Lan.addresses()).addresses;
}

export const hostSend = (id: string, text: string): void => void Lan.hostSend({ id, text }).catch(() => {});
export const hostClose = (id: string): void => void Lan.hostClose({ id }).catch(() => {});

/** A guest's connection from the app, through the plugin (the WebView would refuse ws:// from its https page). */
export function pluginTransport(url: string): Transport {
  let listener: Promise<PluginListenerHandle> | null = null;
  let conn = -1;
  let closed = false;
  // Text that arrives before connect() has said which connection is ours.
  const early: ClientEvent[] = [];
  let handlers: Parameters<Transport['open']>[0] | null = null;
  const end = () => {
    if (closed) return;
    closed = true;
    void listener?.then((l) => l.remove());
    handlers?.close();
  };
  const handle = (e: ClientEvent) => {
    if (closed || e.conn !== conn) return;
    if (e.kind === 'text') handlers?.text(e.text);
    else end();
  };
  return {
    open(h) {
      handlers = h;
      listener = Lan.addListener('client', (e) => (conn < 0 ? early.push(e) : handle(e)));
      void listener.then(() => Lan.connect({ url })).then((r) => {
        conn = r.conn;
        if (closed) return void Lan.disconnect();
        h.open();
        for (const e of early.splice(0)) handle(e);
      }, end);
    },
    send(text) {
      void Lan.clientSend({ text });
    },
    close() {
      if (closed) return;
      closed = true;
      handlers = null;
      void listener?.then((l) => l.remove());
      void Lan.disconnect();
    },
  };
}

/** A guest's connection from a browser. */
export function socketTransport(url: string): Transport {
  let ws: WebSocket | null = null;
  let closed = false;
  return {
    open(h) {
      try {
        ws = new WebSocket(url);
      } catch {
        setTimeout(() => h.close(), 0);
        return;
      }
      ws.onopen = () => h.open();
      ws.onmessage = (e) => typeof e.data === 'string' && h.text(e.data);
      ws.onclose = () => {
        if (!closed) {
          closed = true;
          h.close();
        }
      };
    },
    send(text) {
      if (ws?.readyState === WebSocket.OPEN) ws.send(text);
    },
    close() {
      closed = true;
      ws?.close();
    },
  };
}

/** A join link that opened the app (faritany://…), now or later. */
export async function watchJoinLinks(fn: (url: string) => void): Promise<void> {
  if (!canHost()) return;
  let last = '';
  const once = (url: string) => {
    if (url && url !== last) fn((last = url));
  };
  await Lan.addListener('joinLink', (e) => {
    once(e.url);
    void Lan.takeJoinLink(); // handled: not to be offered again
  });
  const { url } = await Lan.takeJoinLink();
  if (url) once(url);
}
