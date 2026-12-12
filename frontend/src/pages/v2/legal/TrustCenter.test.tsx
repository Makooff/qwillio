import type { ReactElement } from 'react';
import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import app from '../../../App.tsx?raw';
import footer from '../../../components/v2/FooterV2.tsx?raw';
import sitemap from '../../../../public/sitemap.xml?raw';
import securityTxt from '../../../../public/.well-known/security.txt?raw';
import terms from './Terms.tsx?raw';
import retentionService from '../../../../../backend/src/services/data-retention.service.ts?raw';
import { SECURITY_TXT_EXPIRES } from '../../../config/company';
import { RETENTION } from '../../../config/trust';
import { useLang } from '../../../stores/langStore';
import Privacy from './Privacy';
import Terms from './Terms';
import Sla from './Sla';
import Gdpr from './Gdpr';

const PAGES = ['confiance', 'cookies', 'sous-traitants', 'accessibilite', 'divulgation-responsable', 'transparence-ia'];

describe('centre de confiance', () => {
  it('chaque page est routée, dans le pied de page et dans le sitemap (fr et nl)', () => {
    for (const p of PAGES) {
      expect(app).toContain(`path="${p}"`);
      if (p !== 'divulgation-responsable') expect(footer).toContain(`'/${p}'`);
      expect(sitemap).toContain(`https://qwillio.com/fr/${p}</loc>`);
      expect(sitemap).toContain(`https://qwillio.com/nl/${p}</loc>`);
    }
    expect(app).toContain('path="trust"');
  });

  it('security.txt expire à la date de company.ts, et dans le futur', () => {
    expect(securityTxt).toContain(`Expires: ${SECURITY_TXT_EXPIRES}`);
    expect(new Date(SECURITY_TXT_EXPIRES).getTime()).toBeGreaterThan(Date.now());
  });

  it('les durées de conservation affichées sont celles de la purge', () => {
    expect(retentionService).toContain(`DEFAULT_RETENTION_DAYS = ${RETENTION.defaultDays};`);
    expect(retentionService).toContain(`MIN_RETENTION_DAYS = ${RETENTION.minDays};`);
    expect(retentionService).toContain(`MAX_RETENTION_DAYS = ${RETENTION.maxDays};`);
  });

  it('les conditions ne gardent ni dollars, ni Delaware, ni rétention inventée', () => {
    const code = terms.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const bad of ['Delaware', 'USD', '30 jours après résiliation']) {
      expect(code).not.toContain(bad);
    }
    expect(code).not.toMatch(/\$\d|\d\s?\$/);
    expect(code).toContain('droit belge');
  });
});

describe('pages légales en néerlandais', () => {
  beforeEach(() => {
    useLang.setState({ lang: 'nl' });
    // jsdom n'a pas IntersectionObserver, dont LegalShell se sert pour le sommaire.
    globalThis.IntersectionObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    } as unknown as typeof IntersectionObserver;
  });

  const cases: [string, () => ReactElement, RegExp][] = [
    ['Privacy', () => <Privacy />, /Verzamelde gegevens/],
    ['Terms', () => <Terms />, /Toepasselijk recht en geschillen/],
    ['Sla', () => <Sla />, /Berekening van de beschikbaarheid/],
    ['Gdpr', () => <Gdpr />, /Uw 7 rechten/],
  ];

  for (const [name, el, nl] of cases) {
    it(`${name} se lit en néerlandais sur /nl`, () => {
      render(<MemoryRouter>{el()}</MemoryRouter>);
      expect(screen.getAllByText(nl).length).toBeGreaterThan(0);
    });
  }
});
