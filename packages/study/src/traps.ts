// Checks every claim of the Traps lesson (apps/web/src/traps-data.ts), twice:
// with the TypeScript rules and with the Rust engine, on the same positions.
//
//   node packages/study/src/traps.ts path/to/faritany-engine docs/lessons/traps-study.jsonl
//
// The engine's solver looks for forced captures. It skips the attacker's own moves
// that fall into a trap and credits the attacker when a defender move does, so it
// can confirm a threat or a capture, but it does not search for traps as such. The
// trap claims therefore rest on the two implementations of rule 4 agreeing move by
// move (every legal move of the player to play is replayed); the solver is asked
// the questions it can answer and its raw output is kept. The file is rewritten
// at each run. A record is "agrees": true when nothing contradicts the claim.

import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { type Game, isLegal, newGame, play, score } from '../../rules/src/index.ts';
import { EXERCISES, type P, type Pos, SPOTS } from '../../../apps/web/src/traps-data.ts';

const [binary, out] = process.argv.slice(2);
if (!binary || !out) throw new Error('usage: node traps.ts path/to/faritany-engine out.jsonl');

const engine = spawn(binary, [], { stdio: ['pipe', 'pipe', 'inherit'] });
const waiting: ((line: string) => void)[] = [];
createInterface({ input: engine.stdout }).on('line', (l) => {
  if (l.startsWith('=') || l.startsWith('?')) waiting.shift()?.(l);
});
const ask = (cmd: string) => new Promise<string>((res) => {
  waiting.push((l) => res(l.slice(1).trim()));
  engine.stdin.write(cmd + '\n');
});

const at = (pos: Pos, [x, y]: P) => y * pos.rows[0].length + x;

function build(pos: Pos, extra: P[] = []): Game {
  const w = pos.rows[0].length;
  let g = newGame({ width: w, height: pos.rows.length });
  pos.rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === 'x') g.dots[y * w + x] = 1;
    if (c === 'o') g.dots[y * w + x] = 2;
  }));
  g = { ...g, turn: pos.turn };
  for (const m of [...(pos.moves ?? []), ...extra]) g = play(g, at(pos, m));
  return g;
}

/** Load the position into the engine, then play `extra` there. */
async function load(pos: Pos, extra: P[] = []): Promise<void> {
  const w = pos.rows[0].length;
  await ask(`newgame ${w} ${pos.rows.length}`);
  for (const [y, row] of pos.rows.entries()) {
    for (const [x, c] of [...row].entries()) if (c !== '.') await ask(`put ${x} ${y} ${c === 'x' ? 1 : 2}`);
  }
  await ask(`toplay ${pos.turn}`);
  for (const m of [...(pos.moves ?? []), ...extra]) await ask(`play ${m.join(' ')}`);
}

/** Captured enemy dots held by Blue and by Red. */
const tsScore = (g: Game): [number, number] => [score(g, 1), score(g, 2)];
const engineScore = async (): Promise<[number, number]> =>
  (await ask('score')).split(' ').map(Number) as [number, number];
const solve = (cmd: string) => ask(`solve ${cmd}`);

const records: object[] = [];
const emit = (r: object) => { records.push(r); console.log(JSON.stringify(r)); };

for (const s of SPOTS) {
  // Does the mover's dot fall into a trap? Both implementations replay the move.
  const g = build(s.pos);
  const me = g.turn;
  const before = tsScore(g);
  const n = play(g, at(s.pos, s.point));
  const after = tsScore(n);
  const lost = after[2 - me] - before[2 - me]; // dots the opponent gained from the move
  const gained = after[me - 1] - before[me - 1];
  await load(s.pos);
  const eb = await engineScore();
  await ask(`play ${s.point.join(' ')}`);
  const ea = await engineScore();
  const eLost = ea[2 - me] - eb[2 - me];
  const eGained = ea[me - 1] - eb[me - 1];
  const captured = lost > 0;
  // What the solver says about the mover capturing something with that move.
  await load(s.pos);
  const capture = await solve(`for ${me} moves 1`);
  emit({
    id: s.id, kind: 'spot', mover: me, point: s.point, claim: s.captured,
    ts: { lost, gained }, engine: { lost: eLost, gained: eGained }, solver: capture,
    // The solver finds a forced capture for the mover exactly when the move captures a dot
    // and is safe; the trap claim itself rests on `ts` and `engine`.
    agrees: captured === s.captured && eLost === lost && eGained === gained,
  });
}

