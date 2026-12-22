/**
 * Une vraie page HTML par adresse publique, écrite après `vite build`.
 *
 * POURQUOI. Le site est une application React: le serveur renvoyait le même
 * `index.html` vide pour toutes les adresses, avec le titre de l'accueil et un
 * canonique vers l'accueil. Google exécute le JavaScript et s'en sortait, mais
 * les robots des IA (GPTBot, ClaudeBot, PerplexityBot) et les aperçus de lien
 * (WhatsApp, LinkedIn) ne l'exécutent pas: pour eux, le site n'avait qu'une
 * page, sans un mot dedans.
 *
 * COMMENT. L'application elle-même est rendue dans jsdom, adresse par adresse,
 * puis on garde son `<head>` et le texte de `<main>`. Rien n'est recopié à la
 * main: le HTML dit ce que la page dit, dans sa langue.
 *
 * CE QUE VOIT UN VISITEUR: rien de changé. Le texte vit dans `#root`, masqué
 * dès que JavaScript tourne (`html.js`), et React le remplace en montant.
 *
 * Une page vide ou sans titre fait ÉCHOUER le build: une page de repli
 * silencieuse nous ramènerait au point de départ sans que personne le voie.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { build } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const ORIGIN = 'https://qwillio.com';
const MIN_TEXT = 150; // Contact, un formulaire, en compte 186
const OUT = path.join(ROOT, 'node_modules', '.prerender');

const shell = readFileSync(path.join(DIST, 'index.html'), 'utf8');
if (!shell.includes('<div id="root"></div>')) throw new Error('dist/index.html est déjà prérendu: relancer `npx vite build` avant ce script');

/* L'application compilée pour Node, dépendances comprises (react-router et
   d'autres sont en CommonJS, que Node ne sait pas importer par nom). Compilée
   AVANT que les globales du navigateur ne soient posées: Vite et ses greffons
   se croiraient sinon dans une page. */
process.env.NODE_ENV = 'production';
await build({
  root: ROOT, logLevel: 'error', configFile: false,
  resolve: { alias: { '@': path.join(ROOT, 'src') } },
  esbuild: { jsx: 'automatic' },
  define: { 'process.env.NODE_ENV': '"production"' },
  ssr: { noExternal: true, target: 'node' },
  build: { ssr: 'src/prerender-entry.tsx', outDir: OUT, emptyOutDir: true, minify: false, copyPublicDir: false },
});

/* Un vrai <head> de page, posé avant que l'application ne démarre. */
const dom = new JSDOM('<!DOCTYPE html><html><head></head><body><div id="root"></div></body></html>', {
  url: `${ORIGIN}/`,
  pretendToBeVisual: true,
  virtualConsole: new VirtualConsole(),
});
const { window } = dom;

/* Ce que jsdom n'a pas et que les pages demandent en montant. */
class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
window.matchMedia = (media) => ({
  /* mouvement réduit: chaque section rend son contenu final, sans attendre un défilement */
  matches: /prefers-reduced-motion/.test(media), media, onchange: null,
  addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
});
window.IntersectionObserver = Observer;
window.ResizeObserver = Observer;
window.scrollTo = () => {};
window.HTMLCanvasElement.prototype.getContext = () => null;
window.HTMLMediaElement.prototype.play = async () => {};
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
window.fetch = async () => { throw new Error('pas de réseau pendant le prérendu'); };

