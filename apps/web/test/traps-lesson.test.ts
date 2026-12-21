import { type Game, isLegal, other, play, score } from '@faritany/rules';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/i18n', () => ({ lang: 'en' }));
vi.mock('../src/view', () => ({ View: class {} }));
import { diagramGame } from '../src/learn';
import { EXERCISES, type P, SPOTS } from '../src/traps-data';
import { TEXT } from '../src/traps-lesson';

const study = readFileSync(new URL('../../../docs/lessons/traps-study.jsonl', import.meta.url), 'utf8')
  .trim().split('\n').map((l) => JSON.parse(l));
const record = (id: string, kind: string, move?: P) =>
  study.find((r) => r.id === id && r.kind === kind && (!move || (r.move ?? r.point).join() === move.join()));

const at = (g: Game, [x, y]: P) => y * g.options.width + x;
const xy = (g: Game, i: number): P => [i % g.options.width, Math.floor(i / g.options.width)];

/** Dots the player who just moved gained and lost by the move at `i`. */
function outcome(g: Game, i: number): { gained: number; lost: number } {
  const me = g.turn;
  const n = play(g, i);
  return { gained: score(n, me) - score(g, me), lost: score(n, other(me)) - score(g, other(me)) };
}

/** Free points where the player to move would lose a dot at once. */
const poisoned = (g: Game) => Array.from(g.dots, (_, i) => i).filter((i) => isLegal(g, i) && outcome(g, i).lost > 0);

describe('the Traps lesson: spotting a trap', () => {
  it('follows rule 4 of docs/rules.md', () => {
    for (const s of SPOTS) {
      const g = diagramGame(s.pos);
      expect(g.turn).toBe(2);
      expect(outcome(g, at(g, s.point)).lost > 0).toBe(s.captured);
    }
  });

  it('keeps a loop that shares a wall dot with a captured area open', () => {
    const twin = SPOTS.find((s) => s.id === 'spot-twin')!;
    const g = diagramGame(twin.pos);
    // Blue's last move closed the left loop and took the Red dot inside it ...
    expect(score(g, 1)).toBe(1);
    expect(g.captures).toHaveLength(1);
    // ... but the empty point of the right loop is free, and it is a trap.
    expect(g.territory[at(g, twin.point)]).toBe(0);
    expect(poisoned(g)).toEqual([at(g, twin.point)]);
  });

  it('keeps a loop that shares a stretch of wall with a captured area open', () => {
    const s = SPOTS.find((q) => q.id === 'spot-stretch')!;
    const g = diagramGame(s.pos);
    expect(score(g, 1)).toBe(1);
    expect(g.captures).toHaveLength(1);
    // The loops share the two linked wall dots (3, 2) and (3, 3).
    for (const p of [[3, 2], [3, 3]] as P[]) expect(g.dots[at(g, p)]).toBe(1);
    expect(g.territory[at(g, s.point)]).toBe(0);
    expect(poisoned(g)).toContain(at(g, s.point));
    expect(outcome(g, at(g, s.point))).toEqual({ gained: 0, lost: 1 });
  });

  it('lets a move that captures a wall dot of the trap live', () => {
    const b = SPOTS.find((s) => s.id === 'spot-break')!;
    const g = diagramGame(b.pos);
    expect(outcome(g, at(g, b.point))).toEqual({ gained: 1, lost: 0 });
    // One Red dot short, the same point is poisoned: the move captures nothing, so the dot is lost.
    const short = diagramGame(EXERCISES.find((e) => e.id === 'order')!.pos);
    expect(short.dots.join()).toBe(g.dots.map((d, i) => (i === at(g, [4, 3]) ? 0 : d)).join());
    expect(outcome(short, at(short, b.point))).toEqual({ gained: 0, lost: 1 });
  });

  it('has the same questions in both languages', () => {
    for (const s of SPOTS) {
      expect(TEXT.en.why[s.why].length).toBeGreaterThan(0);
      expect(TEXT.fr.why[s.why].length).toBeGreaterThan(0);
    }
  });
});

