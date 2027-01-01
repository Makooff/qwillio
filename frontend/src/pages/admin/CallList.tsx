import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import api from '../../services/api';
import { pro } from '../../styles/pro-theme';
import { PageHeader, BarLine, Card, SectionHead, IconBtn, GhostBtn, PrimaryBtn, Pill } from '../../components/pro/ProBlocks';
import { RefreshCw, Phone, Mail, MessageSquare, X, ChevronDown, Loader2, Search } from '../../components/icons';
import { useToast } from '../../hooks/useToast';
import ToastContainer from '../../components/ui/Toast';
import CallLogger, { OBJECTION_LABEL, OUTCOME_COLOR, OUTCOME_LABEL, type CallLog, type Outcome } from '../../components/admin/prospecting/CallLogger';
import { iconBtn, iconBtnStyle, NICHE_LABEL, telHref } from '../../components/admin/prospecting/shared';
import OutreachSheet, { type OutreachChannel } from '../../components/admin/OutreachSheet';

/**
 * « À appeler » : les prospects choisis depuis la recherche, et ce que chaque
 * appel a donné.
 *
 * La page fait deux choses. Elle sert de file de travail (appeler, écrire,
 * noter), et elle rend ce qui en sort : quelle heure décroche, quel refus
 * revient, quel métier répond. Sans la seconde moitié, les notes ne servent
 * qu'à celui qui les relit ; avec elle, elles disent quoi changer.
 */

interface Row {
  id: string; businessName: string; niche?: string | null; city?: string | null; phone?: string | null; email?: string | null;
  contactName?: string | null; address?: string | null;
  status: string; notes?: string | null; callAttempts: number; nextActionDate?: string | null;
  lastLog: CallLog | null; logCount: number;
}
interface Bucket { key: string; calls: number; reached: number; meetings: number }
interface Stats {
  days: number; calls: number; reached: number; meetings: number;
  reachRate: number | null; meetingRate: number | null;
  byOutcome: Array<{ key: string; count: number }>;
  byObjection: Array<{ key: string; count: number }>;
  byWindow: Bucket[];
  byNiche: Bucket[];
}

/** Ordre de travail : les rappels dus d'abord, puis les jamais appelés, puis le reste, les rappels futurs en dernier. */
function workRank(row: { nextActionDate?: string | null; logCount: number }, now: number): number {
  const due = row.nextActionDate ? new Date(row.nextActionDate).getTime() : null;
  if (due !== null && due <= now) return 0;
  if (row.logCount === 0) return 1;
  if (due !== null) return 3;
  return 2;
}

const WINDOW_LABEL: Record<string, string> = {
  '07-09': '7 h à 9 h', '09-12': '9 h à 12 h', '12-14': '12 h à 14 h', '14-17': '14 h à 17 h', '17-19': '17 h à 19 h', autre: 'Autre heure',
};
const pct = (value: number | null) => (value === null ? '—' : `${(value * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`);

