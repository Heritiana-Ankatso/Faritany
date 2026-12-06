// Self-play games as training data for a small network. One engine process per
// worker, a fixed number of random games per move; the rules core is the judge.
//
//   node engine/nn/selfplay.ts ENGINE OUT_DIR [--workers 8] [--playouts 1500] [--size 13x13] [--games N]
//
// Writes one file per worker, a line per game:
//   { size, result: [blue, red], moves: [i], visits: [[[i, n], ...] per move] }
// The first moves of a game are drawn in proportion to visits, for variety.
// Stop it at any time: finished games are kept.

import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { isLegal, newGame, play, score } from '../../packages/rules/src/index.ts';

const [engine, out, ...rest] = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const k = rest.indexOf(`--${name}`);
  return k >= 0 ? rest[k + 1] : fallback;
};
const workers = Number(opt('workers', '8'));
const playouts = Number(opt('playouts', '1500'));
const tactics = Number(opt('tactics', '18'));
const [width, height] = opt('size', '13x13').split('x').map(Number);
let left = Number(opt('games', '1000000'));
mkdirSync(out, { recursive: true });

async function worker(k: number): Promise<void> {
  const proc = spawn(engine, [], { stdio: ['pipe', 'pipe', 'ignore'] });
  const waiting: ((line: string) => void)[] = [];
  createInterface({ input: proc.stdout }).on('line', (l) => {
    if (l.startsWith('=') || l.startsWith('?')) waiting.shift()?.(l);
  });
  proc.on('exit', (code) => { if (waiting.length) { console.error(`engine exited ${code}`); process.exit(1); } });
  const ask = (cmd: string) => new Promise<string>((res, rej) => {
    waiting.push((l) => (l[0] === '=' ? res(l.slice(1).trim()) : rej(new Error(`${cmd}: ${l}`))));
    proc.stdin.write(cmd + '\n');
  });

  while (left-- > 0) {
    let g = newGame({ width, height, start: 'cross' });
    await ask(`newgame ${width} ${height} 0 1`);
    for (const s of [`set playouts ${playouts}`, 'set time 0', 'set threads 1', `set tactics ${tactics}`]) await ask(s);
    const visits: [number, number][][] = [];
    while (!g.over) {
      await ask(`set seed ${Math.floor(Math.random() * 1e9)}`);
      const [x, y] = (await ask('bestmove')).split(' ').map(Number);
      const words = (await ask('rootstats')).split(' ').slice(3);
      let seen = words.map((w): [number, number] => {
        const [xy, n] = w.split(':');
        const [a, b] = xy.split(',').map(Number);
        return [b * width + a, Number(n)];
      }).filter(([i, n]) => n > 0 && isLegal(g, i));
      let move = y * width + x;
      // A proven move or the only one comes back without visit counts.
      if (!seen.length) seen = [[move, 1]];
      else if (g.moves.length < 24) {
        let r = Math.random() * seen.reduce((s, [, n]) => s + n, 0);
        move = seen.find(([, n]) => (r -= n) <= 0)?.[0] ?? move;
      }
      // Keep the visited moves that matter.
      visits.push(seen.sort((a, b) => b[1] - a[1]).slice(0, 24));
      g = play(g, move);
      await ask(`play ${move % width} ${Math.floor(move / width)}`);
    }
    appendFileSync(`${out}/games-${process.pid}-${k}.jsonl`, JSON.stringify({ size: [width, height], result: [score(g, 1), score(g, 2)], moves: g.moves, visits }) + '\n');
  }
  proc.stdin.end();
}

await Promise.all(Array.from({ length: workers }, (_, k) => worker(k)));
