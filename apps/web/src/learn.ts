// "How to play" (from docs/rules.md) and "Learn" (from docs/lessons): text in
// English and French, with small boards drawn by the game's own renderer.
import { type Game, newGame, play } from '@faritany/rules';
import { lang } from './i18n';
import { View } from './view';

/** A small position: rows of '.', 'x' (Blue), 'o' (Red); then moves; marked points. */
export interface Diagram {
  rows: string[];
  turn?: 1 | 2;
  start?: 'cross';
  /** Moves played after the set-up, as [x, y]. */
  moves?: [number, number][];
  /** Points to circle, as [x, y]: where the player to move would capture. */
  marks?: [number, number][];
}

export function diagramGame(d: Diagram): Game {
  const width = d.rows[0].length;
  const height = d.rows.length;
  let g = newGame({ width, height, start: d.start ?? 'empty' });
  d.rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === 'x') g.dots[y * width + x] = 1;
    if (c === 'o') g.dots[y * width + x] = 2;
  }));
  g = { ...g, turn: d.turn ?? 1 };
  for (const [x, y] of d.moves ?? []) g = play(g, y * width + x);
  return g;
}

interface Section {
  title: string;
  text: string[];
  diagrams?: { d: Diagram; caption: string }[];
  table?: string[][];
}

type Content = { howTo: Section[]; learn: Section[] };

// Positions shared by both languages.
const CROSS: Diagram = { rows: ['......', '......', '......', '......', '......', '......'], start: 'cross' };
const WALL: Diagram = { rows: ['........', '..xx....', '.x..x...', '.x...x..', '..x.x...', '...x....', '........'] };
const CAPTURE_BEFORE: Diagram = { rows: ['.......', '...x...', '..xo...', '...x...', '.......'], marks: [[4, 2]] };
const CAPTURE_AFTER: Diagram = { rows: CAPTURE_BEFORE.rows, moves: [[4, 2]] };
const TRAP: Diagram = { rows: ['.......', '...x...', '..x.x..', '...x...', '.......'], turn: 2 };
const TRAP_AFTER: Diagram = { ...TRAP, moves: [[3, 2]] };
const NAIZA: Diagram = {
  rows: ['.......', '...x...', '..xox..', '..x.x..', '.......', '.......'],
  marks: [[3, 3], [3, 4]],
};
const MAMPISAFIDY: Diagram = {
  rows: ['.......', '..x.x..', '.xoxox.', '.......', '.......'],
  marks: [[2, 3], [4, 3]],
};

const RACE_EN = [
  ['Wall', 'At the start', 'After 1 cap', 'After 2 caps', 'After 3 caps'],
  ['3 dots', 'nothing wins', 'nothing wins', 'nothing wins', 'nothing wins'],
  ['4 dots', 'cap', 'jump 1', 'nothing wins', 'nothing wins'],
  ['5 dots', 'cap', 'jump 1', 'jump 1', 'nothing wins'],
  ['6 dots', 'cap', 'jump 1', 'jump 1 or 2', 'jump 1'],
  ['7 dots', 'cap', 'jump 1', 'jump 1 or 2', 'jump 1'],
];
const RACE_FR = [
  ['Mur', 'Au départ', 'Après 1 coiffe', 'Après 2 coiffes', 'Après 3 coiffes'],
  ['3 points', 'rien ne gagne', 'rien ne gagne', 'rien ne gagne', 'rien ne gagne'],
  ['4 points', 'coiffer', 'saut 1', 'rien ne gagne', 'rien ne gagne'],
  ['5 points', 'coiffer', 'saut 1', 'saut 1', 'rien ne gagne'],
  ['6 points', 'coiffer', 'saut 1', 'saut 1 ou 2', 'saut 1'],
  ['7 points', 'coiffer', 'saut 1', 'saut 1 ou 2', 'saut 1'],
];

