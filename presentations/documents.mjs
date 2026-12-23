/**
 * Les documents longs (guides, contrats, brochures) dans la charte des decks.
 *
 * Un deck est fait de planches de hauteur fixe ; un contrat ne l'est pas : ses
 * articles coulent d'une page à l'autre. Ce gabarit garde donc la COUVERTURE
 * des decks telle quelle (registre sombre, halo mauve, logo, titre avec un mot
 * en serif italique) puis laisse le texte couler sur des pages A4 claires, avec
 * le même pied de page que les planches (logo, libellé, numéro).
 *
 * La source reste le Markdown du dépôt (`contrats/`, `emails/partenaires/`) :
 * un contrat se relit et se corrige dans un éditeur, pas dans un gabarit.
 * Les notes internes (« ## Notes pour l'usage interne ») ne sont jamais
 * imprimées.
 *
 *   node presentations/documents.mjs            # les quatre PDF, dans presentations/pdf/
 *   node presentations/documents.mjs contrat-affilie
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { BRAND } from './content.mjs';
import { frame, mark, frenchSpacing, serifWords } from './render.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const BUILD = join(HERE, 'build');
const PDF = join(HERE, 'pdf');
const CHROME = process.env.CHROME_PATH ?? '/opt/pw-browsers/chromium';

export const DOCUMENTS = [
  {
    slug: 'guide-affilie',
    source: 'emails/partenaires/guide-affilie.md',
    label: 'Programme affilié',
    eyebrow: 'Programme affilié',
    title: 'Recommandez Qwillio,<br>touchez <i>30 %</i>.',
    lead: 'Sur chaque facture payée par les clients que vous apportez, aussi longtemps qu’ils restent abonnés. Sans plafond, sans minimum.',
  },
  {
    slug: 'contrat-affilie',
    source: 'contrats/affilie.md',
    label: 'Contrat d’affiliation',
    eyebrow: 'Contrat',
    title: 'Contrat<br>d’<i>affiliation</i>.',
    lead: 'Les règles du programme affilié Qwillio : rattachement d’un client, commission, versement, obligations et fin du contrat.',
  },
  {
    slug: 'brochure-fiduciaire',
    source: 'emails/partenaires/brochure-fiduciaire.md',
    label: 'Programme partenaire fiduciaire',
    eyebrow: 'Cabinets fiduciaires',
    title: 'Vos clients ratent des appels.<br>Vous touchez <i>20 %</i>.',
    lead: 'Une commission récurrente sur chaque client que votre cabinet recommande, tant qu’il reste abonné. Sans exclusivité, sans engagement de volume.',
  },
  {
    slug: 'contrat-fiduciaire',
    source: 'contrats/partenaire-fiduciaire.md',
    label: 'Contrat partenaire fiduciaire',
    eyebrow: 'Contrat',
    title: 'Contrat de<br><i>partenariat</i>.',
    lead: 'Accord d’apport d’affaires entre Qwillio et un cabinet qui recommande la solution à ses clients.',
  },
];

/* ── Markdown → HTML, juste ce que nos documents emploient ─────────── */

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');
}

function markdown(md) {
  const lines = md.split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (/^---+\s*$/.test(line)) { out.push('<hr>'); i++; continue; }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const level = Math.min(h[1].length + 1, 4);
      out.push(`<h${level}>${inline(h[2])}</h${level}>`);
      i++;
      continue;
    }
    if (line.startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
      const cells = (r) => r.replace(/^\||\|\s*$/g, '').split('|').map((c) => c.trim());
      const align = cells(rows[1]).map((c) => (c.endsWith(':') ? ' class="num"' : ''));
      const head = cells(rows[0]);
      const body = rows.slice(2).map(cells);
      const empty = head.every((c) => !c);
      out.push(
        `<table${empty ? ' class="sign"' : ''}>${
          empty ? '' : `<thead><tr>${head.map((c, k) => `<th${align[k]}>${inline(c)}</th>`).join('')}</tr></thead>`
        }<tbody>${body
          .map((r) => `<tr>${r.map((c, k) => `<td${align[k]}>${inline(c)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`,
      );
      continue;
    }
    const list = line.match(/^(\s*)(- |\d+\. )/);
    if (list) {
      const ordered = /\d/.test(list[2]);
      const items = [];
      while (i < lines.length && /^\s*(- |\d+\. )/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*(- |\d+\. )/, ''));
        i++;
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>${items.map((t) => `<li>${inline(t)}</li>`).join('')}</${tag}>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#|\||---|\s*(- |\d+\. ))/.test(lines[i])) para.push(lines[i++]);
    out.push(`<p>${inline(para.join(' '))}</p>`);
  }
  return group(out);
}

