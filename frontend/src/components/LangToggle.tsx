import { useInRouterContext, useLocation, useNavigate } from 'react-router-dom';
import type { Lang } from '../i18n';
import { useLang } from '../stores/langStore';
import { switchLocalePath } from '../lib/locale-routing';

/* Le séparateur reste le trait le plus discret: il sépare, il ne se lit pas
   (retour utilisateur: « la barre trop blanche entre FR et EN »). La vraie
   correction est dans le marqueur `data-nav-dark` du hero, qui fait passer
   tout le sélecteur en version sombre. */

const OPTIONS: { lang: Lang; label: string; name: string }[] = [
  { lang: 'fr', label: 'FR', name: 'Français' },
  { lang: 'nl', label: 'NL', name: 'Nederlands' },
  { lang: 'en', label: 'EN', name: 'English' },
];

/* `onDark` : la nav V2 passe au-dessus de sections sombres, où l'encre du
   sélecteur devient illisible. Optionnel et faux par défaut, donc les usages V1
   ne changent pas d'un pixel. */
export default function LangToggle(props: { className?: string; onDark?: boolean }) {
  // Hors routeur (tests, îlots isolés), le sélecteur change la langue sans
  // toucher à l'adresse.
  return useInRouterContext() ? <RoutedLangToggle {...props} /> : <LangToggleView {...props} />;
}

function RoutedLangToggle(props: { className?: string; onDark?: boolean }) {
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  return (
    <LangToggleView
      {...props}
      onSwitch={(target) => {
        // La page équivalente dans l'autre langue: /fr/pricing devient
        // /nl/pricing, et une page sans préfixe (portail, connexion) reste où
        // elle est.
        const next = switchLocalePath(pathname, search, hash, target);
        if (next !== pathname + search + hash) navigate(next, { replace: true });
      }}
    />
  );
}

function LangToggleView({
  className = '',
  onDark = false,
  onSwitch,
}: {
  className?: string;
  onDark?: boolean;
  onSwitch?: (lang: Lang) => void;
}) {
  const { lang, setLang } = useLang();

  return (
    <div
      role="group"
      aria-label="Language selector"
      className={`flex items-center gap-1 text-xs font-semibold ${className}`}
    >
      {OPTIONS.map((o, i) => (
        <span key={o.lang} className="flex items-center gap-1">
          {i > 0 && (
            <span className={onDark ? 'text-white/25' : 'text-[#c7c7cc]'} aria-hidden="true">|</span>
          )}
          <button
            type="button"
            onClick={() => {
              setLang(o.lang);
              onSwitch?.(o.lang);
            }}
            aria-pressed={lang === o.lang}
            lang={o.lang}
            className={`transition-colors inline-flex items-center justify-center min-w-[28px] min-h-[28px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7a5fff]/40 rounded-sm ${
              lang === o.lang
                ? onDark ? 'text-white' : 'text-[#1d1d1f]'
                : onDark ? 'text-white/70 hover:text-white' : 'text-[#6e6e73] hover:text-[#1d1d1f]'
            }`}
          >
            {o.label}
            {/* Le nom accessible CONTIENT le libellé visible (WCAG 2.5.3). */}
            <span className="sr-only"> ({o.name})</span>
          </button>
        </span>
      ))}
    </div>
  );
}
