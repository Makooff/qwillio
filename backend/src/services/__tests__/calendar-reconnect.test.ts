import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { calendarAccountState, refreshTokenRefused } from '../calendar-provider.service';
import { OutlookCalendarError } from '../outlook-calendar.service';

const account = async () => ({ email: 'a@b.be' });

describe('agenda à reconnecter', () => {
  it('un jeton refusé par Google ou Microsoft demande une reconnexion', async () => {
    expect(await calendarAccountState(async () => { throw new Error('invalid_grant'); }, account))
      .toEqual({ email: null, needsReconnect: true });
    expect(refreshTokenRefused(new OutlookCalendarError('Microsoft token request failed (400)', 400, '{"error":"invalid_grant"}'))).toBe(true);
    expect(refreshTokenRefused({ message: 'Request failed', response: { data: { error: 'invalid_grant' } } })).toBe(true);
  });

  it('une panne ou une clé d\'application fausse ne la demande pas', async () => {
    for (const m of ['fetch failed', 'invalid_client', 'status 503']) {
      expect(await calendarAccountState(async () => { throw new Error(m); }, account)).toEqual({ email: null, needsReconnect: false });
    }
  });

  it('une adresse illisible n\'est pas un agenda refusé', async () => {
    expect(await calendarAccountState(async () => 't', async () => { throw new Error('Google userinfo failed (401)'); }))
      .toEqual({ email: null, needsReconnect: false });
    expect(await calendarAccountState(async () => 't', account)).toEqual({ email: 'a@b.be', needsReconnect: false });
  });

  it('connecter Google en fait l\'agenda actif', () => {
    const src = readFileSync(join(__dirname, '../../controllers/client-dashboard.controller.ts'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    const start = src.indexOf('async connectGoogleCalendar(');
    expect(start).toBeGreaterThan(-1);
    expect(src.slice(start, src.indexOf('async googleCalendarStatus(', start))).toContain("calendarProvider: 'google'");
  });
});
