// The positions of the Traps lesson, as plain data (no browser code), so that the
// study script (packages/study/src/traps.ts) can replay exactly what the lesson
// shows. Rule 4 of docs/rules.md: a loop around only empty points or friendly dots
// is a trap; a dot played inside is captured unless the same move captures a wall
// dot of the trap. Results of the study: docs/lessons/traps-study.jsonl.

export type P = [number, number];

/** 'x' is Blue, 'o' is Red, '.' is empty. `moves` are played after the set-up. */
export interface Pos {
  rows: string[];
  turn: 1 | 2;
  moves?: P[];
}

/** "Red plays the circled point. Is the dot captured at once?" */
export interface Spot {
  id: string;
  pos: Pos;
  point: P;
  /** What the rules say. */
  captured: boolean;
  /** Why, as a key of the lesson text. */
  why: 'closed' | 'own' | 'shared' | 'stretch' | 'break';
}

/** Tap a move. `answers` do what the exercise asks; each of `wrong` is a tempting move that fails. */
export interface Exercise {
  id: string;
  pos: Pos;
  goal: 'threat' | 'trap';
  answers: P[];
  wrong: P[];
  /** Shown after an answer: the opponent's tempting reply, which the trap punishes. */
  after?: P;
}

/** A loop around two empty points: every point inside is poisoned. */
const BIG_LOOP: Pos = {
  rows: ['.......', '..xx...', '.x..x..', '..xx...', '.......', '.......'],
  turn: 2,
};

/** Red's own loop: it is a trap for Blue, not for Red. */
const OWN_LOOP: Pos = {
  rows: ['.......', '...o...', '..o.o..', '...o...', '.......', '.......'],
  turn: 2,
};

/**
 * Two Blue loops side by side, sharing the dot at (3, 2). Blue has just closed the left
 * one around a Red dot and captured it. The right one is outside the captured area.
 */
const TWIN_LOOPS: Pos = {
  rows: ['.......', '..x.x..', '.xox.x.', '....x..', '.......', '.......'],
  turn: 1,
  moves: [[2, 3]],
};

/**
 * The same, but the two loops share a stretch of wall: the dots (3, 2) and (3, 3). Blue has
 * just closed the left loop with (2, 4) and captured the Red dot at (2, 2).
 */
const TWIN_STRETCH: Pos = {
  rows: ['........', '..x.x...', '.xox.x..', '.x.x.x..', '....x...', '........', '........'],
  turn: 1,
  moves: [[2, 4]],
};

/**
 * Blue's loop around (3, 4) has the dot D = (3, 3) in its wall. Red's dots N, W and E
 * surround D, so Red's move at (3, 4) captures D: a wall dot of the trap.
 */
const BREAK: Pos = {
  rows: ['.......', '.......', '...o...', '..oxo..', '..x.x..', '...x...', '.......'],
  turn: 2,
};

/** The same, one Red dot short: Red must threaten D, and in the right order. */
const ORDER: Pos = {
  rows: ['.......', '.......', '...o...', '..ox...', '..x.x..', '...x...', '.......'],
  turn: 2,
};

/** Blue to play: three corners of a diamond around (3, 3), the point Red would like. */
const SETTING: Pos = {
  rows: ['.......', '.......', '...xo..', '..x.x..', '..o....', '.......', '.......'],
  turn: 1,
};

export const SPOTS: Spot[] = [
  { id: 'spot-loop', pos: BIG_LOOP, point: [2, 2], captured: true, why: 'closed' },
  { id: 'spot-own', pos: OWN_LOOP, point: [3, 2], captured: false, why: 'own' },
  { id: 'spot-twin', pos: TWIN_LOOPS, point: [4, 2], captured: true, why: 'shared' },
  { id: 'spot-stretch', pos: TWIN_STRETCH, point: [4, 2], captured: true, why: 'stretch' },
  { id: 'spot-break', pos: BREAK, point: [3, 4], captured: false, why: 'break' },
];

export const EXERCISES: Exercise[] = [
  // Red to play: threaten the Blue dot at (3, 3). (4, 3) does; (3, 4) is inside Blue's trap.
  { id: 'order', pos: ORDER, goal: 'threat', answers: [[4, 3]], wrong: [[3, 4]] },
  // Blue to play: make (3, 3) a trap. Taking the point yourself is not a trap.
  { id: 'setting', pos: SETTING, goal: 'trap', answers: [[3, 4]], wrong: [[3, 3]], after: [3, 3] },
];
