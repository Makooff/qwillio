import { describe, expect, it } from 'vitest';
import { filenameFromDisposition } from './download-csv';

describe('le nom du fichier exporté', () => {
  it('reprend celui que le serveur propose', () => {
    expect(filenameFromDisposition('attachment; filename="qwillio-appels-2026-12-04.csv"', 'x.csv')).toBe('qwillio-appels-2026-12-04.csv');
  });
  it("retombe sur le repli quand l'en-tête n'est pas lisible (CORS)", () => {
    expect(filenameFromDisposition(undefined, 'qwillio-leads.csv')).toBe('qwillio-leads.csv');
  });
});
