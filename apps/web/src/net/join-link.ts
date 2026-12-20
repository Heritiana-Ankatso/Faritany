// The links that bring a second device into a game.
//
// The QR code holds the host's web address on the local network, http://IP:PORT/?join=KEY:
// any phone's camera opens it in the browser, and the host serves the game there. On
// Android that page then offers to open the Faritany app instead, with an intent:// link
// that Chrome turns into faritany://IP:PORT/join?key=KEY&token=TOKEN when the app is
// installed, and into the same web page (with web=1) when it is not.

export interface Join {
  /** host:port of the hosting device. */
  host: string;
  key: string;
  /** The guest's identity, carried from the browser into the app so it keeps the seat. */
  token: string | null;
  /** The guest chose to stay in the browser. */
  web: boolean;
}

const HOST = /^(\d{1,3}(\.\d{1,3}){3}|[A-Za-z0-9.-]+):\d{1,5}$/;
const KEY = /^[A-Z0-9]{4,32}$/;
const TOKEN = /^[A-Z0-9]{6,64}$/;

/** The address the QR code shows. */
export function joinUrl(ip: string, port: number, key: string): string {
  return `http://${ip}:${port}/?join=${key}`;
}

/** The join details in a page address (http://…/?join=) or an app link (faritany://…/join?key=). */
export function parseJoin(href: string): Join | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const token = url.searchParams.get('token');
  let key: string | null;
  if (url.protocol === 'faritany:') {
    key = url.searchParams.get('key');
  } else if (url.protocol === 'http:') {
    key = url.searchParams.get('join');
  } else {
    return null;
  }
  const host = url.host;
  if (!key || !KEY.test(key) || !HOST.test(host)) return null;
  return { host, key, token: token && TOKEN.test(token) ? token : null, web: url.searchParams.get('web') === '1' };
}

/** The WebSocket address of a host. */
export const socketUrl = (j: Join): string => `ws://${j.host}/ws`;

/** The host's page, for playing in a browser. */
export const pageUrl = (j: Join, token: string | null = j.token, web = false): string =>
  `http://${j.host}/?join=${j.key}${token ? `&token=${token}` : ''}${web ? '&web=1' : ''}`;

/**
 * A link that Chrome on Android opens in the Faritany app when it is installed, and
 * otherwise in the browser at the host's page. No package is named, so the released app
 * and the test app both answer it (Android asks which, when both are installed).
 */
export function intentUrl(j: Join, token: string): string {
  const fallback = encodeURIComponent(pageUrl(j, token, true));
  return `intent://${j.host}/join?key=${j.key}&token=${token}#Intent;scheme=faritany;S.browser_fallback_url=${fallback};end`;
}

export const isAndroidBrowser = (ua: string = navigator.userAgent): boolean => /Android/i.test(ua);
