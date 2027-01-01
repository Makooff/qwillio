import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../../services/api';
import PublicShell from '../../components/v2/PublicShell';
import { Container, Display, Lead, Section } from '../../components/v2/Primitives';
import { PillButton, PillLink } from '../../components/v2/Button';
import MeetingFlow, { type MeetingCalendar, type MeetingMode } from '../../components/v2/booking/MeetingFlow';
import { LOCALE } from '../../components/v2/booking/DaySlotPicker';
import { useSEO } from '../../hooks/useSEO';
import { useLang } from '../../stores/langStore';
import { pick } from '../../lib/locale';
import type { Lang } from '../../utils/public-page';

/** `/rdv` : prendre rendez-vous avec Qwillio. `/rdv/:token` : le déplacer ou l'annuler. */

interface Booked {
  startsAt: string; minutes: number; mode: MeetingMode; status: 'booked' | 'done' | 'no_show' | 'cancelled';
  name: string; address: string | null; lang: Lang; editable: boolean; calendar: MeetingCalendar;
}

const when = (iso: string, lang: Lang) => new Intl.DateTimeFormat(LOCALE[lang], {
  weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels',
}).format(new Date(iso));

const MODE: Record<MeetingMode, Record<Lang, string>> = {
  phone: { fr: 'Par téléphone', nl: 'Telefonisch', en: 'By phone' },
  visit: { fr: 'Chez vous', nl: 'Bij u', en: 'At your place' },
  video: { fr: 'En visio', nl: 'Via video', en: 'On video' },
};

