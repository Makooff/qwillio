// Les voix des films « Signal » (src/signal) : Sarah, la voix des pubs.
// Écrit src/signal/voices.ts.
//   NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt node scripts/cartesia-signal.mjs
import fs from 'fs';
import { speak } from './cartesia-lib.mjs';

const SARAH = '90358bc7-3328-4b93-a942-d0447d7d4b5c';
export const LINES = [
  { id: 'p1', emotion: 'calm', say: 'Il sonne.' },
  { id: 'p2', emotion: 'calm', say: 'Et vous avez les mains prises.' },
  { id: 'p3', emotion: 'confident', say: 'Alors, elle répond. Urgences, rendez-vous, messages, devis.' },
  { id: 'p4', emotion: 'confident', say: 'Au téléphone. En ligne. Et par écrit.' },
  { id: 'p5', emotion: 'affectionate', say: 'Votre téléphone, tenu.' },
  { id: 'p6', emotion: 'happy', say: 'Qwillio. Essai gratuit de sept jours.' },
  { id: 'a1', emotion: 'curious', say: 'Vous connaissez un gérant qui rate des appels ?' },
  { id: 'a2', emotion: 'enthusiastic', say: 'Recommandez-lui Qwillio. On vous reverse trente pour cent de chaque facture qu’il paie. À vie.' },
  { id: 'a3', emotion: 'confident', say: 'Trois commerces au forfait Starter, c’est plus de deux cents euros pour vous, chaque mois.' },
  { id: 'a4', emotion: 'happy', say: 'Recommandez. On vous reverse trente pour cent.' },
  { id: 'a5', emotion: 'happy', say: 'Qwillio. Le programme d’affiliation.' },
];
fs.mkdirSync('public/voices', { recursive: true });
const out = {};
for (const l of LINES) {
  const s = await speak(SARAH, l.say, l.emotion, `public/voices/signal-${l.id}`);
  out[l.id] = { file: `voices/signal-${l.id}.mp3`, duration: +s.duration.toFixed(3) };
  console.log(l.id, s.duration.toFixed(2) + 's', l.say);
}
fs.writeFileSync('src/signal/voices.ts', `// Généré par scripts/cartesia-signal.mjs, ne pas éditer.\nconst voices: Record<string, { file: string; duration: number }> = ${JSON.stringify(out, null, 1)};\nexport default voices;\n`);
