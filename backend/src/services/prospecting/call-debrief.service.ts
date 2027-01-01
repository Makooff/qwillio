import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { PLANS } from '../../config/plans';
import { parseAnalysisDate } from '../../utils/analysis-date';
import { zonedInstant } from '../../utils/zoned-time';
import { chatBody } from '../ai/openai-chat';
import { MAX_RAW_AUDIO_BYTES, transcriptionService } from '../transcription.service';
import { todayIso } from '../voice/clock';
import {
  isObjection, isOutcome, line, OBJECTIONS, OUTCOMES, QUESTION_THEMES, REACHED, sanitizeInsights,
  type CallInsights, type Objection, type Outcome,
} from './call-outcomes';
import { TIMEZONE } from './settings.service';

/**
 * Un appel de vente raconté ou enregistré, rendu en fiche prête à consigner.
 *
 * Le fondateur appelle depuis son propre téléphone : rien ici ne l'écoute.
 * Soit il RACONTE l'appel après coup (sa voix seule), soit il ENREGISTRE depuis
 * un autre appareil, téléphone en haut-parleur, après avoir prévenu la personne.
 *
 * L'audio est transcrit puis oublié : ni l'audio ni le texte entier ne sont
 * écrits en base. Ce qui reste, c'est ce que le fondateur a relu et consigné.
 */

export type DebriefKind = 'dictated' | 'recorded';
export interface DebriefDraft {
  outcome: Outcome | null;
  objection: Objection | null;
  note: string | null;
  callbackAt: string | null;
  meeting: { day: string; time: string | null } | null;
  insights: CallInsights | null;
}
export interface Debrief { transcript: string; draft: DebriefDraft | null }
export class DebriefError extends Error {}

const solo = PLANS.solo;
/** Les seuls faits qu'une phrase proposée a le droit d'affirmer. Les mêmes que le site. */
const FACTS = `Qwillio est une réceptionniste IA au téléphone pour les petits commerces, à Bruxelles.
Elle décroche quand le commerce ne peut pas, jour et nuit, en français, en néerlandais ou en anglais (une langue par ligne). Elle dit toujours qu'elle est une IA.
Elle répond avec ce que le commerce lui a appris, prend les rendez-vous, transfère les urgences vers un humain et résume chaque appel. Quand elle ne sait pas, elle prend le message.
Le commerce garde son numéro : un simple renvoi d'appel, qu'il coupe quand il veut.
${Object.values(PLANS).map(p => `${p.name} : ${p.monthlyPriceEur} € par mois, ${p.includedMinutes} minutes comprises`).join('. ')}.
Pas de frais d'installation. Au mois, résiliable à tout moment. Essai de ${solo.trialDays} jours, carte demandée, rien de prélevé avant la fin.
Données hébergées à Francfort.`;

const list = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `- ${k} : ${v}`).join('\n');

const OUTCOME_MEANING: Record<Outcome, string> = {
  no_answer: 'personne n’a décroché', voicemail: 'répondeur ou messagerie', callback: 'il faut rappeler plus tard',
  refused: 'il a dit non', interested: 'intéressé, sans rendez-vous fixé', meeting: 'un rendez-vous ou une démonstration est FIXÉ, jour convenu',
  wrong_number: 'mauvais numéro', do_not_call: 'il a demandé à ne plus jamais être contacté',
};
const OBJECTION_MEANING: Record<Objection, string> = {
  already_handled: 'quelqu’un gère déjà ses appels', anti_ai: 'ne veut pas d’une IA', too_expensive: 'trop cher',
  no_time: 'pas le temps', not_interested: 'pas intéressé, sans raison donnée', other: 'autre raison',
};

/** Les deux semaines à venir, jour et date côte à côte : le modèle lit « mardi » au lieu de le calculer. */
function comingDays(now: Date): string {
  return Array.from({ length: 14 }, (_, i) => new Date(now.getTime() + i * 86_400_000))
    .map(d => `${new Intl.DateTimeFormat('fr-BE', { weekday: 'long', timeZone: TIMEZONE }).format(d)} ${todayIso(TIMEZONE, d)}`).join(', ');
}

