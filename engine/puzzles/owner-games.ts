// The owner's key moves from games against the practice app (docs/lessons/games on
// the branch `discovery`), copied to owner-games.json. Does an engine find them,
// and can its reader prove them? The owner's judgement is the answer here: these
// are too deep for the exact checker.
//   node engine/puzzles/owner-games.ts ENGINE
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [engine] = process.argv.slice(2);
const games = JSON.parse(readFileSync(new URL('owner-games.json', import.meta.url), 'utf8'));
const run = (lines: string[]) => spawnSync(engine, [], { input: [...lines, 'quit'].join('\n') + '\n', encoding: 'utf8', timeout: 300000 }).stdout ?? '';
const replies = (out: string) => out.split('\n').filter((l) => l.startsWith('=') || l.startsWith('?')).map((l) => l.slice(2));

for (const game of games) {
  for (const k of game.keys) {
    const setup = [
      'newgame 28 18',
      ...game.setup.blue.map(([x, y]: number[]) => `put ${x} ${y} 1`),
      ...game.setup.red.map(([x, y]: number[]) => `put ${x} ${y} 2`),
      'toplay 2',
      ...game.moves.slice(0, k - 1).map(([x, y]: number[]) => `play ${x} ${y}`),
    ];
    const turn = Number(replies(run([...setup, 'turn'])).at(-2));
    const theirs = game.moves[k - 1].join(' ');
    const found = [['default', []], ['preparing', ['set tactics 18']], ['level 7', ['set level 7']]].map(([name, set]) => {
      const answers = [1, 2, 3].map((seed) => replies(run([...setup, ...(set as string[]), `set seed ${seed}`, 'bestmove'])).at(-2));
      return `${name} ${answers.filter((a) => a === theirs).length}/3 (${[...new Set(answers)].join('; ')})`;
    });
    // After the owner's move, the defender to play: is a capture forced?
    const target = game.setup.brk.join(' ');
    const queries = [1, 2, 3, 4].map((n) => `moves ${n}`);
    if (game.target) queries.push(`moves 5 quiet 2 target ${target}`, `moves 6 quiet 3 target ${target}`);
    let proof = 'not proved';
    for (const q of queries) {
      const r = replies(run([...setup, `play ${theirs}`, `solve for ${turn} answer 1 nodes 2000000 ${q}`])).at(-2) ?? 'timed out';
      if (r.startsWith('forced')) { proof = `proved with "${q}": ${r.slice(0, 60)}`; break; }
    }
    console.log(`${game.name} move ${k} (${turn === 1 ? 'Blue' : 'Red'} ${theirs}): ${found.join(' | ')} | ${proof}`);
  }
}
