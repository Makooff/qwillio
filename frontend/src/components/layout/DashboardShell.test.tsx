import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { LayoutDashboard } from '../icons';
import DashboardShell from './DashboardShell';

vi.mock('../../stores/authStore', () => ({
  useAuthStore: () => ({ user: { name: 'Mat Pol', email: 'a@b.c' }, logout: () => {} }),
}));

afterEach(cleanup);

function mount() {
  return render(
    <MemoryRouter>
      <DashboardShell
        primaryNav={[{ path: '/dashboard', icon: LayoutDashboard, label: 'Accueil', exact: true }]}
        settingsSub={[{ path: '/dashboard/account', icon: LayoutDashboard, label: 'Compte' }]}
        pageTitles={{ '/': 'Accueil' }}
        mobileNav={[{ path: '/dashboard', icon: LayoutDashboard, label: 'Home', exact: true }]}
        scope="test"
        userFallbackName="Client"
        userFallbackInitials="CL"
      />
    </MemoryRouter>,
  );
}

const header = (c: HTMLElement) => c.querySelector('header')!;

describe('l’entête mobile en vignette', () => {
  /* Ce qu'on a retiré: la plaque opaque et le filet du bas. Les deux
     découpaient l'entête du contenu au lieu de l'y fondre. */
  it('n’a ni fond peint ni bord', () => {
    const { container } = mount();
    const h = header(container);
    expect(h.style.background).toBe('');
    expect(h.style.borderBottom).toBe('');
  });

  /**
   * La régression que ce test tient, et elle ne se voit QUE sur un iPhone.
   *
   * Sur WebKit, un `-webkit-backdrop-filter` posé sur un élément qui porte
   * aussi un `-webkit-mask-image` n'est pas rendu: le voile devient une teinte
   * plate, sans flou. Blink s'en accommode, donc l'erreur passe inaperçue au
   * développement. Le masque et le filtre doivent donc vivre sur DEUX éléments.
   *
   * jsdom ne connaît ni `backdrop-filter` ni son préfixe et les retire de
   * l'attribut `style`: on ne peut pas les lire ici. Ce qui reste vérifiable,
   * et qui est exactement la condition de la correction, c'est la SÉPARATION —
   * la boîte masquée porte une couche fille distincte, reconnaissable au
   * `translateZ(0)` qui accompagne le filtre.
   */
  it('sépare le masque du flou sur deux éléments', () => {
    const { container } = mount();
    const masked = header(container).querySelector<HTMLElement>('[style*="mask-image"]');
    expect(masked).not.toBeNull();

    const layer = masked!.querySelector<HTMLElement>('[style*="translateZ(0)"]');
    expect(layer).not.toBeNull();
    // La couche du filtre ne masque rien, et la boîte masquée ne filtre rien.
    expect(layer!.style.maskImage || '').toBe('');
    expect(layer!.parentElement).toBe(masked);
  });

  /* Le voile déborde sous la barre: c'est ce débordement qui fait la
     dissolution. S'il s'arrêtait à la hauteur de l'entête, il rendrait le bord
     franc qu'on vient d'enlever. */
  it('prolonge le voile sous l’entête', () => {
    const { container } = mount();
    const masked = header(container).querySelector<HTMLElement>('[style*="mask-image"]')!;
    expect(parseInt(masked.style.height, 10)).toBeGreaterThan(100);
  });

  /**
   * La régression qui a fait croire que la vignette n'avait jamais été posée.
   *
   * Le voile et son masque étaient corrects, mais l'entête était la SŒUR de
   * `<main>`, qui est la zone de défilement. Le contenu commençait donc sous
   * elle et ne passait jamais derrière: on ne floutait que le fond plat du
   * panneau. Visuellement, rien, et un bord franc en haut de page.
   *
   * Deux conditions, indissociables: l'entête recouvre (`absolute`), et
   * `<main>` réserve sa hauteur en PADDING — une marge remettrait le contenu
   * en butée sous le voile au lieu de le laisser glisser dessous.
   */
  it('recouvre la zone de défilement au lieu de la surmonter', () => {
    const { container } = mount();
    expect(header(container).className).toContain('absolute');

    const main = container.querySelector('main')!;
    expect(main.className).toMatch(/\bpt-\[\d+px\]/);
    expect(main.className).toContain('overflow-auto');
  });

  /* Une entrée de la barre peut viser un panneau, donc porter un fragment
     (`/dashboard/receptionist#identite`). `pathname` ne contient jamais le
     `#`: comparer les chaînes telles quelles rendait l'onglet inactif et
     faisait disparaître la bulle alors qu'on est bien dessus. */
  it('reconnaît l’onglet actif même quand son chemin porte un fragment', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/dashboard/receptionist']}>
        <DashboardShell
          primaryNav={[{ path: '/dashboard', icon: LayoutDashboard, label: 'Accueil' }]}
          pageTitles={{}}
          mobileNav={[
            { path: '/dashboard', icon: LayoutDashboard, label: 'Home', exact: true },
            { path: '/dashboard/receptionist#identite', icon: LayoutDashboard, label: 'IA' },
          ]}
          scope="test"
          userFallbackName="Client"
          userFallbackInitials="CL"
        />
      </MemoryRouter>,
    );
    const ia = container.querySelector('a[href*="receptionist"]')!;
    // Actif = pleine opacité; inactif = 40 %.
    expect((ia as HTMLElement).style.color).toContain('255, 255, 255');
  });

  /* « Paramètres » de la barre du bas mène au compte, mais il doit rester
     allumé sur les trois autres pages de réglages (facturation, intégrations,
     support). Sans `match`, l'onglet s'éteignait dès qu'on quittait le compte,
     et la barre paraissait ne plus savoir où l'on est. */
  it('suit l’onglet actif sur les pages rattachées', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/dashboard/billing']}>
        <DashboardShell
          primaryNav={[{ path: '/dashboard', icon: LayoutDashboard, label: 'Accueil' }]}
          pageTitles={{}}
          mobileNav={[
            { path: '/dashboard/calls', icon: LayoutDashboard, label: 'Appels' },
            { path: '/dashboard/account', icon: LayoutDashboard, label: 'Paramètres',
              match: ['/dashboard/billing', '/dashboard/integrations', '/dashboard/support'] },
          ]}
          scope="test"
          userFallbackName="Client"
          userFallbackInitials="CL"
        />
      </MemoryRouter>,
    );
    const settings = container.querySelector('a[href="/dashboard/account"]') as HTMLElement;
    const calls = container.querySelector('a[href="/dashboard/calls"]') as HTMLElement;
    expect(settings.style.color).toBe('rgb(255, 255, 255)');
    expect(calls.style.color).toBe('rgba(255, 255, 255, 0.4)');
  });

  /* Un lecteur d'écran annonçait un « bouton » sans nom, et l'état
     ouvert/fermé du panneau n'était exposé nulle part. */
  it('donne un nom accessible au bouton menu et expose son état', () => {
    const { container } = mount();
    const burger = header(container).querySelector('button')!;
    expect(burger).toHaveAttribute('aria-label', 'Ouvrir le menu');
    expect(burger).toHaveAttribute('aria-expanded', 'false');
    expect(burger).toHaveAttribute('aria-controls', 'dashboard-mobile-sidebar');
  });

  it('basculle nom et état quand le panneau s’ouvre', async () => {
    const { container } = mount();
    const burger = header(container).querySelector('button')!;
    await fireEvent.click(burger);
    expect(burger).toHaveAttribute('aria-expanded', 'true');
    expect(burger).toHaveAttribute('aria-label', 'Fermer le menu');
    const panel = container.querySelector('#dashboard-mobile-sidebar');
    expect(panel).not.toBeNull();
  });

  /* Le voile est un élément positionné: il se peint au-dessus du contenu en
     flux. Sans `relative` sur ce qui doit rester lisible, la grille et l'avatar
     passeraient dessous. */
  it('garde le contenu de l’entête au-dessus du voile', () => {
    const { container } = mount();
    const h = header(container);
    const burger = h.querySelector('button')!;
    expect(burger.className).toContain('relative');
  });
});

