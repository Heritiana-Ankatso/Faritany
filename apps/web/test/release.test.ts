import { describe, expect, it, vi } from 'vitest';
import { APK_URL, CHECK_EVERY_MS, LATEST_API, checkForRelease, checkNow, compareVersions, parseRelease, parseVersion } from '../src/release';

describe('versions', () => {
  it('parses tags with or without v', () => {
    expect(parseVersion('v1.2.3')?.core).toEqual([1, 2, 3]);
    expect(parseVersion('0.10.0')?.core).toEqual([0, 10, 0]);
    expect(parseVersion('1.2')).toBeNull();
    expect(parseVersion('latest')).toBeNull();
  });

  it('compares numerically, not as text', () => {
    expect(compareVersions('0.10.0', '0.9.9')).toBeGreaterThan(0);
    expect(compareVersions('v0.2.0', '0.2.0')).toBe(0);
    expect(compareVersions('1.0.0', '1.0.1')).toBeLessThan(0);
    expect(compareVersions('2.0.0', '1.99.99')).toBeGreaterThan(0);
    expect(compareVersions('1.0.0-beta', '1.0.0')).toBeLessThan(0);
    expect(compareVersions('1.0.0', '1.0.0-beta')).toBeGreaterThan(0);
    expect(compareVersions('nonsense', '1.0.0')).toBeNull();
  });
});

const ghRelease = (tag: string, extra: object = {}) => ({
  tag_name: tag,
  draft: false,
  prerelease: false,
  assets: [
    { name: 'notes.txt', browser_download_url: 'https://github.com/x/notes.txt' },
    { name: 'Faritany.apk', browser_download_url: `https://github.com/Heritiana-Ankatso/Faritany/releases/download/${tag}/Faritany.apk` },
  ],
  ...extra,
});

describe('parseRelease', () => {
  it('reads the version and the APK asset', () => {
    expect(parseRelease(ghRelease('v0.3.0'))).toEqual({
      version: '0.3.0',
      url: 'https://github.com/Heritiana-Ankatso/Faritany/releases/download/v0.3.0/Faritany.apk',
    });
  });

  it('falls back to the latest-download URL without the asset', () => {
    expect(parseRelease({ tag_name: 'v1.0.0' })).toEqual({ version: '1.0.0', url: APK_URL });
  });

  it('ignores drafts, prereleases and junk', () => {
    expect(parseRelease(ghRelease('v1.0.0', { draft: true }))).toBeNull();
    expect(parseRelease(ghRelease('v1.0.0', { prerelease: true }))).toBeNull();
    expect(parseRelease(ghRelease('nightly'))).toBeNull();
    expect(parseRelease(null)).toBeNull();
    expect(parseRelease('v1.0.0')).toBeNull();
    expect(parseRelease({ message: 'Not Found' })).toBeNull();
  });
});

function memoryStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}
const answer = (body: unknown, ok = true) => Promise.resolve({ ok, json: () => Promise.resolve(body) } as Response);

describe('checkForRelease', () => {
  it('offers a newer release and asks GitHub at most every quarter of an hour', async () => {
    const store = memoryStore();
    const fetch = vi.fn(() => answer(ghRelease('v0.3.0')));
    const deps = { fetch: fetch as unknown as typeof globalThis.fetch, store, current: '0.2.0' };
    const t0 = 1_000_000;

    expect((await checkForRelease({ ...deps, now: t0 }))?.version).toBe('0.3.0');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((fetch.mock.calls[0] as unknown[])[0]).toBe(LATEST_API);

    // Within the quarter: no request, the remembered answer is used.
    expect((await checkForRelease({ ...deps, now: t0 + CHECK_EVERY_MS - 1 }))?.version).toBe('0.3.0');
    expect(fetch).toHaveBeenCalledTimes(1);

    // After it: asks again.
    await checkForRelease({ ...deps, now: t0 + CHECK_EVERY_MS });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('offers nothing when up to date or older', async () => {
    const fetch = vi.fn(() => answer(ghRelease('v0.2.0'))) as unknown as typeof globalThis.fetch;
    expect(await checkForRelease({ fetch, store: memoryStore(), now: 1, current: '0.2.0' })).toBeNull();
    expect(await checkForRelease({ fetch, store: memoryStore(), now: 1, current: '0.10.0' })).toBeNull();
  });

  it('is silent offline and tries again next time', async () => {
    const store = memoryStore();
    const offline = vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))) as unknown as typeof globalThis.fetch;
    expect(await checkForRelease({ fetch: offline, store, now: 1, current: '0.2.0' })).toBeNull();
    const online = vi.fn(() => answer(ghRelease('v0.2.1')));
    expect((await checkForRelease({ fetch: online as unknown as typeof globalThis.fetch, store, now: 2, current: '0.2.0' }))?.version).toBe('0.2.1');
    expect(online).toHaveBeenCalledTimes(1);
  });

  it('counts an HTTP error (no release yet, rate limit) as a check', async () => {
    const store = memoryStore();
    const fetch = vi.fn(() => answer({ message: 'Not Found' }, false));
    const deps = { fetch: fetch as unknown as typeof globalThis.fetch, store, current: '0.2.0' };
    expect(await checkForRelease({ ...deps, now: 1 })).toBeNull();
    expect(await checkForRelease({ ...deps, now: 2 })).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('survives corrupt storage', async () => {
    const store = memoryStore();
    store.setItem('faritany.releaseCheck', '{not json');
    const fetch = vi.fn(() => answer(ghRelease('v9.0.0'))) as unknown as typeof globalThis.fetch;
    expect((await checkForRelease({ fetch, store, now: 5, current: '0.2.0' }))?.version).toBe('9.0.0');
  });
});

describe('checkNow (the Check for updates button)', () => {
  it('asks GitHub at once, even right after a check, and finds a release published since', async () => {
    const store = memoryStore();
    let tag = 'v0.5.0';
    const fetch = vi.fn(() => answer(ghRelease(tag))) as unknown as typeof globalThis.fetch;
    const deps = { fetch, store, current: '0.5.0' };
    expect(await checkForRelease({ ...deps, now: 1 })).toBeNull();
    tag = 'v0.5.1'; // published a minute later
    expect(await checkForRelease({ ...deps, now: 60_000 })).toBeNull(); // the remembered answer
    expect(await checkNow({ ...deps, now: 61_000 })).toEqual({ state: 'newer', release: expect.objectContaining({ version: '0.5.1' }) });
    // The fresh answer is remembered for the automatic checks too.
    expect((await checkForRelease({ ...deps, now: 62_000 }))?.version).toBe('0.5.1');
  });

  it('tells up to date from no answer', async () => {
    const same = vi.fn(() => answer(ghRelease('v0.5.0'))) as unknown as typeof globalThis.fetch;
    expect(await checkNow({ fetch: same, store: memoryStore(), now: 1, current: '0.5.0' })).toEqual({ state: 'current' });
    const offline = vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))) as unknown as typeof globalThis.fetch;
    expect(await checkNow({ fetch: offline, store: memoryStore(), now: 1, current: '0.5.0' })).toEqual({ state: 'failed' });
    const limited = vi.fn(() => answer({ message: 'rate limit' }, false)) as unknown as typeof globalThis.fetch;
    expect(await checkNow({ fetch: limited, store: memoryStore(), now: 1, current: '0.5.0' })).toEqual({ state: 'failed' });
  });
});
