// How many puzzles an engine build answers correctly. One thread and a fixed
// number of random games, so a busy computer gives the same result.
//
//   node engine/puzzles/run.ts ENGINE ["set playouts 3000" ...]   (--failures lists them)

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const showFailures = args.includes('--failures');
const [engine, ...settings] = args.filter((a) => a !== '--failures');
const puzzles = readFileSync(new URL('puzzles.jsonl', import.meta.url), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const options = settings.length ? settings : ['set playouts 3000', 'set time 0'];

const input = puzzles.flatMap((p) => [
  `newgame ${p.size[0]} ${p.size[1]}`,
  ...p.dots.map(([x, y, c]: number[]) => `put ${x} ${y} ${c}`),
  `toplay ${p.toPlay}`,
  ...options,
  'bestmove',
]).join('\n');
const run = spawnSync(engine, [], { input: input + '\nquit\n', encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'ignore'] });
if (run.status !== 0) throw new Error(`engine failed: ${run.error ?? run.status}`);
if (/^\?/m.test(run.stdout)) throw new Error(`engine refused a command: ${run.stdout.match(/^\?.*/m)![0]}`);
const answers = [...run.stdout.matchAll(/^= (\d+) (\d+)$/gm)].map((m) => `${m[1]},${m[2]}`);
if (answers.length !== puzzles.length) throw new Error(`${answers.length} answers for ${puzzles.length} puzzles`);

const groups = new Map<string, [number, number]>();
puzzles.forEach((p, k) => {
  const ok = p.correct.some((c: number[]) => c.join(',') === answers[k]);
  const g = groups.get(`${p.kind} ${p.andro} andro`) ?? [0, 0];
  g[0] += ok ? 1 : 0;
  g[1] += 1;
  groups.set(`${p.kind} ${p.andro} andro`, g);
  if (!ok && showFailures) console.log('wrong', p.id, 'played', answers[k], 'correct', p.correct.map((c: number[]) => c.join(',')).join(' '));
});
let right = 0;
for (const [name, [ok, all]] of [...groups].sort()) {
  right += ok;
  console.log(`${name}: ${ok}/${all}`);
}
console.log(`total: ${right}/${puzzles.length}`);