describe('la barre du bas — icônes seules, centrées', () => {
  /* « Rendez-vous » débordait de la pastille quand l'onglet actif affichait
     son nom. Désormais AUCUN onglet ne montre de libellé: la barre garde ses
     cinq positions, l'icône est seule et centrée verticalement. Le nom reste
     porté par `aria-label` (nom accessible du lien). */
  function mountBar(pathname: string) {
    return render(
      <MemoryRouter initialEntries={[pathname]}>
        <DashboardShell
          primaryNav={[{ path: '/dashboard', icon: LayoutDashboard, label: 'Accueil' }]}
          pageTitles={{}}
          mobileNav={[
            { path: '/dashboard', icon: LayoutDashboard, label: 'Accueil', exact: true },
            { path: '/dashboard/bookings', icon: LayoutDashboard, label: 'Rendez-vous' },
          ]}
          scope="test"
          userFallbackName="Client"
          userFallbackInitials="CL"
        />
      </MemoryRouter>,
    );
  }

  /* Le lien de la barre du bas, pas celui de la barre latérale (les deux
     partagent le href dans jsdom, où `hidden md:flex` ne cache rien). */
  const lien = (c: HTMLElement, href: string) => {
    const links = [...c.querySelectorAll<HTMLElement>(`a[href="${href}"]`)];
    const bar = links.find(l => l.className.includes('min-h-[52px]'));
    expect(bar).toBeDefined();
    return bar!;
  };

  it('ne rend aucun libellé visible, même sous l’onglet actif', () => {
    const { container } = mountBar('/dashboard/bookings');
    const actif = lien(container, '/dashboard/bookings');
    // Seule l'icône (svg) habite le lien: aucun nœud texte, donc pas de
    // débordement possible quel que soit le libellé.
    expect(actif.textContent).toBe('');
    expect(actif).toHaveAttribute('aria-label', 'Rendez-vous');
    // L'onglet actif se reconnaît encore à sa couleur pleine.
    expect(actif.style.color).toBe('rgb(255, 255, 255)');
  });

  it('centre verticalement l’icône de chaque onglet, actif ou non', () => {
    const { container } = mountBar('/dashboard/bookings');
    for (const href of ['/dashboard', '/dashboard/bookings']) {
      const l = lien(container, href);
      expect(l.className).toContain('items-center');
      expect(l.className).toContain('justify-center');
      expect(l.className).not.toContain('flex-col');
    }
  });
});

