// English and French. The language follows the device until the player picks one.
const en = {
  appName: 'Faritany',
  tagline: 'The game of dots and territory, played on squared paper',
  blue: 'Blue', red: 'Red', you: 'You', computer: 'Computer', player: 'Player {0}',
  computerLevel: 'Computer · level {0}',
  // Home
  continueGame: 'Continue the game', continueSub: '{0} · move {1}', newGame: 'New game',
  howTo: 'How to play', learn: 'Learn', settings: 'Settings',
  // Status
  toPlay: '{0} to play', yourTurn: 'Your turn', thinking: '{0} is thinking',
  wins: '{0} wins', youWin: 'You win', computerWins: 'The computer wins', draw: 'Draw',
  tapAgain: 'Tap the same point again to place your dot',
  wantsStop: '{0} wants to stop. {1}: press Stop to agree, or play on',
  compAgrees: 'The computer agrees to stop.',
  compRefuses: 'The computer plays on: it thinks the result can still change.',
  compProposes: 'The computer proposes to stop. Press Stop to agree, or play on.',
  playsAgain: '{0} captured and plays again',
  engineFailed: 'The computer could not move. Try Undo, or start a new game.',
  // Tools
  undo: 'Undo', back: 'Previous move', forward: 'Next move', first: 'Start of the game', last: 'Current position',
  prevCapture: 'Previous capture (Shift+←)', nextCapture: 'Next capture (Shift+→)',
  stop: 'Stop', fit: 'Whole page', zoomIn: 'Zoom in', zoomOut: 'Zoom out', record: 'Game record',
  home: 'Home', review: 'Review', hint: 'Hint',
  hintLooking: 'Looking for a good move…', hintShown: 'Suggested move: {0} (column-row)',
  hintFailed: 'No suggestion could be found.',
  reviewing: 'Move {0} of {1}', playFromHere: 'Play on from here', backToGame: 'Back to the game',
  boardLabel: 'Faritany board',
  // New game
  opponent: 'Opponent', vsComputer: 'Computer', vsHuman: 'Two players, one device',
  youPlay: 'You play', bluePlays: 'Blue (moves first)', redPlays: 'Red',
  kdCredit: 'The KataGoDots opponent: neural net and code by Ivan Kochurkin, nikitos4683 and David J. Wu (KataGo), MIT licence.',
  kdLabel: 'KataGoDots · {0} s',
  kdLoading: 'Loading KataGoDots… {0}%',
  engine: 'Computer engine', engineFaritany: 'Faritany', engineFaritanyHelp: 'Our own engine, in seven levels.',
  engineKd: 'KataGoDots', engineKdHelp: 'A neural network trained by self-play, by Ivan Kochurkin and nikitos4683 on KataGo (MIT licence). The first time it downloads 36 MB; after that it works offline.',
  kdTime: 'Thinking time per move', kdSeconds: '{0} seconds', kdSlow: 'On a slow phone a longer time gives a better move; a shorter one answers sooner.',
  level: 'Level', levelN: 'Level {0}', weaker: 'Beginner', stronger: 'Strongest',
  levelBudget: 'Thinks with {0} random games per move.',
  knowsAlways: 'Sees captures and blocks one move ahead, and avoids walking into traps.',
  know1: 'Nothing more: it does not prepare its own threats.',
  know2: 'Also makes its own capture threats (roa andro). It does not see n’aiza n’aiza or mampisafidy coming.',
  know3: 'As level 2, thinking more than three times as long.',
  know4: 'Also sees n’aiza n’aiza and mampisafidy one move before they form, its own and yours, and prevents yours.',
  know5: 'Also reads such captures two preparing moves ahead, when each of those moves threatens a capture at once; catches a runner along its wall with a cap or a jump of one point; does not break in where it would be caught.',
  know6: 'As level 5, reading longer and jumping up to two points ahead.',
  know7: 'Reads three such preparing moves ahead and jumps up to three points ahead. The slowest.',
  board: 'Board', small: 'Small', medium: 'Medium', large: 'Exercise-book page',
  points: '{0} × {1} points',
  start: 'Start', empty: 'Empty page', cross: 'Four dots crossed in the centre',
  after: 'After a capture', alternate: 'Turns alternate', again: 'The capturer plays again',
  discard: 'Starting a new game ends the current one.', cancel: 'Cancel', begin: 'Start',
  // Settings
  theme: 'Theme', themeSystem: 'As the device', themeLight: 'Light', themeDark: 'Dark',
  coords: 'Coordinates', coordsHelp: 'Numbers along the edges of the page',
  lastMove: 'Mark the last move', lastMoveHelp: 'A ring around the newest dot',
  sound: 'Sound', soundHelp: 'A tap for each dot, a chime for a capture',
  confirmTap: 'Confirm each dot', confirmHelp: 'Tap a point twice to place a dot',
  confirmAuto: 'On small squares', confirmAlways: 'Always', confirmNever: 'Never',
  language: 'Language', version: 'Version {0}', versionBuild: 'Version {0} · build {1}', close: 'Close',
  updateReady: 'A new version is available.', update: 'Update', later: 'Later',
  newVersion: 'New version {0} available', download: 'Download', androidApp: 'Android app',
  newVersionSize: 'New version {0} available ({1})', downloading: 'Downloading… {0}%', downloadingPlain: 'Downloading…',
  allowInstall: 'Allow Faritany to install updates, then tap Update again.',
  installing: 'Android is installing the new version.', updateFailed: 'The update failed. Check the connection and try again.',
  // Record
  recordHelp: 'Copy or save this game, or paste or open a record to load it. A move is column-row, counted from 1 at the top left; B and R say who plays.',
  history: 'All my games', historyCount: '{0} on this device.', game1: '1 game', gameN: '{0} games',
  historyHelp: 'Every game you play here is kept in this app. Export them all to one file to send or keep.',
  exportAll: 'Export all games', copyAll: 'Copy all games', copyFailed: 'Not copied',
  copy: 'Copy', copied: 'Copied', saveFile: 'Save file', openFile: 'Open file', load: 'Load this game',
  recBoard: 'Unknown board size: {0}', recMove: 'Not a legal move here: {0}', recTurn: 'Not this player’s turn: {0}',
  loadedGame: 'Game loaded: {0} moves. Review it, or play on from any move.',
  // Result
  gameOver: 'Game over', finalScore: 'Blue {0} · Red {1}', heldDots: 'Each player’s score is the number of enemy dots held.',
  playAgain: 'Play again', reviewGame: 'Review the game',
  // Confirm
  confirmPlayFrom: 'Play on from move {0}? The later moves are removed.', ok: 'OK',
  // Learn
  learnHowTo: 'How to play', learnLessons: 'Learn', backHome: 'Back',
};

