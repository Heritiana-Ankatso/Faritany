// Puzzles from the owner's drawings, every correct answer computed exactly.
//
//   make  one attacking dot removed, attacker to move: which moves leave a
//         capture the defender can no longer stop?
//   stop  the same position, defender to move: which moves prevent every such move?
//   delay, reply  the owner's delay drawing: the only move that holds the capture
//         up, and the only answer to it.
//
// Each puzzle also comes mirrored and turned. Writes puzzles.jsonl.
//   node engine/puzzles/generate.ts

import { readFileSync, writeFileSync } from 'node:fs';
import { newGame, type Game } from '../../packages/rules/src/index.ts';
import { andro, attack, canCapture, defence, free, holds, move } from './oracle.ts';

const M = 3; // empty margin round a drawing
type Dot = [number, number, 1 | 2];

function position(w: number, h: number, dots: Dot[]): Game {
  const g = newGame({ width: w, height: h });
  for (const [x, y, p] of dots) g.dots[y * w + x] = p;
  return g;
}

const out: object[] = [];
const seen = new Set<string>();

function emit(name: string, kind: string, n: number, w: number, h: number, dots: Dot[], turn: 1 | 2, correct: [number, number][]) {
  // The eight turns and mirror images (the engine need not treat them alike).
  for (let s = 0; s < 8; s++) {
    const [W, H] = s & 4 ? [h, w] : [w, h];
    const t = (x: number, y: number): [number, number] => {
      const X = s & 1 ? w - 1 - x : x;
      const Y = s & 2 ? h - 1 - y : y;
      return s & 4 ? [Y, X] : [X, Y];
    };
    const puzzle = {
      id: `${name}/${s}`, kind, andro: n, size: [W, H], toPlay: turn,
      dots: dots.map(([x, y, p]) => [...t(x, y), p]).sort(),
      correct: correct.map(([x, y]) => t(x, y)).sort(),
    };
    const key = JSON.stringify([puzzle.size, puzzle.dots, turn]);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(puzzle);
    }
  }
}

for (const d of JSON.parse(readFileSync(new URL('drawings.json', import.meta.url), 'utf8'))) {
  const rows: string[] = d.rows;
  const w = rows[0].length + 2 * M;
  const h = rows.length + 2 * M;
  const all: Dot[] = rows.flatMap((row, y) =>
    [...row].flatMap((c, x): Dot[] => (c === 'B' ? [[x + M, y + M, 1]] : c === 'R' ? [[x + M, y + M, 2]] : [])));
  const at = (i: number): [number, number] => [i % w, Math.floor(i / w)];
  const n: number = d.andro;

  const base = position(w, h, all);
  if (andro(base, 2, 3) !== n || andro(base, 1, 4) !== d.blueAndro || !defence({ ...base, turn: 1 }, 2, n)) {
    throw new Error(`${d.name}: the drawing does not behave as claimed`);
  }

  // Two-andro versions take far too long with this oracle.
  for (const [x, y, p] of n === 1 ? all : []) {
    if (p !== 2) continue;
    const dots = all.filter(([a, b]) => a !== x || b !== y);
    const g = position(w, h, dots);
    if (canCapture(g, 2) || canCapture(g, 1)) continue;
    const makes = (h2: Game) => free(h2).filter((i) => defence(move(h2, 2, i), 2, n));
    const winning = makes(g);
    if (!winning.length) continue;
    const name = `${d.name}-without-${x - M}.${y - M}`;
    emit(`make-${name}`, 'make', n, w, h, dots, 2, winning.map(at));
    // A stopping move leaves the attacker neither a capture within n nor a way to set one up.
    const stops = free(g).filter((i) => {
      const next = move(g, 1, i);
      return !attack({ ...next, turn: 2 }, 2, n) && !makes(next).length;
    });
    if (stops.length) emit(`stop-${name}`, 'stop', n, w, h, dots, 1, stops.map(at));
  }
  console.error(d.name, 'done,', out.length, 'puzzles so far');
}

// The delay drawing: coordinates from its left blue dot (x) and top red dots (y).
{
  const rows = ['.......', '..RR...', '.RB....', '.RBBBR.', '.BRRRR.', 'B.BBB..'];
  const w = rows[0].length + 4;
  const h = rows.length + 4;
  const dots: Dot[] = rows.flatMap((row, y) =>
    [...row].flatMap((c, x): Dot[] => (c === 'B' ? [[x + 2, y + 2, 1]] : c === 'R' ? [[x + 2, y + 2, 2]] : [])));
  const at = (i: number): [number, number] => [i % w, Math.floor(i / w)];
  const g = position(w, h, dots);
  const holdsUp = free(g).filter((i) => {
    const next = move(g, 1, i);
    return holds(next, 1) || !attack(next, 2, 2);
  });
  if (holdsUp.length !== 1) throw new Error('delay drawing: expected one holding move');
  const [dx, dy] = at(holdsUp[0]);
  const delayed: Dot[] = [...dots, [dx, dy, 1]];
  const after = position(w, h, delayed);
  const replies = free(after).filter((i) => defence(move(after, 2, i), 2, 2));
  if (!replies.length) throw new Error('delay drawing: no reply wins');
  emit('delay-drawing', 'delay', 1, w, h, dots, 1, holdsUp.map(at));
  emit('reply-drawing', 'reply', 3, w, h, delayed, 2, replies.map(at));
}

writeFileSync(new URL('puzzles.jsonl', import.meta.url), out.map((p) => JSON.stringify(p)).join('\n') + '\n');
