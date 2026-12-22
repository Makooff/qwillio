import { describe, expect, it } from 'vitest';
import llms from '../../public/llms.txt?raw';
import llmsFull from '../../public/llms-full.txt?raw';
import robots from '../../public/robots.txt?raw';
import indexHtml from '../../index.html?raw';
import faq from '../pages/v2/Faq.tsx?raw';
import { PLAN_MINUTES, PLAN_MONTHLY_EUR, PLAN_OVERAGE_EUR, PLAN_TRIAL_MINUTES } from '../pages/v2/pricing-plans';
import { PRERENDER_PATHS } from './public-paths';

/* Ce que Google et les assistants IA lisent de nous sans ouvrir le site. Ces
   fichiers sont écrits à la main: ils ont annoncé 149 €, 497 $ et 1 297 $ des
   mois après la fin de cette grille. */
const plans = Object.keys(PLAN_MONTHLY_EUR) as (keyof typeof PLAN_MONTHLY_EUR)[];
const en = (n: number) => n.toLocaleString('en-US');

describe('Files read by AI assistants', () => {
  it('state the current price, minutes and overage of every plan', () => {
    for (const p of plans) {
      const name = p[0].toUpperCase() + p.slice(1);
      expect(llms).toContain(`| ${name} | €${en(PLAN_MONTHLY_EUR[p])} | ${en(PLAN_MINUTES[p])} | €${PLAN_OVERAGE_EUR[p].toFixed(2)} |`);
    }
    const row = (label: string, f: (p: (typeof plans)[number]) => string) => `| ${label} | ${plans.map(f).join(' | ')} |`;
    expect(llmsFull).toContain(row('Price per month', (p) => `€${en(PLAN_MONTHLY_EUR[p])}`));
    expect(llmsFull).toContain(row('Minutes included', (p) => en(PLAN_MINUTES[p])));
    expect(llmsFull).toContain(row('Extra minute', (p) => `€${PLAN_OVERAGE_EUR[p].toFixed(2)}`));
    expect(llmsFull).toContain(row('Trial minutes (7 days)', (p) => String(PLAN_TRIAL_MINUTES[p])));
  });

  it('carry no figure, customer result or certification that nothing supports', () => {
    for (const text of [llms, llmsFull]) {
      expect(text).not.toMatch(/\$\d|149|CSAT|HIPAA|SOC 2|Founded|SAML|Vapi|Ashley|15 minutes|per-call rate|cannot tell/i);
      expect(text).not.toContain('\u2014');
    }
  });

  it('only link to pages that exist', () => {
    for (const text of [llms, llmsFull]) {
      const links = [...text.matchAll(/https:\/\/qwillio\.com(\/[\w/-]*)?(?![\w./-]*\.(?:txt|xml|svg))/g)].map((m) => m[1] || '/');
      expect(links.filter((l) => !PRERENDER_PATHS.includes(l))).toEqual([]);
    }
  });
});

describe('Structured data and FAQ', () => {
  it('index.html carries valid JSON-LD with the current prices, and no page-specific block', () => {
    const blocks = [...indexHtml.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    expect(blocks.map((b) => b['@type'])).toEqual(['Organization', 'WebSite', 'Service', 'SoftwareApplication']);
    const offers = blocks[2].hasOfferCatalog.itemListElement;
    expect(offers.map((o: { price: string }) => Number(o.price))).toEqual(plans.map((p) => PLAN_MONTHLY_EUR[p]));
    offers.forEach((o: { description: string }, i: number) => {
      const digits = o.description.replace(/\s/g, '');
      expect(digits.startsWith(`${PLAN_MINUTES[plans[i]]}minutes`)).toBe(true);
      expect(o.description).toContain(PLAN_OVERAGE_EUR[plans[i]].toFixed(2).replace('.', ','));
    });
  });

  it('the English FAQ quotes the current minutes', () => {
    const answer = faq.split('How much does it cost?')[1].split('},')[0];
    for (const p of plans.slice(1)) expect(answer).toContain(`(${en(PLAN_MINUTES[p])} min)`);
  });
});

describe('robots.txt', () => {
  it('gives named crawlers the same private paths as everyone', () => {
    const groups = robots.split('\n').filter((l) => /^(User-agent|Allow|Disallow)/.test(l)).join('\n').match(/(?:User-agent:.*\n)+(?:(?:Allow|Disallow):.*(?:\n|$))+/g)!;
    expect(groups).toHaveLength(1);
    for (const line of ['User-agent: *', 'User-agent: GPTBot', 'User-agent: ClaudeBot', 'User-agent: PerplexityBot', 'Disallow: /dashboard', 'Disallow: /admin', 'Disallow: /api/']) {
      expect(groups[0]).toContain(line);
    }
  });
});
