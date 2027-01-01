import { useState } from 'react';
import api from '../../../services/api';
import { pro } from '../../../styles/pro-theme';
import { BarLine, GhostBtn } from '../../pro/ProBlocks';
import { Loader2 } from '../../icons';
import { OBJECTION_LABEL } from './CallLogger';
import { THEME_LABEL } from './call-words';
import { ago, NICHE_LABEL, plural } from './shared';

/** Ce que vos appels disent : ce qui revient, quand ils décrochent, et quoi changer. */

interface Bucket { key: string; calls: number; reached: number; meetings: number }
export interface Coaching { at: string; calls: number; lessons: Array<{ title: string; why: string; say: string | null }> }
export interface CallStats {
  days: number; calls: number; reached: number; meetings: number;
  reachRate: number | null; meetingRate: number | null;
  byOutcome: Array<{ key: string; count: number }>;
  byObjection: Array<{ key: string; count: number }>;
  byWindow: Bucket[];
  byNiche: Bucket[];
  /** Absents tant que l'API n'est pas à jour : Vercel déploie avant Render. */
  analysed?: number;
  byQuestion?: Array<{ key: string; count: number; examples: string[] }>;
  brakes?: string[];
  coaching?: Coaching | null;
}

/** Le même seuil que `COACH_MIN_CALLS` : en dessous, un conseil répéterait le dernier appel. */
const MIN_CALLS = 5;
const WINDOW_LABEL: Record<string, string> = {
  '07-09': '7 h à 9 h', '09-12': '9 h à 12 h', '12-14': '12 h à 14 h', '14-17': '14 h à 17 h', '17-19': '17 h à 19 h', autre: 'Autre heure',
};
export const pct = (value: number | null) => (value === null ? '—' : `${(value * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`);
const head = 'text-[12px] font-medium mb-2';

/** Deux phrases pour l'écran Prospection : l'état, et ce qui revient. */
export function callsInShort(s: CallStats): { count: string; back: string[] } {
  const q = s.byQuestion?.find(x => x.key !== 'other' && x.count > 1);
  const o = s.byObjection.find(x => x.key !== 'other' && x.count > 1);
  return {
    count: `${plural(s.calls, 'appel')}, ${plural(s.reached, 'décroché')}, ${s.meetings} rendez-vous.`,
    back: [
      q ? `On vous demande surtout : ${(THEME_LABEL[q.key] ?? q.key).toLowerCase()} (${q.count} fois).` : null,
      o ? `Le refus qui revient : ${(OBJECTION_LABEL[o.key] ?? o.key).toLowerCase()} (${o.count} fois).` : null,
    ].filter((x): x is string => !!x),
  };
}

