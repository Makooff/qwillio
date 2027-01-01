import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const apiMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ default: apiMock }));

import { useLang } from '../../stores/langStore';
import ProspectPage from './ProspectPage';

const page = { businessName: 'Plomberie Dubois', businessType: 'plombier', city: 'Ixelles', optedOut: false, calendar: { open: false, hostName: null } };
const mount = (query = '') => render(
  <MemoryRouter initialEntries={[`/p/abc123${query}`]}><Routes><Route path="/p/:token" element={<ProspectPage />} /></Routes></MemoryRouter>,
);
const events = () => apiMock.post.mock.calls.filter(([u]) => String(u).endsWith('/event'));
/** L'onglet reste ouvert deux secondes. */
const look = () => act(() => new Promise(r => setTimeout(r, 1700)));

beforeEach(() => {
  vi.clearAllMocks();
  useLang.setState({ lang: 'fr' });
  apiMock.get.mockResolvedValue({ data: page });
  apiMock.post.mockResolvedValue({ data: { ok: true } });
});
afterEach(cleanup);

describe('page personnelle d’un prospect', () => {
  it('porte son nom et signale UNE ouverture, avec le canal du lien', async () => {
    mount('?s=sms');
    expect(await screen.findByRole('heading', { level: 1, name: /Plomberie Dubois/ })).toBeInTheDocument();
    await look();
    expect(events()).toEqual([['/public/prospect-page/abc123/event', { kind: 'open', source: 'sms' }]]);
  });

  it('l’aperçu du fondateur n’est pas une visite', async () => {
    mount('?apercu=1');
    await screen.findByRole('heading', { level: 1 });
    await look();
    expect(events()).toHaveLength(0);
  });

  it('dit d’où viennent les données et que l’ouverture est signalée', async () => {
    const { container } = mount('?apercu=1');
    await screen.findByRole('heading', { level: 1 });
    expect(container.textContent).toMatch(/informations publiques/);
    expect(container.textContent).toMatch(/Son ouverture nous est signalée/);
  });

  it('« ne plus être contacté » demande une confirmation puis s’exécute', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Ne plus être contacté' }));
    expect(apiMock.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Oui/ }));
    expect(await screen.findByText('C’est noté.')).toBeInTheDocument();
    expect(apiMock.post).toHaveBeenCalledWith('/public/prospect-page/abc123/opt-out');
  });

  it('le fondateur qui relit ne peut pas désinscrire son prospect par erreur', async () => {
    mount('?apercu=1');
    fireEvent.click(await screen.findByRole('button', { name: 'Ne plus être contacté' }));
    fireEvent.click(screen.getByRole('button', { name: /^Oui/ }));
    expect(apiMock.post).not.toHaveBeenCalled();
  });

  it('celui qui a refusé ne revoit aucune vente', async () => {
    apiMock.get.mockResolvedValue({ data: { ...page, optedOut: true } });
    mount();
    expect(await screen.findByText(/Nous ne contacterons plus Plomberie Dubois/)).toBeInTheDocument();
    await look();
    expect(events()).toHaveLength(0);
  });
});
