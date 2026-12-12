import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import KnowledgeImport from './KnowledgeImport';

const post = vi.hoisted(() => vi.fn());
vi.mock('../../services/api', () => ({ default: { post } }));

afterEach(() => { cleanup(); post.mockReset(); });

const response = {
  data: {
    source: { kind: 'website', pages: [{ url: 'https://cabinet.test/', title: 'Cabinet' }], blockedByRobots: 0 },
    proposals: {
      fields: [
        { id: 'parkingAccess', label: 'Accès et stationnement', value: 'Parking gratuit dans la cour', sourceUrl: 'https://cabinet.test/' },
        { id: 'insuranceAccepted', label: 'Mutuelles acceptées', value: 'Toutes les mutuelles', sourceUrl: 'https://cabinet.test/' },
      ],
      items: [{ category: 'soins', name: 'Détartrage', price: '45 €', sourceUrl: 'https://cabinet.test/tarifs' }],
      faq: [],
    },
  },
};

describe('KnowledgeImport', () => {
  it('propose sans écrire, ne coche pas un champ déjà rempli, et ne rend que ce qui est gardé', async () => {
    post.mockResolvedValue(response);
    const onApply = vi.fn();
    render(<KnowledgeImport current={{ insuranceAccepted: 'Déjà écrit par le gérant' }} onApply={onApply} />);

    fireEvent.change(screen.getByLabelText(/site/i), { target: { value: 'cabinet.test' } });
    fireEvent.click(screen.getByRole('button', { name: /site/i }));
    await waitFor(() => expect(screen.getByDisplayValue('Parking gratuit dans la cour')).toBeInTheDocument());

    expect(post).toHaveBeenCalledWith('/my-dashboard/knowledge/import/url', { url: 'cabinet.test' });
    expect(screen.getByRole('checkbox', { name: 'Accès et stationnement' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Mutuelles acceptées' })).not.toBeChecked();
    expect(onApply).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Détartrage' }));
    fireEvent.click(screen.getByRole('button', { name: /1/ }));
    expect(onApply).toHaveBeenCalledWith({
      fields: [{ id: 'parkingAccess', label: 'Accès et stationnement', value: 'Parking gratuit dans la cour', sourceUrl: 'https://cabinet.test/' }],
      items: [],
      faq: [],
    });
  });

  it('dit pourquoi une adresse est refusée', async () => {
    post.mockRejectedValue({ response: { data: { error: 'unsafe_url' } } });
    render(<KnowledgeImport current={{}} onApply={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/site/i), { target: { value: 'http://127.0.0.1' } });
    fireEvent.click(screen.getByRole('button', { name: /site/i }));
    await waitFor(() => expect(screen.getByText(/ne peut pas être lue|cannot be read|kan niet gelezen/)).toBeInTheDocument());
  });
});