describe('le geste de navigation (l’agent)', () => {
  it('est un onglet de la barre du bas ET une ligne de la barre latérale, qui ouvrent la fenêtre', () => {
    const onOpen = vi.fn();
    const { getByTestId, container } = render(
      <MemoryRouter>
        <DashboardShell
          primaryNav={[{ path: '/admin', icon: LayoutDashboard, label: 'Dashboard', exact: true }]}
          pageTitles={{ '/': 'Admin' }}
          mobileNav={[{ path: '/admin', icon: LayoutDashboard, label: 'Home', exact: true }]}
          navAction={{ icon: LayoutDashboard, label: 'Agent', open: false, onOpen, hint: '⌘J' }}
          scope="test"
          userFallbackName="Admin"
          userFallbackInitials="AD"
        />
      </MemoryRouter>,
    );
    const tab = getByTestId('mobile-tab-bar').querySelector<HTMLButtonElement>('button[aria-label="Agent"]');
    expect(tab).not.toBeNull();
    expect(tab).toHaveAttribute('aria-haspopup', 'dialog');
    fireEvent.click(tab!);

    const side = [...container.querySelectorAll('aside button')].find(b => b.textContent?.includes('Agent'));
    expect(side).toBeTruthy();
    fireEvent.click(side!);
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('n’apparaît pas sur un portail qui n’en déclare pas', () => {
    const { getByTestId } = mount();
    expect(getByTestId('mobile-tab-bar').querySelector('button[aria-haspopup="dialog"]')).toBeNull();
  });
});