function analysisPrompt(kind: DebriefKind, prospect: { businessName: string; niche: string | null }, now: Date): string {
  return `Tu aides un vendeur à noter un appel de vente. Il propose Qwillio à un commerce : ${prospect.businessName}${prospect.niche ? ` (${prospect.niche})` : ''}.
${kind === 'dictated'
    ? 'Le texte est ce que le vendeur RACONTE après l’appel ou la visite. « Il », « elle », « le patron » désignent le prospect.'
    : 'Le texte est la transcription de l’appel lui-même. Elle ne dit pas qui parle : le vendeur est celui qui présente Qwillio, l’autre est le prospect. Une annonce de messagerie veut dire voicemail.'}
Les jours, à partir d’aujourd’hui : ${comingDays(now)}.
N’écris que ce qui est dans le texte. Ce qui n’y est pas vaut null ou une liste vide.

Réponds en JSON :
{
 "outcome": une de ces valeurs, ou null si le texte ne permet pas de trancher,
 "objection": seulement si outcome vaut refused, sinon null,
 "note": deux phrases au plus, à relire avant de le rappeler : qui a répondu, ce qu’il a dit, ce qui compte. Sans répéter l’issue,
 "callbackDay": "AAAA-MM-JJ" s’il a donné un jour pour être rappelé, sinon null,
 "callbackTime": "HH:MM" s’il a donné une heure, sinon null,
 "meetingDay": "AAAA-MM-JJ" du rendez-vous fixé, sinon null,
 "meetingTime": "HH:MM", sinon null,
 "questions": [{"theme": un des thèmes, "text": sa question, courte, dans ses mots}], seulement les questions du PROSPECT,
 "brakes": [ce qui l’a freiné, dans ses mots],
 "interest": "cold", "warm" ou "hot", ou null si personne n’a parlé,
 "better": si une question ou un frein est resté sans bonne réponse, UNE phrase que le vendeur peut dire telle quelle la prochaine fois, en vouvoyant. Sinon null
}

outcome :
${list(OUTCOME_MEANING)}
objection :
${list(OBJECTION_MEANING)}
thèmes :
${list(QUESTION_THEMES)}

Pour "better", tu n’as le droit d’affirmer que ceci :
${FACTS}`;
}

async function askModel(system: string, user: string, maxTokens: number): Promise<Record<string, unknown>> {
  if (!env.OPENAI_API_KEY) throw new DebriefError('analysis_unavailable');
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OPENAI_API_KEY}` },
    body: chatBody({
      response_format: { type: 'json_object' }, temperature: 0.2, max_tokens: maxTokens,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text().catch(() => '')).slice(0, 300)}`);
  const data = await res.json() as { choices?: Array<{ message?: { content?: string } }> };
  const parsed = JSON.parse(data.choices?.[0]?.message?.content || 'null');
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('réponse du modèle illisible');
  return parsed as Record<string, unknown>;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const timeOf = (v: unknown) => (typeof v === 'string' && HHMM.test(v) ? v : null);

/** La réponse du modèle, champ par champ. Une date passée ou illisible est écartée, jamais corrigée. */
export function readDraft(raw: Record<string, unknown>, today: string, now = new Date()): DebriefDraft {
  const outcome = isOutcome(raw.outcome) ? raw.outcome : null;
  const callback = outcome === 'callback' ? parseAnalysisDate(raw.callbackDay, today) : null;
  const meeting = outcome === 'meeting' ? parseAnalysisDate(raw.meetingDay, today) : null;
  // Sans heure donnée, 9 h : le champ s'affiche, il se corrige d'un geste.
  const at = callback?.ok ? zonedInstant(callback.ymd, timeOf(raw.callbackTime) ?? '09:00', TIMEZONE) : null;
  return {
    outcome,
    objection: outcome === 'refused' && isObjection(raw.objection) ? raw.objection : null,
    note: line(raw.note, 600),
    callbackAt: at && at > now ? at.toISOString() : null,
    meeting: meeting?.ok ? { day: meeting.ymd, time: timeOf(raw.meetingTime) } : null,
    insights: outcome && !REACHED.has(outcome) ? null : sanitizeInsights(raw),
  };
}

export async function analyseCall(text: string, kind: DebriefKind, prospect: { businessName: string; niche: string | null }, now = new Date()): Promise<DebriefDraft> {
  const today = todayIso(TIMEZONE, now);
  return readDraft(await askModel(analysisPrompt(kind, prospect, now), text.slice(0, 60_000), 900), today, now);
}

/** L'audio d'un appel → la fiche à relire. Rien n'est écrit. `null` : fiche inconnue. */
export async function debrief(prospectId: string, audio: Buffer, mimeType: string, kind: DebriefKind, now = new Date()): Promise<Debrief | null> {
  const prospect = await prisma.prospect.findUnique({ where: { id: prospectId }, select: { businessName: true, niche: true } });
  if (!prospect) return null;
  const { text } = await transcriptionService.transcribe(audio, mimeType, 'fr', {
    maxBytes: MAX_RAW_AUDIO_BYTES, timeoutMs: 150_000,
    prompt: kind === 'dictated' ? 'Un vendeur raconte un appel de vente.' : 'Un appel de vente entre un vendeur et un commerçant belge.',
    keywords: ['Qwillio', prospect.businessName],
  });
  if (!text) {
    if (kind === 'dictated') throw new DebriefError('nothing_heard');
    // L'appel a sonné et personne n'a parlé : c'est une issue, pas une panne.
    return { transcript: '', draft: { outcome: 'no_answer', objection: null, note: null, callbackAt: null, meeting: null, insights: null } };
  }
  /* L'analyse tombée ne doit pas emporter dix minutes d'appel : le texte revient
     quand même, et il se consigne comme une note. */
  try { return { transcript: text, draft: await analyseCall(text, kind, prospect, now) }; } catch (error) {
    logger.warn(`[Debrief] appel transcrit mais pas analysé: ${(error as Error).message}`);
    return { transcript: text, draft: null };
  }
}

