import { Link } from 'react-router-dom';
import { pro } from '../../styles/pro-theme';
import { Calendar, ChevronRight, Eye, Mail, Phone, Clock, CreditCard, Users, AlertTriangle, Sparkles, Check } from '../icons';

/**
 * « À faire aujourd'hui » : la première chose de l'accueil admin. Chaque ligne
 * mène à l'endroit où l'on règle la chose, et une ligne vide ne s'affiche pas.
 * Les données viennent de `/admin/today`, la même lecture que l'agent.
 */

export interface TodayBriefing {
  rendezVousSous24h?: Array<{ commerce: string; quand: string; lieu?: string }>;
  prospectsSurLeurPage?: Array<{ commerce: string }>;
  reponsesDeProspects?: Array<{ commerce: string }>;
  rappelsDus?: Array<{ prospectId: string; commerce: string; telephone?: string | null; le?: string | null; note?: string | null }>;
  prochainesActionsDues?: Array<{ prospectId: string; commerce: string; action?: string | null }>;
  essaisQuiFinissent?: Array<{ clientId: string; commerce: string; fin?: string | null }>;
  paiementsEnEchec?: Array<{ clientId: string; commerce: string }>;
  clientsSansAppel7j?: Array<{ clientId: string; commerce: string }>;
  lignesAReparer?: number;
  erreursServeur?: number;
  postReseauxDuJour?: { heure?: string; titre?: string; aucunAujourdhui?: boolean } | null;
}

interface Item { key: string; icon: typeof Phone; label: string; detail?: string; to: string; tone?: 'bad' | 'warn' }

const names = (rows: Array<{ commerce: string }>, max = 3) =>
  rows.slice(0, max).map(r => r.commerce).join(', ') + (rows.length > max ? ` et ${rows.length - max} autre${rows.length - max > 1 ? 's' : ''}` : '');

export function todayItems(b: TodayBriefing | null | undefined): Item[] {
  if (!b) return [];
  const items: Item[] = [];
  if (b.rendezVousSous24h?.length) items.push({
    key: 'meetings', icon: Calendar, to: '/admin/prospection',
    label: b.rendezVousSous24h.length > 1 ? `${b.rendezVousSous24h.length} rendez-vous sous 24 h` : `Rendez-vous ${b.rendezVousSous24h[0].quand}`, detail: names(b.rendezVousSous24h),
  });
  if (b.reponsesDeProspects?.length) items.push({
    key: 'replies', icon: Mail, to: '/admin/prospection',
    label: b.reponsesDeProspects.length > 1 ? `${b.reponsesDeProspects.length} prospects ont répondu` : '1 prospect a répondu', detail: names(b.reponsesDeProspects),
  });
  if (b.prospectsSurLeurPage?.length) items.push({
    key: 'visitors', icon: Eye, to: '/admin/prospection',
    label: b.prospectsSurLeurPage.length > 1 ? `${b.prospectsSurLeurPage.length} prospects ont ouvert leur page` : '1 prospect a ouvert sa page', detail: names(b.prospectsSurLeurPage),
  });
  const due = [...(b.rappelsDus ?? []), ...(b.prochainesActionsDues ?? [])];
  if (b.paiementsEnEchec?.length) items.push({
    key: 'pay', icon: CreditCard, tone: 'bad', to: '/admin/clients',
    label: `${b.paiementsEnEchec.length} paiement${b.paiementsEnEchec.length > 1 ? 's' : ''} en échec`, detail: names(b.paiementsEnEchec),
  });
  if (b.lignesAReparer) items.push({
    key: 'lines', icon: AlertTriangle, tone: 'bad', to: '/admin/lignes',
    label: `${b.lignesAReparer} ligne${b.lignesAReparer > 1 ? 's' : ''} à réparer`,
  });
  if (due.length) items.push({
    key: 'callbacks', icon: Phone, to: '/admin/call-list',
    label: `${due.length} rappel${due.length > 1 ? 's' : ''} à faire`, detail: names(due),
  });
  if (b.essaisQuiFinissent?.length) items.push({
    key: 'trials', icon: Clock, tone: 'warn', to: '/admin/clients',
    label: b.essaisQuiFinissent.length > 1 ? `${b.essaisQuiFinissent.length} essais qui finissent` : '1 essai qui finit', detail: names(b.essaisQuiFinissent),
  });
  if (b.clientsSansAppel7j?.length) items.push({
    key: 'silent', icon: Users, tone: 'warn', to: '/admin/clients',
    label: `${b.clientsSansAppel7j.length} client${b.clientsSansAppel7j.length > 1 ? 's' : ''} sans appel depuis 7 jours`, detail: names(b.clientsSansAppel7j),
  });
  if (b.postReseauxDuJour && !b.postReseauxDuJour.aucunAujourdhui && b.postReseauxDuJour.titre) items.push({
    key: 'post', icon: Sparkles, to: '/admin',
    label: 'Post réseaux du jour', detail: [b.postReseauxDuJour.heure, b.postReseauxDuJour.titre].filter(Boolean).join(' · '),
  });
  if (b.erreursServeur) items.push({
    key: 'errors', icon: AlertTriangle, to: '/admin/settings',
    label: `${b.erreursServeur} erreur${b.erreursServeur > 1 ? 's' : ''} serveur non résolue${b.erreursServeur > 1 ? 's' : ''}`,
  });
  return items;
}

