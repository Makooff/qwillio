/**
 * Les pièces du portail, en un seul endroit.
 *
 * Relevées sur Compte, Vue d'ensemble et Rendez-vous, qui font référence
 * (21/12/2026): un seul fond (`portal-bg`), une carte (rayon 16, blanc 3 %,
 * filet 7 %), des rangées séparées par ce même filet, des champs au rayon 12
 * et des boutons en pilule. Une carte n'en contient jamais une autre: à
 * l'intérieur, on sépare par un filet, sinon chaque niveau ajoute un gris.
 */
export const cardCls = 'rounded-2xl border border-portal-line bg-portal-card overflow-hidden';

export const groupLabelCls = 'text-[12px] font-medium text-portal-sec';

export const rowTitleCls = 'text-[13px] font-medium text-portal-ink';

export const hintCls = 'text-[12px] leading-relaxed text-portal-sec';

export const inputCls =
  'w-full px-3.5 py-2.5 text-[13px] rounded-xl border border-portal-line bg-portal-field text-portal-ink placeholder:text-portal-ter focus:outline-none focus:border-portal-focus transition-colors disabled:opacity-50';

export const selectCls =
  'px-3.5 py-2.5 text-[13px] rounded-full border border-portal-line bg-portal-field text-portal-ink focus:outline-none focus:border-portal-focus transition-colors disabled:opacity-50';

const btn = 'inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[12.5px] font-medium transition-colors active:scale-[0.97] disabled:opacity-40';

export const primaryBtnCls = `${btn} bg-portal-ink text-portal-bg hover:bg-white`;

export const ghostBtnCls = `${btn} border border-portal-line text-portal-ink hover:bg-portal-field`;
