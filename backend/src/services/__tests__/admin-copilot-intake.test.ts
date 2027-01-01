import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * L'entrée d'un nouveau contact : ce qui compte, c'est qu'un mail collé deux
 * fois ne fasse pas deux fiches, qu'une recherche ne remplace jamais ce qu'un
 * humain a saisi, et qu'une fiche Google qui n'est pas la sienne ne remplisse
 * rien.
 */
const m = vi.hoisted(() => ({
  findMany: vi.fn(),
  findUnique: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
}));

vi.mock('../../config/database', () => ({
  prisma: { prospect: { findMany: m.findMany, findUnique: m.findUnique, create: m.create, update: m.update } },
}));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import {
  runIntakeTool, researchProspect, readSite, websiteFromEmail, normaliseWebsite, phoneKey, sameBusiness,
  type IntakeContext, type ResearchDeps,
} from '../admin-copilot-intake';
import { COPILOT_TOOLS, runCopilotTool } from '../admin-copilot.service';

const ctx = (): IntakeContext => ({ activity: [] });

beforeEach(() => {
  vi.clearAllMocks();
  m.findMany.mockResolvedValue([]);
  m.create.mockImplementation(async ({ data }: any) => ({ id: 'p-new', businessName: data.businessName }));
  m.update.mockResolvedValue({});
});

describe('create_prospect', () => {
  it('crée la fiche avec la source datée et devine le site d’un mail pro', async () => {
    const c = ctx();
    const out: any = await runIntakeTool('create_prospect', {
      businessName: 'Cabinet Kiné Lemaire', contactName: 'Julie Lemaire', email: 'Julie@Kine-Lemaire.be',
      city: 'Wavre', niche: 'Kiné', note: 'Veut un essai.', source: 'mail entrant', interestLevel: 8,
    }, c);

    expect(out).toMatchObject({ ok: true, dejaExistant: false, prospectId: 'p-new', site: 'https://kine-lemaire.be' });
    const data = m.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      email: 'julie@kine-lemaire.be', niche: 'kiné', businessType: 'kiné', country: 'BE', status: 'new', interestLevel: 8,
    });
    expect(data.notes).toMatch(/^\[\d{4}-\d{2}-\d{2}\] Source : mail entrant\. Veut un essai\.$/);
    expect(c.activity[0]).toMatchObject({ ok: true, prospectId: 'p-new' });
  });

  it('ne recrée pas une fiche existante : il complète seulement les champs vides', async () => {
    m.findMany.mockResolvedValue([{
      id: 'p1', businessName: 'Garage Dubois', contactName: 'Marc', email: null, phone: '+32 475 12 34 56',
      website: null, city: 'Namur', niche: null, notes: 'ancienne note', interestLevel: null,
    }]);
    const out: any = await runIntakeTool('create_prospect', {
      businessName: 'Autre nom', contactName: 'Pierre', phone: '0475123456', email: 'contact@garage-dubois.be', city: 'Liège',
    }, ctx());

    expect(m.create).not.toHaveBeenCalled();
    expect(out).toMatchObject({ ok: true, dejaExistant: true, prospectId: 'p1' });
    const data = m.update.mock.calls[0][0].data;
    expect(data.email).toBe('contact@garage-dubois.be');
    expect(data.website).toBe('https://garage-dubois.be');
    expect(data).not.toHaveProperty('contactName');
    expect(data).not.toHaveProperty('city');
    expect(data.notes.startsWith('ancienne note\n[')).toBe(true);
  });

  it('refuse un mail illisible ou une fiche sans nom', async () => {
    expect(await runIntakeTool('create_prospect', { businessName: 'X', email: 'pas un mail' }, ctx())).toMatchObject({ ok: false });
    expect(await runIntakeTool('create_prospect', { email: 'a@b.be' }, ctx())).toMatchObject({ ok: false });
    expect(m.create).not.toHaveBeenCalled();
  });
});

