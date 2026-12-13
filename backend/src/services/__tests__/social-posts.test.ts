import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { parseCalendar, parseCaptions, pickPost, brusselsToday, chooseAttachments } from '../social-posts.service';

/**
 * Les posts sont lus sur GitHub tels que le dépôt les porte : ces tests lisent
 * les VRAIS fichiers du dépôt, pour qu'un changement de forme du calendrier ou
 * des légendes fasse tomber le test au lieu de faire répondre « pas de post ».
 */
const root = join(__dirname, '../../../../contenus-a-publier');

describe('calendrier', () => {
  const entries = parseCalendar(readFileSync(join(root, 'CALENDRIER.txt'), 'utf8'));

  it('lit chaque ligne, avec la date, l’heure et le titre', () => {
    expect(entries.length).toBeGreaterThanOrEqual(19);
    expect(entries[0]).toEqual({ num: '01', date: '2026-11-17', time: '19:00', kind: 'vidéo', title: 'Double appel (restaurant)' });
    expect(entries.find(e => e.num === '16')).toMatchObject({ date: '2027-01-01', time: '12:00' });
  });

  it('chaque post du calendrier a son dossier', () => {
    const folders = readdirSync(root);
    for (const e of entries) expect(folders.some(f => f.startsWith(`${e.num}_`))).toBe(true);
  });

  it('sans post ce jour-là, donne le précédent et le suivant', () => {
    const r = pickPost(entries, '2026-12-13');
    expect(r.exact).toBeNull();
    expect(r.previous?.date).toBe('2026-12-11');
    expect(r.next?.date).toBe('2026-12-14');
    expect(pickPost(entries, '2026-12-14').exact?.num).toBe('10');
  });
});

describe('légendes', () => {
  it('découpe A-POSTER.txt par réseau, avec le fichier et la légende entière', () => {
    const caps = parseCaptions(readFileSync(join(root, '02_ven-20-nov_photo-votre-gsm-sonne-dabord/A-POSTER.txt'), 'utf8'));
    expect(caps.map(c => c.network)).toEqual(['INSTAGRAM', 'FACEBOOK', 'TIKTOK', 'LINKEDIN']);
    expect(caps[3].file).toBe('Publication avec linkedin.png.');
    expect(caps[3].caption).toMatch(/^La question qu'on nous pose le plus/);
    expect(caps[3].caption).toMatch(/#Belgique #indépendant #PME$/);
  });
});

describe('pièces jointes', () => {
  it('joint les images et la vidéo du fil, et met le reste en lien', () => {
    const { attach, links } = chooseAttachments([
      { name: 'couverture.jpg', size: 100_000, url: 'u1' },
      { name: 'reel-tiktok-story.mp4', size: 9_000_000, url: 'u2' },
      { name: 'instagram-facebook-linkedin.mp4', size: 7_000_000, url: 'u3' },
    ]);
    expect(attach.map(f => f.name)).toEqual(['couverture.jpg', 'instagram-facebook-linkedin.mp4']);
    expect(links.map(f => f.name)).toEqual(['reel-tiktok-story.mp4']);
  });

  it('une vidéo trop lourde part en lien, pas en pièce jointe', () => {
    const { attach, links } = chooseAttachments([{ name: 'instagram-facebook-linkedin.mp4', size: 30_000_000, url: 'u' }]);
    expect(attach).toHaveLength(0);
    expect(links).toHaveLength(1);
  });
});

it('aujourd’hui se lit à Bruxelles, pas en UTC', () => {
  expect(brusselsToday(new Date('2026-12-13T23:30:00Z'))).toBe('2026-12-14');
});
