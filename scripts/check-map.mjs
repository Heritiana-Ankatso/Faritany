// Fails when a source file is not mentioned in docs/ARCHITECTURE.md.
// Run: npm run check-map. Mentioning the file name (or its folder) is enough.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const map = readFileSync('docs/ARCHITECTURE.md', 'utf8');
const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean);
const wanted = files.filter((f) =>
  /^(packages\/[^/]+\/src|apps\/web\/(src|public)|engine\/(src|tests|tools|wasm))\//.test(f) &&
  /\.(ts|rs|js|mjs|sh)$/.test(f) && !f.endsWith('.d.ts'));
const base = (f) => f.split('/').pop().replace(/\.[^.]+$/, '');
const missing = wanted.filter((f) => !map.includes(f.split('/').pop()) && !map.includes('`' + base(f) + '`') && !new RegExp('\\b' + base(f).replace(/[-]/g, '[-]') + '\\b').test(map));
if (missing.length) {
  console.error('docs/ARCHITECTURE.md does not mention:\n  ' + missing.join('\n  '));
  process.exit(1);
}
console.log(`map ok (${wanted.length} source files checked)`);
