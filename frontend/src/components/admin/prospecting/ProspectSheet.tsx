import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../../../services/api';
import { pro } from '../../../styles/pro-theme';
import SlideSheet from '../../ui/SlideSheet';
import { ChoicePill, GhostBtn, Pill } from '../../pro/ProBlocks';
import { ExternalLink, Link2, ListChecks, Loader2, Mail, Phone, UserPlus } from '../../icons';
import OutreachThread from '../OutreachThread';
import ConvertModal from './ConvertModal';
import type { CallInsights } from './call-words';
import CallLogger, { OBJECTION_LABEL, OUTCOME_LABEL } from './CallLogger';
import {
  ago, CALL_TEST_LABEL, CALL_TESTS, copyPageLink, dateTime, MODE_LABEL, NICHE_LABEL, telHref,
  type Appointment, type CallTest, type ProspectCard,
} from './shared';

/** Tout ce qu'on sait d'un prospect, et de quoi agir dessus sans changer d'écran. */

interface Signals {
  formeJuridique: string | null; numeroEntreprise: string | null; depannage24h: boolean; recrute: boolean; publicite: string[];
  mobileAffiche: boolean; formulaire: boolean; depuis: number | null; outil: string | null;
}
interface Detail extends ProspectCard {
  address: string | null; postalCode: string | null; contactName: string | null; notes: string | null; enrichedAt: string | null;
  callOptedOut: boolean; pageToken: string | null;
  visits: Array<{ id: string; kind: 'open' | 'call' | 'slots'; source: string | null; createdAt: string }>;
  callLogs: Array<{ id: string; outcome: string; objection: string | null; note: string | null; insights?: CallInsights | null; createdAt: string }>;
  appointments: Appointment[];
  research: {
    angles?: string[];
    site?: { url: string; emails?: string[]; telephones?: string[]; reseaux?: string[]; reservationEnLigne?: string[]; chat?: string[]; signaux?: Signals } | null;
    google?: { horaires?: string[]; lienMaps?: string | null } | null;
  } | null;
}

const VISIT: Record<string, string> = { open: 'A ouvert sa page', call: 'A parlé à la réceptionniste', slots: 'A regardé vos heures' };
const APPT: Record<string, string> = { booked: 'Rendez-vous', done: 'Rendez-vous fait', no_show: 'Absent au rendez-vous', cancelled: 'Rendez-vous annulé' };

/** Les faits lus sur son site, en clair. Un fait absent ne s'affiche pas : « pas trouvé » n'est pas « non ». */
export function facts(d: Pick<Detail, 'research' | 'googleRating' | 'googleReviewsCount'>): Array<[string, string]> {
  const site = d.research?.site;
  const s = site?.signaux;
  const out: Array<[string, string | null | undefined]> = [
    ['Google', d.googleRating ? `${Number(d.googleRating).toFixed(1).replace('.', ',')} sur 5, ${d.googleReviewsCount ?? 0} avis` : null],
    ['Société', [s?.formeJuridique, s?.numeroEntreprise, s?.depuis ? `depuis ${s.depuis}` : null].filter(Boolean).join(', ')],
    ['Publicité', s?.publicite?.join(', ')],
    ['Réservation en ligne', site?.reservationEnLigne?.join(', ')],
    ['Chat', site?.chat?.join(', ')],
    ['Dépannage', s?.depannage24h ? 'annonce 24 h/24 ou 7 j/7' : null],
    ['Équipe', s?.recrute ? 'recrute en ce moment' : null],
    ['Site fait avec', s?.outil],
  ];
  return out.filter((f): f is [string, string] => Boolean(f[1]));
}

const head = 'text-[12px] font-medium mb-2';

interface Props {
  prospectId: string | null;
  onClose: () => void;
  onChanged: () => void;
  onWrite: (p: ProspectCard) => void;
  toast: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export default function ProspectSheet({ prospectId, onClose, onChanged, onWrite, toast }: Props) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [converting, setConverting] = useState(false);
  /** En raccrochant, on retombe sur « Raconter l'appel », pas sur l'adresse du prospect. */
  const logging = useRef<HTMLElement>(null);
  /** Une prise en cours : un clic à côté de la feuille ne doit pas jeter dix minutes d'appel. */
  const recording = useRef(false);
  const close = () => { if (recording.current) toast('Terminez ou jetez d’abord l’enregistrement.', 'info'); else onClose(); };

  const read = useCallback(async (id: string) => {
    try { setDetail((await api.get<Detail>(`/prospection/prospects/${id}`)).data); setFailed(false); } catch { setFailed(true); }
  }, []);
  useEffect(() => { setDetail(null); setFailed(false); if (prospectId) void read(prospectId); }, [prospectId, read]);

  const refresh = () => { if (prospectId) void read(prospectId); onChanged(); };

