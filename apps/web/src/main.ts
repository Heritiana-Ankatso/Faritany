import {
  DEFAULT_OPTIONS, type Game, type Options, type Player, isLegal, newGame, play, replay, requestStop, resign, score, winner,
} from '@faritany/rules';
import { captureMoves, nextCapture, previousCapture } from './capture-jump';
import { type Choice, cancelSearch, chooseMove as chooseOwnMove, warmUp } from './engine-client';
import { BOARD_LIMITS, KD_MAX, chosenSize, kdFits, sizeName, validSide } from './board-size';
import { DEFAULT_KD_TIME, KD_TIMES, chooseKdMove, setKdProgress } from './kd-client';
import { type Key, type Lang, lang, setLang, t, translatePage } from './i18n';
import { renderJumpLesson } from './jump-lesson';
import { renderTrapsLesson } from './traps-lesson';
import { renderLearn } from './learn';
import { DEFAULT_LEVEL, LEVELS, LEVEL_KNOWS, LEVEL_PLAYOUTS } from './levels';
import { type Prefs, applyTheme, loadPrefs, savePrefs } from './prefs';
import { allGames, exportAll, keepGame, newGameId } from './history';
import { type ReadOne, RecordError, localDate, readRecords, writeRecord } from './record';
import { canFullscreen, canShare, keepAwake, saveText, setFullscreen, shareText } from './device';
import { playSound } from './sound';
import { Capacitor } from '@capacitor/core';
import { BUILD, applyUpdate, watchForUpdates } from './update';
import { APP_VERSION, CHANNEL, type Release, checkForRelease, checkNow } from './release';
import { type Plan, Updater, formatSize, percent } from './native-update';
import { View } from './view';
import { GuestClient, HostSession, type NetState, type Out, PROTOCOL, gameOf, randomCode } from './net/protocol';
import { type Join, intentUrl, isAndroidBrowser, joinUrl, parseJoin, socketUrl } from './net/join-link';
import { qrSvg } from './net/qr';
import {
  type Address, canHost, hostClose, hostSend, listAddresses, pluginTransport, socketTransport, startHosting, watchJoinLinks,
} from './net/lan';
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
  /** The last width and height the player chose as their own size. */
  custom?: { width: number; height: number };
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
  /** The player who resigned, if the game ended that way. */
  resigned?: Player;
  /** The tags of a game loaded from a record. */
  tags?: { [name: string]: string } | null;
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
/** The tags of a game loaded from a record (names, date…), written again when it is exported. */
let loadedTags: { [name: string]: string } | null = null;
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
/** A game with a second device, hosted here or joined; null for a game on this device alone. */
let net: Net | null = null;
const view = new View(canvas, () => shownGame);
view.autoTurn = prefs.turn;

/** The computer's move in `g`, from the engine chosen in the setup. */
function chooseMove(g: Game, level: number): Promise<Choice | null> {
  if (setup.engine === 'katagodots' && !kdFits(g.options)) return Promise.resolve(null);
  return setup.engine === 'katagodots' ? chooseKdMove(g, KD_TIMES[setup.kdTime] ?? KD_TIMES[DEFAULT_KD_TIME]) : chooseOwnMove(g, level);
}

/** Why the computer has no move: KataGoDots cannot play on this board, or the engine failed. */
function failedNotice(g: Game): string {
  return setup.engine === 'katagodots' && !kdFits(g.options) ? t('kdTooBig', KD_MAX) : t('engineFailed');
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
    loadedTags = saved.tags ?? null;
    let g = replay(saved.options, saved.moves);
    for (const [at, p] of stops) if (at === g.moves.length) g = requestStop(g, p);
    if (saved.resigned) g = resign(g, saved.resigned);
    return saved.over && !g.over ? { ...g, over: true } : g;
  } catch {
    return newGame(DEFAULT_OPTIONS);
  }
}

function save(): void {
  if (net) {
    // A game with another device goes into the history but leaves this device's own game as it was.
    if (gameId !== null && game.moves.length > 0) keepGame(gameId, currentRecord(new Date(gameId)));
    return;
  }
  const saved: Saved = { options: game.options, moves: game.moves, over: game.over, setup, stops, id: gameId, resigned: game.resigned, tags: loadedTags };
  if (gameId !== null && game.moves.length > 0) keepGame(gameId, currentRecord(new Date(gameId)));
  try {
    localStorage.setItem(STORE, JSON.stringify(saved));
    localStorage.setItem(SETUP_STORE, JSON.stringify(setup));
  } catch {
    // Storage may be unavailable; the game still works without being saved.
  }
}

const vsComputer = () => !net && setup.mode === 'computer';
const computerColour = (): Player => (setup.human === 1 ? 2 : 1);
const isComputer = (p: Player) => vsComputer() && p === computerColour();
const colourName = (p: number) => t((p === 1 ? 'blue' : 'red') satisfies Key);
const playerName = (p: Player) =>
  net ? (p === myColour() ? t('you') : t('friendName')) : !vsComputer() ? colourName(p) : isComputer(p) ? t('computer') : t('you');

// ---------------------------------------------------------------- screens

type Screen = 'home' | 'play' | 'learnpage' | 'joinpage';
let screen: Screen = 'home';

/** Full screen and keeping the screen on, as the settings say (the screen stays on during a game only). */
function applyDevice(): void {
  void setFullscreen(prefs.fullscreen);
  void keepAwake(prefs.awake && screen === 'play');
}

