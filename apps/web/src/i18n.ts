// English and French. The language follows the device until the player picks one.
const en = {
  appName: 'Faritany',
  tagline: 'The game of dots and territory, played on squared paper',
  blue: 'Blue', red: 'Red', you: 'You', computer: 'Computer', player: 'Player {0}',
  computerLevel: 'Computer · level {0}',
  // Home
  continueGame: 'Continue the game', continueSub: '{0} · move {1}', newGame: 'New game', newShort: 'New',
  howTo: 'How to play', learn: 'Learn', settings: 'Settings',
  // Status
  toPlay: '{0} to play', yourTurn: 'Your turn', thinking: '{0} is thinking',
  wins: '{0} wins', youWin: 'You win', computerWins: 'The computer wins', draw: 'Draw',
  tapAgain: 'Tap the same point again to place your dot',
  wantsStop: '{0} wants to stop. {1}: press Stop to agree, or play on',
  compAgrees: 'The computer agrees to stop.',
  compRefuses: 'The computer plays on: it thinks the result can still change. To end the game anyway, press Stop and resign.',
  compProposes: 'The computer proposes to stop. Press Stop to agree, or play on.',
  playsAgain: '{0} captured and plays again',
  engineFailed: 'The computer could not move. Try Undo, or start a new game.',
  // Tools
  undo: 'Undo', back: 'Previous move', forward: 'Next move', first: 'Start of the game', last: 'Current position',
  prevCapture: 'Previous capture (Shift+←)', nextCapture: 'Next capture (Shift+→)',
  stop: 'Stop', fit: 'Whole page', zoomIn: 'Zoom in', zoomOut: 'Zoom out', record: 'Game record',
  home: 'Home', menu: 'Menu', review: 'Review', hint: 'Hint',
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
  customSize: 'Your size', sizeAcross: 'Points across', sizeDown: 'Points down',
  sizeHelp: 'From {0} to {1} points each way. On a big board, zoom in to place your dots.',
  kdTooBig: 'KataGoDots plays boards of at most {0} × {0} points. Choose a smaller board, or the Faritany engine.',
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
  groupUpdates: 'Updates', checkUpdates: 'Check for updates', checking: 'Checking…', updateTo: 'Update to {0}',
  installed: 'Faritany {0} on this phone', upToDate: 'This is the newest version.', newerFound: 'Version {0} is out.',
  checkFailed: 'GitHub could not be reached. Check the connection and try again.', updatesWeb: 'This page updates itself when a new version is published.',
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

  // Ending a game
  endHead: 'End the game?', askStop: 'Ask to stop', askComputerStop: 'Ask the computer to stop',
  endTextComputer: 'Asking to stop counts the dots as they are, if the computer agrees. Resigning ends the game at once: the computer wins.',
  endTextLocal: '{0}: asking to stop counts the dots as they are, if {1} agrees. Resigning ends the game at once: {1} wins.',
  resign: 'Resign', keepPlaying: 'Keep playing', resignedNote: '{0} resigned.',
  // Saving and sharing
  share: 'Share', shareAll: 'Share all games', shareTitle: 'Faritany game record', shareFailed: 'Not shared',
  saved: 'Saved', saveFailed: 'Not saved',
  pickGame: 'This text holds {0} games. Pick the one to load:', nMoves: '{0} moves', unfinished: 'unfinished',
  // Display
  display: 'Display', groupBoard: 'Board', groupScreen: 'Screen', groupPlay: 'Playing', fullscreen: 'Full screen', fullscreenHelp: 'Hide the phone’s status and navigation bars',
  keepAwake: 'Keep the screen on', keepAwakeHelp: 'While a game is shown',
  turnBoard: 'Turn the board to fit the screen', turnBoardHelp: 'A long page lies across a wide screen; moves keep their numbers',
  moveNumbers: 'Move numbers', numbersOff: 'None', numbersRecent: 'Last 10', numbersAll: 'All',
  recBoard: 'Unknown board size: {0}', recMove: 'Not a legal move here: {0}', recTurn: 'Not this player’s turn: {0}',
  loadedGame: 'Game loaded: {0} moves. Review it, or play on from any move.',
  // Result
  gameOver: 'Game over', finalScore: 'Blue {0} · Red {1}', heldDots: 'Each player’s score is the number of enemy dots held.',
  playAgain: 'Play again', reviewGame: 'Review the game',
  // Confirm
  confirmPlayFrom: 'Play on from move {0}? The later moves are removed.', ok: 'OK',
  // Learn
  learnHowTo: 'How to play', learnLessons: 'Learn', backHome: 'Back',
  // Two devices
  hostGame: 'Host a game', hostSub: 'Play with a second phone nearby',
  hostHelp: 'The other phone joins over the same Wi‑Fi, or over this phone’s hotspot. No internet is needed.',
  hostStart: 'Show the code',
  codeHead: 'Scan with the other phone',
  codeHelp: 'On the other phone, join the same Wi‑Fi or this phone’s hotspot, then scan the code with the camera. The game opens in the Faritany app if it is installed there, otherwise in the browser. Keep Faritany open on this phone while you play.',
  showCode: 'Show the code to join', netLookAgain: 'Look again',
  netNone: 'This phone is on no Wi‑Fi network. Join one, or turn on its hotspot, then press Look again.',
  netWifi: 'Wi‑Fi', netHotspot: 'Hotspot',
  hostFailed: 'Hosting could not start on this phone.',
  friendName: 'Friend', friendWins: 'Your friend wins', friendsTurn: 'Your friend’s turn',
  youAgain: 'You captured and play again', friendAgain: 'Your friend captured and plays again',
  youAskedStop: 'You asked to stop. Your friend can agree, or play on',
  friendAsksStop: 'Your friend wants to stop: press Stop to agree, or play on',
  netWaiting: 'Waiting for the other phone to join',
  netAway: 'The other phone is disconnected. Waiting for it to come back',
  netJoined: 'The other phone joined the game',
  netJoinHead: 'Joining a game', netConnecting: 'Connecting to the game…',
  netJoinHelp: 'This phone must be on the same Wi‑Fi as the hosting phone, or on its hotspot.',
  netLost: 'Connection lost. Trying again…',
  netOpening: 'Opening the Faritany app…', netOpenedApp: 'The game opened in the Faritany app.',
  netOpenApp: 'Open in the Faritany app', netInBrowser: 'Play in the browser', netToHome: 'Faritany home',
  netRejectKey: 'This code is from a game that has ended. Scan the new code on the hosting phone.',
  netRejectFull: 'Another phone is already playing in this game.',
  netRejectBad: 'This link is not complete. Scan the code again.',
  netUpdateHere: 'This game needs a newer Faritany on this phone. Update the app, or open the code in the browser.',
  netUpdateHost: 'The hosting phone needs a newer Faritany for this phone to join.',
  netReplaced: 'This game goes on elsewhere on this phone, such as in the Faritany app.',
  netEnded: 'The hosting phone ended the game.',
  confirmEndHost: 'End this game? The other phone will be disconnected.',
  confirmLeaveGuest: 'Leave this game? Scan the code again to come back.',
  confirmJoinWhileHosting: 'End the game you are hosting and join the other one?',
};