  const test = async (result: CallTest) => {
    if (!detail || busy) return;
    const next = detail.callTestResult === result ? null : result;
    setBusy(true);
    try { await api.post(`/prospection/prospects/${detail.id}/test`, { result: next }); refresh(); } catch { toast('Le test n’a pas pu être noté.', 'error'); } finally { setBusy(false); }
  };
  const copy = async () => {
    try {
      const { copied, url } = await copyPageLink(detail!.id);
      toast(copied ? 'Lien copié. Vous serez prévenu quand il l’ouvre.' : url, copied ? 'success' : 'info');
    } catch { toast('Le lien n’a pas pu être créé.', 'error'); }
  };
  const preview = async () => {
    const tab = window.open('', '_blank');
    try {
      const { data } = await api.post<{ url: string }>(`/prospection/prospects/${detail!.id}/link`);
      if (tab) tab.location.href = `${data.url}?apercu=1`;
    } catch { tab?.close(); toast('La page n’a pas pu s’ouvrir.', 'error'); }
  };
  const list = async () => {
    const inList = !detail!.callListAt;
    try { await api.post(`/prospects/${detail!.id}/call-list`, { inList }); toast(inList ? 'Ajouté à « À appeler ».' : 'Retiré de « À appeler ».'); refresh(); } catch { toast('La liste n’a pas pu être mise à jour.', 'error'); }
  };

  const history = useMemo(() => {
    if (!detail) return [];
    return [
      ...detail.visits.map(v => ({ id: v.id, at: v.createdAt, text: VISIT[v.kind] ?? v.kind, more: v.source ? `par ${v.source}` : null })),
      ...detail.callLogs.map(l => ({ id: l.id, at: l.createdAt, text: OUTCOME_LABEL[l.outcome] ?? l.outcome, more: [l.objection ? OBJECTION_LABEL[l.objection] ?? l.objection : null, l.note, l.insights?.questions?.length ? `A demandé : ${l.insights.questions.map(q => q.text).join(' ')}` : null].filter(Boolean).join('\n') || null })),
      ...detail.appointments.map(a => ({ id: a.id, at: a.startsAt, text: APPT[a.status] ?? a.status, more: `${dateTime(a.startsAt)}, ${MODE_LABEL[a.mode].toLowerCase()}` })),
    ].sort((a, b) => b.at.localeCompare(a.at));
  }, [detail]);

  const href = telHref(detail?.phone);
  const known = detail ? facts(detail) : [];
  const site = detail?.website ?? detail?.research?.site?.url ?? null;
  const contacts: Array<[string, string, string]> = !detail ? [] : ([
    ['Téléphone', detail.phone, href], ['Mail', detail.email, detail.email ? `mailto:${detail.email}` : null],
    ['Site', site?.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), site && /^https?:\/\//.test(site) ? site : site ? `https://${site}` : null],
    ['Adresse', detail.address, detail.address ? (detail.research?.google?.lienMaps || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${detail.businessName} ${detail.address}`)}`) : null],
  ] as Array<[string, string | null, string | null]>).filter((c): c is [string, string, string] => Boolean(c[1] && c[2]));

