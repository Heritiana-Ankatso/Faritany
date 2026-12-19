// The list of files in a web build, with their SHA-256, written to dist/bundle.json.
// The Android app compares the list it runs with the list of a newer release and
// downloads only the files whose hash changed; files that are no longer listed are
// deleted. `native` is the level of the Android shell (apps/web/android/native-level):
// a release with a higher level needs a new APK, not only new web files.

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export const MANIFEST = 'bundle.json';
export const FORMAT = 1;

/** Every file under dir, as forward-slash paths relative to dir, sorted. */
export function listFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else out.push(relative(dir, p).split(sep).join('/'));
    }
  };
  walk(dir);
  return out.filter((p) => p !== MANIFEST).sort();
}

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/** The manifest of the build in dir. */
export function makeManifest(dir, { version = '', build = '', native = 0 } = {}) {
  const files = listFiles(dir).map((path) => {
    const bytes = readFileSync(join(dir, path));
    return { path, sha256: sha256(bytes), size: bytes.length };
  });
  return { format: FORMAT, version, build, native, files };
}

export function writeManifest(dir, info) {
  const m = makeManifest(dir, info);
  writeFileSync(join(dir, MANIFEST), JSON.stringify(m, null, 1) + '\n');
  return m;
}

/** The shell level from apps/web/android/native-level (comment lines start with #). */
export function readNativeLevel(file) {
  const text = readFileSync(file, 'utf8').split('\n').filter((l) => !l.startsWith('#')).join('').trim();
  if (!/^[1-9][0-9]*$/.test(text)) throw new Error(`${file} must hold a positive whole number, got '${text}'`);
  return Number(text);
}

/**
 * What an app running manifest `from` must do to reach manifest `to`: download the
 * files of `to` whose hash it does not have, keep the others (copied locally) and
 * delete the files `to` no longer lists. Mirrors the Android code (WebUpdater.java).
 */
export function planUpdate(from, to) {
  const have = new Set(from.files.map((f) => f.sha256));
  const wanted = new Set(to.files.map((f) => f.path));
  const download = to.files.filter((f) => !have.has(f.sha256));
  const keep = to.files.filter((f) => have.has(f.sha256));
  const remove = from.files.filter((f) => !wanted.has(f.path)).map((f) => f.path);
  return { download, keep, remove, bytes: download.reduce((n, f) => n + f.size, 0) };
}
