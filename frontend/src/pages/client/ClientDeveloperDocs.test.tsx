import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';

vi.mock('../../services/api', () => ({ default: {}, apiBaseUrl: 'https://api.example.test/api' }));

import ClientDeveloperDocs, { VERIFY_EXAMPLE } from './ClientDeveloperDocs';
import { WEBHOOK_EVENT_TYPES } from '../../components/client/webhooks-copy';

afterEach(cleanup);

describe('la documentation développeurs', () => {
  it('documente chaque événement, les en-têtes et la vérification', () => {
    render(<MemoryRouter><ClientDeveloperDocs /></MemoryRouter>);
    for (const ev of WEBHOOK_EVENT_TYPES) expect(screen.getAllByText(ev).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Qwillio-Signature').length).toBeGreaterThan(0);
    expect(screen.getByTestId('verify-example')).toHaveTextContent('timingSafeEqual');
    expect(screen.getByRole('link', { name: /OpenAPI/ })).toHaveAttribute('href', 'https://api.example.test/api/public/openapi.json');
  });

  it("l'exemple lit le corps brut et vérifie l'horodatage", () => {
    expect(VERIFY_EXAMPLE).toContain("express.raw({ type: 'application/json' })");
    expect(VERIFY_EXAMPLE).toContain('TOLERANCE_SECONDS');
  });
});
