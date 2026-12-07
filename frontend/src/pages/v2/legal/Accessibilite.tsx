import { useMemo } from 'react';
import { useSEO } from '../../../hooks/useSEO';
import { useLang } from '../../../stores/langStore';
import { SerifWord } from '../../../components/v2/Primitives';
import LegalShell, {
  LEGAL_LINK,
  LegalCloser,
  LegalList,
  LegalP,
  LegalSection,
  type LegalSectionRef,
} from '../../../components/v2/LegalShell';
import { COMPANY, pick, type Copy } from '../../../config/company';
import { TRUST_UPDATED } from '../../../config/trust';

/* Déclaration d'accessibilité, sur le modèle européen (statut, limites
   connues, retour, recours). Statut honnête: « partiellement conforme »,
   auto-évaluation, aucun audit externe. Les limites listées sont celles que
   le code montre, pas une liste type. */

const C = {
  title: { fr: 'Déclaration d’accessibilité', nl: 'Toegankelijkheidsverklaring', en: 'Accessibility statement' },
  seoDesc: {
    fr: 'Le niveau d’accessibilité de qwillio.com, ses limites connues et comment nous les signaler.',
    nl: 'Het toegankelijkheidsniveau van qwillio.com, de gekende beperkingen en hoe u ze meldt.',
    en: 'How accessible qwillio.com is, its known limits and how to report them.',
  },
  eyebrow: { fr: 'Accessibilité', nl: 'Toegankelijkheid', en: 'Accessibility' },
  lead: {
    fr: 'Nous voulons que le site et l’espace client se lisent au clavier, avec un lecteur d’écran et en grand. Voici où nous en sommes.',
    nl: 'We willen dat de site en de klantenzone bruikbaar zijn met het toetsenbord, met een schermlezer en vergroot. Zo ver staan we.',
    en: 'We want the site and the client area to work with a keyboard, a screen reader and at large sizes. Here is where we stand.',
  },
  sScope: { fr: 'Périmètre', nl: 'Toepassingsgebied', en: 'Scope' },
  sStatus: { fr: 'État de conformité', nl: 'Nalevingsstatus', en: 'Compliance status' },
  sDone: { fr: 'Ce qui est en place', nl: 'Wat er al is', en: 'What is in place' },
  sLimits: { fr: 'Limites connues', nl: 'Gekende beperkingen', en: 'Known limits' },
  sMethod: { fr: 'Méthode', nl: 'Methode', en: 'Method' },
  sFeedback: { fr: 'Nous signaler un obstacle', nl: 'Een hindernis melden', en: 'Report a barrier' },
  sRecourse: { fr: 'Recours', nl: 'Beroep', en: 'Recourse' },
  scope: {
    fr: 'Cette déclaration couvre le site qwillio.com (pages publiques, inscription, connexion) et l’espace client. Elle ne couvre pas les pages hébergées par d’autres : le paiement chez Stripe et la connexion Google.',
    nl: 'Deze verklaring geldt voor de site qwillio.com (openbare pagina’s, inschrijving, aanmelding) en de klantenzone. Ze geldt niet voor pagina’s die anderen hosten: de betaling bij Stripe en het aanmelden met Google.',
    en: 'This statement covers qwillio.com (public pages, sign-up, sign-in) and the client area. It does not cover pages hosted by others: payment at Stripe and Google sign-in.',
  },
  status: {
    fr: 'Le site est partiellement conforme aux règles d’accessibilité des contenus web (WCAG) 2.1, niveau AA, reprises par la norme européenne EN 301 549. « Partiellement » veut dire que des limites sont connues, listées ci-dessous, et qu’aucun audit externe n’a encore vérifié le reste.',
    nl: 'De site voldoet gedeeltelijk aan de richtlijnen voor toegankelijkheid van webcontent (WCAG) 2.1, niveau AA, overgenomen in de Europese norm EN 301 549. ‘Gedeeltelijk’ betekent dat er beperkingen gekend zijn, hieronder opgesomd, en dat nog geen externe audit de rest heeft gecontroleerd.',
    en: 'The site partially conforms with the Web Content Accessibility Guidelines (WCAG) 2.1, level AA, as adopted in European standard EN 301 549. “Partially” means some limits are known, listed below, and no external audit has checked the rest yet.',
  },
  done: [
    { fr: 'Un lien d’évitement mène directement au contenu, et chaque page a des titres hiérarchisés.', nl: 'Een skiplink leidt rechtstreeks naar de inhoud, en elke pagina heeft gestructureerde titels.', en: 'A skip link goes straight to the content, and every page has a heading hierarchy.' },
    { fr: 'La navigation fonctionne au clavier, avec un repère de focus visible.', nl: 'De navigatie werkt met het toetsenbord, met een zichtbare focusaanduiding.', en: 'Navigation works by keyboard, with a visible focus indicator.' },
    { fr: 'Les animations s’arrêtent ou se réduisent quand votre appareil demande moins de mouvement.', nl: 'Animaties stoppen of worden beperkt wanneer uw toestel om minder beweging vraagt.', en: 'Animations stop or reduce when your device asks for less motion.' },
    { fr: 'Le site suit le thème clair ou sombre de votre appareil.', nl: 'De site volgt het lichte of donkere thema van uw toestel.', en: 'The site follows your device’s light or dark theme.' },
    { fr: 'Les tableaux des pages légales sont de vrais tableaux, lisibles par un lecteur d’écran.', nl: 'De tabellen op de juridische pagina’s zijn echte tabellen, leesbaar voor een schermlezer.', en: 'Tables on the legal pages are real tables, readable by a screen reader.' },
    { fr: 'Le bandeau de consentement ne bloque pas la page, et refuser se fait en un geste, comme accepter.', nl: 'De toestemmingsbanner blokkeert de pagina niet, en weigeren gaat in één handeling, net als accepteren.', en: 'The consent banner does not block the page, and refusing takes one action, like accepting.' },
  ],
  limits: [
    { fr: 'La démonstration vocale du site demande de parler et d’entendre. Une description écrite de l’agent existe sur les pages produit ; nous pouvons aussi vous envoyer un exemple d’appel retranscrit.', nl: 'De spraakdemo op de site vraagt dat u spreekt en hoort. Op de productpagina’s staat een geschreven beschrijving van de agent; we kunnen u ook een uitgeschreven voorbeeldgesprek sturen.', en: 'The website voice demo requires speaking and hearing. A written description of the agent is on the product pages; we can also send you a transcribed example call.' },
    { fr: 'Le service lui-même est un agent vocal : un appelant sourd ou malentendant ne peut pas l’utiliser par téléphone. Le transfert vers une personne et les SMS de confirmation ne remplacent pas un canal écrit.', nl: 'De dienst zelf is een spraakagent: een dove of slechthorende beller kan hem niet telefonisch gebruiken. Doorverbinden naar een persoon en bevestigings-sms’en vervangen geen schriftelijk kanaal.', en: 'The service itself is a voice agent: a deaf or hard-of-hearing caller cannot use it by phone. Transfer to a person and confirmation SMS do not replace a written channel.' },
    { fr: 'Dans l’espace client, les graphiques de statistiques n’ont pas toujours d’équivalent textuel complet.', nl: 'In de klantenzone hebben de statistiekgrafieken niet altijd een volledig tekstueel equivalent.', en: 'In the client area, statistics charts do not always have a full text equivalent.' },
    { fr: 'Certaines pages de l’espace client, plus anciennes, n’ont pas encore été revues avec le même soin que le site public (contrastes, libellés de formulaires).', nl: 'Sommige oudere pagina’s van de klantenzone zijn nog niet met dezelfde zorg nagekeken als de openbare site (contrast, formulierlabels).', en: 'Some older pages of the client area have not yet been reviewed as closely as the public site (contrast, form labels).' },
    { fr: 'La police est chargée depuis Google Fonts : si elle est bloquée, le site s’affiche avec une police système, sans perte de contenu.', nl: 'Het lettertype wordt via Google Fonts geladen: als het geblokkeerd is, toont de site een systeemlettertype, zonder verlies van inhoud.', en: 'The font loads from Google Fonts: if it is blocked, the site uses a system font, with no loss of content.' },
  ],
  method: {
    fr: 'Auto-évaluation par l’équipe, à partir du code du site : structure des titres, contrastes des couleurs, navigation au clavier, réduction des animations. Aucun audit externe ni test avec des utilisateurs en situation de handicap n’a encore eu lieu. Déclaration établie le 7 décembre 2026, revue à chaque refonte importante.',
    nl: 'Zelfevaluatie door het team, op basis van de code van de site: titelstructuur, kleurcontrast, toetsenbordnavigatie, beperking van animaties. Er is nog geen externe audit of test met gebruikers met een handicap gebeurd. Verklaring opgesteld op 7 december 2026, herzien bij elke grote herwerking.',
    en: 'Self-assessment by the team, based on the site’s code: heading structure, colour contrast, keyboard navigation, reduced motion. No external audit or testing with disabled users has taken place yet. Statement drawn up on 7 December 2026, reviewed with every major redesign.',
  },
  feedback: {
    fr: 'Un contenu vous est inaccessible ? Écrivez-nous en nommant la page et ce qui bloque. Nous vous répondons, et nous vous donnons l’information sous une autre forme en attendant la correction.',
    nl: 'Is bepaalde inhoud voor u ontoegankelijk? Schrijf ons met de pagina en wat er misloopt. We antwoorden u en bezorgen u de informatie in een andere vorm tot het opgelost is.',
    en: 'Is some content inaccessible to you? Write to us naming the page and what blocks you. We will reply, and give you the information in another form until it is fixed.',
  },
  recourse: {
    fr: 'Si notre réponse ne vous satisfait pas, vous pouvez vous adresser à Unia, l’institution belge pour l’égalité des chances, compétente pour les discriminations liées au handicap.',
    nl: 'Als ons antwoord u niet tevredenstelt, kunt u zich wenden tot Unia, het Belgische instituut voor gelijke kansen, bevoegd voor discriminatie op grond van een handicap.',
    en: 'If our reply does not satisfy you, you can contact Unia, the Belgian equal opportunities body, which handles disability discrimination.',
  },
  subject: { fr: 'Accessibilité', nl: 'Toegankelijkheid', en: 'Accessibility' },
} satisfies Record<string, Copy | Copy[]>;

