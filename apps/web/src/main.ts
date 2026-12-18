import {
  DEFAULT_OPTIONS, type Game, type Options, type Player, SIZES, isLegal, newGame, play, replay, requestStop, score, winner,
} from '@faritany/rules';
import { captureMoves, nextCapture, previousCapture } from './capture-jump';
import { type Choice, cancelSearch, chooseMove as chooseOwnMove, warmUp } from './engine-client';
import { DEFAULT_KD_TIME, KD_TIMES, chooseKdMove, setKdProgress } from './kd-client';
import { type Key, type Lang, lang, setLang, t, translatePage } from './i18n';
import { renderJumpLesson } from './jump-lesson';
import { renderLearn } from './learn';
import { DEFAULT_LEVEL, LEVELS, LEVEL_KNOWS, LEVEL_PLAYOUTS } from './levels';
import { type Prefs, applyTheme, loadPrefs, savePrefs } from './prefs';
import { allGames, exportAll, keepGame, newGameId } from './history';
import { RecordError, readRecord, writeRecord } from './record';
import { playSound } from './sound';
import { Capacitor } from '@capacitor/core';
import { BUILD, applyUpdate, watchForUpdates } from './update';
import { APP_VERSION, CHANNEL, type Release, checkForRelease } from './release';
import { type Plan, Updater, formatSize, percent } from './native-update';
import { View } from './view';
import './style.css';

// Release APKs check GitHub Releases for a newer APK; the web version links to the APK.
const nativeRelease = Capacitor.isNativePlatform() && CHANNEL === 'release';

// ---------------------------------------------------------------- state

interface Setup {
  mode: 'computer' | 'local';
  /** The human's colour against the computer. */
  human: Player;
  level: number;
  /** The computer: our own engine, or KataGoDots (a neural net, see engine/katagodots). */
  engine: 'faritany' | 'katagodots';
  /** KataGoDots' thinking time, an index of KD_TIMES. */
  kdTime: number;
}

interface Saved {
  options: Options;
  moves: number[];
  over: boolean;
  setup: Setup;
  /** Requests to stop: (moves played before, player). */
  stops: [number, Player][];
  /** Identity of the game in the history; absent for a game loaded from a record. */
  id?: number | null;
}

const STORE = 'faritany.game';
const SETUP_STORE = 'faritany.setup';
/** Below this point spacing a finger cannot aim reliably, so a tap needs confirming. */
const CONFIRM_BELOW = 26;
/** The computer's move is shown no sooner than this after the player's. */
const MIN_THINK_MS = 450;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('board');

let prefs: Prefs = loadPrefs();
let setup: Setup = loadSetup();
let stops: [number, Player][] = [];
/** Identity of the game in the history, or null when it is not to be kept there. */
let gameId: number | null = null;
let game: Game = loadGame();
/** While looking back through the game: how many moves are shown. */
let review: number | null = null;
let shownGame: Game = game;
let thinking = false;
/** Share of the KataGoDots net downloaded so far (percent) while it is loading, else null. */
let kdLoading: number | null = null;
/** A short message about the computer's answer to a request to stop, etc. */
let notice = '';
/** The position the engine is looking for a hint in, or null. */
let hintBusy: Game | null = null;
/** The last hint and the position it is for; shown only while that position is on the board. */
let hint: { game: Game; move: number } | null = null;
/** Moves played when the computer last proposed to stop. */
let proposedAt = -100;
const view = new View(canvas, () => shownGame);

/** The computer's move in `g`, from the engine chosen in the setup. */
function chooseMove(g: Game, level: number): Promise<Choice | null> {
  return setup.engine === 'katagodots' ? chooseKdMove(g, KD_TIMES[setup.kdTime] ?? KD_TIMES[DEFAULT_KD_TIME]) : chooseOwnMove(g, level);
}

/** 'level 3' or 'KataGoDots, 8 s'. */
function engineLabel(): string {
  return setup.engine === 'katagodots' ? t('kdLabel', KD_TIMES[setup.kdTime] ?? KD_TIMES[DEFAULT_KD_TIME]) : t('levelN', setup.level);
}
function computerName(): string {
  return setup.engine === 'katagodots' ? `${t('computer')} · ${engineLabel()}` : t('computerLevel', setup.level);
}
function recordComputer(): string {
  return setup.engine === 'katagodots' ? `KataGoDots ${KD_TIMES[setup.kdTime] ?? KD_TIMES[DEFAULT_KD_TIME]}s` : `Computer level ${setup.level}`;
}

