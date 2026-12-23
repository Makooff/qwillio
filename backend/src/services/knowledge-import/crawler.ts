import { safeFetchText, assertPublicUrl, type SafeFetchOptions, UnsafeUrlError } from '../../utils/safe-fetch';
import { extractLinks, htmlToText, pageTitle } from './html-text';
import { isAllowed, parseRobots } from './robots';

/**
 * Lit le site du client: même domaine, 20 pages au plus, robots.txt respecté.
 *
 * Les pages qui portent ce qu'un appelant demande (tarifs, horaires, contact,
 * FAQ, services) sont lues en premier: avec un plafond, l'ordre décide de ce
 * qui est vu. Mots-clés en français, néerlandais et anglais.
 */
export const MAX_PAGES = 20;
const MAX_TEXT_PER_PAGE = 12_000;
const PRIORITY = /(tarif|prix|price|pricing|prijs|prijzen|kost|horaire|hours|openingsuren|uren|contact|faq|question|vraag|service|dienst|soin|prestation|behandeling|menu|carte|about|propos|over-ons|team|equipe|rendez|afspraak|booking|reserv|acces|parking|bereikbaar)/i;
const SKIP_EXT = /\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|pptx?|mp4|mp3|ics|css|js|xml|json)$/i;

export interface CrawledPage { url: string; title: string; text: string }
export interface CrawlResult { pages: CrawledPage[]; blockedByRobots: number; failed: number }

function sameSite(a: URL, b: URL): boolean {
  const strip = (h: string) => h.toLowerCase().replace(/^www\./, '');
  return strip(a.hostname) === strip(b.hostname);
}

export async function crawlSite(start: string, opts: SafeFetchOptions & { maxPages?: number } = {}): Promise<CrawlResult> {
  const normalized = /^https?:\/\//i.test(start.trim()) ? start.trim() : `https://${start.trim()}`;
  const root = await assertPublicUrl(normalized, opts.resolve);
  const maxPages = Math.min(opts.maxPages ?? MAX_PAGES, MAX_PAGES);

  let rules = parseRobots('');
  try {
    const robots = await safeFetchText(new URL('/robots.txt', root).toString(), { ...opts, maxBytes: 200_000 });
    if (robots.status === 200) rules = parseRobots(robots.body);
  } catch { /* pas de robots.txt lisible: tout est permis */ }

  const queue: URL[] = [root];
  const seen = new Set<string>([root.toString()]);
  const pages: CrawledPage[] = [];
  let blockedByRobots = 0;
  let failed = 0;

  while (queue.length && pages.length < maxPages) {
    const url = queue.shift()!;
    if (!isAllowed(rules, url.pathname + url.search)) { blockedByRobots++; continue; }
    let html: string;
    let finalUrl: URL;
    try {
      const res = await safeFetchText(url.toString(), opts);
      if (res.status !== 200 || !/text\/html|application\/xhtml|text\/plain/.test(res.contentType || 'text/html')) { failed++; continue; }
      html = res.body;
      finalUrl = new URL(res.url);
      if (!sameSite(finalUrl, root)) { failed++; continue; }
    } catch (error) {
      failed++;
      if (pages.length === 0 && url === root && error instanceof UnsafeUrlError) throw error;
      continue;
    }
    const text = htmlToText(html).slice(0, MAX_TEXT_PER_PAGE);
    if (text.length > 40) pages.push({ url: finalUrl.toString(), title: pageTitle(html), text });

    const fresh = extractLinks(html, finalUrl)
      .filter(link => (link.protocol === 'https:' || link.protocol === 'http:') && sameSite(link, root) && !SKIP_EXT.test(link.pathname))
      .filter(link => { link.search = ''; const key = link.toString(); if (seen.has(key)) return false; seen.add(key); return true; });
    fresh.sort((a, b) => Number(PRIORITY.test(b.pathname)) - Number(PRIORITY.test(a.pathname)));
    const priority = fresh.filter(l => PRIORITY.test(l.pathname));
    const rest = fresh.filter(l => !PRIORITY.test(l.pathname));
    queue.unshift(...priority);
    queue.push(...rest);
  }
  return { pages, blockedByRobots, failed };
}
