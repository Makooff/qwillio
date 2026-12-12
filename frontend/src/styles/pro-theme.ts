/**
 * Qwillio Design Tokens — Signal Dark v3
 * OKLCH. Indigo-tinted dark base — logo Q-circle primary.
 * Primary: oklch(60.4% 0.213 285.5)  ≈ #7A5FFF (logo indigo)
 * Violet:  oklch(70.5% 0.213 316)  ≈ #CD6AFB (logo violet)
 * Skills: taste-skill, emil-design-eng, impeccable
 */

export const pro = {
  // ── Backgrounds — exact hex to match the reference screen ───────────────────
  bg:       '#0a0a0a',
  panel:    '#0a0a0a',
  panelHi:  '#161616',

  // ── Borders ──────────────────────────────────────────────────────────────
  border:   'oklch(24% 0 0 / 0.55)',
  borderHi: 'oklch(32% 0 0 / 0.70)',

  // ── Text ─────────────────────────────────────────────────────────────────
  text:    'oklch(95% 0 0)',
  textSec: 'oklch(72% 0 0)',
  /* 62 % et pas 42 % : le tertiaire tombait à 2,2:1 sur le fond, sous le
     seuil AA (4,5:1). Il portait pourtant les dates, les villes, les sous-titres
     des lignes, illisibles au soleil sur un téléphone. 4,9:1 sur #161616. */
  textTer: 'oklch(62% 0 0)',

  // ── Accent — mauve #7349fe (PRIMARY) ──────────────────────────────────────
  accent:     '#7349fe',
  accentHi:   '#8a6fff',
  accentDim:  'rgba(115,73,254,0.14)',
  accentGlow: 'rgba(115,73,254,0.18)',
  accentGrad: '#7349fe',
  accentMid:  'rgba(115,73,254,0.12)',
  accentBrd:  'rgba(115,73,254,0.42)',

  // ── Violet — logo W-circle (secondary) ───────────────────────────────────
  violet:     'oklch(70.5% 0.213 316)',
  violetDim:  'oklch(70.5% 0.213 316 / 0.12)',
  violetGlow: 'oklch(70.5% 0.213 316 / 0.20)',

  // ── Status ───────────────────────────────────────────────────────────────
  ok:   'oklch(72% 0.18 145)',
  warn: 'oklch(78% 0.18 75)',
  bad:  'oklch(65% 0.22 25)',
  info: 'oklch(70% 0.18 240)',

  // ── Status glows ─────────────────────────────────────────────────────────
  okGlow:   'oklch(72% 0.18 145 / 0.22)',
  warnGlow: 'oklch(78% 0.18 75 / 0.22)',
  badGlow:  'oklch(65% 0.22 25 / 0.22)',
  infoGlow: 'oklch(70% 0.18 240 / 0.20)',
} as const;

export const proShadow = {
  card:  '0 1px 2px oklch(0% 0 0 / 0.40), 0 0 0 1px oklch(100% 0 0 / 0.03)',
  float: '0 12px 32px oklch(0% 0 0 / 0.55), 0 0 0 1px oklch(100% 0 0 / 0.05)',
  glow:  '0 0 0 1px rgba(115,73,254,0.30)',
  btn:   'none',
} as const;

export const proCard = {
  background:   pro.panel,
  border:       `1px solid ${pro.border}`,
  borderRadius: 16,
  boxShadow:    proShadow.card,
} as const;

export const proPrimaryBtn = {
  background: pro.accentGrad,
  color:      'oklch(98% 0 0)',
  boxShadow:  proShadow.btn,
} as const;

export const proGhostBtn = {
  background: 'oklch(100% 0 0 / 0.03)',
  color:      pro.text,
  border:     `1px solid ${pro.border}`,
} as const;
