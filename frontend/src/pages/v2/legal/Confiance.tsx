import { Link } from 'react-router-dom';
import { ArrowUpRight } from '../../../components/icons';
import { useSEO } from '../../../hooks/useSEO';
import { useLang } from '../../../stores/langStore';
import PublicShell from '../../../components/v2/PublicShell';
import { Container, Display, Eyebrow, SerifWord } from '../../../components/v2/Primitives';
import RevealV2 from '../../../components/v2/RevealV2';
import { localizedPath } from '../../../lib/locale-routing';
import { COMPANY, DATABASE_REGION, STATUS_URL, pick, type Copy } from '../../../config/company';
import { TRUST_UPDATED } from '../../../config/trust';

/* Centre de confiance: le point d'entrée de tout ce qu'un acheteur, un DPO ou
   un service juridique vient vérifier avant de signer. Une liste éditoriale
   groupée, jamais une grille de cartes identiques. Les faits « en bref »
   sont ceux que le code prouve; ce qui n'est pas acquis est dit tel quel. */

interface Doc {
  to: string;
  title: Copy;
  desc: Copy;
  updated?: keyof typeof TRUST_UPDATED;
  external?: boolean;
}

const GROUPS: { heading: Copy; docs: Doc[] }[] = [
  {
    heading: { fr: 'Vos données', nl: 'Uw gegevens', en: 'Your data' },
    docs: [
      { to: '/privacy', updated: 'privacy', title: { fr: 'Politique de confidentialité', nl: 'Privacybeleid', en: 'Privacy policy' }, desc: { fr: 'Ce que nous collectons, pourquoi, et combien de temps.', nl: 'Wat we verzamelen, waarom, en hoe lang.', en: 'What we collect, why, and for how long.' } },
      { to: '/gdpr', updated: 'gdpr', title: { fr: 'Vos droits RGPD', nl: 'Uw AVG-rechten', en: 'Your GDPR rights' }, desc: { fr: 'Accès, effacement, portabilité, et comment les exercer.', nl: 'Inzage, wissing, overdraagbaarheid, en hoe u ze uitoefent.', en: 'Access, erasure, portability, and how to use them.' } },
      { to: '/dpa', updated: 'dpa', title: { fr: 'Contrat de sous-traitance (DPA)', nl: 'Verwerkersovereenkomst (DPA)', en: 'Data processing agreement (DPA)' }, desc: { fr: 'Article 28 du RGPD, signé sur demande.', nl: 'Artikel 28 AVG, ondertekend op aanvraag.', en: 'GDPR article 28, signed on request.' } },
      { to: '/sous-traitants', updated: 'subprocessors', title: { fr: 'Sous-traitants', nl: 'Subverwerkers', en: 'Sub-processors' }, desc: { fr: 'Chaque fournisseur, ses données, son pays.', nl: 'Elke leverancier, zijn gegevens, zijn land.', en: 'Every provider, its data, its country.' } },
      { to: '/cookies', updated: 'cookies', title: { fr: 'Politique cookies', nl: 'Cookiebeleid', en: 'Cookie policy' }, desc: { fr: 'Tout ce que le site garde dans votre navigateur.', nl: 'Alles wat de site in uw browser bewaart.', en: 'Everything the site keeps in your browser.' } },
    ],
  },
  {
    heading: { fr: 'Le service', nl: 'De dienst', en: 'The service' },
    docs: [
      { to: '/securite', updated: 'security', title: { fr: 'Sécurité', nl: 'Beveiliging', en: 'Security' }, desc: { fr: 'Hébergement, chiffrement, contrôle des accès.', nl: 'Hosting, versleuteling, toegangscontrole.', en: 'Hosting, encryption, access control.' } },
      { to: '/transparence-ia', updated: 'ai', title: { fr: 'Transparence sur l’IA', nl: 'Transparantie over AI', en: 'AI transparency' }, desc: { fr: 'Ce que l’agent annonce, fait, et quand il passe la main.', nl: 'Wat de agent meldt, doet, en wanneer hij doorverbindt.', en: 'What the agent announces, does, and when it hands over.' } },
      { to: '/sla', updated: 'sla', title: { fr: 'Engagement de service (SLA)', nl: 'Dienstverleningsovereenkomst (SLA)', en: 'Service level agreement (SLA)' }, desc: { fr: 'Ce qui est garanti, et ce qui ne l’est pas.', nl: 'Wat gegarandeerd is, en wat niet.', en: 'What is guaranteed, and what is not.' } },
      { to: '/divulgation-responsable', updated: 'disclosure', title: { fr: 'Signaler une faille', nl: 'Een lek melden', en: 'Report a vulnerability' }, desc: { fr: 'Divulgation responsable et security.txt.', nl: 'Verantwoorde melding en security.txt.', en: 'Responsible disclosure and security.txt.' } },
    ],
  },
  {
    heading: { fr: 'L’entreprise', nl: 'De onderneming', en: 'The company' },
    docs: [
      { to: '/terms', updated: 'terms', title: { fr: 'Conditions générales', nl: 'Algemene voorwaarden', en: 'Terms of service' }, desc: { fr: 'Essai, facturation, résiliation, droit belge.', nl: 'Proefperiode, facturatie, opzegging, Belgisch recht.', en: 'Trial, billing, cancellation, Belgian law.' } },
      { to: '/mentions-legales', updated: 'legalNotice', title: { fr: 'Mentions légales', nl: 'Wettelijke vermeldingen', en: 'Legal notice' }, desc: { fr: 'L’éditeur du site et son hébergeur.', nl: 'De uitgever van de site en de hostingpartner.', en: 'The site publisher and its host.' } },
      { to: '/accessibilite', updated: 'accessibility', title: { fr: 'Accessibilité', nl: 'Toegankelijkheid', en: 'Accessibility' }, desc: { fr: 'Notre niveau de conformité et ses limites connues.', nl: 'Ons nalevingsniveau en de gekende beperkingen.', en: 'Our conformance level and its known limits.' } },
    ],
  },
];

