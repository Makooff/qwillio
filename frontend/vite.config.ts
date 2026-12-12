/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

function escapeNonAscii() {
  return {
    name: 'escape-non-ascii',
    generateBundle(_: any, bundle: any) {
      for (const chunk of Object.values(bundle) as any[]) {
        if (chunk.type === 'chunk' && typeof chunk.code === 'string') {
          chunk.code = chunk.code.replace(/[^\x00-\x7F]/g, (c: string) => {
            const cp = c.codePointAt(0)!;
            return cp > 0xffff
              ? `\\u{${cp.toString(16)}}`
              : `\\u${cp.toString(16).padStart(4, '0')}`;
          });
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.{ts,tsx}'],
    /* Installe `localStorage`, que jsdom ne fournit pas ici. Voir l'en-tete du
       fichier: cinq tests de langue echouaient pour cette seule raison. */
    setupFiles: ['./src/test-setup.ts'],
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
  build: {
    chunkSizeWarningLimit: 500,
    rollupOptions: {
      plugins: [escapeNonAscii()],
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/') || id.includes('node_modules/scheduler/'))
            return 'vendor-react';
          if (id.includes('node_modules/react-router') || id.includes('node_modules/@remix-run/'))
            return 'vendor-router';
          /* lodash, decimal.js-light, fast-equals, internmap et eventemitter3
             ne sont tires que par recharts: laisses au fourre-tout, ils
             partaient dans `vendor-misc`, donc dans le preload de l'accueil. */
          if (id.includes('node_modules/recharts') || id.includes('node_modules/d3-') || id.includes('node_modules/victory-vendor') || id.includes('node_modules/react-smooth')
            || id.includes('node_modules/lodash') || id.includes('node_modules/decimal.js-light') || id.includes('node_modules/fast-equals')
            || id.includes('node_modules/internmap') || id.includes('node_modules/eventemitter3'))
            return 'vendor-charts';
          if (id.includes('node_modules/@dnd-kit/'))
            return 'vendor-dnd';
          if (id.includes('node_modules/framer-motion/') || id.includes('node_modules/motion-dom/') || id.includes('node_modules/motion-utils/'))
            return 'vendor-motion';
          if (id.includes('node_modules/@react-oauth/') || id.includes('node_modules/oauth'))
            return 'vendor-auth';
          /* La pile d'appel (Vapi + daily-js, sa couche WebRTC) pesait 764 ko
             au fond de `vendor-misc`, et `vendor-misc` est preload depuis
             index.html: tout visiteur de la page d'accueil telechargeait le
             moteur d'appel video AVANT le premier pixel. Elle a son propre
             morceau, tire uniquement par la page qui appelle. */
          if (id.includes('node_modules/@daily-co/') || id.includes('node_modules/@vapi-ai/'))
            return 'vendor-voice';
          /* livekit-client (1,4 Mo de source) est importe a la demande par
             CoreLiveCall, mais le fourre-tout le rangeait dans `vendor-misc`,
             preload depuis index.html: l'import dynamique ne servait a rien et
             chaque visiteur telechargeait le moteur d'appel. Son morceau a lui
             n'est tire qu'au clic sur « appeler ». */
          if (id.includes('node_modules/livekit-client') || id.includes('node_modules/@livekit/'))
            return 'vendor-livekit';
          /* date-fns ne sert qu'a l'admin, charge en lazy. */
          if (id.includes('node_modules/date-fns'))
            return 'vendor-dates';
          /* Meme raison: gsap n'est utilise que par des routes chargees en
             lazy, il n'a rien a faire dans le paquet d'entree. */
          if (id.includes('node_modules/gsap'))
            return 'vendor-gsap';
          /* Sentry est importe a la demande (lib/sentry.ts, apres le premier
             rendu): sans son propre morceau, le fourre-tout le remettait dans
             `vendor-misc`, preload, et l'import dynamique ne servait a rien. */
          if (id.includes('node_modules/@sentry') || id.includes('node_modules/@sentry-internal'))
            return 'vendor-sentry';
          if (id.includes('node_modules/'))
            return 'vendor-misc';
        },
      },
    },
  },
});
