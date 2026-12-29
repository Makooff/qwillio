/**
 * La pub de 65 s dans le rendu fluide (src/shorts/fluid.tsx) : les mêmes heures que
 * sa frise d'origine (./timeline.ts), à la milliseconde, parce que l'image se pose
 * sur la bande son déjà mixée. Seul ce qu'on voit change.
 */
import type { Timeline, TScene } from '../shorts/Short';
import type { Palette } from '../motion/kit';
import voices from './voices';
import { DURATION, T, type Clip, type VLine } from './timeline';

const say = (l: VLine) => ({ ...voices.lines[l.id], at: l.at, out: l.out });
const line = (c: Clip, until: number) => ({ who: 'agent' as const, ...voices.clips[c.id], at: c.at, end: c.end, until });
const scene = (at: number, out: number, visual: any, more: Partial<TScene> = {}): TScene => ({ at, out, visual, tlines: [], card: at + 0.35, ...more }) as TScene;

const scenes: [TScene, Palette][] = [
  [scene(T.hook.at, T.hook.out, { kind: 'orb' }, { tsay: say(T.v1) }), 'light'],
  [scene(T.known.at, T.known.answer, { kind: 'ring', time: '18:47', name: 'Thomas Leroy', initials: 'TL' }, { ring: T.known.ring, tsay: say(T.v2) }), 'dark'],
  [scene(T.known.answer, T.known.out, { kind: 'orb', chip: { initials: 'TL', name: 'Thomas Leroy', sub: 'Client connu · rendez-vous jeudi 10:00', badge: 'reconnu' } }, { tlines: [line(T.k1, T.known.out)] as TScene['tlines'] }), 'light'],
  [scene(T.agenda.at, T.agenda.out, { kind: 'x', scene: 'calendar', opts: { title: 'Semaine du 9 novembre', days: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'],
    events: [{ d: 0, h: 9, txt: 'M. Laurent', at: 0 }, { d: 1, h: 11, txt: 'Mme Aerts', at: 0 }, { d: 4, h: 10, txt: 'M. Peeters', at: 0 }, { d: 3, h: 10, txt: 'Thomas Leroy', at: 1.3 }, { d: 2, h: 8, txt: 'Julie Martin', at: 1.7 }],
    pop: { at: 1.7, title: 'Nouveau rendez-vous', desc: 'Julie Martin · mercredi 8:00', y: 1330 } } }, { tsay: say(T.v3) }), 'brand'],
  [scene(T.langs.at, T.langs.out, { kind: 'langs' }, { tsay: say(T.v4), tlines: [line(T.k3, T.k4.at - 0.05), line(T.k4, T.langs.out)] as TScene['tlines'] }), 'light'],
  [scene(T.urgent.at, T.urgent.out, { kind: 'ring', time: '21:05', name: 'Qwillio · urgence', initials: 'Q', sub: 'Mme Dubois · fuite d’eau' }, { ring: T.urgent.ring, tsay: say(T.v5) }), 'red'],
  [scene(T.message.at, T.message.out, { kind: 'message' }, { card: T.message.at + 0.4, tsay: say(T.v6) }), 'brand'],
  [scene(T.learn.at, T.learn.out, { kind: 'learn', question: 'Vous avez un parking ?', answer: 'Oui, gratuit après 19 h, juste en face.' }, { typed: T.learn.typed, learned: T.learn.learned, card: T.learn.at + 0.2, tsay: say(T.v7) }), 'dark'],
  [scene(T.clone.at, T.clone.out, { kind: 'clone' }, { card: T.clone.at + 0.35, learned: T.clone.ready, tsay: say(T.v9) }), 'brand'],
  [scene(T.tech.at, T.tech.out, { kind: 'engines' }, { card: T.tech.at + 0.5, tsay: say(T.v10) }), 'dark'],
];

export const AD: Timeline & { pal: Palette[] } = {
  id: 'fr-pub4', lang: 'fr', music: 60, scenes: scenes.map(([s]) => s), pal: scenes.map(([, p]) => p),
  end: { at: T.end.at, formed: T.end.formed, jingle: T.end.jingle, say: say(T.v8) },
  duration: DURATION,
};
