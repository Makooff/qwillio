import { useEffect, useState } from 'react';
import api from '../../services/api';
import { usePortalT } from '../../locales/portal';

/**
 * Le type de rendez-vous que l'agent réserve dans Calendly ou Cal.com.
 *
 * La liste vient du fournisseur, et le serveur n'accepte qu'un type qu'il vient
 * lui-même de lister: un choix périmé ne peut pas être enregistré.
 */
interface EventType { id: string; name: string; durationMinutes: number }

export default function BookingEventTypePicker({ provider }: { provider: 'calendly' | 'cal-com' }) {
  const { t } = usePortalT();
  const [types, setTypes] = useState<EventType[]>([]);
  const [selected, setSelected] = useState<string>('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.get(`/my-dashboard/integrations/${provider}/event-types`)
      .then(({ data }) => {
        setTypes(Array.isArray(data?.eventTypes) ? data.eventTypes : []);
        setSelected(typeof data?.selected === 'string' ? data.selected : '');
      })
      .catch(() => setTypes([]));
  }, [provider]);

  if (types.length === 0) return null;

  const choose = async (id: string) => {
    const previous = selected;
    setSelected(id);
    setSaved(false);
    try {
      await api.put(`/my-dashboard/integrations/${provider}/event-type`, { eventTypeId: id });
      setSaved(true);
    } catch {
      setSelected(previous);
    }
  };

  return (
    <div className="mt-3">
      <label htmlFor={`event-type-${provider}`} className="block text-[12px] text-portal-sec">{t('bb.eventType')}</label>
      <select
        id={`event-type-${provider}`}
        value={selected}
        onChange={e => void choose(e.target.value)}
        className="mt-1 w-full max-w-sm rounded-lg border border-white/[0.07] bg-white/[0.04] px-3 py-2 text-[13px] text-portal-ink focus:border-white/[0.16] focus:outline-none transition-colors"
      >
        {!selected && <option value="" disabled>-</option>}
        {types.map(type => (
          <option key={type.id} value={type.id}>{type.name} ({type.durationMinutes} min)</option>
        ))}
      </select>
      <p className="mt-1 text-[11.5px] text-portal-sec">{saved ? t('bb.eventTypeSaved') : t('bb.replaces')}</p>
    </div>
  );
}
