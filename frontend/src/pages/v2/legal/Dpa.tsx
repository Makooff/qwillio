import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useSEO } from '../../../hooks/useSEO';
import { useLang } from '../../../stores/langStore';
import { SerifWord } from '../../../components/v2/Primitives';
import { PillLink } from '../../../components/v2/Button';
import LegalShell, {
  LEGAL_LINK,
  LegalCloser,
  LegalList,
  LegalP,
  LegalSection,
  type LegalSectionRef,
} from '../../../components/v2/LegalShell';
import { COMPANY, pick, type Copy } from '../../../config/company';

/* Contrat de sous-traitance (article 28 RGPD), en résumé.
   Pas de PDF téléchargeable: il n'en existe pas de signé, et un faux document
   juridique serait pire que l'absence de document. Le contrat se demande par
   e-mail et se signe au cas par cas. */

const C = {
  title: { fr: 'Contrat de sous-traitance', nl: 'Verwerkersovereenkomst', en: 'Data processing agreement' },
  seoDesc: {
    fr: 'Le résumé du contrat de sous-traitance RGPD de Qwillio, et comment en demander un exemplaire signé.',
    nl: 'De samenvatting van de AVG-verwerkersovereenkomst van Qwillio, en hoe u een ondertekend exemplaar aanvraagt.',
    en: 'A summary of Qwillio’s GDPR data processing agreement, and how to request a signed copy.',
  },
  eyebrow: { fr: 'RGPD, article 28', nl: 'AVG, artikel 28', en: 'GDPR, article 28' },
  lead: {
    fr: 'Vous êtes responsable du traitement des appels de vos clients ; Qwillio les traite pour votre compte. Voici ce que le contrat qui encadre ce rôle prévoit.',
    nl: 'U bent verwerkingsverantwoordelijke voor de gesprekken van uw klanten; Qwillio verwerkt ze in uw naam. Dit is wat de overeenkomst voor die rol bepaalt.',
    en: 'You are the controller of your callers’ data; Qwillio processes it on your behalf. Here is what the agreement covering that role provides.',
  },
  sRoles: { fr: 'Les rôles', nl: 'De rollen', en: 'Roles' },
  sScope: { fr: 'Ce qui est traité', nl: 'Wat wordt verwerkt', en: 'What is processed' },
  sCommit: { fr: 'Nos engagements', nl: 'Onze verbintenissen', en: 'Our commitments' },
  sRequest: { fr: 'Obtenir le contrat signé', nl: 'De ondertekende overeenkomst krijgen', en: 'Get the signed agreement' },
  roles: {
    fr: 'Le client Qwillio (le commerce, le cabinet) est responsable du traitement. Qwillio est son sous-traitant : il ne traite les données des appelants que sur instruction du client, pour répondre à ses appels, prendre ses rendez-vous et lui transmettre ses messages.',
    nl: 'De Qwillio-klant (de zaak, de praktijk) is verwerkingsverantwoordelijke. Qwillio is zijn verwerker: het verwerkt de gegevens van bellers enkel op instructie van de klant, om zijn oproepen te beantwoorden, afspraken te maken en berichten door te geven.',
    en: 'The Qwillio client (the shop, the practice) is the controller. Qwillio is its processor: it processes callers’ data only on the client’s instructions, to answer its calls, book its appointments and pass on its messages.',
  },
  scope: [
    { fr: 'Catégories de personnes : les appelants du client.', nl: 'Categorieën van personen: de bellers van de klant.', en: 'Data subjects: the client’s callers.' },
    { fr: 'Données : numéro de téléphone, nom, motif de l’appel, rendez-vous, enregistrement et transcription si le client les active.', nl: 'Gegevens: telefoonnummer, naam, reden van de oproep, afspraak, opname en transcriptie als de klant die inschakelt.', en: 'Data: phone number, name, reason for the call, appointment, recording and transcript if the client enables them.' },
    { fr: 'Durée : celle de l’abonnement, et pour les enregistrements la durée réglée par le client (30 jours à 5 ans, 90 jours par défaut).', nl: 'Duur: die van het abonnement, en voor opnames de door de klant ingestelde duur (30 dagen tot 5 jaar, standaard 90 dagen).', en: 'Duration: the subscription term, and for recordings the period set by the client (30 days to 5 years, 90 days by default).' },
  ],
  commit: [
    { fr: 'Traiter les données uniquement sur instruction documentée du client.', nl: 'Gegevens uitsluitend verwerken op gedocumenteerde instructie van de klant.', en: 'Process data only on the client’s documented instructions.' },
    { fr: 'Ne jamais vendre les données ni les utiliser pour entraîner un modèle externe sans accord.', nl: 'Gegevens nooit verkopen of gebruiken om een extern model te trainen zonder toestemming.', en: 'Never sell the data or use it to train an external model without consent.' },
    { fr: 'Imposer les mêmes obligations à nos sous-traitants, dont la liste est publique.', nl: 'Dezelfde verplichtingen opleggen aan onze subverwerkers, waarvan de lijst openbaar is.', en: 'Impose the same obligations on our sub-processors, whose list is public.' },
    { fr: 'Prévenir le client d’une violation de données le concernant, sans retard injustifié.', nl: 'De klant zonder onredelijke vertraging verwittigen van een datalek dat hem betreft.', en: 'Notify the client of a data breach affecting it without undue delay.' },
    { fr: 'Aider le client à répondre aux demandes d’exercice de droits de ses appelants.', nl: 'De klant helpen bij verzoeken van zijn bellers om hun rechten uit te oefenen.', en: 'Help the client answer its callers’ requests to exercise their rights.' },
    { fr: 'Supprimer ou restituer les données à la fin du contrat, sauf obligation légale de conservation.', nl: 'Gegevens bij het einde van de overeenkomst wissen of terugbezorgen, behalve bij wettelijke bewaarplicht.', en: 'Delete or return the data at the end of the contract, unless the law requires retention.' },
  ],
  request: {
    fr: 'Écrivez-nous avec le nom de votre entreprise et son numéro d’entreprise. Nous vous envoyons le contrat à signer.',
    nl: 'Schrijf ons met de naam van uw onderneming en haar ondernemingsnummer. We sturen u de overeenkomst ter ondertekening.',
    en: 'Write to us with your company name and registration number. We will send you the agreement to sign.',
  },
  cta: { fr: 'Demander le contrat', nl: 'De overeenkomst aanvragen', en: 'Request the agreement' },
  subject: { fr: 'Demande de contrat de sous-traitance (DPA)', nl: 'Aanvraag verwerkersovereenkomst (DPA)', en: 'Data processing agreement (DPA) request' },
  subLink: { fr: 'la liste des sous-traitants', nl: 'de lijst van subverwerkers', en: 'the sub-processor list' },
  see: { fr: 'Voir aussi ', nl: 'Zie ook ', en: 'See also ' },
} satisfies Record<string, Copy | Copy[]>;

