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
const ISA = '60e94cf5-8069-459f-a91e-3ff852a51107' /* nl */, GEMMA = '62ae83ad-4f6a-430b-af41-a9bede9286ca' /* en */;
/** Une annonce de gare : le haut-parleur coupe les graves et les aigus, le hall renvoie un peu. */
const GARE = 'highpass=f=380,lowpass=f=3600,acompressor=threshold=-20dB:ratio=5:attack=4:release=90,aecho=0.85:0.5:42|91:0.22|0.12,loudnorm=I=-17:TP=-1.5';
/** Un appelant au bout du fil. */
const TEL = 'highpass=f=300,lowpass=f=3400,acompressor=threshold=-20dB:ratio=3:attack=5:release=90,loudnorm=I=-17:TP=-1.5';
/** Une cuisine : deux personnes, voix sèches. Un « ! » à chaque morceau fait crier, une virgule fait parler. */
const CUISINE = 'acompressor=threshold=-18dB:ratio=2.5:attack=6:release=90,loudnorm=I=-15:TP=-1.5';
const MATHIS = '996ec149-0dca-4389-ad08-e2d6f906b4bf', JADE = '92579402-6868-412e-b845-3efed0be7a9e';
// « notte » : écrit « note », le mot sort une fois sur deux avec un o fermé (« naute »).
// « Jâde » et « paje » : écrits normalement, ils sortent à l'anglaise (« djeïd », « peïdj »).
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
  // Le ticket : l'affiliation. L'exemple : 30 % de 99 + 249 + 599 €, soit 284,10 €.
  { id: 't1', emotion: 'content', say: 'Vous recommandez un salon, un garage, un restaurant.' },
  { id: 't2', emotion: 'content', say: 'Ils paient leur facture, vous touchez trente pour cent.' },
  { id: 't3', emotion: 'enthusiastic', say: 'Ici, deux cent quatre-vingt-quatre euros. Chaque mois.' },
  { id: 't4', emotion: 'confident', say: 'Tant qu’ils restent clients.' },
  { id: 't5', emotion: 'curious', say: 'Vous pensez à qui ?' },
  // Chantier : chaque mot fait ce qu'il dit
  { id: 'k1', emotion: 'enthusiastic', say: 'Ça perce.' },
  { id: 'k2', emotion: 'enthusiastic', say: 'Ça scie.' },
  { id: 'k3', emotion: 'enthusiastic', say: 'Ça tape.' },
  { id: 'k4', emotion: 'content', say: 'Et ça sonne.' },
  { id: 'k5', emotion: 'content', say: 'Vous n’entendez rien. Elle, si.' },
  { id: 'k6', emotion: 'content', say: 'Toitures Lambert, bonjour ! Un devis ? Jeudi, dix heures, c’est réservé.' },
  { id: 'k7', emotion: 'confident', say: 'Continuez. Tout est dans votre agenda.' },
  // Qui est-ce ? : l'habitué reconnu à son numéro
  { id: 'q1', emotion: 'curious', say: 'Un numéro s’affiche. Qui est-ce ?' },
  { id: 'q2', emotion: 'content', say: 'Pour vous, ce sont dix chiffres.' },
  { id: 'q3', emotion: 'confident', say: 'Pour elle, c’est Louis Maes.' },
  { id: 'q4', emotion: 'content', say: 'Bonjour Louis ! On reprend rendez-vous ?' },
  // Trois lignes : une langue par commerce
  { id: 'l1', emotion: 'content', say: 'Boulangerie Martin, bonjour !' },
  { id: 'l2', voice: ISA, lang: 'nl', emotion: 'content', say: 'Kapsalon Janssens, goedendag!' },
  { id: 'l3', voice: GEMMA, lang: 'en', emotion: 'content', say: 'Taylor Dental, good morning!' },
  { id: 'l4', emotion: 'content', say: 'C’est réservé !' },
  { id: 'l5', voice: ISA, lang: 'nl', emotion: 'content', say: 'Het is geboekt!' },
  { id: 'l6', voice: GEMMA, lang: 'en', emotion: 'content', say: 'You’re all booked!' },
  { id: 'l7', emotion: 'confident', say: 'Français, néerlandais, anglais.' },
  // Notice de montage : les quatre étapes de la mise en route (pages/v2/HowItWorks)
  { id: 'm1', emotion: 'content', say: 'Quatre pièces, aucun outil.' },
  { id: 'm2', emotion: 'content', say: 'Un, vos horaires et vos prix.' },
  { id: 'm3', emotion: 'content', say: 'Deux, votre agenda.' },
  { id: 'm4', emotion: 'content', say: 'Trois, un appel pour l’essayer.' },
  { id: 'm5', emotion: 'content', say: 'Quatre, vous renvoyez votre ligne.' },
  // Cinq étoiles : la demande d'avis Google, après la visite
  { id: 'e1', emotion: 'content', say: 'Une belle coupe, un bon café, un joli bouquet, un moteur qui tourne, un dos soulagé.' },
  { id: 'e2', emotion: 'content', say: 'Vos clients sont contents. Google n’en sait rien.' },
  { id: 'e3', emotion: 'confident', say: 'Après la visite, Qwillio leur envoie votre lien d’avis.' },
  // Coup de feu : ce qui se crie en cuisine, à midi
  { id: 'g1', voice: MATHIS, fx: CUISINE, emotion: 'excited', speed: 1, volume: 1.6, say: 'Chaud devant !!' },
  { id: 'g2', voice: JADE, fx: CUISINE, emotion: 'angry', speed: 1.12, volume: 1.6, say: 'La quatre ! On envoie !' },
  { id: 'g3', voice: MATHIS, fx: CUISINE, emotion: 'enthusiastic', speed: 1.05, volume: 1.6, say: 'Deux bolognaises ! Vite !' },
  { id: 'g4', voice: JADE, fx: CUISINE, emotion: 'triumphant', speed: 1.05, volume: 1.6, say: 'Et le téléphone ?!' },
  { id: 'g5', emotion: 'content', say: 'Brasserie Leroy, bonjour ! Quatre personnes, ce soir, vingt heures ? C’est réservé.' },
  // C'est urgent : l'urgence sonne tout de suite, le devis attend demain
  // La colle : elle répond à tout, sauf une fois
  { id: 'col0', emotion: 'enthusiastic', say: 'Posez-lui une colle.' },
  { id: 'col1', voice: JADE, fx: TEL, emotion: 'curious', volume: 1.4, say: 'C’est combien, une coupe ?' },
  { id: 'col2', emotion: 'content', say: 'Vingt-huit euros.' },
  { id: 'col3', voice: MATHIS, fx: TEL, emotion: 'curious', volume: 1.4, say: 'Vous êtes ouverts lundi ?' },
  { id: 'col4', emotion: 'content', say: 'Non, mais mardi, dès neuf heures.' },
  { id: 'col5', voice: JADE, fx: TEL, emotion: 'curious', volume: 1.4, say: 'Et mon chien, il peut venir ?' },
  { id: 'col6', emotion: 'content', say: 'Je me renseigne, et on vous rappelle.' },
  { id: 'col7', emotion: 'confident', say: 'Elle n’invente rien. Elle vous le demande.' },
  { id: 'col8', emotion: 'confident', say: 'Vous répondez une fois.' },
  { id: 'col9', voice: MATHIS, fx: TEL, emotion: 'curious', volume: 1.4, say: 'Et les chiens ?' },
  { id: 'col10', emotion: 'enthusiastic', say: 'Bienvenue !' },
  { id: 'col11', emotion: 'confident', say: 'Maintenant, elle sait.' },
  // La chasse : Pâques, le téléphone sonne pendant qu'on cherche les œufs
  { id: 'oeuf1', emotion: 'enthusiastic', say: 'Dimanche, c’est la chasse aux œufs.' },
  { id: 'oeuf2', emotion: 'confident', say: 'Et là, votre téléphone sonne.' },
  { id: 'oeuf3', emotion: 'content', say: 'Salon Julie, bonjour !' },
  { id: 'oeuf4', voice: MATHIS, fx: TEL, emotion: 'content', volume: 1.4, say: 'Une coupe, mardi ?' },
  { id: 'oeuf5', emotion: 'content', say: 'Mardi, dix heures. C’est réservé !' },
  { id: 'oeuf6', emotion: 'confident', say: 'Cherchez les œufs. Pas votre téléphone.' },
  // Le bip : le répondeur, et personne qui parle
  { id: 'bip1', voice: MATHIS, fx: TEL, emotion: 'neutral', volume: 1.4, say: 'Bonjour, vous êtes bien au garage Renard. Laissez un message après le bip.' },
  { id: 'bip2', voice: JADE, fx: TEL, emotion: 'hesitant', volume: 1.4, say: 'Euh… non, rien.' },
  { id: 'bip3', emotion: 'curious', say: 'Vous en laissez, vous, des messages ?' },
  { id: 'bip4', emotion: 'content', say: 'Garage Renard, bonjour !' },
  { id: 'bip5', voice: JADE, fx: TEL, emotion: 'surprised', volume: 1.4, say: 'Ah ! Quelqu’un !' },
  { id: 'bip6', emotion: 'confident', say: 'Remplacez le bip par une voix.' },
  { id: 'u1', voice: JADE, fx: TEL, emotion: 'panicked', speed: 1.05, volume: 1.4, say: 'Allô ? Ça coule partout !' },
  { id: 'u2', emotion: 'content', say: 'Plomberie Renard, bonjour ! Je vous passe Marc tout de suite.' },
  { id: 'u3', voice: MATHIS, fx: TEL, emotion: 'confident', volume: 1.4, say: 'J’arrive !' },
  { id: 'u4', emotion: 'curious', say: 'Et celui qui voulait un devis ?' },
  { id: 'u5', emotion: 'content', say: 'C’est noté. Vous le rappelez demain.' },
  // Réservé la nuit : la page de réservation en ligne, à 23 h 12
  { id: 'r1', emotion: 'content', say: 'Vingt-trois heures douze. Jâde veut changer de tête.' },
  { id: 'r2', emotion: 'content', say: 'Elle peut appeler. Qwillio répond jour et nuit. <break time="300ms"/> Ce soir, elle préfère réserver.' },
  { id: 'r3', emotion: 'content', speed: 0.9, say: 'Un jour. <break time="450ms"/> Une heure. <break time="450ms"/> Son nom. <break time="500ms"/> C’est réservé !' },
  { id: 'r4', emotion: 'confident', say: 'C’est votre paje de réservation, reliée à votre agenda.' },
  { id: 'r5', emotion: 'content', say: 'Vous l’apprenez au réveil.' },
  // La phrase de la fin : une par film, dite et jouée dans son décor
  { id: 'fin-septante', emotion: 'confident', say: 'Vos clients parlent comme chez eux.' },
  { id: 'fin-capot', emotion: 'content', say: 'Vous réparez, elle décroche.' },
  { id: 'fin-notes', emotion: 'content', say: 'Vous pouvez jeter vos post-it.' },
  { id: 'fin-chantier', emotion: 'content', say: 'Gardez votre casque sur les oreilles.' },
  { id: 'fin-qui', emotion: 'content', say: 'Vos habitués n’ont plus à se présenter.' },
  { id: 'fin-lignes', emotion: 'confident', say: 'Choisissez la langue de votre ligne.' },
  { id: 'fin-notice', emotion: 'content', say: 'Et aucune vis en trop.' },
  { id: 'fin-etoiles', emotion: 'confident', say: 'Un avis, ça se demande.' },
  { id: 'fin-feu', emotion: 'content', say: 'Le téléphone ne refroidit plus vos plats.' },
  { id: 'fin-urgent', emotion: 'confident', say: 'L’urgence sonne. Le reste attend.' },
  { id: 'fin-nuit', emotion: 'confident', say: 'Vous fermez à dix-neuf heures. Votre agenda, jamais.' },
  { id: 'fin-heure', emotion: 'calm', say: 'Dormez, elle veille.' },
];
const json = path.join(ROOT, 'src/etsi/voix.json');
const all = fs.existsSync(json) ? JSON.parse(fs.readFileSync(json, 'utf8')) : {};
const only = process.argv.slice(2), todo = LINES.filter((l) => (only.length ? only.includes(l.id) : !all[l.id]));
await Promise.all([0, 1, 2].map(async (q) => {
  for (let i = q; i < todo.length; i += 3) {
    const { id, voice = SARAH, emotion, speed, volume, say, fx, lang = 'fr' } = todo[i], out = path.join(ROOT, 'public/etsi', id);
    const r = await speak(voice, say, emotion, out, lang, speed, volume);
    if (fx) { execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${out}.mp3`, '-af', fx, '-ar', '44100', '-b:a', '160k', `${out}-fx.mp3`]); fs.renameSync(`${out}-fx.mp3`, `${out}.mp3`); }
    all[id] = { duration: +r.duration.toFixed(3), words: r.words.map(({ w, start, end }) => [w.replace('notte', 'note').replace('Jâde', 'Jade').replace('paje', 'page'), +start.toFixed(3), +end.toFixed(3)]) };
    console.log(id, all[id].duration, all[id].words.map(([w, a]) => `${w}@${a}`).join(' '));
  }
}));
fs.writeFileSync(json, `${JSON.stringify(Object.fromEntries(LINES.filter((l) => all[l.id]).map((l) => [l.id, all[l.id]])), null, 1)}\n`);
