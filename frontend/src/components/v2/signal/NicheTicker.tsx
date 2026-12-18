import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { Lang } from '../../../i18n';
import { pick } from '../../../lib/locale';

/**
 * La rangée de métiers sous le hero. Là où la référence fait défiler des logos
 * de clients, on fait défiler des MÉTIERS : des logos de clients seraient une
 * caution que personne n'a donnée. Cinq cases, trois tours, et chaque case
 * change avec un léger décalage sur sa voisine, de gauche à droite.
 */

const GROUPS: Record<Lang, string[][]> = {
  fr: [
    ['Plombiers', 'Kinés', 'Restaurants', 'Garages', 'Fiduciaires'],
    ['Dentistes', 'Coiffeurs', 'Électriciens', 'Avocats', 'Vétérinaires'],
    ['Instituts de beauté', 'Agences immo', 'Médecins', 'Hôtels', 'Boulangeries'],
  ],
  en: [
    ['Plumbers', 'Physios', 'Restaurants', 'Garages', 'Accountants'],
    ['Dentists', 'Hair salons', 'Electricians', 'Law firms', 'Vets'],
    ['Beauty salons', 'Estate agents', 'Doctors', 'Hotels', 'Bakeries'],
  ],
  nl: [
    ['Loodgieters', 'Kinesisten', 'Restaurants', 'Garages', 'Boekhouders'],
    ['Tandartsen', 'Kappers', 'Elektriciens', 'Advocaten', 'Dierenartsen'],
    ['Schoonheidssalons', 'Immokantoren', 'Artsen', 'Hotels', 'Bakkerijen'],
  ],
};

const EASE = [0.16, 1, 0.3, 1] as const;
const HOLD_MS = 3200;

export default function NicheTicker({ lang }: { lang: Lang }) {
  const groups = GROUPS[lang];
  const reduce = useReducedMotion();
  const [g, setG] = useState(0);

  useEffect(() => {
    if (reduce) return;
    const id = setInterval(() => setG((n) => (n + 1) % groups.length), HOLD_MS);
    return () => clearInterval(id);
  }, [reduce, groups.length]);

  return (
    <div>
      {/* posée sur le bas marine du ciel, sombre dans les DEUX thèmes : le texte reste
          clair quel que soit le thème (en encre, il disparaissait en mode clair) */}
      <p className="text-center text-sm text-white/75">
        {pick(lang, 'Pensée pour tous les métiers qui décrochent', 'Built for every business that picks up the phone', 'Gemaakt voor elk bedrijf dat de telefoon opneemt')}
      </p>
      {/* la liste complète pour un lecteur d'écran, pas trois tours animés */}
      <p className="sr-only">{groups.flat().join(', ')}</p>
      <ul aria-hidden="true" className="mt-8 grid grid-cols-2 gap-y-6 lg:grid-cols-5">
        {groups[g].map((_, slot) => (
          <li key={slot} className={`relative h-8 ${slot > 3 ? 'hidden lg:block' : ''}`}>
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span
                key={`${g}-${slot}`}
                className="absolute inset-0 flex items-center justify-center whitespace-nowrap text-[clamp(1.05rem,1.6vw,1.4rem)] font-semibold tracking-[-0.02em] text-white/90"
                initial={{ opacity: 0, y: 10, filter: 'blur(6px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.6, ease: EASE, delay: slot * 0.07 + 0.12 } }}
                exit={{ opacity: 0, y: -8, filter: 'blur(6px)', transition: { duration: 0.35, ease: EASE, delay: slot * 0.07 } }}
              >
                {groups[g][slot]}
              </motion.span>
            </AnimatePresence>
          </li>
        ))}
      </ul>
    </div>
  );
}
