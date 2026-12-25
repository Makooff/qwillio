/**
 * Quels numéros parlent WhatsApp, et où arrivent leurs messages.
 *
 *   npm run phone:whatsapp                # diagnostic, ne touche à RIEN
 *   npm run phone:whatsapp -- --confirm   # pose notre adresse sur chacun
 *
 * Inscrire un numéro se fait dans la console Twilio : docs/WHATSAPP.md.
 */
import { inboundSmsUrl } from '../config/twilio-sms-webhook';
import { listWhatsappSenders, setSenderWebhook } from '../services/chat/whatsapp-line';

async function main() {
  const confirm = process.argv.includes('--confirm');
  const want = inboundSmsUrl();
  const senders = await listWhatsappSenders();
  console.log(`\n${senders.length} numéro(s) WhatsApp. Adresse attendue: ${want}\n`);
  for (const s of senders) {
    const ok = s.webhook?.callback_url === want;
    console.log(`  ${s.sender_id.padEnd(26)} ${s.status.padEnd(16)} ${ok ? 'OK' : `À RÉGLER (actuelle: ${s.webhook?.callback_url || 'aucune'})`}`);
    if (!ok && confirm) {
      await setSenderWebhook(s.sid);
      console.log('    réglé');
    }
  }
  if (!senders.length) console.log('  Aucun. Marche à suivre: docs/WHATSAPP.md');
  process.exit(0);
}

main().catch(e => { console.error((e as Error).message); process.exit(1); });
