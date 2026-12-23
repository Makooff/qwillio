import { describe, it, expect, vi } from 'vitest';

/**
 * Le cron `agent-no-show` facturait 50 $ au COMMERCE (sur son abonnement
 * Qwillio) pour chaque patient absent, et déclarait absents des rendez-vous de
 * l'après-midi dès midi et demi. Il ne doit plus rien écrire ni rien facturer.
 */
const h = vi.hoisted(() => ({
  invoiceItemsCreate: vi.fn(),
  bookingFindMany: vi.fn(),
  bookingUpdate: vi.fn(),
}));

vi.mock('../../config/database', () => ({
  prisma: { clientBooking: { findMany: h.bookingFindMany, update: h.bookingUpdate } },
}));
vi.mock('../../config/stripe', () => ({ stripe: { invoiceItems: { create: h.invoiceItemsCreate } } }));
vi.mock('../../config/resend', () => ({ resend: { emails: { send: vi.fn() } } }));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { agentPaymentsService } from '../agent-payments.service';

describe('processNoShows', () => {
  it('ne facture rien chez Stripe et ne touche aucun rendez-vous', async () => {
    h.bookingFindMany.mockResolvedValue([
      { id: 'b1', customerName: 'X', bookingDate: new Date(), client: { stripeCustomerId: 'cus_1', businessName: 'Dentixa' } },
    ]);
    await expect(agentPaymentsService.processNoShows()).resolves.toBe(0);
    expect(h.invoiceItemsCreate).not.toHaveBeenCalled();
    expect(h.bookingUpdate).not.toHaveBeenCalled();
  });
});
