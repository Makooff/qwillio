import type { ReactElement, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Lang } from '../../i18n';
import { useLang } from '../../stores/langStore';
import { useSEO } from '../../hooks/useSEO';
import Affiliate from './Affiliate';
import Partenaires from './Partenaires';
import Receptionist from './Receptionist';

vi.mock('../../components/v2/PublicShell', () => ({ default: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('../../components/v2/RevealV2', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('../../components/v2/motion/TextReveal', () => ({ default: ({ children }: { children: ReactNode }) => <span>{children}</span> }));
vi.mock('../../components/v2/motion/StepFrame', () => ({ default: () => null }));
vi.mock('../../hooks/useSEO', () => ({ useSEO: vi.fn() }));
/* jsdom has neither; the pages only read them to start animations. */
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
class NoObserver { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('IntersectionObserver', NoObserver);
vi.stubGlobal('ResizeObserver', NoObserver);
afterEach(() => { cleanup(); useLang.setState({ lang: 'fr' }); });

/** Every text and accessible label of the page, plus its title and description. */
function copyOf(page: ReactElement, lang: Lang): Set<string> {
  useLang.setState({ lang });
  const { container } = render(<MemoryRouter>{page}</MemoryRouter>);
  const out: string[] = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) out.push(walker.currentNode.textContent ?? '');
  container.querySelectorAll('[aria-label]').forEach((el) => out.push(el.getAttribute('aria-label') ?? ''));
  const seo = vi.mocked(useSEO).mock.lastCall![0];
  out.push(seo.title ?? '', seo.description ?? '');
  cleanup();
  return new Set(out.map((t) => t.trim()).filter((t) => /\p{L}{2}/u.test(t)));
}

/* Names and words written the same way in both languages. */
const SAME = /^(Qwillio|FAQ|Contact|Camille|Julie Martin|(Marc|Sarah|Inès|Tom) \p{L}+|AI|FR\/NL\/EN|2 min 10|November|Highlights|Marie|Nour|Lucas|Théo|Hugo|Léa|Sofia|Adrien|Julien|Solo|Starter|Pro|Enterprise|LinkedIn|E-mail)$/u;

describe('the pages announced as Dutch are written in Dutch', () => {
  it.each([
    ['/receptionist', <Receptionist />],
    ['/affiliate', <Affiliate />],
    ['/partenaires-fiduciaires', <Partenaires />],
  ])('%s leaves no French or English copy', (_path, page) => {
    const nl = [...copyOf(page, 'nl')];
    const fr = copyOf(page, 'fr');
    const en = copyOf(page, 'en');
    expect(nl.length).toBeGreaterThan(20);
    expect(nl.filter((t) => (fr.has(t) || en.has(t)) && !SAME.test(t))).toEqual([]);
  });
});
