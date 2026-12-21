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
  panel:      '#111111',   // la carte (blanc 3 % sur le fond, opaque)
  panelSolid: '#111111',
  panelHover: '#1A1A1A',
  elevated:   '#111111',   // sidebar
  inset:      '#111111',   // shell frame — shows through the content's rounded top-left corner (sidebar-side curve)

  // ── Borders ──────────────────────────────────────────────────────────────
  border:      'rgba(255,255,255,0.07)',
  borderHi:    'rgba(255,255,255,0.12)',
  borderFocus: 'rgba(245,245,247,0.50)',

  // ── Text ─────────────────────────────────────────────────────────────────
  text:     '#F5F5F7',
  textSec:  '#A1A1A8',
  /* 60 % et pas 42 % : sous le seuil AA (voir pro-theme). */
  textTer:  '#8E8E93',
  textMuted:'oklch(28% 0 0)',

  // ── Brand — neutre clair, plus de mauve (demande utilisateur) ─────────────────────────────────────────────
  brand:  '#F5F5F7',
  brandHi:'#F5F5F7',
  violet: 'oklch(85% 0 0)',
  live:   '#22C55E',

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
  success: '#22C55E',
  warning: '#F59E0B',
  danger:  '#EF4444',
  info:    '#38BDF8',

  // ── Radius ───────────────────────────────────────────────────────────────
  r:    '16px',
  rSm:  '12px',
  rFull:'9999px',

  // ── Blur ─────────────────────────────────────────────────────────────────
  blur:   'blur(40px)',
  blurSm: 'blur(20px)',
} as const;
