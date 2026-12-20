import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { makeManifest, planUpdate, readNativeLevel, sha256 } from '../bundle-manifest.mjs';
import { formatSize, percent } from '../src/native-update';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function build(files: Record<string, string>): string {
  const d = mkdtempSync(join(tmpdir(), 'faritany-'));
  dirs.push(d);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(d, path, '..'), { recursive: true });
    writeFileSync(join(d, path), text);
  }
  return d;
}

describe('bundle manifest', () => {
  it('lists every file with its hash and size, sorted, without itself', () => {
    const d = build({ 'index.html': '<p>', 'assets/a.js': 'a', 'bundle.json': 'old' });
    const m = makeManifest(d, { version: '0.3.0', build: 'b', native: 2 });
    expect(m).toEqual({
      format: 1, version: '0.3.0', build: 'b', native: 2,
      files: [
        { path: 'assets/a.js', sha256: sha256(Buffer.from('a')), size: 1 },
        { path: 'index.html', sha256: sha256(Buffer.from('<p>')), size: 3 },
      ],
    });
  });

  it('plans to download only changed content and to drop obsolete files', () => {
    const from = makeManifest(build({ 'index.html': 'v1', 'assets/index-1.js': 'code', 'assets/e.wasm': 'engine' }));
    const to = makeManifest(build({ 'index.html': 'v2', 'assets/index-2.js': 'code', 'assets/e.wasm': 'engine' }));
    const p = planUpdate(from, to);
    expect(p.download.map((f: { path: string }) => f.path)).toEqual(['index.html']);
    expect(p.bytes).toBe(2);
    expect(p.keep.map((f: { path: string }) => f.path).sort()).toEqual(['assets/e.wasm', 'assets/index-2.js']);
    expect(p.remove).toEqual(['assets/index-1.js']);
  });

  it('reads the native level and refuses anything else', () => {
    const d = build({ ok: '# comment\n3\n', zero: '0\n', text: 'one\n' });
    expect(readNativeLevel(join(d, 'ok'))).toBe(3);
    expect(() => readNativeLevel(join(d, 'zero'))).toThrow();
    expect(() => readNativeLevel(join(d, 'text'))).toThrow();
  });

  it('the repository level is a positive number', () => {
    expect(readNativeLevel(join(__dirname, '../android/native-level'))).toBeGreaterThan(0);
  });
});

describe('update sizes', () => {
  it('formats sizes and percentages', () => {
    expect(formatSize(85_300)).toBe('85 KB');
    expect(formatSize(4_200_000)).toBe('4.2 MB');
    expect(formatSize(120)).toBe('1 KB');
    expect(formatSize(0)).toBe('0 KB');
    expect(percent(50, 200)).toBe(25);
    expect(percent(10, -1)).toBeNull();
    expect(percent(300, 200)).toBe(100);
  });
});