/**
 * Rien ne se coupe au milieu d'une idée. Chaque section (un titre et ce qui le
 * suit) et chaque article de contrat (son paragraphe et sa liste) devient un
 * bloc insécable : s'il ne tient plus en bas de page, il passe entier à la page
 * suivante. Une section plus haute qu'une page se découpe alors entre ses
 * sous-blocs, jamais au milieu d'un paragraphe, d'un tableau ou d'une puce.
 */
function group(blocks) {
  const sections = [];
  let cur = null;
  for (const b of blocks) {
    if (b.startsWith('<h2') || !cur) {
      cur = [];
      sections.push(cur);
    }
    cur.push(b);
  }
  return sections
    .map((sec) => {
      const units = [];
      for (const b of sec) {
        const prev = units[units.length - 1];
        const opensArticle = /^<p><strong>Article/.test(b);
        const isList = /^<(ul|ol)>/.test(b);
        /* Une liste ou un tableau reste avec la phrase qui l'introduit, et un
           titre de section avec ce qui le suit. */
        if (prev && !opensArticle && (isList || b.startsWith('<table') || /^<h[234]/.test(prev[prev.length - 1]))) {
          prev.push(b);
        } else {
          units.push([b]);
        }
      }
      return `<section class="sec">\n${units.map((u) => `<div class="keep">${u.join('\n')}</div>`).join('\n')}\n</section>`;
    })
    .join('\n');
}

/** Ce que le lecteur n'a pas à voir : notes internes, consignes d'impression, titre déjà en couverture. */
function clean(md) {
  return md
    .split(/\n## Notes pour l'usage interne/)[0]
    .replace(/^\*\*Format d'impression\*\*[^\n]*\n/m, '')
    .replace(/^\*\*Objet\*\*[^\n]*\n/m, '')
    .replace(/^\*\*Public\*\*[^\n]*\n/m, '')
    .replace(/^Ce contrat est délibérément court[^\n]*\n/m, '')
    .replace(/^# [^\n]*\n/m, '')
    .replace(/^\s*---\s*\n/, '');
}

function cover(doc, today) {
  return frame({
    label: doc.label,
    tone: 'cover slide--dark',
    veil: 'glow',
    foot: false,
    body: `
    <div class="lockup">${mark('lockup__mark')}<span class="lockup__word">${BRAND.name}</span></div>
    <div class="cover__mid">
      <p class="eyebrow">${doc.eyebrow}</p>
      <h1 class="display">${doc.title}</h1>
      <p class="lead cover__lead">${doc.lead}</p>
    </div>
    <div class="cover__meta">
      <span><strong>${BRAND.site}</strong></span>
      <span>${today}</span>
    </div>`,
  });
}

export function renderDocument(doc, { today, cssHref = '../assets/doc-a4.css' }) {
  const body = markdown(clean(readFileSync(join(ROOT, doc.source), 'utf8')));
  /* Le mot en serif italique (`<i>`) : même conversion que les decks. */
  return frenchSpacing(serifWords(`<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Qwillio · ${doc.label}</title>
<link rel="stylesheet" href="${cssHref}">
<style>@page doc { @bottom-left { content: "QWILLIO  ·  ${doc.label.toUpperCase().replace(/’/g, "'")}"; } }</style>
</head>
<body>
${cover(doc, today)}
<main class="doc">
${body}
</main>
</body>
</html>
`));
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const targets = only.length ? DOCUMENTS.filter((d) => only.includes(d.slug)) : DOCUMENTS;
  const today = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(new Date());
  mkdirSync(BUILD, { recursive: true });
  mkdirSync(PDF, { recursive: true });
  for (const doc of targets) {
    const html = join(BUILD, `${doc.slug}.html`);
    writeFileSync(html, renderDocument(doc, { today }));
    const out = join(PDF, `qwillio-${doc.slug}.pdf`);
    execFileSync(
      CHROME,
      ['--headless', '--disable-gpu', '--no-sandbox', '--no-pdf-header-footer', '--disable-dbus',
        '--virtual-time-budget=3000', `--print-to-pdf=${out}`, `file://${html}`],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
    console.log(`✓ ${out.replace(ROOT + '/', '')}`);
  }
}
