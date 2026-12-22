import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Clock, Trash2, Filter } from '../../components/icons';
import api from '../../services/api';
import OrbsLoader from '../../components/OrbsLoader';
import { pro } from '../../styles/pro-theme';
import { PageHeader, Card, Pill } from '../../components/pro/ProBlocks';
import { useToast } from '../../hooks/useToast';
import ToastContainer from '../../components/ui/Toast';

interface Item {
  id: string; type: string; step: number;
  scheduledAt: string; sentAt: string | null;
  opened: boolean; clicked: boolean; replied: boolean;
  prospect: {
    id: string; businessName: string; contactName?: string;
    phone?: string; status: string;
  };
}

const fmt = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} · ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
};

function getApiError(error: unknown, fallback: string): string {
  if (
    error != null &&
    typeof error === 'object' &&
    'response' in error &&
    error.response != null &&
    typeof error.response === 'object' &&
    'data' in error.response &&
    error.response.data != null &&
    typeof error.response.data === 'object' &&
    'error' in error.response.data
  ) {
    return String((error.response.data as { error: unknown }).error);
  }
  return fallback;
}

export default function CloserFollowUps() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingOnly, setPendingOnly] = useState(true);
  const { toasts, add: addToast, remove: removeToast } = useToast();

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/closer/followups', { params: { pending: pendingOnly, limit: 200 } });
      setItems(res.data.items || []);
    } catch { /* silent */ }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [pendingOnly]);

  const cancel = async (id: string) => {
    if (!confirm('Annuler ce follow-up ?')) return;
    try { await api.delete(`/closer/followups/${id}`); await load(); }
    catch (err: unknown) { addToast(getApiError(err, 'Échec'), 'error'); }
  };

  if (loading && items.length === 0) return (
    <div className="flex items-center justify-center py-32">
      <OrbsLoader size={40} fullscreen={false} />
    </div>
  );

  return (
    <div className="space-y-5 max-w-[1000px]">
      <ToastContainer toasts={toasts} remove={removeToast} />
      <PageHeader
        title="Follow-ups"
        subtitle={`${items.length} ${pendingOnly ? 'en attente' : 'au total'}`}
      />

      <div className="flex items-center gap-1 p-1 rounded-full w-fit" style={{ background: pro.panel, border: `1px solid ${pro.border}` }}>
        {[
          { v: true,  l: 'En attente' },
          { v: false, l: 'Tous' },
        ].map(opt => (
          <button
            key={String(opt.v)}
            type="button"
            onClick={() => setPendingOnly(opt.v)}
            className="px-3 h-8 text-[12px] font-medium rounded-full transition-colors"
            aria-pressed={pendingOnly === opt.v}
            style={{
              background: pendingOnly === opt.v ? pro.panelHi : 'transparent',
              color: pendingOnly === opt.v ? pro.accentHi : pro.textSec,
              border: `1px solid ${pendingOnly === opt.v ? pro.accentBrd : 'transparent'}`,
            }}
          >
            <Filter size={11} className="inline mr-1.5 -mt-0.5" />
            {opt.l}
          </button>
        ))}
      </div>

      <Card>
        {items.length === 0 ? (
          <div className="p-12 text-center" style={{ color: pro.textTer }}>
            <p className="text-[13px]">Aucun follow-up</p>
          </div>
        ) : (
          items.map((it, i) => {
            const sent = !!it.sentAt;
            return (
              <div key={it.id}
                   className="flex items-center gap-3 px-4 py-3 hover:bg-portal-card"
                   style={{ borderTop: i > 0 ? `1px solid ${pro.border}` : undefined }}>
                <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                     style={{ background: pro.panelHi }}>
                  {sent ? <Check size={13} style={{ color: pro.ok }} /> : <Clock size={13} style={{ color: pro.textSec }} />}
                </div>
                <Link to={`/closer/prospects/${it.prospect.id}`} className="flex-1 min-w-0">
                  <p className="text-[13px] font-medium truncate" style={{ color: pro.text }}>
                    {it.prospect.businessName}
                  </p>
                  <p className="text-[11.5px] mt-0.5" style={{ color: pro.textTer }}>
                    {it.type.toUpperCase()} · étape {it.step} · {sent ? `envoyé ${fmt(it.sentAt!)}` : `prévu ${fmt(it.scheduledAt)}`}
                  </p>
                </Link>
                <Pill color={sent ? 'ok' : 'neutral'}>{sent ? 'ENVOYÉ' : 'EN ATTENTE'}</Pill>
                {!sent && (
                  <button type="button"
                          onClick={() => cancel(it.id)}
                          className="p-1.5 rounded-full hover:bg-portal-field"
                          style={{ color: pro.textTer }}
                          aria-label="Annuler ce follow-up">
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            );
          })
        )}
      </Card>
    </div>
  );
}
