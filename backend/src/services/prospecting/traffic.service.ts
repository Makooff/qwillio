import { prisma } from '../../config/database';
import { isRobot } from './page.service';

/**
 * Combien de fois chaque page du site est vue, et d'où l'on vient.
 *
 * Un compteur par jour, pas une ligne par visiteur : ni IP, ni appareil, ni
 * identifiant, rien sur l'appareil. On sait que /pricing a été vue douze fois,
 * jamais par qui, ni si c'était deux fois la même personne.
 */

const SOURCES: Array<[RegExp, string]> = [
  [/(^|\.)google\./, 'Google'], [/(^|\.)bing\.com$|duckduckgo|ecosia|qwant/, 'Autre moteur'],
  [/facebook\.com$|^fb\.|^l\.facebook|messenger/, 'Facebook'], [/instagram\.com$/, 'Instagram'], [/linkedin\.com$|^lnkd\.in$/, 'LinkedIn'],
  [/tiktok\.com$/, 'TikTok'], [/youtube\.com$|^youtu\.be$/, 'YouTube'],
  [/chatgpt\.com$|openai\.com$|perplexity\.ai$|claude\.ai$|gemini\.google/, 'Assistant IA'],
];

export function sourceOf(ref: unknown, tag: unknown): string {
  if (typeof tag === 'string' && /^[\w-]{1,40}$/.test(tag)) return tag.toLowerCase();
  if (typeof ref !== 'string' || !ref) return 'Direct';
  let host: string;
  try { host = new URL(ref).hostname.toLowerCase(); } catch { return 'Direct'; }
  if (/(^|\.)qwillio\.com$/.test(host)) return 'Direct';
  if (/gemini\.google/.test(host)) return 'Assistant IA';
  return SOURCES.find(([re]) => re.test(host))?.[1] ?? host.replace(/^www\./, '').slice(0, 60);
}

/** L'adresse sans langue, ni code personnel, ni paramètres. `null` : pas une page publique. */
export function pageOf(raw: unknown): string | null {
  if (typeof raw !== 'string' || !/^\/[\w\-/.]*$/.test(raw) || raw.length > 100) return null;
  const path = raw.replace(/^\/(fr|en|nl)(?=\/|$)/, '').replace(/\/+$/, '') || '/';
  if (/^\/(admin|dashboard|closer|portal|onboarding|login|register|auth|reset|api)(\/|$)/.test(path)) return null;
  if (/^\/p\//.test(path)) return '/p';
  if (/^\/rdv\//.test(path)) return '/rdv';
  if (/^\/(reserver|chat)\//.test(path)) return null;
  return path;
}

/** L'adresse vient du navigateur : sans plafond, un script remplirait la table d'adresses inventées. */
const MAX_ROWS_PER_DAY = 1500;

export async function recordView(path: unknown, ref: unknown, tag: unknown, userAgent: string | undefined, now = new Date()): Promise<boolean> {
  const page = pageOf(path);
  if (!page || isRobot(userAgent)) return false;
  const source = sourceOf(ref, tag);
  const day = now.toISOString().slice(0, 10);
  await prisma.$executeRaw`
    INSERT INTO site_page_views (day, path, source, views)
    SELECT ${day}::date, ${page}, ${source}, 1
    WHERE (SELECT count(*) FROM site_page_views WHERE day = ${day}::date) < ${MAX_ROWS_PER_DAY}
       OR EXISTS (SELECT 1 FROM site_page_views WHERE day = ${day}::date AND path = ${page} AND source = ${source})
    ON CONFLICT (day, path, source) DO UPDATE SET views = site_page_views.views + 1`;
  return true;
}

export interface Traffic {
  total: number;
  previous: number;
  byDay: Array<{ day: string; views: number }>;
  byPath: Array<{ key: string; views: number }>;
  bySource: Array<{ key: string; views: number }>;
}

/** Les `days` derniers jours, et le total des `days` d'avant pour comparer. */
export async function trafficOver(days: number, now = new Date()): Promise<Traffic> {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const since = new Date(now.getTime() - (days - 1) * 86_400_000);
  const before = new Date(since.getTime() - days * 86_400_000);
  const rows = await prisma.sitePageView.findMany({ where: { day: { gte: new Date(iso(before)) } }, take: 50_000 });
  const start = iso(since);
  const current = rows.filter(r => iso(r.day) >= start);
  const sum = (key: 'path' | 'source') => {
    const m = new Map<string, number>();
    for (const r of current) m.set(r[key], (m.get(r[key]) ?? 0) + r.views);
    return [...m].map(([k, views]) => ({ key: k, views })).sort((a, b) => b.views - a.views).slice(0, 8);
  };
  const perDay = new Map<string, number>();
  for (const r of current) perDay.set(iso(r.day), (perDay.get(iso(r.day)) ?? 0) + r.views);
  return {
    total: current.reduce((n, r) => n + r.views, 0),
    previous: rows.filter(r => iso(r.day) < start).reduce((n, r) => n + r.views, 0),
    byDay: Array.from({ length: days }, (_, i) => {
      const day = iso(new Date(since.getTime() + i * 86_400_000));
      return { day, views: perDay.get(day) ?? 0 };
    }),
    byPath: sum('path'),
    bySource: sum('source'),
  };
}
