import { logger } from '../config/logger';

/**
 * Les posts réseaux sociaux, lus dans le dépôt GitHub (`contenus-a-publier/`).
 *
 * Le dépôt EST le calendrier : `CALENDRIER.txt` donne le jour et l'heure de
 * chaque post, chaque dossier `NN_…` porte les fichiers à publier et
 * `A-POSTER.txt`, la légende réseau par réseau. Rien n'est recopié en base : un
 * post ajouté ou corrigé sur GitHub est celui que l'agent envoie le jour même.
 *
 * Le dépôt est public : tout se lit en fichiers bruts (raw.githubusercontent),
 * sans clé et sans la limite de l'API GitHub.
 */

const REPO = process.env.SOCIAL_POSTS_REPO || 'Makooff/qwillio';
const BRANCH = process.env.SOCIAL_POSTS_BRANCH || 'master';
const DIR = 'contenus-a-publier';

export interface PostEntry {
  num: string;
  /** AAAA-MM-JJ */
  date: string;
  time: string;
  kind: string;
  title: string;
}

export interface PostFile {
  name: string;
  size: number;
  url: string;
}

export interface PostCaption {
  network: string;
  file: string | null;
  caption: string;
}

export interface SocialPost extends PostEntry {
  folder: string;
  folderUrl: string;
  files: PostFile[];
  captions: PostCaption[];
}

const MONTHS: Record<string, string> = {
  janvier: '01', février: '02', fevrier: '02', mars: '03', avril: '04', mai: '05', juin: '06', juillet: '07',
  août: '08', aout: '08', septembre: '09', octobre: '10', novembre: '11', décembre: '12', decembre: '12',
};

/** Les lignes `01  mardi 17 novembre 2026  19:00  vidéo c01  Titre` du calendrier. */
export function parseCalendar(text: string): PostEntry[] {
  const out: PostEntry[] = [];
  for (const line of text.split('\n')) {
    const m = line.match(/^(\d{2})\s+\S+\s+(\d{1,2})\s+(\S+)\s+(\d{4})\s+(\d{1,2}:\d{2})\s+(\S+)\s+\S+\s+(.+)$/);
    if (!m) continue;
    const month = MONTHS[m[3].toLowerCase()];
    if (!month) continue;
    out.push({ num: m[1], date: `${m[4]}-${month}-${m[2].padStart(2, '0')}`, time: m[5], kind: m[6], title: m[7].trim() });
  }
  return out;
}

/** `A-POSTER.txt` découpé par réseau : le fichier à utiliser et la légende telle quelle. */
export function parseCaptions(text: string): PostCaption[] {
  return text.split(/\n={10,}\n/).slice(1).map(block => {
    const [head, ...rest] = block.split(/\n-{10,}\n/);
    const lines = head.trim().split('\n');
    const fileLine = lines.find(l => /^Fichier\s*:/i.test(l));
    return {
      network: lines[0].trim(),
      file: fileLine ? fileLine.replace(/^Fichier\s*:\s*/i, '').trim() : null,
      caption: rest.join('\n').trim(),
    };
  }).filter(c => c.network && c.caption);
}

/** Aujourd'hui à Bruxelles, en AAAA-MM-JJ. */
export function brusselsToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Le post du jour s'il existe, sinon le précédent et le suivant, pour le dire. */
export function pickPost(entries: PostEntry[], date: string): { exact: PostEntry | null; previous: PostEntry | null; next: PostEntry | null } {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  return {
    exact: sorted.find(e => e.date === date) ?? null,
    previous: [...sorted].reverse().find(e => e.date < date) ?? null,
    next: sorted.find(e => e.date > date) ?? null,
  };
}

const raw = (path: string) => `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${path.split('/').map(encodeURIComponent).join('/')}`;

async function rawText(path: string): Promise<string> {
  const res = await fetch(raw(path));
  if (!res.ok) throw new Error(`github_raw_${res.status}`);
  return res.text();
}

export const socialPostsService = {
  async calendar(): Promise<PostEntry[]> {
    return parseCalendar(await rawText(`${DIR}/CALENDRIER.txt`));
  },

  /**
   * Le dossier et ses fichiers, lus en fichiers BRUTS uniquement. L'API
   * GitHub limite à 60 requêtes par heure sans jeton, partagées par toute
   * l'adresse IP de Render : le dossier se trouve dans le README, les fichiers
   * sont ceux que nomme `A-POSTER.txt`, et leur taille vient d'un HEAD.
   */
  async load(entry: PostEntry): Promise<SocialPost | null> {
    const readme = await rawText(`${DIR}/README.md`);
    const folder = [...readme.matchAll(/\((\d{2}_[^)/\s]+)\/?\)/g)].map(m => m[1]).find(f => f.startsWith(`${entry.num}_`));
    if (!folder) return null;
    let poster = '';
    try {
      poster = await rawText(`${DIR}/${folder}/A-POSTER.txt`);
    } catch (err) {
      logger.warn(`[SocialPosts] A-POSTER.txt illisible pour ${folder}: ${(err as Error).message}`);
    }
    const names = [...new Set(poster.match(/[A-Za-z0-9_-]+\.(?:png|jpe?g|webp|mp4|mov)/g) ?? [])];
    const files = (await Promise.all(names.map(async (name): Promise<PostFile | null> => {
      const url = raw(`${DIR}/${folder}/${name}`);
      const res = await fetch(url, { method: 'HEAD' }).catch(() => null);
      if (!res?.ok) return null;
      return { name, size: Number(res.headers.get('content-length')) || 0, url };
    }))).filter((f): f is PostFile => f !== null);
    return {
      ...entry, folder, folderUrl: `https://github.com/${REPO}/tree/${BRANCH}/${DIR}/${encodeURIComponent(folder)}`,
      files, captions: parseCaptions(poster),
    };
  },
};

/** Ce qui part en pièce jointe : les images, et UNE vidéo (la carrée, pour le fil), dans une limite de taille. */
export const ATTACH_LIMIT_BYTES = 22 * 1024 * 1024;

export function chooseAttachments(files: PostFile[]): { attach: PostFile[]; links: PostFile[] } {
  const images = files.filter(f => /\.(png|jpe?g|webp)$/i.test(f.name));
  const videos = files.filter(f => /\.(mp4|mov)$/i.test(f.name))
    .sort((a, b) => Number(b.name.startsWith('instagram-facebook-linkedin')) - Number(a.name.startsWith('instagram-facebook-linkedin')));
  const attach: PostFile[] = [];
  let total = 0;
  for (const f of [...images, ...videos.slice(0, 1)]) {
    if (total + f.size > ATTACH_LIMIT_BYTES) continue;
    attach.push(f);
    total += f.size;
  }
  return { attach, links: files.filter(f => !attach.includes(f)) };
}