function loadSetup(): Setup {
  const fallback: Setup = { mode: 'computer', human: 1, level: DEFAULT_LEVEL, engine: 'faritany', kdTime: DEFAULT_KD_TIME };
  try {
    const s = JSON.parse(localStorage.getItem(SETUP_STORE)!) as Setup;
    if (s && (s.mode === 'computer' || s.mode === 'local')) return { ...fallback, ...s };
  } catch {
    // Defaults.
  }
  return fallback;
}

function loadGame(): Game {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE)!) as Saved;
    if (saved.setup) setup = { ...saved.setup, engine: saved.setup.engine ?? 'faritany', kdTime: saved.setup.kdTime ?? DEFAULT_KD_TIME };
    stops = saved.stops ?? [];
    gameId = saved.id === undefined ? newGameId() : saved.id;
    let g = replay(saved.options, saved.moves);
    for (const [at, p] of stops) if (at === g.moves.length) g = requestStop(g, p);
    return saved.over && !g.over ? { ...g, over: true } : g;
  } catch {
    return newGame(DEFAULT_OPTIONS);
  }
}

function save(): void {
  const saved: Saved = { options: game.options, moves: game.moves, over: game.over, setup, stops, id: gameId };
  if (gameId !== null && game.moves.length > 0) keepGame(gameId, currentRecord(new Date(gameId)));
  try {
    localStorage.setItem(STORE, JSON.stringify(saved));
    localStorage.setItem(SETUP_STORE, JSON.stringify(setup));
  } catch {
    // Storage may be unavailable; the game still works without being saved.
  }
}

const vsComputer = () => setup.mode === 'computer';
const computerColour = (): Player => (setup.human === 1 ? 2 : 1);
const isComputer = (p: Player) => vsComputer() && p === computerColour();
const colourName = (p: number) => t((p === 1 ? 'blue' : 'red') satisfies Key);
const playerName = (p: Player) => (!vsComputer() ? colourName(p) : isComputer(p) ? t('computer') : t('you'));

// ---------------------------------------------------------------- screens

type Screen = 'home' | 'play' | 'learnpage';
let screen: Screen = 'home';

function show(next: Screen): void {
  screen = next;
  for (const id of ['home', 'play', 'learnpage'] as const) $(id).hidden = id !== next;
  if (next === 'home') refreshHome();
  if (next === 'play') {
    requestAnimationFrame(() => {
      view.fit();
      refresh();
      maybeThink();
    });
  } else {
    cancelSearch();
    thinking = false;
    hintBusy = null;
  }
}

function refreshHome(): void {
  const going = game.moves.length > 0 && !game.over;
  $('home-continue').hidden = !going;
  $('home-new').classList.toggle('primary', !going);
  if (going) {
    const o = game.options;
    const who = vsComputer() ? computerName() : t('vsHuman');
    $('continue-sub').textContent = `${t('continueSub', who, game.moves.length)} · ${o.width} × ${o.height}`;
  }
  $('home-version').textContent = t('version', nativeRelease ? APP_VERSION : BUILD);
}

let learnTab: 'howTo' | 'learn' = 'howTo';
function openLearn(tab: 'howTo' | 'learn'): void {
  learnTab = tab;
  $('tab-howto').setAttribute('aria-selected', String(tab === 'howTo'));
  $('tab-learn').setAttribute('aria-selected', String(tab === 'learn'));
  show('learnpage');
  renderPage();
  $('learn-body').scrollTop = 0;
}

function renderPage(): void {
  renderLearn($('learn-body'), learnTab);
  if (learnTab === 'learn') renderJumpLesson($('learn-body'));
}

// ---------------------------------------------------------------- game flow

function update(next: Game, opts: { animate?: boolean } = {}): void {
  stopHint();
  const before = game;
  game = next;
  review = null;
  view.pending = -1;
  // Requests to stop since the last move are kept for the game record.
  stops = stops.filter(([at]) => at <= game.moves.length);
  for (const p of game.stopRequests) {
    if (!stops.some(([at, q]) => at === game.moves.length && q === p)) stops.push([game.moves.length, p]);
  }
  save();
  const placed = game.moves.length === before.moves.length + 1 && game.moves.slice(0, -1).every((m, k) => m === before.moves[k]);
  if (placed && opts.animate !== false) {
    const last = game.moves.at(-1)!;
    const captured = game.captures.length !== before.captures.length || game.captures.some((c, k) => c !== before.captures[k]);
    shownGame = game;
    view.pop(last, captured);
    if (prefs.sound) playSound(captured ? 'capture' : 'dot');
  }
  refresh();
  if (game.over && !before.over) setTimeout(showResult, 500);
  maybeThink();
}

