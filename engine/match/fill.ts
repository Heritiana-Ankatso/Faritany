// Effect of the runner's random fill moves (played for KataGo when it offers no
// Faritany move, near the end of the game). For each game with such a move,
// compare the score when the first one was played with the final score.
//   node engine/match/fill.ts results.jsonl katago
import { readFileSync } from 'node:fs';
import { newGame, play, score } from '../../packages/rules/src/index.ts';

const [file, who] = process.argv.slice(2);
const recs = readFileSync(file, 'utf8')
  .split('\n')
  .filter((l) => l.trim())
  .flatMap((l) => {
    try {
      return [JSON.parse(l)];
    } catch {
      return [];
    }
  });

const sign = (d: number) => (d > 0 ? 'win' : d < 0 ? 'loss' : 'draw');
let games = 0;
let withFill = 0;
let fills = 0;
let flips = 0;
let totalChange = 0;
const tally = { final: { win: 0, draw: 0, loss: 0 }, atFill: { win: 0, draw: 0, loss: 0 } };
const changes: number[] = [];
for (const r of recs) {
  if (r.blue !== who && r.red !== who) continue;
  games++;
  const me = r.blue === who ? 1 : 2;
  const fillMoves = r.events
    .filter((e: string) => e.includes('random move'))
    .map((e: string) => Number(e.split(' ')[1].replace(':', '')));
  const [w, h] = r.size;
  let g = newGame({ width: w, height: h });
  let atFirst: number | null = null;
  r.moves.forEach((m: number, k: number) => {
    if (atFirst === null && fillMoves.includes(k + 1)) atFirst = score(g, me) - score(g, (3 - me) as 1 | 2);
    g = play(g, m);
  });
  const fin = score(g, me) - score(g, (3 - me) as 1 | 2);
  tally.final[sign(fin)]++;
  const adj = atFirst ?? fin;
  tally.atFill[sign(adj)]++;
  if (atFirst !== null) {
    withFill++;
    fills += fillMoves.length;
    changes.push(fin - atFirst);
    totalChange += fin - atFirst;
    if (sign(fin) !== sign(atFirst)) flips++;
  }
}
changes.sort((a, b) => a - b);
console.log(`${who} in ${file.split('/').pop()}: ${games} games, ${withFill} with random fill moves (${fills} moves)`);
if (withFill) {
  console.log(`  ${who}'s margin change from the first fill move to the end: mean ${(totalChange / withFill).toFixed(2)}, median ${changes[changes.length >> 1]}, min ${changes[0]}, max ${changes[changes.length - 1]}`);
}
console.log(`  results that change: ${flips}`);
console.log(`  ${who} W-D-L as played: ${tally.final.win}-${tally.final.draw}-${tally.final.loss}; scored at the first fill move: ${tally.atFill.win}-${tally.atFill.draw}-${tally.atFill.loss}`);
