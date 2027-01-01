/** Le vocabulaire d'un appel de vente : ce qu'il a donné, pourquoi, et ce qu'on y a appris. */

export const OUTCOMES = [
  'no_answer', 'voicemail', 'callback', 'refused', 'interested', 'meeting', 'wrong_number', 'do_not_call',
] as const;
export type Outcome = typeof OUTCOMES[number];

export const OBJECTIONS = [
  'already_handled', 'anti_ai', 'too_expensive', 'no_time', 'not_interested', 'other',
] as const;
export type Objection = typeof OBJECTIONS[number];

/** Quelqu'un a décroché et a parlé. Tout le reste est un appel dans le vide. */
export const REACHED = new Set<Outcome>(['callback', 'refused', 'interested', 'meeting', 'do_not_call']);

export const isOutcome = (v: unknown): v is Outcome => typeof v === 'string' && (OUTCOMES as readonly string[]).includes(v);
export const isObjection = (v: unknown): v is Objection => typeof v === 'string' && (OBJECTIONS as readonly string[]).includes(v);

/**
 * De quoi parlent leurs questions. Une liste fermée : sans elle, « c'est
 * combien ? » et « ça coûte cher ? » feraient deux questions posées une fois,
 * au lieu d'une question posée deux fois.
 */
export const QUESTION_THEMES = {
  price: 'le prix, les forfaits, le coût à la minute',
  commitment: 'la durée, l’engagement, comment arrêter, l’essai',
  setup: 'l’installation, le temps que ça prend, qui s’en occupe',
  own_number: 'garder son numéro, le renvoi d’appel, son opérateur',
  robot: 'si c’est un robot, si ça s’entend, ce que les clients vont penser',
  mistakes: 'les erreurs, ce qui se passe quand elle ne comprend pas ou ne sait pas',
  languages: 'les langues, les accents',
  calendar: 'l’agenda, la prise de rendez-vous, son logiciel de rendez-vous',
  urgent: 'les urgences, le transfert, parler à un humain',
  privacy: 'les données, le RGPD, l’enregistrement',
  company: 'qui est Qwillio, depuis quand, les références, d’autres clients',
  proof: 'voir une démonstration, l’entendre, un exemple',
  other: 'tout autre sujet',
} as const;
export type QuestionTheme = keyof typeof QUESTION_THEMES;
export const isTheme = (v: unknown): v is QuestionTheme => typeof v === 'string' && Object.hasOwn(QUESTION_THEMES, v);

export const INTERESTS = ['cold', 'warm', 'hot'] as const;
export type Interest = typeof INTERESTS[number];

/** Comment la saisie est arrivée : au clavier, racontée après l'appel, ou l'appel lui-même. */
export const SOURCES = ['typed', 'dictated', 'recorded'] as const;
export type CallSource = typeof SOURCES[number];
export const isSource = (v: unknown): v is CallSource => typeof v === 'string' && (SOURCES as readonly string[]).includes(v);

export interface CallInsights {
  questions: Array<{ theme: QuestionTheme; text: string }>;
  /** Ce qui l'a freiné, dans ses mots. */
  brakes: string[];
  interest: Interest | null;
  /** Une phrase prête à dire la prochaine fois, quand une question est restée sans bonne réponse. */
  better: string | null;
}

export const line = (v: unknown, max: number): string | null => {
  const text = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  return text ? text.slice(0, max) : null;
};

/** Ce qu'un modèle ou un navigateur a rendu, ramené à la forme qu'on garde. `null` : rien d'utile. */
export function sanitizeInsights(raw: unknown): CallInsights | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const questions = (Array.isArray(r.questions) ? r.questions : []).slice(0, 8).flatMap(q => {
    const item = (q && typeof q === 'object' ? q : {}) as Record<string, unknown>;
    const text = line(item.text, 200);
    return text ? [{ theme: isTheme(item.theme) ? item.theme : 'other' as const, text }] : [];
  });
  const brakes = (Array.isArray(r.brakes) ? r.brakes : []).slice(0, 4).flatMap(b => line(b, 200) ?? []);
  const interest = (INTERESTS as readonly unknown[]).includes(r.interest) ? r.interest as Interest : null;
  const better = line(r.better, 400);
  return questions.length || brakes.length || interest || better ? { questions, brakes, interest, better } : null;
}
