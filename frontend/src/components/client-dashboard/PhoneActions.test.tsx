import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import PhoneActions, { dialable } from './PhoneActions';
import SlideOver from './SlideOver';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function setWidth(width: number) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: width >= Number(/min-width:\s*(\d+)/.exec(q)?.[1] ?? 0) && !q.includes('reduce'),
    media: q, addEventListener: () => {}, removeEventListener: () => {},
  }));
}

describe('dialable', () => {
  it('rend un numéro composable', () => {
    expect(dialable('+32 471 00 13 71')).toBe('+32471001371');
    expect(dialable('32471001371')).toBe('+32471001371');
    expect(dialable('0471/00.13.71')).toBe('0471001371');
    expect(dialable('')).toBe('');
  });
});

describe('PhoneActions', () => {
  it('pose un lien tel: et un lien sms:', () => {
    render(<PhoneActions number="+32 471 00 13 71" />);
    expect(screen.getByRole('link', { name: /Appeler/ })).toHaveAttribute('href', 'tel:+32471001371');
    expect(screen.getByRole('link', { name: /SMS/ })).toHaveAttribute('href', 'sms:+32471001371');
  });
  it('ne rend rien sans numéro', () => {
    const { container } = render(<PhoneActions number={null} />);
    expect(container).toBeEmptyDOMElement();
  });
  it('version carte: une seule cible d’appel de 44 px', () => {
    render(<PhoneActions compact number="+32471001371" />);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0].className).toContain('min-h-[44px]');
  });
});

describe('SlideOver, deux versions', () => {
  it('poste: fiche en ligne, sans voile modal', () => {
    setWidth(1440);
    render(<SlideOver variant="inline" title="Détails" onClose={() => {}}><p>x</p></SlideOver>);
    expect(screen.getByTestId('detail-inline')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
  it('téléphone: fiche modale plein écran', () => {
    setWidth(390);
    render(<SlideOver title="Détails" onClose={() => {}}><p>x</p></SlideOver>);
    expect(screen.getByRole('dialog').className).toContain('inset-0');
  });
});