function refresh(): void {
  shownGame = review === null ? game : replay(game.options, game.moves.slice(0, review));
  const g = shownGame;
  const over = review === null && g.over;
  for (const p of [1, 2] as const) {
    const card = $(`card${p}`);
    card.querySelector('.name')!.textContent = playerName(p);
    card.querySelector('.sub')!.textContent = vsComputer()
      ? (isComputer(p) ? (setup.engine === 'katagodots' ? 'KataGoDots' : `${colourName(p)} · ${engineLabel()}`) : colourName(p))
      : '';
    card.querySelector('.score')!.textContent = String(score(g, p));
    card.classList.toggle('turn', !over && g.turn === p);
    card.classList.toggle('thinking', thinking && review === null && g.turn === p);
    card.classList.toggle('leading', score(g, p) > score(g, (3 - p) as Player));
  }
  $('status').textContent = statusText();
  const reviewing = review !== null;
  $('reviewbar').hidden = !reviewing;
  $('tools').hidden = reviewing;
  if (reviewing) {
    const range = $<HTMLInputElement>('rv-range');
    range.max = String(game.moves.length);
    range.value = String(review);
    $('rv-label').textContent = t('reviewing', review!, game.moves.length);
    $<HTMLButtonElement>('rv-first').disabled = $<HTMLButtonElement>('rv-prev').disabled = review === 0;
    $<HTMLButtonElement>('rv-cap-prev').disabled = previousCapture(capturesOfGame(), review!) === null;
    $<HTMLButtonElement>('rv-cap-next').disabled = nextCapture(capturesOfGame(), review!) === null;
  }
  $<HTMLButtonElement>('btn-undo').disabled = game.moves.length === 0 || (vsComputer() && !game.moves.some((_, k) => moverAt(k) === setup.human));
  $<HTMLButtonElement>('btn-review').disabled = game.moves.length === 0;
  $<HTMLButtonElement>('btn-stop').disabled = game.over || (vsComputer() && thinking);
  $<HTMLButtonElement>('btn-hint').disabled = !canHint();
  view.hint = hint && hint.game === game && review === null ? hint.move : -1;
  view.marks = { lastMove: prefs.lastMove, coords: prefs.coords };
  view.draw();
}

function statusText(): string {
  if (review !== null) return t('reviewing', review, game.moves.length);
  const g = game;
  if (g.over) {
    const w = winner(g);
    if (!w) return t('draw');
    return vsComputer() ? t(isComputer(w) ? 'computerWins' : 'youWin') : t('wins', colourName(w));
  }
  if (view.pending >= 0) return t('tapAgain');
  if (hintBusy === g) return t('hintLooking');
  if (notice) return notice;
  const asked = g.stopRequests[0];
  if (asked) {
    if (vsComputer() && isComputer(asked)) return t('compProposes');
    return t('wantsStop', playerName(asked), playerName((3 - asked) as Player));
  }
  if (hint && hint.game === g) {
    const w = g.options.width;
    return t('hintShown', `${(hint.move % w) + 1}-${Math.floor(hint.move / w) + 1}`);
  }
  if (thinking) return kdLoading !== null ? t('kdLoading', kdLoading) : `${t('thinking', t('computer'))}…`;
  const again = g.options.captureAgain && g.moves.length >= 2 && moverAt(g.moves.length - 1) === g.turn;
  if (again) return t('playsAgain', playerName(g.turn));
  if (vsComputer() && !isComputer(g.turn)) return t('yourTurn');
  return t('toPlay', playerName(g.turn));
}

/** Who played move `k` (0-based) of the current game. */
const movers = new Map<string, Player[]>();
function moverAt(k: number): Player {
  const key = `${JSON.stringify(game.options)}:${game.moves.length}:${game.moves.at(-1)}`;
  let list = movers.get(key);
  if (!list) {
    list = [];
    let g = newGame(game.options);
    for (const m of game.moves) {
      list.push(g.turn);
      g = play(g, m);
    }
    movers.clear();
    movers.set(key, list);
  }
  return list[k];
}

function maybeThink(): void {
  if (screen !== 'play' || thinking || review !== null || game.over || !isComputer(game.turn)) return;
  void think();
}

setKdProgress((share) => {
  const percent = share >= 1 ? null : Math.round(share * 100);
  if (percent === kdLoading) return;
  kdLoading = percent;
  if (thinking || hintBusy !== null) refresh();
});

