import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import { usePortalT, type PortalKey } from '../../locales/portal';
import { Globe, Smartphone, ChevronLeft, Users, Calendar } from '../../components/icons';
import ChatChannelsSection from '../../components/client/ChatChannelsSection';

/**
 * Les conversations ÉCRITES: le widget du site et les SMS reçus sur la ligne
 * du client. Une conversation qui a laissé un lead ou un rendez-vous y mène.
 * Les réglages vivent sur la même page: c'est ici qu'on vérifie qu'ils
 * produisent bien des conversations.
 */

type Channel = 'web' | 'sms' | 'whatsapp';

export interface ConversationRow {
  id: string;
  channel: Channel;
  phone: string | null;
  status: string;
  pageUrl: string | null;
  leadActivityId: string | null;
  bookingId: string | null;
  messageCount: number;
  lastMessageAt: string;
  lastMessage: { role: string; excerpt: string } | null;
}

interface Message { id: string; role: 'visitor' | 'assistant'; content: string; createdAt: string }
interface Detail extends Omit<ConversationRow, 'lastMessage' | 'messageCount'> { messages: Message[] }

const FILTERS: Array<{ key: '' | Channel; label: PortalKey }> = [
  { key: '', label: 'chat.filter.all' },
  { key: 'web', label: 'chat.filter.web' },
  { key: 'sms', label: 'chat.filter.sms' },
];

function ChannelIcon({ channel }: { channel: Channel }) {
  const Icon = channel === 'web' ? Globe : Smartphone;
  return <Icon className="h-4 w-4 shrink-0 text-portal-ter" aria-hidden="true" />;
}

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try { return new URL(url).host + new URL(url).pathname; } catch { return null; }
}

