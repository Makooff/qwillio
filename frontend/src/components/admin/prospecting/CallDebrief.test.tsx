import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

const apiMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../../services/api', () => ({ default: apiMock }));

import CallLogger from './CallLogger';
import CallInsights, { callsInShort, type CallStats } from './CallInsights';

const tracks = [{ stop: vi.fn() }];
class FakeRecorder {
  static isTypeSupported = (m: string) => m === 'audio/mp4';
  state = 'inactive'; mimeType = 'audio/mp4';
  ondataavailable: ((e: { data: Blob }) => void) | null = null; onstop: (() => void) | null = null; onerror: (() => void) | null = null;
  start() { this.state = 'recording'; }
  stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['voix']) }); this.onstop?.(); }
}
const getUserMedia = vi.fn();
const onLogged = vi.fn();
const onBusy = vi.fn();
const log = { id: 'l1', outcome: 'callback', objection: null, note: null, callbackAt: null, createdAt: new Date().toISOString() };
const insights = { questions: [{ theme: 'price', text: 'C’est combien par mois ?' }], brakes: ['Sa femme répond déjà'], interest: 'warm', better: 'C’est 99 euros par mois, sans engagement.' };
const understood = { transcript: 'Il me rappelle jeudi', draft: { outcome: 'callback', objection: null, note: 'Karim, le patron, est sur un chantier.', callbackAt: '2027-01-07T13:30:00.000Z', meeting: null, insights } };
const debriefs = () => apiMock.post.mock.calls.filter(c => String(c[0]).endsWith('/debrief'));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  getUserMedia.mockResolvedValue({ getTracks: () => tracks });
  apiMock.get.mockResolvedValue({ data: { data: [] } });
  apiMock.post.mockImplementation((url: string) => Promise.resolve({ data: url.endsWith('/debrief') ? understood : { ok: true, removedFromList: false, log } }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const mount = () => render(<CallLogger prospect={{ id: 'p1', businessName: 'Plomberie Dubois' }} hideHistory onLogged={onLogged} onError={vi.fn()} onBusy={onBusy} />);
const dictate = async () => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Raconter l’appel' })); });
  await act(async () => { fireEvent.click(await screen.findByRole('button', { name: 'J’ai fini' })); });
};

describe('raconter un appel', () => {
  it('remplit la fiche, attend qu’on la relise, puis consigne ce qu’il a demandé', async () => {
    mount();
    await dictate();
    expect(await screen.findByText(/Voilà ce que j’ai compris/)).toBeInTheDocument();
    expect(screen.getByText('« C’est combien par mois ? »')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'À rappeler' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText(/Note/)).toHaveValue('Karim, le patron, est sur un chantier.');
    expect(new Date((screen.getByLabelText('Quand rappeler') as HTMLInputElement).value).toISOString()).toBe('2027-01-07T13:30:00.000Z');

    const [url, audio, options] = debriefs()[0];
    expect(url).toBe('/prospection/prospects/p1/debrief');
    expect(audio).toBeInstanceOf(Blob);
    expect(options).toMatchObject({ params: { kind: 'dictated' }, headers: { 'Content-Type': 'audio/mp4' } });
    // Rien n'est consigné avant son geste, et le micro est rendu.
    expect(apiMock.post).toHaveBeenCalledTimes(1);
    expect(tracks[0].stop).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Consigner l’appel' }));
    await waitFor(() => expect(onLogged).toHaveBeenCalled());
    expect(apiMock.post.mock.calls[1]).toEqual(['/prospects/p1/call-logs', expect.objectContaining({ outcome: 'callback', source: 'dictated', insights, callbackAt: '2027-01-07T13:30:00.000Z' })]);
  });

  it('garde la prise quand l’envoi échoue, et la renvoie', async () => {
    apiMock.post.mockRejectedValueOnce({ response: { status: 502, data: { error: 'transcription_failed' } } });
    mount();
    await dictate();
    expect(await screen.findByText(/Votre enregistrement est gardé/)).toBeInTheDocument();
    expect(onBusy).toHaveBeenLastCalledWith(true); // fermer maintenant le perdrait
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText(/Voilà ce que j’ai compris/)).toBeInTheDocument();
    expect(debriefs()).toHaveLength(2);
    expect(debriefs()[1][1]).toBe(debriefs()[0][1]);
    expect(onBusy).toHaveBeenLastCalledWith(false);
  });

  it('une analyse tombée met le texte dans la note et laisse choisir l’issue', async () => {
    apiMock.post.mockResolvedValueOnce({ data: { transcript: 'Il me rappelle jeudi', draft: null } });
    mount();
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Vu sur place' } });
    await dictate();
    await waitFor(() => expect(screen.getByLabelText(/Note/)).toHaveValue('Vu sur place\nIl me rappelle jeudi'));
    expect(screen.getByText(/Choisissez l’issue vous-même/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choisissez une issue' })).toBeDisabled();
  });

  it('dit quoi faire quand le micro est refusé', async () => {
    getUserMedia.mockRejectedValue(Object.assign(new Error('non'), { name: 'NotAllowedError' }));
    mount();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Raconter l’appel' })); });
    expect(await screen.findByRole('alert')).toHaveTextContent('Le micro est refusé');
  });

  it('recommencer retire ce qui a été mal compris, et garde ce que vous aviez tapé', async () => {
    mount();
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Vu sur place' } });
    await dictate();
    await screen.findByText(/Voilà ce que j’ai compris/);
    fireEvent.click(screen.getByRole('button', { name: 'Recommencer' }));
    expect(screen.getByLabelText(/Note/)).toHaveValue('Vu sur place');
    expect(screen.getByRole('button', { name: 'À rappeler' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('jeter n’envoie rien', async () => {
    mount();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Raconter l’appel' })); });
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: 'Jeter' })); });
    expect(screen.getByRole('button', { name: 'Raconter l’appel' })).toBeInTheDocument();
    expect(debriefs()).toHaveLength(0);
  });
});

describe('enregistrer pendant l’appel', () => {
  it('demande d’abord l’accord, et n’ouvre pas le micro avant', async () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer pendant l’appel' }));
    expect(screen.getByText('« J’enregistre pour mes notes, ça vous va ? »')).toBeInTheDocument();
    expect(getUserMedia).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'C’est d’accord, démarrer' })); });
    // Une voix de haut-parleur : pas de réduction de bruit, elle l'effacerait.
    expect(getUserMedia).toHaveBeenCalledWith({ audio: expect.objectContaining({ noiseSuppression: false }) });
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: 'L’appel est fini' })); });
    await screen.findByText(/Voilà ce que j’ai compris/);
    expect(debriefs()[0][2]).toMatchObject({ params: { kind: 'recorded' } });
  });

  it('envoie un fichier du téléphone, même sans type, et refuse une vidéo', async () => {
    mount();
    const input = screen.getByLabelText('Fichier audio de l’appel');
    fireEvent.change(input, { target: { files: [new File(['x'], 'film.mov', { type: 'video/quicktime' })] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Ce format ne se lit pas');
    fireEvent.change(input, { target: { files: [new File(['x'], 'Appel Dubois.M4A', { type: '' })] } });
    await screen.findByText(/Voilà ce que j’ai compris/);
    expect(debriefs()[0][2]).toMatchObject({ params: { kind: 'recorded' }, headers: { 'Content-Type': 'audio/mp4' } });
  });
});

describe('ce que disent les appels', () => {
  const stats: CallStats = {
    days: 30, calls: 12, reached: 7, meetings: 2, reachRate: 7 / 12, meetingRate: 2 / 12, analysed: 7,
    byOutcome: [], byObjection: [{ key: 'already_handled', count: 3 }], byWindow: [{ key: '12-14', calls: 12, reached: 7, meetings: 2 }], byNiche: [{ key: 'auto', calls: 12, reached: 7, meetings: 2 }],
    byQuestion: [{ key: 'price', count: 4, examples: ['C’est combien ?'] }], brakes: ['Sa femme répond'], coaching: null,
  };

  it('dit ce qui revient, et donne les conseils à la demande', async () => {
    const onCoached = vi.fn();
    const lesson = { at: new Date().toISOString(), calls: 7, lessons: [{ title: 'Dites le prix plus tôt', why: '4 appels sur 7', say: 'C’est 99 euros par mois.' }] };
    apiMock.post.mockResolvedValue({ data: lesson });
    const { rerender } = render(<CallInsights stats={stats} onCoached={onCoached} />);
    expect(screen.getByText('« C’est combien ? »')).toBeInTheDocument();
    expect(screen.getByText('4 sur 7')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Que dois-je changer ?' }));
    await waitFor(() => expect(onCoached).toHaveBeenCalledWith(lesson));
    rerender(<CallInsights stats={{ ...stats, coaching: lesson }} onCoached={onCoached} />);
    expect(screen.getByText('Dites le prix plus tôt')).toBeInTheDocument();
    expect(callsInShort(stats).back).toEqual(['On vous demande surtout : le prix (4 fois).', 'Le refus qui revient : gère déjà ses appels (3 fois).']);
  });

  it('tient avec l’ancienne API, qui ne connaît pas les questions', () => {
    const { byQuestion, brakes, analysed, coaching, ...old } = stats;
    render(<CallInsights stats={old} onCoached={vi.fn()} />);
    expect(screen.getByText(/Aucune question lue/)).toBeInTheDocument();
  });
});