const C = {
  title: { fr: 'Centre de confiance', nl: 'Vertrouwenscentrum', en: 'Trust center' },
  seoDesc: {
    fr: 'Sécurité, confidentialité, sous-traitants, cookies, SLA, accessibilité et IA: tout ce qu’il faut vérifier avant de confier vos appels à Qwillio.',
    nl: 'Beveiliging, privacy, subverwerkers, cookies, SLA, toegankelijkheid en AI: alles wat u nagaat voor u uw oproepen aan Qwillio toevertrouwt.',
    en: 'Security, privacy, sub-processors, cookies, SLA, accessibility and AI: everything to check before trusting Qwillio with your calls.',
  },
  eyebrow: { fr: 'Confiance', nl: 'Vertrouwen', en: 'Trust' },
  lead: {
    fr: 'Les documents qu’un service juridique, un DPO ou un acheteur demande avant de signer, au même endroit, datés, et écrits sans promesse que nous ne pourrions pas prouver.',
    nl: 'De documenten die een juridische dienst, een DPO of een aankoper vraagt voor de ondertekening, op één plek, gedateerd, en zonder beloften die we niet kunnen bewijzen.',
    en: 'The documents a legal team, a DPO or a buyer asks for before signing, in one place, dated, and written without promises we could not prove.',
  },
  glance: { fr: 'En bref', nl: 'Kort samengevat', en: 'At a glance' },
  updated: { fr: 'Mis à jour le', nl: 'Bijgewerkt op', en: 'Updated' },
  statusTitle: { fr: 'Statut du service', nl: 'Status van de dienst', en: 'Service status' },
  statusLive: { fr: 'Disponibilité en direct.', nl: 'Beschikbaarheid in real time.', en: 'Live availability.' },
  statusNone: {
    fr: 'Pas encore de page de statut publique. Les incidents majeurs sont annoncés par e-mail aux clients concernés.',
    nl: 'Nog geen openbare statuspagina. Grote incidenten worden per e-mail aan de betrokken klanten gemeld.',
    en: 'No public status page yet. Major incidents are announced by email to affected clients.',
  },
  contact: { fr: 'Une question de sécurité ou de conformité ?', nl: 'Een vraag over beveiliging of naleving?', en: 'A security or compliance question?' },
} satisfies Record<string, Copy>;

const FACTS: Copy[] = [
  { fr: 'API et base de données hébergées à Francfort (Allemagne), audio des appels en Allemagne, ligne téléphonique via l’Irlande.', nl: 'API en database gehost in Frankfurt (Duitsland), audio van gesprekken in Duitsland, telefoonlijn via Ierland.', en: 'API and database hosted in Frankfurt (Germany), call audio in Germany, phone line through Ireland.' },
  { fr: 'L’agent annonce qu’il est une IA au premier mot de chaque appel.', nl: 'De agent meldt vanaf het eerste woord van elk gesprek dat hij een AI is.', en: 'The agent says it is an AI in the first words of every call.' },
  { fr: 'Enregistrements effacés automatiquement, 90 jours par défaut, durée réglable par vous.', nl: 'Opnames automatisch gewist, standaard na 90 dagen, termijn door u instelbaar.', en: 'Recordings erased automatically, after 90 days by default, period set by you.' },
  { fr: 'Aucun cookie publicitaire ni de mesure d’audience sur le site.', nl: 'Geen advertentie- of analysecookies op de site.', en: 'No advertising or audience-measurement cookies on the site.' },
  { fr: 'Aucune certification (SOC 2, ISO 27001) revendiquée : nous n’en avons pas encore.', nl: 'Geen certificering (SOC 2, ISO 27001) geclaimd: we hebben er nog geen.', en: 'No certification (SOC 2, ISO 27001) claimed: we do not hold one yet.' },
];