export const CONTENT: Record<'en' | 'fr', Content> = {
  en: {
    howTo: [
      {
        title: 'The page and the dots',
        text: [
          'Faritany ("territory") is played on squared paper by two players, Blue and Red. Blue plays first.',
          'A turn places one dot on a free crossing of the grid. Dots never move.',
          'The page starts empty or, by agreement, with four dots crossed in the centre, two of each colour.',
        ],
        diagrams: [{ d: CROSS, caption: 'The crossed start.' }],
      },
      {
        title: 'Walls',
        text: [
          'Dots of one colour that are neighbours in any of the 8 directions, straight or diagonal, are linked. A closed chain of linked dots is a wall.',
        ],
        diagrams: [{ d: WALL, caption: 'A closed chain of Blue dots: a wall.' }],
      },
      {
        title: 'Capture',
        text: [
          'When a wall surrounds at least one enemy dot, every enemy dot inside is captured.',
          'Nobody may play inside a captured area. Everything inside the wall is out of play, including the capturer’s own dots.',
          'A captured dot stays captured for good: even if the capturer’s walls are later surrounded, that dot still counts for the player who captured it.',
        ],
        diagrams: [
          { d: CAPTURE_BEFORE, caption: 'Blue to play: the circled point closes the wall.' },
          { d: CAPTURE_AFTER, caption: 'The Red dot is captured.' },
        ],
      },
      {
        title: 'Traps',
        text: [
          'A loop around only empty points or friendly dots captures nothing and stays open: a trap.',
          'If the opponent later plays inside, that dot is captured, unless the same move captures a wall dot of the trap.',
          'A loop that lies outside a captured area stays a trap even if it shares a wall dot, or a stretch of wall, with that area: the capture does not spread to it.',
        ],
        diagrams: [
          { d: TRAP, caption: 'A Blue loop around an empty point.' },
          { d: TRAP_AFTER, caption: 'Red plays inside and is captured.' },
        ],
      },
      {
        title: 'Turns',
        text: [
          'By default turns alternate. With the option “the capturer plays again”, a move that captures earns another move. Choose it in New game.',
        ],
      },
      {
        title: 'End and score',
        text: [
          'The game ends when no free point is left, or when both players agree to stop: one presses Stop, then the other presses Stop to agree. Players keep filling even when only points inside traps are left.',
          'A player may also resign at any time (Stop, then Resign): the game ends and the other player wins.',
          'The player holding more enemy dots wins; equal numbers are a draw.',
          'Boards: small 13 × 13, medium 20 × 24 (the usual one), exercise-book page 32 × 39 points.',
        ],
      },
      {
        title: 'On this device',
        text: [
          'Tap a crossing to place a dot. On small squares the app asks for a second tap on the same point (Settings can change this).',
          'Pinch or use the + and − buttons to zoom, drag to move the page, and “Whole page” to see it all.',
          'Against the computer, choose your colour and a level from 1 to 7. Undo takes back your last move and the computer’s answer.',
        ],
      },
    ],
    learn: [
      {
        title: 'Words of the game',
        text: [
          'A working glossary, from the explanations of the project’s owner.',
          'n’aiza n’aiza: the same dots can be closed at several points.',
          'mampisafidy: different dots are threatened, and the opponent must choose which to save.',
          'andro (iray andro, roa andro, telo andro…): the number of your own moves left before the capture, the capturing move included.',
          'The jump ahead (no standard Malagasy name): playing beyond the opponent’s next point, to net runners along a wall or territory in the open.',
        ],
        diagrams: [
          { d: NAIZA, caption: 'n’aiza n’aiza: Blue closes the same Red dot at either circled point. Red cannot block both.' },
          { d: MAMPISAFIDY, caption: 'mampisafidy: two different Red dots are threatened; Red must choose which to save.' },
        ],
      },
      {
        title: 'Counting andro',
        text: [
          'When two captures are being prepared and carrying out one prevents the other, compare them. If yours is roa andro and your opponent’s still telo andro, go on with yours: you get there first.',
          'With equal andro, the player whose turn it is gets there first.',
        ],
      },
      {
        title: 'Gaining time',
        text: [
          'If the opponent is ahead, you can still catch up with threats they must answer: their count stays where it is while yours goes down. (There is no special word for this.)',
        ],
      },
      {
        title: 'The race along a wall',
        text: [
          'Blue has broken in beside a straight Red wall. Red caps with the dot above, Blue steps along, and so on. At each stage, Red’s choices were tested against every nearby Blue reply with the engine’s solver.',
          'cap: directly above the runner’s head. jump 1 / 2: one or two points further along.',
          'This agrees with the owner’s rule: a wall of four or more catches the break-in, a shorter one does not. “Wins” and “nothing wins” are the solver’s judgement within its search depth, not proofs.',
        ],
        table: RACE_EN,
      },
    ],
  },
  fr: {
    howTo: [
      {
        title: 'La page et les points',
        text: [
          'Le Faritany (« territoire ») se joue sur papier quadrillé à deux joueurs, Bleu et Rouge. Bleu commence.',
          'À son tour, on pose un point sur un croisement libre du quadrillage. Les points ne bougent jamais.',
          'La page commence vide ou, si les joueurs le décident, avec quatre points croisés au centre, deux de chaque couleur.',
        ],
        diagrams: [{ d: CROSS, caption: 'Le départ croisé.' }],
      },
      {
        title: 'Les murs',
        text: [
          'Les points d’une même couleur voisins dans l’une des 8 directions, droites ou diagonales, sont reliés. Une chaîne fermée de points reliés forme un mur.',
        ],
        diagrams: [{ d: WALL, caption: 'Une chaîne fermée de points bleus : un mur.' }],
      },
      {
        title: 'La capture',
        text: [
          'Quand un mur entoure au moins un point adverse, tous les points adverses à l’intérieur sont capturés.',
          'Personne ne peut jouer dans une zone capturée. Tout ce qui est à l’intérieur du mur est hors jeu, y compris les points du joueur qui capture.',
          'Un point capturé le reste pour de bon : même si les murs de celui qui a capturé sont ensuite encerclés, ce point compte toujours pour lui.',
        ],
        diagrams: [
          { d: CAPTURE_BEFORE, caption: 'Bleu joue : le point entouré ferme le mur.' },
          { d: CAPTURE_AFTER, caption: 'Le point rouge est capturé.' },
        ],
      },
      {
        title: 'Les pièges',
        text: [
          'Une boucle qui n’entoure que des points vides ou des points amis ne capture rien et reste ouverte : c’est un piège.',
          'Si l’adversaire joue ensuite à l’intérieur, ce point est capturé, sauf si le même coup capture un point du mur du piège.',
          'Une boucle située hors d’une zone capturée reste un piège même si elle partage un point du mur, ou un tronçon de mur, avec cette zone : la capture ne s’étend pas à elle.',
        ],
        diagrams: [
          { d: TRAP, caption: 'Une boucle bleue autour d’un point vide.' },
          { d: TRAP_AFTER, caption: 'Rouge joue à l’intérieur et il est capturé.' },
        ],
      },
      {
        title: 'Les tours',
        text: [
          'Par défaut, chacun joue à son tour. Avec l’option « celui qui capture rejoue », un coup qui capture donne droit à un autre coup. Elle se choisit dans Nouvelle partie.',
        ],
      },
      {
        title: 'Fin et score',
        text: [
          'La partie se termine quand il ne reste plus de point libre, ou quand les deux joueurs sont d’accord pour arrêter : l’un appuie sur Arrêter, puis l’autre appuie sur Arrêter pour accepter. On continue à remplir même quand il ne reste que des points dans des pièges.',
          'Un joueur peut aussi abandonner à tout moment (Arrêter, puis Abandonner) : la partie se termine et l’autre joueur gagne.',
          'Le joueur qui tient le plus de points adverses gagne ; à égalité, c’est match nul.',
          'Plateaux : petit 13 × 13, moyen 20 × 24 (le plus courant), page de cahier 32 × 39 points.',
        ],
      },
      {
        title: 'Sur cet appareil',
        text: [
          'Touchez un croisement pour poser un point. Sur les petits carreaux, l’application demande de toucher une deuxième fois le même point (modifiable dans Réglages).',
          'Pincez ou utilisez les boutons + et − pour agrandir, faites glisser pour déplacer la page, et « Page entière » pour tout voir.',
          'Contre l’ordinateur, choisissez votre couleur et un niveau de 1 à 7. Reprendre annule votre dernier coup et la réponse de l’ordinateur.',
        ],
      },
    ],
    learn: [
      {
        title: 'Les mots du jeu',
        text: [
          'Un glossaire de travail, d’après les explications du responsable du projet.',
          'n’aiza n’aiza : les mêmes points peuvent être fermés à plusieurs endroits.',
          'mampisafidy : des points différents sont menacés ; l’adversaire doit choisir lesquels sauver.',
          'andro (iray andro, roa andro, telo andro…) : le nombre de vos propres coups restant avant la capture, coup de capture compris.',
          'Le saut en avant (pas de nom malgache courant) : jouer au-delà du prochain point de l’adversaire, pour enfermer un fuyard le long d’un mur ou un territoire en terrain libre.',
        ],
        diagrams: [
          { d: NAIZA, caption: 'n’aiza n’aiza : Bleu ferme le même point rouge à l’un ou l’autre des points entourés. Rouge ne peut pas parer les deux.' },
          { d: MAMPISAFIDY, caption: 'mampisafidy : deux points rouges différents sont menacés ; Rouge doit choisir lequel sauver.' },
        ],
      },
      {
        title: 'Compter les andro',
        text: [
          'Quand deux captures se préparent et que réussir l’une empêche l’autre, comparez-les. Si la vôtre est à roa andro et celle de l’adversaire encore à telo andro, continuez la vôtre : vous arrivez avant.',
          'À nombre d’andro égal, celui qui a le trait arrive le premier.',
        ],
      },
      {
        title: 'Gagner du temps',
        text: [
          'Si l’adversaire est en avance, vous pouvez le rattraper par des menaces auxquelles il doit répondre : son compte ne bouge pas pendant que le vôtre diminue. (Il n’y a pas de mot particulier pour cela.)',
        ],
      },
      {
        title: 'La course le long d’un mur',
        text: [
          'Bleu est entré à côté d’un mur rouge droit. Rouge le coiffe avec le point au-dessus, Bleu avance le long du mur, et ainsi de suite. À chaque étape, les choix de Rouge ont été essayés contre toutes les réponses bleues proches, avec le solveur du moteur.',
          'coiffer : juste au-dessus de la tête du fuyard. saut 1 / 2 : un ou deux points plus loin.',
          'Cela confirme la règle du responsable du projet : un mur de quatre points ou plus arrête l’entrée, un mur plus court non. « Gagne » et « rien ne gagne » sont le jugement du solveur dans les limites de sa profondeur de recherche, pas des preuves.',
        ],
        table: RACE_FR,
      },
    ],
  },
};

