// Display and sound preferences, kept on this device apart from the game.
export interface Prefs {
  theme: 'system' | 'light' | 'dark';
  coords: boolean;
  lastMove: boolean;
  sound: boolean;
  /** Ask for a second tap before placing a dot: on small squares only, always, or never. */
  confirm: 'auto' | 'always' | 'never';
  /** Numbers on the dots: none, the last ten moves, or every move. */
  numbers: 'off' | 'recent' | 'all';
  /** Turn the board a quarter when that shows it larger (a long page on a wide screen). */
  turn: boolean;
  /** Hide the phone's status and navigation bars (or the browser's, in a browser). */
  fullscreen: boolean;
  /** Keep the screen on while a game is shown. */
  awake: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  theme: 'system', coords: false, lastMove: true, sound: true, confirm: 'auto', numbers: 'off', turn: true, fullscreen: false, awake: true,
};

const KEY = 'faritany.prefs';

export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<Prefs>) };
  } catch {
    // Storage unavailable or broken: defaults.
  }
  return { ...DEFAULT_PREFS };
}

export function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Storage unavailable: the choice lasts until the page is closed.
  }
}

const BAR = { light: '#ece7da', dark: '#161b26' };

export function applyTheme(p: Prefs): void {
  const root = document.documentElement;
  if (p.theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = p.theme;
  const dark = p.theme === 'dark' || (p.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!.content = dark ? BAR.dark : BAR.light;
}