async function think(): Promise<void> {
  thinking = true;
  refresh();
  const g = game;
  const started = performance.now();
  const choice = await chooseMove(g, setup.level);
  if (game !== g || !thinking) return; // undone, new game or left meanwhile
  const wait = MIN_THINK_MS - (performance.now() - started);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  if (game !== g || !thinking) return;
  thinking = false;
  if (!choice || !isLegal(g, choice.move)) {
    notice = t('engineFailed');
    refresh();
    return;
  }
  notice = '';
  let next = play(g, choice.move);
  if (wantsToStop(next, choice)) {
    proposedAt = next.moves.length;
    next = requestStop(next, computerColour());
  }
  update(next);
  view.reveal(choice.move);
}

// ---------------------------------------------------------------- hint

/** A hint can be asked for on the turn of a person, when nothing else is going on. */
function canHint(): boolean {
  return screen === 'play' && review === null && !game.over && !thinking && hintBusy === null && !isComputer(game.turn);
}

/**
 * The engine's choice at the game's level for the player to move, shown as a mark on
 * the board until the position changes. It changes nothing in the game.
 */
async function requestHint(): Promise<void> {
  if (!canHint()) return;
  const g = game;
  hintBusy = g;
  hint = null;
  notice = '';
  refresh();
  const choice = await chooseMove(g, setup.level);
  if (hintBusy !== g) return; // cancelled: a move, undo, review or leaving the game
  hintBusy = null;
  if (game !== g || review !== null) return refresh();
  if (!choice || !isLegal(g, choice.move)) notice = t('hintFailed');
  else hint = { game: g, move: choice.move };
  refresh();
  if (hint) view.reveal(hint.move);
}

/** Abandon a hint search in progress (its workers are needed, or its position is gone). */
function stopHint(): void {
  if (hintBusy === null) return;
  hintBusy = null;
  cancelSearch();
}

/** The result for the computer as it stands: 1 ahead, 0.5 level, 0 behind. */
function standing(g: Game): number {
  const me = computerColour();
  const d = score(g, me) - score(g, (3 - me) as Player);
  return d > 0 ? 1 : d === 0 ? 0.5 : 0;
}

/**
 * After its move, the computer proposes to stop when it expects the result to
 * stay as it is: sure to win, sure to lose, or a draw late in the game. At most
 * once every 20 moves.
 */
function wantsToStop(next: Game, choice: Choice): boolean {
  if (next.over || next.moves.length - proposedAt < 20) return false;
  const filled = next.moves.length / (next.options.width * next.options.height);
  if (filled < 0.35) return false;
  const now = standing(next);
  const rate = choice.rate;
  return (now === 1 && rate > 0.97) || (now === 0 && rate < 0.03) || (now === 0.5 && filled > 0.7 && Math.abs(rate - 0.5) < 0.02);
}

/** The human asks to stop: the computer agrees unless it expects to improve its result. */
async function askComputerToStop(): Promise<void> {
  const g = requestStop(game, setup.human);
  // Thinking already, so that update() does not also start the computer's move.
  thinking = true;
  update(g);
  if (g.over) {
    thinking = false;
    return refresh();
  }
  const choice = await chooseMove(g, setup.level);
  if (game !== g || !thinking) return;
  thinking = false;
  if (!choice) {
    notice = t('engineFailed');
    refresh();
    return;
  }
  const expected = isComputer(g.turn) ? choice.rate : 1 - choice.rate;
  if (expected <= standing(g) + 0.1) {
    notice = t('compAgrees');
    update(requestStop(g, computerColour()));
  } else {
    notice = t('compRefuses');
    if (isComputer(g.turn) && isLegal(g, choice.move)) update(play(g, choice.move));
    else refresh();
  }
}

function undo(): void {
  cancelSearch();
  thinking = false;
  notice = '';
  let moves = game.moves.slice(0, -1);
  if (vsComputer()) {
    // Back to the human's last move, and before it.
    let k = game.moves.length - 1;
    while (k >= 0 && moverAt(k) !== setup.human) k--;
    moves = game.moves.slice(0, Math.max(0, k));
  }
  update(replay(game.options, moves), { animate: false });
}

function look(moves: number): void {
  review = Math.max(0, Math.min(game.moves.length, moves));
  view.pending = -1;
  refresh();
}

/** The review positions just after each capture of the current game (cached per game). */
let capturesFor: { game: Game; at: number[] } | null = null;
function capturesOfGame(): number[] {
  if (capturesFor?.game !== game) capturesFor = { game, at: captureMoves(game.options, game.moves) };
  return capturesFor.at;
}

/** Jump to the previous (-1) or next (+1) capture; does nothing when there is none. */
function lookCapture(direction: -1 | 1): void {
  if (review === null) return;
  const to = direction < 0 ? previousCapture(capturesOfGame(), review) : nextCapture(capturesOfGame(), review);
  if (to !== null) look(to);
}