const DB_PENDING: Copy = {
  fr: 'Région de la base de données en cours de confirmation : nous ne l’annonçons pas européenne avant de l’avoir vérifiée.',
  nl: 'Regio van de database wordt nog bevestigd: we noemen ze niet Europees voor dat gecontroleerd is.',
  en: 'Database region being confirmed: we do not call it European until that is verified.',
};

export default function Confiance() {
  const { lang } = useLang();
  const t = (c: Copy) => pick(c, lang);

  useSEO({ title: t(C.title), description: t(C.seoDesc), canonical: 'https://qwillio.com/confiance' });

  const facts = DATABASE_REGION ? FACTS : [...FACTS.slice(0, 1), DB_PENDING, ...FACTS.slice(1)];

  return (
    <PublicShell>
      <div className="bg-q2-canvas pt-16 md:pt-24 pb-24">
        <Container>
          <RevealV2 as="header" className="mb-14 md:mb-20 max-w-[860px]">
            <Eyebrow tone="indigo" className="mb-6">{t(C.eyebrow)}</Eyebrow>
            <Display className="mb-6"><SerifWord>{t(C.title)}</SerifWord></Display>
            <p className="q2-lead text-q2-body max-w-[560px] q2-body-text">{t(C.lead)}</p>
          </RevealV2>

          <div className="grid lg:grid-cols-[1fr_340px] gap-12 lg:gap-20">
            <div className="space-y-14">
              {GROUPS.map((group) => (
                <section key={group.heading.en} aria-labelledby={`trust-${group.heading.en}`}>
                  <h2 id={`trust-${group.heading.en}`} className="q2-eyebrow text-q2-body mb-4">
                    {t(group.heading)}
                  </h2>
                  <ul role="list" className="border-t border-q2-plate">
                    {group.docs.map((doc) => {
                      const updated = doc.updated ? TRUST_UPDATED[doc.updated] : undefined;
                      return (
                        <li key={doc.to} className="border-b border-q2-plate">
                          <Link
                            to={localizedPath(doc.to, lang)}
                            className="group grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-1 py-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-q2-indigo/40 rounded-sm"
                          >
                            <span className="text-[17px] font-medium tracking-tight text-q2-ink">{t(doc.title)}</span>
                            <ArrowUpRight
                              size={16}
                              aria-hidden="true"
                              className="text-q2-faint group-hover:text-q2-ink transition-colors duration-150"
                            />
                            <span className="text-[15px] text-q2-body">{t(doc.desc)}</span>
                            {updated && (
                              <span className="text-[13px] text-q2-faint tabular-nums whitespace-nowrap">
                                <span className="sr-only">{t(C.updated)} </span>
                                <time dateTime={updated.iso}>{t(updated.label)}</time>
                              </span>
                            )}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>

            <aside className="lg:sticky lg:top-24 lg:self-start space-y-6">
              <div className="rounded-[20px] bg-q2-band p-7">
                <h2 className="q2-eyebrow text-[color:var(--q2-indigo-ink)] mb-4">{t(C.glance)}</h2>
                <ul role="list" className="space-y-3 text-[15px] leading-[1.55] text-q2-graphite">
                  {facts.map((fact) => (
                    <li key={fact.en}>{t(fact)}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-[20px] border border-q2-plate p-7">
                <h2 className="text-[15px] font-medium text-q2-ink mb-2">{t(C.statusTitle)}</h2>
                {STATUS_URL ? (
                  <p className="text-[15px] text-q2-body">
                    {t(C.statusLive)}{' '}
                    <a href={STATUS_URL} className="text-q2-ink underline decoration-q2-faint underline-offset-4 hover:decoration-q2-ink transition-colors duration-150">
                      {STATUS_URL.replace(/^https?:\/\//, '')}
                    </a>
                  </p>
                ) : (
                  <p className="text-[15px] text-q2-body">{t(C.statusNone)}</p>
                )}
              </div>
              <div className="px-1 text-[15px] text-q2-body">
                <p className="mb-1">{t(C.contact)}</p>
                <a
                  href={`mailto:${COMPANY.securityEmail}`}
                  className="text-q2-ink underline decoration-q2-faint underline-offset-4 hover:decoration-q2-ink transition-colors duration-150"
                >
                  {COMPANY.securityEmail}
                </a>
              </div>
            </aside>
          </div>
        </Container>
      </div>
    </PublicShell>
  );
}