function show(next: Screen): void {
  screen = next;
  void keepAwake(prefs.awake && next === 'play');
  for (const id of ['home', 'play', 'learnpage', 'joinpage'] as const) $(id).hidden = id !== next;
  if (next === 'home') refreshHome();
  syncBack();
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
  $('home-host').hidden = !canHost();
}

let learnTab: 'howTo' | 'learn' = 'howTo';
/** The screen How to play and Learn were opened from, to go back to. */
let learnFrom: Screen = 'home';
function openLearn(tab: 'howTo' | 'learn'): void {
  if (screen !== 'learnpage') learnFrom = screen === 'play' ? 'play' : 'home';
  learnTab = tab;
  $('tab-howto').setAttribute('aria-selected', String(tab === 'howTo'));
  $('tab-learn').setAttribute('aria-selected', String(tab === 'learn'));
  show('learnpage');
  renderPage();
  $('learn-body').scrollTop = 0;
}

function renderPage(): void {
  renderLearn($('learn-body'), learnTab);
  if (learnTab === 'learn') {
    renderJumpLesson($('learn-body'));
    renderTrapsLesson($('learn-body'));
  }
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
  // The player on this device sits below the board, the opponent above it.
  const me: Player = net ? (myColour() ?? 1) : vsComputer() ? setup.human : 1;
  for (const p of [1, 2] as const) {
    const card = $(`card${p}`);
    card.dataset.seat = p === me ? 'me' : 'opp';
    card.querySelector('.name')!.textContent = playerName(p);
    card.querySelector('.sub')!.textContent = net ? colourName(p) : vsComputer()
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
  $<HTMLButtonElement>('btn-undo').disabled = !!net || game.moves.length === 0 || (vsComputer() && !game.moves.some((_, k) => moverAt(k) === setup.human));
  $<HTMLButtonElement>('btn-review').disabled = game.moves.length === 0;
  $<HTMLButtonElement>('btn-stop').disabled = game.over || (vsComputer() && thinking) || (!!net && !netMayStop());
  $<HTMLButtonElement>('btn-new').disabled = !!net;
  $('rv-from').hidden = !!net;
  $('btn-invite').hidden = net?.role !== 'host';
  $('appbar').hidden = !(net?.role === 'guest' && !net.inApp && isAndroidBrowser() && !appbarClosed && net.client.status === 'playing');
  $<HTMLButtonElement>('btn-hint').disabled = !canHint();
  view.hint = hint && hint.game === game && review === null ? hint.move : -1;
  view.marks = { lastMove: prefs.lastMove, coords: prefs.coords, numbers: prefs.numbers };
  view.autoTurn = prefs.turn;
  view.draw();
}

function statusText(): string {
  if (review !== null) return t('reviewing', review, game.moves.length);
  const g = game;
  if (g.over) {
    const w = winner(g);
    if (!w) return t('draw');
    if (net) return w === myColour() ? t('youWin') : t('friendWins');
    return vsComputer() ? t(isComputer(w) ? 'computerWins' : 'youWin') : t('wins', colourName(w));
  }
  const trouble = netTrouble();
  if (trouble) return trouble;
  if (view.pending >= 0) return t('tapAgain');
  if (hintBusy === g) return t('hintLooking');
  if (notice) return notice;
  const asked = g.stopRequests[0];
  if (asked) {
    if (net) return asked === myColour() ? t('youAskedStop') : t('friendAsksStop');
    if (vsComputer() && isComputer(asked)) return t('compProposes');
    return t('wantsStop', playerName(asked), playerName((3 - asked) as Player));
  }
  if (hint && hint.game === g) {
    const w = g.options.width;
    return t('hintShown', `${(hint.move % w) + 1}-${Math.floor(hint.move / w) + 1}`);
  }
  if (thinking) return kdLoading !== null ? t('kdLoading', kdLoading) : `${t('thinking', t('computer'))}…`;
  const again = g.options.captureAgain && g.moves.length >= 2 && moverAt(g.moves.length - 1) === g.turn;
  if (again && net) return g.turn === myColour() ? t('youAgain') : t('friendAgain');
  if (again) return t('playsAgain', playerName(g.turn));
  if (net) return g.turn === myColour() ? t('yourTurn') : t('friendsTurn');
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
    notice = failedNotice(g);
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
  return !net && screen === 'play' && review === null && !game.over && !thinking && hintBusy === null && !isComputer(game.turn);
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
    notice = failedNotice(g);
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
  if (net) return endReview();
  if (review === null || review === game.moves.length) return endReview();
  if (!(await confirmDialog(t('confirmPlayFrom', review)))) return;
  const g = replay(game.options, game.moves.slice(0, review));
  stops = stops.filter(([at]) => at < review!);
  update(g, { animate: false });
}

function tap(x: number, y: number, touch: boolean): void {
  const i = view.pointAt(x, y);
  if (review !== null || thinking || i < 0 || !isLegal(game, i) || isComputer(game.turn) || (net && !netMyTurn())) {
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
  if (net) return netPlay(i);
  update(play(game, i));
}

function startGame(options: Options): void {
  cancelSearch();
  thinking = false;
  notice = '';
  proposedAt = -100;
  stops = [];
  gameId = newGameId();
  loadedTags = null;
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
      const hover = review === null && !thinking && i >= 0 && isLegal(game, i) && !isComputer(game.turn) && (!net || netMyTurn()) ? i : -1;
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
  if (net) return netStop();
  const asked = game.stopRequests[0];
  if (vsComputer()) {
    // The computer proposed: agreeing ends the game.
    if (asked && isComputer(asked)) return update(requestStop(game, setup.human));
  } else if (asked) {
    // On one device the two players take turns pressing the button: the second agrees.
    return update(requestStop(game, (3 - asked) as Player));
  }
  openEnd();
});

// Ending a game: ask to stop and count the dots, or resign.
const endDlg = $<HTMLDialogElement>('enddlg');
/** Who would ask to stop or resign: the human against the computer, else the player to move. */
const ender = (): Player => (vsComputer() ? setup.human : game.turn);
function openEnd(): void {
  const p = ender();
  const them = (3 - p) as Player;
  $('end-text').textContent = vsComputer() ? t('endTextComputer') : t('endTextLocal', colourName(p), colourName(them));
  $('end-stop').textContent = vsComputer() ? t('askComputerStop') : t('askStop');
  endDlg.returnValue = '';
  endDlg.showModal();
}
endDlg.addEventListener('close', () => {
  if (game.over || net) return;
  if (endDlg.returnValue === 'stop') {
    if (vsComputer()) void askComputerToStop();
    else update(requestStop(game, ender()));
  } else if (endDlg.returnValue === 'resign') {
    cancelSearch();
    thinking = false;
    update(resign(game, ender()));
  }
});
// ---------------------------------------------------------------- navigation
//
// Home is the main menu. In a game, the menu button opens a side menu from the left
// with everything else. Back (Android's button, or the browser's) closes the dialog
// or menu on top, else leaves Learn for where it was opened from, else leaves the
// game for Home. One history entry stands for "something to go back from", so that
// Back reaches the app instead of closing it; at Home with nothing open, Back leaves
// the app as usual.

const drawer = $<HTMLDialogElement>('drawer');
$('drawer-logo').innerHTML = document.querySelector('#home .logo')!.innerHTML;

function openDrawer(): void {
  $('dr-host').hidden = !canHost() || !!net;
  $<HTMLButtonElement>('dr-new').disabled = !!net;
  drawer.showModal();
}
/** Close the side menu, then do `act`. */
const fromDrawer = (act: () => void) => () => {
  drawer.close();
  act();
};
$('btn-menu').addEventListener('click', openDrawer);
$('drawer-close').addEventListener('click', () => drawer.close());
$('dr-home').addEventListener('click', fromDrawer(goHome));
$('dr-new').addEventListener('click', fromDrawer(openSetup));
$('dr-host').addEventListener('click', fromDrawer(openHostSetup));
$('dr-record').addEventListener('click', fromDrawer(openRecord));
$('dr-howto').addEventListener('click', fromDrawer(() => openLearn('howTo')));
$('dr-learn').addEventListener('click', fromDrawer(() => openLearn('learn')));
$('dr-settings').addEventListener('click', fromDrawer(openSettings));
// A swipe to the left closes the menu, as it slid in.
{
  let x0: number | null = null;
  drawer.addEventListener('pointerdown', (e) => (x0 = e.clientX));
  drawer.addEventListener('pointerup', (e) => {
    if (x0 !== null && x0 - e.clientX > 60) drawer.close();
    x0 = null;
  });
}

function goHome(): void {
  if (net) void leaveNet();
  else show('home');
}

let guarded = false;
/** Something is open to go back from: a dialog, or a screen other than Home. */
function syncBack(): void {
  const away = screen !== 'home' || !!document.querySelector('dialog[open]');
  if (away && !guarded) {
    history.pushState({ faritanyBack: true }, '');
    guarded = true;
  }
}
function goBack(): void {
  const open = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1);
  if (open) open.close();
  else if (screen === 'learnpage') show(learnFrom);
  else if (screen === 'play' || screen === 'joinpage') goHome();
}
window.addEventListener('popstate', () => {
  guarded = false;
  goBack();
  // Wait for a dialog's close, and for a confirm that Back may have opened.
  setTimeout(syncBack, 0);
});
for (const dlg of document.querySelectorAll('dialog')) {
  new MutationObserver(() => syncBack()).observe(dlg, { attributes: true, attributeFilter: ['open'] });
}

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
  showSize(setupForm, '', 'size', o);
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
  const size = syncSize(setupForm, '', 'size');
  const tooBig = mode === 'computer' && kd && size !== null && !kdFits(size);
  $('kd-size').hidden = !tooBig;
  $('kd-size').textContent = tooBig ? t('kdTooBig', KD_MAX) : '';
  $<HTMLButtonElement>('begin').disabled = tooBig;
}

