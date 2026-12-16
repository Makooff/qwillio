import React, { useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Loader2, Mail, MessageSquare, CornerDownLeft } from '../icons';
import api from '../../services/api';
import { pro } from '../../styles/pro-theme';
import { Pill } from '../pro/ProBlocks';

/**
 * Le fil des échanges de prospection : chaque mail ou SMS envoyé depuis le
 * tableau de bord, avec ce que Resend en a dit (délivré, ouvert, rejeté), et
 * chaque réponse reçue.
 *
 * Sans `prospectId`, c'est la boîte de toute la prospection ; avec, celle d'un
 * lead. Le texte d'une réponse est rendu comme du TEXTE, jamais en HTML : il
 * vient d'un inconnu.
 */

export interface OutreachMessage {
  id: string;
  prospectId: string | null;
  channel: 'email' | 'sms';
  direction: 'in' | 'out';
  toAddress: string;
  fromAddress: string;
  subject: string | null;
  templateId: string | null;
  status: string;
  excerpt: string | null;
  error: string | null;
  deliveredAt: string | null;
  openedAt: string | null;
  createdAt: string;
  prospect?: { id: string; businessName: string; city: string | null } | null;
}

type PillColor = 'neutral' | 'ok' | 'warn' | 'bad' | 'info' | 'accent';

export function statusPill(m: Pick<OutreachMessage, 'direction' | 'status' | 'channel'>): { label: string; color: PillColor } {
  if (m.direction === 'in') return { label: 'Réponse', color: 'accent' };
  switch (m.status) {
    case 'delivered': return { label: 'Délivré', color: 'info' };
    case 'opened': return { label: 'Ouvert', color: 'ok' };
    case 'clicked': return { label: 'Lien cliqué', color: 'ok' };
    case 'bounced': return { label: 'Rejeté', color: 'bad' };
    case 'complained': return { label: 'Signalé spam', color: 'bad' };
    case 'failed': return { label: 'Non parti', color: 'bad' };
    default: return { label: m.channel === 'sms' ? 'Envoyé' : 'Envoyé, en attente', color: 'neutral' };
  }
}

export default function OutreachThread({
  prospectId, direction, refreshKey = 0, showProspect = false, limit = 50,
}: {
  prospectId?: string | null;
  direction?: 'in' | 'out' | null;
  refreshKey?: number;
  showProspect?: boolean;
  limit?: number;
}) {
  const [messages, setMessages] = useState<OutreachMessage[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    const params: Record<string, string | number> = { limit };
    if (prospectId) params.prospectId = prospectId;
    if (direction) params.direction = direction;
    api.get('/prospects/outreach/messages', { params })
      .then(({ data }) => { if (alive) setMessages(Array.isArray(data) ? data : []); })
      .catch(() => { if (alive) { setFailed(true); setMessages([]); } });
    return () => { alive = false; };
  }, [prospectId, direction, refreshKey, limit]);

  if (messages === null) {
    return <div className="py-6 text-center"><Loader2 size={16} className="mx-auto animate-spin" style={{ color: pro.textTer }} /></div>;
  }
  if (failed) {
    return <p className="text-[13px]" style={{ color: pro.textTer }}>Les échanges n'ont pas pu être chargés.</p>;
  }
  if (messages.length === 0) {
    return (
      <p className="text-[13px] leading-relaxed" style={{ color: pro.textTer }}>
        {direction === 'in' ? 'Aucune réponse reçue pour le moment.' : 'Aucun envoi pour le moment.'}
      </p>
    );
  }

  return (
    <ul className="space-y-2">
      {messages.map(m => {
        const pill = statusPill(m);
        const inbound = m.direction === 'in';
        const expanded = open === m.id;
        const Icon = inbound ? CornerDownLeft : m.channel === 'sms' ? MessageSquare : Mail;
        return (
          <li key={m.id} className="rounded-xl" style={{ background: pro.panel, border: `1px solid ${pro.border}` }}>
            <button
              type="button"
              onClick={() => setOpen(expanded ? null : m.id)}
              aria-expanded={expanded}
              className="w-full text-left px-3.5 py-3 flex items-start gap-3"
            >
              <Icon size={14} className="mt-0.5 shrink-0" style={{ color: inbound ? pro.accentHi : pro.textTer }} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 flex-wrap">
                  <span className="text-[13px] font-medium truncate" style={{ color: pro.text }}>
                    {showProspect && m.prospect?.businessName
                      ? m.prospect.businessName
                      : inbound ? m.fromAddress : m.toAddress}
                  </span>
                  <Pill color={pill.color}>{pill.label}</Pill>
                </span>
                <span className="block text-[12.5px] truncate mt-0.5" style={{ color: pro.textSec }}>
                  {m.subject || (m.excerpt ?? '').slice(0, 90) || '(sans objet)'}
                </span>
                <span className="block text-[11.5px] mt-0.5" style={{ color: pro.textTer }}>
                  {inbound ? 'Reçu' : 'Envoyé'} {formatDistanceToNow(new Date(m.createdAt), { addSuffix: true, locale: fr })}
                  {!inbound && m.openedAt ? ` · ouvert ${formatDistanceToNow(new Date(m.openedAt), { addSuffix: true, locale: fr })}` : ''}
                </span>
              </span>
            </button>
            {expanded && (
              <div className="px-3.5 pb-3.5 pl-[42px] space-y-2">
                <p className="text-[12px]" style={{ color: pro.textTer }}>
                  De {m.fromAddress} à {m.toAddress}
                </p>
                {m.error && <p className="text-[12.5px]" style={{ color: pro.textSec }}>Erreur : {m.error}</p>}
                {m.excerpt
                  ? <p className="text-[13px] leading-relaxed whitespace-pre-wrap" style={{ color: pro.text }}>{m.excerpt}</p>
                  : <p className="text-[12.5px]" style={{ color: pro.textTer }}>Texte non disponible.</p>}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
