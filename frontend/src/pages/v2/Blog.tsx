import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight } from '../../components/icons';
import { useLang } from '../../stores/langStore';
import { useSEO } from '../../hooks/useSEO';
import { BLOG_ARTICLES } from '../../content/blogArticles';
import PublicShell from '../../components/v2/PublicShell';
import { Container, Section, Eyebrow, Display, H2, Lead } from '../../components/v2/Primitives';
import { PillLink } from '../../components/v2/Button';
import BlogCover from '../../components/v2/BlogCover';
import RevealV2 from '../../components/v2/RevealV2';
import { pick } from '../../lib/locale';

/* Blog V2 « Papier & Signal », voir DA/v2-direction.md.
   Le plus récent en grand, les autres en cartes, chacun avec sa couverture dessinée.
   Contrat conservé: les articles de content/blogArticles.ts sont les seuls liens
   vers /blog/:slug, les billets historiques restent du texte. */

const SEO_ARTICLES = BLOG_ARTICLES.map((a) => ({
  slug: a.slug,
  title: a.title.en,
  titleFr: a.title.fr,
  excerpt: a.excerpt.en,
  excerptFr: a.excerpt.fr,
  date: a.date,
  readTime: a.readTime,
  tag: a.tag.en,
  tagFr: a.tag.fr,
  ready: true,
})).sort((a, b) => b.date.localeCompare(a.date));

export default function Blog() {
  const { lang } = useLang();
  const isFr = lang !== 'en';
  const tr = <T,>(fr: T, en: T, nl: T): T => pick(lang, fr, en, nl);

  /* Seule page publique qui n'avait pas de SEO: pas de titre propre, pas de
     description, pas de canonique, donc invisible là où le blog sert. */
  useSEO({
    title: tr('Blog : guides sur la réceptionniste IA', 'Blog: AI receptionist guides', 'Blog: gidsen over AI-receptionisten'),
    description: tr("Articles et guides sur la réceptionniste IA: appels manqués, prise de rendez-vous, RGPD, coûts réels.", 'Articles and guides on AI receptionists: missed calls, appointment booking, GDPR, real costs.', "Artikels en gidsen over AI-receptionisten: gemiste oproepen, afspraken, AVG, echte kosten. Onze artikels zijn voorlopig in het Frans en het Engels geschreven."),
    canonical: 'https://qwillio.com/blog',
  });

  const formatDate = (iso: string) => {
    return new Date(iso).toLocaleDateString(tr('fr-FR', 'en-US', 'nl-BE'), {
      month: 'short', day: 'numeric', year: 'numeric',
    });
  };

  return (
    <PublicShell>
      {/* Hero éditorial asymétrique */}
      <Section aria-label={tr('Blog Qwillio', 'Qwillio Blog', 'Blog Qwillio')} className="relative !pt-16 md:!pt-24">
        <Container className="grid lg:grid-cols-[1.3fr_1fr] gap-10 lg:gap-20 items-end">
          <RevealV2>
            <Eyebrow tone="indigo" className="mb-6">
              Blog
            </Eyebrow>
            <Display>
              {tr(
                <>
                  Actualités &amp; ressources
                </>
              ,
                <>
                  News &amp; resources
                </>
              ,
<>
                  Nieuws en bronnen
                </>,
)}
            </Display>
          </RevealV2>
          <RevealV2 index={1}>
            <Lead className="max-w-[420px] q2-body-text lg:pb-3">
              {tr('Articles, guides et mises à jour produit sur la réceptionniste IA.', 'Articles, guides, and product updates about AI receptionists.', 'Artikels, gidsen en productnieuws over AI-receptionisten. De artikels zelf zijn voorlopig in het Frans.')}
            </Lead>
          </RevealV2>
        </Container>
      </Section>

      {/* Les articles, tous cliquables: le plus récent en grand, puis les autres
          en largeurs alternées. */}
      <Section aria-labelledby="featured-heading" className="!pt-0 md:!pt-0">
        <Container>
          <H2 id="featured-heading" className="sr-only">Articles</H2>
          <ul className="grid gap-5 md:grid-cols-12" role="list">
            {SEO_ARTICLES.map((article, i) => {
              const lead = i === 0;
              return (
                <RevealV2
                  key={article.slug}
                  index={i % 3}
                  as="li"
                  className={lead ? 'md:col-span-12' : i % 4 < 2 ? 'md:col-span-7' : 'md:col-span-5'}
                >
                  <Link
                    to={`/blog/${article.slug}`}
                    aria-label={isFr ? article.titleFr : article.title}
                    className={`group q2-card-hover flex h-full flex-col overflow-hidden rounded-2xl border border-q2-card-line bg-q2-band focus:outline-none focus-visible:ring-2 focus-visible:ring-q2-indigo/40 ${lead ? 'lg:grid lg:grid-cols-[1.15fr_1fr]' : ''}`}
                  >
                    <BlogCover slug={article.slug} className={lead ? 'h-56 sm:h-72 lg:h-auto lg:min-h-[400px]' : 'h-52 sm:h-60'} />
                    <div className={`flex flex-1 flex-col p-6 sm:p-8 ${lead ? 'lg:justify-center lg:p-11' : ''}`}>
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-q2-body">
                        <span className="font-medium text-[color:var(--q2-indigo-ink)]">{isFr ? article.tagFr : article.tag}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatDate(article.date)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{article.readTime}&nbsp;min</span>
                      </p>
                      <h3 className={`${lead ? 'q2-h2 !text-[clamp(1.6rem,2.6vw,2.25rem)]' : 'q2-h3'} mt-4 text-q2-ink`}>
                        {isFr ? article.titleFr : article.title}
                      </h3>
                      <p className="mb-6 mt-3 text-[15px] leading-relaxed text-q2-body q2-body-text">
                        {isFr ? article.excerptFr : article.excerpt}
                      </p>
                      <span className={`inline-flex items-center gap-2 text-[15px] font-medium text-q2-ink ${lead ? '' : 'mt-auto'}`}>
                        {tr('Lire l’article', 'Read the article', 'Lees het artikel')}
                        <ArrowUpRight size={16} aria-hidden="true" className="transition-transform duration-200 group-hover:-translate-y-0.5" />
                      </span>
                    </div>
                  </Link>
                </RevealV2>
              );
            })}
          </ul>
        </Container>
      </Section>

      <Section variant="brand" aria-label={tr('Essayer Qwillio', 'Try Qwillio', 'Qwillio proberen')}>
        <Container className="grid lg:grid-cols-[1.4fr_1fr] gap-10 items-end">
          <H2 onDark className="max-w-[640px]">
            {tr('Prêt à ne plus manquer un appel ?', 'Ready to stop missing calls?', 'Klaar om geen oproep meer te missen?')}
          </H2>
          <div className="lg:justify-self-end">
            <PillLink to="/register" variant="onDark" size="lg">
              {tr('Créer un compte', 'Create account', 'Account aanmaken')}
              <ArrowRight size={16} aria-hidden="true" />
            </PillLink>
          </div>
        </Container>
      </Section>
    </PublicShell>
  );
}
