// The lesson on the jump ahead, with exercises. Positions and verdicts come from
// the race study (docs/lessons/race.md, race-study.jsonl): "caught" and "gets
// away" are the engine solver's judgement within its search depth, not proofs.
import { type Game, isLegal, newGame, play } from '@faritany/rules';
import { lang } from './i18n';
import { View } from './view';

export const WIDTH = 16;
export const HEIGHT = 12;
type P = [number, number];
const at = ([x, y]: P) => y * WIDTH + x;

/** Blue has broken in beside a straight Red wall of `wall` dots; Red to play. */
export function breakIn(wall: number): Game {
  const g = newGame({ width: WIDTH, height: HEIGHT });
  for (const p of [[4, 6], [3, 7], [3, 8], [3, 9], [5, 5]] as P[]) g.dots[at(p)] = 1;
  g.dots[at([4, 5])] = 2;
  for (let k = 0; k < wall; k++) g.dots[at([5 + k, 6])] = 2;
  return { ...g, turn: 2 };
}

/** The moves of a race after `caps` direct caps: Red caps, Blue steps along. */
export function race(caps: number): P[] {
  return Array.from({ length: caps }, (_, k): P[] => [[5 + k, 4], [6 + k, 5]]).flat();
}

export interface Exercise {
  wall: number;
  caps: number;
  /** Winning Red moves. */
  answers: P[];
  /** Tested moves that fail, each with a Blue reply that gets away. */
  wrong: [P, P][];
}

export const EXERCISES: Exercise[] = [
  { wall: 4, caps: 1, answers: [[6, 4]], wrong: [[[7, 4], [4, 4]], [[8, 4], [6, 4]]] },
  { wall: 4, caps: 2, answers: [[8, 4]], wrong: [[[7, 4], [8, 5]], [[9, 4], [7, 4]]] },
  { wall: 5, caps: 3, answers: [[9, 4]], wrong: [[[8, 4], [9, 5]], [[10, 4], [9, 5]]] },
  { wall: 6, caps: 3, answers: [[9, 4], [10, 4]], wrong: [[[8, 4], [9, 5]]] },
  { wall: 6, caps: 4, answers: [[10, 4]], wrong: [[[9, 4], [10, 5]], [[11, 4], [9, 4]]] },
];

/** Positions to judge: can Red still catch the runner? */
export const JUDGE: { wall: number; caps: number; yes: boolean }[] = [
  { wall: 5, caps: 2, yes: true },
  { wall: 3, caps: 1, yes: false },
  { wall: 4, caps: 3, yes: false },
];

/** The owner's own winning line against a wall of four. */
export const EXAMPLE: P[] = [[5, 4], [6, 5], [6, 4], [7, 5], [8, 4]];

const TEXT = {
  en: {
    title: 'The jump ahead',
    intro: [
      'Blue has broken in beside your straight wall and runs along it. You are Red.',
      'To cap is to play just above the runner’s head. To jump ahead is to play one point (sometimes two) further along, so that the net closes in front of him.',
      'Against a break-in like this one, a straight wall of four dots or more catches the runner; three are not enough. Cap first. Then, at the right moment, jump.',
    ],
    example: 'Example: step through a catch against a wall of four. The last move is the jump.',
    next: 'Next move', again: 'Start again',
    exercise: 'Exercise {0}: wall of {1}. Red to play: tap your move.',
    right: 'Yes. That is the move.',
    away: 'No: Blue answers as shown and gets away.',
    other: 'That is not the winning move the study found. Try again.',
    judge: 'Wall of {0}, Red to play. Can Red still catch the runner?',
    yes: 'Yes', no: 'No', correct: 'Correct.', incorrect: 'Not so.',
    note: '“Catches” and “gets away” are what the computer found as far as it reads, not proofs.',
  },
  fr: {
    title: 'Le saut en avant',
    intro: [
      'Bleu est entré le long de votre mur droit et s’enfuit en le suivant. Vous jouez Rouge.',
      'Coiffer, c’est jouer juste au-dessus de la tête du fuyard. Sauter en avant, c’est jouer un point (parfois deux) plus loin, pour que le filet se ferme devant lui.',
      'Contre une entrée comme celle-ci, un mur droit de quatre points ou plus rattrape le fuyard ; trois ne suffisent pas. Coiffez d’abord. Puis, au bon moment, sautez.',
    ],
    example: 'Exemple : suivez pas à pas une prise contre un mur de quatre. Le dernier coup est le saut.',
    next: 'Coup suivant', again: 'Recommencer',
    exercise: 'Exercice {0} : mur de {1}. Rouge joue : touchez votre coup.',
    right: 'Oui. C’est le bon coup.',
    away: 'Non : Bleu répond comme indiqué et s’échappe.',
    other: 'Ce n’est pas le coup gagnant trouvé par l’étude. Réessayez.',
    judge: 'Mur de {0}, Rouge joue. Rouge peut-il encore rattraper le fuyard ?',
    yes: 'Oui', no: 'Non', correct: 'Exact.', incorrect: 'Non.',
    note: '« Rattrape » et « s’échappe » : ce que l’ordinateur a trouvé aussi loin qu’il lit, pas des démonstrations.',
  },
};