function drawDiagram(host: HTMLElement, d: Diagram): void {
  const canvas = document.createElement('canvas');
  canvas.className = 'diagram';
  const g = diagramGame(d);
  canvas.setAttribute('role', 'img');
  host.append(canvas);
  const view = new View(canvas, () => g);
  view.marks = { lastMove: (d.moves?.length ?? 0) > 0, coords: false };
  view.rings = (d.marks ?? []).map(([x, y]) => y * g.options.width + x);
  const paint = () => {
    view.readInk();
    view.fit();
  };
  new ResizeObserver(paint).observe(canvas);
}

/** Fill `host` with the "How to play" or the "Learn" page in the current language. */
export function renderLearn(host: HTMLElement, page: 'howTo' | 'learn'): void {
  host.replaceChildren();
  for (const section of CONTENT[lang][page]) {
    const el = document.createElement('section');
    el.className = 'lesson';
    const h = document.createElement('h2');
    h.textContent = section.title;
    el.append(h);
    for (const p of section.text) {
      const para = document.createElement('p');
      // Malagasy terms in italics where they open a definition.
      const term = /^(n’aiza n’aiza|mampisafidy|andro \([^)]*\)|andro)( :|:)/.exec(p);
      if (term) {
        const i = document.createElement('i');
        i.textContent = term[1];
        para.append(i, p.slice(term[1].length));
      } else {
        para.textContent = p;
      }
      el.append(para);
    }
    if (section.diagrams) {
      const row = document.createElement('div');
      row.className = 'diagrams';
      for (const { d, caption } of section.diagrams) {
        const fig = document.createElement('figure');
        drawDiagram(fig, d);
        const cap = document.createElement('figcaption');
        cap.textContent = caption;
        fig.querySelector('canvas')!.setAttribute('aria-label', caption);
        fig.append(cap);
        row.append(fig);
      }
      el.append(row);
    }
    if (section.table) {
      const wrap = document.createElement('div');
      wrap.className = 'table-wrap';
      const table = document.createElement('table');
      section.table.forEach((cells, r) => {
        const tr = document.createElement('tr');
        cells.forEach((c, k) => {
          const cell = document.createElement(r === 0 || k === 0 ? 'th' : 'td');
          cell.textContent = c;
          tr.append(cell);
        });
        table.append(tr);
      });
      wrap.append(table);
      el.append(wrap);
    }
    host.append(el);
  }
}
