import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Send, ChevronDown, ChevronUp, HelpCircle, MessageCircle,
  Search, BookOpen, Phone, Settings, CreditCard,
} from '../../components/icons';
import api from '../../services/api';
import Button from '../../components/ui/Button';
import { inputCls as dsInputCls } from '../../styles/design-system';
import { t } from '../../styles/admin-theme';
import { usePortalT, type PortalKey } from '../../locales/portal';

const CATEGORIES = [
  { id: 'general',   icon: HelpCircle },
  { id: 'billing',   icon: CreditCard },
  { id: 'technical', icon: Settings },
  { id: 'calls',     icon: Phone },
];

const FAQ_ITEMS: { category: string; k: string }[] = [
  { category: 'general', k: 'how' },
  { category: 'general', k: 'custom' },
  { category: 'billing', k: 'billing' },
  { category: 'billing', k: 'quota' },
  { category: 'technical', k: 'transfer' },
  { category: 'calls', k: 'leads' },
  { category: 'calls', k: 'recordings' },
  { category: 'technical', k: 'security' },
];

/* Saisies : style canonique du design system (settings aesthetic). */
const inputCls = dsInputCls;

/* Tuile de catégorie active — décision 2026-10: plus de fond mauve (même
   lavé 10 %), juste le contour mauve; texte en `t.brandHi` (#F5F5F7, ~5,4:1
   sur le fond sombre, AA) et non `t.brand` (~3,9:1, insuffisant). */
const categoryTileActive = {
  border: `1px solid ${t.brand}`,
  background: 'transparent',
  color: t.brandHi,
} as const;

/* Puce de filtre FAQ active — même règle: contour mauve, pas de remplissage. */
const filterChipActive = {
  border: `1px solid ${t.brand}`,
  background: 'transparent',
  color: t.brandHi,
} as const;

