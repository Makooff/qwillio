/**
 * L'entrée du prérendu (`scripts/prerender.mjs`), jamais chargée par le site.
 * Elle monte la VRAIE application à une adresse donnée.
 */
import { createRoot } from 'react-dom/client';
import App from './App';
import { useAuthStore } from './stores/authStore';
import { useLang } from './stores/langStore';
import { splitLocale } from './lib/locale-routing';

export { PRERENDER_PATHS } from './lib/public-paths';
export { localizedPath, splitLocale } from './lib/locale-routing';

export async function mountPage(url: string, container: HTMLElement): Promise<() => void> {
  /* Visiteur anonyme: sinon l'accueil attend une réponse du serveur. */
  useAuthStore.setState({ user: null, isLoading: false, checkAuth: async () => {} });
  useLang.setState({ lang: splitLocale(url).locale ?? 'en' });
  const root = createRoot(container);
  root.render(<App />);
  return () => root.unmount();
}
