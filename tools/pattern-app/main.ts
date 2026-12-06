import { isLegal, newGame, play, type Game } from '../../packages/rules/src/index.ts';
import { renderJumpLesson } from '../../apps/web/src/jump-lesson.ts';
import { lang, setLang } from '../../apps/web/src/i18n.ts';
import { View } from '../../apps/web/src/view.ts';
import { CARDS, type Card, type P } from './cards.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const index = (g: Game, [x, y]: P) => y * g.options.width + x;

function start(c: Card): Game {
  const g = newGame({ width: c.size[0], height: c.size[1] });
  for (const p of c.blue) g.dots[index(g, p)] = 1;
  for (const p of c.red) g.dots[index(g, p)] = 2;
  return { ...g, turn: c.first };
}

let card = CARDS[0];
let game = start(card);
let history: Game[] = [];
let step = 0; // moves of the card's line played; -1 after a move of the user's own
let answer = '';

const view = new View($<HTMLCanvasElement>('board'), () => game);
view.links = true;

function show(status = ''): void {

  view.rings = (card.marks ?? []).map((p) => index(game, p));
  view.draw();
  $('status').textContent = status || `${game.turn === 1 ? 'Blue' : 'Red'} to play`;
  $<HTMLButtonElement>('next').disabled = step < 0 || step >= card.line.length;
  $<HTMLButtonElement>('back').disabled = !history.length;
}

function move(i: number, fromLine: boolean): void {
  if (!isLegal(game, i)) return show('That point is not free.');
  history.push(game);
  const before = game.captures.length;
  game = play(game, i);
  step = fromLine ? step + 1 : -1;
  show(game.captures.length > before ? 'Captured!' : '');
}

function open(id: string): void {
  card = CARDS.find((c) => c.id === id)!;
  $<HTMLSelectElement>('cards').value = id;
  game = start(card);
  history = [];
  step = 0;
  answer = '';
  $('title').textContent = card.title;
  $('question').textContent = card.question;
  $<HTMLTextAreaElement>('comment').value = '';
  $('saved').textContent = '';
  for (const b of $('answers').children) b.classList.remove('chosen');
  view.fit();
  show();
  void progress();
}

