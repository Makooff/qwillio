import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, Plus, Pencil, Trash2, X, AlertTriangle } from '../icons';
import { useToast } from '../../hooks/useToast';
import ToastContainer from '../ui/Toast';
import api from '../../services/api';
import { usePortalT, type PortalKey } from '../../locales/portal';

/* Les FICHES de connaissance (table `businessKnowledge`: questions, personnel,
   règles), que l'agent retrouve une à une par `lookupKnowledge`.
   21/12/2026: elles vivaient dans Compte, sous « Données », pendant que la
   page Réceptionniste portait une AUTRE « Base de connaissances ». Deux
   écrans du même nom pour la même question (« que sait mon agent ? »): elles
   rejoignent le panneau de la Réceptionniste, sous la FAQ. */

const C = {
  bg: '#0A0A0A', border: 'rgba(255,255,255,0.07)', borderHi: 'rgba(255,255,255,0.12)',
  text: '#F5F5F7', textSec: '#A1A1A8', textTer: '#A1A1A8', bad: '#EF4444',
};
const inputCls =
  'w-full px-3.5 py-2.5 text-[13px] rounded-xl border bg-portal-field text-portal-ink placeholder:text-portal-ter focus:outline-none focus:border-portal-focus transition-colors disabled:opacity-50';
const selectCls =
  'w-full px-3.5 py-2.5 text-[13px] rounded-2xl border bg-portal-field text-portal-ink focus:outline-none focus:border-portal-focus transition-colors appearance-none';

/**
 * Base de connaissance — ce que l'agent sait de l'entreprise.
 *
 * Les trois natures et les plafonds sont ceux du backend
 * (`business-knowledge.service.ts`), recopiés ici pour que le formulaire
 * refuse avant l'aller-retour réseau. Toute divergence se voit: le serveur
 * revalide et renvoie son propre message, qu'on affiche tel quel.
 */
type KnowledgeKind = 'faq' | 'staff' | 'rule';

interface KnowledgeEntry {
  id: string;
  kind: KnowledgeKind;
  title: string;
  content: string;
  keywords: string[];
  priority: number;
  isActive: boolean;
}

const KIND_META: Record<KnowledgeKind, { label: PortalKey; hint: PortalKey; placeholder: PortalKey }> = {
  faq:   { label: 'as.kind.faq',   hint: 'as.kind.faq.hint',   placeholder: 'as.kind.faq.ph' },
  staff: { label: 'as.kind.staff', hint: 'as.kind.staff.hint', placeholder: 'as.kind.staff.ph' },
  rule:  { label: 'as.kind.rule',  hint: 'as.kind.rule.hint',  placeholder: 'as.kind.rule.ph' },
};

const KNOWLEDGE_MAX_ENTRIES = 500;
const KNOWLEDGE_MAX_TITLE = 300;
const KNOWLEDGE_MAX_CONTENT = 4000;

const emptyDraft = (): { id: string | null; kind: KnowledgeKind; title: string; content: string; keywords: string } =>
  ({ id: null, kind: 'faq', title: '', content: '', keywords: '' });

