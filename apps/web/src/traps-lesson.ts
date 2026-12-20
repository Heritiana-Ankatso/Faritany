// The lesson on traps, with questions and exercises. Positions are in traps-data.ts;
// every claim was replayed in the TypeScript rules and in the Rust engine
// (packages/study/src/traps.ts, results in docs/lessons/traps-study.jsonl, notes in
// docs/lessons/traps.md). "Captured at once" is a rule, not a search result.
import { isLegal, play } from '@faritany/rules';
import { lang } from './i18n';
import { add, board, fill } from './jump-lesson';
import { diagramGame } from './learn';
import { EXERCISES, type Exercise, type P, SPOTS, type Spot } from './traps-data';

interface Text {
  title: string;
  intro: string[];
  spot: string;
  spotAsk: string;
  why: Record<Spot['why'], string>;
  exercise: Record<Exercise['id'], { title: string; right: string; wrong: string; other: string }>;
  yes: string;
  no: string;
  correct: string;
  incorrect: string;
  note: string;
}

export const TEXT: Record<'en' | 'fr', Text> = {
  en: {
    title: 'Traps',
    intro: [
      'A trap is a closed loop of your dots around empty points, or around your own dots only. It captures nothing, and it stays open.',
      'If your opponent plays inside, that dot is captured at once and you gain it. Your own loop never gets in your way.',
      'There is one way out: if the same move captures a dot of the loop’s wall, the loop is broken and the dot lives.',
    ],
    spot: 'Question {0}. Red to play.',
    spotAsk: 'Red plays the circled point. Is that dot captured at once?',
    why: {
      closed: 'The circled point is inside a closed Blue loop that holds no Red dot. A trap can be larger than one point: every empty point inside it is poisoned.',
      own: 'It is Red’s own loop. A loop is a trap only for the other colour.',
      shared: 'Blue closed the left loop and captured the Red dot inside it. The right loop shares a dot with it but lies outside the captured area, so it is still an open trap.',
      stretch: 'The two Blue loops share a stretch of wall, two dots. The left loop captured the Red dot, but the capture does not spread to the right loop: it lies outside the captured area, so it is still an open trap.',
      break: 'Red’s move closes a Red wall around the Blue dot above it, and that dot belongs to the loop’s wall. The same move captures a wall dot of the trap, so the trap is broken.',
    },
    exercise: {
      order: {
        title: 'Exercise 1. Red to play: threaten the Blue dot that Red’s two dots touch, so that Red can capture it on the next move. Tap your move.',
        right: 'Yes. Red now threatens to close the wall on the Blue dot. That closing move will be safe: it captures a wall dot of Blue’s loop. Blue can still block it, so this is a threat, not a forced capture.',
        wrong: 'No. That point is inside Blue’s loop and captures nothing yet, so the dot is captured at once. Threaten from the other side first.',
        other: 'That does not threaten the Blue dot. Try again.',
      },
      setting: {
        title: 'Exercise 2. Blue to play. Red’s dots touch the empty point in the middle of your three dots, and Red would like to play there. Make it a trap. Tap your move.',
        right: 'Yes. The loop is closed around the empty point: if Red plays there, that dot is captured at once. Watch.',
        wrong: 'Taking the point yourself stops Red, but it is not a trap: no loop is closed and nothing is left to catch him.',
        other: 'That closes no loop. Try again.',
      },
    },
    yes: 'Yes', no: 'No', correct: 'Correct.', incorrect: 'Not so.',
    note: '“Captured at once” is the rule, replayed in two programs; “threat” and “capture” are what the computer’s solver found as far as it reads, not proofs.',
  },
  fr: {
    title: 'Les pièges',
    intro: [
      'Un piège est une boucle fermée de vos points autour de points vides, ou de vos propres points seulement. Elle ne capture rien et reste ouverte.',
      'Si l’adversaire joue à l’intérieur, ce point est capturé aussitôt et vous le gagnez. Votre propre boucle ne vous gêne jamais.',
      'Il y a une seule échappatoire : si le même coup capture un point du mur de la boucle, la boucle est brisée et le point survit.',
    ],
    spot: 'Question {0}. Rouge joue.',
    spotAsk: 'Rouge joue le point entouré. Ce point est-il capturé aussitôt ?',
    why: {
      closed: 'Le point entouré est dans une boucle bleue fermée qui ne contient aucun point rouge. Un piège peut dépasser un point : tous les points vides à l’intérieur sont empoisonnés.',
      own: 'C’est la boucle de Rouge lui-même. Une boucle n’est un piège que pour l’autre couleur.',
      shared: 'Bleu a fermé la boucle de gauche et capturé le point rouge qu’elle contenait. La boucle de droite partage un point avec elle mais reste hors de la zone capturée : c’est toujours un piège ouvert.',
      stretch: 'Les deux boucles bleues partagent un tronçon de mur, deux points. La boucle de gauche a capturé le point rouge, mais la capture ne s’étend pas à celle de droite : elle est hors de la zone capturée, c’est toujours un piège ouvert.',
      break: 'Le coup de Rouge ferme un mur rouge autour du point bleu au-dessus, et ce point fait partie du mur de la boucle. Le même coup capture un point du mur du piège : le piège est brisé.',
    },
    exercise: {
      order: {
        title: 'Exercice 1. Rouge joue : menacez le point bleu que les deux points rouges touchent, pour pouvoir le capturer au coup suivant. Touchez votre coup.',
        right: 'Oui. Rouge menace maintenant de fermer le mur sur le point bleu. Ce coup de fermeture sera sûr : il capture un point du mur de la boucle bleue. Bleu peut encore le parer : c’est une menace, pas une capture forcée.',
        wrong: 'Non. Ce point est dans la boucle bleue et ne capture encore rien : le point est capturé aussitôt. Menacez d’abord de l’autre côté.',
        other: 'Cela ne menace pas le point bleu. Réessayez.',
      },
      setting: {
        title: 'Exercice 2. Bleu joue. Les points rouges touchent le point vide au milieu de vos trois points, et Rouge voudrait y jouer. Faites-en un piège. Touchez votre coup.',
        right: 'Oui. La boucle est fermée autour du point vide : si Rouge y joue, ce point est capturé aussitôt. Regardez.',
        wrong: 'Prendre le point vous-même arrête Rouge, mais ce n’est pas un piège : aucune boucle n’est fermée et rien n’attend l’adversaire.',
        other: 'Cela ne ferme aucune boucle. Réessayez.',
      },
    },
    yes: 'Oui', no: 'Non', correct: 'Exact.', incorrect: 'Non.',
    note: '« Capturé aussitôt » est la règle, rejouée dans deux programmes ; « menace » et « capture » sont ce que le solveur de l’ordinateur a trouvé aussi loin qu’il lit, pas des démonstrations.',
  },
};