export default function TodayPanel({ briefing, loading }: { briefing: TodayBriefing | null; loading: boolean }) {
  const items = todayItems(briefing);
  return (
    <section aria-label="À faire aujourd’hui" className="rounded-2xl overflow-hidden" style={{ background: pro.panel, border: `1px solid ${pro.border}` }}>
      <div className="flex items-center justify-between px-4 sm:px-5 pt-4 pb-3">
        <h2 className="text-[15px] font-semibold" style={{ color: pro.text }}>À faire aujourd’hui</h2>
        {!loading && items.length > 0 && (
          <span className="text-[12px] tabular-nums" style={{ color: pro.textTer }}>{items.length}</span>
        )}
      </div>
      {loading ? (
        <div className="px-4 sm:px-5 pb-5 flex flex-col gap-2" aria-hidden="true">
          {[0, 1].map(i => <div key={i} className="h-12 rounded-xl animate-pulse" style={{ background: 'rgba(255,255,255,0.03)' }} />)}
        </div>
      ) : items.length === 0 ? (
        <p className="px-4 sm:px-5 pb-5 flex items-center gap-2 text-[13.5px]" style={{ color: pro.textSec }}>
          <Check size={15} aria-hidden="true" /> Rien d’urgent. Tout tourne.
        </p>
      ) : (
        <ul>
          {items.map(item => {
            const Icon = item.icon;
            const color = item.tone === 'bad' ? pro.bad : item.tone === 'warn' ? pro.warn : pro.textSec;
            return (
              <li key={item.key} style={{ borderTop: `1px solid ${pro.border}` }}>
                <Link
                  to={item.to}
                  className="group flex items-center gap-3 px-4 sm:px-5 min-h-[56px] py-2.5 transition-colors hover:bg-portal-field active:bg-portal-field"
                >
                  <span className="w-8 h-8 shrink-0 grid place-items-center rounded-lg" style={{ background: 'rgba(255,255,255,0.04)', color }}>
                    <Icon size={15} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-medium" style={{ color: pro.text }}>{item.label}</span>
                    {item.detail && <span className="block text-[12px] truncate" style={{ color: pro.textTer }}>{item.detail}</span>}
                  </span>
                  <ChevronRight size={16} className="shrink-0 transition-transform duration-150 [@media(hover:hover)]:group-hover:translate-x-0.5" style={{ color: pro.textTer }} aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
