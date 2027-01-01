import { describe, expect, it } from 'vitest';
import privacy from './Privacy.tsx?raw';
import gdpr from './Gdpr.tsx?raw';
import sla from './Sla.tsx?raw';
import securite from './Securite.tsx?raw';
import dpa from './Dpa.tsx?raw';
import mentions from './MentionsLegales.tsx?raw';
import app from '../../../App.tsx?raw';
import footer from '../../../components/v2/FooterV2.tsx?raw';
import robots from '../../../../public/robots.txt?raw';
import sitemap from '../../../../public/sitemap.xml?raw';
import vercel from '../../../../vercel.json?raw';
import about from '../About.tsx?raw';

const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('pages de confiance', () => {
  it('ne promettent rien que le code ou l’hébergement ne prouve', () => {
    for (const src of [privacy, gdpr, sla, securite, dpa, mentions].map(stripComments)) {
      for (const claim of ['AES-256', 'SOC 2', '99,9', '99.9', 'VOICE_RUNTIME', 'chiffrement au repos et en transit']) {
        expect(src).not.toContain(claim);
      }
    }
  });

  it('dit la vérité sur les cookies: parrainage et rejeu sous consentement', () => {
    const p = stripComments(privacy);
    expect(p).toContain('REFERRAL_WINDOW_DAYS');
    expect(p).toContain('Sentry');
    expect(p).not.toContain('Nous utilisons uniquement des cookies essentiels');
    expect(stripComments(gdpr)).not.toContain('Aucun bandeau de cookies');
  });

  it("n'annonce pas une région de base de données non vérifiée", () => {
    expect(privacy).toContain('DATABASE_REGION');
    expect(securite).toContain('DATABASE_REGION');
  });

  it('les nouvelles pages sont routées, liées depuis le pied de page et dans le sitemap', () => {
    for (const path of ['/securite', '/dpa', '/mentions-legales']) {
      expect(app).toContain(`path="${path.slice(1)}"`);
      expect(footer).toContain(`'${path}'`);
      for (const l of ['fr', 'nl']) expect(sitemap).toContain(`https://qwillio.com/${l}${path}</loc>`);
    }
  });

  it('les pages légales sont indexables', () => {
    expect(robots).not.toMatch(/Disallow: \/(privacy|terms|gdpr)\b/);
    // Seules les pages personnelles des prospects et les rendez-vous se cachent des moteurs.
    const hidden = (JSON.parse(vercel).headers as { source: string; headers: { value: string }[] }[])
      .filter((h) => h.headers.some((x) => x.value.includes('noindex'))).map((h) => h.source);
    expect(hidden).toEqual(['/(p|rdv)/(.*)']);
    for (const src of [privacy, gdpr]) expect(src).not.toContain('noindex: true');
  });

  it("une adresse inconnue répond une 404, plus une redirection vers l'accueil", () => {
    expect(app).not.toContain('<Route path="*" element={<Navigate to="/" />} />');
    expect(app).toContain('<NotFound />');
    expect(sitemap).not.toContain('https://qwillio.com/agent</loc>');
    expect(vercel).not.toContain('"destination": "/demo.html"');
  });

  it("le JSON-LD de l'à-propos ne revendique ni l'Amérique du Nord ni une date de fondation", () => {
    expect(about).not.toContain('North America');
    expect(about).not.toContain('foundingDate');
  });
});
