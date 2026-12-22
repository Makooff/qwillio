import { useRef, useState } from 'react';
import { FileText, Check, ChevronRight, ExternalLink } from '../icons';
import { cardCls, ghostBtnCls, hintCls, inputCls, primaryBtnCls, rowTitleCls } from './portal-classes';
import api from '../../services/api';
import { usePortalT, type PortalKey } from '../../locales/portal';

/**
 * Importer la base de connaissances depuis le site du client ou un document.
 *
 * Le serveur ne fait que PROPOSER, chaque ligne avec la page d'où elle vient.
 * Ici le gérant coche, corrige ou rejette; « Ajouter » ne fait que remplir les
 * champs de la page, et c'est la sauvegarde habituelle de la page (le PUT
 * partiel de /settings) qui enregistre. Aucune écriture propre à ce bloc: une
 * seconde voie d'écriture finirait par diverger de la première.
 *
 * Un champ déjà rempli n'est PAS coché d'office: écraser ce que le gérant a
 * écrit lui-même par ce qu'on a lu sur une page peut-être ancienne doit être
 * son geste, pas le nôtre.
 */

export interface ImportedField { id: string; label: string; value: string; sourceUrl: string }
export interface ImportedItem { category: string; name: string; price: string; sourceUrl: string }
export interface ImportedFaq { q: string; a: string; sourceUrl: string }

interface Proposals { fields: ImportedField[]; items: ImportedItem[]; faq: ImportedFaq[] }
interface SourceInfo { kind: 'website' | 'document'; pages: { url: string; title: string }[]; blockedByRobots: number }

type Row<T> = T & { keep: boolean };

export interface KnowledgeImportProps {
  /** Les valeurs actuelles des champs nommés, pour signaler un remplacement. */
  current: Record<string, string>;
  onApply: (accepted: { fields: ImportedField[]; items: ImportedItem[]; faq: ImportedFaq[] }) => void;
}

const MAX_BYTES = 6 * 1024 * 1024;

const ERRORS: Record<string, PortalKey> = {
  unsafe_url: 'ki.err.unsafe',
  nothing_read: 'ki.err.nothingRead',
  import_rate_limited: 'ki.err.rate',
  document_type: 'ki.err.type',
  document_too_large: 'ki.err.size',
};

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function hostOf(url: string): string {
  try { const u = new URL(url); return u.hostname + (u.pathname === '/' ? '' : u.pathname); } catch { return url; }
}

