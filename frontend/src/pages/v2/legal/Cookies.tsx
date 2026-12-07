import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useSEO } from '../../../hooks/useSEO';
import { useLang } from '../../../stores/langStore';
import { SerifWord } from '../../../components/v2/Primitives';
import { PillButton } from '../../../components/v2/Button';
import LegalShell, {
  LEGAL_LINK,
  LegalCloser,
  LegalP,
  LegalSection,
  LegalTable,
  type LegalSectionRef,
} from '../../../components/v2/LegalShell';
import { COMPANY, pick, type Copy } from '../../../config/company';
import { CATEGORY_LABEL, STORAGE_ITEMS, TRUST_UPDATED, type StorageCategory } from '../../../config/trust';
import { openConsentPreferences } from '../../../lib/consent';

/* Politique cookies. La table vient de `config/trust.ts`, relevée dans le
   code: si une clé y manque, c'est la table qu'on corrige, pas la page. */

const C = {
  title: { fr: 'Politique cookies', nl: 'Cookiebeleid', en: 'Cookie policy' },
  seoDesc: {
    fr: 'Chaque information que qwillio.com garde dans votre navigateur, pourquoi, combien de temps, et comment changer d’avis.',
    nl: 'Elk gegeven dat qwillio.com in uw browser bewaart, waarom, hoe lang, en hoe u van mening verandert.',
    en: 'Every item qwillio.com keeps in your browser, why, for how long, and how to change your mind.',
  },
  eyebrow: { fr: 'Cookies et stockage', nl: 'Cookies en opslag', en: 'Cookies and storage' },
  lead: {
    fr: 'Le site ne pose aucun cookie publicitaire ni de mesure d’audience. Voici la liste complète de ce qu’il garde dans votre navigateur.',
    nl: 'De site plaatst geen advertentie- of analysecookies. Dit is de volledige lijst van wat hij in uw browser bewaart.',
    en: 'The site sets no advertising or audience-measurement cookies. Here is the full list of what it keeps in your browser.',
  },
  sSummary: { fr: 'En bref', nl: 'Kort samengevat', en: 'In short' },
  sEssential: { fr: 'Stockage essentiel', nl: 'Noodzakelijke opslag', en: 'Essential storage' },
  sConsent: { fr: 'Avec votre accord', nl: 'Met uw toestemming', en: 'With your consent' },
  sThird: { fr: 'Services tiers', nl: 'Diensten van derden', en: 'Third-party services' },
  sChoice: { fr: 'Changer d’avis', nl: 'Van mening veranderen', en: 'Changing your mind' },
  sBrowser: { fr: 'Effacer depuis le navigateur', nl: 'Wissen via de browser', en: 'Clearing it in your browser' },
  summary: {
    fr: 'Qwillio ne dépose aucun cookie HTTP : ni le site, ni l’API. Ce qui est gardé l’est dans le stockage local de votre navigateur (localStorage et sessionStorage). La loi le traite comme un cookie, et nous aussi : ce qui n’est pas strictement nécessaire attend votre accord, et refuser est aussi simple qu’accepter.',
    nl: 'Qwillio plaatst geen enkele HTTP-cookie: niet de site, niet de API. Wat bewaard wordt, staat in de lokale opslag van uw browser (localStorage en sessionStorage). De wet behandelt dat als een cookie, en wij ook: wat niet strikt noodzakelijk is, wacht op uw toestemming, en weigeren is even eenvoudig als accepteren.',
    en: 'Qwillio sets no HTTP cookie: neither the site nor the API. What is kept lives in your browser’s local storage (localStorage and sessionStorage). The law treats that as a cookie, and so do we: anything not strictly necessary waits for your consent, and refusing is as easy as accepting.',
  },
  essentialIntro: {
    fr: 'Sans ces éléments, le site ou votre espace client ne fonctionne pas. Ils ne servent à rien d’autre et ne quittent pas votre appareil, à part le jeton de connexion envoyé à notre API.',
    nl: 'Zonder deze gegevens werkt de site of uw klantenzone niet. Ze dienen nergens anders voor en verlaten uw toestel niet, behalve het aanmeldtoken dat naar onze API gaat.',
    en: 'Without these items the site or your client area does not work. They serve no other purpose and stay on your device, except the sign-in token sent to our API.',
  },
  consentIntro: {
    fr: 'Deux éléments seulement. Sans accord, le code de parrainage n’est gardé que le temps de la visite et le rejeu ne démarre pas. Les rapports d’erreur sans enregistrement de la page restent actifs : ils relèvent de notre intérêt légitime à faire fonctionner le site.',
    nl: 'Slechts twee gegevens. Zonder toestemming wordt de verwijzingscode enkel tijdens het bezoek bewaard en start de herhaling niet. Foutrapporten zonder opname van de pagina blijven actief: ze vallen onder ons gerechtvaardigd belang om de site te laten werken.',
    en: 'Two items only. Without consent, the referral code is kept only for the visit and replay does not start. Error reports without a page recording stay on: they fall under our legitimate interest in keeping the site working.',
  },
  thirdIntro: {
    fr: 'Ces services ne posent rien sur qwillio.com, mais vous devez savoir qu’ils interviennent.',
    nl: 'Deze diensten plaatsen niets op qwillio.com, maar u moet weten dat ze tussenkomen.',
    en: 'These services store nothing on qwillio.com, but you should know they are involved.',
  },
  choice: {
    fr: 'Votre choix est gardé 13 mois, puis la question vous est reposée. Vous pouvez le modifier à tout moment, ici ou depuis le lien « Préférences cookies » en bas de chaque page. Retirer votre accord efface le code de parrainage de votre appareil et arrête le rejeu.',
    nl: 'Uw keuze wordt 13 maanden bewaard, daarna wordt de vraag opnieuw gesteld. U kunt ze op elk moment wijzigen, hier of via de link ‘Cookievoorkeuren’ onderaan elke pagina. Uw toestemming intrekken wist de verwijzingscode van uw toestel en stopt de herhaling.',
    en: 'Your choice is kept for 13 months, then you are asked again. You can change it at any time, here or from the “Cookie preferences” link at the bottom of every page. Withdrawing consent erases the referral code from your device and stops replay.',
  },
  open: { fr: 'Modifier mes préférences', nl: 'Mijn voorkeuren wijzigen', en: 'Change my preferences' },
  browser: {
    fr: 'Vous pouvez aussi tout effacer depuis les réglages de votre navigateur (données de site pour qwillio.com). Vous serez alors déconnecté de votre espace client, et le site reprendra sa langue et son thème par défaut.',
    nl: 'U kunt ook alles wissen via de instellingen van uw browser (sitegegevens voor qwillio.com). U wordt dan afgemeld uit uw klantenzone, en de site neemt zijn standaardtaal en -thema weer aan.',
    en: 'You can also clear everything from your browser settings (site data for qwillio.com). You will then be signed out of your client area, and the site returns to its default language and theme.',
  },
  colKey: { fr: 'Clé', nl: 'Sleutel', en: 'Key' },
  colPurpose: { fr: 'Usage', nl: 'Doel', en: 'Purpose' },
  colDuration: { fr: 'Durée', nl: 'Duur', en: 'Duration' },
  colParty: { fr: 'Émetteur', nl: 'Partij', en: 'Party' },
  first: { fr: 'Qwillio', nl: 'Qwillio', en: 'Qwillio' },
  third: { fr: 'Tiers', nl: 'Derde', en: 'Third party' },
  privacy: { fr: 'politique de confidentialité', nl: 'privacybeleid', en: 'privacy policy' },
  seeAlso: { fr: 'Le reste du traitement de vos données est décrit dans la ', nl: 'De rest van de verwerking van uw gegevens staat in het ', en: 'The rest of how we process your data is in the ' },
  closer: { fr: 'Une question sur les cookies ? ', nl: 'Een vraag over cookies? ', en: 'A question about cookies? ' },
} satisfies Record<string, Copy>;

