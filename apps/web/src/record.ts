// Game records as text, to copy, save and load:
//
//   [Game "Faritany"]
//   [Board "20x24"]
//   [Start "cross"]            (or "empty")
//   [AfterCapture "again"]     (or "alternate")
//   [Blue "..."] [Red "..."] [Result "12-8"]
//
//   B 11-12 R 12-13 B 10-12 ...
//
// A move is column-row, counted from 1 at the top left, as the coordinates on
// the board. "B" and "R" say who plays (with "capturer plays again" one player
// may play twice in a row); they are checked when present. "stop" marks a
// request to stop by the player named before it ("B stop").
import { DEFAULT_OPTIONS, type Game, type Options, isLegal, newGame, play, requestStop, score } from '@faritany/rules';

export interface Record {
  options: Options;
  moves: number[];
  tags: { [name: string]: string };
  /** Requests to stop, as (number of moves played before, player). */
  stops: [number, 1 | 2][];
}

export function writeRecord(game: Game, tags: { [name: string]: string } = {}, stops: [number, 1 | 2][] = []): string {
  const o = game.options;
  const head: [string, string][] = [
    ['Game', 'Faritany'],
    ['Board', `${o.width}x${o.height}`],
    ['Start', o.start],
    ['AfterCapture', o.captureAgain ? 'again' : 'alternate'],
    ...Object.entries(tags),
    ['Result', game.over ? `${score(game, 1)}-${score(game, 2)}` : '*'],
  ];
  const words: string[] = [];
  let g = newGame(o);
  game.moves.forEach((m, k) => {
    for (const [at, p] of stops) if (at === k) words.push(`${p === 1 ? 'B' : 'R'} stop`);
    words.push(`${g.turn === 1 ? 'B' : 'R'} ${(m % o.width) + 1}-${Math.floor(m / o.width) + 1}`);
    g = play(g, m);
  });
  for (const [at, p] of stops) if (at === game.moves.length) words.push(`${p === 1 ? 'B' : 'R'} stop`);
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