  return (
    <SlideSheet
      open={!!prospectId}
      onClose={converting ? () => setConverting(false) : close}
      title={detail?.businessName ?? ' '}
      subtitle={detail ? [NICHE_LABEL[detail.niche ?? ''] ?? detail.businessType, detail.city].filter(Boolean).join(' · ') : undefined}
      width="w-[560px]"
      footer={href && detail && !detail.callOptedOut ? (
        <a href={href} onClick={() => logging.current?.scrollIntoView?.({ block: 'start' })} className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-full text-[13.5px] font-medium w-full transition-transform duration-150 ease-out active:scale-[0.97]" style={{ background: pro.accent, color: '#0A0A0A' }}>
          <Phone size={14} /> Appeler {detail.phone}
        </a>
      ) : undefined}
    >
      <ConvertModal target={converting ? detail : null} onClose={() => setConverting(false)} onConverted={() => { setConverting(false); toast(`${detail?.businessName} est maintenant client.`); onChanged(); onClose(); }} />
      {failed ? <p className="py-10 text-center text-[13px]" style={{ color: pro.textSec }}>La fiche n’a pas pu être chargée.</p>
        : !detail ? <div className="py-16 grid place-items-center"><Loader2 size={18} className="animate-spin" style={{ color: pro.textTer }} /></div>
          : (
            <div className="space-y-7">
              {detail.callOptedOut && <p className="text-[13px] leading-relaxed" style={{ color: pro.bad }}>Il a demandé à ne plus être contacté. Ne l’appelez pas, n’écrivez pas.</p>}

              {!detail.callOptedOut && (
                <div className="flex flex-wrap gap-2">
                  <GhostBtn onClick={() => void copy()}><Link2 size={13} /> Copier sa page</GhostBtn>
                  <GhostBtn onClick={() => void preview()}><ExternalLink size={13} /> Voir sa page</GhostBtn>
                  <GhostBtn onClick={() => onWrite(detail)}><Mail size={13} /> Écrire</GhostBtn>
                  <GhostBtn onClick={() => void list()}><ListChecks size={13} /> {detail.callListAt ? 'Retirer de la liste' : 'À appeler'}</GhostBtn>
                </div>
              )}

              {(detail.heatReasons.length > 0 || (detail.research?.angles?.length ?? 0) > 0) && (
                <section>
                  <p className={head} style={{ color: pro.textTer }}>Par où commencer</p>
                  {detail.heatReasons.length > 0 && <div className="flex flex-wrap gap-1.5 mb-3">{detail.heatReasons.map(r => <Pill key={r}>{r}</Pill>)}</div>}
                  <ul className="space-y-2">
                    {(detail.research?.angles ?? []).map(a => <li key={a} className="text-[13.5px] leading-relaxed" style={{ color: pro.text }}>{a}</li>)}
                  </ul>
                </section>
              )}

              {!detail.callOptedOut && (
                <section>
                  <p className={head} style={{ color: pro.textTer }}>Test d’appel</p>
                  <p className="text-[12.5px] leading-relaxed mb-2.5" style={{ color: pro.textSec }}>Appelez comme un client, vers 12 h 30 ou 18 h 15. S’il rate l’appel, vous avez votre argument.</p>
                  <div className="flex flex-wrap gap-1.5">
                    {CALL_TESTS.map(t => <ChoicePill key={t.key} active={detail.callTestResult === t.key} disabled={busy} onClick={() => void test(t.key)}>{t.label}</ChoicePill>)}
                  </div>
                  {detail.callTestResult && detail.callTestAt && <p className="text-[12px] mt-2" style={{ color: pro.textTer }}>{CALL_TEST_LABEL[detail.callTestResult]}, {dateTime(detail.callTestAt)}</p>}
                </section>
              )}

              {(contacts.length > 0 || known.length > 0) && (
                <section>
                  <p className={head} style={{ color: pro.textTer }}>Ce qu’on sait</p>
                  <dl>
                    {contacts.map(([label, value, link]) => (
                      <div key={label} className="flex gap-4 py-2 text-[13px]" style={{ borderTop: `1px solid ${pro.border}` }}>
                        <dt className="w-[130px] shrink-0" style={{ color: pro.textTer }}>{label}</dt>
                        <dd className="min-w-0 flex-1 truncate"><a href={link} {...(link.startsWith('http') ? { target: '_blank', rel: 'noreferrer noopener' } : {})} className="hover:underline underline-offset-4" style={{ color: pro.text }}>{value}</a></dd>
                      </div>
                    ))}
                    {known.map(([label, value]) => (
                      <div key={label} className="flex gap-4 py-2 text-[13px]" style={{ borderTop: `1px solid ${pro.border}` }}>
                        <dt className="w-[130px] shrink-0" style={{ color: pro.textTer }}>{label}</dt>
                        <dd className="min-w-0 flex-1" style={{ color: pro.text }}>{value}</dd>
                      </div>
                    ))}
                    {(detail.research?.google?.horaires?.length ?? 0) > 0 && (
                      <div className="flex gap-4 py-2 text-[13px]" style={{ borderTop: `1px solid ${pro.border}` }}>
                        <dt className="w-[130px] shrink-0" style={{ color: pro.textTer }}>Horaires</dt>
                        <dd className="min-w-0 flex-1 leading-relaxed" style={{ color: pro.text }}>{detail.research!.google!.horaires!.map(h => <span key={h} className="block">{h}</span>)}</dd>
                      </div>
                    )}
                  </dl>
                  {!detail.enrichedAt && <p className="text-[12px] mt-2" style={{ color: pro.textTer }}>Son site n’a pas encore été lu. Ça se fait tout seul, toutes les dix minutes.</p>}
                </section>
              )}

              {detail.notes && (
                <section>
                  <p className={head} style={{ color: pro.textTer }}>Notes</p>
                  <p className="text-[13px] leading-relaxed whitespace-pre-wrap" style={{ color: pro.textSec }}>{detail.notes}</p>
                </section>
              )}

              {!detail.callOptedOut && (
                <section ref={logging} className="scroll-mt-5">
                  <p className={head} style={{ color: pro.textTer }}>Noter un appel</p>
                  <CallLogger key={detail.id} prospect={detail} hideHistory onBusy={b => { recording.current = b; }} onError={m => toast(m, 'error')} onLogged={({ outcome }) => { toast(OUTCOME_LABEL[outcome]); refresh(); }} />
                </section>
              )}

              <section>
                <p className={head} style={{ color: pro.textTer }}>Mails et SMS</p>
                <OutreachThread prospectId={detail.id} limit={20} />
              </section>

              {history.length > 0 && (
                <section>
                  <p className={head} style={{ color: pro.textTer }}>Historique</p>
                  <ul className="space-y-2.5">
                    {history.map(h => (
                      <li key={h.id} className="text-[12.5px] leading-relaxed">
                        <span style={{ color: pro.text }}>{h.text}</span><span style={{ color: pro.textTer }}> · {ago(h.at)}</span>
                        {h.more && <span className="block whitespace-pre-wrap" style={{ color: pro.textSec }}>{h.more}</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {detail.status !== 'converted' && <GhostBtn onClick={() => setConverting(true)}><UserPlus size={13} /> Convertir en client</GhostBtn>}
            </div>
          )}
    </SlideSheet>
  );
}
