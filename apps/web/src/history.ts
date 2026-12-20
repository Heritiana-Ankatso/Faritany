// Every game played on this device, kept as a game record (see record.ts) under its own
// storage key, so that saving a move rewrites one small entry, not the whole history.
// "Export" joins them into one text file: records separated by a blank line, oldest first.

const PREFIX = 'faritany.history.';

export interface Entry {
  /** When the game was started, milliseconds since 1970: also its identity. */
  id: number;
  record: string;
}

export const newGameId = (): number => Date.now();

/** Keep (or update) the record of game `id`. Storage that is full or missing is ignored. */
export function keepGame(id: number, record: string): void {
  try {
    localStorage.setItem(PREFIX + id, record);
  } catch {
    // The game itself is still saved by main.ts; only the history misses this update.
  }
}

export function allGames(): Entry[] {
  const out: Entry[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(PREFIX)) continue;
      const record = localStorage.getItem(key);
      const id = Number(key.slice(PREFIX.length));
      if (record && Number.isFinite(id)) out.push({ id, record });
    }
  } catch {
    // No storage: no history.
  }
  return out.sort((a, b) => a.id - b.id);
}

/** All games as one text; each record starts at its `[Game ...]` line. */
export function exportAll(): string {
  return exportAllOf(allGames().map((e) => e.record));
}

/** Records joined as one text, a blank line between them. */
export function exportAllOf(records: string[]): string {
  return records.map((r) => r.trimEnd()).join('\n\n') + '\n';
}
