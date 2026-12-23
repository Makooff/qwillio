import { Link } from 'react-router-dom';
import { Lock } from '../icons';

/**
 * Ce qu'un forfait supérieur ouvre, dit à la place de l'interrupteur.
 * Un interrupteur qui s'allume sans effet serait un mensonge; un refus sans
 * suite, un cul-de-sac. On dit le palier et où le prendre.
 */
export default function PlanLock({ text, cta }: { text: string; cta: string }) {
  return (
    <div className="px-4 py-4">
      <div className="flex flex-col gap-3 rounded-xl bg-portal-field px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2 text-[13px] text-portal-sec">
          <Lock className="h-4 w-4 shrink-0 text-portal-ter" aria-hidden="true" />
          <span>{text}</span>
        </p>
        <Link
          to="/dashboard/billing"
          className="inline-flex h-9 shrink-0 items-center justify-center rounded-full bg-portal-raise px-4 text-[13px] text-portal-ink transition-colors hover:bg-portal-strong active:scale-[0.97]"
        >
          {cta}
        </Link>
      </div>
    </div>
  );
}
