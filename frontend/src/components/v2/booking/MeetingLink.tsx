import { useEffect, useState } from 'react';
import api from '../../../services/api';
import { useLang } from '../../../stores/langStore';
import { pick } from '../../../lib/locale';
import { PillLink } from '../Button';
import type { MeetingCalendar } from './MeetingFlow';

/** Une seule lecture par visite, partagée par toutes les pages qui montrent le lien. */
let reading: Promise<MeetingCalendar | null> | null = null;
const readCalendar = () => (reading ??= api.get<MeetingCalendar>('/public/meeting').then(r => r.data).catch(() => { reading = null; return null; }));

/** « Réserver un appel », seulement quand des heures sont vraiment ouvertes. */
export default function MeetingLink({ className = '', onBrand = false }: { className?: string; onBrand?: boolean }) {
  const { lang } = useLang();
  const [minutes, setMinutes] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    void readCalendar().then(c => { if (alive && c?.open && c.days?.some(d => d.open)) setMinutes(c.minutes ?? 20); });
    return () => { alive = false; };
  }, []);
  if (!minutes) return null;
  return (
    <PillLink to="/rdv" variant={onBrand ? 'chromatic' : 'outline'} size="lg" className={className}>
      {pick(lang, `Réserver un échange de ${minutes} minutes`, `Book a ${minutes}-minute chat`, `Plan een gesprek van ${minutes} minuten`)}
    </PillLink>
  );
}
