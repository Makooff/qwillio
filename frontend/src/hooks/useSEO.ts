import { useEffect } from 'react';
import { hreflangLinks, localizedCanonical } from '../lib/locale-routing';
import { useLang } from '../stores/langStore';
import type { Lang } from '../i18n';

interface SEOProps {
  title: string;
  description?: string;
  canonical?: string;
  ogImage?: string;
  noindex?: boolean;
}

const BASE = 'Qwillio';
const DEFAULT_DESC: Record<Lang, string> = {
  fr: 'Qwillio répond à vos appels en français, en néerlandais ou en anglais, à toute heure. Prise de rendez-vous, qualification des demandes, transfert des urgences.',
  en: 'Qwillio answers your calls in French, Dutch or English, at any hour. Appointment booking, request qualification, urgent calls transferred.',
  nl: 'Qwillio neemt uw oproepen aan, dag en nacht. Afspraken inplannen, vragen noteren, dringende oproepen doorverbinden.',
};
/* PNG et non SVG: LinkedIn, Slack, WhatsApp et Teams n'affichent aucun aperçu
   pour une vignette en SVG. Le lien du site partait donc nu partout où il se
   partage, c'est-à-dire partout où il compte. 1200x630, le format attendu. */
const DEFAULT_IMAGE = 'https://qwillio.com/og-image.png';

/* Le titre de repli, celui de la page d'accueil. Il sert aussi au demontage
   (voir le `return`), pour que l'onglet ne reste pas sur le titre d'une page
   qu'on vient de quitter. */
const DEFAULT_TITLES: Record<Lang, string> = {
  fr: 'Qwillio, réceptionniste IA en Belgique et en France, 24/7',
  en: 'Qwillio, AI receptionist in Belgium and France, 24/7',
  nl: 'Qwillio, AI-receptionist in België, 24/7',
};
const defaultTitle = () => DEFAULT_TITLES[useLang.getState().lang] ?? DEFAULT_TITLES.fr;

/**
 * Le titre complet d'un onglet.
 *
 * POURQUOI LA GARDE. Les pages passent deja leur marque dans le titre
 * (« Questions fréquentes · Qwillio », « Connexion · Qwillio »). Le suffixe
 * etait ajoute sans condition, donc l'onglet et le resultat Google affichaient
 * « Questions fréquentes · Qwillio – Qwillio » sur une bonne dizaine de pages.
 * On ne suffixe que ce qui ne porte pas deja le nom.
 *
 * Le separateur est le point median et non le tiret cadratin: `DA/v2-direction.md`
 * bannit l'em dash, et il etait ici dans le titre de CHAQUE page, c'est-a-dire
 * dans le seul endroit que Google indexe par defaut.
 */
function fullTitleOf(title: string): string {
  if (title === BASE) return defaultTitle();
  return /qwillio/i.test(title) ? title : `${title} · ${BASE}`;
}

export function useSEO({ title, description, canonical, ogImage, noindex }: SEOProps) {
  useEffect(() => {
    const fullTitle = fullTitleOf(title);
    document.title = fullTitle;

    const setMeta = (selector: string, content: string) => {
      let el = document.querySelector<HTMLMetaElement>(selector);
      if (!el) {
        el = document.createElement('meta');
        const attr = selector.includes('[name') ? 'name' : 'property';
        const val = selector.match(/["']([^"']+)["']/)?.[1] || '';
        el.setAttribute(attr, val);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    const desc = description || DEFAULT_DESC[useLang.getState().lang] || DEFAULT_DESC.fr;
    const image = ogImage || DEFAULT_IMAGE;
    const url = localizedCanonical(window.location.pathname, canonical);

    setMeta('[name="description"]', desc);
    setMeta('[name="robots"]', noindex ? 'noindex, nofollow' : 'index, follow, max-snippet:-1, max-image-preview:large');
    setMeta('[property="og:title"]', fullTitle);
    setMeta('[property="og:description"]', desc);
    setMeta('[property="og:url"]', url);
    setMeta('[property="og:image"]', image);
    setMeta('[name="twitter:title"]', fullTitle);
    setMeta('[name="twitter:description"]', desc);
    setMeta('[name="twitter:image"]', image);

    // Canonical
    let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = document.createElement('link');
      link.setAttribute('rel', 'canonical');
      document.head.appendChild(link);
    }
    link.setAttribute('href', url);

    // hreflang: fr-BE, nl-BE and x-default on every marketing page, none
    // elsewhere. Rebuilt on each page so a stale set never lingers.
    document.head.querySelectorAll('link[rel="alternate"][data-qw-hreflang]').forEach((el) => el.remove());
    if (!noindex) {
      for (const alt of hreflangLinks(window.location.pathname)) {
        const el = document.createElement('link');
        el.setAttribute('rel', 'alternate');
        el.setAttribute('hreflang', alt.hreflang);
        el.setAttribute('href', alt.href);
        el.setAttribute('data-qw-hreflang', '');
        document.head.appendChild(el);
      }
    }

    return () => {
      document.title = defaultTitle();
    };
  }, [title, description, canonical, ogImage, noindex]);
}