export default function KnowledgeImport({ current, onApply }: KnowledgeImportProps) {
  const { t } = usePortalT();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  const [source, setSource] = useState<SourceInfo | null>(null);
  const [fields, setFields] = useState<Row<ImportedField>[]>([]);
  const [items, setItems] = useState<Row<ImportedItem>[]>([]);
  const [faq, setFaq] = useState<Row<ImportedFaq>[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  const reset = () => { setSource(null); setFields([]); setItems([]); setFaq([]); };

  const receive = (data: { source: SourceInfo; proposals: Proposals }) => {
    setSource(data.source);
    setFields(data.proposals.fields.map(f => ({ ...f, keep: !(current[f.id] ?? '').trim() })));
    setItems(data.proposals.items.map(i => ({ ...i, keep: true })));
    setFaq(data.proposals.faq.map(f => ({ ...f, keep: true })));
  };

  const run = async (request: () => Promise<{ data: { source: SourceInfo; proposals: Proposals } }>) => {
    setBusy(true); setError(null); setApplied(false); reset();
    try {
      receive((await request()).data);
    } catch (e: unknown) {
      const code = (e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? '';
      setError(t(ERRORS[code] ?? 'ki.err.generic'));
    } finally {
      setBusy(false);
    }
  };

  const readSite = () => {
    if (!url.trim()) return;
    void run(() => api.post('/my-dashboard/knowledge/import/url', { url: url.trim() }));
  };

  const readFile = async (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = '';
    if (!file) return;
    if (file.size > MAX_BYTES) { setError(t('ki.err.size')); return; }
    if (!/\.(pdf|docx)$/i.test(file.name)) { setError(t('ki.err.type')); return; }
    const data = await readBase64(file);
    void run(() => api.post('/my-dashboard/knowledge/import/document', { fileName: file.name, mimeType: file.type, data }));
  };

  const kept = fields.filter(f => f.keep).length + items.filter(i => i.keep).length + faq.filter(f => f.keep).length;
  const proposed = fields.length + items.length + faq.length;

  const apply = () => {
    const strip = <T extends { keep: boolean }>(rows: T[]) => rows.filter(r => r.keep).map(({ keep: _keep, ...rest }) => rest);
    onApply({
      fields: strip(fields).filter(f => f.value.trim()),
      items: strip(items).filter(i => i.name.trim()),
      faq: strip(faq).filter(f => f.q.trim() && f.a.trim()),
    });
    reset();
    setApplied(true);
  };

  const SourceLink = ({ href }: { href: string }) => (
    /^https?:\/\//.test(href) ? (
      <a href={href} target="_blank" rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-[12px] text-portal-sec hover:text-portal-ink transition-colors">
        <ExternalLink size={11} aria-hidden="true" /> {hostOf(href)}
      </a>
    ) : (
      <span className="inline-flex items-center gap-1 text-[12px] text-portal-sec"><FileText size={11} aria-hidden="true" /> {href}</span>
    )
  );

  const Keep = ({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) => (
    <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} aria-label={label}
      className="mt-2 h-4 w-4 flex-shrink-0 rounded-xl border-portal-focus bg-portal-field accent-[#F5F5F7]" />
  );

  return (
    <div className={`mb-6 ${cardCls}`}>
      <div className="p-4">
        <p className={rowTitleCls}>{t('ki.title')}</p>
        <p className={`mt-0.5 ${hintCls}`}>{t('ki.hint')}</p>
        <div className="mt-3 flex items-center gap-2">
          <label className="sr-only" htmlFor="ki-url">{t('ki.urlLabel')}</label>
          <input id="ki-url" type="url" inputMode="url" value={url} onChange={e => setUrl(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); readSite(); } }}
            placeholder={t('ki.urlPh')} disabled={busy} className={`${inputCls} min-w-0 flex-1`} />
          <button type="button" onClick={readSite} disabled={busy || !url.trim()} className={ghostBtnCls}>
            {t('ki.readSite')}
          </button>
        </div>
      </div>

      {/* La seconde source est une rangée comme les autres, pas un second
          bouton empilé sous un « ou ». */}
      <button type="button" data-radius="keep" onClick={() => fileInput.current?.click()} disabled={busy}
        className="flex h-[58px] w-full items-center gap-3.5 border-t border-portal-line px-4 text-left transition-colors hover:bg-portal-field disabled:opacity-40">
        <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-portal-field">
          <FileText size={14} className="text-portal-ink" aria-hidden="true" />
        </span>
        <span className={`min-w-0 flex-1 truncate ${rowTitleCls}`}>{t('ki.pickFile')}</span>
        <ChevronRight size={14} className="text-portal-sec" aria-hidden="true" />
      </button>
      <input ref={fileInput} type="file" className="hidden"
        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        onChange={e => void readFile(e.target.files?.[0])} />

      <div aria-live="polite">
        {busy && <p className="border-t border-portal-line px-4 py-3 text-[12px] text-portal-sec">{t('ki.reading')}</p>}
        {error && <p className="border-t border-portal-line px-4 py-3 text-[12px] text-amber-400">{error}</p>}
        {applied && !source && <p className="border-t border-portal-line px-4 py-3 text-[12px] text-[#22C55E]">{t('ki.applied')}</p>}
      </div>

      {source && (
        <div className="border-t border-portal-line p-4">
          <p className="text-[12px] text-portal-sec">
            {source.kind === 'website' && t('ki.pagesRead', { n: source.pages.length })}
            {source.kind === 'website' && source.blockedByRobots > 0 && ` · ${t('ki.robots', { n: source.blockedByRobots })}`}
          </p>

          {proposed === 0 ? (
            <p className="mt-2 text-[12px] text-portal-sec">{t('ki.nothing')}</p>
          ) : (
            <>
              <p className="mt-2 text-[12px] text-portal-sec">{t('ki.review')}</p>

              {fields.length > 0 && (
                <section className="mt-4">
                  <h4 className="mb-2 text-[12px] font-medium text-portal-sec">{t('ki.fields')}</h4>
                  <ul className="-mx-4 divide-y divide-portal-line border-y border-portal-line">
                    {fields.map((f, i) => (
                      <li key={f.id} className="flex gap-3 px-4 py-3">
                        <Keep checked={f.keep} label={f.label} onChange={keep => setFields(l => l.map((x, j) => (j === i ? { ...x, keep } : x)))} />
                        <div className="min-w-0 flex-1">
                          <p className="mb-1 text-[12px] text-portal-sec">{f.label}</p>
                          <textarea rows={2} value={f.value} className={`${inputCls} resize-y`}
                            onChange={e => setFields(l => l.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                            <SourceLink href={f.sourceUrl} />
                            {(current[f.id] ?? '').trim() && (
                              <span className="text-[12px] text-amber-400/90">{t('ki.replaces', { value: current[f.id].slice(0, 80) })}</span>
                            )}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {items.length > 0 && (
                <section className="mt-4">
                  <h4 className="mb-2 text-[12px] font-medium text-portal-sec">{t('ki.items')}</h4>
                  <ul className="-mx-4 divide-y divide-portal-line border-y border-portal-line">
                    {items.map((it, i) => (
                      <li key={`${it.name}-${i}`} className="flex gap-3 px-4 py-3">
                        <Keep checked={it.keep} label={it.name} onChange={keep => setItems(l => l.map((x, j) => (j === i ? { ...x, keep } : x)))} />
                        <div className="min-w-0 flex-1">
                          <div className="grid grid-cols-[1fr_7rem] gap-2">
                            <input value={it.name} className={inputCls} aria-label={t('rc.kb.namePh')}
                              onChange={e => setItems(l => l.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                            <input value={it.price} className={inputCls} aria-label={t('rc.kb.pricePh')}
                              onChange={e => setItems(l => l.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} />
                          </div>
                          <div className="mt-1"><SourceLink href={it.sourceUrl} /></div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {faq.length > 0 && (
                <section className="mt-4">
                  <h4 className="mb-2 text-[12px] font-medium text-portal-sec">{t('ki.faq')}</h4>
                  <ul className="-mx-4 divide-y divide-portal-line border-y border-portal-line">
                    {faq.map((f, i) => (
                      <li key={`${f.q}-${i}`} className="flex gap-3 px-4 py-3">
                        <Keep checked={f.keep} label={f.q} onChange={keep => setFaq(l => l.map((x, j) => (j === i ? { ...x, keep } : x)))} />
                        <div className="min-w-0 flex-1 space-y-2">
                          <input value={f.q} className={inputCls} aria-label={t('rc.kb.qPh')}
                            onChange={e => setFaq(l => l.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} />
                          <textarea rows={2} value={f.a} className={`${inputCls} resize-y`} aria-label={t('rc.kb.aPh')}
                            onChange={e => setFaq(l => l.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} />
                          <SourceLink href={f.sourceUrl} />
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" onClick={apply} disabled={kept === 0}
                  className={primaryBtnCls}>
                  <Check size={13} aria-hidden="true" /> {t('ki.apply', { n: kept })}
                </button>
                <button type="button" onClick={reset}
                  className={ghostBtnCls}>
                  {t('ki.discard')}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
