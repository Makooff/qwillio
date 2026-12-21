/**
 * Qwillio Admin — Signal Dark v3
 * OKLCH. Indigo-tinted dark base — logo Q-circle primary.
 * Accent: neutre clair (le mauve est retiré des tableaux de bord, demande utilisateur)
 * Secondaire: gris clair, sans teinte
 *
 * Usage: import { t } from '../styles/admin-theme';
 */

export const t = {
  // ── Backgrounds — exact hex to match the reference screen ───────────────────
  bg:         '#0a0a0a',   // app background ("le fond")
  panel:      '#0a0a0a',   // content surface
  panelSolid: '#0a0a0a',
  panelHover: '#1a1a1a',
  elevated:   '#111111',   // sidebar
  inset:      '#111111',   // shell frame — shows through the content's rounded top-left corner (sidebar-side curve)

  // ── Borders ──────────────────────────────────────────────────────────────
  border:      'oklch(24% 0 0 / 0.55)',
  borderHi:    'oklch(32% 0 0 / 0.70)',
  borderFocus: 'rgba(245,245,247,0.50)',

  // ── Text ─────────────────────────────────────────────────────────────────
  text:     'oklch(95% 0 0)',
  textSec:  'oklch(72% 0 0)',
  /* 60 % et pas 42 % : sous le seuil AA (voir pro-theme). */
  textTer:  'oklch(60% 0 0)',
  textMuted:'oklch(28% 0 0)',

  // ── Brand — neutre clair, plus de mauve (demande utilisateur) ─────────────────────────────────────────────
  brand:  '#F5F5F7',
  brandHi:'#F5F5F7',
  violet: 'oklch(85% 0 0)',
  live:   'oklch(72% 0.18 145)',

  // ── Accent system ─────────────────────────────────────────────────────────
  // Vapi-pro: flat, restrained. No gradients, no glow. Indigo carries meaning
  // only on the active item and the primary action — never as ambient decoration.
  accentGrad: '#F5F5F7',
  accentGlow: 'rgba(255,255,255,0.1)',
  accentMid:  'rgba(255,255,255,0.1)',
  accentDim:  'rgba(255,255,255,0.12)',
  accentBrd:  'rgba(255,255,255,0.12)',
  violetGlow: 'oklch(85% 0 0 / 0.20)',
  okGlow:     'oklch(72% 0.18 145 / 0.18)',

  // ── Ambient — disabled (flat surfaces, hairline separation) ───────────────
  mesh: 'none',

  // ── Shadows — subtle. Depth comes from hairline borders, not glow. ────────
  shadow:      '0 1px 2px oklch(0% 0 0 / 0.40), 0 0 0 1px oklch(100% 0 0 / 0.03)',
  shadowFloat: '0 12px 32px oklch(0% 0 0 / 0.55), 0 0 0 1px oklch(100% 0 0 / 0.05)',
  shadowGlow:  '0 0 0 1px rgba(255,255,255,0.12)',

  // ── Status ───────────────────────────────────────────────────────────────
  success: 'oklch(72% 0.18 145)',
  warning: 'oklch(78% 0.18 75)',
  danger:  'oklch(65% 0.22 25)',
  info:    'oklch(70% 0.18 240)',

  // ── Radius ───────────────────────────────────────────────────────────────
  r:    '14px',
  rSm:  '10px',
  rFull:'9999px',

  // ── Blur ─────────────────────────────────────────────────────────────────
  blur:   'blur(40px)',
  blurSm: 'blur(20px)',
} as const;

export const glass = {
  background: t.panel,
  backdropFilter: 'blur(12px)',
  WebkitBackdropFilter: 'blur(12px)',
  border: `1px solid ${t.border}`,
  borderRadius: t.r,
  boxShadow: t.shadow,
} as const;

export const glassHi = {
  ...glass,
  background: t.elevated,
  border: `1px solid ${t.borderHi}`,
  boxShadow: t.shadowFloat,
} as const;

export const inputStyle = {
  background: t.inset,
  border: `1px solid ${t.border}`,
  borderRadius: t.rSm,
  color: t.text,
  fontSize: 13,
  fontFamily: `'Outfit', system-ui, sans-serif`,
} as const;

export const tooltipStyle = {
  background: 'oklch(10% 0 0 / 0.97)',
  backdropFilter: t.blurSm,
  border: `1px solid ${t.borderHi}`,
  borderRadius: 10,
  fontSize: 12,
  color: t.textSec,
  boxShadow: t.shadow,
} as const;

export const cx = {
  h1: 'text-lg font-semibold tracking-tight',
  h2: 'text-[11px] font-semibold uppercase tracking-[0.08em]',
  h3: 'text-[11px] font-medium uppercase tracking-[0.1em]',
  body: 'text-[13px] leading-relaxed',
  caption: 'text-[12px]',
  mono: 'font-mono text-[12px] tabular-nums',

  // Les classes de commandes (boutons) prennent la gélule: la référence est
  // le bouton « Connexion » du menu mobile du site (NavV2, `rounded-full`).
  // Décision utilisateur (2026-10): « tout les bouton et menu deroulant etc:
  // le meme arrondi que le bouton se connecter sur home ».
  btnPrimary: 'px-4 py-2 rounded-full text-[13px] font-medium transition-colors duration-150',
  btnGhost: 'px-3 py-1.5 rounded-full text-[13px] font-medium transition-colors duration-150 hover:bg-white/[0.06]',
  btnIcon: 'p-2 rounded-full transition-colors duration-150 hover:bg-white/[0.05]',

  th: 'px-4 py-3 text-left text-[11px] font-medium uppercase tracking-wider',
  td: 'px-4 py-3 text-[13px]',
  tr: 'border-b border-white/[0.04] hover:bg-white/[0.016] transition-colors pro-table-row',

  pageWrap: 'space-y-5 max-w-[1440px] admin-page',
  cardGrid: 'grid gap-3',
} as const;
