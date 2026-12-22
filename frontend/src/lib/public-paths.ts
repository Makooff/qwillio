import { BLOG_ARTICLES } from '../content/blogArticles';
import { COMPARISON_PAGES } from '../content/comparisons';
import { SITEMAP_PATHS, localizedPath } from './locale-routing';

/** Articles et comparatifs: écrits en français et en anglais, pas en néerlandais. */
export const ARTICLE_PATHS = [
  ...BLOG_ARTICLES.map((a) => `/blog/${a.slug}`),
  ...COMPARISON_PAGES.map((c) => `/vs/${c.slug}`),
];

/**
 * Toutes les adresses publiques à écrire en HTML au build. Une page absente
 * d'ici reste visible pour un visiteur, mais vide pour un robot sans JavaScript.
 */
export const PRERENDER_PATHS: string[] = [
  ...SITEMAP_PATHS.flatMap((p) => [p as string, localizedPath(p, 'fr'), localizedPath(p, 'nl')]),
  ...ARTICLE_PATHS.flatMap((p) => [p, localizedPath(p, 'fr'), localizedPath(p, 'nl')]),
];