export default function ClientSupport() {
  /* `t` est déjà le thème admin dans ce fichier. */
  const { t: tr } = usePortalT();
  const catLabel = (id: string) => tr(`sup.cat.${id}` as PortalKey);
  const faqItems = FAQ_ITEMS.map(f => ({ category: f.category, q: tr(`sup.faq.${f.k}.q` as PortalKey), a: tr(`sup.faq.${f.k}.a` as PortalKey) }));
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState('general');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [faqSearch, setFaqSearch] = useState('');
  const [faqCategory, setFaqCategory] = useState('all');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) return;
    setSending(true);
    setError('');
    try {
      await api.post('/my-dashboard/support', { subject: `[${category}] ${subject}`, message });
      setSent(true);
      setSubject('');
      setMessage('');
    } catch (err: unknown) {
      const errData = (err as { response?: { data?: { error?: string | { message?: string } } } })?.response?.data?.error;
      /* Le backend renvoie un CODE stable (502 `email_send_failed`), jamais le
         message brut du fournisseur. L'écran le traduit; la saisie est
         conservée plus haut, donc corriger et renvoyer coûte un clic. */
      const brut = typeof errData === 'string'
        ? errData
        : (errData as { message?: string } | undefined)?.message;
      setError(
        brut === 'email_send_failed'
          ? tr('sup.sendFailed')
          : brut ?? (err instanceof Error ? err.message : tr('sup.sendError')),
      );
    } finally {
      setSending(false);
    }
  };

  const filteredFaq = faqItems.filter(f => {
    if (faqCategory !== 'all' && f.category !== faqCategory) return false;
    if (faqSearch) {
      const q = faqSearch.toLowerCase();
      return f.q.toLowerCase().includes(q) || f.a.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div>
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="mb-6">
        <h1 className="max-md:sr-only text-[22px] font-semibold text-portal-ink tracking-tight">{tr('sup.title')}</h1>
        <p className="text-[12.5px] text-portal-sec mt-0.5">{tr('sup.subtitle')}</p>
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* FAQ */}
        <div className="lg:col-span-3">
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-6">
            <h2 className="text-sm font-semibold text-portal-ink mb-4 flex items-center gap-2">
              <BookOpen size={16} className="text-portal-ink" />
              {tr('sup.faq')}
            </h2>

            <div className="relative mb-4">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-portal-sec" />
              <input
                type="text"
                placeholder={tr('sup.searchPh')}
                value={faqSearch}
                onChange={e => setFaqSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 text-sm rounded-xl border border-white/[0.07] bg-white/[0.02] text-portal-ink placeholder:text-portal-ter focus:outline-none focus:border-white/[0.16] transition-colors"
              />
            </div>

            <div className="flex gap-1.5 mb-4 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setFaqCategory('all')}
                aria-pressed={faqCategory === 'all'}
                className={`px-3 py-1.5 text-xs font-medium rounded-full whitespace-nowrap transition-colors ${
                  faqCategory === 'all' ? 'border' : 'bg-white/[0.04] text-portal-sec hover:text-portal-ink'
                }`}
                style={faqCategory === 'all' ? filterChipActive : undefined}
              >
                {tr('sup.all')}
              </button>
              {CATEGORIES.map(c => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setFaqCategory(c.id)}
                  aria-pressed={faqCategory === c.id}
                  className={`px-3 py-1.5 text-xs font-medium rounded-full whitespace-nowrap transition-colors flex items-center gap-1.5 ${
                    faqCategory === c.id ? 'border' : 'bg-white/[0.04] text-portal-sec hover:text-portal-ink'
                  }`}
                  style={faqCategory === c.id ? filterChipActive : undefined}
                >
                  <c.icon size={11} />
                  {catLabel(c.id)}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              {filteredFaq.map((faq, i) => (
                <div key={i} className="rounded-xl border border-white/[0.07] bg-white/[0.02] overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={openFaq === i}
                    onClick={() => setOpenFaq(openFaq === i ? null : i)}
                    className="w-full flex items-center justify-between px-4 py-3.5 text-left text-sm font-medium text-portal-ink hover:bg-white/[0.04] transition-colors"
                  >
                    <span className="pr-4">{faq.q}</span>
                    {openFaq === i
                      ? <ChevronUp size={15} className="text-portal-sec flex-shrink-0" />
                      : <ChevronDown size={15} className="text-portal-sec flex-shrink-0" />}
                  </button>
                  <AnimatePresence>
                    {openFaq === i && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
                        <div className="px-4 pb-4 pt-0">
                          <p className="text-sm text-portal-sec leading-relaxed">{faq.a}</p>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ))}
              {filteredFaq.length === 0 && (
                <p className="text-sm text-portal-sec text-center py-6">{tr('sup.noResult')}</p>
              )}
            </div>
          </div>
        </div>

        {/* Contact form */}
        <div className="lg:col-span-2">
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-6 sticky top-20">
            <h2 className="text-sm font-semibold text-portal-ink mb-4 flex items-center gap-2">
              <MessageCircle size={16} className="text-portal-ink" />
              {tr('sup.contact')}
            </h2>

            {sent ? (
              <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-center py-8">
                <div className="w-14 h-14 rounded-2xl bg-emerald-400/10 flex items-center justify-center mx-auto mb-4">
                  <Send size={26} className="text-emerald-400" />
                </div>
                <p className="text-base font-semibold text-portal-ink mb-1">{tr('sup.sent')}</p>
                <p className="text-sm text-portal-sec mb-4">{tr('sup.reply24')}</p>
                <button type="button" onClick={() => setSent(false)} className="text-sm text-portal-ink hover:underline">
                  {tr('sup.another')}
                </button>
              </motion.div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="text-xs text-portal-sec mb-1.5 block">{tr('sup.category')}</label>
                  <div className="grid grid-cols-2 gap-2">
                    {CATEGORIES.map(c => (
                      <button key={c.id} type="button" onClick={() => setCategory(c.id)}
                        aria-pressed={category === c.id}
                        className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-full border transition-colors ${
                          category === c.id ? '' : 'border-white/[0.07] text-portal-sec hover:bg-white/[0.04]'
                        }`}
                        style={category === c.id ? categoryTileActive : undefined}
                      >
                        <c.icon size={13} />
                        {catLabel(c.id)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs text-portal-sec mb-1.5 block">{tr('sup.subject')}</label>
                  <input type="text" value={subject} onChange={e => setSubject(e.target.value)}
                    required placeholder={tr('sup.subjectPh')}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="text-xs text-portal-sec mb-1.5 block">{tr('sup.message')}</label>
                  <textarea value={message} onChange={e => setMessage(e.target.value)}
                    required rows={5} placeholder={tr('sup.messagePh')}
                    className={inputCls + ' resize-none'}
                  />
                </div>
                {error && (
                  <p role="alert" className="text-sm" style={{ color: t.danger }}>{error}</p>
                )}
                <Button
                  type="submit"
                  loading={sending}
                  icon={<Send size={14} />}
                  style={{ width: '100%' }}
                >
                  {sending ? tr('sup.sending') : tr('sup.send')}
                </Button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
