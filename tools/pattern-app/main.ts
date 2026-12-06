import { isLegal, newGame, play, type Game } from '../../packages/rules/src/index.ts';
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
$('save').onclick = async () => {
  const w = game.options.width;
  const body = {
    card: card.id, answer, comment: $<HTMLTextAreaElement>('comment').value,
    moves: game.moves.map((m): P => [m % w, Math.floor(m / w)]),
  };
  const r = await fetch('/answer', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  $('saved').textContent = r?.ok ? 'Saved.' : 'Not saved: is the app still running?';
};
window.addEventListener('resize', () => view.resized());
const query = new URLSearchParams(location.search);
open(query.get('card') ?? CARDS[0].id);
// ?step=N shows the card with N moves of its line played.
for (let k = 0; k < Math.min(Number(query.get('step') ?? 0), card.line.length); k++) move(index(game, card.line[k]), true);