export default function Accessibilite() {
  const { lang } = useLang();
  const t = (c: Copy) => pick(c, lang);
  const updated = TRUST_UPDATED.accessibility;
  const mailto = `mailto:${COMPANY.contactEmail}?subject=${encodeURIComponent(t(C.subject))}`;

  useSEO({ title: t(C.title), description: t(C.seoDesc), canonical: 'https://qwillio.com/accessibilite' });

  const sections: LegalSectionRef[] = useMemo(
    () => [
      { id: 'scope', label: t(C.sScope) },
      { id: 'status', label: t(C.sStatus) },
      { id: 'in-place', label: t(C.sDone) },
      { id: 'limits', label: t(C.sLimits) },
      { id: 'method', label: t(C.sMethod) },
      { id: 'feedback', label: t(C.sFeedback) },
      { id: 'recourse', label: t(C.sRecourse) },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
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
      <LegalSection id="scope" title={t(C.sScope)}><LegalP>{t(C.scope)}</LegalP></LegalSection>
      <LegalSection id="status" title={t(C.sStatus)}><LegalP>{t(C.status)}</LegalP></LegalSection>
      <LegalSection id="in-place" title={t(C.sDone)}><LegalList items={C.done.map(t)} /></LegalSection>
      <LegalSection id="limits" title={t(C.sLimits)}><LegalList items={C.limits.map(t)} /></LegalSection>
      <LegalSection id="method" title={t(C.sMethod)}><LegalP>{t(C.method)}</LegalP></LegalSection>
      <LegalSection id="feedback" title={t(C.sFeedback)}>
        <LegalP>
          {t(C.feedback)}{' '}
          <a href={mailto} className={LEGAL_LINK}>{COMPANY.contactEmail}</a>
        </LegalP>
      </LegalSection>
      <LegalSection id="recourse" title={t(C.sRecourse)} last>
        <LegalP>
          {t(C.recourse)}{' '}
          <a href="https://www.unia.be" className={LEGAL_LINK} rel="noopener noreferrer" target="_blank">unia.be</a>
        </LegalP>
      </LegalSection>
      <LegalCloser>
        <a href={mailto} className={LEGAL_LINK}>{COMPANY.contactEmail}</a>
      </LegalCloser>
    </LegalShell>
  );
}
