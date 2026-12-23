/**
 * Un CSV que le gérant ouvre dans Excel sans rien régler.
 *
 * Trois choix qui ne se devinent pas, et que l'export écrit par le navigateur
 * ratait tous les trois:
 * - le séparateur est le POINT-VIRGULE: un Excel réglé en français ou en
 *   néerlandais (Belgique) lit la virgule comme séparateur décimal, et un
 *   fichier à virgules s'ouvre en une seule colonne;
 * - le fichier commence par le BOM UTF-8, sans lequel Excel lit « Ã© » à la
 *   place de « é » dans chaque nom, chaque résumé;
 * - une cellule qui commence par `=`, `@` ou une tabulation est neutralisée:
 *   un appelant qui dicte « =HYPERLINK(...) » comme nom ne doit pas obtenir une
 *   formule exécutée sur le poste du gérant (injection CSV). Un numéro
 *   `+32 470…` reste tel quel: c'est un numéro, pas une formule.
 */
export const CSV_BOM = '﻿';
export const CSV_SEPARATOR = ';';

export interface CsvColumn<T> {
  label: string;
  value: (row: T) => unknown;
}

/** Les cellules qu'un tableur prendrait pour une formule. */
function neutralise(text: string): string {
  if (/^[=@\t\r]/.test(text)) return `'${text}`;
  /* `+` et `-` ouvrent aussi une formule, sauf quand ce qui suit est un
     nombre: un numéro de téléphone ou un montant négatif restent lisibles. */
  if (/^[+-]/.test(text) && !/^[+-][\d\s().,/]*$/.test(text)) return `'${text}`;
  return text;
}

/** Une cellule: texte neutralisé, guillemets doublés, entourée si besoin. */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text: string;
  if (value instanceof Date) text = Number.isNaN(value.getTime()) ? '' : value.toISOString();
  else if (Array.isArray(value)) text = value.map(v => String(v ?? '')).filter(Boolean).join(', ');
  else if (typeof value === 'boolean') text = value ? 'Oui' : 'Non';
  else text = String(value);
  text = neutralise(text);
  if (/[";\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** Le fichier entier: BOM, en-têtes, une ligne par enregistrement, fins CRLF. */
export function buildCsv<T>(columns: CsvColumn<T>[], rows: T[]): string {
  const lines = [columns.map(c => csvCell(c.label)).join(CSV_SEPARATOR)];
  for (const row of rows) {
    lines.push(columns.map(c => csvCell(c.value(row))).join(CSV_SEPARATOR));
  }
  return CSV_BOM + lines.join('\r\n') + '\r\n';
}

/**
 * Une date lisible par un humain dans le fuseau du commerce, et non l'ISO UTC
 * qu'un gérant devrait convertir de tête: « 04/12/2026 14:05 ».
 */
export function csvDateTime(value: Date | string | null | undefined, timeZone = 'Europe/Brussels'): string {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('fr-BE', {
    timeZone, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(d).replace(',', '');
}

/** Une date seule, même fuseau: « 04/12/2026 ». */
export function csvDate(value: Date | string | null | undefined, timeZone = 'Europe/Brussels'): string {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('fr-BE', { timeZone, day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
}

/** Le nom de fichier proposé au téléchargement: « qwillio-appels-2026-12-04.csv ». */
export function csvFilename(kind: string, now = new Date()): string {
  return `qwillio-${kind}-${now.toISOString().slice(0, 10)}.csv`;
}