/** Une note tapée au clavier compte aussi : ses questions sont lues après coup, sans faire attendre la saisie. */
export async function learnFromNote(logId: string, note: string, prospect: { businessName: string; niche: string | null }): Promise<void> {
  if (!env.OPENAI_API_KEY || note.length < 25) return;
  try {
    const { insights } = await analyseCall(note, 'dictated', prospect);
    if (insights) await prisma.prospectCallLog.update({ where: { id: logId }, data: { insights: insights as unknown as Prisma.InputJsonValue } });
  } catch (error) {
    logger.warn(`[Debrief] note non analysée (${logId}): ${(error as Error).message}`);
  }
}

// ── Les conseils ─────────────────────────────────────────────────────────────

export interface CallCoaching {
  at: string;
  /** Sur combien de conversations il s'appuie. */
  calls: number;
  lessons: Array<{ title: string; why: string; say: string | null }>;
}
/** En dessous, un conseil ne ferait que répéter le dernier appel. */
export const COACH_MIN_CALLS = 5;
const COACH_DAYS = 60;

export function readLessons(raw: unknown): CallCoaching['lessons'] {
  return (Array.isArray(raw) ? raw : []).slice(0, 4).flatMap(l => {
    const item = (l && typeof l === 'object' ? l : {}) as Record<string, unknown>;
    const title = line(item.title, 120);
    const why = line(item.why, 300);
    return title && why ? [{ title, why, say: line(item.say, 400) }] : [];
  });
}

/** Relit les derniers appels et en tire trois choses à changer. */
export async function coach(now = new Date()): Promise<CallCoaching> {
  const rows = await prisma.prospectCallLog.findMany({
    where: { createdAt: { gte: new Date(now.getTime() - COACH_DAYS * 86_400_000) }, outcome: { in: [...REACHED] } },
    orderBy: { createdAt: 'desc' }, take: 80,
    select: { outcome: true, objection: true, note: true, insights: true, prospect: { select: { niche: true } } },
  });
  const talks = rows.map(r => ({ ...r, insights: sanitizeInsights(r.insights) })).filter(r => r.insights || r.note);
  if (talks.length < COACH_MIN_CALLS) throw new DebriefError('not_enough_calls');

  const text = talks.map((t, i) => [
    `Appel ${i + 1}${t.prospect?.niche ? `, ${t.prospect.niche}` : ''} : ${OUTCOME_MEANING[t.outcome as Outcome]}${isObjection(t.objection) ? `, ${OBJECTION_MEANING[t.objection]}` : ''}.`,
    t.insights?.questions.length ? `Questions : ${t.insights.questions.map(q => q.text).join(' / ')}` : null,
    t.insights?.brakes.length ? `Freins : ${t.insights.brakes.join(' / ')}` : null,
    t.note ? `Note : ${t.note.slice(0, 400)}` : null,
  ].filter(Boolean).join('\n')).join('\n\n').slice(0, 40_000);

  const raw = await askModel(`Tu conseilles un vendeur débutant qui propose Qwillio à des commerces belges, par téléphone et en visite. Voici ses derniers appels.
Trouve les choses à changer qui pèsent le plus, appuyées sur ce qui REVIENT dans plusieurs appels. Trois au plus, la plus importante d’abord. Moins si les appels n’en montrent pas trois.
Réponds en JSON : {"lessons":[{"title": le changement, en un ordre simple et court, "why": ce que les appels montrent, avec le nombre d’appels concernés, "say": la phrase à dire telle quelle au prospect, en vouvoyant, ou null}]}
Français simple, phrases courtes, aucun jargon, aucun tiret long. N’invente ni chiffre, ni client, ni référence. Dans "say", tu n’as le droit d’affirmer que ceci :
${FACTS}`, text, 1000);

  const lessons = readLessons(raw.lessons);
  if (!lessons.length) throw new Error('aucun conseil lisible');
  const coaching: CallCoaching = { at: now.toISOString(), calls: talks.length, lessons };
  const json = coaching as unknown as Prisma.InputJsonValue;
  await prisma.prospectingSettings.upsert({ where: { id: 'main' }, create: { id: 'main', coaching: json }, update: { coaching: json } });
  return coaching;
}

export async function lastCoaching(): Promise<CallCoaching | null> {
  const row = await prisma.prospectingSettings.findUnique({ where: { id: 'main' }, select: { coaching: true } });
  const c = row?.coaching as Partial<CallCoaching> | null | undefined;
  return c?.at ? { at: c.at, calls: c.calls ?? 0, lessons: readLessons(c.lessons) } : null;
}