function startReview(): void {
  cancelSearch();
  thinking = false;
  hintBusy = null;
  look(game.moves.length);
}

function endReview(): void {
  review = null;
  refresh();
  maybeThink();
}

async function playFromHere(): Promise<void> {
  if (review === null || review === game.moves.length) return endReview();
  if (!(await confirmDialog(t('confirmPlayFrom', review)))) return;
  const g = replay(game.options, game.moves.slice(0, review));
  stops = stops.filter(([at]) => at < review!);
  update(g, { animate: false });
}

function tap(x: number, y: number, touch: boolean): void {
  const i = view.pointAt(x, y);
  if (review !== null || thinking || i < 0 || !isLegal(game, i) || isComputer(game.turn)) {
    if (view.pending >= 0) {
      view.pending = -1;
      refresh();
    }
    return;
  }
  const needsConfirm = prefs.confirm === 'always' || (prefs.confirm === 'auto' && touch && view.spacing < CONFIRM_BELOW);
  if (needsConfirm && view.pending !== i) {
    view.pending = i;
    refresh();
    return;
  }
  notice = '';
  update(play(game, i));
}

function startGame(options: Options): void {
  cancelSearch();
  thinking = false;
  notice = '';
  proposedAt = -100;
  stops = [];
  gameId = newGameId();
  update(newGame(options), { animate: false });
  show('play');
}

// ---------------------------------------------------------------- board input

// One finger or the mouse: tap to play, drag to move the page. Two fingers: zoom.
const pointers = new Map<number, { x: number; y: number }>();
let travelled = 0;
let pinched = false;

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  if (pointers.size === 0) {
    travelled = 0;
    pinched = false;
  }
  pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
  if (pointers.size > 1) pinched = true;
});

canvas.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) {
    if (e.pointerType === 'mouse') {
      const i = view.pointAt(e.offsetX, e.offsetY);
      const hover = review === null && !thinking && i >= 0 && isLegal(game, i) && !isComputer(game.turn) ? i : -1;
      if (hover !== view.hover) {
        view.hover = hover;
        view.draw();
      }
    }
    return;
  }
  const now = { x: e.offsetX, y: e.offsetY };
  const dx = now.x - prev.x;
  const dy = now.y - prev.y;
  travelled += Math.hypot(dx, dy);
  const another = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
  if (another) {
    const before = Math.hypot(prev.x - another.x, prev.y - another.y);
    const after = Math.hypot(now.x - another.x, now.y - another.y);
    view.transform((now.x + another.x) / 2, (now.y + another.y) / 2, before ? after / before : 1, dx / 2, dy / 2);
  } else if (travelled > 10) {
    view.transform(now.x, now.y, 1, dx, dy);
  }
  pointers.set(e.pointerId, now);
});

canvas.addEventListener('pointerup', (e) => {
  if (!pointers.delete(e.pointerId) || pointers.size > 0) return;
  if (!pinched && travelled <= 10) tap(e.offsetX, e.offsetY, e.pointerType !== 'mouse');
});
canvas.addEventListener('pointercancel', (e) => pointers.delete(e.pointerId));
canvas.addEventListener('pointerleave', () => {
  if (view.hover >= 0) {
    view.hover = -1;
    view.draw();
  }
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (e.ctrlKey || Math.abs(e.deltaY) > Math.abs(e.deltaX) * 2) view.transform(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015));
  else view.transform(0, 0, 1, -e.deltaX, -e.deltaY);
}, { passive: false });

document.addEventListener('keydown', (e) => {
  if (screen !== 'play' || document.querySelector('dialog[open]') || (e.target as HTMLElement).matches('input, textarea')) return;
  if (e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    if (review === null) startReview();
    lookCapture(e.key === 'ArrowLeft' ? -1 : 1);
  } else if (e.key === 'ArrowLeft') {
    if (review === null) startReview();
    look((review ?? game.moves.length) - 1);
  } else if (e.key === 'ArrowRight' && review !== null) {
    if (review >= game.moves.length) endReview();
    else look(review + 1);
  } else if (e.key === 'Escape' && review !== null) endReview();
  else if (e.key === '+' || e.key === '=') view.zoom(1.25);
  else if (e.key === '-') view.zoom(0.8);
  else return;
  e.preventDefault();
});

$('zoom-in').addEventListener('click', () => view.zoom(1.4));
$('zoom-out').addEventListener('click', () => view.zoom(1 / 1.4));
$('fit').addEventListener('click', () => view.fit());

// ---------------------------------------------------------------- tools

