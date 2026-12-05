import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLang } from '../../stores/langStore';
import { pick } from '../../config/company';
import { PillButton } from './Button';
import { onConsentOpen, readConsent, saveConsent } from '../../lib/consent';

/* Bandeau de consentement V2 « Papier & Signal ».

   Ce qu'il gouverne, et rien d'autre: le code de parrainage gardé 90 jours sur
   l'appareil, et le rejeu de session de Sentry (voir lib/consent.ts). Refuser
   et accepter ont le même poids visuel, parce que l'APD belge considère un
   refus plus difficile qu'une acceptation comme un consentement vicié.

   Pas de modal: le bandeau ne bloque pas la lecture de la page. Il se rouvre
   depuis « Préférences cookies » dans le pied de page. */

const COPY = {
  title: { fr: 'Vos préférences', nl: 'Uw voorkeuren', en: 'Your preferences' },
  body: {
    fr: 'Le site fonctionne sans traceur. Avec votre accord, nous gardons aussi le code de parrainage d’un lien partenaire et, en cas d’erreur, un enregistrement masqué de la page pour la corriger.',
    nl: 'De site werkt zonder trackers. Met uw toestemming bewaren we ook de verwijzingscode van een partnerlink en, bij een fout, een gemaskeerde opname van de pagina om die te verhelpen.',
    en: 'The site works without trackers. With your consent, we also keep the referral code from a partner link and, when an error occurs, a masked recording of the page so we can fix it.',
  },
  accept: { fr: 'Tout accepter', nl: 'Alles accepteren', en: 'Accept all' },
  refuse: { fr: 'Tout refuser', nl: 'Alles weigeren', en: 'Refuse all' },
  customize: { fr: 'Choisir', nl: 'Kiezen', en: 'Choose' },
  save: { fr: 'Enregistrer mon choix', nl: 'Mijn keuze opslaan', en: 'Save my choice' },
  attribution: {
    fr: 'Parrainage : garder le code d’un lien partenaire 90 jours, pour rémunérer celui qui vous a recommandé.',
    nl: 'Verwijzing: de code van een partnerlink 90 dagen bewaren, om wie u aanbeval te vergoeden.',
    en: 'Referral: keep a partner link’s code for 90 days, so whoever recommended us gets paid.',
  },
  replay: {
    fr: 'Diagnostic : en cas d’erreur, un enregistrement de la page, textes et saisies masqués (Sentry).',
    nl: 'Diagnose: bij een fout, een opname van de pagina met gemaskeerde teksten en invoer (Sentry).',
    en: 'Diagnostics: when an error occurs, a recording of the page with text and inputs masked (Sentry).',
  },
  more: { fr: 'En savoir plus', nl: 'Meer weten', en: 'Learn more' },
  label: { fr: 'Préférences cookies', nl: 'Cookievoorkeuren', en: 'Cookie preferences' },
};

export default function CookieConsent() {
  const { lang } = useLang();
  const t = (c: { fr: string; nl: string; en: string }) => pick(c, lang);
  const titleId = useId();
  const [open, setOpen] = useState(() => readConsent() === null);
  const [detailed, setDetailed] = useState(false);
  const [attribution, setAttribution] = useState(false);
  const [replay, setReplay] = useState(false);

  useEffect(
    () =>
      onConsentOpen(() => {
        const current = readConsent();
        setAttribution(current?.attribution ?? false);
        setReplay(current?.replay ?? false);
        setDetailed(true);
        setOpen(true);
      }),
    [],
  );

  if (!open) return null;

  const decide = (choice: { attribution: boolean; replay: boolean }) => {
    saveConsent(choice);
    setOpen(false);
    setDetailed(false);
  };

  return (
    <section
      role="region"
      aria-labelledby={titleId}
      data-testid="cookie-consent"
      className="fixed z-[60] bottom-3 left-3 right-3 sm:left-5 sm:right-auto sm:bottom-5 sm:max-w-[420px] rounded-[20px] border border-q2-plate bg-q2-canvas text-q2-ink p-5 shadow-[0_12px_40px_-12px_rgb(0_0_0/0.18)] font-outfit"
      style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
    >
      <h2 id={titleId} className="text-[15px] font-medium text-q2-ink mb-2">
        {t(COPY.title)}
      </h2>
      <p className="text-[13px] leading-relaxed text-q2-graphite">
        {t(COPY.body)}{' '}
        <Link to="/privacy#cookies" className="underline decoration-q2-faint underline-offset-4 hover:decoration-q2-ink transition-colors duration-150">
          {t(COPY.more)}
        </Link>
      </p>

      {detailed && (
        <fieldset className="mt-4 border-t border-q2-plate">
          <legend className="sr-only">{t(COPY.label)}</legend>
          <label className="flex items-start gap-3 py-3 border-b border-q2-plate text-[13px] leading-snug text-q2-graphite cursor-pointer">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-[#7A5FFF]"
              checked={attribution}
              onChange={(e) => setAttribution(e.target.checked)}
            />
            <span>{t(COPY.attribution)}</span>
          </label>
          <label className="flex items-start gap-3 py-3 border-b border-q2-plate text-[13px] leading-snug text-q2-graphite cursor-pointer">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-[#7A5FFF]"
              checked={replay}
              onChange={(e) => setReplay(e.target.checked)}
            />
            <span>{t(COPY.replay)}</span>
          </label>
        </fieldset>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <PillButton type="button" variant="outline" onClick={() => decide({ attribution: false, replay: false })}>
          {t(COPY.refuse)}
        </PillButton>
        <PillButton type="button" variant="outline" onClick={() => decide({ attribution: true, replay: true })}>
          {t(COPY.accept)}
        </PillButton>
        {detailed ? (
          <PillButton type="button" variant="primary" onClick={() => decide({ attribution, replay })}>
            {t(COPY.save)}
          </PillButton>
        ) : (
          <PillButton type="button" variant="ghost" onClick={() => setDetailed(true)}>
            {t(COPY.customize)}
          </PillButton>
        )}
      </div>
    </section>
  );
}

export const COOKIE_PREFS_LABEL = COPY.label;
