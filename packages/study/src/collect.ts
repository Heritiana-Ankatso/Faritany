// Collects teaching patterns from recorded games (engine/match records).
//
//   node packages/study/src/collect.ts out.json records.jsonl...

import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { newGame, play, type Game, type Player } from '../../rules/src/index.ts';
import { canonical, classify, distance, minimise, type Kind } from './patterns.ts';

interface Entry {
  kind: Kind;
  /** Drawing of the smallest form: A attacker, D defender, * closing point. */
  diagram: string;
  seen: number;
  /** Times the attacker went on to capture. */
  converted: number;
  closes: number;
  dots: number;
  example: { file: string; game: number; move: number; board: [number, number] };
}

const [out, ...files] = process.argv.slice(2);
const entries = new Map<string, Entry>();
let games = 0;
let positions = 0;

for (const file of files) {
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.startsWith('{')) continue;
    const rec: { id: number; size: [number, number]; moves: number[] } = JSON.parse(line);
    games++;
    const [width, height] = rec.size;
    let g: Game = newGame({ width, height });
    const found: { entry: Entry; attacker: Player; prey: number[] }[] = [];
    const known = new Set<string>();
    for (let k = 0; k < rec.moves.length; k++) {
      const m = rec.moves[k];
      const attacker = g.turn;
      try {
        g = play(g, m);
      } catch {
        break; // older records: the rules have changed since
      }
      positions++;
      if (g.over || g.turn === attacker) continue;
      const near = (i: number) => distance(width, i, m) <= 4;
      const p = classify(g, attacker, near);
      if (!p) continue;
      const prey = [...new Set(p.threats.flatMap((t) => t.dots))].sort((a, b) => a - b);
      // Count each target once per game.
      if (prey.some((d) => known.has(`${attacker}:${d}`))) continue;
      prey.forEach((d) => known.add(`${attacker}:${d}`));
      const d = minimise(g, p);
      const shape = canonical(d);
      const key = `${p.kind}\n${shape}`;
      let entry = entries.get(key);
      if (!entry) {
        entry = {
          kind: p.kind,
          diagram: shape,
          seen: 0,
          converted: 0,
          closes: p.threats.length,
          dots: prey.length,
          example: { file: basename(file), game: rec.id, move: k + 1, board: rec.size },
        };
        entries.set(key, entry);
      }
      entry.seen++;
      found.push({ entry, attacker, prey });
    }
    for (const f of found) {
      if (f.prey.some((d) => g.territory[d] === f.attacker)) f.entry.converted++;
    }
    if (games % 100 === 0) process.stderr.write(`${games} games, ${entries.size} shapes\n`);
  }
}

const list = [...entries.values()].sort((a, b) => b.seen - a.seen || a.dots - b.dots);
writeFileSync(out, JSON.stringify({ games, positions, patterns: list }, null, 1) + '\n');

const total = (kind: Kind) => list.filter((e) => e.kind === kind).reduce((n, e) => n + e.seen, 0);
console.log(`${games} games, ${positions} positions`);
for (const kind of ['naiza', 'fork'] as const) {
  console.log(`\n== ${kind}: ${total(kind)} occurrences, ${list.filter((e) => e.kind === kind).length} shapes`);
  for (const e of list.filter((x) => x.kind === kind).slice(0, 4)) {
    console.log(`seen ${e.seen}, captured ${e.converted}, ${e.dots} dot(s), ${e.closes} points\n${e.diagram}\n`);
  }
}
