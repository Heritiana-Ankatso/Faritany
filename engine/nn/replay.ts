// Turns self-play games into positions, replayed by the rules core:
//   node engine/nn/replay.ts DATA_DIR > positions.jsonl
// A line per position: size, dots and territory (one digit per point), the
// player to move, the last move, the visits and the result for that player.

import { readFileSync, readdirSync } from 'node:fs';
import { newGame, play } from '../../packages/rules/src/index.ts';

const dir = process.argv[2];
let game = 0;
for (const file of readdirSync(dir).filter((f) => f.endsWith('.jsonl')).sort()) {
  for (const line of readFileSync(`${dir}/${file}`, 'utf8').split('\n')) {
    if (!line) continue;
    const rec = JSON.parse(line);
    let g = newGame({ width: rec.size[0], height: rec.size[1], start: 'cross' });
    const out: string[] = [];
    rec.moves.forEach((m: number, k: number) => {
      const d = rec.result[g.turn - 1] - rec.result[2 - g.turn];
      out.push(JSON.stringify({
        g: game, s: rec.size, d: g.dots.join(''), t: g.territory.join(''), p: g.turn,
        l: k ? rec.moves[k - 1] : -1, v: rec.visits[k], z: Math.sign(d),
      }));
      g = play(g, m);
    });
    process.stdout.write(out.join('\n') + '\n');
    game++;
  }
}
