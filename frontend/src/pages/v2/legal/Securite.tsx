import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useSEO } from '../../../hooks/useSEO';
import { useLang } from '../../../stores/langStore';
import { SerifWord } from '../../../components/v2/Primitives';
import LegalShell, {
  LEGAL_LINK,
  LegalCloser,
  LegalList,
  LegalP,
  LegalSection,
  LegalTable,
  type LegalSectionRef,
} from '../../../components/v2/LegalShell';
import { COMPANY, DATABASE_REGION, pick, type Copy } from '../../../config/company';

/* Page Sécurité. Règle d'écriture: rien que le code ou l'hébergement ne
   prouve. Pas de SOC 2, pas d'AES-256 garanti, pas de pourcentage de
   disponibilité: la région de la base elle-même est dite « à confirmer » tant
   que `DATABASE_REGION` n'est pas posée. */

const C = {
  seoTitle: { fr: 'Sécurité', nl: 'Beveiliging', en: 'Security' },
  seoDesc: {
    fr: 'Où tournent les serveurs de Qwillio, comment les données circulent, qui y accède et comment signaler une faille.',
    nl: 'Waar de servers van Qwillio draaien, hoe gegevens worden verstuurd, wie er toegang toe heeft en hoe u een lek meldt.',
    en: 'Where Qwillio’s servers run, how data travels, who can access it and how to report a vulnerability.',
  },
  eyebrow: { fr: 'Confiance', nl: 'Vertrouwen', en: 'Trust' },
  lead: {
    fr: 'Ce que nous faisons pour protéger les appels de vos clients, écrit sans promesse que nous ne pourrions pas prouver.',
    nl: 'Wat we doen om de gesprekken van uw klanten te beschermen, zonder beloften die we niet kunnen bewijzen.',
    en: 'What we do to protect your callers’ conversations, written without promises we could not prove.',
  },
  sHosting: { fr: 'Hébergement', nl: 'Hosting', en: 'Hosting' },
  sTransit: { fr: 'Chiffrement', nl: 'Versleuteling', en: 'Encryption' },
  sAccess: { fr: 'Contrôle des accès', nl: 'Toegangscontrole', en: 'Access control' },
  sRetention: { fr: 'Conservation', nl: 'Bewaring', en: 'Retention' },
  sRights: { fr: 'Droits RGPD', nl: 'AVG-rechten', en: 'GDPR rights' },
  sSub: { fr: 'Sous-traitants', nl: 'Subverwerkers', en: 'Sub-processors' },
  sDisclosure: { fr: 'Signaler une faille', nl: 'Een lek melden', en: 'Report a vulnerability' },
  hostingIntro: {
    fr: 'Vos données sont stockées en Europe, à Francfort, et les briques qui traitent un appel y tournent aussi, à l’exception de certains modèles listés parmi les sous-traitants.',
    nl: 'Uw gegevens worden in Europa opgeslagen, in Frankfurt, en de onderdelen die een gesprek verwerken draaien daar ook, met uitzondering van enkele modellen die bij de subverwerkers staan vermeld.',
    en: 'Your data is stored in Europe, in Frankfurt, and the components that handle a call run there too, except some models listed among the sub-processors.',
  },
  colPart: { fr: 'Élément', nl: 'Onderdeel', en: 'Component' },
  colWhere: { fr: 'Où', nl: 'Waar', en: 'Where' },
  api: { fr: 'API et traitements (Render)', nl: 'API en verwerking (Render)', en: 'API and processing (Render)' },
  apiWhere: { fr: 'Francfort, Allemagne', nl: 'Frankfurt, Duitsland', en: 'Frankfurt, Germany' },
  voice: { fr: 'Audio des appels (LiveKit)', nl: 'Audio van gesprekken (LiveKit)', en: 'Call audio (LiveKit)' },
  voiceWhere: { fr: 'Allemagne', nl: 'Duitsland', en: 'Germany' },
  tel: { fr: 'Ligne téléphonique (Twilio)', nl: 'Telefoonlijn (Twilio)', en: 'Phone line (Twilio)' },
  telWhere: { fr: 'Irlande', nl: 'Ierland', en: 'Ireland' },
  db: { fr: 'Base de données (Neon)', nl: 'Database (Neon)', en: 'Database (Neon)' },
  dbPending: { fr: 'Région à confirmer', nl: 'Regio nog te bevestigen', en: 'Region to be confirmed' },
  web: { fr: 'Site web (Vercel)', nl: 'Website (Vercel)', en: 'Website (Vercel)' },
  webWhere: { fr: 'Réseau mondial', nl: 'Wereldwijd netwerk', en: 'Global network' },
  transit: {
    fr: 'Toutes les connexions au site, au portail et à l’API passent en HTTPS (TLS). Les échanges entre nos serveurs et nos sous-traitants (téléphonie, transcription, synthèse vocale, modèles) sont eux aussi chiffrés en transit. Le chiffrement au repos est celui que fournissent nos hébergeurs ; nous n’en revendiquons pas d’autre.',
    nl: 'Alle verbindingen met de site, het portaal en de API verlopen via HTTPS (TLS). Het verkeer tussen onze servers en onze subverwerkers (telefonie, transcriptie, spraaksynthese, modellen) is eveneens versleuteld tijdens transport. Versleuteling in rust is die van onze hostingpartners; we beweren niet meer dan dat.',
    en: 'Every connection to the site, the portal and the API uses HTTPS (TLS). Traffic between our servers and our sub-processors (telephony, transcription, voice synthesis, models) is also encrypted in transit. Encryption at rest is what our hosting providers supply; we claim nothing beyond it.',
  },
  access: [
    {
      fr: 'Chaque client ne voit que ses propres données : chaque requête du portail est filtrée par le compte du jeton de connexion, jamais par un identifiant envoyé par le navigateur.',
      nl: 'Elke klant ziet alleen zijn eigen gegevens: elk verzoek van het portaal wordt gefilterd op het account van het aanmeldtoken, nooit op een identificatie die de browser meestuurt.',
      en: 'Each client sees only its own data: every portal request is filtered by the account in the sign-in token, never by an identifier sent by the browser.',
    },
    {
      fr: 'Les mots de passe sont stockés sous forme hachée. La connexion Google est proposée comme alternative.',
      nl: 'Wachtwoorden worden gehasht opgeslagen. Aanmelden met Google is een alternatief.',
      en: 'Passwords are stored hashed. Google sign-in is offered as an alternative.',
    },
    {
      fr: 'Le moteur vocal n’écrit jamais directement en base : il passe par une interface fermée par défaut, protégée par une clé dédiée.',
      nl: 'De spraakmotor schrijft nooit rechtstreeks in de database: hij gebruikt een interface die standaard gesloten is en met een eigen sleutel is beveiligd.',
      en: 'The voice engine never writes to the database directly: it goes through an interface that is closed by default and protected by a dedicated key.',
    },
    {
      fr: 'L’accès de l’équipe aux données d’un client se limite au support que ce client a demandé, ou à une obligation légale.',
      nl: 'Het team heeft enkel toegang tot klantgegevens voor ondersteuning die de klant heeft gevraagd, of bij wettelijke verplichting.',
      en: 'Team access to a client’s data is limited to support that client asked for, or a legal obligation.',
    },
  ],
  retention: {
    fr: 'Les enregistrements et transcriptions d’appels sont gardés 90 jours par défaut, réglables par chaque client entre 30 jours et 5 ans, et purgés automatiquement chaque jour. Le détail figure dans la politique de confidentialité.',
    nl: 'Opnames en transcripties van gesprekken worden standaard 90 dagen bewaard, door elke klant instelbaar tussen 30 dagen en 5 jaar, en dagelijks automatisch verwijderd. De details staan in het privacybeleid.',
    en: 'Call recordings and transcripts are kept 90 days by default, adjustable by each client between 30 days and 5 years, and purged automatically every day. Details are in the privacy policy.',
  },
  rights: {
    fr: 'Accès, rectification, effacement, portabilité et opposition s’exercent par e-mail. Un appelant qui demande à ne plus être contacté est inscrit sur une liste d’opposition qui, elle, est conservée pour pouvoir être respectée.',
    nl: 'Inzage, rectificatie, wissing, overdraagbaarheid en bezwaar oefent u uit per e-mail. Een beller die vraagt niet meer gecontacteerd te worden, komt op een bezwaarlijst die net bewaard blijft om die wens te kunnen respecteren.',
    en: 'Access, rectification, erasure, portability and objection are exercised by email. A caller who asks not to be contacted again is put on an opt-out list, which is kept precisely so it can be honoured.',
  },
  sub: {
    fr: 'La liste complète, avec le rôle, les données et la localisation de chacun, est tenue à jour sur sa propre page.',
    nl: 'De volledige lijst, met de rol, de gegevens en de locatie van elk, wordt bijgehouden op een eigen pagina.',
    en: 'The full list, with each one’s role, data and location, is kept up to date on its own page.',
  },
  subLink: { fr: 'Voir les sous-traitants', nl: 'Bekijk de subverwerkers', en: 'See the sub-processors' },
  disclosure: {
    fr: 'Vous pensez avoir trouvé une faille ? Écrivez-nous avec une description et les étapes pour la reproduire. Nous accusons réception, nous vous tenons informé de la correction, et nous ne poursuivons pas une recherche menée de bonne foi, sans accès aux données d’autrui ni perturbation du service.',
    nl: 'Denkt u een lek gevonden te hebben? Schrijf ons met een beschrijving en de stappen om het te reproduceren. We bevestigen de ontvangst, houden u op de hoogte van de oplossing en vervolgen geen onderzoek te goeder trouw, zonder toegang tot gegevens van anderen of verstoring van de dienst.',
    en: 'Think you have found a vulnerability? Write to us with a description and the steps to reproduce it. We acknowledge receipt, keep you informed of the fix, and do not pursue research done in good faith, without accessing others’ data or disrupting the service.',
  },
  policy: { fr: 'Lire la politique de divulgation responsable', nl: 'Het beleid voor verantwoorde melding lezen', en: 'Read the responsible disclosure policy' },
  closer: { fr: 'Une question de sécurité ? ', nl: 'Een vraag over beveiliging? ', en: 'A security question? ' },
} satisfies Record<string, Copy | Copy[]>;