export default function Cookies() {
  const { lang } = useLang();
  const t = (c: Copy) => pick(c, lang);
  const updated = TRUST_UPDATED.cookies;

  useSEO({ title: t(C.title), description: t(C.seoDesc), canonical: 'https://qwillio.com/cookies' });

  const sections: LegalSectionRef[] = useMemo(
    () => [
      { id: 'summary', label: t(C.sSummary) },
      { id: 'essential', label: t(C.sEssential) },
      { id: 'consent', label: t(C.sConsent) },
      { id: 'third-party', label: t(C.sThird) },
      { id: 'choice', label: t(C.sChoice) },
      { id: 'browser', label: t(C.sBrowser) },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
  );

  const table = (category: StorageCategory) => (
    <LegalTable
      caption={t(CATEGORY_LABEL[category])}
      head={[t(C.colKey), t(C.colPurpose), t(C.colDuration), t(C.colParty)]}
      rows={STORAGE_ITEMS.filter((i) => i.category === category).map((i) => [
        <code key="k" className="font-mono text-[13px] break-all">{i.key}</code>,
        t(i.purpose),
        t(i.duration),
        t(i.party === 'first' ? C.first : C.third),
      ])}
    />
  );

  return (
    <LegalShell
      eyebrow={t(C.eyebrow)}
      title={<SerifWord>{t(C.title)}</SerifWord>}
      lead={t(C.lead)}
      updatedISO={updated.iso}
      updatedLabel={t(updated.label)}
      sections={sections}
    >
      <LegalSection id="summary" title={t(C.sSummary)}>
        <LegalP>{t(C.summary)}</LegalP>
      </LegalSection>
      <LegalSection id="essential" title={t(C.sEssential)}>
        <LegalP className="mb-6">{t(C.essentialIntro)}</LegalP>
        {table('essential')}
      </LegalSection>
      <LegalSection id="consent" title={t(C.sConsent)}>
        <LegalP className="mb-6">{t(C.consentIntro)}</LegalP>
        {table('consent')}
      </LegalSection>
      <LegalSection id="third-party" title={t(C.sThird)}>
        <LegalP className="mb-6">{t(C.thirdIntro)}</LegalP>
        {table('thirdParty')}
      </LegalSection>
      <LegalSection id="choice" title={t(C.sChoice)}>
        <LegalP className="mb-6">{t(C.choice)}</LegalP>
        <PillButton type="button" variant="primary" onClick={openConsentPreferences}>
          {t(C.open)}
        </PillButton>
      </LegalSection>
      <LegalSection id="browser" title={t(C.sBrowser)} last>
        <LegalP>{t(C.browser)}</LegalP>
        <LegalP>
          {t(C.seeAlso)}
          <Link to="/privacy" className={LEGAL_LINK}>{t(C.privacy)}</Link>.
        </LegalP>
      </LegalSection>
      <LegalCloser>
        {t(C.closer)}
        <a href={`mailto:${COMPANY.privacyEmail}`} className={LEGAL_LINK}>{COMPANY.privacyEmail}</a>
      </LegalCloser>
    </LegalShell>
  );
}
