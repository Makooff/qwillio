import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  prospect: { findUnique: vi.fn() },
  prospectCallLog: { findMany: vi.fn(), update: vi.fn() },
  prospectingSettings: { upsert: vi.fn(), findUnique: vi.fn() },
}));
const hear = vi.hoisted(() => vi.fn());
vi.mock('../../../config/database', () => ({ prisma: db }));
vi.mock('../../../config/env', () => ({ env: { OPENAI_API_KEY: 'k' } }));
vi.mock('../../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../../transcription.service', () => ({ MAX_RAW_AUDIO_BYTES: 1, transcriptionService: { transcribe: hear } }));

import { coach, debrief, learnFromNote, readDraft } from '../call-debrief.service';
import { sanitizeInsights } from '../call-outcomes';

const NOW = new Date('2027-01-05T10:00:00Z'); // un mardi
const today = '2027-01-05';
const fetchMock = vi.fn();
const answers = (content: unknown) => fetchMock.mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), { status: 200 }));
const body = () => JSON.parse(fetchMock.mock.calls[0][1].body);

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  db.prospect.findUnique.mockResolvedValue({ businessName: 'Garage Peeters', niche: 'auto' });
  hear.mockResolvedValue({ text: 'Le patron rappelle jeudi.', language: 'fr' });
});

describe('lire un appel raconté', () => {
  it('rend la fiche remplie, sans rien écrire en base', async () => {
    answers({ outcome: 'callback', note: 'Le patron est sous une voiture.', callbackDay: '2027-01-07', callbackTime: '14:30', questions: [{ theme: 'price', text: 'C’est combien ?' }], interest: 'warm' });
    const r = await debrief('p1', Buffer.from('a'), 'audio/mp4', 'dictated', NOW);
    expect(r!.draft).toMatchObject({
      outcome: 'callback', note: 'Le patron est sous une voiture.', callbackAt: '2027-01-07T13:30:00.000Z', // 14 h 30 à Bruxelles
      insights: { questions: [{ theme: 'price', text: 'C’est combien ?' }], interest: 'warm' },
    });
    expect(db.prospectCallLog.update).not.toHaveBeenCalled();
    // Le modèle lit « jeudi » dans une liste, il ne le calcule pas.
    expect(body().messages[0].content).toContain('jeudi 2027-01-07');
  });

  it('écarte une date passée ou inventée, sans la corriger', () => {
    expect(readDraft({ outcome: 'callback', callbackDay: '2024-01-07' }, today, NOW).callbackAt).toBeNull();
    expect(readDraft({ outcome: 'callback', callbackDay: today, callbackTime: '08:00' }, today, NOW).callbackAt).toBeNull();
    expect(readDraft({ outcome: 'meeting', meetingDay: '2027-02-31' }, today, NOW).meeting).toBeNull();
    expect(readDraft({ outcome: 'meeting', meetingDay: '2027-01-08', meetingTime: '25:00' }, today, NOW).meeting).toEqual({ day: '2027-01-08', time: null });
  });

  it('ne garde une raison que sur un refus, et rien d’un appel sans réponse', () => {
    expect(readDraft({ outcome: 'interested', objection: 'anti_ai' }, today, NOW).objection).toBeNull();
    expect(readDraft({ outcome: 'refused', objection: 'anti_ai' }, today, NOW).objection).toBe('anti_ai');
    expect(readDraft({ outcome: 'bof' }, today, NOW).outcome).toBeNull();
    expect(readDraft({ outcome: 'voicemail', questions: [{ theme: 'price', text: 'x' }] }, today, NOW).insights).toBeNull();
  });

  it('un appel enregistré où personne ne parle, c’est « pas de réponse » ; une dictée vide, c’est une panne de micro', async () => {
    hear.mockResolvedValue({ text: '', language: 'fr' });
    expect((await debrief('p1', Buffer.from('a'), 'audio/webm', 'recorded', NOW))!.draft!.outcome).toBe('no_answer');
    await expect(debrief('p1', Buffer.from('a'), 'audio/webm', 'dictated', NOW)).rejects.toThrow('nothing_heard');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('une analyse tombée rend quand même le texte', async () => {
    fetchMock.mockResolvedValue(new Response('quota', { status: 429 }));
    expect(await debrief('p1', Buffer.from('a'), 'audio/webm', 'recorded', NOW)).toEqual({ transcript: 'Le patron rappelle jeudi.', draft: null });
  });

  it('une fiche inconnue ne paie pas de transcription', async () => {
    db.prospect.findUnique.mockResolvedValue(null);
    expect(await debrief('nope', Buffer.from('a'), 'audio/webm', 'dictated')).toBeNull();
    expect(hear).not.toHaveBeenCalled();
  });
});

describe('ce qu’on garde', () => {
  it('range un thème inconnu dans « autre », coupe, et refuse le reste', () => {
    expect(sanitizeInsights({ questions: [{ theme: '__proto__', text: ' Et si\n ça coupe ? ' }, { theme: 'price' }, 'x'], brakes: [3, 'Trop cher'], interest: 'brûlant' }))
      .toEqual({ questions: [{ theme: 'other', text: 'Et si ça coupe ?' }], brakes: ['Trop cher'], interest: null, better: null });
    expect(sanitizeInsights({ questions: [] })).toBeNull();
    expect(sanitizeInsights([1])).toBeNull();
  });

  it('lit aussi une note tapée, mais pas trois mots', async () => {
    answers({ outcome: 'interested', questions: [{ theme: 'own_number', text: 'Je garde mon numéro ?' }] });
    await learnFromNote('l1', 'ok rappeler', { businessName: 'X', niche: null });
    expect(fetchMock).not.toHaveBeenCalled();
    await learnFromNote('l1', 'Il demande s’il garde son numéro et si c’est long à installer.', { businessName: 'X', niche: null });
    expect(db.prospectCallLog.update.mock.calls[0][0]).toMatchObject({ where: { id: 'l1' }, data: { insights: { questions: [{ theme: 'own_number' }] } } });
  });
});

describe('les conseils', () => {
  const talk = { outcome: 'refused', objection: 'already_handled', note: 'Sa femme répond.', insights: null, prospect: { niche: 'auto' } };

  it('attend cinq conversations, et ne conclut rien avant', async () => {
    db.prospectCallLog.findMany.mockResolvedValue([talk, talk, { ...talk, note: null }]);
    await expect(coach(NOW)).rejects.toThrow('not_enough_calls');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('garde les conseils avec le nombre d’appels lus', async () => {
    db.prospectCallLog.findMany.mockResolvedValue(Array(6).fill(talk));
    answers({ lessons: [{ title: 'Parlez des midis', why: '4 appels sur 6', say: 'Et le midi, qui décroche ?' }, { title: 'Sans raison' }] });
    const r = await coach(NOW);
    expect(r).toEqual({ at: NOW.toISOString(), calls: 6, lessons: [{ title: 'Parlez des midis', why: '4 appels sur 6', say: 'Et le midi, qui décroche ?' }] });
    expect(db.prospectingSettings.upsert.mock.calls[0][0].update.coaching).toEqual(r);
    // Les prix viennent de la grille, jamais du modèle.
    expect(body().messages[0].content).toContain('Solo : 99 € par mois');
  });
});