describe('the Traps lesson: exercises', () => {
  /** Safe threats (Red) or newly made traps (Blue): what each exercise asks for. */
  function works(x: (typeof EXERCISES)[number], g: Game, i: number): boolean {
    const me = g.turn;
    const n = play(g, i);
    if (x.goal === 'trap') return poisoned(n).length > 0;
    if (outcome(g, i).lost > 0) return false;
    // A threat: were the opponent to pass, the mover would capture.
    const again = { ...n, turn: me };
    return Array.from(again.dots).some((_, j) => isLegal(again, j) && outcome(again, j).gained > 0 && outcome(again, j).lost === 0);
  }

  it('accepts exactly the moves that do what is asked', () => {
    for (const x of EXERCISES) {
      const g = diagramGame(x.pos);
      const found = Array.from(g.dots, (_, i) => i).filter((i) => isLegal(g, i) && works(x, g, i));
      expect(found).toEqual(x.answers.map((m) => at(g, m)).sort((a, b) => a - b));
      for (const m of x.wrong) expect(works(x, g, at(g, m))).toBe(false);
    }
  });

  it('punishes the tempting move in the exercise on the order of moves', () => {
    const x = EXERCISES.find((e) => e.id === 'order')!;
    const g = diagramGame(x.pos);
    for (const m of x.wrong) expect(outcome(g, at(g, m))).toEqual({ gained: 0, lost: 1 });
  });

  it('shows a reply that the new trap punishes', () => {
    const x = EXERCISES.find((e) => e.id === 'setting')!;
    const g = diagramGame(x.pos);
    const after = play(g, at(g, x.answers[0]));
    expect(isLegal(after, at(g, x.after!))).toBe(true);
    expect(outcome(after, at(g, x.after!))).toEqual({ gained: 0, lost: 1 });
  });

  it('has the same exercises in both languages', () => {
    for (const x of EXERCISES) {
      expect(Object.keys(TEXT.fr.exercise[x.id])).toEqual(Object.keys(TEXT.en.exercise[x.id]));
      for (const k of Object.keys(TEXT.en.exercise[x.id]) as ('title' | 'right' | 'wrong' | 'other')[]) {
        expect(TEXT.fr.exercise[x.id][k]).not.toBe(TEXT.en.exercise[x.id][k]);
      }
    }
    expect(TEXT.fr.intro).toHaveLength(TEXT.en.intro.length);
    expect(Object.keys(TEXT.fr)).toEqual(Object.keys(TEXT.en));
  });
});

describe('the study of the lesson (traps-study.jsonl)', () => {
  it('has a record for each claim, agreeing with the rules and with the engine', () => {
    for (const s of SPOTS) {
      const r = record(s.id, 'spot')!;
      expect(r.claim).toBe(s.captured);
      expect(r.ts).toEqual(r.engine);
      expect(r.agrees).toBe(true);
    }
    for (const x of EXERCISES) {
      for (const m of x.answers) expect(record(x.id, 'answer', m)?.agrees).toBe(true);
      for (const m of x.wrong) expect(record(x.id, 'wrong', m)?.agrees).toBe(true);
      const all = record(x.id, 'exhaustive')!;
      expect(all.agrees).toBe(true);
      expect(all.works).toEqual(x.answers);
    }
    expect(study.every((r) => r.agrees === true)).toBe(true);
  });

  it('records what the solver said, which is a threat and not a forced capture', () => {
    const x = EXERCISES.find((e) => e.id === 'order')!;
    const r = record(x.id, 'answer', x.answers[0])!;
    const [passing, answered] = r.solver.split(' | answered: ');
    expect(passing).toMatch(/^forced capture gain 1/);
    expect(answered).toMatch(/^none/);
    // The answer to the trap exercise: a loop, no capture for the solver to find.
    const t = EXERCISES.find((e) => e.id === 'setting')!;
    expect(record(t.id, 'answer', t.answers[0])!.trapPoints).toEqual([t.after]);
    // Spotting: the solver agrees that the safe capture exists exactly in the break-in position.
    expect(record('spot-break', 'spot')!.solver).toMatch(/^forced capture gain 1/);
    expect(record('spot-loop', 'spot')!.solver).toMatch(/^none/);
    expect(xy(diagramGame(SPOTS[0].pos), 0)).toEqual([0, 0]);
  });
});