describe('les petites règles', () => {
  it('lit les sites et les numéros comme un humain', () => {
    expect(websiteFromEmail('jean@gmail.com')).toBeNull();
    expect(websiteFromEmail('jean@skynet.be')).toBeNull();
    expect(websiteFromEmail('jean@dupont.be')).toBe('https://dupont.be');
    expect(normaliseWebsite('www.dupont.be/')).toBe('https://www.dupont.be');
    expect(normaliseWebsite('pas de site')).toBeNull();
    expect(phoneKey('+32 475 12 34 56')).toBe(phoneKey('0475/12.34.56'));
    expect(sameBusiness('Boulangerie Dupont', 'Dupont SPRL')).toBe(true);
    expect(sameBusiness('Boulangerie Dupont', 'Garage Martin')).toBe(false);
  });

  it('relève sur une page ce qui sert à prospecter, sans le code', () => {
    const html = `<html><head><title>Kiné Lemaire &amp; associés</title>
      <meta name="description" content="Kinésithérapie à Wavre"><script>var x="secret@tracker.io"</script></head>
      <body><a href="mailto:info@kine-lemaire.be">Écrire</a> <a href="tel:+32 10 22 33 44">Appeler</a>
      <a href="https://www.facebook.com/kinelemaire/">fb</a><a href="https://www.facebook.com/sharer/sharer.php?u=x">partager</a>
      <a href="/contact">Contact</a><iframe src="https://www.doctolib.be/x"></iframe></body></html>`;
    const r = readSite(html, 'https://kine-lemaire.be/');
    expect(r.titre).toBe('Kiné Lemaire & associés');
    expect(r.description).toBe('Kinésithérapie à Wavre');
    expect(r.emails).toEqual(['info@kine-lemaire.be']);
    expect(r.telephones).toEqual(['+32 10 22 33 44']);
    expect(r.reseaux).toEqual(['https://www.facebook.com/kinelemaire']);
    expect(r.reservationEnLigne).toEqual(['Doctolib']);
    expect(r.pageContact).toBe('https://kine-lemaire.be/contact');
    expect(r.extrait).not.toContain('tracker');
  });
});

describe('research_prospect', () => {
  const base = {
    id: 'p1', businessName: 'Kiné Lemaire', email: 'julie@kine-lemaire.be', phone: null, website: null, city: 'Wavre',
    address: null, googlePlaceId: null, googleRating: null, googleReviewsCount: null, enrichedData: { scraped: true }, niche: 'kiné',
  };

  const deps = (placeName: string): ResearchDeps => ({
    placesKey: 'k',
    fetchPage: vi.fn(async (url: string) => ({
      url, status: 200,
      body: url.endsWith('/contact')
        ? '<a href="tel:010223344">t</a>'
        : '<title>Kiné Lemaire</title><a href="mailto:info@kine-lemaire.be">m</a><a href="/contact">contact</a>',
    })),
    fetchJson: vi.fn(async (url: string) => url.includes('textsearch')
      ? { results: [{ place_id: 'g1' }] }
      : { result: {
        place_id: 'g1', name: placeName, formatted_address: 'Rue X 1, 1300 Wavre', international_phone_number: '+32 10 99 99 99',
        rating: 4.8, user_ratings_total: 120, opening_hours: { weekday_text: ['lundi: 8:00–19:00'] }, types: ['physiotherapist'],
      } }),
  });

  it('lit le site deviné du mail, la page contact et Google, puis remplit les champs vides', async () => {
    m.findUnique.mockResolvedValue({ ...base });
    const c = ctx();
    const out: any = await researchProspect('p1', c, deps('Kiné Lemaire Wavre'));

    expect(out.ok).toBe(true);
    expect(out.googleRetenu).toBe(true);
    expect(out.site.telephones).toEqual(['010223344']);
    const data = m.update.mock.calls[0][0].data;
    expect(data).toMatchObject({
      website: 'https://kine-lemaire.be', phone: '+32 10 99 99 99', address: 'Rue X 1, 1300 Wavre',
      googleRating: 4.8, googleReviewsCount: 120,
    });
    expect(data).not.toHaveProperty('email');
    expect(data.enrichedData.scraped).toBe(true);
    expect(data.enrichedData.research.angles.join(' ')).toContain('120 avis');
    expect(m.update.mock.calls[1][0].data).toEqual({ googlePlaceId: 'g1' });
  });

  it('va lire les mentions légales, et n’appelle pas Google quand on le lui dit', async () => {
    m.findUnique.mockResolvedValue({ ...base, website: 'https://kine-lemaire.be', enrichedData: null });
    const d: ResearchDeps = {
      placesKey: 'k', fetchJson: vi.fn(),
      fetchPage: vi.fn(async (url: string) => ({
        url, status: 200,
        body: url.endsWith('/mentions-legales')
          ? '<p>Kiné Lemaire SRL, BCE 0403.170.701</p>'
          : '<title>Kiné</title><a href="/mentions-legales">Mentions légales</a><p>Nous recrutons un kiné</p>',
      })),
    };
    const out: any = await researchProspect('p1', ctx(), d, { places: false });
    expect(out.ok).toBe(true);
    expect(d.fetchJson).not.toHaveBeenCalled();
    const data = m.update.mock.calls[0][0].data;
    expect(data.enrichedAt).toBeInstanceOf(Date);
    expect(data.enrichedData.research.site.signaux).toMatchObject({ formeJuridique: 'SRL', societe: true, numeroEntreprise: '0403.170.701', recrute: true });
  });

  it('une fiche Google qui n’est pas la sienne ne remplit rien', async () => {
    m.findUnique.mockResolvedValue({ ...base, email: 'julie@gmail.com', website: null });
    const out: any = await researchProspect('p1', ctx(), deps('Garage Martin'));

    expect(out.googleRetenu).toBe(false);
    const data = m.update.mock.calls[0][0].data;
    expect(data).not.toHaveProperty('phone');
    expect(data).not.toHaveProperty('address');
    expect(data).not.toHaveProperty('googleRating');
    expect(m.update).toHaveBeenCalledTimes(1);
    expect(out.aSavoir.join(' ')).toContain('grand public');
  });
});

