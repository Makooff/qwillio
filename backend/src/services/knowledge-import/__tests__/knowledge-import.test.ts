import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import zlib from 'zlib';
import { assertPublicUrl, isPrivateAddress, safeFetchText, UnsafeUrlError } from '../../../utils/safe-fetch';
import { htmlToText, extractLinks } from '../html-text';
import { parseRobots, isAllowed } from '../robots';
import { crawlSite } from '../crawler';
import { docxToText } from '../docx-text';
import { keepGrounded, numbersBacked, proposeKnowledge } from '../proposer';
import { knowledgePreset } from '../../../config/knowledge-presets';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');
const publicDns = async () => ['93.184.216.34'];
const html = (body: string, status = 200, headers: Record<string, string> = {}) =>
  new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', ...headers } });

function site(pages: Record<string, string | Response>) {
  return vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input));
    const page = pages[url.pathname];
    if (page instanceof Response) return page;
    if (page === undefined) return new Response('not found', { status: 404 });
    return url.pathname === '/robots.txt' ? new Response(page, { status: 200, headers: { 'content-type': 'text/plain' } }) : html(page);
  });
}

describe('garde SSRF', () => {
  it.each(['10.0.0.1', '127.0.0.1', '169.254.169.254', '192.168.1.2', '172.20.0.1', '100.64.0.1', '::1', 'fd00::1', '::ffff:10.0.0.1'])(
    'refuse l adresse privée %s', ip => expect(isPrivateAddress(ip)).toBe(true));

  it("refuse l'IPv4 cachée dans une IPv6, telle que `new URL` la réécrit", async () => {
    for (const url of ['http://[::ffff:127.0.0.1]/', 'http://[::ffff:169.254.169.254]/', 'http://[64:ff9b::7f00:1]/', 'http://[2002:7f00:1::]/']) {
      await expect(assertPublicUrl(url, publicDns), url).rejects.toBeInstanceOf(UnsafeUrlError);
    }
  });

  it('refuse un domaine public qui résout vers le réseau interne', async () => {
    await expect(assertPublicUrl('https://piege.example.test/', async () => ['169.254.169.254'])).rejects.toBeInstanceOf(UnsafeUrlError);
  });

  it('refuse les ports exotiques, les identifiants et les protocoles non web', async () => {
    for (const url of ['https://a.test:8080/', 'https://u:p@a.test/', 'file:///etc/passwd', 'ftp://a.test/']) {
      await expect(assertPublicUrl(url, publicDns)).rejects.toBeInstanceOf(UnsafeUrlError);
    }
  });

  it('contrôle chaque redirection: un saut vers une adresse interne est refusé', async () => {
    const request = vi.fn<typeof fetch>(async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/admin' } }));
    await expect(safeFetchText('https://a.test/', { request, resolve: publicDns })).rejects.toBeInstanceOf(UnsafeUrlError);
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('lecture du HTML', () => {
  it('garde le texte lisible, jette scripts et styles, décode les entités', () => {
    const text = htmlToText(fixture('home.html'));
    expect(text).toContain("accès PMR par l'entrée latérale");
    expect(text).not.toContain('Tarif secret');
    expect(htmlToText(fixture('tarifs.html'))).toContain('Détartrage 45 €');
  });
  it('résout les liens relatifs', () => {
    const links = extractLinks(fixture('home.html'), new URL('https://cabinet.test/')).map(String);
    expect(links).toContain('https://cabinet.test/tarifs');
  });
});

describe('robots.txt', () => {
  it('applique la règle la plus longue, Allow gagnant une égalité', () => {
    const rules = parseRobots('User-agent: *\nDisallow: /admin\nAllow: /admin/public\nDisallow: /*.php$');
    expect(isAllowed(rules, '/admin/login')).toBe(false);
    expect(isAllowed(rules, '/admin/public/x')).toBe(true);
    expect(isAllowed(rules, '/index.php')).toBe(false);
    expect(isAllowed(rules, '/tarifs')).toBe(true);
  });
  it('un groupe à notre nom remplace le groupe *', () => {
    const rules = parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: QwillioBot\nDisallow: /prive');
    expect(isAllowed(rules, '/tarifs')).toBe(true);
    expect(isAllowed(rules, '/prive/x')).toBe(false);
  });
});

describe('exploration du site', () => {
  it('même domaine, robots respecté, pages prioritaires, sans PDF ni site tiers', async () => {
    const request = site({
      '/robots.txt': 'User-agent: *\nDisallow: /admin',
      '/': fixture('home.html'),
      '/tarifs': fixture('tarifs.html'),
      '/contact': '<html><body><p>Rue de la Paix 12, 1050 Ixelles. Ouvert du lundi au vendredi de 9 h à 18 h.</p></body></html>',
    });
    const result = await crawlSite('cabinet.test', { request, resolve: publicDns });
    expect(result.pages.map(p => new URL(p.url).pathname)).toEqual(['/', '/tarifs', '/contact']);
    const fetched = request.mock.calls.map(c => String(c[0]));
    expect(fetched.some(u => u.includes('autre-site.test'))).toBe(false);
    expect(fetched.some(u => u.endsWith('.pdf'))).toBe(false);
    expect(fetched.some(u => u.includes('/admin'))).toBe(false);
    expect(result.blockedByRobots).toBe(1);
  });

  it('s arrête à 20 pages', async () => {
    const links = Array.from({ length: 40 }, (_, i) => `<a href="/p${i}">p${i}</a>`).join('');
    const pages: Record<string, string> = { '/': `<html><body><p>Accueil avec assez de texte pour compter comme page lue.</p>${links}</body></html>` };
    for (let i = 0; i < 40; i++) pages[`/p${i}`] = `<html><body><p>Page numéro ${i} avec assez de texte pour être gardée.</p></body></html>`;
    const result = await crawlSite('https://grand.test/', { request: site(pages), resolve: publicDns });
    expect(result.pages).toHaveLength(20);
  });
});

describe('aucune invention', () => {
  const preset = knowledgePreset('dentiste');
  const sources = [
    { url: 'https://cabinet.test/', text: htmlToText(fixture('home.html')) },
    { url: 'https://cabinet.test/tarifs', text: htmlToText(fixture('tarifs.html')) },
  ];

  it('garde ce que la source prouve, jette ce qu elle ne dit pas', () => {
    const fieldId = preset.fields.find(f => f.id === 'insuranceAccepted')?.id ?? preset.fields[0].id;
    const out = keepGrounded({
      fields: [
        { id: fieldId, value: 'Toutes les mutuelles belges', quote: 'Nous acceptons toutes les mutuelles belges', sourceUrl: 'https://cabinet.test/' },
        { id: 'cancellationPolicy', value: 'Annulation 48 heures avant', quote: 'Toute annulation doit être signalée 24 heures', sourceUrl: 'https://cabinet.test/tarifs' },
        { id: 'parkingAccess', value: 'Parking payant', quote: 'Grand parking payant devant le cabinet', sourceUrl: 'https://cabinet.test/' },
        { id: 'inventedField', value: 'x', quote: 'Parking gratuit dans la cour', sourceUrl: 'https://cabinet.test/' },
      ],
      items: [
        { category: 'soins', name: 'Détartrage', price: '45 €', quote: 'Détartrage | 45 €', sourceUrl: 'https://cabinet.test/tarifs' },
        { category: 'soins', name: 'Blanchiment', price: '250 €', quote: 'Blanchiment | sur devis', sourceUrl: 'https://cabinet.test/tarifs' },
        { category: 'soins', name: 'Implant', price: '1200 €', quote: 'Implant 1200 €', sourceUrl: 'https://cabinet.test/tarifs' },
      ],
      faq: [
        { q: 'Faut-il prendre rendez-vous ?', a: 'Oui, uniquement sur rendez-vous, du lundi au vendredi.', quote: 'Oui, uniquement sur rendez-vous, du lundi au vendredi.', sourceUrl: 'https://cabinet.test/tarifs' },
        { q: 'Êtes-vous ouverts le samedi ?', a: 'Oui, le samedi matin.', quote: 'Ouvert le samedi matin', sourceUrl: 'https://cabinet.test/' },
      ],
    }, sources, preset);

    expect(out.fields.map(f => f.id)).toEqual([fieldId]);
    expect(out.items.map(i => [i.name, i.price])).toEqual([['Détartrage', '45 €'], ['Blanchiment', '']]);
    expect(out.faq.map(f => f.q)).toEqual(['Faut-il prendre rendez-vous ?']);
    expect(out.items[0].sourceUrl).toBe('https://cabinet.test/tarifs');
  });

  it('un chiffre absent de l extrait fait tomber la proposition', () => {
    expect(numbersBacked('45 €', 'Détartrage 45 €')).toBe(true);
    expect(numbersBacked('45,50 €', 'Détartrage 45,50 €')).toBe(true);
    expect(numbersBacked('50 €', 'Détartrage 45 €')).toBe(false);
  });

  it('une page muette ne produit rien, même si le modèle répond quelque chose', async () => {
    const complete = vi.fn(async () => JSON.stringify({ fields: [{ id: 'parkingAccess', value: 'Parking gratuit', quote: 'Parking gratuit', sourceUrl: 'x' }] }));
    const out = await proposeKnowledge([{ url: 'https://vide.test/', text: 'Bienvenue sur notre site.' }], preset, complete);
    expect(out).toEqual({ fields: [], items: [], faq: [] });
  });
});

describe('document Word', () => {
  it('lit les paragraphes et les cellules d un .docx', () => {
    const xml = '<?xml version="1.0"?><w:document><w:body><w:p><w:r><w:t>Nos tarifs</w:t></w:r></w:p>'
      + '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Détartrage</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t xml:space="preserve">45 &#8364;</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>';
    const docx = zipOne('word/document.xml', Buffer.from(xml, 'utf8'));
    const text = docxToText(docx);
    expect(text).toContain('Nos tarifs');
    expect(text).toContain('Détartrage');
    expect(text).toContain('45 €');
  });
  it('refuse un fichier qui n est pas un .docx', () => {
    expect(() => docxToText(Buffer.from('pas un zip'))).toThrow('docx_unreadable');
  });
});

/** Une archive ZIP d'une seule entrée, deflate, pour la fixture. */
function zipOne(name: string, content: Buffer): Buffer {
  const data = zlib.deflateRawSync(content);
  const nameBuf = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(data.length, 18); local.writeUInt32LE(content.length, 22); local.writeUInt16LE(nameBuf.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(data.length, 20); central.writeUInt32LE(content.length, 24); central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt32LE(0, 42);
  const centralOffset = local.length + nameBuf.length + data.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length + nameBuf.length, 12); eocd.writeUInt32LE(centralOffset, 16);
  return Buffer.concat([local, nameBuf, data, central, nameBuf, eocd]);
}
