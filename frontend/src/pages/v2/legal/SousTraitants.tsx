import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useSEO } from '../../../hooks/useSEO';
import { useLang } from '../../../stores/langStore';
import { SerifWord } from '../../../components/v2/Primitives';
import LegalShell, {
  LEGAL_LINK,
  LegalCloser,
  LegalP,
  LegalSection,
  LegalTable,
  type LegalSectionRef,
} from '../../../components/v2/LegalShell';
import { COMPANY, DATABASE_REGION, pick, type Copy } from '../../../config/company';
import { SUB_PROCESSORS, TRANSFER_LABEL, TRUST_UPDATED } from '../../../config/trust';

/* Liste des sous-traitants (article 28.2 RGPD). Une seule source:
   `config/trust.ts`, que la politique de confidentialité et le DPA lisent
   aussi. La région de la base reste « à confirmer » tant que
   `DATABASE_REGION` n'est pas posée. */

const C = {
  title: { fr: 'Sous-traitants', nl: 'Subverwerkers', en: 'Sub-processors' },
  seoDesc: {
    fr: 'Les entreprises qui traitent des données pour le compte de Qwillio: leur rôle, les données concernées, leur localisation et l’encadrement des transferts.',
    nl: 'De bedrijven die gegevens verwerken voor Qwillio: hun rol, de betrokken gegevens, hun locatie en de waarborgen bij doorgifte.',
    en: 'The companies that process data on Qwillio’s behalf: their role, the data involved, their location and how transfers are safeguarded.',
  },
  eyebrow: { fr: 'RGPD, article 28', nl: 'AVG, artikel 28', en: 'GDPR, article 28' },
  lead: {
    fr: 'Pour répondre à un appel, plusieurs services travaillent ensemble. Voici chacun d’eux, ce qu’il reçoit et où.',
    nl: 'Om een oproep te beantwoorden werken meerdere diensten samen. Hier staat elk ervan, wat het ontvangt en waar.',
    en: 'Answering a call takes several services working together. Here is each one, what it receives and where.',
  },
  sList: { fr: 'La liste', nl: 'De lijst', en: 'The list' },
  sTransfers: { fr: 'Transferts hors de l’UE', nl: 'Doorgifte buiten de EU', en: 'Transfers outside the EU' },
  sChanges: { fr: 'Changements', nl: 'Wijzigingen', en: 'Changes' },
  colName: { fr: 'Sous-traitant', nl: 'Subverwerker', en: 'Sub-processor' },
  colPurpose: { fr: 'Rôle', nl: 'Rol', en: 'Role' },
  colData: { fr: 'Données', nl: 'Gegevens', en: 'Data' },
  colWhere: { fr: 'Localisation', nl: 'Locatie', en: 'Location' },
  colSafeguard: { fr: 'Encadrement', nl: 'Waarborg', en: 'Safeguard' },
  always: { fr: 'Toujours', nl: 'Altijd', en: 'Always' },
  listIntro: {
    fr: 'Chaque sous-traitant est lié par un contrat de traitement des données. La colonne « Quand » distingue ceux qui interviennent sur chaque appel de ceux qui n’interviennent que si le client active la fonction.',
    nl: 'Elke subverwerker is gebonden door een verwerkersovereenkomst. De kolom ‘Wanneer’ onderscheidt wie bij elk gesprek tussenkomt van wie enkel tussenkomt als de klant de functie inschakelt.',
    en: 'Each sub-processor is bound by a data processing agreement. The “When” column separates those involved in every call from those involved only if the client turns the feature on.',
  },
  colWhen: { fr: 'Quand', nl: 'Wanneer', en: 'When' },
  dbNote: {
    fr: 'La région exacte de la base de données n’est pas encore confirmée. Nous ne l’annonçons pas comme européenne tant qu’elle ne l’est pas de façon vérifiée.',
    nl: 'De precieze regio van de database is nog niet bevestigd. We noemen ze niet Europees zolang dat niet gecontroleerd is.',
    en: 'The exact region of the database is not yet confirmed. We do not describe it as European until that is verified.',
  },
  transfers: {
    fr: 'L’API tourne à Francfort, l’audio des appels transite par l’Allemagne et la ligne téléphonique par l’Irlande. Plusieurs fournisseurs (transcription, synthèse vocale, modèles de langage, e-mails) sont établis aux États-Unis. Les données qui leur sont envoyées le sont sous les clauses contractuelles types de la Commission européenne ou sous le Data Privacy Framework UE-États-Unis, selon le fournisseur, et toujours chiffrées en transit.',
    nl: 'De API draait in Frankfurt, de audio van gesprekken loopt via Duitsland en de telefoonlijn via Ierland. Verschillende leveranciers (transcriptie, spraaksynthese, taalmodellen, e-mail) zijn in de Verenigde Staten gevestigd. Gegevens die naar hen gaan, worden doorgegeven onder de modelcontractbepalingen van de Europese Commissie of onder het EU-VS Data Privacy Framework, afhankelijk van de leverancier, en altijd versleuteld tijdens transport.',
    en: 'The API runs in Frankfurt, call audio passes through Germany and the phone line through Ireland. Several providers (transcription, voice synthesis, language models, email) are based in the United States. Data sent to them is transferred under the European Commission’s standard contractual clauses or the EU-US Data Privacy Framework, depending on the provider, and always encrypted in transit.',
  },
  changes: {
    fr: 'Avant d’ajouter un sous-traitant qui traite les données de vos appelants, nous mettons cette page à jour et prévenons par e-mail les clients sous contrat de sous-traitance, qui peuvent s’y opposer.',
    nl: 'Voordat we een subverwerker toevoegen die gegevens van uw bellers verwerkt, werken we deze pagina bij en verwittigen we klanten met een verwerkersovereenkomst per e-mail; zij kunnen bezwaar maken.',
    en: 'Before adding a sub-processor that handles your callers’ data, we update this page and notify clients under a data processing agreement by email, who may object.',
  },
  dpa: { fr: 'Contrat de sous-traitance', nl: 'Verwerkersovereenkomst', en: 'Data processing agreement' },
  closer: { fr: 'Une question sur un sous-traitant ? ', nl: 'Een vraag over een subverwerker? ', en: 'A question about a sub-processor? ' },
} satisfies Record<string, Copy>;

