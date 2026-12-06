// Patterns to show the owner, each with one question. Points are [x, y].
export type P = [number, number];
export interface Card {
  id: string;
  title: string;
  question: string;
  size: P;
  blue: P[];
  red: P[];
  /** Who plays the first move of the line. */
  first: 1 | 2;
  /** The line to step through. */
  line: P[];
  marks?: P[];
}

// The break-in beside a wall (the owner's drawing), moved to a small page.
const intruder: P[] = [[4, 6], [3, 7], [3, 8], [3, 9], [5, 5]];
const wall = (n: number): P[] => [[4, 5], ...Array.from({ length: n }, (_, k): P => [5 + k, 6])];
const race = { size: [16, 12] as P, blue: intruder, first: 2 as const };
const chase = {
  size: [12, 9] as P,
  red: [[3, 3], [6, 3], [4, 4], [5, 4], [4, 2]] as P[],
  blue: [[4, 3], [5, 3], [3, 4], [3, 5], [4, 5]] as P[],
  first: 1 as const,
};

export const CARDS: Card[] = [
  {
    ...race, id: 'jump', title: 'The jump ahead (from your game)', red: wall(4),
    line: [[5, 4], [6, 5], [6, 4], [7, 5], [8, 4]],
    question: 'Red caps, caps again, then jumps one point ahead (the last move). Is this the jump ahead you mean, and may the first lesson be built on it?',
  },
  {
    ...race, id: 'strike-back', title: 'Candidate: strike back at the lone dot', red: wall(4),
    line: [[5, 4], [6, 5], [7, 4], [4, 4]],
    question: 'Red jumped too early (third dot of the line). Blue escapes by attacking Red’s lone dot (last move). Do you know this idea? Is it right?',
  },
  {
    ...race, id: 'guard', title: 'Candidate: guard the lone dot first', red: [...wall(3), [3, 5]],
    line: [], marks: [[3, 5]],
    question: 'With one more Red dot guarding (circled), a wall of only 3 is enough to catch the break-in; without it, 4 are needed. True? Try to escape as Blue.',
  },
  {
    id: 'edge', title: 'Candidate: the outer line is a refuge', size: [9, 6],
    blue: [[4, 0]], red: [[3, 0], [5, 0], [3, 1], [4, 1], [5, 1]], first: 2, line: [], marks: [[4, 0]],
    question: 'The circled Blue dot is on the outer line, so it can never be captured: the edge is not part of a wall. Is that how Faritany is played?',
  },
  {
    id: 'safe-territory', title: 'Is a group with captured territory safe?', size: [11, 11],
    blue: [[4, 5], [5, 4], [6, 5]], red: [[5, 5]], first: 1,
    // Blue closes round the Red dot, then Red surrounds the whole group.
    line: [[5, 6], [3, 5], [0, 0], [4, 4], [0, 1], [5, 3], [0, 2], [6, 4], [0, 3], [7, 5], [0, 4], [6, 6], [0, 5], [5, 7], [0, 6], [4, 6]],
    question: 'Blue first captures a Red dot (first move). Red then surrounds the whole Blue group (Blue plays far away). The program lets Red capture it all and frees the Red dot. In Faritany, is that right, or is a group holding captured territory safe?',
  },
  {
    ...chase, id: 'chase-52', title: 'The chase: the point you marked at (5,2)',
    line: [[5, 2], [5, 1], [6, 2], [7, 2], [6, 1], [6, 0], [7, 1], [8, 1], [7, 0]], marks: [[8, 2]],
    question: 'At the end of the chase, you marked the circled point as a mampisafidy. The program finds only one threat there. Play Blue on it, and show the follow-up.',
  },
  {
    id: 'orange', title: 'Your straight one-step drawing', size: [12, 10],
    blue: [[3, 4], [4, 4], [5, 4], [3, 5], [5, 5], [6, 5], [7, 6], [8, 6], [9, 6], [4, 7], [5, 7], [6, 7]],
    red: [[3, 3], [4, 3], [6, 3], [2, 4], [7, 4], [2, 5], [7, 5], [3, 6], [4, 6], [5, 6], [6, 6]],
    first: 2, line: [], marks: [[4, 7]],
    question: 'I read the darker orange circle in your drawing as a Blue dot (circled here). That gives Blue 2 andro, as you wrote. Correct?',
  },
];
