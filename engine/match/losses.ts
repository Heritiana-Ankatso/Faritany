// Where does an engine lose dots? For every capture of the engine's dots in a
// results file, look at the position before the engine's previous move:
//   - "ignored single threat": the capturing point already captured then and
//     was the only point that captured, so one answer there would stop it;
//   - "threat among N capture points": it already captured then, but N points
//     captured something (one answer may not cover them all);
//   - "double threat": when the threat appeared, the opponent threatened two or
//     more separate captures at once;
//   - "trap": the engine walked into an enemy trap;
//   - "other": anything else (several moves deep).
//   node engine/match/losses.ts results.jsonl draft
import { readFileSync } from 'node:fs';
import { newGame, play, isLegal, score, other, type Game, type Player } from '../../packages/rules/src/index.ts';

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

/** Enemy dots `p` would take by playing at i now (with p to move). */
function gain(g: Game, i: number, p: Player): number {
  if (!isLegal(g, i)) return 0;
  const before = score(g, p);
  const h = play({ ...g, turn: p }, i);
  return score(h, p) - before;
}
function threats(g: Game, p: Player): number[] {
  const out: number[] = [];
  for (let i = 0; i < g.dots.length; i++) {
    if (g.dots[i] === 0 && g.territory[i] === 0) {
      const x = i % g.options.width;
      const y = Math.floor(i / g.options.width);
      // only points next to a dot of p can close a wall
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < g.options.width && yy < g.options.height && g.dots[yy * g.options.width + xx] === p) near = true;
        }
      if (near && gain(g, i, p) > 0) out.push(i);
    }
  }
  return out;
}

const kinds: Record<string, { events: number; dots: number }> = {};
let lostGames = 0;
let games = 0;
for (const r of recs) {
  if (r.blue !== who && r.red !== who) continue;
  games++;
  const me: Player = r.blue === who ? 1 : 2;
  const lost = r.result === (me === 1 ? 'red' : 'blue');
  if (lost) lostGames++;
  const [w, h] = r.size;
  const hist: Game[] = [newGame({ width: w, height: h })];
  for (const m of r.moves) hist.push(play(hist[hist.length - 1], m));
  for (let t = 1; t < hist.length; t++) {
    const before = hist[t - 1];
    const after = hist[t];
    const mover = before.turn;
    const m = r.moves[t - 1];
    // my dots held by the opponent went up
    const opp = other(me);
    const took = score(after, opp) - score(before, opp);
    if (took <= 0) continue;
    let kind: string;
    const randomFill = r.events.some((e: string) => e.startsWith(`move ${t}: random move`));
    if (mover === me) kind = randomFill ? 'trap (random fill move by the runner)' : 'trap';
    else {
      // position before my last move
      const k = t - 2;
      if (k >= 0 && hist[k].turn === me && gain(hist[k], m, opp) > 0) {
        const n = threats(hist[k], opp).length;
        kind = n === 1 ? 'ignored single threat' : `threat among ${n >= 3 ? '3+' : n} capture points`;
      } else {
        const k3 = t - 2;
        const pos = k3 >= 0 ? hist[k3] : before;
        kind = threats(pos, opp).length >= 2 ? 'double threat' : 'other';
      }
    }
    kinds[kind] ??= { events: 0, dots: 0 };
    kinds[kind].events++;
    kinds[kind].dots += took;
  }
}
console.log(`${who}: ${games} games, ${lostGames} lost; dots of ${who} captured, by cause:`);
for (const [k, v] of Object.entries(kinds).sort((a, b) => b[1].dots - a[1].dots)) console.log(`  ${k}: ${v.events} captures, ${v.dots} dots`);
