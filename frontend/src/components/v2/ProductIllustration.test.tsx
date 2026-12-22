import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ProductIllustration, {
  PRODUCT_ILLUSTRATION_KINDS,
  type ProductIllustrationKind,
} from './ProductIllustration';

afterEach(cleanup);

describe('ProductIllustration', () => {
  it.each(['fr', 'en', 'nl'] as const)('keeps the hero focused on the call and booking (%s)', (lang) => {
    const { container } = render(<ProductIllustration kind="overview" lang={lang} />);
    expect(container.querySelector('.pi-overview__note')).toBeNull();
    expect(container.textContent).not.toMatch(/Transmise à votre équipe|Forwarded to your team/);
    expect(container.querySelector('.pi-overview__phone')).toBeInTheDocument();
    expect(container.querySelector('.pi-overview__booking')).toBeInTheDocument();
  });
  it.each(PRODUCT_ILLUSTRATION_KINDS)('rend le genre « %s » en français', (kind) => {
    render(<ProductIllustration kind={kind} lang="fr" />);
    expect(
      screen.getByRole('img', {
        name: /Illustration du fonctionnement/u,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Illustration du fonctionnement')).not.toBeInTheDocument();
  });

  it.each(PRODUCT_ILLUSTRATION_KINDS)('rend le genre « %s » en anglais', (kind) => {
    render(<ProductIllustration kind={kind} lang="en" />);
    expect(
      screen.getByRole('img', { name: /How it works illustration/u }),
    ).toBeInTheDocument();
    expect(screen.queryByText('How it works illustration')).not.toBeInTheDocument();
  });

  it.each(PRODUCT_ILLUSTRATION_KINDS)('rend le genre « %s » en néerlandais', (kind) => {
    render(<ProductIllustration kind={kind} lang="nl" />);
    expect(screen.getByRole('img', { name: /Illustratie van de werking/u })).toBeInTheDocument();
  });

  it.each(['fr', 'en', 'nl'] as const)('explains FAQ-backed answers rather than showing an intake form (%s)', (lang) => {
    const { container } = render(<ProductIllustration kind="knowledge" lang={lang} />);
    expect(screen.getByText('FAQ')).toBeInTheDocument();
    expect(screen.getByText({ fr: 'Base de connaissances', en: 'Knowledge base', nl: 'Kennisbank' }[lang])).toBeInTheDocument();
    expect(container.querySelector('.pi-knowledge__answer')).toBeInTheDocument();
    expect(container.querySelector('.pi-intake__grid')).toBeNull();
  });
  it('shows an instruction and changed setting, not a generic launch checklist', () => {
    const { container } = render(<ProductIllustration kind="setup" lang="fr" />);
    expect(screen.getByText('Votre consigne')).toBeInTheDocument();
    expect(screen.getByText('09:00–13:00')).toBeInTheDocument();
    expect(container.querySelector('.pi-setup__item')).toBeNull();
  });
  it('couvre les dix genres attendus', () => {
    expect(PRODUCT_ILLUSTRATION_KINDS).toEqual([
      'overview',
      'booking',
      'transfer',
      'intake',
      'returning',
      'knowledge',
      'setup',
      'conversation',
      'summary',
      'insight',
    ] satisfies ProductIllustrationKind[]);
  });

  it('keeps compact layout and accessible description without a visible caption', () => {
    const { container } = render(<ProductIllustration kind="setup" lang="fr" compact />);
    expect(container.querySelector('figcaption')).toBeNull();
    expect(screen.getByRole('img', { name: /Illustration du fonctionnement/ })).toHaveClass('pi--compact');
  });

  it('le dessin interne est masqué aux technologies d’assistance', () => {
    render(<ProductIllustration kind="overview" lang="fr" />);
    const draw = document.querySelector('.pi__draw');
    expect(draw).toHaveAttribute('aria-hidden', 'true');
  });

  it('aucune image « écran » ni « personnage » externe', () => {
    render(<ProductIllustration kind="intake" lang="fr" />);
    expect(document.querySelector('.pi img')).toBeNull();
    for (const src of ['/screens', '/characters']) {
      expect(document.querySelector(`img[src^="${src}"]`)).toBeNull();
    }
  });

  it('aucun faux contrôle interactif à l’intérieur du dessin', () => {
    render(<ProductIllustration kind="conversation" lang="fr" />);
    const frame = document.querySelector('.pi__frame');
    expect(frame).not.toBeNull();
    expect(frame!.querySelectorAll('button, a, input, textarea, select')).toHaveLength(0);
  });

  it('désactive l’entrée animée en réduction de mouvement', () => {
    render(<ProductIllustration kind="booking" lang="fr" />);
    expect(document.querySelector('.pi__rise')).not.toBeNull();
  });
});
