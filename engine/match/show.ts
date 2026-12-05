// Print a game from a results file as text boards.
//   node engine/match/show.ts results.jsonl ID [every]
// x/o Blue/Red live dots, X/O dots inside enemy territory, + * closed empty
// points of Blue/Red, digits mark the last moves.
import { readFileSync } from 'node:fs';
import { newGame, play, score, type Game } from '../../packages/rules/src/index.ts';

const [file, idArg, everyArg] = process.argv.slice(2);
const rec = readFileSync(file, 'utf8')
  .split('\n')
  .filter((l) => l.trim())
  .flatMap((l) => {
    try {
      return [JSON.parse(l)];
    } catch {
      return [];
    }
  })
  .find((r) => r.id === Number(idArg));
if (!rec) throw new Error('no such game');
const [w, h] = rec.size;
const every = Number(everyArg ?? 0);

function picture(g: Game, last: number[]): string {
  const rows: string[] = [];
  for (let y = 0; y < h; y++) {
    let s = '';
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const k = last.indexOf(i);
      const d = g.dots[i];
      const t = g.territory[i];
      let c = d === 0 ? (t === 0 ? '.' : t === 1 ? '+' : '*') : d === 1 ? (t === 0 || t === 1 ? 'x' : 'X') : t === 0 || t === 2 ? 'o' : 'O';
      if (k >= 0 && d !== 0 && (t === 0 || t === d)) c = String(k);
      s += c + ' ';
    }
    rows.push(s);
  }
  return rows.join('\n');
}

console.log(`game ${rec.id}: ${rec.blue} (Blue, x) vs ${rec.red} (Red, o), ${w}x${h}, ${rec.ms} ms, result ${rec.result} ${rec.score.join('-')}`);
let g = newGame({ width: w, height: h });
rec.moves.forEach((m: number, k: number) => {
  g = play(g, m);
  if (every && (k + 1) % every === 0) {
    console.log(`\nafter move ${k + 1}: Blue ${score(g, 1)} Red ${score(g, 2)}`);
    console.log(picture(g, rec.moves.slice(Math.max(0, k - 9), k + 1).reverse()));
  }
});
console.log(`\nfinal: Blue ${score(g, 1)} Red ${score(g, 2)}`);
console.log(picture(g, []));
for (const e of rec.events.slice(0, 20)) console.log(e);
