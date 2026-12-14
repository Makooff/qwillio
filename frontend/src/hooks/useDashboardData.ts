import { useCallback, useEffect, useState } from 'react';

const API = (import.meta.env.VITE_API_URL || 'https://qwillio-eu.onrender.com').replace(/\/$/, '').replace(/\/api$/, '');

export interface DashStats {
  prospects: { total: number; newThisMonth: number };
  clients: { totalActive: number };
  revenue: { mrr: number };
  hotLeads: number;
}

export interface CallDay {
  date: string;
  calls: number;
}

interface DashboardData {
  stats: DashStats | null;
  /** Appels reçus par les clients, un point par jour sur 30 jours. */
  callsChart: CallDay[];
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

function getHeaders(): Record<string, string> {
  const token = localStorage.getItem('token');
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) h['Authorization'] = `Bearer ${token}`;
  return h;
}

export function useDashboardData(intervalMs = 60_000): DashboardData {
  const [stats, setStats] = useState<DashStats | null>(null);
  const [callsChart, setCallsChart] = useState<CallDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    try {
      const [statsRes, chartRes] = await Promise.allSettled([
        fetch(`${API}/api/dashboard/stats`, { headers: getHeaders() }),
        fetch(`${API}/api/dashboard/calls-chart`, { headers: getHeaders() }),
      ]);
      if (statsRes.status === 'fulfilled' && statsRes.value.ok) setStats(await statsRes.value.json());
      if (chartRes.status === 'fulfilled' && chartRes.value.ok) {
        const d = await chartRes.value.json();
        setCallsChart(Array.isArray(d) ? d : d.data ?? []);
      }
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
    const id = window.setInterval(refetch, intervalMs);
    return () => window.clearInterval(id);
  }, [refetch, intervalMs]);

  return { stats, callsChart, loading, error, refetch };
}