// ---- board size (setup and host dialogs share it; `pre` is the id prefix of the custom fields)

/** Show the size of `o` in a dialog: its named size, or the custom numbers. */
function showSize(form: HTMLFormElement, pre: string, name: string, o: Options): void {
  const named = sizeName(o);
  radio(form, name, named);
  const custom = named === 'custom' ? o : setup.custom ?? { width: 20, height: 24 };
  $<HTMLInputElement>(pre + 'cw').value = String(custom.width);
  $<HTMLInputElement>(pre + 'ch').value = String(custom.height);
  syncSize(form, pre, name);
}

/** Show or hide the custom fields; the size chosen, or null while a typed number is out of range. */
function syncSize(form: HTMLFormElement, pre: string, name: string): { width: number; height: number } | null {
  const named = new FormData(form).get(name);
  const custom = named === 'custom';
  const cw = $<HTMLInputElement>(pre + 'cw');
  const ch = $<HTMLInputElement>(pre + 'ch');
  $(pre + 'custom-size').hidden = !custom;
  // Hidden fields must not stop the form (a required field out of sight cannot be focused).
  cw.disabled = ch.disabled = !custom;
  const ok = validSide(cw.value) && validSide(ch.value);
  $(pre + 'custom-label').textContent = ok ? t('points', cw.value.trim(), ch.value.trim()) : '';
  if (custom && !ok) return null;
  return chosenSize(named, cw.value, ch.value, setup.custom ?? { width: 20, height: 24 });
}

