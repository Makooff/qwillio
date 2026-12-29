// La voix des films « Signal » (src/signal/SignalFilm.tsx) : des phrases entières, dites
// par Sarah. Écrit public/signal/v-<id>.mp3 et le minutage des mots, src/signal/speech.json,
// que le texte à l'écran suit mot par mot.
// Usage : node scripts/cartesia-signal.mjs [id…] ; les ids absents de la liste sont gardés.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { speak } from './cartesia-lib.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SARAH = '90358bc7-3328-4b93-a942-d0447d7d4b5c';
const SLOW = 0.9; // l'affiliation parle d'argent : un peu plus posée, le temps de lire
const LINES = [
  { id: 'p1', emotion: 'calm', say: 'Un client vous appelle pour prendre rendez-vous.' },
  { id: 'p2', emotion: 'calm', say: 'Vous ne pouvez pas décrocher, alors il appelle votre concurrent.' },
  { id: 'p3', emotion: 'confident', say: 'On rembobine, cette fois avec Qwillio.' },
  { id: 'p4', emotion: 'calm', say: 'Le même client appelle, et vous avez toujours les mains prises.' },
  { id: 'p5', emotion: 'confident', say: 'Mais cette fois, Qwillio décroche et lui répond à votre place.' },
  { id: 'p6', emotion: 'confident', say: 'Une urgence, un rendez-vous, un message, un devis.' },
  { id: 'p7', emotion: 'confident', say: 'Au téléphone, en ligne, ou par écrit.' },
  { id: 'p8', emotion: 'affectionate', say: 'Et vous, vous travaillez tranquille. Plus aucun client ne reste sans réponse.' },
  { id: 'p9', emotion: 'happy', say: 'Qwillio. Essayez gratuitement pendant sept jours.' },
  { id: 'a1', emotion: 'enthusiastic', speed: SLOW, say: 'Vous pouvez gagner deux cent vingt-quatre euros par mois, en recommandant Qwillio à trois commerces.' },
  { id: 'a2', emotion: 'curious', speed: SLOW, say: 'Vous connaissez sûrement un gérant qui rate des appels parce qu’il travaille.' },
  { id: 'a3', emotion: 'enthusiastic', speed: SLOW, say: 'Recommandez-lui Qwillio, la réceptionniste qui décroche à sa place.' },
  { id: 'a4', emotion: 'enthusiastic', speed: SLOW, say: 'On vous reverse trente pour cent de chaque facture qu’il paie, tant qu’il reste client.' },
  { id: 'a5', emotion: 'confident', speed: SLOW, say: 'Avec trois commerces au forfait Starter, ça fait deux cent vingt-quatre euros pour vous, chaque mois.' },
  { id: 'a6', emotion: 'happy', speed: SLOW, say: 'Qwillio. Rejoignez le programme d’affiliation.' },
];
const json = path.join(ROOT, 'src/signal/speech.json');
const all = fs.existsSync(json) ? JSON.parse(fs.readFileSync(json, 'utf8')) : {};
const only = process.argv.slice(2), todo = LINES.filter((l) => !only.length || only.includes(l.id));
await Promise.all([0, 1, 2].map(async (q) => {
  for (let i = q; i < todo.length; i += 3) {
    const { id, emotion, speed, say } = todo[i];
    const r = await speak(SARAH, say, emotion, path.join(ROOT, 'public/signal', `v-${id}`), 'fr', speed);
    all[id] = { duration: +r.duration.toFixed(3), words: r.words.map(({ w, start, end }) => [w, +start.toFixed(3), +end.toFixed(3)]) };
    console.log(id, all[id].duration, all[id].words.map(([w, a]) => `${w}@${a}`).join(' '));
  }
}));
fs.writeFileSync(json, `${JSON.stringify(Object.fromEntries(LINES.filter((l) => all[l.id]).map((l) => [l.id, all[l.id]])), null, 1)}\n`);
