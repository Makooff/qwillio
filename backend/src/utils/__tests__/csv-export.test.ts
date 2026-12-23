import { describe, expect, it } from 'vitest';
import { buildCsv, csvCell, csvDate, csvDateTime, csvFilename, CSV_BOM } from '../csv-export';
import { bookingsCsv, callsCsv, csvDuration, leadsCsv } from '../../services/portal-csv';
import { callSearch, clientBookingsWhere, clientCallsWhere } from '../../services/client-dashboard.service';

describe('le CSV que le gérant ouvre dans Excel', () => {
  it('commence par le BOM UTF-8 et sépare par des points-virgules, lignes en CRLF', () => {
    const csv = buildCsv([{ label: 'Nom', value: (r: { n: string }) => r.n }, { label: 'Ville', value: () => 'Liège' }], [{ n: 'Éloïse' }]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv).toBe(`${CSV_BOM}Nom;Ville\r\nÉloïse;Liège\r\n`);
  });

  it('entoure de guillemets une cellule qui porte un séparateur, un guillemet ou un retour', () => {
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('il a dit "oui"')).toBe('"il a dit ""oui"""');
    expect(csvCell('ligne 1\nligne 2')).toBe('"ligne 1\nligne 2"');
  });

  it('neutralise une formule dictée par un appelant, sans abîmer un numéro', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('+cmd|calc')).toBe("'+cmd|calc");
    expect(csvCell('+32 470 12 34 56')).toBe('+32 470 12 34 56');
    expect(csvCell('-12,50')).toBe('-12,50');
  });

  it('écrit vides les absents, Oui/Non les booléens', () => {
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(true)).toBe('Oui');
    expect(csvCell(false)).toBe('Non');
  });

  it('écrit les dates dans le fuseau du commerce', () => {
    expect(csvDateTime('2026-12-04T13:05:00.000Z', 'Europe/Brussels')).toBe('04/12/2026 14:05');
    expect(csvDate('2026-12-04T12:00:00.000Z', 'Europe/Brussels')).toBe('04/12/2026');
    expect(csvDateTime(null)).toBe('');
    expect(csvDateTime('pas une date')).toBe('');
  });

  it('nomme le fichier par type et par jour', () => {
    expect(csvFilename('appels', new Date('2026-12-04T10:00:00Z'))).toBe('qwillio-appels-2026-12-04.csv');
  });
});

describe('les trois exports du portail', () => {
  it('appels: en-têtes français, valeurs traduites', () => {
    const csv = callsCsv([{
      createdAt: '2026-12-04T13:05:00.000Z', callerNumber: '+32470123456', nameCollected: 'Jean Dupont',
      durationSeconds: 125, status: 'completed', sentiment: 'positive', isLead: true, summary: 'Veut un rendez-vous; mardi',
    }], 'Europe/Brussels');
    const [head, row] = csv.replace(CSV_BOM, '').split('\r\n');
    expect(head).toBe('Date;Numéro;Nom;Durée;Statut;Sentiment;Résultat;Lead;Score lead;Rendez-vous demandé;Résumé');
    expect(row).toBe('04/12/2026 14:05;+32470123456;Jean Dupont;2 min 05;Terminé;Positif;;Oui;;Non;"Veut un rendez-vous; mardi"');
  });

  it('leads et rendez-vous: une ligne par enregistrement', () => {
    expect(leadsCsv([{ name: 'A', status: 'contacted', callCount: 2 }]).split('\r\n')[1]).toBe('A;;;Contacté;;2;;;Non;;');
    expect(bookingsCsv([{ bookingDate: '2026-12-04T12:00:00.000Z', bookingTime: '09:30', customerName: 'B', status: 'confirmed' }], 'Europe/Brussels')
      .split('\r\n')[1]).toBe('04/12/2026;09:30;B;;;;Confirmé;;');
  });

  it('durée lisible', () => {
    expect(csvDuration(45)).toBe('45 s');
    expect(csvDuration(0)).toBe('');
  });
});

describe('les filtres de liste et d’export sont cloisonnés au client du jeton', () => {
  it('le WHERE des appels porte toujours le clientId, recherche comprise', () => {
    const where = clientCallsWhere('client_1', { q: 'Dupont', sentiment: 'positive' });
    expect(where.clientId).toBe('client_1');
    expect(where.sentiment).toBe('positive');
    expect(where.OR).toBeDefined();
  });

  it('cherche un numéro sur ses chiffres, avec la forme sans zéro initial', () => {
    const or = callSearch('0470 12')!;
    expect(or).toContainEqual({ callerNumber: { contains: '047012' } });
    expect(or).toContainEqual({ callerNumber: { contains: '47012' } });
    expect(callSearch('a')).toBeNull();
  });

  it('le WHERE des rendez-vous porte toujours le clientId', () => {
    expect(clientBookingsWhere('client_2', true).clientId).toBe('client_2');
    expect(clientBookingsWhere('client_2', true, undefined, 'Martin').clientId).toBe('client_2');
  });
});
