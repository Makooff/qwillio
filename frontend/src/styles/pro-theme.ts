/**
 * Qwillio Design Tokens — Signal Dark v3
 * OKLCH. Indigo-tinted dark base — logo Q-circle primary.
 * Accent: neutre clair (le mauve est retiré des tableaux de bord, demande utilisateur)
 * Secondaire: gris clair, sans teinte
 * Skills: taste-skill, emil-design-eng, impeccable
 */

export const pro = {
  // ── Backgrounds — exact hex to match the reference screen ───────────────────
  bg:       '#0a0a0a',
  panel:    '#111111',   // la carte: blanc 3 % sur le fond, rendu opaque
  panelHi:  '#1A1A1A',   // tuile ou champ posé dans une carte

  // ── Borders ──────────────────────────────────────────────────────────────
  border:   'rgba(255,255,255,0.07)',
  borderHi: 'rgba(255,255,255,0.12)',

  // ── Text ─────────────────────────────────────────────────────────────────
  text:    '#F5F5F7',
  textSec: '#A1A1A8',
  /* 62 % et pas 42 % : le tertiaire tombait à 2,2:1 sur le fond, sous le
     seuil AA (4,5:1). Il portait pourtant les dates, les villes, les sous-titres
     des lignes, illisibles au soleil sur un téléphone. 5,3:1 sur #1A1A1A. */
  textTer: '#8E8E93',

  // ── Accent — neutre clair (PRIMARY), plus de mauve ──────────────────────────────────────
  accent:     '#F5F5F7',
  accentHi:   '#F5F5F7',
  accentDim:  'rgba(255,255,255,0.12)',
  accentGlow: 'rgba(255,255,255,0.12)',
  accentGrad: '#F5F5F7',
  accentMid:  'rgba(255,255,255,0.12)',
  accentBrd:  'rgba(255,255,255,0.12)',

  // ── Violet — logo W-circle (secondary) ───────────────────────────────────
  violet:     'oklch(85% 0 0)',
  violetDim:  'oklch(85% 0 0 / 0.12)',
  violetGlow: 'oklch(85% 0 0 / 0.20)',

  // ── Status ───────────────────────────────────────────────────────────────
  /* En hexadécimal: `${pro.ok}1a` (pastilles) n'a de sens que là, un oklch
     suivi de deux chiffres est ignoré et la pastille perdait son fond. */
  ok:   '#22C55E',
  warn: '#F59E0B',
  bad:  '#EF4444',
  info: '#38BDF8',

  // ── Status glows ─────────────────────────────────────────────────────────
  okGlow:   'oklch(72% 0.18 145 / 0.22)',
  warnGlow: 'oklch(78% 0.18 75 / 0.22)',
  badGlow:  'oklch(65% 0.22 25 / 0.22)',
  infoGlow: 'oklch(70% 0.18 240 / 0.20)',
} as const;

export const proShadow = {
  card:  'none',
  float: '0 12px 32px oklch(0% 0 0 / 0.55), 0 0 0 1px oklch(100% 0 0 / 0.05)',
  glow:  '0 0 0 1px rgba(255,255,255,0.12)',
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
  color:      '#0A0A0A',
  boxShadow:  proShadow.btn,
} as const;

export const proGhostBtn = {
  background: 'transparent',
  color:      pro.text,
  border:     `1px solid ${pro.border}`,
} as const;