export default function KnowledgeEntries({ businessType }: { businessType: string }) {
  const { t } = usePortalT();
  const { toasts, add: addToast, remove: removeToast } = useToast();
  const [knowledge, setKnowledge] = useState<KnowledgeEntry[] | null>(null);
  const [kbError, setKbError] = useState('');
  const [kbBusy, setKbBusy] = useState(false);
  const [draft, setDraft] = useState(emptyDraft());
  const [draftOpen, setDraftOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const loadKnowledge = useCallback(async () => {
    if (knowledge !== null) return;
    try {
      const { data } = await api.get('/my-dashboard/knowledge');
      setKnowledge(Array.isArray(data?.entries) ? data.entries : []);
    } catch {
      setKbError(t('as.kbLoadFailed'));
      setKnowledge([]);
    }
  }, [knowledge]);
  useEffect(() => { void loadKnowledge(); }, [loadKnowledge]);

  /** Le serveur revalide tout: son message prime sur le nôtre. */
  const kbMessage = (e: any, fallback: string) =>
    e?.response?.data?.error ? String(e.response.data.error) : fallback;

  const submitDraft = async () => {
    const title = draft.title.trim();
    const content = draft.content.trim();
    if (!title || !content) {
      setKbError(t('as.kbRequired'));
      return;
    }
    setKbBusy(true);
    setKbError('');
    const payload = {
      kind: draft.kind,
      title,
      content,
      keywords: draft.keywords.split(',').map(k => k.trim()).filter(Boolean),
    };
    try {
      if (draft.id) {
        const { data } = await api.put(`/my-dashboard/knowledge/${draft.id}`, payload);
        setKnowledge(list => (list ?? []).map(e => (e.id === draft.id ? { ...e, ...data } : e)));
      } else {
        const { data } = await api.post('/my-dashboard/knowledge', payload);
        setKnowledge(list => [...(list ?? []), data]);
      }
      setDraft(emptyDraft());
      setDraftOpen(false);
      addToast(draft.id ? t('as.entryUpdated') : t('as.entryAdded'), 'success');
    } catch (e: any) {
      setKbError(kbMessage(e, t('as.saveFailedSoon')));
    } finally {
      setKbBusy(false);
    }
  };

  const removeEntry = async (id: string) => {
    setKbBusy(true);
    setKbError('');
    try {
      await api.delete(`/my-dashboard/knowledge/${id}`);
      setKnowledge(list => (list ?? []).filter(e => e.id !== id));
      setConfirmDelete(null);
      addToast(t('as.entryDeleted'), 'success');
    } catch (e: any) {
      setKbError(kbMessage(e, t('as.deleteFailed')));
    } finally {
      setKbBusy(false);
    }
  };

  /**
   * Amorce la base avec la FAQ du métier. Le serveur est idempotent par titre:
   * réimporter n'ajoute que ce qui manque et ne réécrit jamais une réponse que
   * le client a retouchée. On peut donc laisser le bouton toujours cliquable.
   */
  const importPreset = async () => {
    setKbBusy(true);
    setKbError('');
    try {
      const { data } = await api.post('/my-dashboard/knowledge/import-preset');
      const imported = Number(data?.imported ?? 0);
      if (imported > 0) {
        const { data: fresh } = await api.get('/my-dashboard/knowledge');
        setKnowledge(Array.isArray(fresh?.entries) ? fresh.entries : []);
        addToast(imported > 1 ? t('as.importedN', { n: imported }) : t('as.imported1'), 'success');
      } else {
        addToast(t('as.nothingToImport'), 'info');
      }
    } catch (e: any) {
      setKbError(kbMessage(e, t('as.importFailed')));
    } finally {
      setKbBusy(false);
    }
  };

  return (
    <div className="space-y-4">
                  <p className="text-[12px] leading-relaxed" style={{ color: C.textTer }}>
                    {t('as.kbIntro')}
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={importPreset}
                      disabled={kbBusy || !businessType}
                      className="px-3.5 h-9 text-[12.5px] font-medium rounded-full inline-flex items-center gap-2 disabled:opacity-40 transition-colors active:scale-[0.97]"
                      style={{ background: C.text, color: '#0A0A0A' }}
                    >
                      <Sparkles size={13} />
                      {t('as.kbImport')}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setDraft(emptyDraft()); setDraftOpen(v => !v); setKbError(''); }}
                      disabled={kbBusy || (knowledge?.length ?? 0) >= KNOWLEDGE_MAX_ENTRIES}
                      className="px-3.5 h-9 text-[12.5px] font-medium rounded-full border inline-flex items-center gap-2 disabled:opacity-40 transition-colors active:scale-[0.97]"
                      style={{ borderColor: C.border, color: C.text }}
                    >
                      <Plus size={13} />
                      {t('as.add')}
                    </button>
                  </div>

                  {!businessType && (
                    <p className="text-[12px] flex items-start gap-1.5" style={{ color: C.textTer }}>
                      <AlertTriangle size={13} className="mt-0.5 flex-shrink-0" />
                      <span>
                        {t('as.kbNeedTrade')}
                      </span>
                    </p>
                  )}

                  {kbError && <p className="text-[12px]" style={{ color: C.bad }}>{kbError}</p>}

                  {/* Formulaire d'ajout / d'édition. */}
                  <AnimatePresence initial={false}>
                    {draftOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        className="rounded-2xl border p-4 space-y-3"
                        style={{ borderColor: C.borderHi, background: 'rgba(255,255,255,0.02)' }}
                      >
                        <div>
                          <label className="text-[12px] font-medium" style={{ color: C.textTer }}>{t('as.kind')}</label>
                          <select
                            value={draft.kind}
                            onChange={e => setDraft(d => ({ ...d, kind: e.target.value as KnowledgeKind }))}
                            className={selectCls + ' mt-1.5'} style={{ borderColor: C.border }}
                          >
                            {(Object.keys(KIND_META) as KnowledgeKind[]).map(k => (
                              <option key={k} value={k} style={{ background: C.bg }}>{t(KIND_META[k].label)}</option>
                            ))}
                          </select>
                          <p className="text-[12px] mt-1.5" style={{ color: C.textTer }}>{t(KIND_META[draft.kind].hint)}</p>
                        </div>
                        <div>
                          <label className="text-[12px] font-medium" style={{ color: C.textTer }}>{t('as.entryTitle')}</label>
                          <input
                            type="text" value={draft.title} maxLength={KNOWLEDGE_MAX_TITLE}
                            placeholder={t(KIND_META[draft.kind].placeholder)}
                            onChange={e => setDraft(d => ({ ...d, title: e.target.value }))}
                            className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }}
                            onFocus={e => e.currentTarget.style.borderColor = C.borderHi}
                            onBlur={e => e.currentTarget.style.borderColor = C.border}
                          />
                        </div>
                        <div>
                          <label className="text-[12px] font-medium" style={{ color: C.textTer }}>
                            {draft.kind === 'faq' ? t('as.answer') : t('as.detail')}
                          </label>
                          <textarea
                            value={draft.content} rows={3} maxLength={KNOWLEDGE_MAX_CONTENT}
                            onChange={e => setDraft(d => ({ ...d, content: e.target.value }))}
                            className={inputCls + ' mt-1.5 resize-y'} style={{ borderColor: C.border }}
                            onFocus={e => e.currentTarget.style.borderColor = C.borderHi}
                            onBlur={e => e.currentTarget.style.borderColor = C.border}
                          />
                          <p className="text-[12px] mt-1 text-right" style={{ color: C.textTer }}>
                            {draft.content.length} / {KNOWLEDGE_MAX_CONTENT}
                          </p>
                        </div>
                        <div>
                          <label className="text-[12px] font-medium" style={{ color: C.textTer }}>
                            {t('as.keywords')} <span className="normal-case tracking-normal">{t('as.keywordsNote')}</span>
                          </label>
                          <input
                            type="text" value={draft.keywords}
                            placeholder={t('as.keywordsPh')}
                            onChange={e => setDraft(d => ({ ...d, keywords: e.target.value }))}
                            className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }}
                            onFocus={e => e.currentTarget.style.borderColor = C.borderHi}
                            onBlur={e => e.currentTarget.style.borderColor = C.border}
                          />
                          <p className="text-[12px] mt-1.5" style={{ color: C.textTer }}>
                            {t('as.keywordsHint')}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button" onClick={submitDraft} disabled={kbBusy}
                            className="px-4 h-9 text-[12.5px] font-medium rounded-full disabled:opacity-50 transition-colors active:scale-[0.97]"
                            style={{ background: C.text, color: '#0A0A0A' }}
                          >
                            {kbBusy ? t('as.saving') : draft.id ? t('as.update') : t('as.add')}
                          </button>
                          <button
                            type="button" onClick={() => { setDraftOpen(false); setDraft(emptyDraft()); setKbError(''); }}
                            className="px-4 h-9 text-[12.5px] font-medium rounded-full border transition-colors active:scale-[0.97]"
                            style={{ borderColor: C.border, color: C.textSec }}
                          >
                            {t('as.cancel')}
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* La liste. */}
                  {knowledge === null ? (
                    <p className="text-[12.5px]" style={{ color: C.textTer }}>{t('as.loading')}</p>
                  ) : knowledge.length === 0 ? (
                    <div className="rounded-2xl border border-dashed p-5 text-center" style={{ borderColor: C.border }}>
                      <p className="text-[12.5px]" style={{ color: C.textSec }}>{t('as.kbNone')}</p>
                      <p className="text-[12px] mt-1" style={{ color: C.textTer }}>
                        {t('as.kbNoneHint')}
                      </p>
                    </div>
                  ) : (
                    <ul className="space-y-2">
                      {knowledge.map(entry => (
                        <li
                          key={entry.id}
                          className="rounded-2xl border p-3.5"
                          style={{ borderColor: C.border, background: 'rgba(255,255,255,0.02)' }}
                        >
                          <div className="flex items-start gap-3">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className="text-[12px] font-medium px-1.5 py-0.5 rounded"
                                  style={{ background: 'rgba(255,255,255,0.12)', color: '#F5F5F7' }}
                                >
                                  {KIND_META[entry.kind] ? t(KIND_META[entry.kind].label) : entry.kind}
                                </span>
                                {!entry.isActive && (
                                  <span className="text-[12px] " style={{ color: C.textTer }}>{t('as.inactive')}</span>
                                )}
                              </div>
                              <p className="text-[13px] font-medium mt-1.5 break-words" style={{ color: C.text }}>{entry.title}</p>
                              <p className="text-[12px] mt-1 leading-relaxed break-words" style={{ color: C.textSec }}>{entry.content}</p>
                              {entry.keywords?.length > 0 && (
                                <p className="text-[12px] mt-1.5" style={{ color: C.textTer }}>
                                  {entry.keywords.join(' · ')}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1 flex-shrink-0">
                              <button
                                type="button" aria-label={t('as.edit')}
                                onClick={() => {
                                  setDraft({
                                    id: entry.id, kind: entry.kind, title: entry.title,
                                    content: entry.content, keywords: (entry.keywords ?? []).join(', '),
                                  });
                                  setDraftOpen(true);
                                  setKbError('');
                                }}
                                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-portal-raise transition-colors active:scale-[0.97]"
                              >
                                <Pencil size={13} style={{ color: C.textSec }} />
                              </button>
                              <button
                                type="button" aria-label={t('as.delete')}
                                onClick={() => setConfirmDelete(entry.id)}
                                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-red-500/[0.10] transition-colors active:scale-[0.97]"
                              >
                                <Trash2 size={13} style={{ color: C.bad }} />
                              </button>
                            </div>
                          </div>

                          {/* Confirmation en place: une entrée effacée n'est pas
                              récupérable, mais une modale pour trois lignes de
                              FAQ serait disproportionnée. */}
                          <AnimatePresence initial={false}>
                            {confirmDelete === entry.id && (
                              <motion.div
                                initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
                                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                                className="flex items-center gap-2 mt-3 pt-3"
                                style={{ borderTop: `1px solid ${C.border}` }}
                              >
                                <span className="text-[12px] flex-1" style={{ color: C.textSec }}>{t('as.deleteConfirm')}</span>
                                <button
                                  type="button" onClick={() => removeEntry(entry.id)} disabled={kbBusy}
                                  className="px-3 h-8 text-[12px] font-medium rounded-full disabled:opacity-50 transition-colors active:scale-[0.97]"
                                  style={{ background: C.bad, color: '#FFF' }}
                                >
                                  {t('as.delete')}
                                </button>
                                <button
                                  type="button" onClick={() => setConfirmDelete(null)}
                                  className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-portal-raise transition-colors"
                                  aria-label={t('as.cancel')}
                                >
                                  <X size={13} style={{ color: C.textSec }} />
                                </button>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </li>
                      ))}
                    </ul>
                  )}

                  {(knowledge?.length ?? 0) >= KNOWLEDGE_MAX_ENTRIES && (
                    <p className="text-[12px]" style={{ color: C.textTer }}>
                      {t('as.kbFull', { n: KNOWLEDGE_MAX_ENTRIES })}
                    </p>
                  )}
      <ToastContainer toasts={toasts} remove={removeToast} />
    </div>
  );
}