export function renderTrapsLesson(host: HTMLElement): void {
  const t = TEXT[lang];
  const section = add(host, 'section');
  section.className = 'lesson';
  add(section, 'h2', t.title);
  for (const p of t.intro) add(section, 'p', p);

  SPOTS.forEach((s, k) => {
    const title = fill(t.spot, k + 1);
    add(section, 'p', `${title} ${t.spotAsk}`);
    const start = diagramGame(s.pos);
    const i = s.point[1] * start.options.width + s.point[0];
    let g = start;
    const { view } = board(section, () => g, title);
    view.rings = [i];
    const row = add(section, 'div');
    row.className = 'answers';
    const feedback = add(section, 'p');
    feedback.setAttribute('aria-live', 'polite');
    for (const yes of [true, false]) {
      const b = add(row, 'button', yes ? t.yes : t.no);
      b.type = 'button';
      b.onclick = () => {
        g = play(start, i);
        feedback.textContent = `${yes === s.captured ? t.correct : t.incorrect} ${t.why[s.why]}`;
        view.draw();
      };
    }
  });

  for (const x of EXERCISES) {
    const text = t.exercise[x.id];
    add(section, 'p', text.title);
    const start = diagramGame(x.pos);
    const w = start.options.width;
    const at = ([px, py]: P) => py * w + px;
    let g = start;
    let timer = 0;
    const { view, canvas } = board(section, () => g, text.title);
    const feedback = add(section, 'p');
    feedback.setAttribute('aria-live', 'polite');
    canvas.onclick = (e) => {
      const i = view.pointAt(e.offsetX, e.offsetY);
      if (i < 0 || !isLegal(start, i)) return;
      clearTimeout(timer);
      g = play(start, i);
      const right = x.answers.some((m) => at(m) === i);
      const wrong = x.wrong.some((m) => at(m) === i);
      feedback.textContent = right ? text.right : wrong ? text.wrong : text.other;
      if (right && x.after) {
        const reply = at(x.after);
        timer = window.setTimeout(() => { if (isLegal(g, reply)) g = play(g, reply); view.draw(); }, 900);
      }
      view.draw();
    };
  }
  add(section, 'p', t.note);
}
