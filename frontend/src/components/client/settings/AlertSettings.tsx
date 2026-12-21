import { useEffect, useState } from 'react';
import api from '../../../services/api';
import { fetchLive, invalidateLive } from '../../../services/liveData';
import { usePortalT } from '../../../locales/portal';

/* Par où partent les alertes du commerce, et lesquelles sont urgentes.
   Réglage de l'ENTREPRISE (lu sur /my-dashboard/settings), posé en tête de la
   page Notifications, au-dessus des choix par événement de chaque membre. */

const C = { text: '#F5F5F7', textSec: '#A1A1A8', textTer: '#8E8E99', border: 'rgba(255,255,255,0.07)' };
type Channel = 'sms' | 'whatsapp';
type LeadAlert = 'all' | 'urgent' | 'none';

function Pill({ active, disabled, onClick, children }: { active: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" disabled={disabled} aria-pressed={active} onClick={onClick}
      className="h-9 px-4 rounded-full text-[12.5px] font-medium transition-colors active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
      style={active ? { background: 'rgba(255,255,255,0.12)', color: '#F5F5F7' } : { background: 'rgba(255,255,255,0.04)', color: C.textSec }}>
      {children}
    </button>
  );
}

export default function AlertSettings({ canManage }: { canManage: boolean }) {
  const { t } = usePortalT();
  const [loaded, setLoaded] = useState(false);
  const [channel, setChannel] = useState<Channel>('sms');
  const [leadAlert, setLeadAlert] = useState<LeadAlert>('urgent');
  const [waAvailable, setWaAvailable] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchLive<any>('/my-dashboard/settings').then((data) => {
      if (!alive) return;
      if (['all', 'urgent', 'none'].includes(data?.leadAlert)) setLeadAlert(data.leadAlert);
      if (data?.notificationChannel === 'whatsapp' || data?.notificationChannel === 'sms') setChannel(data.notificationChannel);
      setWaAvailable(!!data?.whatsappAvailable);
      setLoaded(true);
    }).catch(() => alive && setLoaded(true));
    return () => { alive = false; };
  }, []);

  const save = (patch: { notificationChannel?: Channel; leadAlert?: LeadAlert }, undo: () => void) => {
    void api.put('/my-dashboard/settings', patch).then(() => invalidateLive('/my-dashboard/')).catch(undo);
  };
  const locked = !loaded || !canManage;

  return (
    <div className="p-5 space-y-5">
      <div>
        <p className="text-[13px] font-medium mb-1" style={{ color: C.text }}>{t('as.channel')}</p>
        <p className="text-[12px] mb-3" style={{ color: C.textTer }}>{t('as.channelHint')}</p>
        <div className="flex gap-2">
          {(['sms', 'whatsapp'] as const).map((key) => (
            <Pill key={key} active={channel === key} disabled={locked || (key === 'whatsapp' && !waAvailable)}
              onClick={() => { const prev = channel; setChannel(key); save({ notificationChannel: key }, () => setChannel(prev)); }}>
              {key === 'sms' ? 'SMS' : 'WhatsApp'}
            </Pill>
          ))}
        </div>
        {!waAvailable && <p className="text-[12px] mt-2.5" style={{ color: C.textTer }}>{t('as.waOff')}</p>}
        {waAvailable && channel === 'whatsapp' && <p className="text-[12px] mt-2.5" style={{ color: C.textTer }}>{t('as.waFallback')}</p>}
      </div>

      <div className="pt-5" style={{ borderTop: `1px solid ${C.border}` }}>
        <p className="text-[13px] font-medium mb-1" style={{ color: C.text }}>{t('as.alertTitle')}</p>
        <p className="text-[12px] mb-3" style={{ color: C.textTer }}>{t('as.alertHint')}</p>
        <div className="flex flex-wrap gap-2">
          {([
            ['urgent', t('as.alert.urgent')],
            ['all', t('as.alert.all')],
            ['none', t('as.alert.none')],
          ] as const).map(([key, label]) => (
            <Pill key={key} active={leadAlert === key} disabled={locked}
              onClick={() => { const prev = leadAlert; setLeadAlert(key); save({ leadAlert: key }, () => setLeadAlert(prev)); }}>
              {label}
            </Pill>
          ))}
        </div>
        <p className="text-[12px] mt-2.5" style={{ color: C.textTer }}>
          {leadAlert === 'urgent' && t('as.alert.urgent.d')}
          {leadAlert === 'all' && t('as.alert.all.d')}
          {leadAlert === 'none' && t('as.alert.none.d')}
        </p>
      </div>
    </div>
  );
}
