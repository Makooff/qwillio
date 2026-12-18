import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { prefersReducedMotion } from './reducedMotion';

gsap.registerPlugin(ScrollTrigger, SplitText);

/* Révélation de titre au scroll via GSAP SplitText: les mots montent depuis
   un masque de ligne (yPercent 110 -> 0), la signature des sites référence.
   Le découpage attend document.fonts.ready (sinon les lignes se calculent
   sur la mauvaise fonte), respecte les éléments imbriqués (un élément
   imbriqué reste une unité), et se révert proprement au démontage. Statique si
   reduced-motion. API inchangée: children, delay, stagger, className. */

interface TextRevealProps {
  children: ReactNode;
  /* Décalage avant le premier mot, pour enchaîner avec un eyebrow */
  delay?: number;
  stagger?: number;
  className?: string;
}

export default function TextReveal({
  children,
  delay = 0,
  stagger = 0.04,
  className = '',
}: TextRevealProps) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;

    let split: SplitText | null = null;
    let cancelled = false;
    const ctx = gsap.context(() => {
      document.fonts.ready.then(() => {
        if (cancelled || !ref.current) return;
        split = SplitText.create(ref.current, {
          type: 'lines,words',
          mask: 'lines',
          linesClass: 'q2-split-line',
        });
        gsap.from(split.words, {
          yPercent: 110,
          duration: 0.7,
          ease: 'expo.out',
          stagger,
          delay,
          scrollTrigger: { trigger: el, start: 'top 85%', once: true },
        });
      });
    }, el);

    return () => {
      cancelled = true;
      split?.revert();
      ctx.revert();
    };
  }, [delay, stagger]);

  /* Deux copies du titre : une pour les lecteurs d'écran, une pour l'œil.
     SplitText pose `aria-label` sur l'élément qu'il découpe, or un `<span>`
     sans rôle n'a pas le droit d'en porter (relevé axe, 30 occurrences sur
     l'accueil) : le titre était lu de travers ou pas du tout. La copie
     animée est donc masquée aux technologies d'assistance, et la copie
     `sr-only` porte le texte, intact, dans le flux du titre. */
  return (
    <>
      <span className="sr-only">{children}</span>
      <span ref={ref} aria-hidden="true" className={className} style={{ display: 'block' }}>
        {children}
      </span>
    </>
  );
}