export type Key = keyof typeof en;

const fr: Record<Key, string> = {
  appName: 'Faritany',
  tagline: 'Le jeu des points et des territoires, sur papier quadrillé',
  blue: 'Bleu', red: 'Rouge', you: 'Vous', computer: 'Ordinateur', player: 'Joueur {0}',
  computerLevel: 'Ordinateur · niveau {0}',
  continueGame: 'Reprendre la partie', continueSub: '{0} · coup {1}', newGame: 'Nouvelle partie', newShort: 'Nouvelle',
  howTo: 'Comment jouer', learn: 'Apprendre', settings: 'Réglages',
  toPlay: '{0} joue', yourTurn: 'À vous de jouer', thinking: '{0} réfléchit',
  wins: '{0} gagne', youWin: 'Vous gagnez', computerWins: 'L’ordinateur gagne', draw: 'Match nul',
  tapAgain: 'Touchez encore le même point pour poser votre point',
  wantsStop: '{0} propose d’arrêter. {1} : appuyez sur Arrêter pour accepter, ou continuez à jouer',
  compAgrees: 'L’ordinateur accepte d’arrêter.',
  compRefuses: 'L’ordinateur continue : il pense que le résultat peut encore changer. Pour finir quand même, appuyez sur Arrêter puis Abandonner.',
  compProposes: 'L’ordinateur propose d’arrêter. Appuyez sur Arrêter pour accepter, ou continuez à jouer.',
  playsAgain: '{0} a capturé et rejoue',
  engineFailed: 'L’ordinateur n’a pas pu jouer. Essayez Annuler, ou une nouvelle partie.',
  undo: 'Annuler', back: 'Coup précédent', forward: 'Coup suivant', first: 'Début de la partie', last: 'Position actuelle',
  prevCapture: 'Capture précédente (Maj+←)', nextCapture: 'Capture suivante (Maj+→)',
  stop: 'Arrêter', fit: 'Page entière', zoomIn: 'Agrandir', zoomOut: 'Réduire', record: 'Feuille de partie',
  home: 'Accueil', menu: 'Menu', review: 'Revoir', hint: 'Indice',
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
  level: 'Niveau', levelN: 'Niv. {0}', weaker: 'Débutant', stronger: 'Le plus fort',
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
  customSize: 'Sur mesure', sizeAcross: 'Points en largeur', sizeDown: 'Points en hauteur',
  sizeHelp: 'De {0} à {1} points dans chaque sens. Sur un grand plateau, zoomez pour poser vos points.',
  kdTooBig: 'KataGoDots joue sur des plateaux de {0} × {0} points au plus. Choisissez un plateau plus petit, ou le moteur Faritany.',
  points: '{0} × {1} points',
  start: 'Départ', empty: 'Page vide', cross: 'Quatre points croisés au centre',
  after: 'Après une capture', alternate: 'Chacun son tour', again: 'Celui qui capture rejoue',
  discard: 'Commencer une nouvelle partie termine la partie en cours.', cancel: 'Annuler', begin: 'Commencer',
  theme: 'Thème', themeSystem: 'Comme l’appareil', themeLight: 'Clair', themeDark: 'Sombre',
  coords: 'Coordonnées', coordsHelp: 'Des numéros le long des bords de la page',
  lastMove: 'Marquer le dernier coup', lastMoveHelp: 'Un cercle autour du dernier point',
  sound: 'Son', soundHelp: 'Un petit bruit à chaque point, un carillon à chaque capture',
  confirmTap: 'Confirmer chaque point', confirmHelp: 'Toucher deux fois un point pour le poser',
  confirmAuto: 'Petits carreaux', confirmAlways: 'Toujours', confirmNever: 'Jamais',
  language: 'Langue', version: 'Version {0}', versionBuild: 'Version {0} · build {1}', close: 'Fermer',
  updateReady: 'Une nouvelle version est disponible.', update: 'Mettre à jour', later: 'Plus tard',
  groupUpdates: 'Mises à jour', checkUpdates: 'Rechercher une mise à jour', checking: 'Recherche…', updateTo: 'Mettre à jour vers {0}',
  installed: 'Faritany {0} sur ce téléphone', upToDate: 'C’est la version la plus récente.', newerFound: 'La version {0} est sortie.',
  checkFailed: 'GitHub n’a pas pu être joint. Vérifiez la connexion et réessayez.', updatesWeb: 'Cette page se met à jour toute seule quand une nouvelle version sort.',
  newVersion: 'Nouvelle version {0} disponible', download: 'Télécharger', androidApp: 'Application Android',
  newVersionSize: 'Nouvelle version {0} disponible ({1})', downloading: 'Téléchargement… {0} %', downloadingPlain: 'Téléchargement…',
  allowInstall: 'Autorisez Faritany à installer ses mises à jour, puis touchez à nouveau Mettre à jour.',
  installing: 'Android installe la nouvelle version.', updateFailed: 'La mise à jour a échoué. Vérifiez la connexion et réessayez.',
  recordHelp: 'Copiez ou enregistrez cette partie, ou collez ou ouvrez une feuille de partie pour la charger. Un coup s’écrit colonne-ligne, en comptant à partir de 1 en haut à gauche ; B (bleu) et R (rouge) disent qui joue.',
  history: 'Toutes mes parties', historyCount: '{0} sur cet appareil.', game1: '1 partie', gameN: '{0} parties',
  historyHelp: 'Chaque partie jouée ici est gardée dans l’application. Exportez-les toutes dans un seul fichier à envoyer ou à conserver.',
  exportAll: 'Exporter toutes les parties', copyAll: 'Copier toutes les parties', copyFailed: 'Non copié',
  copy: 'Copier', copied: 'Copié', saveFile: 'Enregistrer', openFile: 'Ouvrir un fichier', load: 'Charger cette partie',

  endHead: 'Terminer la partie ?', askStop: 'Proposer d’arrêter', askComputerStop: 'Proposer à l’ordinateur d’arrêter',
  endTextComputer: 'Proposer d’arrêter compte les points tels qu’ils sont, si l’ordinateur accepte. Abandonner termine la partie tout de suite : l’ordinateur gagne.',
  endTextLocal: '{0} : proposer d’arrêter compte les points tels qu’ils sont, si {1} accepte. Abandonner termine la partie tout de suite : {1} gagne.',
  resign: 'Abandonner', keepPlaying: 'Continuer', resignedNote: '{0} a abandonné.',
  share: 'Partager', shareAll: 'Partager toutes les parties', shareTitle: 'Feuille de partie Faritany', shareFailed: 'Non partagé',
  saved: 'Enregistré', saveFailed: 'Non enregistré',
  pickGame: 'Ce texte contient {0} parties. Choisissez celle à charger :', nMoves: '{0} coups', unfinished: 'non terminée',
  display: 'Affichage', groupBoard: 'Plateau', groupScreen: 'Écran', groupPlay: 'Jeu', fullscreen: 'Plein écran', fullscreenHelp: 'Masquer les barres d’état et de navigation du téléphone',
  keepAwake: 'Garder l’écran allumé', keepAwakeHelp: 'Pendant qu’une partie est affichée',
  turnBoard: 'Tourner le plateau selon l’écran', turnBoardHelp: 'Une page longue se couche sur un écran large ; les coups gardent leurs numéros',
  moveNumbers: 'Numéros des coups', numbersOff: 'Aucun', numbersRecent: 'Les 10 derniers', numbersAll: 'Tous',
  recBoard: 'Taille de plateau inconnue : {0}', recMove: 'Coup impossible ici : {0}', recTurn: 'Ce n’est pas à ce joueur de jouer : {0}',
  loadedGame: 'Partie chargée : {0} coups. Revoyez-la, ou continuez à partir de n’importe quel coup.',
  gameOver: 'Partie terminée', finalScore: 'Bleu {0} · Rouge {1}', heldDots: 'Le score de chacun est le nombre de points adverses qu’il tient.',
  playAgain: 'Rejouer', reviewGame: 'Revoir la partie',
  confirmPlayFrom: 'Continuer à partir du coup {0} ? Les coups suivants sont effacés.', ok: 'OK',
  learnHowTo: 'Comment jouer', learnLessons: 'Apprendre', backHome: 'Retour',
  // Deux appareils
  hostGame: 'Héberger une partie', hostSub: 'Jouer avec un second téléphone à côté',
  hostHelp: 'L’autre téléphone se connecte au même Wi‑Fi, ou au point d’accès de ce téléphone. Internet n’est pas nécessaire.',
  hostStart: 'Afficher le code',
  codeHead: 'Scannez avec l’autre téléphone',
  codeHelp: 'Sur l’autre téléphone, connectez-vous au même Wi‑Fi ou au point d’accès de ce téléphone, puis scannez le code avec l’appareil photo. La partie s’ouvre dans l’application Faritany si elle y est installée, sinon dans le navigateur. Gardez Faritany ouvert sur ce téléphone pendant la partie.',
  showCode: 'Afficher le code pour rejoindre', netLookAgain: 'Réessayer',
  netNone: 'Ce téléphone n’est connecté à aucun Wi‑Fi. Connectez-le, ou activez son point d’accès, puis appuyez sur Réessayer.',
  netWifi: 'Wi‑Fi', netHotspot: 'Point d’accès',
  hostFailed: 'Impossible d’héberger une partie sur ce téléphone.',
  friendName: 'Adversaire', friendWins: 'Votre adversaire gagne', friendsTurn: 'Au tour de votre adversaire',
  youAgain: 'Vous avez capturé et rejouez', friendAgain: 'Votre adversaire a capturé et rejoue',
  youAskedStop: 'Vous proposez d’arrêter. Votre adversaire peut accepter, ou continuer',
  friendAsksStop: 'Votre adversaire propose d’arrêter : appuyez sur Arrêter pour accepter, ou continuez à jouer',
  netWaiting: 'En attente de l’autre téléphone',
  netAway: 'L’autre téléphone est déconnecté. En attente de son retour',
  netJoined: 'L’autre téléphone a rejoint la partie',
  netJoinHead: 'Rejoindre une partie', netConnecting: 'Connexion à la partie…',
  netJoinHelp: 'Ce téléphone doit être sur le même Wi‑Fi que le téléphone qui héberge, ou sur son point d’accès.',
  netLost: 'Connexion perdue. Nouvel essai…',
  netOpening: 'Ouverture de l’application Faritany…', netOpenedApp: 'La partie s’est ouverte dans l’application Faritany.',
  netOpenApp: 'Ouvrir dans l’application Faritany', netInBrowser: 'Jouer dans le navigateur', netToHome: 'Accueil de Faritany',
  netRejectKey: 'Ce code vient d’une partie terminée. Scannez le nouveau code sur le téléphone qui héberge.',
  netRejectFull: 'Un autre téléphone joue déjà dans cette partie.',
  netRejectBad: 'Ce lien est incomplet. Scannez le code à nouveau.',
  netUpdateHere: 'Cette partie demande une version plus récente de Faritany sur ce téléphone. Mettez l’application à jour, ou ouvrez le code dans le navigateur.',
  netUpdateHost: 'Le téléphone qui héberge doit avoir une version plus récente de Faritany pour que ce téléphone rejoigne la partie.',
  netReplaced: 'Cette partie continue ailleurs sur ce téléphone, par exemple dans l’application Faritany.',
  netEnded: 'Le téléphone qui héberge a terminé la partie.',
  confirmEndHost: 'Terminer cette partie ? L’autre téléphone sera déconnecté.',
  confirmLeaveGuest: 'Quitter cette partie ? Scannez le code à nouveau pour revenir.',
  confirmJoinWhileHosting: 'Terminer la partie que vous hébergez et rejoindre l’autre ?',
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
