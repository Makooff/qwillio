import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

const { del } = vi.hoisted(() => ({ del: vi.fn() }));
vi.mock('../../services/api', () => ({ default: { delete: del } }));

import CallerErasure from './CallerErasure';

beforeEach(() => del.mockReset());
afterEach(cleanup);

describe("l'effacement d'un appelant", () => {
  it("demande confirmation, explique que l'opposition est gardée, puis appelle la route", async () => {
    del.mockResolvedValue({ data: { success: true, calls: 3, memoryDeleted: false, optOutKept: true } });
    const onErased = vi.fn();
    render(<CallerErasure number="+32470123456" onErased={onErased} />);

    fireEvent.click(screen.getByRole('button', { name: 'Effacer les données de cet appelant' }));
    expect(del).not.toHaveBeenCalled();
    expect(screen.getByText(/liste d'opposition/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Effacer définitivement' }));
    expect(await screen.findByText("Données de l'appelant effacées")).toBeInTheDocument();
    expect(del).toHaveBeenCalledWith('/my-dashboard/callers/%2B32470123456');
    expect(screen.getByText(/opposition aux rappels est conservée/)).toBeInTheDocument();
    expect(onErased).toHaveBeenCalledWith({ calls: 3, memoryDeleted: false, optOutKept: true });
  });

  it("dit l'échec au lieu de prétendre que c'est fait", async () => {
    del.mockRejectedValueOnce({ response: { status: 500 } });
    render(<CallerErasure number="+32470123456" />);
    fireEvent.click(screen.getByRole('button', { name: 'Effacer les données de cet appelant' }));
    fireEvent.click(screen.getByRole('button', { name: 'Effacer définitivement' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("L'effacement n'a pas abouti");
  });
});