/** The size chosen in a dialog, remembering a custom one for next time. */
function takeSize(form: HTMLFormElement, pre: string, name: string): { width: number; height: number } {
  const size = syncSize(form, pre, name) ?? chosenSize('custom', $<HTMLInputElement>(pre + 'cw').value, $<HTMLInputElement>(pre + 'ch').value, setup.custom ?? { width: 20, height: 24 });
  if (sizeName(size) === 'custom') setup = { ...setup, custom: size };
  return size;
}

function translateSizes(): void {
  for (const pre of ['', 'h']) $(pre + 'size-help').textContent = t('sizeHelp', BOARD_LIMITS.min, BOARD_LIMITS.max);
  syncSize(setupForm, '', 'size');
  syncSize(hostForm, 'h', 'hsize');
}

setupForm.addEventListener('change', syncSetup);
setupForm.addEventListener('input', syncSetup);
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
    custom: setup.custom,
  };
  const size = takeSize(setupForm, '', 'size');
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

/** A version the player put off with Later, so that its notice stays away in the game until the next start. */
let laterFor = '';

/** The update notice: on Home, as a bar in the game, and in Settings under Updates. */
function showApkOffer(): void {
  $('apkbar').hidden = !apkOffer;
  if (nativeRelease) $('updatebar').hidden = !apkOffer || apkOffer.version === laterFor;
  $('upd-get').hidden = !apkOffer;
  if (!apkOffer || updating) return;
  setUpdateText(apkPlan?.kind === 'web' && apkPlan.bytes >= 0
    ? t('newVersionSize', apkOffer.version, formatSize(apkPlan.bytes))
    : t('newVersion', apkOffer.version));
  $('upd-get').textContent = t('updateTo', apkOffer.version);
  for (const id of ['apk-get', 'update', 'upd-get']) $<HTMLButtonElement>(id).disabled = false;
}

/** The same words in each place that shows the update. */
function setUpdateText(text: string): void {
  for (const id of ['apk-text', 'update-text', 'upd-status']) $(id).textContent = text;
}

/** Ask GitHub for a newer release, now (`force`, from Settings) or if the last check is old enough. */
async function checkUpdates(force: boolean): Promise<void> {
  if (!nativeRelease || updating) return;
  if (force) {
    $<HTMLButtonElement>('upd-check').disabled = true;
    $('upd-status').textContent = t('checking');
  }
  let offer: Release | null;
  if (force) {
    const r = await checkNow();
    $<HTMLButtonElement>('upd-check').disabled = false;
    if (r.state === 'failed') {
      $('upd-status').textContent = t('checkFailed');
      return;
    }
    offer = r.state === 'newer' ? r.release : null;
    if (!offer) $('upd-status').textContent = t('upToDate');
  } else {
    if (document.visibilityState !== 'visible') return;
    offer = await checkForRelease();
  }
  if (offer && offer.version !== apkOffer?.version) {
    apkPlan = await Updater.plan({ version: offer.version }).catch(() => null);
  }
  if (force && offer) laterFor = '';
  apkOffer = offer;
  showApkOffer();
}

function refreshUpdatesRow(): void {
  $('upd-version').textContent = t('installed', nativeRelease ? APP_VERSION : BUILD);
  $('upd-check').hidden = !nativeRelease;
  if (!nativeRelease) $('upd-status').textContent = t('updatesWeb');
  else if (!apkOffer && !$('upd-status').textContent) $('upd-status').textContent = '';
  showApkOffer();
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
  const buttons = ['apk-get', 'update', 'upd-get'].map((id) => $<HTMLButtonElement>(id));
  for (const b of buttons) b.disabled = true;
  setUpdateText(t('downloadingPlain'));
  const listener = await Updater.addListener('progress', ({ done, total }) => {
    const p = percent(done, total);
    setUpdateText(p === null ? t('downloadingPlain') : t('downloading', p));
  });
  try {
    const r = await Updater.apply({ version: offer.version });
    // A web update reloads the app into the new version by itself.
    if (r.needsPermission) setUpdateText(t('allowInstall'));
    else if (r.installing) setUpdateText(t('installing'));
  } catch {
    setUpdateText(t('updateFailed'));
  } finally {
    for (const b of buttons) b.disabled = false;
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
  radio(settingsForm, 'numbers', prefs.numbers);
  radio(settingsForm, 'lang', lang);
  $('fullscreen-row').hidden = !canFullscreen();
  for (const k of ['coords', 'lastMove', 'sound', 'turn', 'fullscreen', 'awake'] as const) {
    settingsForm.querySelector<HTMLInputElement>(`input[name="${k}"]`)!.checked = prefs[k];
  }
  $('version').textContent = versionText();
  refreshUpdatesRow();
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
    numbers: (f.get('numbers') as Prefs['numbers']) ?? 'off',
    turn: f.get('turn') === 'on',
    fullscreen: f.get('fullscreen') === 'on',
    awake: f.get('awake') === 'on',
  };
  savePrefs(prefs);
  applyDevice();
  view.autoTurn = prefs.turn;
  applyTheme(prefs);
  view.readInk();
  const next = f.get('lang') as Lang;
  if (next !== lang) setLang(next);
  translateAll();
  if (screen === 'play') {
    refresh();
    view.fit();
  }
});

