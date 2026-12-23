import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Phone, Mail, FileText, TrendingUp, MessageSquare, Calendar, Loader2 } from '../../components/icons';
import api from '../../services/api';
import PageHeader from '../../components/dashboard/PageHeader';
import EmptyState from '../../components/client-dashboard/EmptyState';
import { usePortalT, type PortalKey } from '../../locales/portal';

type ActivityType = 'call' | 'email' | 'note' | 'deal_update' | 'sms';

interface Activity {
  id: string;
  type: ActivityType;
  contactName: string;
  description: string;
  timestamp: string;
  date: string;
  month: string;
}

interface RawActivity {
  id: string;
  type?: string;
  contactName?: string;
  description?: string;
  createdAt: string;
  contact?: { name?: string };
}

/* Les teintes par type. Elles etaient en palette CLAIRE (`bg-amber-50`,
   `text-emerald-700`, ...): sur le noir du portail, la pastille active
   ressortait en aplat lumineux avec une encre sombre dessus, illisible.
   Chaque type garde son sens, mais en voile a 12 % avec l'encre a pleine
   teinte, la meme grammaire que les etats de la page Leads.
   Le vocabulaire suit aussi la marque: l'appel et l'email prennent les deux
   mauves Qwillio au lieu d'un bleu et d'un violet Tailwind qui
   n'appartenaient a rien. */
const TYPE_CONFIG: Record<ActivityType, { label: PortalKey; icon: React.ElementType; bg: string; text: string; iconColor: string }> = {
  call:        { label: 'crm.type.call', icon: Phone,         bg: 'bg-portal-raise', text: 'text-portal-ink', iconColor: 'text-portal-ink' },
  email:       { label: 'crm.type.email', icon: Mail,          bg: 'bg-portal-raise', text: 'text-portal-ink', iconColor: 'text-portal-ink' },
  note:        { label: 'crm.type.note', icon: FileText,      bg: 'bg-[#f59e0b]/[0.12]', text: 'text-[#f59e0b]', iconColor: 'text-[#f59e0b]' },
  deal_update: { label: 'crm.type.deal_update', icon: TrendingUp,    bg: 'bg-[#34d399]/[0.12]', text: 'text-[#34d399]', iconColor: 'text-[#34d399]' },
  sms:         { label: 'crm.type.sms', icon: MessageSquare, bg: 'bg-[#38bdf8]/[0.12]', text: 'text-[#38bdf8]', iconColor: 'text-[#38bdf8]' },
};

