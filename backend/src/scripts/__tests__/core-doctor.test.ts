import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('../../config/database', () => ({ prisma: {} }));
vi.mock('../../config/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const { describeUsage, describeLatency } = await import('../core-doctor');

describe('voice:core-doctor', () => {
  it("dit qu'un usage absent n'a pas été remonté, sans l'appeler gratuit", () => {
    expect(describeUsage({})).toMatch(/non remonté/);
  });

  it('un coût inconnu se dit INCONNU et nomme le tarif manquant', () => {
    const line = describeUsage({ usage: { ttsChars: 10, models: { tts: 'sonic-2' },
      cost: { totalUsd: null, partialUsd: 0.001, unknown: ['tts:sonic-2'] } } });
    expect(line).toMatch(/INCONNU/);
    expect(line).toContain('tts:sonic-2');
    expect(line).toMatch(/pas le coût de l'appel/);
  });

  it('un coût connu est affiché', () => {
    expect(describeUsage({ usage: { cost: { totalUsd: 0.0123, unknown: [] } } })).toContain('0.0123 $');
  });

  it('les latences chiffrées seules', () => {
    expect(describeLatency({ latency: { ttfa: 412.4, stt: 'nova-3' } })).toBe('latences: ttfa=412');
    expect(describeLatency(null)).toBe('latences: aucune');
  });

  it('est en LECTURE SEULE (aucune écriture Prisma dans le source)', () => {
    const src = readFileSync(join(__dirname, '..', 'core-doctor.ts'), 'utf8');
    expect(src).not.toMatch(/\.(create|update|upsert|delete|deleteMany|updateMany|createMany)\(/);
    expect(src).not.toMatch(/\$executeRaw/);
  });

  it('est déclaré dans package.json', () => {
    const pkg = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'package.json'), 'utf8'));
    expect(pkg.scripts['voice:core-doctor']).toBe('tsx src/scripts/core-doctor.ts');
  });
});
