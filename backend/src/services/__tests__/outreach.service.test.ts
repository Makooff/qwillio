import { describe, it, expect, vi, beforeEach } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  prospect: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
}));
const emailMock = vi.hoisted(() => ({ send: vi.fn() }));
const smsMock = vi.hoisted(() => ({ sendSMS: vi.fn() }));
const readyMock = vi.hoisted(() => ({ smsReadiness: vi.fn() }));
const logMock = vi.hoisted(() => ({ recordOutbound: vi.fn() }));

vi.mock('../../config/database', () => ({ prisma: prismaMock }));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../email.service', () => ({ emailService: emailMock }));
vi.mock('../sms.service', () => ({ smsService: smsMock }));
vi.mock('../sms-ready', () => readyMock);
vi.mock('../outreach-log.service', () => ({ outreachLogService: logMock }));
vi.mock('../prospecting/heat.service', () => ({ refreshHeat: vi.fn() }));
vi.mock('../prospecting/page.service', () => ({
  ensurePageToken: vi.fn(async () => 'abcDEF2345'),
  pageUrl: (t: string, s: string) => `https://qwillio.com/p/${t}?s=${s}`,
}));

import { outreachService } from '../outreach.service';

const sender = { prenom: 'Matthieu', telephone: '+32470123456', lienVideo: 'https://youtu.be/abc' };
const prospect = {
  id: 'p1', email: 'info@plomberie.be', phone: '+32470998877', country: 'BE', status: 'new',
  emailUnsubscribed: false, emailBounced: false, smsOptedOut: false, callOptedOut: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.prospect.findUnique.mockResolvedValue(prospect);
  prismaMock.prospect.findMany.mockResolvedValue([]);
  prismaMock.prospect.update.mockResolvedValue({});
  emailMock.send.mockResolvedValue({ ok: true, id: 'res_1' });
  smsMock.sendSMS.mockResolvedValue({ success: true });
  readyMock.smsReadiness.mockReturnValue({ ok: true, missing: [] });
});

/* Un mail que la personne attend : il a dit « envoyez-moi un mail ». */
const warm = { channel: 'email' as const, templateId: 'confirmation_rdv', vars: { jour: 'jeudi 14 h' }, sender };

describe('un premier mail, que personne n’a demandé', () => {
  const cold = { channel: 'email' as const, templateId: 'appel_manque', prospectId: 'p1', vars: { heure: '14 h 10' }, sender };

  it.each(['appel_manque', 'relance', 'dernier', 'apporteur'])('« %s » ne part jamais par le serveur', async templateId => {
    const r = await outreachService.send({ ...cold, templateId, vars: { heure: '9 h', commune: 'Wavre', jour1: 'a', jour2: 'b' }, accord: true });
    expect(r).toMatchObject({ ok: false, error: 'cold_mail' });
    expect(emailMock.send).not.toHaveBeenCalled();
  });

  it('se note quand il part de la messagerie du fondateur, avec le lien de la page personnelle', async () => {
    const r = await outreachService.logManual(cold);
    expect(r).toMatchObject({ ok: true, to: 'info@plomberie.be' });
    expect(emailMock.send).not.toHaveBeenCalled();
    const logged = logMock.recordOutbound.mock.calls[0][0];
    expect(logged).toMatchObject({ prospectId: 'p1', from: 'Votre messagerie', subject: 'Appel manqué à 14 h 10' });
    expect(logged.excerpt).toContain('https://qwillio.com/p/abcDEF2345?s=mail');
    expect(logged.excerpt).not.toContain('youtu.be');
  });

  it('garde les mêmes refus : opposition, adresse en échec, adresse nominative sans accord', async () => {
    prismaMock.prospect.findMany.mockResolvedValue([{ emailUnsubscribed: true, emailBounced: false }]);
    expect(await outreachService.logManual(cold)).toMatchObject({ ok: false, error: 'opted_out' });
    prismaMock.prospect.findMany.mockResolvedValue([]);
    expect(await outreachService.logManual({ ...cold, to: 'jean.dupont@gmail.com' })).toMatchObject({ ok: false, error: 'consent_required' });
    expect(logMock.recordOutbound).not.toHaveBeenCalled();
  });
});

