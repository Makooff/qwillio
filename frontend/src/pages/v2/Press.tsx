import { Download } from '../../components/icons';
import { useSEO } from '../../hooks/useSEO';
import { useLang } from '../../stores/langStore';
import PublicShell from '../../components/v2/PublicShell';
import { Container, Section, Eyebrow, Display, H2, Lead } from '../../components/v2/Primitives';
import RevealV2 from '../../components/v2/RevealV2';
import { pick } from '../../lib/locale';
import { COMPANY } from '../../config/company';

/* Kit presse. Seulement ce qui existe: les fichiers de public/, les
   couleurs de la marque (CLAUDE.md), un texte de présentation qui ne dit que
   ce que le produit fait aujourd'hui. Aucune mention de presse, aucun chiffre. */

const LOGOS = [
  { file: '/qwillio-logo-512.svg', name: 'qwillio-logo-512.svg', fmt: 'SVG' },
  { file: '/brand/qwillio-mark-1024.png', name: 'qwillio-mark-1024.png', fmt: 'PNG 1024 px' },
  { file: '/logo-qw.png', name: 'logo-qw.png', fmt: 'PNG' },
];

const COLORS = [
  { hex: '#7A5FFF', fr: 'Indigo', en: 'Indigo', nl: 'Indigo' },
  { hex: '#CD6BFB', fr: 'Violet', en: 'Violet', nl: 'Violet' },
  { hex: '#1D1D1F', fr: 'Encre', en: 'Ink', nl: 'Inkt' },
  { hex: '#FDFCFC', fr: 'Papier', en: 'Paper', nl: 'Papier' },
];

export default function Press() {
  const { lang } = useLang();
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);

  useSEO({
    title: tr('Kit presse · Qwillio', 'Press kit · Qwillio', 'Perskit · Qwillio'),
    description: tr(
      'Logos, couleurs, typographie et texte de présentation de Qwillio, la réceptionniste IA conçue à Bruxelles.',
      'Qwillio logos, colours, typeface and boilerplate: the AI receptionist built in Brussels.',
      'Logo’s, kleuren, lettertype en voorstellingstekst van Qwillio, de AI-receptionist uit Brussel.',
    ),
    canonical: 'https://qwillio.com/press',
  });

  const boilerplate = tr(
    'Qwillio est une réceptionniste IA conçue à Bruxelles pour les petites entreprises belges. Elle répond au téléphone en français, en néerlandais ou en anglais (une langue par ligne), prend, déplace et annule les rendez-vous dans Google Agenda ou Outlook selon vos horaires, et transmet au gérant un résumé de chaque appel. Chaque client reçoit un numéro mobile belge, et son propre numéro peut lui renvoyer les appels quand il ne décroche pas.',
    'Qwillio is an AI receptionist built in Brussels for Belgian small businesses. She answers the phone in French, Dutch or English (one language per line), books, moves and cancels appointments in Google Calendar or Outlook within opening hours, and sends the owner a summary of every call. Each customer gets a Belgian mobile number, and their own number can forward calls to it when they do not pick up.',
    'Qwillio is een AI-receptionist, ontwikkeld in Brussel voor Belgische kmo’s. Ze neemt de telefoon op in het Nederlands, het Frans of het Engels (één taal per lijn), plant, verplaatst en annuleert afspraken in Google Agenda of Outlook binnen de openingsuren, en stuurt de zaakvoerder een samenvatting van elk gesprek. Elke klant krijgt een Belgisch gsm-nummer, en zijn eigen nummer kan oproepen doorschakelen wanneer hij niet opneemt.',
  );

  return (
    <PublicShell>
      <Section aria-labelledby="press-title" className="!pt-16 md:!pt-24">
        <Container>
          <Eyebrow tone="indigo" className="mb-6">{tr('Presse', 'Press', 'Pers')}</Eyebrow>
          <Display as="h1" id="press-title" className="max-w-[820px]">
            {tr('Kit presse', 'Press kit', 'Perskit')}
          </Display>
          <Lead className="mt-6 max-w-[560px]">
            {tr(
              'Tout ce qu’il faut pour parler de Qwillio sans nous attendre. Pour une question ou une interview, écrivez-nous.',
              'Everything you need to write about Qwillio without waiting for us. For a question or an interview, write to us.',
              'Alles wat u nodig hebt om over Qwillio te schrijven zonder op ons te wachten. Voor een vraag of een interview kunt u ons mailen.',
            )}{' '}
            <a href={`mailto:${COMPANY.contactEmail}`} className="text-q2-ink underline underline-offset-4">
              {COMPANY.contactEmail}
            </a>
          </Lead>
        </Container>
      </Section>

      <Section variant="band" hairline aria-labelledby="press-logos">
        <Container>
          <H2 id="press-logos" className="mb-10">{tr('Logos', 'Logos', 'Logo’s')}</H2>
          <ul role="list" className="grid sm:grid-cols-[1.4fr_1fr_1fr] gap-4">
            {LOGOS.map((l, i) => (
              <RevealV2 key={l.file} index={i} as="li" className="rounded-2xl border border-q2-card-line bg-q2-canvas p-6 flex flex-col">
                <div className="flex-1 flex items-center justify-center py-8">
                  <img src={l.file} alt="" className="max-h-24 w-auto" loading="lazy" />
                </div>
                <a
                  href={l.file}
                  download={l.name}
                  className="mt-4 inline-flex items-center gap-2 text-sm text-q2-ink transition-colors hover:text-[color:var(--q2-indigo-ink)]"
                >
                  <Download size={16} aria-hidden="true" />
                  {tr('Télécharger', 'Download', 'Downloaden')} · {l.fmt}
                </a>
              </RevealV2>
            ))}
          </ul>
          <p className="mt-6 text-sm text-q2-body max-w-[560px]">
            {tr(
              'Merci de ne pas déformer, recolorer ni entourer le logo d’effets.',
              'Please do not stretch, recolour or add effects to the logo.',
              'Gelieve het logo niet te vervormen, te herkleuren of effecten toe te voegen.',
            )}
          </p>
        </Container>
      </Section>

      <Section aria-labelledby="press-brand">
        <Container className="grid lg:grid-cols-2 gap-12">
          <div>
            <H2 id="press-brand" className="mb-8">{tr('Couleurs et typographie', 'Colours and type', 'Kleuren en lettertype')}</H2>
            <ul role="list" className="border-t border-q2-plate">
              {COLORS.map((c) => (
                <li key={c.hex} className="flex items-center gap-4 border-b border-q2-plate py-4">
                  <span className="h-8 w-8 rounded-lg border border-q2-plate" style={{ background: c.hex }} aria-hidden="true" />
                  <span className="text-q2-ink">{tr(c.fr, c.en, c.nl)}</span>
                  <span className="ml-auto font-mono text-sm text-q2-body">{c.hex}</span>
                </li>
              ))}
              <li className="flex items-center gap-4 border-b border-q2-plate py-4">
                <span className="h-8 w-8 flex items-center justify-center text-q2-ink text-lg" aria-hidden="true">Aa</span>
                <span className="text-q2-ink">Outfit</span>
                <span className="ml-auto text-sm text-q2-body">{tr('Police unique', 'Only typeface', 'Enig lettertype')}</span>
              </li>
            </ul>
          </div>
          <div>
            <H2 className="mb-8">{tr('Texte de présentation', 'Boilerplate', 'Voorstellingstekst')}</H2>
            <p className="text-q2-graphite text-[16px] leading-relaxed q2-body-text">{boilerplate}</p>
          </div>
        </Container>
      </Section>
    </PublicShell>
  );
}