for (const key of Object.getOwnPropertyNames(window)) {
  if (key in globalThis || key.startsWith('_')) continue;
  Object.defineProperty(globalThis, key, { configurable: true, get: () => window[key], set: (v) => { window[key] = v; } });
}
for (const [key, value] of Object.entries({
  window, self: window, document: window.document, navigator: window.navigator,
  localStorage: window.localStorage, sessionStorage: window.sessionStorage,
  Event: window.Event, CustomEvent: window.CustomEvent, EventTarget: window.EventTarget,
  fetch: window.fetch,
})) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (s) => esc(s).replace(/"/g, '&quot;');

const KEEP = new Set(['H1', 'H2', 'H3', 'H4', 'P', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'CAPTION', 'DL', 'DT', 'DD', 'A', 'SECTION', 'ARTICLE', 'NAV', 'STRONG', 'BLOCKQUOTE', 'TIME']);
const DROP = new Set(['SCRIPT', 'STYLE', 'SVG', 'CANVAS', 'VIDEO', 'AUDIO', 'IFRAME', 'INPUT', 'TEXTAREA', 'SELECT', 'NOSCRIPT', 'TEMPLATE']);
const BLOCK = new Set(['DIV', 'BUTTON', 'HEADER', 'FOOTER', 'FIGURE', 'LABEL', 'FORM', 'SPAN']);

/** Le texte et sa structure, sans classes, sans images, sans décor. */
function distill(node) {
  if (node.nodeType === 3) return esc(node.textContent.replace(/\s+/g, ' '));
  if (node.nodeType !== 1) return '';
  const tag = node.tagName.toUpperCase();
  if (DROP.has(tag) || node.getAttribute('aria-hidden') === 'true') return '';
  if (tag === 'IMG') return node.alt ? `${esc(node.alt)} ` : '';
  if (tag === 'BR') return ' ';
  const inner = [...node.childNodes].map(distill).join('');
  if (!inner.trim()) return '';
  if (tag === 'A') {
    const href = node.getAttribute('href');
    return href && !href.startsWith('#') ? ` <a href="${attr(localize(href))}">${inner.trim()}</a> ` : inner;
  }
  if (KEEP.has(tag)) { const t = tag.toLowerCase(); return `<${t}>${inner.trim()}</${t}>`; }
  return BLOCK.has(tag) ? ` ${inner} ` : inner;
}

let localize = (href) => href;
const tidy = (html) => html.replace(/\s{2,}/g, ' ').replace(/> </g, '><').trim();
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function setTag(html, pattern, tag) {
  if (!pattern.test(html)) throw new Error(`index.html ne porte plus ${pattern}`);
  return html.replace(pattern, () => tag);
}
const metaRe = (kind, name) => new RegExp(`<meta ${kind}="${name}" content="[^"]*"\\s*/?>`);

try {
  const { mountPage, localizedPath, splitLocale, PRERENDER_PATHS } = await import(pathToFileURL(path.join(OUT, 'prerender-entry.js')).href);
  const paths = process.argv.length > 2 ? process.argv.slice(2) : PRERENDER_PATHS;
  const seen = new Map();

  for (const url of paths) {
    const { document } = window;
    /* Sans JavaScript, « /pricing » mène à la page anglaise: chaque lien pointe la même langue. */
    localize = (href) => (href.startsWith('/') ? localizedPath(href, splitLocale(url).locale ?? 'en') : href);
    document.head.innerHTML = '';
    document.getElementById('root').innerHTML = '';
    window.history.replaceState(null, '', url);
    const unmount = await mountPage(url, document.getElementById('root'));

    let body = '', last = -1;
    for (let i = 0; i < 200; i += 1) {
      await sleep(10);
      const main = document.querySelector('main');
      const canonical = document.querySelector('link[rel="canonical"]');
      body = main && canonical ? tidy(distill(main)) : '';
      if (body.length > MIN_TEXT && body.length === last) break;
      last = body.length;
    }
    const footer = document.querySelector('footer');
    const links = footer ? `<footer>${tidy(distill(footer))}</footer>` : '';
    const title = document.title;
    const pick = (s, a = 'content') => document.querySelector(s)?.getAttribute(a) ?? '';
    const description = pick('meta[name="description"]');
    const canonical = pick('link[rel="canonical"]', 'href');
    const lang = document.documentElement.lang;
    if (textOf(body).length < MIN_TEXT || !/<h1>/.test(body) || !title || !description || !canonical) {
      throw new Error(`${url}: page vide ou incomplète (texte ${textOf(body).length}, titre « ${title} », canonique « ${canonical} »)`);
    }
    if (window.location.pathname !== url) throw new Error(`${url} a redirigé vers ${window.location.pathname}`);

    /* Un lien partagé vers qwillio.com s'affiche en français, la langue de nos
       clients; la page elle-même garde la version internationale. */
    const share = url === '/' ? {} : { t: title, d: description };
    const locale = lang.startsWith('nl') ? 'nl_BE' : lang.startsWith('en') ? 'en_US' : 'fr_BE';

    let html = shell;
    html = setTag(html, /<html lang="[^"]*">/, `<html lang="${lang}">`);
    html = setTag(html, /<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
    html = setTag(html, metaRe('name', 'description'), `<meta name="description" content="${attr(description)}" />`);
    if (share.t) {
      html = setTag(html, metaRe('property', 'og:title'), `<meta property="og:title" content="${attr(share.t)}" />`);
      html = setTag(html, metaRe('property', 'og:description'), `<meta property="og:description" content="${attr(share.d)}" />`);
      html = setTag(html, metaRe('name', 'twitter:title'), `<meta name="twitter:title" content="${attr(share.t)}" />`);
      html = setTag(html, metaRe('name', 'twitter:description'), `<meta name="twitter:description" content="${attr(share.d)}" />`);
      html = setTag(html, metaRe('property', 'og:locale'), `<meta property="og:locale" content="${locale}" />`);
    }
    html = setTag(html, metaRe('property', 'og:url'), `<meta property="og:url" content="${attr(canonical)}" />`);
    const alternates = [...document.querySelectorAll('link[rel="alternate"][hreflang]')]
      .map((l) => `<link rel="alternate" hreflang="${l.getAttribute('hreflang')}" href="${attr(l.getAttribute('href'))}" data-qw-hreflang="" />`);
    html = setTag(html, /<link rel="canonical" href="[^"]*"\s*\/?>/, [`<link rel="canonical" href="${attr(canonical)}" />`, ...alternates].join('\n    '));
    const jsonld = [...document.querySelectorAll('script[type="application/ld+json"]')]
      .map((s) => `<script type="application/ld+json"${s.id ? ` id="${s.id}"` : ''}>${s.textContent.replace(/</g, '\\u003c')}</script>`);
    if (jsonld.length) html = setTag(html, /<\/head>/, `${jsonld.join('\n')}\n</head>`);
    html = setTag(html, /<div id="root"><\/div>/, `<div id="root"><main data-prerendered>${body}</main>${links}</div>`);

    const key = `${canonical}|${lang}`;
    if (seen.has(key)) console.warn(`  même canonique: ${url} et ${seen.get(key)}`);
    seen.set(key, url);

    const dir = path.join(DIST, url);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'index.html'), html);
    unmount();
  }

  /* Tout ce qui n'est pas une page publique (portail, connexion, adresse
     inconnue): la coquille vide, SANS canonique, sinon elle se déclarerait
     copie de l'accueil. */
  writeFileSync(path.join(DIST, 'app.html'), shell.replace(/\s*<link rel="canonical" href="[^"]*"\s*\/?>/, ''));
  console.log(`prérendu: ${paths.length} pages`);
} finally {
  rmSync(OUT, { recursive: true, force: true });
}
/* Les pages laissent des minuteurs (carrousels, horloges): on sort sans les attendre. */
process.exit(0);
