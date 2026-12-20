// Game records as text, to copy, save and load:
//
//   [Game "Faritany"]
//   [Board "20x24"]
//   [Start "cross"]            (or "empty")
//   [AfterCapture "again"]     (or "alternate")
//   [Blue "..."] [Red "..."] [Result "12-8"] [Winner "Blue"]
//
//   B 11-12 R 12-13 B 10-12 ...
//
// Result is the score (dots held by Blue, then Red) once the game is over, and "*"
// while it is still being played. Winner ("Blue", "Red" or "Draw") is written for a
// finished game only.
// A move is column-row, counted from 1 at the top left, as the coordinates on
// the board. "B" and "R" say who plays (with "capturer plays again" one player
// may play twice in a row); they are checked when present. "stop" marks a
// request to stop by the player named before it ("B stop"); the game ends when both
// have asked since the last move. "resign" ends the game, the other player winning
// ("R resign").
//
// A text may hold several records, such as the export of all games (history.ts):
// each starts at its [Game ...] line, and readRecords() reads them one by one.
import { DEFAULT_OPTIONS, type Game, type Options, isLegal, newGame, play, requestStop, resign, score, winner } from '@faritany/rules';

export interface Record {
  options: Options;
  moves: number[];
  tags: { [name: string]: string };
  /** Requests to stop, as (number of moves played before, player). */
  stops: [number, 1 | 2][];
}

/** Tags that writeRecord() writes from the game itself; the same names among `tags` are left out. */
const OWN_TAGS = new Set(['Game', 'Board', 'Start', 'AfterCapture', 'Result', 'Winner']);

export function writeRecord(game: Game, tags: { [name: string]: string } = {}, stops: [number, 1 | 2][] = []): string {
  const o = game.options;
  const head: [string, string][] = [
    ['Game', 'Faritany'],
    ['Board', `${o.width}x${o.height}`],
    ['Start', o.start],
    ['AfterCapture', o.captureAgain ? 'again' : 'alternate'],
    ...Object.entries(tags).filter(([k]) => !OWN_TAGS.has(k)),
    ['Result', game.over ? `${score(game, 1)}-${score(game, 2)}` : '*'],
  ];
  if (game.over) head.push(['Winner', ['Draw', 'Blue', 'Red'][winner(game)]]);
  const words: string[] = [];
  let g = newGame(o);
  game.moves.forEach((m, k) => {
    for (const [at, p] of stops) if (at === k) words.push(`${p === 1 ? 'B' : 'R'} stop`);
    words.push(`${g.turn === 1 ? 'B' : 'R'} ${(m % o.width) + 1}-${Math.floor(m / o.width) + 1}`);
    g = play(g, m);
  });
  for (const [at, p] of stops) if (at === game.moves.length) words.push(`${p === 1 ? 'B' : 'R'} stop`);
  if (game.resigned) words.push(`${game.resigned === 1 ? 'B' : 'R'} resign`);
  const lines: string[] = [];
  for (let k = 0; k < words.length; k += 10) lines.push(words.slice(k, k + 10).join('  '));
  return `${head.map(([k, v]) => `[${k} "${v.replace(/"/g, "'")}"]`).join('\n')}\n\n${lines.join('\n')}\n`;
}

export class RecordError extends Error {
  constructor(public key: 'recBoard' | 'recMove' | 'recTurn', public detail: string) {
    super(`${key}: ${detail}`);
  }
}

/** Read a record; throws RecordError when it cannot be played through. */
export function readRecord(text: string): { record: Record; game: Game } {
  const tags: { [name: string]: string } = {};
  const body = text.replace(/\[(\w+)\s+"([^"]*)"\]/g, (_, k: string, v: string) => {
    tags[k] = v;
    return ' ';
  });
  const size = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(tags.Board ?? '');
  const options: Options = {
    ...DEFAULT_OPTIONS,
    ...(size ? { width: Number(size[1]), height: Number(size[2]) } : {}),
    start: tags.Start === 'cross' ? 'cross' : 'empty',
    captureAgain: tags.AfterCapture === 'again',
  };
  let game: Game;
  try {
    game = newGame(options);
  } catch {
    throw new RecordError('recBoard', tags.Board ?? '');
  }
  const stops: [number, 1 | 2][] = [];
  let who: 1 | 2 | null = null;
  for (const word of body.split(/[\s,;]+/).filter(Boolean)) {
    if (/^\d+\.$/.test(word)) continue; // move numbers
    if (/^[BR]:?$/i.test(word)) {
      who = word[0].toUpperCase() === 'B' ? 1 : 2;
      continue;
    }
    if (/^resign(s|ed)?$/i.test(word)) {
      if (game.over) throw new RecordError('recMove', word);
      game = resign(game, who ?? game.turn);
      who = null;
      continue;
    }
    if (/^stop$/i.test(word)) {
      const p = who ?? game.turn;
      stops.push([game.moves.length, p]);
      game = requestStop(game, p);
      who = null;
      continue;
    }
    const m = /^(\d+)-(\d+)$/.exec(word);
    if (!m) throw new RecordError('recMove', word);
    const x = Number(m[1]) - 1;
    const y = Number(m[2]) - 1;
    const i = y * options.width + x;
    if (x < 0 || y < 0 || x >= options.width || y >= options.height || !isLegal(game, i)) {
      throw new RecordError('recMove', word);
    }
    if (who !== null && who !== game.turn) throw new RecordError('recTurn', word);
    game = play(game, i);
    who = null;
  }
  return { record: { options, moves: game.moves, tags, stops }, game };
}

/** One record of a text holding several, read or not. */
export type ReadOne = { ok: true; record: Record; game: Game } | { ok: false; error: RecordError | Error; text: string; tags: { [name: string]: string } };

/**
 * Split a text into its records, at each [Game ...] line (text before the first one,
 * such as a note, is left out), and read each. A text without any [Game ...] line is
 * read as one record.
 */
export function readRecords(text: string): ReadOne[] {
  const starts = [...text.matchAll(/\[Game\s+"/g)].map((m) => m.index!);
  const parts = starts.length ? starts.map((at, k) => text.slice(at, starts[k + 1] ?? text.length)) : [text];
  return parts.map((part) => {
    try {
      return { ok: true as const, ...readRecord(part) };
    } catch (error) {
      const tags: { [name: string]: string } = {};
      for (const m of part.matchAll(/\[(\w+)\s+"([^"]*)"\]/g)) tags[m[1]] = m[2];
      return { ok: false as const, error: error as Error, text: part, tags };
    }
  });
}

/** The date of `d` as YYYY-MM-DD on this device's clock (toISOString gives the UTC day). */
export function localDate(d: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
