import { ArrowRight } from '../../components/icons';
import { useSEO } from '../../hooks/useSEO';
import { useLang } from '../../stores/langStore';
import PublicShell from '../../components/v2/PublicShell';
import { Container, Section, Eyebrow, Display, Lead, SerifWord } from '../../components/v2/Primitives';
import { PillLink } from '../../components/v2/Button';
import { pick, type Copy } from '../../config/company';

/* Une vraie page 404. Avant, toute adresse inconnue renvoyait à l'accueil sans
   rien dire: un lien cassé ressemblait à un site qui ignore la demande, et les
   moteurs indexaient l'accueil sous des adresses qui n'existent pas. */

const C = {
  eyebrow: { fr: 'Erreur 404', nl: 'Fout 404', en: 'Error 404' },
  title1: { fr: 'Cette page', nl: 'Deze pagina', en: 'This page' },
  title2: { fr: 'n’existe pas', nl: 'bestaat niet', en: 'does not exist' },
  lead: {
    fr: 'Le lien est peut-être ancien, ou l’adresse contient une faute de frappe. Voici où reprendre.',
    nl: 'De link is misschien verouderd, of het adres bevat een tikfout. Hier kunt u verder.',
    en: 'The link may be old, or the address may contain a typo. Here is where to pick up.',
  },
  home: { fr: 'Retour à l’accueil', nl: 'Terug naar de startpagina', en: 'Back to home' },
  pricing: { fr: 'Voir les tarifs', nl: 'Bekijk de prijzen', en: 'See pricing' },
  contact: { fr: 'Nous écrire', nl: 'Ons schrijven', en: 'Contact us' },
} satisfies Record<string, Copy>;

export default function NotFound() {
  const { lang } = useLang();
  const t = (c: Copy) => pick(c, lang);
  useSEO({ title: t(C.eyebrow), description: t(C.lead), noindex: true });

  return (
    <PublicShell>
      <Section>
        <Container className="py-20 md:py-32">
          <div className="max-w-[760px]">
          <Eyebrow tone="indigo" className="mb-6">{t(C.eyebrow)}</Eyebrow>
          <Display className="mb-6">
            {t(C.title1)} <SerifWord>{t(C.title2)}</SerifWord>
          </Display>
          <Lead className="mb-10">{t(C.lead)}</Lead>
          <div className="flex flex-wrap gap-3">
            <PillLink to="/" variant="primary">
              {t(C.home)}
              <ArrowRight size={16} />
            </PillLink>
            <PillLink to="/pricing" variant="outline">{t(C.pricing)}</PillLink>
            <PillLink to="/contact" variant="ghost">{t(C.contact)}</PillLink>
          </div>
          </div>
        </Container>
      </Section>
    </PublicShell>
  );
}
