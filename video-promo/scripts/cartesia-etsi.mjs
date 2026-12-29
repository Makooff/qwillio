// Les voix de la campagne « Et si ça sonne ? » (src/etsi) : public/etsi/<id>.mp3 et le
// minutage des mots, src/etsi/voix.json, que l'image suit mot par mot.
// Usage : node scripts/cartesia-etsi.mjs [id…] ; les ids absents de la liste sont gardés.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { speak } from './cartesia-lib.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SARAH = '90358bc7-3328-4b93-a942-d0447d7d4b5c', INES = '7c58f4a4-a72c-42fa-a503-41b9408820f3', VINCENT = '80e11491-2d8a-4361-ac61-c4f3e0a4f7e7';
/** Une annonce de gare : le haut-parleur coupe les graves et les aigus, le hall renvoie un peu. */
const GARE = 'highpass=f=380,lowpass=f=3600,acompressor=threshold=-20dB:ratio=5:attack=4:release=90,aecho=0.85:0.5:42|91:0.22|0.12,loudnorm=I=-17:TP=-1.5';
/** Un appelant au bout du fil. */
const TEL = 'highpass=f=300,lowpass=f=3400,acompressor=threshold=-20dB:ratio=3:attack=5:release=90,loudnorm=I=-17:TP=-1.5';
// « notte » : écrit « note », le mot sort une fois sur deux avec un o fermé (« naute »).
const LINES = [
  { id: 'sig', emotion: 'confident', say: 'Et si ça sonne ? Elle répond.' },
  // L'heure perdue : le changement d'heure du 28 mars 2027
  { id: 'h1', emotion: 'calm', say: 'Dimanche, à deux heures du matin, il sera trois heures.' },
  { id: 'h2', emotion: 'calm', say: 'Vous allez perdre une heure.' },
  { id: 'h3', emotion: 'confident', say: 'Mais pas un client.' },
  // Départs : la place libérée
  { id: 'd1', voice: INES, fx: GARE, say: 'Votre attention, s’il vous plaît.' },
  { id: 'd2', voice: INES, fx: GARE, say: 'Le rendez-vous de quatorze heures trente est annulé.' },
  { id: 'd3', voice: INES, fx: GARE, say: 'La place est proposée aux clients qui viennent plus tard.' },
  { id: 'd4', voice: INES, fx: GARE, say: 'Monsieur Benali la prend.' },
  { id: 'd5', emotion: 'confident', say: 'Une annulation ne laisse plus de trou dans votre journée.' },
  // Le 14 février
  { id: 'v1', emotion: 'calm', say: 'Le quatorze février, tout le monde veut une table pour deux.' },
  { id: 'v2', emotion: 'enthusiastic', say: 'Et tout le monde appelle pendant que vous cuisinez.' },
  { id: 'v3', emotion: 'confident', say: 'Qwillio répond, et note chaque réservation.' },
  // Septante-cinq
  { id: 's1', voice: VINCENT, fx: TEL, say: 'Bonjour ! Un buffet pour septante-cinq personnes.' },
  { id: 's2', voice: VINCENT, fx: TEL, say: 'Au nonante-deux, rue Haute.' },
  { id: 's3', emotion: 'content', say: 'Septante-cinq personnes, au nonante-deux, rue Haute. Je notte !' },
  { id: 's4', emotion: 'confident', say: 'Ici, on dit septante. Elle aussi.' },
  // Sous le capot
  { id: 'c1', emotion: 'calm', say: 'Vous êtes sous le capot, les deux mains prises.' },
  { id: 'c2', emotion: 'calm', say: 'Et votre téléphone sonne.' },
  { id: 'c3', emotion: 'content', say: 'Garage Dubois, bonjour ! Un voyant allumé ? Je note, Marc vous rappelle après dix-sept heures.' },
  { id: 'c4', emotion: 'confident', say: 'Finissez votre moteur. Le message vous attend.' },
  // La pile de notes
  { id: 'n1', emotion: 'calm', say: 'Rappeler Marie.' },
  { id: 'n2', emotion: 'curious', say: 'Quelle Marie ? Pour quoi ? Et quand ?' },
  { id: 'n3', emotion: 'confident', say: 'Qwillio notte pour qui, pourquoi, et quand rappeler.' },
];
const json = path.join(ROOT, 'src/etsi/voix.json');
const all = fs.existsSync(json) ? JSON.parse(fs.readFileSync(json, 'utf8')) : {};
const only = process.argv.slice(2), todo = LINES.filter((l) => (only.length ? only.includes(l.id) : !all[l.id]));
await Promise.all([0, 1, 2].map(async (q) => {
  for (let i = q; i < todo.length; i += 3) {
    const { id, voice = SARAH, emotion, speed, say, fx } = todo[i], out = path.join(ROOT, 'public/etsi', id);
    const r = await speak(voice, say, emotion, out, 'fr', speed);
    if (fx) { execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${out}.mp3`, '-af', fx, '-ar', '44100', '-b:a', '160k', `${out}-fx.mp3`]); fs.renameSync(`${out}-fx.mp3`, `${out}.mp3`); }
    all[id] = { duration: +r.duration.toFixed(3), words: r.words.map(({ w, start, end }) => [w.replace('notte', 'note'), +start.toFixed(3), +end.toFixed(3)]) };
    console.log(id, all[id].duration, all[id].words.map(([w, a]) => `${w}@${a}`).join(' '));
  }
}));
fs.writeFileSync(json, `${JSON.stringify(Object.fromEntries(LINES.filter((l) => all[l.id]).map((l) => [l.id, all[l.id]])), null, 1)}\n`);