export default function CallInsights({ stats, onCoached }: { stats: CallStats | null; onCoached?: (c: Coaching) => void }) {
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!stats || stats.calls === 0) return (
    <p className="text-[13px] leading-relaxed" style={{ color: pro.textSec }}>
      Rien à lire pour l’instant. Chaque appel noté alimente cette partie : ce qu’on vous demande, le refus qui revient, l’heure qui décroche.
    </p>
  );

  const ask = async () => {
    setThinking(true);
    setError(null);
    try { onCoached?.((await api.post<Coaching>('/prospection/coaching', {}, { timeout: 60_000 })).data); } catch (e) {
      const code = (e as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(code === 'not_enough_calls' ? `Il faut ${MIN_CALLS} conversations notées pour donner un conseil utile.`
        : code === 'analysis_unavailable' ? 'L’analyse n’est pas branchée : il manque OPENAI_API_KEY dans Render.' : 'Les conseils n’ont pas pu être préparés. Réessayez dans un instant.');
    } finally { setThinking(false); }
  };

  const { coaching, byQuestion = [], brakes = [], analysed = 0 } = stats;
  const most = (rows: number[]) => Math.max(0, ...rows);

  return (
    <div className="space-y-7">
      <p className="text-[14px] leading-relaxed" style={{ color: pro.text }}>
        <strong className="font-semibold tabular-nums">{stats.calls}</strong> appel{stats.calls > 1 ? 's' : ''},{' '}
        <strong className="font-semibold tabular-nums">{pct(stats.reachRate)}</strong> décrochés,{' '}
        <strong className="font-semibold tabular-nums">{stats.meetings}</strong> rendez-vous
        <span style={{ color: pro.textSec }}> soit {pct(stats.meetingRate)} des appels.</span>
        {stats.calls < 200 && (
          <span className="block text-[12.5px] mt-1" style={{ color: pro.textTer }}>
            Sous 200 appels, ce sont des pistes à essayer, pas des preuves.
          </span>
        )}
      </p>

      {onCoached && (
        <div>
          <p className={head} style={{ color: pro.textTer }}>Quoi changer</p>
          {coaching && coaching.lessons.length > 0 && (
            <ol className="mb-3">
              {coaching.lessons.map((l, i) => (
                <li key={l.title} className="py-3 text-[13px] leading-relaxed" style={{ ...(i ? { borderTop: `1px solid ${pro.border}` } : {}), color: pro.textSec }}>
                  <p className="text-[14px] font-medium" style={{ color: pro.text }}>{l.title}</p>
                  <p>{l.why}</p>
                  {l.say && <p className="mt-1" style={{ color: pro.text }}>« {l.say} »</p>}
                </li>
              ))}
            </ol>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <GhostBtn disabled={thinking} onClick={() => void ask()}>{thinking && <Loader2 size={13} className="animate-spin" />} {thinking ? 'Je relis vos appels' : coaching ? 'Relire mes appels' : 'Que dois-je changer ?'}</GhostBtn>
            {coaching && <span className="text-[12px]" style={{ color: pro.textTer }}>{ago(coaching.at)}, sur {plural(coaching.calls, 'conversation')}</span>}
          </div>
          {error && <p className="text-[12.5px] mt-2" role="alert" style={{ color: pro.textSec }}>{error}</p>}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-7">
        <div>
          <p className={head} style={{ color: pro.textTer }}>Ce qu’on vous demande</p>
          {byQuestion.length === 0 ? (
            <p className="text-[12.5px] leading-relaxed" style={{ color: pro.textSec }}>Aucune question lue. Racontez vos appels : elles se rangent ici toutes seules.</p>
          ) : byQuestion.map(q => (
            <div key={q.key} className="pb-1.5">
              <BarLine label={THEME_LABEL[q.key] ?? q.key} value={q.count} max={byQuestion[0].count} right={`${q.count} sur ${analysed}`} />
              <ul className="text-[12.5px] leading-relaxed" style={{ color: pro.textTer }}>{q.examples.map(e => <li key={e}>« {e} »</li>)}</ul>
            </div>
          ))}
        </div>
        <div>
          <p className={head} style={{ color: pro.textTer }}>Les refus qui reviennent</p>
          {stats.byObjection.length === 0 ? (
            <p className="text-[12.5px]" style={{ color: pro.textSec }}>Aucun refus motivé pour l’instant.</p>
          ) : stats.byObjection.map(o => (
            <BarLine key={o.key} label={OBJECTION_LABEL[o.key] ?? o.key} value={o.count} max={most(stats.byObjection.map(x => x.count))} right={String(o.count)} />
          ))}
          {brakes.length > 0 && (
            <>
              <p className={`${head} mt-5`} style={{ color: pro.textTer }}>Ce qui les freine, dans leurs mots</p>
              <ul className="text-[12.5px] leading-relaxed space-y-1" style={{ color: pro.textSec }}>{brakes.map(b => <li key={b}>{b}</li>)}</ul>
            </>
          )}
        </div>
        <div>
          <p className={head} style={{ color: pro.textTer }}>Par heure d’appel</p>
          {stats.byWindow.map(w => (
            <BarLine key={w.key} label={WINDOW_LABEL[w.key] ?? w.key} value={w.calls} max={most(stats.byWindow.map(x => x.calls))}
              right={w.calls ? `${w.calls} · ${pct(w.reached / w.calls)} décrochés` : '0'} />
          ))}
        </div>
        <div>
          <p className={head} style={{ color: pro.textTer }}>Par métier</p>
          {stats.byNiche.map(n => (
            <BarLine key={n.key} label={NICHE_LABEL[n.key] ?? n.key} value={n.calls} max={most(stats.byNiche.map(x => x.calls))}
              right={`${n.calls} · ${pct(n.reached / n.calls)} décrochés · ${n.meetings} rendez-vous`} />
          ))}
        </div>
      </div>
    </div>
  );
}
