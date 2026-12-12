import api from '../services/api';

/**
 * Télécharge un export CSV produit par le SERVEUR.
 *
 * L'export d'avant était écrit par le navigateur à partir des lignes chargées,
 * c'est-à-dire d'une page de vingt: le gérant croyait exporter son mois. Le
 * serveur applique les mêmes filtres que l'écran, sur toutes les pages.
 * Blob plutôt que lien direct: la route est authentifiée par un en-tête que
 * seule la couche `api` porte.
 */
export function filenameFromDisposition(header: string | undefined | null, fallback: string): string {
  const m = /filename="?([^";]+)"?/i.exec(header ?? '');
  return m?.[1] || fallback;
}

export async function downloadServerCsv(
  path: string,
  params: Record<string, string | undefined>,
  fallbackName: string,
): Promise<void> {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) if (v) clean[k] = v;
  const res = await api.get(path, { params: clean, responseType: 'blob' });
  const blob = res.data instanceof Blob ? res.data : new Blob([res.data], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filenameFromDisposition(res.headers?.['content-disposition'], fallbackName);
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
