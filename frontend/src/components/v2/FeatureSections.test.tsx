import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';
import { AgendaSection, BeyondCalls, ChannelsSection, FeatureIndex } from './FeatureSections';
import type { Lang } from '../../i18n';

vi.mock('./RevealV2', () => ({
  default: ({ children, as: Tag = 'div' }: { children: ReactNode; as?: 'li' | 'div' }) => <Tag>{children}</Tag>,
}));
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
afterEach(cleanup);

const all = (lang: Lang) =>
  render(<MemoryRouter><BeyondCalls lang={lang} /><AgendaSection lang={lang} /><ChannelsSection lang={lang} /><FeatureIndex lang={lang} /></MemoryRouter>);
const row = (title: string) => screen.getByText(title).closest('li') ?? screen.getByText(title).closest('article');

/* Les paliers de `backend/src/config/plan-features.ts`: une fonction réservée
   annoncée sans son palier serait vendue à qui n'y a pas droit. */
describe('feature sections', () => {
  it('names the plan of every reserved feature', () => {
    all('fr');
    for (const t of ['Une annulation ne laisse plus de trou', 'Vos clients reviennent au bon moment', 'Un appel sans rendez-vous est relancé', 'Place libérée, rappel de retour, relance d’appel', 'Bilan du mois et analyses avancées', 'HubSpot, Zapier, Make et n8n', 'Photos, dictée et questions proposées']) {
      expect(row(t)).toHaveTextContent('Dès Pro');
    }
    for (const t of ['Le chat, sur votre site et par SMS', 'Chat sur votre site', 'Réponses aux SMS']) expect(row(t)).toHaveTextContent('Dès Starter');
    expect(row('Plusieurs lignes (sur devis) et API')).toHaveTextContent('Enterprise');
    expect(row('Votre page de réservation')).toHaveTextContent('Tous les forfaits');
  });

  it('does not promise the reply-1-or-2 reminder, which depends on a server setting', () => {
    const { container } = all('fr');
    expect(container.textContent).not.toMatch(/Répondez 1/);
  });

  it('is written in each language', () => {
    const text = (lang: Lang) => {
      const { container } = all(lang);
      const out = [...container.querySelectorAll('h2, h3, p, li')].map((e) => e.textContent ?? '').filter((t) => /\p{L}{3}/u.test(t));
      cleanup();
      return out;
    };
    const [fr, en, nl] = [new Set(text('fr')), new Set(text('en')), text('nl')];
    expect(nl.filter((t) => fr.has(t) || en.has(t))).toEqual([]);
  });
});
