import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import { planAllows } from '../../lib/planCapabilities';
import { usePortalT } from '../../locales/portal';

/**
 * Le filtre par SITE des listes Appels, Leads et Rendez-vous (Enterprise).
 *
 * Il vit dans l'URL (`?locationId=`), comme `?phone=`: le filtre est appliqué
 * par le SERVEUR, sur toutes les pages, et un lien vers une liste filtrée se
 * partage. Rien n'est rendu hors Enterprise ou sans site: les autres comptes
 * voient exactement la page d'avant.
 */
export interface LocationOption { id: string; name: string }

let cache: Promise<LocationOption[]> | null = null;

/** Les sites du compte, lus une fois par session de page. */
export function loadLocations(force = false): Promise<LocationOption[]> {
  if (!cache || force) {
    cache = api.get('/my-dashboard/locations')
      .then(r => (Array.isArray(r.data?.data) ? r.data.data : []) as LocationOption[])
      .catch(() => { cache = null; return []; });
  }
  return cache;
}

/** Le site choisi dans l'URL, ou '' (tous). */
export function useLocationParam(): string {
  const [params] = useSearchParams();
  return (params.get('locationId') ?? '').trim();
}

export default function LocationFilter() {
  const { t } = usePortalT();
  const { user } = useAuthStore();
  const plan = (user as unknown as Record<string, unknown> | undefined)?.planType;
  const allowed = planAllows(typeof plan === 'string' ? plan : null, 'multiSite');
  const [options, setOptions] = useState<LocationOption[]>([]);
  const [params, setParams] = useSearchParams();
  const value = (params.get('locationId') ?? '').trim();

  useEffect(() => {
    if (!allowed) return;
    let alive = true;
    void loadLocations().then(list => { if (alive) setOptions(list); });
    return () => { alive = false; };
  }, [allowed]);

  if (!allowed || options.length === 0) return null;

  return (
    <label className="inline-flex items-center gap-2 text-[12.5px] text-portal-sec">
      {t('sites.filter.label')}
      <select
        aria-label={t('sites.filter.label')}
        value={value}
        onChange={e => {
          const next = new URLSearchParams(params);
          if (e.target.value) next.set('locationId', e.target.value);
          else next.delete('locationId');
          setParams(next, { replace: true });
        }}
        className="h-8 px-2.5 rounded-xl border border-portal-line-strong bg-portal-field text-portal-ink text-[12.5px] focus:outline-none transition-colors"
      >
        <option value="">{t('sites.filter.all')}</option>
        {options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
  );
}