export default function CrmActivities() {
  const { t, locale } = usePortalT();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<ActivityType | ''>('');

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const params: Record<string, string> = { limit: '50' };
        if (typeFilter) params.type = typeFilter;
        const { data } = await api.get('/crm/activities', { params });
        const mapped = (data.activities || []).map((a: RawActivity): Activity => {
          const d = new Date(a.createdAt);
          return {
            id: a.id,
            type: (a.type || 'note') as ActivityType,
            contactName: a.contactName || a.contact?.name || t('crm.unknownContact'),
            description: a.description || '',
            timestamp: d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
            date: d.toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
            month: d.toLocaleDateString(locale, { month: 'long' }),
          };
        });
        setActivities(mapped);
      } catch {
        // keep current
      } finally {
        setLoading(false);
      }
    })();
  }, [typeFilter, t, locale]);

  // Group by date
  const grouped: Record<string, Activity[]> = {};
  activities.forEach(a => {
    if (!grouped[a.date]) grouped[a.date] = [];
    grouped[a.date].push(a);
  });

  const typeCounts: Record<string, number> = {};
  activities.forEach(a => { typeCounts[a.type] = (typeCounts[a.type] || 0) + 1; });

  return (
    <div>
      {/* La MEME entete que le reste du portail: titre en 22px semibold, et
          non plus un `text-2xl font-semibold` propre a cette page. */}
      <PageHeader
        title={t('crm.act.title')}
        subtitle={activities.length > 1 ? t('crm.act.countN', { n: activities.length }) : activities.length === 1 ? t('crm.act.count1') : t('crm.act.count0')}
      />

      {/* Les types restent des PASTILLES et ne passent pas par la rangee de
          chiffres partagee: ils sont six avec « Tout », or cette rangee se
          cale sur cinq colonnes au maximum et le sixieme retomberait seul a
          la ligne. Une pastille filtre, un chiffre se compare: ce ne sont pas
          les memes objets. */}
      <div className="flex flex-wrap gap-2 mb-6">
        <button
          type="button"
          onClick={() => setTypeFilter('')}
          aria-pressed={typeFilter === ''}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
            typeFilter === '' ? 'bg-portal-ink text-portal-bg border-portal-ink' : 'bg-portal-field border-portal-line text-portal-sec hover:bg-portal-raise'
          }`}
        >
          {t('crm.act.all', { n: activities.length })}
        </button>
        {(Object.keys(TYPE_CONFIG) as ActivityType[]).map(type => {
          const cfg = TYPE_CONFIG[type];
          const Icon = cfg.icon;
          return (
            <button
              key={type}
              type="button"
              onClick={() => setTypeFilter(type)}
              aria-pressed={typeFilter === type}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                typeFilter === type ? 'bg-portal-ink text-portal-bg border-portal-ink' : 'bg-portal-field border-portal-line text-portal-sec hover:bg-portal-raise'
              }`}
            >
              <Icon size={12} /> {t(cfg.label)} ({typeCounts[type] || 0})
            </button>
          );
        })}
      </div>

      {/* Loading */}
      {loading ? (
        <div className="py-16 text-center">
          <Loader2 size={24} className="mx-auto text-portal-ink mb-3" />
          <p className="text-[13px] text-portal-sec">{t('crm.act.loading')}</p>
        </div>
      ) : Object.keys(grouped).length === 0 ? (
        /* Le meme etat vide que les autres pages: une icone, un titre, une
           phrase qui dit ce qui le remplira. Ici il n'y avait qu'une ligne
           grise, sans dire d'ou vient l'activite. */
        <EmptyState
          icon={Calendar}
          title={t('crm.act.emptyTitle')}
          description={t('crm.act.emptyDesc')}
        />
      ) : (
        <div className="space-y-8">
          {Object.entries(grouped).map(([date, items]) => (
            <div key={date}>
              {/* Date separator */}
              <div className="flex items-center gap-3 mb-4">
                <div className="h-px flex-1 bg-portal-raise" />
                <span className="text-xs font-semibold text-portal-sec px-2">{date}</span>
                <div className="h-px flex-1 bg-portal-raise" />
              </div>

              {/* Activity items */}
              <div className="relative pl-6">
                {/* Timeline line */}
                <div className="absolute left-3 top-0 bottom-0 w-px bg-portal-raise" />

                <div className="space-y-3">
                  {items.map((activity, idx) => {
                    const cfg = TYPE_CONFIG[activity.type] || TYPE_CONFIG.note;
                    const Icon = cfg.icon;
                    return (
                      <motion.div
                        key={activity.id}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: idx * 0.04 }}
                        className="relative flex gap-3 group"
                      >
                        {/* Icon dot */}
                        <div className={`absolute -left-6 w-6 h-6 rounded-full ${cfg.bg} border-2 border-white flex items-center justify-center flex-shrink-0 shadow-sm`}>
                          <Icon size={11} className={cfg.iconColor} />
                        </div>

                        {/* Content card */}
                        <div className="flex-1 rounded-2xl border border-portal-line bg-portal-card px-4 py-3 hover:bg-portal-field hover:border-portal-line-strong transition-colors">
                          <div className="flex items-start justify-between gap-2 mb-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`text-[12px] font-medium px-2 py-0.5 rounded-full ${cfg.bg} ${cfg.text}`}>
                                {t(cfg.label)}
                              </span>
                              <span className="text-[13px] font-semibold text-portal-ink">{activity.contactName}</span>
                            </div>
                            <span className="text-[12px] text-portal-sec flex-shrink-0">{activity.timestamp}</span>
                          </div>
                          <p className="text-[12px] text-portal-sec leading-relaxed">{activity.description}</p>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