describe('le modèle voit tous les outils qu’on sait exécuter', () => {
  it('chaque outil a un nom unique, et les outils du tableau de bord, des posts et de l’entrée sont listés', () => {
    const names = COPILOT_TOOLS.map(t => t.function.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(expect.arrayContaining([
      'create_prospect', 'research_prospect', 'social_post', 'send_social_post',
      'today_briefing', 'dashboard', 'list_clients', 'convert_prospect',
    ]));
  });

  it('un outil listé n’aboutit jamais sur « outil inconnu »', async () => {
    for (const t of COPILOT_TOOLS) {
      const out: any = await runCopilotTool(t.function.name, {}, {
        sender: { prenom: 'M', nom: 'P', email: 'm@q.com', telephone: '' } as any, drafts: [], activity: [], pending: [],
      }).catch(() => ({ ok: false, error: 'threw' }));
      expect(String(out?.error ?? '')).not.toMatch(/^Outil inconnu/);
    }
  });
});

describe('un refus d’OpenAI se dit avec sa cause', () => {
  it('traduit les refus courants en geste à faire', async () => {
    const { CopilotUpstreamError, upstreamReason } = await import('../admin-copilot.service');
    expect(upstreamReason(new CopilotUpstreamError(429, 'insufficient_quota', 'You exceeded your current quota'))).toMatch(/crédit OpenAI est épuisé/);
    // Relevé réel : crédit à zéro rendu sous un autre code, annoncé à tort comme une limite par minute.
    const noCredit = new CopilotUpstreamError(429, 'rate_limit_exceeded', 'You have no credits remaining. Add credits to continue using the API at https://platform.openai.com/settings/organization/billing');
    expect(upstreamReason(noCredit)).toMatch(/crédit OpenAI est épuisé/);
    expect(upstreamReason(noCredit)).not.toMatch(/par minute/);
    expect(upstreamReason(new CopilotUpstreamError(401, 'invalid_api_key', 'bad key'))).toMatch(/OPENAI_API_KEY/);
    expect(upstreamReason(new CopilotUpstreamError(404, 'model_not_found', 'no gpt-x'))).toMatch(/ADMIN_COPILOT_MODEL/);
    expect(upstreamReason(new CopilotUpstreamError(400, 'invalid_request_error', 'Invalid schema for function x'))).toMatch(/Invalid schema/);
    expect(upstreamReason(new Error('autre'))).toBeNull();
  });
});

describe('limite par minute d’OpenAI', async () => {
  const { completeWithRetry, CopilotUpstreamError } = await import('../admin-copilot.service');
  const limited = () => ({ error: new CopilotUpstreamError(429, 'rate_limit_exceeded', 'TPM'), retryAfterMs: 2000 });
  const noSleep = vi.fn(async () => {});

  it('attend, réessaie, puis passe au modèle léger', async () => {
    const calls: string[] = [];
    const attempt = vi.fn(async (m: string) => { calls.push(m); return m === 'gpt-4o-mini' ? { message: { content: 'ok' } } : limited(); });
    await expect(completeWithRetry(attempt, 'gpt-4o', 'gpt-4o-mini', noSleep)).resolves.toEqual({ content: 'ok' });
    expect(calls).toEqual(['gpt-4o', 'gpt-4o', 'gpt-4o-mini']);
    expect(noSleep).toHaveBeenCalledWith(2000);
  });

  it('ne réessaie pas un crédit épuisé', async () => {
    const attempt = vi.fn(async () => ({ error: new CopilotUpstreamError(429, 'insufficient_quota', 'quota'), retryAfterMs: null }));
    await expect(completeWithRetry(attempt, 'gpt-4o', 'gpt-4o-mini', noSleep)).rejects.toMatchObject({ code: 'insufficient_quota' });
    const noCredit = vi.fn(async () => ({ error: new CopilotUpstreamError(429, 'rate_limit_exceeded', 'You have no credits remaining.'), retryAfterMs: null }));
    await expect(completeWithRetry(noCredit, 'gpt-4o', 'gpt-4o-mini', noSleep)).rejects.toBeInstanceOf(CopilotUpstreamError);
    expect(noCredit).toHaveBeenCalledTimes(1);
    expect(attempt).toHaveBeenCalledTimes(1);
  });
});
