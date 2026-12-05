// Find tactical patterns in recorded games with the engine's solver: at every
// position, is there a forced capture for the player to move (and was it
// played)? Kinds: capture (one move), fork ("mampisafidy": the defender must
// choose which threat to answer), chase (single threats in a row). A forced
// capture of 2 or 3 moves is an "n'aiza n'aiza" pattern in the owner's terms.
//
//   node engine/match/patterns.ts results.jsonl [moves 3] [games 20] [engine path] > found.jsonl
//
// Prints one JSON line per position with a forced capture of two moves or
// more: game, move number, player, kind, gain, line (x,y points), and whether
// the game continued with the line's first move. A summary goes to stderr.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const [file, ...rest] = process.argv.slice(2);
const opt = (k: string, d: string) => {
  const i = rest.indexOf(k);
  return i >= 0 ? rest[i + 1] : d;
};
const maxMoves = Number(opt('moves', '3'));
const maxGames = Number(opt('games', '20'));
const bin = opt('engine', 'engine/target/release/faritany-engine');

const recs = readFileSync(file, 'utf8')
  .split('\n')
  .filter((l) => l.trim())
  .flatMap((l) => {
    try {
      return [JSON.parse(l)];
    } catch {
      return [];
    }
  })
  .slice(0, maxGames);

const child = spawn(bin, [], { stdio: ['pipe', 'pipe', 'ignore'] });
const lines = createInterface({ input: child.stdout });
const queue: string[] = [];
let waiting: ((s: string) => void) | null = null;
let buf: string[] = [];
lines.on('line', (l) => {
  if (l === '') {
    const ans = buf.join('\n');
    buf = [];
    if (waiting) {
      const w = waiting;
      waiting = null;
      w(ans);
    } else queue.push(ans);
  } else buf.push(l);
});
const ask = (cmd: string) =>
  new Promise<string>((res) => {
    child.stdin.write(cmd + '\n');
    if (queue.length) res(queue.shift()!);
    else waiting = res;
  });

const stats: Record<string, { found: number; played: number }> = {};
for (const r of recs) {
  const [w, h] = r.size;
  await ask(`newgame ${w} ${h} 0`);
  for (let k = 0; k < r.moves.length; k++) {
    const turn = Number((await ask('turn')).slice(1).trim());
    const ans = (await ask(`solve moves ${maxMoves} nodes 50000`)).slice(1).trim();
    const m = /^forced (\w+) gain (\d+) nodes \d+ line (.*) zone/.exec(ans);
    if (m) {
      const steps = m[3].split(' ');
      const own = steps.filter((s) => s.startsWith(turn === 1 ? 'B:' : 'R:')).length;
      const first = steps[0].slice(2).replace(/\(.*$/, '');
      const [fx, fy] = first.split(',').map(Number);
      const played = r.moves[k] === fy * w + fx;
      const who = turn === 1 ? r.blue : r.red;
      const key = `${who}: ${own}-move ${m[1]}`;
      stats[key] ??= { found: 0, played: 0 };
      stats[key].found++;
      if (played) stats[key].played++;
      if (own >= 2) console.log(JSON.stringify({ game: r.id, move: k + 1, player: turn, engine: who, kind: m[1], gain: Number(m[2]), line: m[3], played }));
    }
    const mv = r.moves[k];
    await ask(`play ${mv % w} ${Math.floor(mv / w)}`);
  }
}
child.stdin.end();
console.error(`${recs.length} games, forced captures for the player to move (within ${maxMoves} moves):`);
for (const [k, v] of Object.entries(stats).sort()) console.error(`  ${k}: ${v.found} positions, first move played in ${v.played}`);
process.exit(0);
