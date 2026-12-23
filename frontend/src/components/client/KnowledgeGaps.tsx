import { useEffect, useState } from 'react';
import { HelpCircle, Check, X } from '../icons';
import api from '../../services/api';
import { usePortalT } from '../../locales/portal';

/**
 * Ce que l'agent n'a pas su répondre, posé au gérant.
 *
 * C'est la moitié visible d'une boucle qui n'en avait qu'une: l'agent
 * promettait déjà à l'appelant de « faire remonter la question », et la
 * question s'arrêtait là. Personne ne l'apprenait, la base ne grossissait pas,
 * et l'appelant suivant reposait la même. Ici elle est posée à la seule
 * personne qui connaît la réponse, et cette réponse devient une entrée servie
 * dès l'appel suivant.
 *
 * Ce que ce bloc affiche et que rien d'autre ne peut inventer: la question dans
 * les MOTS DE L'APPELANT, et le nombre de fois qu'elle a été posée. Le second
 * est ce qui décide de l'ordre — une question posée six fois a coûté six
 * appels, une question posée une fois peut attendre.
 *
 * Il ne s'affiche pas quand il n'y a rien: un bloc « aucune lacune » occuperait
 * la place au-dessus de la FAQ pour ne rien dire, et le silence dit déjà que
 * l'agent s'en sort.
 */

interface Gap {
  id: string;
  question: string;
  askedCount: number;
}

export default function KnowledgeGaps({ onAnswered }: { onAnswered?: () => void }) {
  const { t } = usePortalT();
  const [gaps, setGaps] = useState<Gap[]>([]);
  /* Une réponse en cours par question, et non un seul champ partagé: le gérant
     peut commencer à répondre à l'une, hésiter, et répondre à l'autre. */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    api.get('/my-dashboard/knowledge/gaps')
      .then(r => setGaps(r.data.gaps ?? []))
      .catch(() => { /* Silencieux: c'est un supplément, pas la page. */ });
  }, []);

  const save = async (gap: Gap) => {
    const answer = (drafts[gap.id] ?? '').trim();
    if (!answer) return;
    setBusy(gap.id);
    setProblem('');
    try {
      await api.post(`/my-dashboard/knowledge/gaps/${gap.id}/answer`, { answer });
      setGaps(list => list.filter(g => g.id !== gap.id));
      onAnswered?.();
    } catch {
      setProblem(t('gap.saveFailed'));
    } finally {
      setBusy(null);
    }
  };

  const dismiss = async (gap: Gap) => {
    // Optimiste: écarter est sans conséquence, et le rendre ne l'est pas non
    // plus — la question réapparaît au prochain chargement si l'appel échoue.
    setGaps(list => list.filter(g => g.id !== gap.id));
    try {
      await api.post(`/my-dashboard/knowledge/gaps/${gap.id}/dismiss`);
    } catch {
      setGaps(list => [...list, gap]);
    }
  };

  if (gaps.length === 0) return null;

  return (
    <div className="mb-6">
      <div className="flex items-center justify-between mb-2">
        <label className="flex items-center gap-2 text-[12px] font-medium text-portal-sec">
          <HelpCircle size={12} /> {t('gap.title')}
        </label>
        <span className="text-[12px] text-portal-sec">
          {gaps.length > 1 ? t('gap.countN', { n: gaps.length }) : t('gap.count1')}
        </span>
      </div>
      <p className="text-[12px] text-portal-sec mb-3 leading-relaxed">
        {t('gap.intro')}
      </p>

      <div className="space-y-2">
        {gaps.map(gap => (
          <div key={gap.id} className="rounded-2xl border border-portal-line bg-portal-card p-3">
            <div className="flex items-start justify-between gap-3">
              <p className="text-[13px] font-medium text-portal-ink leading-snug">{gap.question}</p>
              <span className="shrink-0 rounded-lg bg-portal-raise px-2 py-0.5 text-[12px] text-portal-sec">
                {gap.askedCount}×
              </span>
            </div>
            <textarea
              value={drafts[gap.id] ?? ''}
              onChange={e => setDrafts(d => ({ ...d, [gap.id]: e.target.value }))}
              rows={2}
              placeholder={t('gap.answerPh')}
              className="mt-2.5 w-full resize-y rounded-xl border border-portal-line bg-portal-field px-4 py-2.5 text-[13px] leading-relaxed text-portal-ink placeholder:text-portal-ter focus:border-portal-focus focus:outline-none transition-colors"
            />
            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => save(gap)}
                disabled={busy === gap.id || !(drafts[gap.id] ?? '').trim()}
                className="inline-flex items-center gap-1.5 rounded-full bg-portal-ink px-3 py-1.5 text-[12.5px] font-medium text-portal-bg disabled:opacity-40 hover:bg-white transition-colors"
              >
                <Check size={13} />
                {busy === gap.id ? t('gap.saving') : t('gap.learn')}
              </button>
              <button
                type="button"
                onClick={() => dismiss(gap)}
                className="inline-flex items-center gap-1.5 text-[12.5px] text-portal-sec hover:text-portal-ink transition-colors"
              >
                <X size={13} />
                {t('gap.dismiss')}
              </button>
            </div>
          </div>
        ))}
      </div>
      {problem && <p className="mt-2 text-[12px] text-[#EF4444]">{problem}</p>}
    </div>
  );
}
