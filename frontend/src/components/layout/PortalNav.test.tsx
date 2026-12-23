import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { Phone, Users } from '../icons';
import DashboardShell from './DashboardShell';
import { PORTAL_NAV, tabEntries, moreEntries, visibleFor } from './portalNav';
import { CommandPalette } from './PortalCommands';
import PortalCommands from './PortalCommands';

vi.mock('../../stores/authStore', () => ({
  useAuthStore: () => ({ user: { name: 'Mat Pol', email: 'a@b.c' }, logout: () => {} }),
}));
const apiGet = vi.fn();
vi.mock('../../services/api', () => ({ default: { get: (...a: unknown[]) => apiGet(...a) } }));

afterEach(() => { cleanup(); apiGet.mockReset(); });

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname}{l.search}</p>;
}

describe('PORTAL_NAV, le tableau unique', () => {
  it('donne trois onglets ordonnés (le chat est un geste, pas une page), le reste va dans « Plus »', () => {
    const all = visibleFor('pro', () => true);
    expect(tabEntries(all).map(e => e.path)).toEqual(['/dashboard', '/dashboard/calls', '/dashboard/bookings']);
    const more = moreEntries(all);
    expect(more.main.map(e => e.path)).toContain('/dashboard/leads');
    expect(more.settings.map(e => e.path)).toContain('/dashboard/account');
    expect(more.main.length + more.settings.length + 3).toBe(PORTAL_NAV.length);
  });

  it('range les réglages de la réceptionniste EN TÊTE de Paramètres', () => {
    const settings = PORTAL_NAV.filter(e => e.group === 'settings');
    expect(settings[0].path).toBe('/dashboard/receptionist');
  });

  it('retire les entrées que le forfait ne couvre pas', () => {
    const solo = visibleFor('solo', (_p, c) => c !== 'crm');
    expect(solo.find(e => e.path === '/dashboard/crm/deals')).toBeUndefined();
  });

  it('n’a pas deux fois le même raccourci', () => {
    const keys = PORTAL_NAV.map(e => e.shortcut).filter(Boolean);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

function mountShell(path = '/dashboard/calls') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="*" element={
          <DashboardShell
            primaryNav={[{ path: '/dashboard/calls', icon: Phone, label: 'Appels' }]}
            pageTitles={{ '/dashboard/calls': 'Appels', '/dashboard/receptionist': 'Réceptionniste IA' }}
            mobileNav={[{ path: '/dashboard/calls', icon: Phone, label: 'Appels' }]}
            moreNav={{ label: 'Plus', title: 'Toutes les pages', sections: [{ items: [{ path: '/dashboard/receptionist', icon: Users, label: 'Réceptionniste IA' }] }] }}
            scope="t" userFallbackName="C" userFallbackInitials="C"
            overlay={<Where />}
          />
        } />
      </Routes>
    </MemoryRouter>,
  );
}

describe('la barre d’onglets du téléphone', () => {
  it('porte un onglet « Plus » qui ouvre la feuille', () => {
    mountShell();
    const bar = screen.getByTestId('mobile-tab-bar');
    const more = screen.getByRole('button', { name: 'Plus' });
    expect(bar).toContainElement(more);
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(screen.getByTestId('more-sheet')).toBeInTheDocument();
    expect(more).toHaveAttribute('aria-expanded', 'true');
  });

  it('marque l’onglet de la page courante', () => {
    mountShell();
    expect(screen.getByRole('link', { name: 'Appels', current: 'page' })).toBeInTheDocument();
  });

  it('ferme la feuille en choisissant une page, et y navigue', async () => {
    mountShell();
    fireEvent.click(screen.getByRole('button', { name: 'Plus' }));
    fireEvent.click(screen.getByRole('link', { name: /Réceptionniste IA/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/dashboard/receptionist');
    await waitFor(() => expect(screen.queryByTestId('more-sheet')).not.toBeInTheDocument());
  });

  it('affiche le titre de la page dans l’entête mobile, à la place du menu', () => {
    const { container } = mountShell();
    expect(container.querySelector('header h1')).toHaveTextContent('Appels');
  });
});

describe('la palette de commandes', () => {
  const entries = PORTAL_NAV;

  it('s’ouvre avec Ctrl+K et se ferme avec Échap', async () => {
    render(<MemoryRouter><PortalCommands entries={entries} /></MemoryRouter>);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    const input = await screen.findByRole('combobox');
    fireEvent.keyDown(input, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('combobox')).not.toBeInTheDocument());
  });

  it('filtre les pages et ouvre la première avec Entrée', () => {
    const onGo = vi.fn();
    render(<MemoryRouter><CommandPalette open onClose={() => {}} entries={entries} onGo={onGo} /></MemoryRouter>);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'factu' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onGo).toHaveBeenCalledWith('/dashboard/billing');
  });

  it('cherche les appelants au serveur et mène à leurs appels', async () => {
    apiGet.mockResolvedValue({ data: { data: [{ callerName: 'Jan Peeters', callerNumber: '+32471001371' }] } });
    const onGo = vi.fn();
    render(<MemoryRouter><CommandPalette open onClose={() => {}} entries={entries} onGo={onGo} /></MemoryRouter>);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Jan' } });
    const hit = await screen.findByRole('option', { name: /Jan Peeters/ });
    expect(apiGet).toHaveBeenCalledWith('/my-dashboard/calls', { params: { q: 'Jan', limit: 8, page: 1 } });
    fireEvent.click(hit);
    expect(onGo).toHaveBeenCalledWith('/dashboard/calls?phone=%2B32471001371');
  });

  it('« g » puis « l » va aux leads, « ? » ouvre l’aide', async () => {
    render(<MemoryRouter initialEntries={['/dashboard']}><PortalCommands entries={entries} /><Where /></MemoryRouter>);
    fireEvent.keyDown(document, { key: 'g' });
    fireEvent.keyDown(document, { key: 'l' });
    expect(screen.getByTestId('where')).toHaveTextContent('/dashboard/leads');
    fireEvent.keyDown(document, { key: '?' });
    expect(screen.getByRole('dialog', { name: 'Raccourcis clavier' })).toBeInTheDocument();
  });

  it('ignore les raccourcis pendant la saisie', () => {
    render(<MemoryRouter initialEntries={['/dashboard']}><input data-testid="f" /><PortalCommands entries={entries} /><Where /></MemoryRouter>);
    const f = screen.getByTestId('f');
    fireEvent.keyDown(f, { key: 'g' });
    fireEvent.keyDown(f, { key: 'l' });
    expect(screen.getByTestId('where')).toHaveTextContent('/dashboard');
    expect(screen.getByTestId('where')).not.toHaveTextContent('leads');
  });
});