export default function Securite() {
  const { lang } = useLang();
  const t = (c: Copy) => pick(c, lang);

  useSEO({
    title: t(C.seoTitle),
    description: t(C.seoDesc),
    canonical: 'https://qwillio.com/securite',
  });

  const sections: LegalSectionRef[] = useMemo(
    () => [
      { id: 'hosting', label: t(C.sHosting) },
      { id: 'encryption', label: t(C.sTransit) },
      { id: 'access', label: t(C.sAccess) },
      { id: 'retention', label: t(C.sRetention) },
      { id: 'rights', label: t(C.sRights) },
      { id: 'sub-processors', label: t(C.sSub) },
      { id: 'disclosure', label: t(C.sDisclosure) },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
  );

  return (
    <LegalShell
      eyebrow={t(C.eyebrow)}
      title={<SerifWord>{t(C.seoTitle)}</SerifWord>}
      lead={t(C.lead)}
      updatedISO="2026-12-05"
      updatedLabel={pick({ fr: '5 décembre 2026', nl: '5 december 2026', en: 'December 5, 2026' }, lang)}
      sections={sections}
    >
      <LegalSection id="hosting" title={t(C.sHosting)}>
        <LegalP className="mb-6">{t(C.hostingIntro)}</LegalP>
        <LegalTable
          caption={t(C.sHosting)}
          head={[t(C.colPart), t(C.colWhere)]}
          rows={[
            [t(C.api), t(C.apiWhere)],
            [t(C.voice), t(C.voiceWhere)],
            [t(C.tel), t(C.telWhere)],
            [t(C.db), DATABASE_REGION ?? t(C.dbPending)],
            [t(C.web), t(C.webWhere)],
          ]}
        />
      </LegalSection>

      <LegalSection id="encryption" title={t(C.sTransit)}>
        <LegalP>{t(C.transit)}</LegalP>
      </LegalSection>

      <LegalSection id="access" title={t(C.sAccess)}>
        <LegalList items={C.access.map(t)} />
      </LegalSection>

      <LegalSection id="retention" title={t(C.sRetention)}>
        <LegalP>
          {t(C.retention)}{' '}
          <Link to="/privacy#data-retention" className={LEGAL_LINK}>/privacy</Link>
        </LegalP>
      </LegalSection>

      <LegalSection id="rights" title={t(C.sRights)}>
        <LegalP>
          {t(C.rights)}{' '}
          <a href={`mailto:${COMPANY.privacyEmail}`} className={LEGAL_LINK}>{COMPANY.privacyEmail}</a>
        </LegalP>
      </LegalSection>

      <LegalSection id="sub-processors" title={t(C.sSub)}>
        <LegalP>
          {t(C.sub)}{' '}
          <Link to="/sous-traitants" className={LEGAL_LINK}>{t(C.subLink)}</Link>
        </LegalP>
      </LegalSection>

      <LegalSection id="disclosure" title={t(C.sDisclosure)} last>
        <LegalP>
          {t(C.disclosure)}{' '}
          <a href={`mailto:${COMPANY.securityEmail}?subject=Security`} className={LEGAL_LINK}>{COMPANY.securityEmail}</a>
        </LegalP>
        <LegalP>
          <Link to="/divulgation-responsable" className={LEGAL_LINK}>{t(C.policy)}</Link>
        </LegalP>
      </LegalSection>

      <LegalCloser>
        {t(C.closer)}
        <a href={`mailto:${COMPANY.securityEmail}`} className={LEGAL_LINK}>{COMPANY.securityEmail}</a>
      </LegalCloser>
    </LegalShell>
  );
}
