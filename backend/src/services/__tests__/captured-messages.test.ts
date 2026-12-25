import { beforeEach, describe, expect, it, vi } from 'vitest';

const findMany = vi.hoisted(() => vi.fn());
vi.mock('../../config/database', () => ({ prisma: { agentCrmActivity: { findMany } } }));
vi.mock('../../config/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { capturedMessages, messageFrom } from '../captured-messages';

const at = new Date('2026-12-25T11:44:00Z');
const content = {
  vapiCallId: 'salle', clientCallId: 'call-1', reason: 'Dites-lui de me rappeler pour le devis',
  forPerson: 'Marie', callbackWhen: 'après 17h', urgency: 'high', contact: { phone: '+32470000000' },
};

beforeEach(() => vi.clearAllMocks());

describe('le message laissé par l’appelant', () => {
  it('arrive entier, avec la personne, le moment et le numéro', async () => {
    findMany.mockResolvedValue([{ content }]);
    const m = await capturedMessages('tenant', [{ id: 'call-1', createdAt: at }]);
    expect(m.get('call-1')).toEqual({
      text: 'Dites-lui de me rappeler pour le devis', forPerson: 'Marie',
      callbackWhen: 'après 17h', phone: '+32470000000', urgent: true,
    });
    expect(findMany.mock.calls[0][0].where).toMatchObject({ clientId: 'tenant', type: 'lead_capture' });
  });

  it('se retrouve par la salle quand la capture n’est pas encore reliée, et ignore les autres appels', async () => {
    findMany.mockResolvedValue([{ content: { ...content, clientCallId: null } }, { content: { ...content, clientCallId: 'x', vapiCallId: 'y' } }]);
    const m = await capturedMessages('tenant', [{ id: 'a', vapiCallId: 'salle', createdAt: at }, { id: 'b', createdAt: at }]);
    expect([...m.keys()]).toEqual(['a']);
  });

  it('un numéro seul n’est pas un message, une base en panne ne casse pas la page', async () => {
    expect(messageFrom({ contact: { phone: '+32' }, reason: ' ' })).toBeNull();
    expect(messageFrom(null)).toBeNull();
    findMany.mockRejectedValue(new Error('down'));
    expect((await capturedMessages('tenant', [{ id: 'a', createdAt: at }])).size).toBe(0);
  });
});
