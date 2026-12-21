/**
 * Pose l'adresse des SMS entrants sur les numéros du compte Twilio.
 *
 *   npm run phone:sms-webhook             # diagnostic, ne touche à RIEN
 *   npm run phone:sms-webhook -- --confirm
 *
 * Voir `config/twilio-sms-webhook.ts` pour le pourquoi. Une adresse qui n'est
 * pas la nôtre est signalée et laissée en place.
 */
import { env } from '../config/env';
import { inboundSmsUrl, smsWebhookFields, smsWebhookVerdict, type NumberSmsState } from '../config/twilio-sms-webhook';

interface OwnedNumber extends NumberSmsState { sid: string }

const LABEL = {
  ok: 'OK',
  set: 'À POSER',
  replace: 'À CORRIGER',
  foreign: 'AUTRE ADRESSE, laissée',
  'no-sms': 'SANS SMS',
} as const;

async function main() {
  const confirm = process.argv.includes('--confirm');
  if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN) {
    throw new Error('TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN manquants.');
  }
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const client = require('twilio')(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN);
  const owned: OwnedNumber[] = await client.incomingPhoneNumbers.list({ limit: 200 });

  console.log(`\nAdresse attendue: ${inboundSmsUrl()} (POST)\n${owned.length} numéro(s) sur le compte.\n`);
  const todo: OwnedNumber[] = [];
  for (const n of owned) {
    const v = smsWebhookVerdict(n);
    if (v === 'set' || v === 'replace') todo.push(n);
    const now = n.smsUrl ? `  (actuelle: ${n.smsMethod ?? ''} ${n.smsUrl})` : '';
    console.log(`  ${n.phoneNumber.padEnd(16)} ${LABEL[v]}${v === 'ok' ? '' : now}`);
  }

  if (todo.length === 0) { console.log('\nRien à faire.\n'); return; }
  if (!confirm) {
    console.log(`\nSIMULATION: ${todo.length} numéro(s) à régler. Relancer avec --confirm.\n`);
    return;
  }
  let done = 0;
  for (const n of todo) {
    try {
      await client.incomingPhoneNumbers(n.sid).update(smsWebhookFields());
      done++;
      console.log(`  OK    ${n.phoneNumber}`);
    } catch (e) {
      console.error(`  ÉCHEC ${n.phoneNumber}: ${(e as Error).message}`);
    }
  }
  console.log(`\n${done}/${todo.length} numéro(s) réglé(s). Test: envoyer un SMS à l'un d'eux.\n`);
}

main().catch(e => { console.error(e); process.exit(1); });
