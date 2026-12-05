import {
  DEFAULT_OPTIONS, Game, Options, SIZES, isLegal, newGame, play, replay, requestStop, score, winner,
} from '@faritany/rules';
import { View } from './view';
import './style.css';

const STORE = 'faritany.game';
const NAMES = ['', 'Blue', 'Red'];
/** Below this point spacing a finger cannot aim reliably, so a tap needs confirming. */
const CONFIRM_BELOW = 26;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('board');
const setup = $<HTMLDialogElement>('setup');

let game: Game = load();
const view = new View(canvas, () => game);

interface Saved { options: Options; moves: number[]; over: boolean }

function load(): Game {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE)!) as Saved;
    return { ...replay(saved.options, saved.moves), ...(saved.over ? { over: true } : {}) };
  } catch {
    return newGame(DEFAULT_OPTIONS);
  }
}

function update(next: Game): void {
  game = next;
  view.pending = -1;
  const saved: Saved = { options: game.options, moves: game.moves, over: game.over };
  try {
    localStorage.setItem(STORE, JSON.stringify(saved));
  } catch {
    // Storage may be unavailable; the game still works without being saved.
  }
  refresh();
}

function refresh(): void {
  for (const p of [1, 2] as const) {
    const el = $(`score${p}`);
    el.textContent = `${NAMES[p]} ${score(game, p)}`;
    el.classList.toggle('turn', !game.over && game.turn === p);
  }
  const w = winner(game);
  const asked = game.stopRequests[0];
  $('status').textContent = game.over
    ? w ? `${NAMES[w]} wins` : 'Draw'
    : view.pending >= 0 ? 'Tap again to place the dot'
    : asked ? `${NAMES[asked]} wants to stop. ${NAMES[3 - asked]}: press Stop to agree, or play on`
    : `${NAMES[game.turn]} to play`;
  $<HTMLButtonElement>('undo').disabled = game.moves.length === 0;
  $<HTMLButtonElement>('stop').disabled = game.over;
  view.draw();
}

function tap(x: number, y: number, touch: boolean): void {
  const i = view.pointAt(x, y);
  if (i < 0 || !isLegal(game, i)) return;
  if (touch && view.spacing < CONFIRM_BELOW && view.pending !== i) {
    view.pending = i;
    refresh();
  } else {
    update(play(game, i));
  }
}

// One finger or the mouse: tap to play, drag to move the page. Two fingers: zoom.
const pointers = new Map<number, { x: number; y: number }>();
let travelled = 0;
let pinched = false;

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  if (pointers.size === 0) { travelled = 0; pinched = false; }
  pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
  if (pointers.size > 1) pinched = true;
});

canvas.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const now = { x: e.offsetX, y: e.offsetY };
  const dx = now.x - prev.x;
  const dy = now.y - prev.y;
  travelled += Math.hypot(dx, dy);
  const another = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
  if (another) {
    const before = Math.hypot(prev.x - another.x, prev.y - another.y);
    const after = Math.hypot(now.x - another.x, now.y - another.y);
    view.transform((now.x + another.x) / 2, (now.y + another.y) / 2, before ? after / before : 1, dx / 2, dy / 2);
  } else if (travelled > 8) {
    view.transform(now.x, now.y, 1, dx, dy);
  }
  pointers.set(e.pointerId, now);
});

canvas.addEventListener('pointerup', (e) => {
  if (!pointers.delete(e.pointerId) || pointers.size > 0) return;
  if (!pinched && travelled <= 8) tap(e.offsetX, e.offsetY, e.pointerType !== 'mouse');
});
canvas.addEventListener('pointercancel', (e) => pointers.delete(e.pointerId));

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  view.transform(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015));
}, { passive: false });

$('undo').addEventListener('click', () => update(replay(game.options, game.moves.slice(0, -1))));
$('stop').addEventListener('click', () => {
  // On one device the two players take turns pressing the button.
  const p = game.stopRequests.length ? (3 - game.stopRequests[0]) as 1 | 2 : game.turn;
  update(requestStop(game, p));
});
$('fit').addEventListener('click', () => view.fit());
$('new').addEventListener('click', () => { setup.returnValue = ''; setup.showModal(); });
setup.addEventListener('close', () => {
  if (setup.returnValue !== 'start') return;
  const form = new FormData(setup.querySelector('form')!);
  const size = SIZES[form.get('size') as keyof typeof SIZES];
  update(newGame({ ...size, captureAgain: form.get('again') === 'yes',
    start: form.get('start') === 'cross' ? 'cross' : 'empty' }));
  view.fit();
});

new ResizeObserver(() => view.fit()).observe(canvas);
refresh();
