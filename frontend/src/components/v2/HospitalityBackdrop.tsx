import { useCallback, useEffect, useState } from 'react';
import { prefersReducedMotion } from './motion/reducedMotion';

/** Licensed illustrative sector footage (Mixkit Free License), not customer
 * endorsements. Six trades rotate, alternating care, trade and food so two
 * neighbouring clips never look alike; parents keep their contrast
 * treatments. Only the active clip has a source; each clip plays once and the
 * playlist wraps around. Sources: public/marketing/SECTOR-VIDEO-SOURCES.md. */
export const CLIPS = [
  {
    src: '/marketing/service-cafe.mp4',
    src720: '/marketing/service-cafe-720.mp4',
    poster: '/marketing/service-cafe.webp',
    srcSet: '/marketing/service-cafe-828.webp 828w, /marketing/service-cafe-1280.webp 1280w, /marketing/service-cafe.webp 1920w',
  },
  { src: '/marketing/sector-dentist.mp4', src720: '/marketing/sector-dentist-720.mp4', poster: '/marketing/sector-dentist.webp' },
  { src: '/marketing/sector-salon.mp4', src720: '/marketing/sector-salon-720.mp4', poster: '/marketing/sector-salon.webp' },
  { src: '/marketing/sector-garage.mp4', src720: '/marketing/sector-garage-720.mp4', poster: '/marketing/sector-garage.webp' },
  { src: '/marketing/sector-bakery.mp4', src720: '/marketing/sector-bakery-720.mp4', poster: '/marketing/sector-bakery.webp' },
  { src: '/marketing/sector-clinic.mp4', src720: '/marketing/sector-clinic-720.mp4', poster: '/marketing/sector-clinic.webp' },
] as const;
const MAX_ERRORS = CLIPS.length + 1;

type NetInfo = { saveData?: boolean; effectiveType?: string };
export function isLeanConnection(): boolean {
  if (typeof navigator === 'undefined') return false;
  const c = (navigator as Navigator & { connection?: NetInfo }).connection;
  if (!c) return false;
  return c.saveData === true || ['slow-2g', '2g', '3g'].includes(c.effectiveType ?? '');
}

export default function HospitalityBackdrop({ dark = false }: { dark?: boolean }) {
  const [reduced, setReduced] = useState(prefersReducedMotion);
  /* Les clips pesent 0,8 a 5 Mo. Sur une connexion lente ou en mode
     economie de donnees, le poster suffit: la video n'ajoute que du decor. */
  const [lean] = useState(isLeanConnection);
  /* plein écran sur un ordinateur, la 720p se voyait floue et tramée : la
     1080p (CRF 21) va aux écrans larges, une 720p plus légère aux téléphones,
     où la vidéo est de toute façon petite et derrière un voile */
  const [wide] = useState(() => typeof window === 'undefined' || !window.matchMedia
    || window.matchMedia('(min-width: 1024px)').matches);
  const [index, setIndex] = useState(0);
  const [errorCount, setErrorCount] = useState(0);
  const failed = errorCount >= MAX_ERRORS;
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!media) return;
    const change = () => setReduced(media.matches);
    media.addEventListener?.('change', change);
    return () => media.removeEventListener?.('change', change);
  }, []);
  const advance = useCallback(() => setIndex(i => (i + 1) % CLIPS.length), []);

  const onError = useCallback(() => {
    setErrorCount(c => c + 1);
    advance();
  }, [advance]);

  const clip = CLIPS[index];
  return (
    <>
      <div
        aria-hidden="true"
        data-hospitality-backdrop
        data-nav-dark={dark ? '' : undefined}
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{ maskImage: 'linear-gradient(to bottom, #000 0%, #000 78%, transparent 100%)', WebkitMaskImage: 'linear-gradient(to bottom, #000 0%, #000 78%, transparent 100%)' }}
      >
        <img
          src={clip.poster}
          /* Le poster est l'image LCP de l'accueil. En 1920 px pour tous, un
             telephone payait 105 ko pour un fond masque; il prend 21 ou 36 ko. */
          srcSet={'srcSet' in clip ? clip.srcSet : undefined}
          sizes="100vw"
          alt=""
          width={1920}
          height={1080}
          fetchPriority="high"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover object-[60%_center]" />
        {!reduced && !lean && !failed && (
          <video
            key={clip.src}
            autoPlay
            muted
            playsInline
            preload="metadata"
            /* Pas de `poster`: l'<img> juste dessous le montre deja, et en
               taille adaptee. L'attribut retelechargeait le 1920 px a cote. */
            onEnded={advance}
            onError={onError}
            className="absolute inset-0 h-full w-full object-cover object-[60%_center]"
          >
            <source src={wide ? clip.src : clip.src720} type="video/mp4" />
          </video>
        )}
      </div>

    </>
  );
}