function translateAll(): void {
  translatePage();
  showApkOffer();
  for (const el of document.querySelectorAll<HTMLElement>('[data-w]')) el.textContent = t('points', el.dataset.w!, el.dataset.h!);
  translateSizes();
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
  if (loadedTags && !net) return writeRecord(game, loadedTags, stops);
  const mine = myColour();
  const names: { [k: string]: string } = net && mine
    ? { Blue: mine === 1 ? 'Player' : 'Friend', Red: mine === 2 ? 'Player' : 'Friend' }
    : vsComputer()
    ? { Blue: setup.human === 1 ? 'Player' : recordComputer(), Red: setup.human === 2 ? 'Player' : recordComputer() }
    : {};
  return writeRecord(game, { ...names, Date: localDate(started) }, stops);
}

/** File names of saved records: faritany-2026-12-20-14-05.txt, on this device's clock. */
function fileStamp(d = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${localDate(d)}-${two(d.getHours())}-${two(d.getMinutes())}`;
}

/** Show `key` on a button for a moment, then its own label again. */
function flash(id: string, key: Key, back: Key): void {
  const b = $(id);
  b.textContent = t(key);
  setTimeout(() => (b.textContent = t(back)), 1500);
}

async function saveAs(name: string, text: string, button: string, label: Key): Promise<void> {
  try {
    if (await saveText(name, text)) flash(button, 'saved', label);
  } catch {
    flash(button, 'saveFailed', label);
  }
}

async function share(name: string, text: string, button: string, label: Key): Promise<void> {
  try {
    await shareText(name, text, t('shareTitle'));
  } catch (err) {
    // Closing the share sheet without choosing is not a failure.
    if ((err as Error)?.name !== 'AbortError') flash(button, 'shareFailed', label);
  }
}

function openRecord(): void {
  recordText.value = currentRecord();
  $('record-error').textContent = '';
  $('record-pick').hidden = true;
  $('rec-share').hidden = !canShare();
  // Loading a record would leave the game with the other device.
  $<HTMLButtonElement>('rec-load').disabled = !!net;
  recordDlg.showModal();
}

$('rec-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(recordText.value);
  } catch {
    recordText.select();
    document.execCommand('copy');
  }
  flash('rec-copy', 'copied', 'copy');
});
$('rec-save').addEventListener('click', () => void saveAs(`faritany-${fileStamp()}.txt`, recordText.value, 'rec-save', 'saveFile'));
$('rec-share').addEventListener('click', () => void share(`faritany-${fileStamp()}.txt`, recordText.value, 'rec-share', 'share'));
$<HTMLInputElement>('rec-file').addEventListener('change', async (e) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (file) recordText.value = await file.text();
  (e.target as HTMLInputElement).value = '';
});
function loadRecord(one: ReadOne): void {
  if (!one.ok) {
    $('record-error').textContent = one.error instanceof RecordError ? t(one.error.key, one.error.detail) : String(one.error);
    return;
  }
  const { record, game: loaded } = one;
  cancelSearch();
  thinking = false;
  stops = record.stops;
  gameId = null; // someone else's game, or one already in the history
  loadedTags = record.tags;
  // A loaded game is looked at by two players on this device.
  setup = { ...setup, mode: 'local' };
  proposedAt = -100;
  update(loaded, { animate: false });
  recordDlg.close();
  show('play');
  notice = t('loadedGame', loaded.moves.length);
  requestAnimationFrame(() => (loaded.moves.length ? startReview() : refresh()));
}

/** One line for a game in a list: date, players, board, moves and result. */
function describeRecord(one: ReadOne, k: number): string {
  const tags = one.ok ? one.record.tags : one.tags;
  const parts = [`${k + 1}.`];
  if (tags.Date) parts.push(tags.Date);
  if (tags.Blue || tags.Red) parts.push(`${tags.Blue ?? '?'} – ${tags.Red ?? '?'}`);
  if (one.ok) {
    parts.push(`${one.record.options.width} × ${one.record.options.height}`, t('nMoves', one.game.moves.length));
    parts.push(one.game.over ? t('finalScore', score(one.game, 1), score(one.game, 2)) : t('unfinished'));
  } else {
    parts.push(one.error instanceof RecordError ? t(one.error.key, one.error.detail) : String(one.error));
  }
  return parts.join(' · ');
}

$('rec-load').addEventListener('click', () => {
  const read = readRecords(recordText.value);
  $('record-error').textContent = '';
  if (read.length === 1) return loadRecord(read[0]);
  // Several games, as in an export of all games: the player picks one.
  const pick = $('record-pick');
  const list = pick.querySelector('.pick-list')!;
  pick.querySelector('.pick-head')!.textContent = t('pickGame', read.length);
  list.replaceChildren(
    ...read.map((one, k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pick-item';
      b.textContent = describeRecord(one, k);
      b.disabled = !one.ok;
      b.addEventListener('click', () => loadRecord(one));
      return b;
    }).reverse(), // newest first
  );
  pick.hidden = false;
  pick.scrollIntoView({ block: 'nearest' });
});
recordText.addEventListener('input', () => ($('record-pick').hidden = true));

// ---------------------------------------------------------------- history export

function refreshHistory(): void {
  const n = allGames().length;
  $('history-count').textContent = t('historyCount', n === 1 ? t('game1') : t('gameN', n));
  for (const id of ['hist-save', 'hist-copy', 'hist-share']) $<HTMLButtonElement>(id).disabled = n === 0;
  $('hist-share').hidden = !canShare();
}
$('hist-save').addEventListener('click', () => void saveAs(`faritany-games-${fileStamp()}.txt`, exportAll(), 'hist-save', 'exportAll'));
$('hist-share').addEventListener('click', () => void share(`faritany-games-${fileStamp()}.txt`, exportAll(), 'hist-share', 'shareAll'));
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
  $('result-note').textContent = game.resigned ? t('resignedNote', playerName(game.resigned)) : t('heldDots');
  // On two devices the hosting one starts the next game.
  $('result-again').hidden = net?.role === 'guest';
  resultDlg.returnValue = '';
  resultDlg.showModal();
}
resultDlg.addEventListener('close', () => {
  if (resultDlg.returnValue === 'again' && net?.role === 'host') netNewRound();
  else if (resultDlg.returnValue === 'again' && !net) startGame(game.options);
  else if (resultDlg.returnValue === 'review') startReview();
});

function confirmDialog(text: string, alone = false): Promise<boolean> {
  const dlg = $<HTMLDialogElement>('confirm');
  $('confirm-text').textContent = text;
  $('confirm-cancel').hidden = alone;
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
$('learn-back').addEventListener('click', () => show(learnFrom));
$('tab-howto').addEventListener('click', () => openLearn('howTo'));
$('tab-learn').addEventListener('click', () => openLearn('learn'));

const startUpdate = () => {
  if (apkOffer && !updating) void runUpdate(apkOffer);
};
// In the app the game's bar offers the new release; in a browser, the new build of the page.
$('update').addEventListener('click', () => (nativeRelease ? startUpdate() : void applyUpdate()));
$('apk-get').addEventListener('click', startUpdate);
$('upd-get').addEventListener('click', startUpdate);
$('upd-check').addEventListener('click', () => void checkUpdates(true));
$('later').addEventListener('click', () => {
  laterFor = apkOffer?.version ?? '';
  $('updatebar').hidden = true;
});

// ---------------------------------------------------------------- two devices
//
// "Host a game" (Android app only) starts a small server on this phone; the other phone
// scans a QR code with the server's address and plays in its browser, or in the Faritany
// app when it is installed. The host keeps the game (net/protocol.ts); the guest shows it.

type Net =
  | { role: 'host'; session: HostSession; port: number; addresses: Address[]; ip: string; stop: () => Promise<void>; timer: ReturnType<typeof setInterval> }
  | { role: 'guest'; client: GuestClient; join: Join; inApp: boolean };

/** The colour this device plays in a game with another device. */
function myColour(): Player | null {
  if (!net) return null;
  return net.role === 'host' ? net.session.state.host : net.client.you;
}

function netState(): NetState | null {
  if (!net) return null;
  return net.role === 'host' ? net.session.state : net.client.state;
}

function netMyTurn(): boolean {
  if (!net || game.over) return false;
  return net.role === 'guest' ? net.client.canMove() : game.turn === net.session.state.host;
}

function netMayStop(): boolean {
  const mine = myColour();
  if (!net || !mine || game.over || game.stopRequests.includes(mine)) return false;
  return net.role === 'host' || net.client.status === 'playing';
}

/** What is wrong with the connection, for the status line; '' when nothing is. */
function netTrouble(): string {
  if (!net) return '';
  if (net.role === 'guest') return net.client.status === 'lost' ? t('netLost') : '';
  if (net.session.guestConn) return '';
  return net.session.guestToken === null ? t('netWaiting') : t('netAway');
}

let netShown = '';
let netRound = 0;
let appbarClosed = false;

/** Shows the latest state of the game with the other device. */
function netChanged(): void {
  const s = netState();
  if (!s) return refresh();
  const json = JSON.stringify(s);
  if (json === netShown) return refresh();
  netShown = json;
  notice = '';
  const fresh = s.round !== netRound;
  if (fresh) {
    netRound = s.round;
    gameId = newGameId();
    loadedTags = null;
    if (resultDlg.open) resultDlg.close();
  }
  stops = s.stops.map(([at, p]) => [at, p]);
  update(gameOf(s), { animate: !fresh });
}

function hostOut(out: Out[]): void {
  for (const o of out) {
    if ('close' in o) hostClose(o.close);
    else hostSend(o.to, JSON.stringify(o.msg));
  }
}

function netPlay(p: number): void {
  if (net?.role === 'host') {
    const out = net.session.hostMove(p);
    if (out) hostOut(out);
    netChanged();
  } else if (net?.role === 'guest') {
    // The move shows once the host has taken it, a moment later.
    view.pending = -1;
    net.client.move(p);
    refresh();
  }
}

function netStop(): void {
  if (net?.role === 'host') {
    const out = net.session.hostStop();
    if (out) hostOut(out);
    netChanged();
  } else if (net?.role === 'guest') {
    net.client.stopGame();
  }
}

function netNewRound(): void {
  if (net?.role !== 'host') return;
  hostOut(net.session.newRound(game.options));
  netChanged();
}

/** Back to this device's own game after a game with another device. */
function restoreOwnGame(): void {
  net = null;
  netShown = '';
  netRound = 0;
  cancelSearch();
  thinking = false;
  notice = '';
  review = null;
  view.pending = -1;
  game = loadGame();
  shownGame = game;
}

// ---- hosting

const hostDlg = $<HTMLDialogElement>('hostsetup');
const hostForm = hostDlg.querySelector('form')!;
const codeDlg = $<HTMLDialogElement>('hostcode');

function openHostSetup(): void {
  const o = game.options;
  radio(hostForm, 'hcolour', String(setup.human));
  showSize(hostForm, 'h', 'hsize', o);
  radio(hostForm, 'hstart', o.start);
  radio(hostForm, 'hagain', o.captureAgain ? 'yes' : 'no');
  hostDlg.returnValue = '';
  hostDlg.showModal();
}

for (const ev of ['change', 'input']) hostForm.addEventListener(ev, () => syncSize(hostForm, 'h', 'hsize'));

hostDlg.addEventListener('close', () => {
  if (hostDlg.returnValue !== 'start') return;
  const form = new FormData(hostForm);
  const size = takeSize(hostForm, 'h', 'hsize');
  const options: Options = { ...size, captureAgain: form.get('hagain') === 'yes', start: form.get('hstart') === 'cross' ? 'cross' : 'empty' };
  void hostGame(options, form.get('hcolour') === '2' ? 2 : 1);
});

async function hostGame(options: Options, colour: Player): Promise<void> {
  const session = new HostSession(randomCode(8), options, colour);
  let started: Awaited<ReturnType<typeof startHosting>>;
  try {
    started = await startHosting({
      open: (id) => hostOut(session.onOpen(id)),
      text: (id, text) => {
        const before = session.guestConn;
        hostOut(session.onText(id, text));
        if (net?.role !== 'host' || net.session !== session) return;
        if (session.guestConn && session.guestConn !== before) guestArrived();
        netChanged();
      },
      close: (id) => {
        hostOut(session.onClose(id));
        if (net?.role === 'host' && net.session === session) refresh();
      },
    });
  } catch {
    await confirmDialog(t('hostFailed'), true);
    return;
  }
  cancelSearch();
  thinking = false;
  notice = '';
  const timer = setInterval(() => {
    const before = session.guestConn;
    hostOut(session.tick());
    if (before !== session.guestConn) refresh();
  }, 1000);
  net = { role: 'host', session, port: started.port, addresses: started.addresses, ip: started.addresses[0]?.ip ?? '', stop: started.stop, timer };
  netShown = '';
  netRound = 0;
  netChanged();
  show('play');
  showHostCode();
}

function guestArrived(): void {
  if (codeDlg.open) codeDlg.close();
  notice = t('netJoined');
}

function netLabel(a: Address): string {
  if (/^wlan/.test(a.name)) return t('netWifi');
  if (/^(ap|swlan|softap)/.test(a.name)) return t('netHotspot');
  return a.name;
}

function showHostCode(): void {
  if (net?.role !== 'host') return;
  const h = net;
  const box = $('qr-box');
  const has = h.addresses.some((a) => a.ip === h.ip);
  if (!has) h.ip = h.addresses[0]?.ip ?? '';
  box.replaceChildren();
  $('qr-none').hidden = h.ip !== '';
  box.hidden = $('qr-url').hidden = h.ip === '';
  if (h.ip) {
    const url = joinUrl(h.ip, h.port, h.session.key);
    box.append(qrSvg(url));
    $('qr-url').textContent = url;
  }
  const nets = $('qr-nets');
  nets.replaceChildren();
  if (h.addresses.length > 1) {
    for (const a of h.addresses) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = `${netLabel(a)} · ${a.ip}`;
      b.setAttribute('aria-pressed', String(a.ip === h.ip));
      b.addEventListener('click', () => {
        h.ip = a.ip;
        showHostCode();
      });
      nets.append(b);
    }
  }
  if (!codeDlg.open) codeDlg.showModal();
}

$('qr-again').addEventListener('click', async () => {
  if (net?.role !== 'host') return;
  const h = net;
  try {
    h.addresses = await listAddresses();
  } catch {
    // Keep the addresses known.
  }
  showHostCode();
});
$('btn-invite').addEventListener('click', showHostCode);
$('home-host').addEventListener('click', openHostSetup);

async function endHosting(): Promise<void> {
  if (net?.role !== 'host') return;
  const h = net;
  clearInterval(h.timer);
  hostOut(h.session.end());
  restoreOwnGame();
  // A moment for the goodbye to go out before the server closes.
  await new Promise((r) => setTimeout(r, 300));
  await h.stop().catch(() => {});
}

// ---- joining

const TOKEN_STORE = 'faritany.join';

/** This device's identity in the game `key`, kept so that a reload or the app keeps the seat. */
function joinToken(key: string, given: string | null): string {
  let token = given;
  if (!token) {
    try {
      const kept = JSON.parse(localStorage.getItem(TOKEN_STORE)!) as { key: string; token: string };
      if (kept?.key === key && typeof kept.token === 'string') token = kept.token;
    } catch {
      // A new one.
    }
  }
  token ??= randomCode(12);
  try {
    localStorage.setItem(TOKEN_STORE, JSON.stringify({ key, token }));
  } catch {
    // Kept for this page only.
  }
  return token;
}

/** The page that stands in for the board while joining, or after a game that ended. */
function showJoin(text: string, opts: { app?: boolean; browser?: boolean; help?: boolean } = {}): void {
  $('join-status').textContent = text;
  $('join-help').hidden = !opts.help;
  $('join-app').hidden = !opts.app;
  $('join-browser').hidden = !opts.browser;
  if (screen !== 'joinpage') show('joinpage');
}

function joinGame(j: Join, inApp: boolean): void {
  if (net?.role === 'guest') {
    if (net.join.key === j.key && net.join.host === j.host && net.inApp === inApp) return;
    net.client.stop();
    restoreOwnGame();
  }
  const token = joinToken(j.key, j.token);
  const join: Join = { ...j, token };
  const connect = () => (inApp ? pluginTransport(socketUrl(join)) : socketTransport(socketUrl(join)));
  const client = new GuestClient(connect, join.key, token, guestChanged);
  net = { role: 'guest', client, join, inApp };
  netShown = '';
  netRound = 0;
  appbarClosed = false;
  showJoin(t('netConnecting'), { help: true, app: !inApp && isAndroidBrowser() });
  client.start();
}

function guestChanged(c: GuestClient): void {
  if (net?.role !== 'guest' || net.client !== c) return;
  switch (c.status) {
    case 'playing':
      netChanged();
      if (screen !== 'play') show('play');
      return;
    case 'connecting':
      return;
    case 'lost':
      if (screen === 'play') refresh();
      else showJoin(t('netLost'), { help: true, app: !net.inApp && isAndroidBrowser() });
      return;
    default: {
      const why = c.status === 'replaced' ? t('netReplaced')
        : c.status === 'ended' ? t('netEnded')
        : c.rejected === 'key' ? t('netRejectKey')
        : c.rejected === 'full' ? t('netRejectFull')
        : c.rejected === 'version' ? t(c.hostVersion > PROTOCOL ? 'netUpdateHere' : 'netUpdateHost')
        : t('netRejectBad');
      const inApp = net.inApp;
      restoreOwnGame();
      if (!inApp) forgetJoinPage();
      showJoin(why);
    }
  }
}

/** The page's address without the join code, so that a reload does not join again. */
function forgetJoinPage(): void {
  if (location.search) history.replaceState(null, '', location.pathname);
}

async function leaveNet(): Promise<void> {
  if (net?.role === 'host') {
    if (!(await confirmDialog(t('confirmEndHost')))) return;
    await endHosting();
  } else if (net?.role === 'guest') {
    if (!(await confirmDialog(t('confirmLeaveGuest')))) return;
    const inApp = net.inApp;
    net.client.stop();
    restoreOwnGame();
    if (!inApp) forgetJoinPage();
  }
  show('home');
}

function openInApp(): void {
  if (net?.role !== 'guest' || net.inApp) return;
  location.href = intentUrl(net.join, net.client.token);
}

$('join-app').addEventListener('click', openInApp);
$('app-open').addEventListener('click', openInApp);
$('app-later').addEventListener('click', () => {
  appbarClosed = true;
  refresh();
});
$('join-browser').addEventListener('click', () => {
  if (pendingPageJoin) joinGame(pendingPageJoin, false);
});
$('join-home').addEventListener('click', () => {
  if (net) return void leaveNet();
  forgetJoinPage();
  show('home');
});

/** A join code that this page was opened with, waiting while the app may be opening it. */
let pendingPageJoin: Join | null = null;

/**
 * The page the QR code opens in a browser. On Android, first offer the game to the app:
 * Chrome opens it there when the app is installed, and comes back to this page (with
 * web=1) when it is not. If the page is hidden soon after, the app took the game.
 */
async function startPageJoin(j: Join): Promise<void> {
  const join: Join = { ...j, token: joinToken(j.key, j.token) };
  pendingPageJoin = join;
  const tried = sessionStorage.getItem('faritany.triedApp') === j.key;
  if (isAndroidBrowser() && !j.web && !tried) {
    sessionStorage.setItem('faritany.triedApp', j.key);
    showJoin(t('netOpening'), { browser: true });
    location.href = intentUrl(join, join.token!);
    await new Promise((r) => setTimeout(r, 2500));
    if (net) return; // the player chose meanwhile
    if (document.hidden) return showJoin(t('netOpenedApp'), { browser: true, app: true });
  }
  if (!net) joinGame(join, false);
}

/** A join link that opened the app (from the page above). */
async function appJoin(url: string): Promise<void> {
  const j = parseJoin(url);
  if (!j) return;
  if (net?.role === 'host') {
    if (!(await confirmDialog(t('confirmJoinWhileHosting')))) return;
    await endHosting();
  }
  for (const dlg of document.querySelectorAll('dialog[open]')) (dlg as HTMLDialogElement).close();
  joinGame(j, true);
}

// ---------------------------------------------------------------- start

applyTheme(prefs);
view.readInk();
translateAll();
// Android shows the bars again after the app was away; a browser leaves full screen on its own.
applyDevice();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Capacitor.isNativePlatform()) applyDevice();
});
new ResizeObserver(() => {
  if (screen === 'play') view.resized();
}).observe(canvas);
show('home');
if (nativeRelease) {
  // This build started: the updater keeps it and deletes older downloaded files.
  void Updater.ready().catch(() => {});
  // Checks GitHub Releases for a newer version when the app starts or comes back to the
  // screen; the updater then says what it takes. Settings has "Check for updates" too.
  document.addEventListener('visibilitychange', () => void checkUpdates(false));
  void checkUpdates(false);
} else {
  watchForUpdates(() => {
    $('updatebar').hidden = false;
  });
}
// Two devices: a join code in this page's address (opened from the QR code), or a join
// link that opened the app.
const pageJoin = Capacitor.isNativePlatform() ? null : parseJoin(location.href);
if (pageJoin) void startPageJoin(pageJoin);
void watchJoinLinks((url) => void appJoin(url));
// The engine and its worker, fetched once so that they work offline.
if ('requestIdleCallback' in window) requestIdleCallback(() => warmUp());
else setTimeout(warmUp, 2000);
