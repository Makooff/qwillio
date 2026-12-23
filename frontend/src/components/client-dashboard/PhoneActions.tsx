import { Phone, MessageSquare } from '../icons';
import { usePortalT } from '../../locales/portal';

/** Un numéro composable: chiffres et « + » seuls, sinon `tel:` échoue sur iOS. */
export function dialable(raw: string | null | undefined): string {
  const s = (raw ?? '').trim();
  if (!s) return '';
  const digits = s.replace(/[^\d+]/g, '');
  /* Le backend garde parfois la forme « chiffres seuls » (32471…) comme clé.
     Sans le « + », le téléphone composerait un numéro local inexistant. */
  if (/^\d{10,15}$/.test(digits) && digits.startsWith('32')) return `+${digits}`;
  return digits;
}

/**
 * Appeler ou écrire à un appelant d'un geste, depuis sa fiche. Deux vrais
 * liens (`tel:` et `sms:`): le téléphone ouvre son propre composeur, rien ne
 * passe par nous. Cibles de 44 px. `compact` ne garde que l'icône d'appel,
 * pour une carte de liste.
 */
export default function PhoneActions({ number, compact = false }: { number: string | null | undefined; compact?: boolean }) {
  const { t } = usePortalT();
  const n = dialable(number);
  if (!n) return null;
  const base = 'inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl transition-colors active:scale-[0.97]';
  if (compact) {
    return (
      <a
        href={`tel:${n}`}
        onClick={e => e.stopPropagation()}
        aria-label={t('phone.callAria', { n })}
        className={`${base} w-11 bg-portal-field text-white/70 hover:bg-portal-strong`}
      >
        <Phone size={16} aria-hidden="true" />
      </a>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      <a href={`tel:${n}`} aria-label={t('phone.callAria', { n })}
        className={`${base} px-4 text-[13px] font-medium bg-portal-ink text-portal-bg hover:bg-white`}>
        <Phone size={16} aria-hidden="true" /> {t('phone.call')}
      </a>
      <a href={`sms:${n}`} aria-label={t('phone.smsAria', { n })}
        className={`${base} px-4 text-[13px] font-medium bg-portal-raise text-white/85 hover:bg-portal-strong`}>
        <MessageSquare size={16} aria-hidden="true" /> {t('phone.sms')}
      </a>
    </div>
  );
}