export const fill = (s: string, ...v: (string | number)[]) => s.replace(/\{(\d)\}/g, (_, k) => String(v[Number(k)]));

export function add<K extends keyof HTMLElementTagNameMap>(host: HTMLElement, tag: K, text = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.textContent = text;
  host.append(el);
  return el;
}

function position(wall: number, moves: P[]): Game {
  return moves.reduce((g, m) => play(g, at(m)), breakIn(wall));
}

/** A board in `host` showing whatever `game` returns. */
export function board(host: HTMLElement, game: () => Game, label: string): { view: View; canvas: HTMLCanvasElement } {
  const canvas = add(host, 'canvas');
  canvas.className = 'lesson-board';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  const view = new View(canvas, game);
  new ResizeObserver(() => view.fit()).observe(canvas);
  return { view, canvas };
}

export function renderJumpLesson(host: HTMLElement): void {
  const t = TEXT[lang];
  const section = add(host, 'section');
  section.className = 'lesson';
  add(section, 'h2', t.title);
  for (const p of t.intro) add(section, 'p', p);

  // The worked example.
  add(section, 'p', t.example);
  let step = 0;
  const example = board(section, () => position(4, EXAMPLE.slice(0, step)), t.example);
  const next = add(section, 'button', t.next);
  next.type = 'button';
  next.onclick = () => {
    step = step < EXAMPLE.length ? step + 1 : 0;
    next.textContent = step < EXAMPLE.length ? t.next : t.again;
    example.view.draw();
  };

  EXERCISES.forEach((x, k) => {
    const title = fill(t.exercise, k + 1, x.wall);
    add(section, 'p', title);
    const start = position(x.wall, race(x.caps));
    let g = start;
    let timer = 0;
    const { view, canvas } = board(section, () => g, title);
    const feedback = add(section, 'p');
    feedback.setAttribute('aria-live', 'polite');
    canvas.onclick = (e) => {
      const i = view.pointAt(e.offsetX, e.offsetY);
      if (i < 0 || !isLegal(start, i)) return;
      clearTimeout(timer);
      g = play(start, i);
      const wrong = x.wrong.find(([m]) => at(m) === i);
      feedback.textContent = x.answers.some((m) => at(m) === i) ? t.right : wrong ? t.away : t.other;
      if (wrong) timer = window.setTimeout(() => { g = play(g, at(wrong[1])); view.draw(); }, 700);
      view.draw();
    };
  });

  for (const q of JUDGE) {
    const title = fill(t.judge, q.wall);
    add(section, 'p', title);
    const g = position(q.wall, race(q.caps));
    board(section, () => g, title);
    const row = add(section, 'div');
    row.className = 'answers';
    for (const yes of [true, false]) {
      const b = add(row, 'button', yes ? t.yes : t.no);
      b.type = 'button';
      b.onclick = () => { feedback.textContent = yes === q.yes ? t.correct : t.incorrect; };
    }
    const feedback = add(section, 'p');
    feedback.setAttribute('aria-live', 'polite');
  }
  add(section, 'p', t.note);
}
