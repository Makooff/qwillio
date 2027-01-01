import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import api from '../../services/api';
import QwillioLogo from '../../components/QwillioLogo';
import VapiLiveCall from '../../components/client/VapiLiveCall';
import CallOrb from '../../components/ui/CallOrb';
import { Container, Display, H2, Lead, Section } from '../../components/v2/Primitives';
import { PillLink } from '../../components/v2/Button';
import MeetingFlow, { type MeetingCalendar } from '../../components/v2/booking/MeetingFlow';
import { useDocumentLang } from '../../hooks/useDocumentLang';
import { useSEO } from '../../hooks/useSEO';
import { useLang } from '../../stores/langStore';
import { pick } from '../../lib/locale';
import { PLAN_MINUTES, PLAN_MONTHLY_EUR, TRIAL_DAYS } from './pricing-plans';

/**
 * La page faite pour UN commerce (`/p/:token`) : il entend la réceptionniste
 * répondre à son nom, puis prend rendez-vous.
 *
 * Elle dit elle-même d'où vient son contenu, que son ouverture est signalée, et
 * comment ne plus être contacté. Un prospect qui le découvre ailleurs se sent
 * espionné ; celui qui le lit ici ne l'est pas.
 */

interface PageData { businessName: string; businessType: string | null; city: string | null; optedOut: boolean; calendar: MeetingCalendar }

