// English and French. The language follows the device until the player picks one.
const TEXT = {
  en: {
    blue: 'Blue', red: 'Red', toPlay: '{0} to play', wins: '{0} wins', draw: 'Draw',
    tapAgain: 'Tap again to place the dot', wantsStop: '{0} wants to stop. {1}: press Stop to agree, or play on',
    reviewing: 'Move {0} of {1}', back: 'Previous move', forward: 'Next move',
    undo: 'Undo', stop: 'Stop', fit: 'Whole page', newGame: 'New game', board: 'Board',
    small: 'Small (13 × 13)', medium: 'Medium (20 × 24)', large: 'Exercise-book page (32 × 39)',
    start: 'Start', empty: 'Empty page', cross: 'Four dots crossed in the centre',
    after: 'After a capture', alternate: 'Turns alternate', again: 'The capturer plays again',
    discard: 'Starting a new game discards the current one.', cancel: 'Cancel', begin: 'Start',
    language: 'Language', updateReady: 'A new version is available.', update: 'Update', later: 'Later',
    version: 'Version {0}', boardLabel: 'Faritany board',
  },
  fr: {
    blue: 'Bleu', red: 'Rouge', toPlay: '{0} joue', wins: '{0} gagne', draw: 'Match nul',
    tapAgain: 'Touchez encore pour poser le point',
    wantsStop: '{0} propose d’arrêter. {1} : appuyez sur Arrêter pour accepter, ou continuez à jouer',
    reviewing: 'Coup {0} sur {1}', back: 'Coup précédent', forward: 'Coup suivant',
    undo: 'Reprendre', stop: 'Arrêter', fit: 'Page entière', newGame: 'Nouvelle partie', board: 'Plateau',
    small: 'Petit (13 × 13)', medium: 'Moyen (20 × 24)', large: 'Page de cahier (32 × 39)',
    start: 'Départ', empty: 'Page vide', cross: 'Quatre points croisés au centre',
    after: 'Après une capture', alternate: 'Chacun son tour', again: 'Celui qui capture rejoue',
    discard: 'Commencer une nouvelle partie efface la partie en cours.', cancel: 'Annuler', begin: 'Commencer',
    language: 'Langue', updateReady: 'Une nouvelle version est disponible.', update: 'Mettre à jour', later: 'Plus tard',
    version: 'Version {0}', boardLabel: 'Plateau de Faritany',
  },
};

export type Lang = keyof typeof TEXT;
export type Key = keyof (typeof TEXT)['en'];
const STORE = 'faritany.lang';

function initial(): Lang {
  try {
    const saved = localStorage.getItem(STORE);
    if (saved === 'en' || saved === 'fr') return saved;
  } catch {
    // Storage may be unavailable.
  }
  return navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

export let lang: Lang = initial();

export function t(key: Key, ...values: (string | number)[]): string {
  return TEXT[lang][key].replace(/\{(\d)\}/g, (_, k) => String(values[Number(k)]));
}

/** Fill every element marked with data-t (text) or data-label (accessible name). */
export function translatePage(): void {
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) el.textContent = t(el.dataset.t as Key);
  for (const el of document.querySelectorAll<HTMLElement>('[data-label]')) {
    el.setAttribute('aria-label', t(el.dataset.label as Key));
  }
}

export function setLang(next: Lang): void {
  lang = next;
  try {
    localStorage.setItem(STORE, next);
  } catch {
    // The choice then lasts until the page is closed.
  }
  translatePage();
}