export default function Dpa() {
  const { lang } = useLang();
  const t = (c: Copy) => pick(c, lang);

  useSEO({ title: t(C.title), description: t(C.seoDesc), canonical: 'https://qwillio.com/dpa' });

  const sections: LegalSectionRef[] = useMemo(
    () => [
      { id: 'roles', label: t(C.sRoles) },
      { id: 'scope', label: t(C.sScope) },
      { id: 'commitments', label: t(C.sCommit) },
      { id: 'request', label: t(C.sRequest) },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
  );

  const mailto = `mailto:${COMPANY.privacyEmail}?subject=${encodeURIComponent(t(C.subject))}`;

  return (
    <LegalShell
      eyebrow={t(C.eyebrow)}
      title={<SerifWord>{t(C.title)}</SerifWord>}
      lead={t(C.lead)}
      updatedISO="2026-12-05"
      updatedLabel={pick({ fr: '5 décembre 2026', nl: '5 december 2026', en: 'December 5, 2026' }, lang)}
      sections={sections}
    >
      <LegalSection id="roles" title={t(C.sRoles)}>
        <LegalP>{t(C.roles)}</LegalP>
      </LegalSection>
      <LegalSection id="scope" title={t(C.sScope)}>
        <LegalList items={C.scope.map(t)} />
      </LegalSection>
      <LegalSection id="commitments" title={t(C.sCommit)}>
        <LegalList items={C.commit.map(t)} />
        <LegalP className="mt-6">
          {t(C.see)}
          <Link to="/privacy#sub-processors" className={LEGAL_LINK}>{t(C.subLink)}</Link>.
        </LegalP>
      </LegalSection>
      <LegalSection id="request" title={t(C.sRequest)} last>
        <LegalP className="mb-6">{t(C.request)}</LegalP>
        <PillLink to={mailto} variant="primary">{t(C.cta)}</PillLink>
      </LegalSection>
      <LegalCloser>
        <a href={mailto} className={LEGAL_LINK}>{COMPANY.privacyEmail}</a>
      </LegalCloser>
    </LegalShell>
  );
}
