import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import EmptyState from './EmptyState';
import { t } from '../../styles/admin-theme';

afterEach(cleanup);

describe('EmptyState (design system)', () => {
  it('renders title and description with token colors', () => {
    render(<EmptyState title="Aucun appel" description="Les enregistrements apparaîtront ici." />);
    expect(screen.getByRole('heading', { name: 'Aucun appel' })).toHaveStyle({ color: t.text });
    expect(screen.getByText('Les enregistrements apparaîtront ici.')).toHaveStyle({ color: t.textSec });
  });

  /* Référence validée le 21/12/2026: la pilule pleine claire de Compte. */
  it('action button is the filled light pill and fires onClick', () => {
    const onClick = vi.fn();
    render(<EmptyState title="Vide" action={{ label: 'Créer', onClick }} />);
    const btn = screen.getByRole('button', { name: 'Créer' });
    expect(btn).toHaveStyle({ background: '#F5F5F7', border: '1px solid #F5F5F7' });
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledOnce();
  });
});