describe('le mail', () => {
  it('part vers l\'adresse générale de la fiche, sans accord à attester', async () => {
    const r = await outreachService.send({ ...warm, prospectId: 'p1' });
    expect(r).toMatchObject({ ok: true, channel: 'email', to: 'info@plomberie.be', from: 'hello@qwillio.com' });
    const sent = emailMock.send.mock.calls[0][0];
    expect(sent.subject).toBe('Rendez-vous jeudi 14 h');
    expect(sent.from).toBe('Matthieu de Qwillio <hello@qwillio.com>');
    // La réponse revient à l'adresse qui a écrit, donc dans la boîte principale.
    expect(sent.replyTo).toBe('hello@qwillio.com');
  });

  it('part de l’adresse choisie', async () => {
    await outreachService.send({ ...warm, prospectId: 'p1', fromKey: 'support' });
    expect(emailMock.send.mock.calls[0][0].from).toContain('<support@qwillio.com>');
  });

  it('ignore une adresse d\'envoi hors de la liste fermée', async () => {
    await outreachService.send({ ...warm, prospectId: 'p1', fromKey: 'pdg@autre-domaine.com' });
    expect(emailMock.send.mock.calls[0][0].from).toBe('Matthieu de Qwillio <hello@qwillio.com>');
  });

  it('avance le statut sans compter un appel', async () => {
    await outreachService.send({ ...warm, prospectId: 'p1' });
    const data = prismaMock.prospect.update.mock.calls[0][0].data;
    expect(data.status).toBe('contacted');
    expect(data).not.toHaveProperty('callAttempts');
  });

  it('exige l\'accord pour une adresse nominative, saisie à la main', async () => {
    const base = { ...warm, to: 'jean.dupont@gmail.com' };
    expect(await outreachService.send(base)).toMatchObject({ ok: false, error: 'consent_required' });
    expect(emailMock.send).not.toHaveBeenCalled();
    expect(await outreachService.send({ ...base, accord: true })).toMatchObject({ ok: true, to: 'jean.dupont@gmail.com' });
  });

  it('refuse une adresse désinscrite, même depuis une autre fiche', async () => {
    prismaMock.prospect.findMany.mockResolvedValue([{ emailUnsubscribed: true, emailBounced: false }]);
    const r = await outreachService.send({ ...warm, to: 'info@ailleurs.be' });
    expect(r).toMatchObject({ ok: false, error: 'opted_out' });
    expect(emailMock.send).not.toHaveBeenCalled();
  });

  it('refuse une adresse en échec et une adresse mal formée', async () => {
    prismaMock.prospect.findMany.mockResolvedValue([{ emailUnsubscribed: false, emailBounced: true }]);
    expect(await outreachService.send({ ...warm, prospectId: 'p1' }))
      .toMatchObject({ ok: false, error: 'bounced' });
    expect(await outreachService.send({ ...warm, to: 'pas une adresse' }))
      .toMatchObject({ ok: false, error: 'invalid_email' });
  });

  it('dit que l\'envoi a échoué quand le fournisseur refuse, sans consigner de contact', async () => {
    emailMock.send.mockRejectedValue(new Error('email_send_failed'));
    const r = await outreachService.send({ ...warm, prospectId: 'p1' });
    expect(r).toMatchObject({ ok: false, error: 'send_failed' });
    expect(prismaMock.prospect.update).not.toHaveBeenCalled();
  });
});

describe('le message libre', () => {
  it('demande toujours l’accord : le code ne sait pas ce que dit le texte', async () => {
    const free = { channel: 'email' as const, templateId: 'libre', prospectId: 'p1', vars: { objet: 'Bonjour', message: 'Un mot.' }, sender };
    expect(await outreachService.send(free)).toMatchObject({ ok: false, error: 'consent_required' });
    expect(await outreachService.send({ ...free, accord: true })).toMatchObject({ ok: true });
  });
});

