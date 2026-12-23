import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { inboundSmsUrl, smsWebhookVerdict } from '../twilio-sms-webhook';

const BASE = 'https://qwillio-eu.onrender.com';
const WANT = `${BASE}/api/webhooks/twilio/sms`;

describe('adresse des SMS entrants', () => {
  it('se dérive de la base de l’API, sans double barre', () => {
    expect(inboundSmsUrl(BASE)).toBe(WANT);
    expect(inboundSmsUrl(`${BASE}/`)).toBe(WANT);
  });

  it('pose ce qui manque, corrige ce qui est à nous, laisse le reste', () => {
    const v = (smsUrl: string | null, smsMethod = 'POST', sms = true) =>
      smsWebhookVerdict({ phoneNumber: '+32460000000', smsUrl, smsMethod, capabilities: { sms } }, BASE);
    expect(v(WANT)).toBe('ok');
    expect(v(null)).toBe('set');
    expect(v('')).toBe('set');
    expect(v('https://demo.twilio.com/welcome/sms/reply')).toBe('set');
    expect(v('https://qwillio.onrender.com/api/webhooks/twilio/sms')).toBe('replace');
    expect(v(WANT, 'GET')).toBe('replace');
    expect(v('https://autre-service.example/sms')).toBe('foreign');
    expect(v(null, 'POST', false)).toBe('no-sms');
  });

  it('la route existe bien à cette adresse', () => {
    const routes = readFileSync(join(__dirname, '../../routes/webhooks.routes.ts'), 'utf8');
    expect(routes).toContain("router.post('/twilio/sms'");
  });

  it('un numéro acheté naît avec son adresse SMS', () => {
    const buy = readFileSync(join(__dirname, '../../scripts/buy-belgian-numbers.ts'), 'utf8');
    const create = buy.slice(buy.indexOf('incomingPhoneNumbers.create('), buy.indexOf('incomingPhoneNumbers.create(') + 600);
    expect(create).toContain('...smsWebhookFields()');
  });
});
