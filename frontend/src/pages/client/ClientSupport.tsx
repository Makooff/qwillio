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

const CATEGORIES = [
  { id: 'general',   icon: HelpCircle, label: 'Général' },
  { id: 'billing',   icon: CreditCard, label: 'Facturation' },
  { id: 'technical', icon: Settings,   label: 'Technique' },
  { id: 'calls',     icon: Phone,      label: 'Appels & IA' },
];

const FAQ_ITEMS = [
  {
    category: 'general',
    q: 'Comment fonctionne le réceptionniste IA ?',
    a: "Votre réceptionniste IA répond aux appels entrants 24h/24 et 7j/7, qualifie les leads, prend des rendez-vous et transfère les appels urgents à votre équipe. Il utilise l'IA conversationnelle avancée pour des échanges naturels.",
  },
  {
    category: 'general',
    q: "Puis-je personnaliser l'IA ?",
    a: "Oui ! Allez dans la page Réceptionniste pour configurer le nom de votre entreprise et le numéro de transfert. Pour des personnalisations avancées (voix, script, horaires), contactez notre équipe support.",
  },
  {
    category: 'billing',
    q: 'Comment fonctionne la facturation ?',
    a: "Vous payez un abonnement mensuel, sans frais d'installation. Chaque forfait inclut un nombre de minutes par mois ; au-delà, les minutes supplémentaires sont facturées à l'usage. Vous pouvez changer de forfait, vers le haut ou vers le bas, depuis la page Facturation.",
  },
  {
    category: 'billing',
    q: 'Que se passe-t-il si je dépasse mon quota ?',
    a: "Votre réceptionniste continue de répondre. Les minutes au-delà de celles incluses sont facturées au tarif de dépassement de votre forfait, affiché sur la page Facturation. Si cela arrive souvent, un forfait supérieur revient moins cher à la minute.",
  },
  {
    category: 'technical',
    q: "Comment configurer le transfert d'appel ?",
    a: "Allez dans Réceptionniste IA et entrez votre numéro de transfert. Quand l'IA détecte qu'un appelant a besoin d'aide humaine, elle transfère automatiquement l'appel à ce numéro.",
  },
  {
    category: 'calls',
    q: 'Comment les leads sont-ils qualifiés ?',
    a: "L'IA évalue chaque appelant de 1 à 10 selon son intention, son engagement et les informations fournies. Les appelants avec un score ≥ 7 sont marqués comme leads qualifiés. Retrouvez-les dans la page Leads.",
  },
  {
    category: 'calls',
    q: 'Puis-je écouter les enregistrements ?',
    a: "Oui, allez dans Appels et cliquez sur n'importe quel appel pour voir ses détails, y compris l'enregistrement. Vous pouvez l'écouter directement dans le navigateur.",
  },
  {
    category: 'technical',
    q: 'Mes données sont-elles sécurisées ?',
    a: 'Absolument. Toutes les données sont chiffrées en transit et au repos. Vos enregistrements et données clients sont stockés de façon sécurisée et accessibles uniquement par vous.',
  },
];

/* Saisies : style canonique du design system (settings aesthetic). */
const inputCls = dsInputCls;