describe('le SMS', () => {
  const base = { channel: 'sms' as const, templateId: 'sms_rdv', prospectId: 'p1', vars: { jour: 'jeudi 14 h' }, sender };

  it('ne part jamais sans accord attesté', async () => {
    expect(await outreachService.send(base)).toMatchObject({ ok: false, error: 'consent_required' });
    expect(smsMock.sendSMS).not.toHaveBeenCalled();
  });

  it('part avec l\'accord, rattaché à la fiche', async () => {
    const r = await outreachService.send({ ...base, accord: true });
    expect(r).toMatchObject({ ok: true, channel: 'sms', to: '+32470998877', segments: 1 });
    const [to, body, meta] = smsMock.sendSMS.mock.calls[0];
    expect(to).toBe('+32470998877');
    expect(body).toContain('jeudi 14 h');
    expect(meta).toMatchObject({ messageType: 'outreach_sms_rdv', prospectId: 'p1' });
  });

  it('convertit un numéro national saisi à la main', async () => {
    prismaMock.prospect.findUnique.mockResolvedValue(null);
    const r = await outreachService.send({ ...base, prospectId: null, to: '0470 11 22 33', accord: true });
    expect(r).toMatchObject({ ok: true, to: '+32470112233' });
  });

  it('respecte « ne me rappelez plus » comme un refus de SMS', async () => {
    prismaMock.prospect.findMany.mockResolvedValue([{ smsOptedOut: false, callOptedOut: true }]);
    expect(await outreachService.send({ ...base, accord: true })).toMatchObject({ ok: false, error: 'opted_out' });
    expect(smsMock.sendSMS).not.toHaveBeenCalled();
  });

  it('nomme ce qui manque quand le SMS n\'est pas configuré', async () => {
    readyMock.smsReadiness.mockReturnValue({ ok: false, missing: ['SMS_ENABLED'] });
    expect(await outreachService.send({ ...base, accord: true }))
      .toMatchObject({ ok: false, error: 'sms_unavailable', detail: 'SMS_ENABLED' });
  });

  it('remonte l\'erreur de l\'opérateur', async () => {
    smsMock.sendSMS.mockResolvedValue({ success: false, error: 'boom [Twilio 21408]' });
    expect(await outreachService.send({ ...base, accord: true }))
      .toMatchObject({ ok: false, error: 'send_failed', detail: 'boom [Twilio 21408]' });
  });
});

describe('les garde-fous de forme', () => {
  it('refuse un modèle du mauvais canal et une fiche inconnue', async () => {
    expect(await outreachService.send({ channel: 'sms', templateId: 'apres_echange', prospectId: 'p1', sender, accord: true }))
      .toMatchObject({ ok: false, error: 'wrong_channel' });
    prismaMock.prospect.findUnique.mockResolvedValue(null);
    expect(await outreachService.send({ ...warm, prospectId: 'nope' }))
      .toMatchObject({ ok: false, error: 'unknown_prospect' });
  });

  it('l\'aperçu rend le message même sans destinataire', async () => {
    prismaMock.prospect.findUnique.mockResolvedValue(null);
    const p = await outreachService.preview({ channel: 'email', templateId: 'dernier', sender });
    expect(p.ok).toBe(true);
    if (p.ok) expect(p.recipient.problem).toBe('missing_recipient');
  });
});

describe('le fil des échanges', () => {
  it('consigne le mail parti avec l\'identifiant Resend, qui relie ensuite délivré / ouvert', async () => {
    await outreachService.send({ ...warm, prospectId: 'p1' });
    expect(logMock.recordOutbound).toHaveBeenCalledWith(expect.objectContaining({
      prospectId: 'p1', channel: 'email', to: 'info@plomberie.be', from: 'hello@qwillio.com',
      subject: 'Rendez-vous jeudi 14 h', providerId: 'res_1',
    }));
    expect(logMock.recordOutbound.mock.calls[0][0].status).toBeUndefined();
  });

  it('consigne un mail refusé comme échec, pour que le tableau de bord le montre', async () => {
    emailMock.send.mockRejectedValue(new Error('email_send_failed'));
    const r = await outreachService.send({ ...warm, prospectId: 'p1' });
    expect(r).toMatchObject({ ok: false, error: 'send_failed' });
    expect(logMock.recordOutbound).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed', channel: 'email' }));
  });
});