for (const x of EXERCISES) {
  const g = build(x.pos);
  const me = g.turn;
  const w = x.pos.rows[0].length;
  const xy = (i: number): P => [i % w, Math.floor(i / w)];
  interface Result {
    ts: { lost: number; gained: number };
    engine: { lost: number; gained: number };
    /** The move leaves a capture point for the mover (the engine's `threats`). */
    threat: boolean;
    /** Free points where the opponent's dot would now be lost at once (TypeScript rules). */
    trapPoints: P[];
    /** The same points, replayed in the engine. */
    engineAgrees: boolean;
    solver: string;
  }
  const results = new Map<number, Result>();
  // Every legal move of the player to play, in both implementations.
  for (let i = 0; i < g.dots.length; i++) {
    if (!isLegal(g, i)) continue;
    const m = xy(i);
    const before = tsScore(g);
    const n = play(g, i);
    const after = tsScore(n);
    await load(x.pos);
    const eb = await engineScore();
    await ask(`play ${m.join(' ')}`);
    const ea = await engineScore();
    const threat = (await ask('threats')).split('; ').find((t) => t.startsWith(`${me}:`))!.slice(2).trim().length > 0;
    // Trap points the move leaves: where the opponent's next dot would be captured at once.
    const base = tsScore(n)[me - 1];
    const trapPoints: P[] = [];
    let engineAgrees = true;
    for (let j = 0; j < n.dots.length; j++) {
      if (!isLegal(n, j) || tsScore(play(n, j))[me - 1] <= base) continue;
      trapPoints.push(xy(j));
      await load(x.pos, [m]);
      const e0 = (await engineScore())[me - 1];
      await ask(`play ${xy(j).join(' ')}`);
      if ((await engineScore())[me - 1] <= e0) engineAgrees = false;
    }
    // The solver, with the opponent passing (what the move threatens), then answering.
    await load(x.pos, [m]);
    const passing = await solve(`for ${me} moves 1`);
    await load(x.pos, [m]);
    const answered = await solve(`for ${me} moves 2 answer 1`);
    results.set(i, {
      ts: { lost: after[2 - me] - before[2 - me], gained: after[me - 1] - before[me - 1] },
      engine: { lost: ea[2 - me] - eb[2 - me], gained: ea[me - 1] - eb[me - 1] },
      threat, trapPoints, engineAgrees, solver: `${passing} | answered: ${answered}`,
    });
  }
  const same = (r: Result) => JSON.stringify(r.ts) === JSON.stringify(r.engine) && r.engineAgrees;
  // What the exercise asks: a safe move that leaves a capture point, or a move that makes a trap.
  const works = (r: Result) => (x.goal === 'threat' ? r.ts.lost === 0 && r.threat : r.trapPoints.length > 0);
  for (const [kind, moves] of [['answer', x.answers], ['wrong', x.wrong]] as const) {
    for (const m of moves) {
      const r = results.get(at(x.pos, m))!;
      emit({ id: x.id, kind, goal: x.goal, mover: me, move: m, ...r, agrees: same(r) && works(r) === (kind === 'answer') });
    }
  }
  // The exercise accepts exactly the moves that work: no hidden answer, no missing one.
  const found = [...results].filter(([, r]) => works(r)).map(([i]) => i);
  const exact = found.length === x.answers.length && x.answers.every((a) => found.includes(at(x.pos, a)));
  emit({
    id: x.id, kind: 'exhaustive', goal: x.goal, mover: me, legal: results.size, works: found.map(xy),
    agrees: exact && [...results.values()].every(same),
  });
}

writeFileSync(out, records.map((r) => JSON.stringify(r)).join('\n') + '\n');
engine.stdin.end();
if (records.some((r) => (r as { agrees: boolean }).agrees === false)) {
  console.error('A claim of the lesson is contradicted: see "agrees": false above.');
  process.exitCode = 1;
}