export default function MeetingPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const siteLang = useLang().lang as Lang;
  const [calendar, setCalendar] = useState<MeetingCalendar | null>(null);
  const [booked, setBooked] = useState<Booked | null>(null);
  const [load, setLoad] = useState<'loading' | 'ok' | 'missing' | 'error'>('loading');
  const [step, setStep] = useState<'view' | 'move' | 'cancel'>('view');
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const lang = booked?.lang ?? siteLang;
  const tr = (fr: string, en: string, nl: string) => pick(lang, fr, en, nl);

  const read = useCallback(async () => {
    try {
      if (token) setBooked((await api.get<Booked>(`/public/meeting/${encodeURIComponent(token)}`)).data);
      else setCalendar((await api.get<MeetingCalendar>('/public/meeting')).data);
      setLoad('ok');
    } catch (e) {
      setLoad((e as { response?: { status?: number } })?.response?.status === 404 ? 'missing' : 'error');
    }
  }, [token]);
  useEffect(() => { setLoad('loading'); setBooked(null); setStep('view'); void read(); }, [read]);

  useSEO({
    title: tr('Prendre rendez-vous · Qwillio', 'Book a meeting · Qwillio', 'Afspraak maken · Qwillio'),
    description: tr('Choisissez une heure, on vous montre Qwillio sur votre cas.', 'Pick a time and see Qwillio on your own case.', 'Kies een uur, wij tonen Qwillio op uw geval.'),
    noindex: true,
  });

  const cancel = async () => {
    setWorking(true); setFailed(false);
    try { await api.post(`/public/meeting/${encodeURIComponent(token!)}/cancel`); setStep('view'); await read(); } catch { setFailed(true); } finally { setWorking(false); }
  };

  const contact = (title: string, text: string) => (
    <div className="max-w-[560px]">
      <Display className="!text-[clamp(2.2rem,5vw,3.4rem)]">{title}</Display>
      <Lead className="mt-5">{text}</Lead>
      <div className="mt-8"><PillLink to="/contact" size="lg">{tr('Nous écrire', 'Write to us', 'Schrijf ons')}</PillLink></div>
    </div>
  );

  const body = () => {
    if (load === 'loading') return <div className="h-[480px] animate-pulse rounded-2xl bg-q2-band" aria-hidden="true" />;
    if (load === 'error') return contact(tr('La page n’a pas pu se charger.', 'The page could not load.', 'De pagina kon niet laden.'), tr('Réessayez dans un instant, ou écrivez-nous.', 'Try again in a moment, or write to us.', 'Probeer zo opnieuw, of schrijf ons.'));
    if (token) {
      if (load === 'missing' || !booked) return contact(tr('Ce lien ne mène à aucun rendez-vous.', 'This link leads to no meeting.', 'Deze link hoort bij geen afspraak.'), tr('Il a peut-être été coupé à la copie. Écrivez-nous, on le retrouve.', 'It may have been cut when copied. Write to us and we will find it.', 'Misschien is hij afgebroken bij het kopiëren. Schrijf ons, we vinden hem terug.'));
      const line = `${MODE[booked.mode][lang]}, ${booked.minutes} min${booked.mode === 'visit' && booked.address ? `, ${booked.address}` : ''}`;
      const title = booked.status === 'cancelled' ? tr('Rendez-vous annulé.', 'Meeting cancelled.', 'Afspraak geannuleerd.')
        : booked.editable ? tr('Votre rendez-vous', 'Your meeting', 'Uw afspraak') : tr('Ce rendez-vous est passé.', 'This meeting is past.', 'Deze afspraak is voorbij.');
      return (
        <div className={step === 'move' ? '' : 'max-w-[640px]'}>
          <Display className="!text-[clamp(2.2rem,5vw,3.4rem)]">{title}</Display>
          <p className={`mt-5 text-[19px] ${booked.status === 'cancelled' ? 'text-q2-body line-through' : 'text-q2-ink'}`}><span className="inline-block first-letter:uppercase">{when(booked.startsAt, lang)}</span></p>
          <p className="mt-1 text-[15px] text-q2-body">{line}</p>
          {!booked.editable && <div className="mt-8"><PillButton size="lg" onClick={() => navigate('/rdv')}>{tr('Prendre un autre rendez-vous', 'Book another meeting', 'Een nieuwe afspraak maken')}</PillButton></div>}
          {booked.editable && step === 'view' && (
            <div className="mt-8 flex flex-wrap gap-3">
              {booked.calendar.open && <PillButton size="lg" onClick={() => setStep('move')}>{tr('Déplacer', 'Move', 'Verplaatsen')}</PillButton>}
              <PillButton size="lg" variant="outline" onClick={() => setStep('cancel')}>{tr('Annuler', 'Cancel', 'Annuleren')}</PillButton>
            </div>
          )}
          {step === 'cancel' && (
            <div className="mt-8">
              <p className="text-[16px] text-q2-ink">{tr('Annuler ce rendez-vous ?', 'Cancel this meeting?', 'Deze afspraak annuleren?')}</p>
              <div className="mt-4 flex flex-wrap gap-3">
                <PillButton size="lg" disabled={working} onClick={() => void cancel()} className="disabled:opacity-60">{tr('Oui, annuler', 'Yes, cancel', 'Ja, annuleren')}</PillButton>
                <PillButton size="lg" variant="outline" onClick={() => setStep('view')}>{tr('Le garder', 'Keep it', 'Behouden')}</PillButton>
              </div>
              {failed && <p role="alert" className="mt-4 text-[14px] text-q2-ink">{tr('L’annulation n’a pas abouti. Réessayez.', 'The cancellation did not go through. Try again.', 'Annuleren is niet gelukt. Probeer opnieuw.')}</p>}
            </div>
          )}
          {step === 'move' && (
            <div className="mt-10 border-t border-q2-plate pt-8">
              <MeetingFlow lang={lang} calendar={booked.calendar} moving={token} onMoved={() => { setStep('view'); void read(); }} />
            </div>
          )}
        </div>
      );
    }
    if (!calendar?.open || !calendar.days?.some(d => d.open)) {
      return contact(tr('Aucune heure n’est libre pour le moment.', 'No time is free right now.', 'Er is momenteel geen vrij uur.'), tr('Dites-nous quand ça vous arrange, on vous répond.', 'Tell us what suits you and we will reply.', 'Zeg ons wat u past, we antwoorden u.'));
    }
    return (
      <div className="grid items-start gap-10 lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-16">
        <div>
          <Display className="!text-[clamp(2.2rem,4.4vw,3.4rem)]">{tr(`${calendar.minutes} minutes, sur votre cas.`, `${calendar.minutes} minutes, on your case.`, `${calendar.minutes} minuten, over uw geval.`)}</Display>
          <Lead className="mt-5">{tr(
            `${calendar.hostName ? `Avec ${calendar.hostName}. ` : ''}Vous entendez la réceptionniste, on voit ce qu’elle doit dire chez vous, et vous savez si ça vaut le coup.`,
            `${calendar.hostName ? `With ${calendar.hostName}. ` : ''}You hear the receptionist, we look at what she should say for you, and you know whether it is worth it.`,
            `${calendar.hostName ? `Met ${calendar.hostName}. ` : ''}U hoort de receptionist, we bekijken wat ze bij u moet zeggen, en u weet of het de moeite is.`,
          )}</Lead>
        </div>
        <MeetingFlow lang={lang} calendar={calendar} />
      </div>
    );
  };

  return <PublicShell><Section className="!pt-16 md:!pt-24"><Container>{body()}</Container></Section></PublicShell>;
}