/* Tuile de catégorie active — décision 2026-10: plus de fond mauve (même
   lavé 10 %), juste le contour mauve; texte en `t.brandHi` (#8a6fff, ~5,4:1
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
          ? "L'envoi a échoué de notre côté. Votre message est conservé : réessayez dans un instant."
          : brut ?? (err instanceof Error ? err.message : "Échec de l'envoi"),
      );
    } finally {
      setSending(false);
    }
  };

  const filteredFaq = FAQ_ITEMS.filter(f => {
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
        <h1 className="text-[22px] font-semibold text-[#F5F5F7] tracking-tight">Aide &amp; Support</h1>
        <p className="text-[12.5px] text-[#A1A1A8] mt-0.5">Trouvez des réponses ou contactez notre équipe</p>
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* FAQ */}
        <div className="lg:col-span-3">
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-6">
            <h2 className="text-sm font-semibold text-[#F5F5F7] mb-4 flex items-center gap-2">
              <BookOpen size={16} className="text-[#7349fe]" />
              Questions fréquentes
            </h2>

            <div className="relative mb-4">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#A1A1A8]" />
              <input
                type="text"
                placeholder="Rechercher dans la FAQ..."
                value={faqSearch}
                onChange={e => setFaqSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 text-sm rounded-xl border border-white/[0.07] bg-white/[0.02] text-[#F5F5F7] placeholder:text-white/35 focus:outline-none focus:border-q2-smoke-d transition-colors"
              />
            </div>

            <div className="flex gap-1.5 mb-4 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setFaqCategory('all')}
                aria-pressed={faqCategory === 'all'}
                className={`px-3 py-1.5 text-xs font-medium rounded-full whitespace-nowrap transition-colors ${
                  faqCategory === 'all' ? 'border' : 'bg-white/[0.04] text-[#A1A1A8] hover:text-[#F5F5F7]'
                }`}
                style={faqCategory === 'all' ? filterChipActive : undefined}
              >
                Tous
              </button>
              {CATEGORIES.map(c => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setFaqCategory(c.id)}
                  aria-pressed={faqCategory === c.id}
                  className={`px-3 py-1.5 text-xs font-medium rounded-full whitespace-nowrap transition-colors flex items-center gap-1.5 ${
                    faqCategory === c.id ? 'border' : 'bg-white/[0.04] text-[#A1A1A8] hover:text-[#F5F5F7]'
                  }`}
                  style={faqCategory === c.id ? filterChipActive : undefined}
                >
                  <c.icon size={11} />
                  {c.label}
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
                    className="w-full flex items-center justify-between px-4 py-3.5 text-left text-sm font-medium text-[#F5F5F7] hover:bg-white/[0.04] transition-colors"
                  >
                    <span className="pr-4">{faq.q}</span>
                    {openFaq === i
                      ? <ChevronUp size={15} className="text-[#A1A1A8] flex-shrink-0" />
                      : <ChevronDown size={15} className="text-[#A1A1A8] flex-shrink-0" />}
                  </button>
                  <AnimatePresence>
                    {openFaq === i && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
                        <div className="px-4 pb-4 pt-0">
                          <p className="text-sm text-[#A1A1A8] leading-relaxed">{faq.a}</p>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ))}
              {filteredFaq.length === 0 && (
                <p className="text-sm text-[#A1A1A8] text-center py-6">Aucun résultat</p>
              )}
            </div>
          </div>
        </div>

        {/* Contact form */}
        <div className="lg:col-span-2">
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-6 sticky top-20">
            <h2 className="text-sm font-semibold text-[#F5F5F7] mb-4 flex items-center gap-2">
              <MessageCircle size={16} className="text-[#7349fe]" />
              Contacter le support
            </h2>

            {sent ? (
              <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-center py-8">
                <div className="w-14 h-14 rounded-2xl bg-emerald-400/10 flex items-center justify-center mx-auto mb-4">
                  <Send size={26} className="text-emerald-400" />
                </div>
                <p className="text-base font-semibold text-[#F5F5F7] mb-1">Message envoyé !</p>
                <p className="text-sm text-[#A1A1A8] mb-4">Nous vous répondrons dans les 24h</p>
                <button type="button" onClick={() => setSent(false)} className="text-sm text-[#7349fe] hover:underline">
                  Envoyer un autre message
                </button>
              </motion.div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="text-xs text-[#A1A1A8] mb-1.5 block">Catégorie</label>
                  <div className="grid grid-cols-2 gap-2">
                    {CATEGORIES.map(c => (
                      <button key={c.id} type="button" onClick={() => setCategory(c.id)}
                        aria-pressed={category === c.id}
                        className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-full border transition-colors ${
                          category === c.id ? '' : 'border-white/[0.07] text-[#A1A1A8] hover:bg-white/[0.04]'
                        }`}
                        style={category === c.id ? categoryTileActive : undefined}
                      >
                        <c.icon size={13} />
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs text-[#A1A1A8] mb-1.5 block">Sujet</label>
                  <input type="text" value={subject} onChange={e => setSubject(e.target.value)}
                    required placeholder="Décrivez brièvement votre problème"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="text-xs text-[#A1A1A8] mb-1.5 block">Message</label>
                  <textarea value={message} onChange={e => setMessage(e.target.value)}
                    required rows={5} placeholder="Décrivez votre problème en détail..."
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
                  {sending ? 'Envoi...' : 'Envoyer le message'}
                </Button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