export default function SousTraitants() {
  const { lang } = useLang();
  const t = (c: Copy) => pick(c, lang);
  const updated = TRUST_UPDATED.subprocessors;

  useSEO({ title: t(C.title), description: t(C.seoDesc), canonical: 'https://qwillio.com/sous-traitants' });

  const sections: LegalSectionRef[] = useMemo(
    () => [
      { id: 'list', label: t(C.sList) },
      { id: 'transfers', label: t(C.sTransfers) },
      { id: 'changes', label: t(C.sChanges) },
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
      <LegalSection id="list" title={t(C.sList)}>
        <LegalP className="mb-6">{t(C.listIntro)}</LegalP>
        <LegalTable
          caption={t(C.title)}
          head={[t(C.colName), t(C.colPurpose), t(C.colData), t(C.colWhere), t(C.colSafeguard), t(C.colWhen)]}
          rows={SUB_PROCESSORS.map((sp) => [
            sp.name,
            t(sp.purpose),
            t(sp.data),
            t(sp.location),
            t(TRANSFER_LABEL[sp.transfer]),
            sp.optional ? t(sp.optional) : t(C.always),
          ])}
        />
        {!DATABASE_REGION && <p className="mt-4 text-[13px] text-q2-body">{t(C.dbNote)}</p>}
      </LegalSection>
      <LegalSection id="transfers" title={t(C.sTransfers)}>
        <LegalP>{t(C.transfers)}</LegalP>
      </LegalSection>
      <LegalSection id="changes" title={t(C.sChanges)} last>
        <LegalP>
          {t(C.changes)}{' '}
          <Link to="/dpa" className={LEGAL_LINK}>{t(C.dpa)}</Link>
        </LegalP>
      </LegalSection>
      <LegalCloser>
        {t(C.closer)}
        <a href={`mailto:${COMPANY.privacyEmail}`} className={LEGAL_LINK}>{COMPANY.privacyEmail}</a>
      </LegalCloser>
    </LegalShell>
  );
}