$('btn-undo').addEventListener('click', undo);
$('btn-review').addEventListener('click', startReview);
$('btn-hint').addEventListener('click', () => void requestHint());
$('rv-first').addEventListener('click', () => look(0));
$('rv-prev').addEventListener('click', () => look((review ?? 0) - 1));
$('rv-next').addEventListener('click', () => look((review ?? 0) + 1));
$('rv-cap-prev').addEventListener('click', () => lookCapture(-1));
$('rv-cap-next').addEventListener('click', () => lookCapture(1));
$('rv-last').addEventListener('click', () => look(game.moves.length));
$('rv-range').addEventListener('input', () => look(Number($<HTMLInputElement>('rv-range').value)));
$('rv-done').addEventListener('click', endReview);
$('rv-from').addEventListener('click', () => void playFromHere());
$('btn-stop').addEventListener('click', () => {
  notice = '';
  if (vsComputer()) {
    const asked = game.stopRequests[0];
    // The computer proposed: agreeing ends the game.
    if (asked && isComputer(asked)) update(requestStop(game, setup.human));
    else void askComputerToStop();
    return;
  }
  // On one device the two players take turns pressing the button.
  const p = game.stopRequests.length ? (3 - game.stopRequests[0]) as Player : game.turn;
  update(requestStop(game, p));
});
$('btn-home').addEventListener('click', () => show('home'));

// ---------------------------------------------------------------- new game dialog