export default function AdminCallList() {
  const navigate = useNavigate();
  const { toasts, add: toast, remove } = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const [openId, setOpenId] = useState<string | null>(null);

  const [outreach, setOutreach] = useState<{ row: Row; channel: OutreachChannel } | null>(null);

  const loadStats = useCallback(() => {
    api.get('/prospects/call-list/stats?days=30').then(({ data }) => setStats(data)).catch(() => setStats(null));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const { data } = await api.get('/prospects/call-list');
      setRows(Array.isArray(data?.data) ? data.data : []);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
    loadStats();
  }, [loadStats]);

  useEffect(() => { load(); }, [load]);

  const open = (row: Row) => setOpenId(openId === row.id ? null : row.id);

  /** Le téléphone compose depuis le lien ; on ouvre la fiche pour que l'issue se note au retour. */
  const onDial = (row: Row) => { if (openId !== row.id) open(row); };

  const removeFromList = async (row: Row) => {
    setRows(rs => rs.filter(r => r.id !== row.id));
    try {
      await api.post(`/prospects/${row.id}/call-list`, { inList: false });
    } catch {
      toast('La fiche n’a pas pu être retirée.', 'error');
      load();
    }
  };

  const onLogged = (row: Row, { log, outcome, removedFromList }: { log: CallLog; outcome: Outcome; removedFromList: boolean }) => {
    toast(`${OUTCOME_LABEL[outcome]} · ${row.businessName}`);
    if (removedFromList) {
      setRows(rs => rs.filter(r => r.id !== row.id));
      setOpenId(null);
    } else {
      setRows(rs => rs.map(r => (r.id === row.id
        ? { ...r, lastLog: log, logCount: r.logCount + 1, callAttempts: r.callAttempts + 1, nextActionDate: log.callbackAt }
        : r)));
    }
    loadStats();
  };

  /* Un objet STABLE : la feuille d'envoi se réinitialise quand sa cible change,
     et une cible recréée à chaque rendu effacerait la saisie en cours. */
  const outreachTarget = useMemo(() => (outreach ? {
    id: outreach.row.id,
    businessName: outreach.row.businessName,
    email: outreach.row.email ?? undefined,
    phone: outreach.row.phone ?? undefined,
    city: outreach.row.city ?? undefined,
  } : null), [outreach]);

  const orderedRows = useMemo(() => {
    const now = Date.now();
    return rows
      .map((row, i) => ({ row, i, rank: workRank(row, now) }))
      .sort((a, b) => a.rank - b.rank || a.i - b.i)
      .map(x => x.row);
  }, [rows]);
  const dueCount = useMemo(() => rows.filter(r => workRank(r, Date.now()) === 0).length, [rows]);

  const maxWindow = Math.max(0, ...(stats?.byWindow ?? []).map(w => w.calls));
  const maxObjection = Math.max(0, ...(stats?.byObjection ?? []).map(o => o.count));
  const maxNiche = Math.max(0, ...(stats?.byNiche ?? []).map(n => n.calls));

  return (
    <div className="space-y-6 max-w-[1100px]">
      <ToastContainer toasts={toasts} remove={remove} />

      <PageHeader
        title="À appeler"
        subtitle="Vos prospects choisis, et ce que chaque appel a donné."
        right={
          <div className="flex items-center gap-2">
            <GhostBtn size="sm" onClick={() => navigate('/admin/leads')}><Search size={12} /> <span className="sr-only sm:not-sr-only">Chercher des prospects</span></GhostBtn>
            <IconBtn onClick={load} title="Actualiser"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /></IconBtn>
          </div>
        }
      />

      {/* ── La file ── */}
      <section>
        <SectionHead title={rows.length
          ? `${rows.length} à appeler${dueCount ? `, dont ${dueCount} rappel${dueCount > 1 ? 's' : ''} dû${dueCount > 1 ? 's' : ''}` : ''}`
          : 'La liste'} />
        <Card>
          {loading ? (
            <div className="py-16 grid place-items-center"><Loader2 size={18} className="animate-spin" style={{ color: pro.textTer }} /></div>
          ) : failed ? (
            <div className="px-5 py-12 text-center">
              <p className="text-[13.5px]" style={{ color: pro.text }}>La liste n’a pas pu être chargée.</p>
              <div className="mt-4 inline-block"><GhostBtn size="sm" onClick={load}>Réessayer</GhostBtn></div>
            </div>
          ) : rows.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <p className="text-[14px] font-medium" style={{ color: pro.text }}>Aucun prospect dans la liste.</p>
              <p className="text-[12.5px] mt-1.5 max-w-[26rem] mx-auto leading-relaxed" style={{ color: pro.textSec }}>
                Dans la recherche, le bouton « + » d’une ligne l’ajoute ici. Préparez quarante fiches d’une même commune avant une séance.
              </p>
              <div className="mt-5 inline-block"><PrimaryBtn size="sm" onClick={() => navigate('/admin/leads')}><Search size={12} /> Chercher des prospects</PrimaryBtn></div>
            </div>
          ) : (
            <ul>
              {orderedRows.map(row => {
                const href = telHref(row.phone);
                const isOpen = openId === row.id;
                const due = row.nextActionDate ? new Date(row.nextActionDate) : null;
                return (
                  <li key={row.id} className="border-b last:border-0" style={{ borderColor: pro.border }}>
                    {/* En étroit, le nom prend sa ligne et les boutons passent dessous : un nom coupé à dix lettres ne dit pas qui on appelle. */}
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-2.5 px-4 py-3">
                      <button
                        type="button"
                        onClick={() => open(row)}
                        aria-expanded={isOpen}
                        className="basis-full sm:basis-0 sm:flex-1 min-w-0 text-left flex items-center gap-3"
                      >
                        <ChevronDown
                          size={14}
                          className="flex-shrink-0 transition-transform duration-150 ease-out"
                          style={{ color: pro.textTer, transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)' }}
                        />
                        <span className="min-w-0">
                          <span className="block text-[13.5px] font-medium truncate" style={{ color: pro.text }}>{row.businessName}</span>
                          <span className="block text-[12px] truncate" style={{ color: pro.textTer }}>
                            {[
                              row.city,
                              row.phone,
                              row.logCount ? `${row.logCount} appel${row.logCount > 1 ? 's' : ''}` : 'jamais appelé',
                              due ? `rappeler ${format(due, "EEEE d MMM 'à' HH'h'mm", { locale: fr })}` : null,
                            ].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                      </button>

                      {row.lastLog && (
                        <span className="hidden sm:inline-flex">
                          <Pill color={OUTCOME_COLOR[row.lastLog.outcome] ?? 'neutral'}>{OUTCOME_LABEL[row.lastLog.outcome] ?? row.lastLog.outcome}</Pill>
                        </span>
                      )}

                      <div className="flex items-center gap-1.5 flex-shrink-0 ml-auto pl-[26px] sm:pl-0">
                        {href ? (
                          <a href={href} onClick={() => onDial(row)} title={`Appeler ${row.phone}`} aria-label={`Appeler ${row.businessName}`}
                             className={iconBtn} style={{ ...iconBtnStyle, borderColor: pro.accentBrd, color: pro.accentHi }}>
                            <Phone size={14} />
                          </a>
                        ) : (
                          <span className={`${iconBtn} opacity-30`} title="Pas de numéro" style={iconBtnStyle}><Phone size={14} /></span>
                        )}
                        <button type="button" onClick={() => setOutreach({ row, channel: 'email' })} title="Écrire un mail"
                                aria-label={`Écrire un mail à ${row.businessName}`} className={iconBtn} style={{ ...iconBtnStyle, opacity: row.email ? 1 : 0.45 }}>
                          <Mail size={14} />
                        </button>
                        <button type="button" onClick={() => setOutreach({ row, channel: 'sms' })} title="Envoyer un SMS"
                                aria-label={`Envoyer un SMS à ${row.businessName}`} className={iconBtn} style={iconBtnStyle}>
                          <MessageSquare size={14} />
                        </button>
                        <button type="button" onClick={() => removeFromList(row)} title="Retirer de la liste"
                                aria-label={`Retirer ${row.businessName} de la liste`} className={iconBtn} style={{ ...iconBtnStyle, color: pro.textTer }}>
                          <X size={14} />
                        </button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="px-4 pb-5 pt-1 sm:pl-11">
                        <CallLogger prospect={row} onLogged={r => onLogged(row, r)} onError={m => toast(m, 'error')} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </section>

      {/* ── Ce qui marche ── */}
      <section>
        <SectionHead title="Ce qui marche, sur 30 jours" />
        <Card>
          {!stats || stats.calls === 0 ? (
            <p className="px-5 py-8 text-[13px] leading-relaxed" style={{ color: pro.textSec }}>
              Rien à lire pour l’instant. Chaque appel consigné alimente cette partie : l’heure qui décroche, le refus qui revient, le métier qui répond.
            </p>
          ) : (
            <div className="p-5 space-y-6">
              <p className="text-[14px] leading-relaxed" style={{ color: pro.text }}>
                <strong className="font-semibold tabular-nums">{stats.calls}</strong> appel{stats.calls > 1 ? 's' : ''},{' '}
                <strong className="font-semibold tabular-nums">{pct(stats.reachRate)}</strong> décrochés,{' '}
                <strong className="font-semibold tabular-nums">{stats.meetings}</strong> rendez-vous
                <span style={{ color: pro.textSec }}> soit {pct(stats.meetingRate)} des appels.</span>
                {stats.calls < 200 && (
                  <span className="block text-[12.5px] mt-1" style={{ color: pro.textTer }}>
                    Encore {200 - stats.calls} appels avant de conclure quoi que ce soit sur le script, le prix ou le métier.
                  </span>
                )}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6">
                <div>
                  <p className="text-[12px] font-medium mb-2" style={{ color: pro.textTer }}>Par heure d’appel</p>
                  {stats.byWindow.map(w => (
                    <BarLine key={w.key} label={WINDOW_LABEL[w.key] ?? w.key} value={w.calls} max={maxWindow}
                         right={w.calls ? `${w.calls} · ${pct(w.reached / w.calls)} décrochés` : '0'} />
                  ))}
                </div>
                <div>
                  <p className="text-[12px] font-medium mb-2" style={{ color: pro.textTer }}>Les refus qui reviennent</p>
                  {stats.byObjection.length === 0 ? (
                    <p className="text-[12.5px]" style={{ color: pro.textSec }}>Aucun refus motivé pour l’instant.</p>
                  ) : stats.byObjection.map(o => (
                    <BarLine key={o.key} label={OBJECTION_LABEL[o.key] ?? o.key} value={o.count} max={maxObjection} right={String(o.count)} />
                  ))}
                </div>
                <div className="md:col-span-2">
                  <p className="text-[12px] font-medium mb-2" style={{ color: pro.textTer }}>Par métier</p>
                  {stats.byNiche.map(n => (
                    <BarLine key={n.key} label={NICHE_LABEL[n.key] ?? n.key} value={n.calls} max={maxNiche}
                         right={`${n.calls} · ${pct(n.reached / n.calls)} décrochés · ${n.meetings} rendez-vous`} />
                  ))}
                </div>
              </div>
            </div>
          )}
        </Card>
      </section>

      <OutreachSheet
        open={!!outreach}
        onClose={() => setOutreach(null)}
        target={outreachTarget}
        channel={outreach?.channel ?? 'email'}
        onSent={({ channel, to }) => toast(`${channel === 'email' ? 'Mail envoyé' : 'SMS envoyé'} à ${to}`)}
        onError={message => toast(message, 'error')}
      />
    </div>
  );
}