for (const c of CARDS) $('cards').append(new Option(c.title, c.id));
$<HTMLSelectElement>('cards').onchange = (e) => open((e.target as HTMLSelectElement).value);
$<HTMLInputElement>('links').onchange = (e) => { view.links = (e.target as HTMLInputElement).checked; view.draw(); };
$('board').onclick = (e) => {
  const i = view.pointAt(e.offsetX, e.offsetY);
  if (i >= 0) move(i, false);
};
$('next').onclick = () => move(index(game, card.line[step]), true);
$('back').onclick = () => {
  const last = history.pop();
  if (!last) return;
  game = last;
  // Back on the line only if every remaining move is the line's.
  step = card.line.length && history.length <= card.line.length
    && game.moves.every((m, k) => m === index(game, card.line[k])) ? history.length : -1;
  show();
};
$('restart').onclick = () => open(card.id);
$('pass').onclick = () => {
  history.push(game);
  game = { ...game, turn: game.turn === 1 ? 2 : 1 };
  step = -1;
  show();
};
for (const b of $('answers').children) {
  (b as HTMLButtonElement).onclick = () => {
    answer = (b as HTMLElement).dataset.a!;
    for (const o of $('answers').children) o.classList.toggle('chosen', o === b);
  };
}
/** Append one record to answers.jsonl, and say so beside the button. */
async function send(note: string, body: object): Promise<void> {
  const r = await fetch('/answer', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  $(note).textContent = r?.ok ? 'Saved.' : 'Not saved: is the app still running?';
}
let answered = new Set<string>();
/** The list of cards, each marked when it has an answer; says what is left. */
async function progress(): Promise<void> {
  answered = new Set(await fetch('/answered').then((r) => r.json()).catch(() => []));
  const todo = $('todo');
  todo.replaceChildren();
  for (const c of CARDS) {
    const b = document.createElement('button');
    b.textContent = `${answered.has(c.id) ? '✓' : '○'} ${c.title}`;
    b.classList.toggle('chosen', c.id === card.id);
    b.onclick = () => open(c.id);
    todo.append(b);
  }
  const left = CARDS.filter((c) => !answered.has(c.id)).length;
  $('progress').textContent = left ? `${CARDS.length - left} of ${CARDS.length} cards answered, ${left} to go.` : 'All cards answered. Thank you!';
}
$('save').onclick = async () => {
  if (!answer) return void ($('saved').textContent = 'Choose Yes, No or Not sure first.');
  const w = game.options.width;
  await send('saved', {
    card: card.id, answer, comment: $<HTMLTextAreaElement>('comment').value,
    moves: game.moves.map((m): P => [m % w, Math.floor(m / w)]),
  });
  await progress();
  // On to the next card without an answer.
  const next = CARDS.slice(CARDS.indexOf(card) + 1).concat(CARDS).find((c) => !answered.has(c.id));
  if (next) {
    open(next.id);
    $('saved').textContent = 'Saved. Next question:';
  }
};

// ---- the lesson, as a learner sees it
function lesson(): void {
  $('lesson-body').replaceChildren();
  renderJumpLesson($('lesson-body'));
}
for (const b of document.querySelectorAll<HTMLElement>('[data-lang]')) {
  b.onclick = () => { setLang(b.dataset.lang as 'en' | 'fr'); lesson(); };
}
for (const b of document.querySelectorAll<HTMLElement>('[data-verdict]')) {
  b.onclick = () => void send('lesson-saved', {
    lesson: 'jump', lang, verdict: b.dataset.verdict, comment: $<HTMLTextAreaElement>('lesson-comment').value,
  });
}

// ---- a position of the owner's own
const OWN = { width: 20, height: 16 };
let own = newGame(OWN);
let marks: number[] = [];
let brush = '1';
let drawn: [Uint8Array, number[]][] = [];
const ownView = new View($<HTMLCanvasElement>('own-board'), () => own);
ownView.links = true;
function showOwn(): void {
  ownView.rings = marks;
  ownView.draw();
}
function remember(): void {
  drawn.push([own.dots.slice(), [...marks]]);
}
$('own-board').onclick = (e) => {
  const i = ownView.pointAt(e.offsetX, e.offsetY);
  if (i < 0) return;
  remember();
  if (brush === 'mark') marks = marks.includes(i) ? marks.filter((m) => m !== i) : [...marks, i];
  else own.dots[i] = own.dots[i] ? 0 : Number(brush);
  $('own-saved').textContent = '';
  showOwn();
};
for (const b of document.querySelectorAll<HTMLElement>('[data-brush]')) {
  b.onclick = () => {
    brush = b.dataset.brush!;
    for (const o of document.querySelectorAll('[data-brush]')) o.classList.toggle('chosen', o === b);
  };
}
$('own-undo').onclick = () => {
  const last = drawn.pop();
  if (!last) return;
  own = { ...own, dots: last[0] };
  marks = last[1];
  showOwn();
};
$('own-clear').onclick = () => {
  remember();
  own = newGame(OWN);
  marks = [];
  showOwn();
};
$('own-save').onclick = () => {
  const xy = (i: number): P => [i % OWN.width, Math.floor(i / OWN.width)];
  const of = (p: number) => [...own.dots.keys()].filter((i) => own.dots[i] === p).map(xy);
  const value = (id: string) => Number($<HTMLSelectElement>(id).value);
  void send('own-saved', {
    position: { size: [OWN.width, OWN.height], blue: of(1), red: of(2), marks: marks.map(xy) },
    toPlay: value('own-turn'), attacker: value('own-attacker'), andro: value('own-andro'),
    comment: $<HTMLTextAreaElement>('own-comment').value,
  });
};

// ---- tabs
function tab(name: string): void {
  for (const id of ['patterns', 'lesson', 'own']) $(id).hidden = id !== name;
  for (const b of document.querySelectorAll<HTMLElement>('[data-tab]')) b.classList.toggle('chosen', b.dataset.tab === name);
  if (name === 'lesson' && !$('lesson-body').childElementCount) lesson();
  if (name === 'patterns') view.fit();
  if (name === 'own') { ownView.fit(); showOwn(); }
}
for (const b of document.querySelectorAll<HTMLElement>('[data-tab]')) b.onclick = () => tab(b.dataset.tab!);
window.addEventListener('resize', () => { view.resized(); ownView.resized(); });
const query = new URLSearchParams(location.search);
open(query.get('card') ?? CARDS[0].id);
// ?step=N shows the card with N moves of its line played.
for (let k = 0; k < Math.min(Number(query.get('step') ?? 0), card.line.length); k++) move(index(game, card.line[k]), true);
if (query.get('tab')) tab(query.get('tab')!);