const setupDlg = $<HTMLDialogElement>('setup');
const setupForm = setupDlg.querySelector('form')!;
const radio = (form: HTMLFormElement, name: string, value: string) => {
  const el = form.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`);
  if (el) el.checked = true;
};

function describeLevel(): void {
  const level = Number($<HTMLInputElement>('level').value);
  $('level-out').textContent = String(level);
  const p = $('level-knows');
  p.replaceChildren();
  for (const text of [t('knowsAlways'), t(LEVEL_KNOWS[level - 1]), t('levelBudget', LEVEL_PLAYOUTS[level - 1].toLocaleString(lang))]) {
    const span = document.createElement('span');
    span.textContent = text;
    p.append(span);
  }
}

function openSetup(): void {
  const o = game.options;
  radio(setupForm, 'mode', setup.mode);
  radio(setupForm, 'human', String(setup.human));
  radio(setupForm, 'engine', setup.engine);
  radio(setupForm, 'kdtime', String(setup.kdTime));
  $<HTMLInputElement>('level').value = String(setup.level);
  const size = Object.entries(SIZES).find(([, s]) => s.width === o.width && s.height === o.height)?.[0] ?? 'medium';
  radio(setupForm, 'size', size);
  radio(setupForm, 'start', o.start);
  radio(setupForm, 'again', o.captureAgain ? 'yes' : 'no');
  $('discard').hidden = game.moves.length === 0 || game.over;
  syncSetup();
  setupDlg.returnValue = '';
  setupDlg.showModal();
}

function syncSetup(): void {
  const mode = new FormData(setupForm).get('mode');
  $('computer-opts').hidden = mode !== 'computer';
  const kd = new FormData(setupForm).get('engine') === 'katagodots';
  $('own-opts').hidden = kd;
  $('kd-opts').hidden = !kd;
  describeLevel();
}

setupForm.addEventListener('change', syncSetup);
$('level').addEventListener('input', describeLevel);
setupDlg.addEventListener('close', () => {
  if (setupDlg.returnValue !== 'start') return;
  const form = new FormData(setupForm);
  setup = {
    mode: form.get('mode') === 'local' ? 'local' : 'computer',
    human: form.get('human') === '2' ? 2 : 1,
    level: Math.min(LEVELS, Math.max(1, Number(form.get('level')) || DEFAULT_LEVEL)),
    engine: form.get('engine') === 'katagodots' ? 'katagodots' : 'faritany',
    kdTime: Math.min(KD_TIMES.length - 1, Math.max(0, Number(form.get('kdtime') ?? DEFAULT_KD_TIME))),
  };
  const size = SIZES[(form.get('size') as keyof typeof SIZES) ?? 'medium'] ?? SIZES.medium;
  startGame({ ...size, captureAgain: form.get('again') === 'yes', start: form.get('start') === 'cross' ? 'cross' : 'empty' });
});
for (const el of document.querySelectorAll<HTMLElement>('[data-size]')) {
  const [w, h] = el.dataset.size!.split('x');
  el.dataset.w = w;
  el.dataset.h = h;
}

// ---------------------------------------------------------------- Android app

let apkOffer: Release | null = null;
/** What the in-app updater found for apkOffer; null if it could not check (then the APK opens in the browser). */
let apkPlan: Plan | null = null;
let updating = false;
$('android-app').hidden = Capacitor.isNativePlatform();

function showApkOffer(): void {
  $('apkbar').hidden = !apkOffer;
  if (!apkOffer || updating) return;
  $('apk-text').textContent = apkPlan?.kind === 'web' && apkPlan.bytes >= 0
    ? t('newVersionSize', apkOffer.version, formatSize(apkPlan.bytes))
    : t('newVersion', apkOffer.version);
  $<HTMLButtonElement>('apk-get').disabled = false;
}

/** The in-app update: only the changed web files, or the new APK when the Android shell changed. */
async function runUpdate(offer: Release): Promise<void> {
  apkPlan ??= await Updater.plan({ version: offer.version }).catch(() => null);
  if (!apkPlan) {
    // No signed file list for this release, or it cannot be checked: fall back to the browser.
    location.href = offer.url;
    return;
  }
  updating = true;
  const button = $<HTMLButtonElement>('apk-get');
  button.disabled = true;
  $('apk-text').textContent = t('downloadingPlain');
  const listener = await Updater.addListener('progress', ({ done, total }) => {
    const p = percent(done, total);
    $('apk-text').textContent = p === null ? t('downloadingPlain') : t('downloading', p);
  });
  try {
    const r = await Updater.apply({ version: offer.version });
    // A web update reloads the app into the new version by itself.
    if (r.needsPermission) $('apk-text').textContent = t('allowInstall');
    else if (r.installing) $('apk-text').textContent = t('installing');
    button.disabled = false;
  } catch {
    $('apk-text').textContent = t('updateFailed');
    button.disabled = false;
  } finally {
    updating = false;
    void listener.remove();
  }
}

// ---------------------------------------------------------------- settings

/** Settings show the release version (when this is a release build) and the build id. */
function versionText(): string {
  return import.meta.env.VITE_APP_VERSION ? t('versionBuild', APP_VERSION, BUILD) : t('version', BUILD);
}

const settingsDlg = $<HTMLDialogElement>('settings');
const settingsForm = settingsDlg.querySelector('form')!;

function openSettings(): void {
  radio(settingsForm, 'theme', prefs.theme);
  radio(settingsForm, 'confirm', prefs.confirm);
  radio(settingsForm, 'lang', lang);
  for (const k of ['coords', 'lastMove', 'sound'] as const) {
    settingsForm.querySelector<HTMLInputElement>(`input[name="${k}"]`)!.checked = prefs[k];
  }
  $('version').textContent = versionText();
  refreshHistory();
  settingsDlg.showModal();
}

settingsForm.addEventListener('change', () => {
  const f = new FormData(settingsForm);
  prefs = {
    theme: (f.get('theme') as Prefs['theme']) ?? 'system',
    confirm: (f.get('confirm') as Prefs['confirm']) ?? 'auto',
    coords: f.get('coords') === 'on',
    lastMove: f.get('lastMove') === 'on',
    sound: f.get('sound') === 'on',
  };
  savePrefs(prefs);
  applyTheme(prefs);
  view.readInk();
  const next = f.get('lang') as Lang;
  if (next !== lang) setLang(next);
  translateAll();
  if (screen === 'play') view.fit();
});

function translateAll(): void {
  translatePage();
  showApkOffer();
  for (const el of document.querySelectorAll<HTMLElement>('[data-w]')) el.textContent = t('points', el.dataset.w!, el.dataset.h!);
  $('version').textContent = versionText();
  describeLevel();
  refreshHistory();
  refreshHome();
  if (screen === 'learnpage') renderPage();
  refresh();
}

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  applyTheme(prefs);
  view.readInk();
  view.draw();
});

// ---------------------------------------------------------------- game record

const recordDlg = $<HTMLDialogElement>('recorddlg');
const recordText = $<HTMLTextAreaElement>('record-text');

function currentRecord(started = new Date()): string {
  const names: { [k: string]: string } = vsComputer()
    ? { Blue: setup.human === 1 ? 'Player' : recordComputer(), Red: setup.human === 2 ? 'Player' : recordComputer() }
    : {};
  return writeRecord(game, { ...names, Date: started.toISOString().slice(0, 10) }, stops);
}

function openRecord(): void {
  recordText.value = currentRecord();
  $('record-error').textContent = '';
  recordDlg.showModal();
}

$('rec-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(recordText.value);
  } catch {
    recordText.select();
    document.execCommand('copy');
  }
  const b = $('rec-copy');
  b.textContent = t('copied');
  setTimeout(() => (b.textContent = t('copy')), 1500);
});
$('rec-save').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([recordText.value], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `faritany-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$<HTMLInputElement>('rec-file').addEventListener('change', async (e) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (file) recordText.value = await file.text();
  (e.target as HTMLInputElement).value = '';
});
$('rec-load').addEventListener('click', () => {
  try {
    const { record, game: loaded } = readRecord(recordText.value);
    cancelSearch();
    thinking = false;
    stops = record.stops;
    gameId = null; // someone else's game, or one already in the history
    // A loaded game is looked at by two players on this device.
    setup = { ...setup, mode: 'local' };
    proposedAt = -100;
    update(loaded, { animate: false });
    recordDlg.close();
    show('play');
    notice = t('loadedGame', loaded.moves.length);
    requestAnimationFrame(() => (loaded.moves.length ? startReview() : refresh()));
  } catch (err) {
    $('record-error').textContent = err instanceof RecordError ? t(err.key, err.detail) : String(err);
  }
});

