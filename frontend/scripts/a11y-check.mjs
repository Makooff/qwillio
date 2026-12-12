#!/usr/bin/env node
/**
 * Audit d'accessibilité (WCAG 2.2 AA) du site public, des pages d'accès et
 * d'une page du portail, par axe-core injecté dans Chromium (Playwright).
 *
 * Il tourne sur un BUILD servi par `vite preview`, jamais sur le serveur de
 * développement: le DOM que voit un visiteur est celui du build, et les
 * avertissements de React en développement ajoutent du bruit sans rien dire
 * de ce qui part en production.
 *
 *   npm run build            # ou: npx vite build
 *   npm run a11y             # lance `vite preview` lui-même sur le port 4174
 *   A11Y_URL=http://localhost:4174 npm run a11y   # contre un preview déjà lancé
 *   npm run a11y -- --json   # sortie machine
 *
 * Chaque page est vue dans les DEUX thèmes (clé `qwillio.theme` de
 * `stores/themeStore.ts`), parce qu'un contraste juste en clair peut tomber en
 * sombre: les sept jetons de surface et de texte s'inversent, la marque non.
 *
 * L'API est simulée (`page.route`): un audit d'accessibilité ne doit pas
 * dépendre d'un serveur qui dort sur Render. Code de sortie 1 s'il reste une
 * violation `serious` ou `critical`.
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from '@playwright/test';

const require = createRequire(import.meta.url);
const AXE_SOURCE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const PORT = Number(process.env.A11Y_PORT || 4174);
const EXTERNAL = process.env.A11Y_URL;
const BASE = (EXTERNAL || `http://localhost:${PORT}`).replace(/\/$/, '');
const API = 'https://qwillio-eu.onrender.com/api';
const JSON_OUT = process.argv.includes('--json');

/** Pages publiques (sans session) et page du portail (session simulée). */
const PAGES = [
  { path: '/', name: 'home' },
  { path: '/nl', name: 'home-nl' },
  { path: '/pricing', name: 'pricing' },
  { path: '/login', name: 'login' },
  { path: '/register', name: 'register' },
  { path: '/forgot-password', name: 'forgot-password' },
  { path: '/dashboard', name: 'portal', auth: true },
];
const THEMES = ['light', 'dark'];

const CLIENT_USER = {
  id: 'user-a11y', email: 'a11y@qwillio.com', name: 'A11y Client',
  role: 'client', onboardingCompleted: true,
};

const json = (route, body) =>
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

async function mockApi(page, auth) {
  // Le filet en premier: Playwright essaie les routes de la DERNIÈRE à la première.
  await page.route(`${API}/**`, route =>
    route.request().method() === 'GET' ? json(route, {}) : json(route, { success: true }));
  if (auth) {
    await page.route(`${API}/auth/me`, route => json(route, CLIENT_USER));
    await page.route(`${API}/my-dashboard/overview`, route => json(route, {
      client: { businessName: 'Salon Test', planType: 'starter', isTrial: false },
      stats: { totalCalls: 0, leads: 0 },
    }));
  } else {
    await page.route(`${API}/auth/me`, route => route.fulfill({ status: 401, body: '{}' }));
  }
  // Polices et traqueurs tiers: hors du périmètre, et lents sans réseau.
  await page.route(/^https:\/\/(?!qwillio-eu\.onrender\.com)/, route => route.abort());
}

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { if ((await fetch(url)).ok) return; } catch { /* pas encore prêt */ }
    await new Promise(r => setTimeout(r, 300));
  }
  throw new Error(`Le preview ne répond pas sur ${url}`);
}

async function audit(browser, { path, name, auth }, theme) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    colorScheme: theme,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  await page.addInitScript(([t, withAuth]) => {
    localStorage.setItem('qwillio.theme', t);
    if (withAuth) localStorage.setItem('token', 'jeton-a11y');
  }, [theme, Boolean(auth)]);
  await mockApi(page, auth);
  await page.goto(BASE + path, { waitUntil: 'networkidle' }).catch(() => {});
  // Le premier rendu d'un build froid peut arriver après networkidle: on attend
  // le contenu (un <main> et un titre) plutôt qu'une durée fixe.
  await page.waitForSelector('main h1, main h2, h1', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  await page.addScriptTag({ content: AXE_SOURCE });
  const result = await page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    const r = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
      resultTypes: ['violations'],
    });
    return r.violations.map(v => ({
      id: v.id, impact: v.impact, help: v.help,
      nodes: v.nodes.slice(0, 40).map(n => ({ target: n.target.join(' '), summary: n.failureSummary })),
      count: v.nodes.length,
    }));
  });
  const lang = await page.evaluate(() => document.documentElement.lang);
  const url = page.url();
  await context.close();
  return { page: name, path, theme, url, lang, violations: result };
}

/**
 * Chromium de Playwright, ou, si la version installée ne correspond pas au
 * paquet (cas des images où les navigateurs sont préinstallés), le premier
 * Chromium trouvé sous PLAYWRIGHT_BROWSERS_PATH. `A11Y_CHROME` force un chemin.
 */
async function launchBrowser() {
  if (process.env.A11Y_CHROME) return chromium.launch({ executablePath: process.env.A11Y_CHROME });
  try {
    return await chromium.launch();
  } catch (err) {
    const root = process.env.PLAYWRIGHT_BROWSERS_PATH;
    if (!root || !existsSync(root)) throw err;
    for (const dir of readdirSync(root).filter(d => d.startsWith('chromium_headless_shell-')).sort().reverse()) {
      const exe = `${root}/${dir}/chrome-headless-shell-linux64/chrome-headless-shell`;
      if (existsSync(exe)) return chromium.launch({ executablePath: exe });
    }
    throw err;
  }
}

async function main() {
  let server;
  if (!EXTERNAL) {
    server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
      stdio: 'ignore', detached: true,
    });
    await waitForServer(BASE);
  }
  const browser = await launchBrowser();
  const reports = [];
  try {
    for (const p of PAGES) for (const t of THEMES) reports.push(await audit(browser, p, t));
  } finally {
    await browser.close();
    if (server) { try { process.kill(-server.pid); } catch { server.kill(); } }
  }

  let blocking = 0;
  if (JSON_OUT) {
    console.log(JSON.stringify(reports, null, 2));
  } else {
    for (const r of reports) {
      const total = r.violations.reduce((n, v) => n + v.count, 0);
      console.log(`\n${r.page} [${r.theme}] ${r.path} -> ${new URL(r.url).pathname} lang=${r.lang} -> ${r.violations.length} règles, ${total} nœuds`);
      for (const v of r.violations) {
        console.log(`  - ${v.impact} ${v.id} (${v.count}): ${v.help}`);
        for (const n of v.nodes.slice(0, 3)) console.log(`      ${n.target}`);
      }
    }
  }
  for (const r of reports) for (const v of r.violations) {
    if (v.impact === 'serious' || v.impact === 'critical') blocking += v.count;
  }
  if (!JSON_OUT) console.log(`\nViolations serious/critical: ${blocking}`);
  process.exit(blocking > 0 ? 1 : 0);
}

main().catch(err => { console.error(err); process.exit(2); });
