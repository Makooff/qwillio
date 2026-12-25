import ScaledDevice from './ios/ScaledDevice';
import { H, StatusBar, W, sf } from './ios/IosKit';
import { IOS_GLYPHS } from './ios/ios-glyphs';
import { IosGlyph } from './ios/IosGlyph';
import type { Lang } from '../../i18n';
import { pick } from '../../lib/locale';

/* Ce que reçoit une cliente entre deux appels, dans l'app Messages d'un vrai
   iPhone: une seule conversation, un seul commerce, six semaines. Les textes
   suivent `backend/src/services/sms-templates.ts`. */

const BLUE = '#007AFF';
const GREY = '#636366';

export default function SmsPhone({ lang }: { lang: Lang }) {
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);
  const thread = [
    [tr('mer. 4 nov. 10:00', 'Wed 4 Nov 10:00', 'wo 4 nov 10:00'), tr('Bonjour Sarah, votre rendez-vous chez Salon Peeters est demain à 14:00. À bientôt.', 'Hi Sarah, your appointment at Salon Peeters is tomorrow at 14:00. See you soon.', 'Dag Sarah, uw afspraak bij Salon Peeters is morgen om 14:00. Tot dan.')],
    [tr('jeu. 5 nov. 16:00', 'Thu 5 Nov 16:00', 'do 5 nov 16:00'), tr('Bonjour Sarah, merci pour votre visite chez Salon Peeters. Une minute pour laisser un avis ?', 'Hi Sarah, thank you for visiting Salon Peeters. Do you have a minute to leave a review?', 'Dag Sarah, bedankt voor uw bezoek aan Salon Peeters. Hebt u een minuutje voor een review?')],
    [tr('jeu. 17 déc. 10:00', 'Thu 17 Dec 10:00', 'do 17 dec 10:00'), tr('Bonjour Sarah, votre dernier rendez-vous date déjà d’un moment. Envie de reprendre rendez-vous ?', 'Hi Sarah, it has been a while since your last visit. Time for a new appointment?', 'Dag Sarah, uw laatste afspraak is alweer even geleden. Zin in een nieuwe afspraak?')],
  ];
  return (
    <div
      role="img"
      aria-label={tr('Illustration : sur son téléphone, une cliente reçoit le rappel de son rendez-vous, une demande d’avis, puis une invitation à revenir.', 'Illustration: on her phone, a customer gets an appointment reminder, a review request, then an invitation to come back.', 'Illustratie: op haar telefoon krijgt een klant een herinnering, een vraag om een review en daarna een uitnodiging om terug te komen.')}
      className="mx-auto w-full max-w-[320px]"
    >
      <div aria-hidden="true">
        <ScaledDevice>
          <div style={{ position: 'relative', width: W, height: H, background: '#fff', color: '#000', ...sf }}>
            <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 158, background: 'rgba(246,246,246,0.94)', borderBottom: '0.5px solid rgba(60,60,67,0.29)' }} />
            <StatusBar time="10:00" />
            <IosGlyph glyph={IOS_GLYPHS.chevronBack} size={28} color={BLUE} style={{ position: 'absolute', left: 8, top: 76 }} />
            <IosGlyph glyph={IOS_GLYPHS.video} size={26} color={BLUE} style={{ position: 'absolute', right: 18, top: 78 }} />
            <div style={{ position: 'absolute', left: 60, right: 60, top: 66, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 52, height: 52, borderRadius: 52, display: 'grid', placeItems: 'center', background: 'linear-gradient(180deg,#A5AAB5,#858A95)', color: '#fff', fontSize: 21, fontWeight: 600 }}>SP</span>
              <span style={{ fontSize: 13, letterSpacing: -0.08 }}>Salon Peeters</span>
            </div>
            <div style={{ position: 'absolute', left: 16, right: 16, top: 178, display: 'flex', flexDirection: 'column', gap: 22 }}>
              {thread.map(([when, text]) => (
                <div key={when}>
                  <div style={{ textAlign: 'center', fontSize: 12, lineHeight: '16px', fontWeight: 500, color: GREY, marginBottom: 8 }}>{when}</div>
                  <div style={{ maxWidth: 292, padding: '9px 14px', borderRadius: 19, borderBottomLeftRadius: 6, background: '#E9E9EB', fontSize: 18, lineHeight: '23px', letterSpacing: -0.4 }}>{text}</div>
                </div>
              ))}
            </div>
            <div style={{ position: 'absolute', left: 16, right: 16, bottom: 38, display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ width: 34, height: 34, borderRadius: 34, background: '#E9E9EB', display: 'grid', placeItems: 'center', flex: 'none' }}><IosGlyph glyph={IOS_GLYPHS.add} size={22} color={GREY} /></span>
              <span style={{ flex: 1, height: 36, borderRadius: 18, border: '1px solid rgba(60,60,67,0.2)', padding: '0 14px', fontSize: 17, lineHeight: '34px', color: GREY }}>{tr('SMS', 'Text message', 'Sms')}</span>
            </div>
            <div style={{ position: 'absolute', left: '50%', bottom: 8, width: 134, height: 5, marginLeft: -67, borderRadius: 100, background: '#000' }} />
          </div>
        </ScaledDevice>
      </div>
    </div>
  );
}
