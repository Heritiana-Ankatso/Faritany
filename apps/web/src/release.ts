// Updates of the Android app. The app asks GitHub for the latest release when it starts
// or comes back to the screen (at most every quarter of an hour, and at once when the
// player presses "Check for updates" in Settings). When that release is newer than the
// running version, the in-app updater (native-update.ts) offers it.

export const REPO = 'Heritiana-Ankatso/Faritany';
export const APK_URL = `https://github.com/${REPO}/releases/latest/download/Faritany.apk`;
export const LATEST_API = `https://api.github.com/repos/${REPO}/releases/latest`;
/**
 * Not more often than this, apart from "Check for updates". It used to be six hours,
 * which hid a release published soon after the last check for the rest of the day.
 */
export const CHECK_EVERY_MS = 15 * 60 * 1000;
const STORE = 'faritany.releaseCheck';

/** The version compiled into this build (release workflow), else the package version. */
export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION || '0.1.0';
export const CHANNEL: string = import.meta.env.VITE_CHANNEL || 'dev';

type Version = { core: [number, number, number]; pre: string };

export function parseVersion(text: string): Version | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(text.trim());
  if (!m) return null;
  return { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ?? '' };
}

/** Negative, zero or positive as a is older than, as old as, or newer than b. Null if either is not a version. */
export function compareVersions(a: string, b: string): number | null {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i];
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1; // 1.0.0 is newer than 1.0.0-beta
  if (!y.pre) return -1;
  return x.pre < y.pre ? -1 : 1;
}

export type Release = { version: string; url: string };

/** The useful part of GitHub's "latest release" answer, or null if it is not a published release. */
export function parseRelease(json: unknown): Release | null {
  if (!json || typeof json !== 'object') return null;
  const r = json as { tag_name?: unknown; draft?: unknown; prerelease?: unknown; assets?: unknown };
  if (typeof r.tag_name !== 'string' || r.draft === true || r.prerelease === true) return null;
  const version = r.tag_name.replace(/^v/, '');
  if (!parseVersion(version)) return null;
  let url = APK_URL;
  if (Array.isArray(r.assets)) {
    for (const a of r.assets as { name?: unknown; browser_download_url?: unknown }[]) {
      if (a?.name === 'Faritany.apk' && typeof a.browser_download_url === 'string'
          && a.browser_download_url.startsWith('https://github.com/')) url = a.browser_download_url;
    }
  }
  return { version, url };
}

type Stored = { at: number; latest: Release | null };
type Store = Pick<Storage, 'getItem' | 'setItem'>;

function load(store: Store): Stored | null {
  try {
    const s = JSON.parse(store.getItem(STORE) ?? 'null');
    return s && typeof s.at === 'number' ? s : null;
  } catch {
    return null;
  }
}

function save(store: Store, s: Stored): void {
  try {
    store.setItem(STORE, JSON.stringify(s));
  } catch {
    // Storage full or unavailable: check again next time.
  }
}

export type CheckDeps = { fetch?: typeof fetch; store?: Store; now?: number; current?: string; force?: boolean };

/** What a check found: a newer release, none (this is the newest), or no answer from GitHub. */
export type CheckResult = { state: 'newer'; release: Release } | { state: 'current' } | { state: 'failed' };

/** Ask GitHub now, whatever the last check was (the "Check for updates" button). */
export async function checkNow(deps: CheckDeps = {}): Promise<CheckResult> {
  const get = deps.fetch ?? fetch;
  const store = deps.store ?? localStorage;
  const now = deps.now ?? Date.now();
  const current = deps.current ?? APP_VERSION;
  try {
    const res = await get(LATEST_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!res.ok) return { state: 'failed' };
    const latest = parseRelease(await res.json());
    save(store, { at: now, latest });
    return latest && (compareVersions(latest.version, current) ?? 0) > 0 ? { state: 'newer', release: latest } : { state: 'current' };
  } catch {
    return { state: 'failed' };
  }
}

/**
 * The release to offer, or null. Asks GitHub at most once every CHECK_EVERY_MS; in between,
 * the answer remembered from the last check is used. Network errors are silent and do
 * not count as a check.
 */
export async function checkForRelease(deps: CheckDeps = {}): Promise<Release | null> {
  const get = deps.fetch ?? fetch;
  const store = deps.store ?? localStorage;
  const now = deps.now ?? Date.now();
  const current = deps.current ?? APP_VERSION;
  const newer = (r: Release | null) => (r && (compareVersions(r.version, current) ?? 0) > 0 ? r : null);

  if (deps.force) {
    const r = await checkNow(deps);
    return r.state === 'newer' ? r.release : null;
  }
  const last = load(store);
  if (last && now - last.at >= 0 && now - last.at < CHECK_EVERY_MS) return newer(last.latest);
  try {
    const res = await get(LATEST_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!res.ok) {
      save(store, { at: now, latest: last?.latest ?? null }); // no release yet, or rate-limited
      return newer(last?.latest ?? null);
    }
    const latest = parseRelease(await res.json());
    save(store, { at: now, latest });
    return newer(latest);
  } catch {
    return null; // offline
  }
}
