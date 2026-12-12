import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

const apiMock = vi.hoisted(() => ({ put: vi.fn() }));
vi.mock('../../services/api', () => ({ default: apiMock }));
vi.mock('../../services/liveData', () => ({ invalidateLive: vi.fn() }));

import CallerLanguagesControl, { normaliseLangs } from './CallerLanguagesControl';

beforeEach(() => { vi.clearAllMocks(); apiMock.put.mockResolvedValue({ data: {} }); });
afterEach(cleanup);

describe('normaliseLangs', () => {
  it('garde la langue de l\'agent, ordonne et écarte l\'inconnu', () => {
    expect(normaliseLangs('fr', null)).toEqual(['fr']);
    expect(normaliseLangs('nl', ['en', 'de', 'fr'])).toEqual(['fr', 'nl', 'en']);
  });
});

describe('CallerLanguagesControl', () => {
  it('la langue de l\'agent est cochée et figée, le changement auto est fermé avec une seule langue', () => {
    render(<CallerLanguagesControl primary="fr" initialLanguages={null} initialAuto={false} />);
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes[0]).toBeChecked();
    expect(boxes[0]).toBeDisabled();
    expect(screen.getByRole('switch')).toBeDisabled();
  });

  it('cocher le néerlandais n\'envoie que les deux clés de vapiConfig', async () => {
    render(<CallerLanguagesControl primary="fr" initialLanguages={null} initialAuto={false} />);
    fireEvent.click(screen.getAllByRole('checkbox')[1]);
    await waitFor(() => expect(apiMock.put).toHaveBeenCalled());
    expect(apiMock.put).toHaveBeenCalledWith('/my-dashboard/settings', {
      vapiConfig: { callerLanguages: ['fr', 'nl'], autoLanguage: false },
    });
    await waitFor(() => expect(screen.getByRole('switch')).not.toBeDisabled());
    fireEvent.click(screen.getByRole('switch'));
    await waitFor(() => expect(apiMock.put).toHaveBeenLastCalledWith('/my-dashboard/settings', {
      vapiConfig: { callerLanguages: ['fr', 'nl'], autoLanguage: true },
    }));
  });

  it('retirer l\'avant-dernière langue coupe le changement auto', async () => {
    render(<CallerLanguagesControl primary="fr" initialLanguages={['fr', 'nl']} initialAuto />);
    fireEvent.click(screen.getAllByRole('checkbox')[1]);
    await waitFor(() => expect(apiMock.put).toHaveBeenCalledWith('/my-dashboard/settings', {
      vapiConfig: { callerLanguages: ['fr'], autoLanguage: false },
    }));
  });

  it('un refus du serveur rend l\'état précédent', async () => {
    apiMock.put.mockRejectedValueOnce(new Error('x'));
    render(<CallerLanguagesControl primary="fr" initialLanguages={null} initialAuto={false} />);
    fireEvent.click(screen.getAllByRole('checkbox')[2]);
    await waitFor(() => expect(screen.getAllByRole('checkbox')[2]).not.toBeChecked());
  });
});
