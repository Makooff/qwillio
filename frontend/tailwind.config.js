/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        /* PORTAIL CLIENT: trois gris de texte et un fond, rien d'autre
           (retour du propriétaire, 21/12). Les surfaces et les bords restent
           des blancs translucides (white/[0.03], [0.06], [0.08]) posés sur
           `portal-bg`, ce qui les garde neutres. Toute nouvelle page du
           portail lit ces jetons, jamais un hex écrit à la main. */
        portal: {
          // La valeur exacte de la page (`admin-theme.ts`): à un point près, une
          // fenêtre posée dessus ne tombait pas sur le même noir.
          bg: '#0A0A0A',
          ink: '#F5F5F7',
          sec: '#A1A1A8',
          ter: '#8E8E93',
          // Une carte du tableau de bord (blanc 3 % sur portal-bg) rendue
          // opaque, pour les fenêtres posées au-dessus de la page.
          panel: '#111111',
          // Le thème du portail tient en QUATRE fonds et TROIS traits,
          // tous des blancs posés sur portal-bg. Aucune autre nuance:
          // une carte, un champ, un survol et un état fort, c'est tout.
          card: 'rgb(255 255 255 / 0.03)',
          field: 'rgb(255 255 255 / 0.05)',
          raise: 'rgb(255 255 255 / 0.08)',
          strong: 'rgb(255 255 255 / 0.12)',
          line: 'rgb(255 255 255 / 0.07)',
          'line-strong': 'rgb(255 255 255 / 0.12)',
          focus: 'rgb(255 255 255 / 0.2)',
        },
        // Qwillio brand — #7a5fff primary, #7349fe deep, #cd6afb violet
        primary: {
          50: '#f4f0ff',
          100: '#e9e2ff',
          200: '#d3c6ff',
          300: '#b9a8ff',
          400: '#9d8bff',
          500: '#7a5fff',
          600: '#7349fe',
          700: '#5b2ee0',
          800: '#4720b0',
          900: '#2e1478',
        },
        violet: {
          300: '#e7bafd',
          400: '#dd93fc',
          500: '#cd6afb',
          600: '#b845f0',
          700: '#9526dd',
        },
        // Design V2 « Papier & Signal » — voir DA/v2-direction.md.
        // Clair: ElevenLabs (DA/references/elevenlabs.md). Drenched: Linear (DA/references/linear.md).
        q2: {
          // Surfaces et textes: pilotés par les variables de v2.css pour que le
          // thème sombre bascule d'un seul endroit. `<alpha-value>` préserve les
          // modificateurs d'opacité (bg-q2-plate/50), que `var(--x)` seul
          // casserait.
          canvas: 'rgb(var(--q2-canvas) / <alpha-value>)',
          band: 'rgb(var(--q2-band) / <alpha-value>)',
          plate: 'rgb(var(--q2-plate) / <alpha-value>)',
          'card-line': 'rgb(var(--q2-card-line) / <alpha-value>)',
          ink: 'rgb(var(--q2-ink) / <alpha-value>)',
          graphite: 'rgb(var(--q2-graphite) / <alpha-value>)',
          body: 'rgb(var(--q2-body) / <alpha-value>)',
          faint: 'rgb(var(--q2-faint) / <alpha-value>)',
          // La marque et le registre drenched ne basculent pas: ils sont les
          // mêmes dans les deux thèmes.
          // Le mauve de marque du SITE (rendu le 22/12/2026). Les illustrations
          // prennent `indigo`, le rond de gauche du logo. Jamais dans le portail.
          indigo: '#7A5FFF',
          violet: '#CD6BFB',
          deep: '#7349FE',
          lift: '#B9A8FF',
          // L'anneau de focus: un gris lisible sur la crème (3,2:1) et sur le noir.
          focus: '#8A8A90',
          void: '#0A0A0A',
          carbon: '#111111',
          obsidian: '#1A1A1A',
          'graphite-d': '#1B1B1B',
          'smoke-d': '#383B3F',
          mist: '#D0D6E0',
          fog: '#8A8F98',
        },
      },
      fontFamily: {
        outfit: ['Outfit', 'Outfit Fallback', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  /* Les variantes de conteneur (`@lg:`, `@xl:`), utilisées par le carrousel
     `components/ui/carousel-squeeze`. En Tailwind 3 elles n'existent pas sans
     ce greffon: les classes seraient purement et simplement ABSENTES du CSS
     produit, sans la moindre erreur, et la mise en page ne changerait jamais.
     Les unités `cqi` employées en style en ligne, elles, sont natives et n'ont
     jamais eu besoin de lui. */
  plugins: [require('@tailwindcss/container-queries')],
};