// ---------------------------------------------------------------- history export

function refreshHistory(): void {
  const n = allGames().length;
  $('history-count').textContent = t('historyCount', n === 1 ? t('game1') : t('gameN', n));
  for (const id of ['hist-save', 'hist-copy']) $<HTMLButtonElement>(id).disabled = n === 0;
}
$('hist-save').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([exportAll()], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `faritany-history-${new Date().toISOString().slice(0, 10)}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$('hist-copy').addEventListener('click', async () => {
  const b = $('hist-copy');
  try {
    await navigator.clipboard.writeText(exportAll());
    b.textContent = t('copied');
  } catch {
    b.textContent = t('copyFailed');
  }
  setTimeout(() => (b.textContent = t('copyAll')), 1500);
});

// ---------------------------------------------------------------- result and confirm

const resultDlg = $<HTMLDialogElement>('result');
function showResult(): void {
  if (!game.over || screen !== 'play') return;
  $('result-head').textContent = statusText();
  $('result-score').textContent = t('finalScore', score(game, 1), score(game, 2));
  resultDlg.returnValue = '';
  resultDlg.showModal();
}
resultDlg.addEventListener('close', () => {
  if (resultDlg.returnValue === 'again') startGame(game.options);
  else if (resultDlg.returnValue === 'review') startReview();
});

function confirmDialog(text: string): Promise<boolean> {
  const dlg = $<HTMLDialogElement>('confirm');
  $('confirm-text').textContent = text;
  dlg.returnValue = '';
  dlg.showModal();
  return new Promise((resolve) => dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true }));
}

// Closing a dialog by tapping outside it.
for (const dlg of document.querySelectorAll('dialog')) {
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) dlg.close();
  });
}

// ---------------------------------------------------------------- home and learn

$('home-continue').addEventListener('click', () => show('play'));
$('home-new').addEventListener('click', openSetup);
$('btn-new').addEventListener('click', openSetup);
$('home-howto').addEventListener('click', () => openLearn('howTo'));
$('home-learn').addEventListener('click', () => openLearn('learn'));
$('home-settings').addEventListener('click', openSettings);
$('btn-settings').addEventListener('click', openSettings);
$('btn-record').addEventListener('click', openRecord);
$('learn-back').addEventListener('click', () => show('home'));
$('tab-howto').addEventListener('click', () => openLearn('howTo'));
$('tab-learn').addEventListener('click', () => openLearn('learn'));

$('update').addEventListener('click', () => void applyUpdate());
$('apk-get').addEventListener('click', () => {
  if (apkOffer && !updating) void runUpdate(apkOffer);
});
$('later').addEventListener('click', () => {
  $('updatebar').hidden = true;
});

// ---------------------------------------------------------------- start

applyTheme(prefs);
view.readInk();
translateAll();
new ResizeObserver(() => {
  if (screen === 'play') view.resized();
}).observe(canvas);
show('home');
if (nativeRelease) {
  // This build started: the updater keeps it and deletes older downloaded files.
  void Updater.ready().catch(() => {});
  // Checks GitHub Releases for a newer version; the updater then says what it takes.
  const check = async () => {
    if (document.visibilityState !== 'visible' || updating) return;
    const offer = await checkForRelease();
    if (offer && offer.version !== apkOffer?.version) {
      apkPlan = await Updater.plan({ version: offer.version }).catch(() => null);
    }
    apkOffer = offer;
    showApkOffer();
  };
  document.addEventListener('visibilitychange', () => void check());
  void check();
} else {
  watchForUpdates(() => {
    $('updatebar').hidden = false;
  });
}
// The engine and its worker, fetched once so that they work offline.
if ('requestIdleCallback' in window) requestIdleCallback(() => warmUp());
else setTimeout(warmUp, 2000);