export default function ClientConversations() {
  const { t, date, time } = usePortalT();
  const [filter, setFilter] = useState<'' | Channel>('');
  const [rows, setRows] = useState<ConversationRow[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);

  useEffect(() => {
    let alive = true;
    setRows(null);
    setLoadError(false);
    api.get<{ conversations: ConversationRow[] }>('/my-dashboard/chat/conversations', { params: filter ? { channel: filter } : {} })
      .then(({ data }) => alive && setRows(data.conversations))
      .catch(() => alive && setLoadError(true));
    return () => { alive = false; };
  }, [filter]);

  useEffect(() => {
    if (!openId) { setDetail(null); return; }
    let alive = true;
    api.get<{ conversation: Detail }>(`/my-dashboard/chat/conversations/${openId}`)
      .then(({ data }) => alive && setDetail(data.conversation))
      .catch(() => alive && setDetail(null));
    return () => { alive = false; };
  }, [openId]);

  const who = (c: { channel: Channel; phone: string | null }) => (c.channel === 'web' ? t('chat.visitor') : c.phone ?? '?');

  return (
    <div className="mx-auto max-w-[1600px] space-y-6">
      <header>
        <h1 className="max-md:sr-only text-[22px] font-medium tracking-tight text-portal-ink">{t('chat.title')}</h1>
        <p className="mt-1 max-w-[70ch] text-[12.5px] text-portal-ter">{t('chat.subtitle')}</p>
      </header>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <section className={`min-w-0 overflow-hidden rounded-2xl border border-portal-line bg-portal-card ${openId ? 'hidden lg:block' : ''}`}>
          <div role="tablist" className="flex gap-1 border-b border-portal-line p-2">
            {FILTERS.map((f) => (
              <button
                key={f.key || 'all'}
                type="button"
                role="tab"
                aria-selected={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={`rounded-full px-3 py-1.5 text-[12.5px] transition-colors ${filter === f.key ? 'bg-portal-ink text-portal-bg' : 'text-portal-sec hover:text-portal-ink'}`}
              >
                {t(f.label)}
              </button>
            ))}
          </div>
          {loadError && <p className="px-4 py-6 text-[13px] text-portal-ter">{t('chat.loadError')}</p>}
          {!loadError && rows === null && <div className="h-40 animate-pulse" aria-hidden="true" />}
          {rows && rows.length === 0 && <p className="px-4 py-6 text-[13px] text-portal-ter">{t('chat.empty')}</p>}
          {rows && rows.length > 0 && (
            <ul className="divide-y divide-portal-line" data-testid="chat-list">
              {rows.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setOpenId(c.id)}
                    aria-current={openId === c.id ? 'true' : undefined}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-portal-field ${openId === c.id ? 'bg-portal-field' : ''}`}
                  >
                    <ChannelIcon channel={c.channel} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[13.5px] text-portal-ink">{who(c)}</span>
                        <span className="shrink-0 text-[11.5px] tabular-nums text-portal-ter">{date(c.lastMessageAt, { day: 'numeric', month: 'short' })} {time(c.lastMessageAt)}</span>
                      </span>
                      {c.lastMessage && <span className="mt-0.5 block truncate text-[12.5px] text-portal-ter">{c.lastMessage.excerpt}</span>}
                      <span className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                        {c.leadActivityId && <span className="rounded-md bg-portal-raise px-1.5 py-0.5 text-portal-ink">{t('chat.lead')}</span>}
                        {c.bookingId && <span className="rounded-md bg-portal-raise px-1.5 py-0.5 text-portal-ink">{t('chat.booking')}</span>}
                        {c.status === 'opted_out' && <span className="rounded-md bg-portal-raise px-1.5 py-0.5 text-portal-ter">STOP</span>}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={`min-h-[320px] min-w-0 overflow-hidden rounded-2xl border border-portal-line bg-portal-card ${openId ? '' : 'hidden lg:block'}`}>
          {!openId && <p className="px-4 py-6 text-[13px] text-portal-ter">{t('chat.pick')}</p>}
          {openId && (
            <div className="flex h-full flex-col">
              <div className="flex flex-wrap items-center gap-3 border-b border-portal-line px-4 py-3">
                <button type="button" onClick={() => setOpenId(null)} className="inline-flex items-center gap-1 text-[12.5px] text-portal-ter hover:text-portal-ink lg:hidden">
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />{t('chat.back')}
                </button>
                {detail && (
                  <>
                    <ChannelIcon channel={detail.channel} />
                    <span className="text-[14px] text-portal-ink">{who(detail)}</span>
                    {hostOf(detail.pageUrl) && <span className="truncate text-[12px] text-portal-ter">{t('chat.page')} : {hostOf(detail.pageUrl)}</span>}
                    <span className="ml-auto flex gap-2">
                      {detail.leadActivityId && (
                        <Link to="/dashboard/leads" className="inline-flex items-center gap-1 rounded-full border border-portal-line-strong px-2 py-1 text-[12px] text-portal-ink hover:bg-portal-raise">
                          <Users className="h-3.5 w-3.5" aria-hidden="true" />{t('chat.lead')}
                        </Link>
                      )}
                      {detail.bookingId && (
                        <Link to="/dashboard/bookings" className="inline-flex items-center gap-1 rounded-full border border-portal-line-strong px-2 py-1 text-[12px] text-portal-ink hover:bg-portal-raise">
                          <Calendar className="h-3.5 w-3.5" aria-hidden="true" />{t('chat.booking')}
                        </Link>
                      )}
                    </span>
                  </>
                )}
              </div>
              {detail?.status === 'opted_out' && <p className="px-4 pt-3 text-[12px] text-portal-ter">{t('chat.optedOut')}</p>}
              <div className="flex flex-1 flex-col gap-2 overflow-y-auto p-4" data-testid="chat-thread">
                {detail?.messages.map((m) => (
                  <div key={m.id} className={`max-w-[80%] ${m.role === 'visitor' ? 'self-start' : 'self-end text-right'}`}>
                    <p className={`whitespace-pre-wrap rounded-xl px-3 py-2 text-left text-[13.5px] leading-relaxed ${m.role === 'visitor' ? 'bg-portal-raise text-portal-ink' : 'bg-portal-raise text-portal-ink'}`}>{m.content}</p>
                    <p className="mt-0.5 text-[11px] text-portal-ter">{m.role === 'visitor' ? who(detail) : t('chat.you')} · {time(m.createdAt)}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      <section className="rounded-2xl border border-portal-line bg-portal-card">
        <h2 className="border-b border-portal-line px-4 py-3 text-[14px] font-medium text-portal-ink">{t('chat.settings')}</h2>
        <ChatChannelsSection />
      </section>
    </div>
  );
}
