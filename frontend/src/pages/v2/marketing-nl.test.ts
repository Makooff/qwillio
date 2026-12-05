import { describe, expect, it } from 'vitest';

/* Une page traduite ne garde aucun choix à deux branches français/anglais:
   `isFr ? 'x' : 'y'` sert le français au lecteur néerlandais sans que rien ne
   le signale. Chaque texte passe par `tr(fr, en, nl)`, qui exige les trois
   langues au compilateur. Le test fige les pages déjà traduites, pour qu'une
   phrase ajoutée en deux langues seulement fasse tomber la CI. */
const sources = import.meta.glob(
  [
    './Home.tsx',
    './Pricing.tsx',
    './Vertical.tsx',
    './About.tsx',
    './Contact.tsx',
    './Faq.tsx',
    './auth/*.tsx',
    '../../components/v2/NavV2.tsx',
    '../../components/v2/FooterV2.tsx',
    '../../components/v2/LegalShell.tsx',
    '../../components/v2/MarketingSections.tsx',
    '../../components/v2/HeroPhones.tsx',
  ],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>;

/* Le blog n'a que ses champs d'article en deux langues: les articles ne sont
   pas traduits et retombent sur le français. */
import blog from './Blog.tsx?raw';

describe('Translated marketing pages have a Dutch branch for every French string', () => {
  it('loads the files', () => {
    expect(Object.keys(sources).length).toBeGreaterThanOrEqual(15);
  });

  for (const [file, src] of Object.entries(sources)) {
    if (file.endsWith('.test.tsx')) continue;
    it(`${file} has no two-way French/English choice`, () => {
      expect(src).not.toMatch(/\bisFr\s*\?/);
      expect(src).not.toMatch(/lang === 'fr' \?/);
    });
  }

  it('the blog index only keeps two-way choices for untranslated article fields', () => {
    const lines = blog.split('\n').filter((l) => /\bisFr\s*\?/.test(l));
    for (const line of lines) expect(line).toMatch(/article\./);
  });
});
