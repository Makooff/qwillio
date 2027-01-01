import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import api from '../../services/api';
import { pro } from '../../styles/pro-theme';
import { PageHeader, Card, SectionHead, IconBtn, GhostBtn, PrimaryBtn, Pill } from '../../components/pro/ProBlocks';
import { RefreshCw, Phone, Mail, MessageSquare, X, ChevronDown, Loader2, Search } from '../../components/icons';
import { useToast } from '../../hooks/useToast';
import ToastContainer from '../../components/ui/Toast';
import CallInsights, { type CallStats } from '../../components/admin/prospecting/CallInsights';
import CallLogger, { OUTCOME_COLOR, OUTCOME_LABEL, type CallLog, type Outcome } from '../../components/admin/prospecting/CallLogger';
import { iconBtn, iconBtnStyle, telHref } from '../../components/admin/prospecting/shared';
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
/** Ordre de travail : les rappels dus d'abord, puis les jamais appelés, puis le reste, les rappels futurs en dernier. */
function workRank(row: { nextActionDate?: string | null; logCount: number }, now: number): number {
  const due = row.nextActionDate ? new Date(row.nextActionDate).getTime() : null;
  if (due !== null && due <= now) return 0;
  if (row.logCount === 0) return 1;
  if (due !== null) return 3;
  return 2;
}

export default function AdminCallList() {
  const navigate = useNavigate();
  const { toasts, add: toast, remove } = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [stats, setStats] = useState<CallStats | null>(null);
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

  /** Un enregistrement en cours vit dans la ligne ouverte : la replier le jetterait. */
  const recording = useRef(false);
  const open = (row: Row) => {
    if (recording.current) { toast('Terminez ou jetez d’abord l’enregistrement.', 'info'); return; }
    setOpenId(openId === row.id ? null : row.id);
  };

  /** Le téléphone compose depuis le lien ; on ouvre la fiche pour que l'issue se note au retour. */
  const onDial = (row: Row) => { if (openId !== row.id) open(row); };

  const removeFromList = async (row: Row) => {
    if (recording.current && openId === row.id) { toast('Terminez ou jetez d’abord l’enregistrement.', 'info'); return; }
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
                        <CallLogger prospect={row} onBusy={b => { recording.current = b; }} onLogged={r => onLogged(row, r)} onError={m => toast(m, 'error')} />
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
        <SectionHead title="Ce que disent vos appels, sur 30 jours" />
        <Card>
          <div className="p-5"><CallInsights stats={stats} onCoached={coaching => setStats(x => (x ? { ...x, coaching } : x))} /></div>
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
