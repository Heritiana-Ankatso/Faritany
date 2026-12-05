// Forced trap filling at the end: the first moment the player to move has only
// points inside enemy traps left. Score at that moment vs final score.
//   node engine/match/endgame.ts results.jsonl ENGINE
import { readFileSync } from 'node:fs';
import { newGame, play, isLegal, score, other } from '../../packages/rules/src/index.ts';
const [file, who] = process.argv.slice(2);
const recs = readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
const sg = (d: number) => (d > 0 ? 1 : d < 0 ? -1 : 0);
let n = 0, hit = 0, flips = 0, ch = 0; const t = { a: [0, 0, 0], b: [0, 0, 0] };
for (const r of recs) {
  n++;
  const me = r.blue === who ? 1 : 2; const [w, h] = r.size;
  let g = newGame({ width: w, height: h }); let at: number | null = null;
  for (const m of r.moves) {
    if (at === null) {
      const p = g.turn; let free = 0, safe = 0;
      for (let i = 0; i < w * h; i++) if (isLegal(g, i)) { free++; if (score(play(g, i), other(p)) === score(g, other(p))) { safe++; break; } }
      if (free > 0 && safe === 0) at = score(g, me) - score(g, other(me));
    }
    g = play(g, m);
  }
  const fin = score(g, me) - score(g, other(me));
  t.a[1 - sg(fin)]++; const adj = at ?? fin; t.b[1 - sg(adj)]++;
  if (at !== null) { hit++; ch += fin - at; if (sg(fin) !== sg(at)) flips++; }
}
console.log(`${who} ${file.split('/').pop()}: ${n} games; forced trap-filling phase reached in ${hit}; ${who} margin change in it mean ${(ch / Math.max(hit, 1)).toFixed(2)}; results changed ${flips}; W-D-L final ${t.a.join('-')}, scored when the phase starts ${t.b.join('-')}`);
