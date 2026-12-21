import { AlertTriangle, RefreshCw } from '../icons';
import { t } from '../../styles/admin-theme';

/**
 * Ce qui s'affiche à la place d'une page qui a planté, DANS le tableau de bord.
 *
 * Avant, une seule page en erreur emportait toute l'application : écran blanc,
 * message en anglais, plus de menu. Ici le menu et la barre du bas restent, la
 * page dit en français ce qui se passe, et l'on peut réessayer ou partir
 * ailleurs sans recharger.
 */
export default function PageError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="max-w-[460px] mx-auto mt-10 md:mt-20 rounded-2xl p-6 text-center"
         style={{ background: t.panelSolid, border: `1px solid ${t.border}` }}>
      <div className="w-11 h-11 rounded-full grid place-items-center mx-auto mb-4"
           style={{ background: 'rgba(239,68,68,0.10)' }}>
        <AlertTriangle size={20} style={{ color: 'oklch(70% 0.19 25)' }} />
      </div>
      <h1 className="text-[17px] font-semibold" style={{ color: t.text }}>Cette page n’a pas pu s’afficher</h1>
      <p className="text-[13.5px] leading-relaxed mt-2" style={{ color: t.textSec }}>
        Le reste du tableau de bord fonctionne. Réessayez, ou passez par le menu. Si ça se reproduit, écrivez à support@qwillio.com.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-5 inline-flex items-center justify-center gap-2 h-11 px-5 text-[13.5px] font-medium transition-[transform,opacity] duration-150 ease-out active:scale-[0.97]"
        style={{ background: t.accentGrad, color: '#0A0A0A' }}
      >
        <RefreshCw size={14} /> Réessayer
      </button>
    </div>
  );
}