export default function ProspectPage() {
  const { token = '' } = useParams();
  const [params] = useSearchParams();
  /* « apercu » : le fondateur relit la page, ce n'est pas une visite. */
  const preview = params.has('apercu');
  const source = params.get('s');
  const { lang } = useLang();
  useDocumentLang();
  const tr = <V,>(fr: V, en: V, nl: V): V => pick(lang, fr, en, nl);

  const [page, setPage] = useState<PageData | null>(null);
  const [load, setLoad] = useState<'loading' | 'ok' | 'missing' | 'error'>('loading');
  const [inCall, setInCall] = useState(false);
  const [level, setLevel] = useState(0);
  const [optOut, setOptOut] = useState<'idle' | 'ask' | 'done' | 'failed'>('idle');
  const sent = useRef(new Set<string>());
  const meeting = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    api.get<PageData>(`/public/prospect-page/${encodeURIComponent(token)}`)
      .then(({ data }) => { if (alive) { setPage(data); setLoad('ok'); } })
      .catch((e) => alive && setLoad(e?.response?.status === 404 ? 'missing' : 'error'));
    return () => { alive = false; };
  }, [token]);

  const report = useCallback((kind: 'open' | 'call' | 'slots') => {
    if (preview || sent.current.has(kind)) return;
    sent.current.add(kind);
    void api.post(`/public/prospect-page/${encodeURIComponent(token)}/event`, { kind, source }).catch(() => undefined);
  }, [preview, token, source]);

  /* Une ouverture, c'est quelqu'un qui regarde : l'onglet visible depuis un
     instant. Un aperçu de lien ou un onglet ouvert en arrière-plan n'en est pas une. */
  const ready = load === 'ok' && !page?.optedOut;
  useEffect(() => {
    if (!ready) return;
    let timer = 0;
    const check = () => {
      window.clearTimeout(timer);
      if (document.visibilityState === 'visible') timer = window.setTimeout(() => report('open'), 1500);
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', check); };
  }, [ready, report]);

  const name = page?.businessName ?? '';
  useSEO({ title: name ? `${name} · Qwillio` : 'Qwillio', noindex: true });

  const body = useMemo(() => ({
    characterId: 'marie', agentName: 'Marie', businessName: name, businessType: page?.businessType ?? '', city: page?.city ?? '', lang: lang === 'en' ? 'en' : 'fr',
  }), [name, page, lang]);
  const onActive = useCallback((active: boolean) => { setInCall(active); if (active) report('call'); }, [report]);
  const onLevel = useCallback((l: number, speaking: boolean) => setLevel(speaking ? l : 0), []);

  const stop = async () => {
    try { await api.post(`/public/prospect-page/${encodeURIComponent(token)}/opt-out`); setOptOut('done'); } catch { setOptOut('failed'); }
  };

  const header = (
    <header className="mx-auto flex w-full max-w-[1200px] items-center px-5 pt-6 sm:px-6 lg:px-10">
      <Link to="/" className="inline-flex min-h-[44px] items-center gap-2 text-[16px] font-medium tracking-tight text-q2-ink"><QwillioLogo size={26} /> Qwillio</Link>
    </header>
  );
  const shell = (children: React.ReactNode) => (
    <div className="flex min-h-[100dvh] flex-col bg-q2-canvas font-outfit text-q2-ink">{header}<main id="main" className="flex-1">{children}</main></div>
  );
  const plain = (title: string, text: string) => shell(
    <Section className="!pt-14"><Container>
      <Display className="max-w-[16ch] !text-[clamp(2.2rem,5vw,3.6rem)]">{title}</Display>
      <Lead className="mt-5 max-w-[46ch]">{text}</Lead>
      <div className="mt-8"><PillLink to="/" size="lg">{tr('Voir le site', 'See the site', 'Naar de site')}</PillLink></div>
    </Container></Section>,
  );

  if (load === 'loading') return shell(<div className="mx-auto mt-14 h-[420px] max-w-[1120px] animate-pulse rounded-2xl bg-q2-band" aria-hidden="true" />);
  if (load === 'missing') return plain(tr('Cette page n’existe plus.', 'This page no longer exists.', 'Deze pagina bestaat niet meer.'), tr('Le lien a peut-être été coupé à la copie.', 'The link may have been cut when copied.', 'Misschien is de link afgebroken bij het kopiëren.'));
  if (load === 'error' || !page) return plain(tr('La page n’a pas pu se charger.', 'The page could not load.', 'De pagina kon niet laden.'), tr('Réessayez dans un instant.', 'Try again in a moment.', 'Probeer het zo opnieuw.'));
  if (page.optedOut || optOut === 'done') return plain(tr('C’est noté.', 'Noted.', 'Genoteerd.'), tr(`Nous ne contacterons plus ${name}, ni par téléphone, ni par e-mail, ni par SMS.`, `We will not contact ${name} again, by phone, email or text.`, `We nemen geen contact meer op met ${name}, niet per telefoon, e-mail of sms.`));

  const bookable = page.calendar.open && page.calendar.days?.some(d => d.open);
  const during = tr(
    ['Elle décroche au nom de votre commerce, le soir et le week-end aussi.', 'Elle note le rendez-vous dans votre agenda, le déplace ou l’annule.', 'Elle vous passe l’appel quand c’est urgent.', 'Vous recevez le nom, le numéro et la demande par écrit.'],
    ['She answers in your business name, evenings and weekends too.', 'She puts the appointment in your calendar, moves it or cancels it.', 'She transfers the call to you when it is urgent.', 'You get the name, number and request in writing.'],
    ['Ze neemt op in naam van uw zaak, ook ’s avonds en in het weekend.', 'Ze zet de afspraak in uw agenda, verplaatst of annuleert ze.', 'Ze verbindt door als het dringend is.', 'U krijgt de naam, het nummer en de vraag schriftelijk.'],
  );

  return shell(
    <>
      <Section className="!pb-16 !pt-10 md:!pt-16">
        <Container className="grid items-center gap-12 lg:grid-cols-[1.15fr_0.85fr] lg:gap-20">
          <div>
            <Display className="!text-[clamp(2.4rem,5.4vw,4.4rem)] [overflow-wrap:anywhere]">
              {tr(`Et si ${name} répondait à chaque appel ?`, `What if ${name} answered every call?`, `Wat als ${name} elke oproep beantwoordt?`)}
            </Display>
            <Lead className="mt-6 max-w-[46ch]">{tr(
              'Une réceptionniste IA décroche quand vous ne pouvez pas. Elle prend le rendez-vous et vous envoie le message.',
              'An AI receptionist picks up when you cannot. She books the appointment and sends you the message.',
              'Een AI-receptionist neemt op als u niet kunt. Ze boekt de afspraak en stuurt u het bericht.',
            )}</Lead>
            {bookable && (
              <div className="mt-8"><a href="#rdv" onClick={(e) => { e.preventDefault(); meeting.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }}
                className="q2-pill inline-flex min-h-[44px] items-center rounded-full bg-q2-ink px-7 py-3.5 text-[15px] font-medium text-q2-canvas transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-q2-indigo/40 focus-visible:ring-offset-2">
                {tr('Choisir une heure pour en parler', 'Pick a time to talk', 'Kies een uur om te praten')}
              </a></div>
            )}
          </div>

          <div className="rounded-2xl border border-q2-card-line bg-q2-band p-6 sm:p-8">
            <div className="grid h-[150px] place-items-center">
              {inCall
                ? <CallOrb size={150} level={level} active />
                : <img src="/characters/marie.webp" alt="" width={128} height={128} className="h-32 w-32 rounded-full object-cover" />}
            </div>
            <h2 className="mt-5 text-center text-[21px] font-medium tracking-tight">{tr('Jouez votre propre client', 'Play your own customer', 'Speel uw eigen klant')}</h2>
            <p className="mx-auto mb-6 mt-2 max-w-[34ch] text-center text-[15px] leading-relaxed text-q2-body">{tr(
              `Marie répond comme si vous appeliez ${name}. Demandez-lui un rendez-vous.`,
              `Marie answers as if you were calling ${name}. Ask her for an appointment.`,
              `Marie antwoordt alsof u naar ${name} belt, in het Frans. Vraag haar een afspraak.`,
            )}</p>
            <VapiLiveCall isFr={lang !== 'en'} endpoint="/public/demo/live-config" body={body} tone="site" onLevel={onLevel} onActive={onActive} showBars={false} />
            <p className="mt-4 text-center text-[13px] leading-relaxed text-q2-body">{tr('Avec le micro de cet appareil, deux minutes. Rien n’est enregistré.', 'With this device’s microphone, two minutes. Nothing is recorded.', 'Met de microfoon van dit toestel, twee minuten. Er wordt niets opgenomen.')}</p>
          </div>
        </Container>
      </Section>

      <Section variant="band" className="!py-16 md:!py-24">
        <Container className="grid gap-8 lg:grid-cols-[0.85fr_1.15fr] lg:gap-20">
          <H2>{tr('Pendant que vous travaillez', 'While you work', 'Terwijl u werkt')}</H2>
          <ul role="list">
            {during.map((line, i) => <li key={line} className={`py-4 text-[17px] leading-relaxed text-q2-ink sm:text-[18px] ${i ? 'border-t border-q2-plate' : 'lg:pt-2'}`}>{line}</li>)}
          </ul>
        </Container>
      </Section>

      <div ref={meeting} id="rdv" className="scroll-mt-4">
        <Section className="!py-16 md:!py-24">
          <Container>
            {bookable ? (
              <div className="grid items-start gap-10 lg:grid-cols-[340px_minmax(0,1fr)] lg:gap-16">
                <div>
                  <H2>{tr(`En parler ${page.calendar.minutes} minutes`, `Talk for ${page.calendar.minutes} minutes`, `${page.calendar.minutes} minuten praten`)}</H2>
                  <Lead className="mt-4">{tr(
                    `${page.calendar.hostName ? `Avec ${page.calendar.hostName}. ` : ''}On regarde vos appels, et vous saurez si ça vaut le coup pour vous.`,
                    `${page.calendar.hostName ? `With ${page.calendar.hostName}. ` : ''}We look at your calls, and you will know whether it is worth it for you.`,
                    `${page.calendar.hostName ? `Met ${page.calendar.hostName}. ` : ''}We bekijken uw oproepen, en u weet of het voor u de moeite is.`,
                  )}</Lead>
                </div>
                <MeetingFlow lang={lang} calendar={page.calendar} prospectToken={preview ? undefined : token} businessName={name} onPickDay={() => report('slots')} />
              </div>
            ) : (
              <div className="max-w-[560px]">
                <H2>{tr('Une question ?', 'A question?', 'Een vraag?')}</H2>
                <Lead className="mt-4">{tr('Écrivez-nous, on vous répond dans la journée.', 'Write to us, we reply within the day.', 'Schrijf ons, we antwoorden binnen de dag.')}</Lead>
                <div className="mt-7"><PillLink to="/contact" size="lg">{tr('Nous écrire', 'Write to us', 'Schrijf ons')}</PillLink></div>
              </div>
            )}
          </Container>
        </Section>
      </div>

      <Section variant="brand" className="!py-16 md:!py-24">
        <Container className="flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-end">
          <div>
            <H2 onDark>{tr(`À partir de ${PLAN_MONTHLY_EUR.solo} € par mois`, `From €${PLAN_MONTHLY_EUR.solo} a month`, `Vanaf € ${PLAN_MONTHLY_EUR.solo} per maand`)}</H2>
            <p className="mt-3 text-[17px] text-white">{tr(
              `${PLAN_MINUTES.solo} minutes d’appels comprises, et ${TRIAL_DAYS} jours pour l’essayer.`,
              `${PLAN_MINUTES.solo} call minutes included, and ${TRIAL_DAYS} days to try it.`,
              `${PLAN_MINUTES.solo} belminuten inbegrepen, en ${TRIAL_DAYS} dagen om te proberen.`,
            )}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <PillLink to="/register" variant="onDark" size="lg">{tr(`Essayer ${TRIAL_DAYS} jours`, `Try ${TRIAL_DAYS} days`, `${TRIAL_DAYS} dagen proberen`)}</PillLink>
            <PillLink to="/pricing" variant="chromatic" size="lg">{tr('Voir les prix', 'See pricing', 'Bekijk de prijzen')}</PillLink>
          </div>
        </Container>
      </Section>

      <footer className="bg-q2-canvas py-10">
        <Container>
          <p className="max-w-[72ch] text-[14px] leading-relaxed text-q2-body">{tr(
            `Nous avons fait cette page pour ${name} à partir d’informations publiques : le nom, le métier, la ville. Son ouverture nous est signalée, pour vous rappeler au bon moment. Aucun cookie n’est posé. `,
            `We made this page for ${name} from public information: name, trade, town. We are told when it is opened, so we can call at the right time. No cookie is set. `,
            `We maakten deze pagina voor ${name} met openbare gegevens: naam, vak, gemeente. We krijgen een melding als ze geopend wordt, om op het juiste moment te bellen. Er wordt geen cookie geplaatst. `,
          )}
            <Link to="/privacy" className="text-q2-ink underline underline-offset-4">{tr('Vos données', 'Your data', 'Uw gegevens')}</Link>
          </p>
          <div className="mt-4 text-[14px]" aria-live="polite">
            {optOut === 'ask' ? (
              <span className="flex flex-wrap items-center gap-x-5 gap-y-2 text-q2-ink">
                {tr(`Ne plus jamais contacter ${name} ?`, `Never contact ${name} again?`, `${name} nooit meer contacteren?`)}
                <button type="button" onClick={() => (preview ? setOptOut('idle') : void stop())} className="min-h-[44px] font-medium underline underline-offset-4">{tr('Oui, c’est définitif', 'Yes, for good', 'Ja, definitief')}</button>
                <button type="button" onClick={() => setOptOut('idle')} className="min-h-[44px] text-q2-body underline underline-offset-4">{tr('Non', 'No', 'Nee')}</button>
              </span>
            ) : (
              <button type="button" onClick={() => setOptOut('ask')} className="min-h-[44px] text-q2-ink underline underline-offset-4">{tr('Ne plus être contacté', 'Stop contacting me', 'Niet meer gecontacteerd worden')}</button>
            )}
            {optOut === 'failed' && <p role="alert" className="mt-2 text-q2-ink">{tr('Ça n’a pas abouti. Réessayez, ou écrivez à hello@qwillio.com.', 'That did not go through. Try again, or write to hello@qwillio.com.', 'Het is niet gelukt. Probeer opnieuw, of schrijf naar hello@qwillio.com.')}</p>}
          </div>
        </Container>
      </footer>
    </>,
  );
}
