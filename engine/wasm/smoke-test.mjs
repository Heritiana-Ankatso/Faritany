// node engine/wasm/smoke-test.mjs: the .wasm loads, plays and answers every level.
import { readFileSync } from 'node:fs';
import { FaritanyEngine } from './faritany-engine.js';

const engine = await FaritanyEngine.load(readFileSync(new URL('./faritany_engine.wasm', import.meta.url)));
const check = (ok, what) => {
  if (!ok) {
    console.error('smoke test failed:', what);
    process.exit(1);
  }
};
check(engine.command('name').startsWith('= faritany'), 'name');
for (const [w, h, again, cross] of [[13, 13, 0, 0], [20, 24, 1, 1], [32, 39, 0, 1]]) {
  engine.command(`newgame ${w} ${h} ${again} ${cross}`);
  for (let level = 1; level <= 7; level++) {
    const [r] = FaritanyEngine.replies(engine.command(`set level ${level}\nset playouts 200\nbestmove`)).slice(-1);
    check(r.ok && /^\d+ \d+$/.test(r.text), `level ${level} on ${w}x${h}: ${r.text}`);
    const [x, y] = r.text.split(' ').map(Number);
    check(FaritanyEngine.replies(engine.command(`play ${x} ${y}`))[0].ok, `play ${r.text}`);
  }
}
console.log('wasm engine ok');