export type Key = keyof typeof en;

const fr: Record<Key, string> = {
  appName: 'Faritany',
  tagline: 'Le jeu des points et des territoires, sur papier quadrillé',
  blue: 'Bleu', red: 'Rouge', you: 'Vous', computer: 'Ordinateur', player: 'Joueur {0}',
  computerLevel: 'Ordinateur · niveau {0}',
  continueGame: 'Reprendre la partie', continueSub: '{0} · coup {1}', newGame: 'Nouvelle partie',
  howTo: 'Comment jouer', learn: 'Apprendre', settings: 'Réglages',
  toPlay: '{0} joue', yourTurn: 'À vous de jouer', thinking: '{0} réfléchit',
  wins: '{0} gagne', youWin: 'Vous gagnez', computerWins: 'L’ordinateur gagne', draw: 'Match nul',
  tapAgain: 'Touchez encore le même point pour poser votre point',
  wantsStop: '{0} propose d’arrêter. {1} : appuyez sur Arrêter pour accepter, ou continuez à jouer',
  compAgrees: 'L’ordinateur accepte d’arrêter.',
  compRefuses: 'L’ordinateur continue : il pense que le résultat peut encore changer.',
  compProposes: 'L’ordinateur propose d’arrêter. Appuyez sur Arrêter pour accepter, ou continuez à jouer.',
  playsAgain: '{0} a capturé et rejoue',
  engineFailed: 'L’ordinateur n’a pas pu jouer. Essayez Reprendre, ou une nouvelle partie.',
  undo: 'Reprendre', back: 'Coup précédent', forward: 'Coup suivant', first: 'Début de la partie', last: 'Position actuelle',
  prevCapture: 'Capture précédente (Maj+←)', nextCapture: 'Capture suivante (Maj+→)',
  stop: 'Arrêter', fit: 'Page entière', zoomIn: 'Agrandir', zoomOut: 'Réduire', record: 'Feuille de partie',
  home: 'Accueil', review: 'Revoir', hint: 'Indice',
  hintLooking: 'Recherche d’un bon coup…', hintShown: 'Coup suggéré : {0} (colonne-ligne)',
  hintFailed: 'Aucune suggestion trouvée.',
  reviewing: 'Coup {0} sur {1}', playFromHere: 'Continuer d’ici', backToGame: 'Retour à la partie',
  boardLabel: 'Plateau de Faritany',
  opponent: 'Adversaire', vsComputer: 'Ordinateur', vsHuman: 'Deux joueurs, un appareil',
  youPlay: 'Vous jouez', bluePlays: 'Bleu (commence)', redPlays: 'Rouge',
  kdCredit: 'L’adversaire KataGoDots : réseau de neurones et code d’Ivan Kochurkin, nikitos4683 et David J. Wu (KataGo), licence MIT.',
  kdLabel: 'KataGoDots · {0} s',
  kdLoading: 'Chargement de KataGoDots… {0} %',
  engine: 'Moteur de l’ordinateur', engineFaritany: 'Faritany', engineFaritanyHelp: 'Notre propre moteur, en sept niveaux.',
  engineKd: 'KataGoDots', engineKdHelp: 'Un réseau de neurones entraîné par auto-jeu, par Ivan Kochurkin et nikitos4683 à partir de KataGo (licence MIT). La première fois, il télécharge 36 Mo ; ensuite il marche hors ligne.',
  kdTime: 'Temps de réflexion par coup', kdSeconds: '{0} secondes', kdSlow: 'Sur un téléphone lent, un temps plus long donne un meilleur coup ; un temps plus court répond plus vite.',
  level: 'Niveau', levelN: 'Niveau {0}', weaker: 'Débutant', stronger: 'Le plus fort',
  levelBudget: 'Réfléchit avec {0} parties au hasard par coup.',
  knowsAlways: 'Voit les captures et les parades à un coup, et évite d’entrer dans les pièges.',
  know1: 'Rien de plus : il ne prépare pas ses propres menaces.',
  know2: 'Fait aussi ses propres menaces de capture (roa andro). Ne voit pas venir les n’aiza n’aiza ni les mampisafidy.',
  know3: 'Comme le niveau 2, en réfléchissant plus de trois fois plus longtemps.',
  know4: 'Voit aussi les n’aiza n’aiza et les mampisafidy un coup avant qu’ils se forment, les siens et les vôtres, et empêche les vôtres.',
  know5: 'Lit aussi ces captures deux coups de préparation à l’avance, quand chacun menace aussitôt une capture ; arrête un fuyard le long de son mur en le coiffant ou par un saut d’un point ; n’entre pas là où il serait pris.',
  know6: 'Comme le niveau 5, en lisant plus loin et en sautant jusqu’à deux points en avant.',
  know7: 'Lit trois de ces coups de préparation à l’avance et saute jusqu’à trois points en avant. Le plus lent.',
  board: 'Plateau', small: 'Petit', medium: 'Moyen', large: 'Page de cahier',
  points: '{0} × {1} points',
  start: 'Départ', empty: 'Page vide', cross: 'Quatre points croisés au centre',
  after: 'Après une capture', alternate: 'Chacun son tour', again: 'Celui qui capture rejoue',
  discard: 'Commencer une nouvelle partie termine la partie en cours.', cancel: 'Annuler', begin: 'Commencer',
  theme: 'Thème', themeSystem: 'Comme l’appareil', themeLight: 'Clair', themeDark: 'Sombre',
  coords: 'Coordonnées', coordsHelp: 'Des numéros le long des bords de la page',
  lastMove: 'Marquer le dernier coup', lastMoveHelp: 'Un cercle autour du dernier point',
  sound: 'Son', soundHelp: 'Un petit bruit à chaque point, un carillon à chaque capture',
  confirmTap: 'Confirmer chaque point', confirmHelp: 'Toucher deux fois un point pour le poser',
  confirmAuto: 'Sur les petits carreaux', confirmAlways: 'Toujours', confirmNever: 'Jamais',
  language: 'Langue', version: 'Version {0}', versionBuild: 'Version {0} · build {1}', close: 'Fermer',
  updateReady: 'Une nouvelle version est disponible.', update: 'Mettre à jour', later: 'Plus tard',
  newVersion: 'Nouvelle version {0} disponible', download: 'Télécharger', androidApp: 'Application Android',
  newVersionSize: 'Nouvelle version {0} disponible ({1})', downloading: 'Téléchargement… {0} %', downloadingPlain: 'Téléchargement…',
  allowInstall: 'Autorisez Faritany à installer ses mises à jour, puis touchez à nouveau Mettre à jour.',
  installing: 'Android installe la nouvelle version.', updateFailed: 'La mise à jour a échoué. Vérifiez la connexion et réessayez.',
  recordHelp: 'Copiez ou enregistrez cette partie, ou collez ou ouvrez une feuille de partie pour la charger. Un coup s’écrit colonne-ligne, en comptant à partir de 1 en haut à gauche ; B (bleu) et R (rouge) disent qui joue.',
  history: 'Toutes mes parties', historyCount: '{0} sur cet appareil.', game1: '1 partie', gameN: '{0} parties',
  historyHelp: 'Chaque partie jouée ici est gardée dans l’application. Exportez-les toutes dans un seul fichier à envoyer ou à conserver.',
  exportAll: 'Exporter toutes les parties', copyAll: 'Copier toutes les parties', copyFailed: 'Non copié',
  copy: 'Copier', copied: 'Copié', saveFile: 'Enregistrer', openFile: 'Ouvrir un fichier', load: 'Charger cette partie',
  recBoard: 'Taille de plateau inconnue : {0}', recMove: 'Coup impossible ici : {0}', recTurn: 'Ce n’est pas à ce joueur de jouer : {0}',
  loadedGame: 'Partie chargée : {0} coups. Revoyez-la, ou continuez à partir de n’importe quel coup.',
  gameOver: 'Partie terminée', finalScore: 'Bleu {0} · Rouge {1}', heldDots: 'Le score de chacun est le nombre de points adverses qu’il tient.',
  playAgain: 'Rejouer', reviewGame: 'Revoir la partie',
  confirmPlayFrom: 'Continuer à partir du coup {0} ? Les coups suivants sont effacés.', ok: 'OK',
  learnHowTo: 'Comment jouer', learnLessons: 'Apprendre', backHome: 'Retour',
};

const TEXT = { en, fr };
export type Lang = keyof typeof TEXT;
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

/** Every key exists in both languages (checked by the type of `fr`); for tests. */
export const LANGS: Record<Lang, Record<Key, string>> = TEXT;

/** Fill every element marked with data-t (text), data-label (accessible name and tooltip). */
export function translatePage(root: ParentNode = document): void {
  document.documentElement.lang = lang;
  for (const el of root.querySelectorAll<HTMLElement>('[data-t]')) el.textContent = t(el.dataset.t as Key);
  for (const el of root.querySelectorAll<HTMLElement>('[data-label]')) {
    const text = t(el.dataset.label as Key);
    el.setAttribute('aria-label', text);
    el.title = text;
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
