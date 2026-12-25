import { useEffect } from 'react';
import { useParams, Link, Navigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from '../../components/icons';
import { useLang } from '../../stores/langStore';
import { useSEO } from '../../hooks/useSEO';
import { BLOG_ARTICLES, getArticleBySlug, type Block } from '../../content/blogArticles';
import PublicShell from '../../components/v2/PublicShell';
import { Container, Section, Eyebrow, Display, Lead } from '../../components/v2/Primitives';
import { PillLink } from '../../components/v2/Button';
import BlogCover from '../../components/v2/BlogCover';
import RevealV2 from '../../components/v2/RevealV2';

/* Article de blog V2. Mesure de lecture 680px, corps 18px, hairlines.
   Le rendu typé des blocs et la redirection slug inconnu vers /blog sont
   ceux de la V1, seule la peau change. */

export default function BlogArticle() {
  const { slug } = useParams<{ slug: string }>();
  const { lang } = useLang();
  const isFr = lang !== 'en';
  const article = slug ? getArticleBySlug(slug) : undefined;

  useSEO({
    title: article ? (isFr ? article.title.fr : article.title.en) : (isFr ? 'Article introuvable' : 'Article not found'),
    description: article ? (isFr ? article.excerpt.fr : article.excerpt.en) : undefined,
    canonical: article ? `https://qwillio.com/blog/${article.slug}` : 'https://qwillio.com/blog',
    noindex: !article,
  });

  // BlogPosting: date, langue et éditeur, pour que Google et les IA puissent citer l'article.
  useEffect(() => {
    if (!article) return;
    const id = 'qwillio-article-jsonld';
    document.getElementById(id)?.remove();
    const l = isFr ? 'fr' : 'en';
    const url = `https://qwillio.com${isFr ? '/fr' : ''}/blog/${article.slug}`;
    const script = document.createElement('script');
    script.id = id;
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: article.title[l],
      description: article.excerpt[l],
      datePublished: article.date,
      inLanguage: l,
      url,
      mainEntityOfPage: url,
      image: 'https://qwillio.com/og-image.png',
      author: { '@type': 'Organization', name: 'Qwillio', url: 'https://qwillio.com' },
      publisher: { '@id': 'https://qwillio.com#organization' },
    });
    document.head.appendChild(script);
    return () => script.remove();
  }, [article, isFr]);

  if (!article) {
    return <Navigate to="/blog" replace />;
  }

  /* Les deux articles qui suivent dans la liste, en boucle. */
  const at = BLOG_ARTICLES.indexOf(article);
  const others = [1, 2].map((n) => BLOG_ARTICLES[(at + n) % BLOG_ARTICLES.length]);

  const body: Block[] = isFr ? article.content.fr : article.content.en;
  const dateStr = new Date(article.date).toLocaleDateString(isFr ? 'fr-FR' : 'en-US', {
    year: 'numeric', month: 'long', day: 'numeric',
  });

  return (
    <PublicShell>
      <Section className="!pt-14 md:!pt-20 !pb-0">
        <Container className="grid gap-10 lg:grid-cols-[1.25fr_1fr] lg:gap-16 items-center">
          <div className="max-w-[680px]">
            <RevealV2 y={12}>
              <Link
                to="/blog"
                className="inline-flex items-center gap-2 text-sm text-q2-body hover:text-q2-ink transition-colors duration-150 mb-10 focus:outline-none focus-visible:ring-2 focus-visible:ring-q2-indigo/40 rounded-full"
              >
                <ArrowLeft size={14} aria-hidden="true" />
                {isFr ? 'Retour au blog' : 'Back to blog'}
              </Link>
            </RevealV2>

            <RevealV2 index={1}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-7">
                <Eyebrow tone="indigo">{isFr ? article.tag.fr : article.tag.en}</Eyebrow>
                <span className="text-q2-plate" aria-hidden="true">·</span>
                <span className="text-xs text-q2-body">{dateStr}</span>
                <span className="text-q2-plate" aria-hidden="true">·</span>
                <span className="text-xs text-q2-body tabular-nums">{article.readTime}&nbsp;min</span>
              </div>
            </RevealV2>

            <RevealV2 index={2}>
              <Display className="!text-[clamp(2.2rem,5vw,3.6rem)]">
                {isFr ? article.title.fr : article.title.en}
              </Display>
            </RevealV2>

            <RevealV2 index={3}>
              <Lead className="mt-7 q2-body-text">{isFr ? article.excerpt.fr : article.excerpt.en}</Lead>
            </RevealV2>
          </div>
          <BlogCover slug={article.slug} className="rounded-2xl aspect-[5/3] lg:aspect-[4/3.6]" />
        </Container>
      </Section>

      <Section className="!pt-14 md:!pt-16">
        <Container>
          <article className="max-w-[680px]">
            {body.map((block, i) => {
              if (block.type === 'h2') {
                return (
                  <RevealV2 key={i} y={16}>
                    <h2 className="q2-h2 !text-[clamp(1.5rem,2.6vw,2rem)] text-q2-ink mt-14 mb-4 pt-8 border-t border-q2-plate first:mt-0 first:pt-0 first:border-0">
                      {block.text}
                    </h2>
                  </RevealV2>
                );
              }
              if (block.type === 'ul') {
                return (
                  <RevealV2 key={i} y={14}>
                    <ul className="my-6 space-y-3" role="list">
                      {block.items.map((it, j) => (
                        <li
                          key={j}
                          className="text-[18px] leading-[1.7] text-q2-body q2-body-text pl-5 relative before:absolute before:left-0 before:top-[0.7em] before:w-1.5 before:h-1.5 before:rounded-full before:bg-q2-indigo"
                        >
                          {it}
                        </li>
                      ))}
                    </ul>
                  </RevealV2>
                );
              }
              return (
                <RevealV2 key={i} y={12}>
                  <p className="text-[18px] leading-[1.7] text-q2-body q2-body-text my-6">{block.text}</p>
                </RevealV2>
              );
            })}
          </article>
        </Container>
      </Section>

      <Section variant="band" aria-labelledby="more-heading">
        <Container>
          <h2 id="more-heading" className="q2-h2 text-q2-ink mb-10">{isFr ? 'À lire aussi' : 'Read next'}</h2>
          <ul className="grid gap-5 md:grid-cols-2" role="list">
            {others.map((a) => (
              <li key={a.slug}>
                <Link
                  to={`/blog/${a.slug}`}
                  className="q2-card-hover flex h-full flex-col overflow-hidden rounded-2xl border border-q2-card-line bg-q2-canvas focus:outline-none focus-visible:ring-2 focus-visible:ring-q2-indigo/40"
                >
                  <BlogCover slug={a.slug} className="h-48" />
                  <span className="block p-6 sm:p-8">
                    <span className="block text-sm font-medium text-[color:var(--q2-indigo-ink)]">{isFr ? a.tag.fr : a.tag.en}</span>
                    <span className="q2-h3 mt-3 block text-q2-ink">{isFr ? a.title.fr : a.title.en}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Container>
      </Section>

      <Section
        variant="brand"
        aria-label={isFr ? 'Passer à l\'action' : 'Get started'}
      >
        <Container className="grid lg:grid-cols-[1.4fr_1fr] gap-10 items-end">
          <RevealV2>
            <h2 className="q2-h2 text-white max-w-[640px]">
              {isFr ? 'Prêt à ne plus manquer un appel ?' : 'Ready to stop missing calls?'}
            </h2>
          </RevealV2>
          <RevealV2 index={1} className="flex flex-col items-start gap-5 lg:items-end pb-1">
            <p className="text-q2-fog text-[15px] leading-relaxed max-w-[320px] lg:text-right q2-body-text">
              {isFr
                ? 'Testez Qwillio gratuitement pendant 7 jours. Sans engagement en mensuel, carte requise, rien n’est débité avant la fin.'
                : 'Try Qwillio free for 7 days. No commitment on monthly, card required, nothing charged before the end.'}
            </p>
            <PillLink to="/register" variant="onDark" size="lg">
              {isFr ? 'Créer un compte' : 'Create account'}
              <ArrowRight size={16} aria-hidden="true" />
            </PillLink>
          </RevealV2>
        </Container>
      </Section>
    </PublicShell>
  );
}
