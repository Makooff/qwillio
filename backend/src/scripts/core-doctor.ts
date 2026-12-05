/**
 * Le docteur du moteur `qwillio-voice-core`, en LECTURE SEULE.
 *
 *   npm run voice:core-doctor [-- --email=<contact_email>] [-- --limit=N]
 *
 * `voice:doctor`, `voice:audit`, `voice:resync` et `voice:validate`
 * interrogent l'API Vapi : sur le core, ils ne disent rien de ce qui décroche
 * (CLAUDE.md, « READ THIS FIRST (2) »). Celui-ci lit ce que le core laisse
 * réellement chez nous : les derniers appels (cerveau, latences, usage, coût),
 * l'âge du dernier pouls du worker, la clé du pont, la boîte de fin d'appel en
 * lettre morte, la présence des enregistrements et les numéros que le worker
 * peut résoudre.
 *
 * ATTENTION, la règle de 6duotrigesies : ce script lit l'environnement du
 * POSTE qui le lance, pas celui de Render. La ligne « clé du pont » dit donc si
 * CE poste en a une ; la seule preuve que la production en a une est un appel
 * qui a laissé sa fiche, ou un pouls récent (le pont répond 503 sans clé).
 */
import { prisma } from '../config/database';
import { env } from '../config/env';
import { HEARTBEAT_STALE_MS } from '../services/voice/worker-heartbeat.service';

function arg(name: string): string | undefined {
  const pref = `--${name}=`;
  const hit = process.argv.find(a => a.startsWith(pref));
  return hit ? hit.slice(pref.length).trim() || undefined : undefined;
}

type Meta = Record<string, unknown> | null;
const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

function minutes(ms: number): string {
  if (ms < 60_000) return `${Math.round(ms / 1000)} s`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)} min`;
  return `${(ms / 3_600_000).toFixed(1)} h`;
}

/** Une ligne lisible de l'usage et de son coût, sans rien inventer. */
export function describeUsage(meta: Meta): string {
  const usage = obj(meta?.usage);
  if (!usage) return 'usage: non remonté (worker antérieur au contrat usage)';
  const cost = obj(usage.cost);
  const models = obj(usage.models) ?? {};
  const parts = [
    `LLM ${usage.llmInputTokens ?? 0} in / ${usage.llmCachedTokens ?? 0} cache / ${usage.llmOutputTokens ?? 0} out (${models.llm ?? '?'})`,
    `STT ${usage.sttSeconds ?? 0} s (${models.stt ?? '?'})`,
    `TTS ${usage.ttsChars ?? 0} car. (${models.tts ?? '?'})`,
  ];
  let cout = 'coût: non calculé';
  if (cost) {
    const unknown = Array.isArray(cost.unknown) ? (cost.unknown as string[]) : [];
    cout = typeof cost.totalUsd === 'number'
      ? `coût: ${cost.totalUsd.toFixed(4)} $`
      : `coût: INCONNU, tarif manquant pour ${unknown.join(', ') || '?'}` +
        ` (postes connus: ${Number(cost.partialUsd ?? 0).toFixed(4)} $, ce n'est pas le coût de l'appel)`;
  }
  return `usage: ${parts.join(' · ')} · ${cout}`;
}

export function describeLatency(meta: Meta): string {
  const lat = obj(meta?.latency);
  if (!lat) return 'latences: aucune';
  const nums = Object.entries(lat)
    .filter(([, v]) => typeof v === 'number')
    .slice(0, 8)
    .map(([k, v]) => `${k}=${Math.round(v as number)}`);
  return nums.length ? `latences: ${nums.join(' ')}` : 'latences: aucune mesure chiffrée';
}

async function main() {
  const email = arg('email');
  const limit = Math.min(50, Math.max(1, Number(arg('limit') || 5) || 5));
  const now = Date.now();

  console.log('\n=== voice:core-doctor (lecture seule) ===\n');
  console.log(`moteur configuré sur CE poste: VOICE_RUNTIME=${env.VOICE_RUNTIME}`);
  console.log(
    `clé du pont sur CE poste: ${(process.env.VOICE_CORE_API_KEY || '').trim() ? 'présente' : 'ABSENTE'}` +
      ` · signature exigée: ${(process.env.VOICE_CORE_REQUIRE_SIGNATURE || '').trim().toLowerCase() === 'true' ? 'oui' : 'non'}` +
      ' (environnement du poste, pas de Render)',
  );

  // ── Le pouls du worker ──
  const beats = await prisma.voiceCoreHeartbeat
    .findMany({ orderBy: { lastSeenAt: 'desc' }, take: 5 })
    .catch(() => null);
  if (beats === null) {
    console.log('pouls du worker: table illisible (migration 20261204000000 pas encore appliquée ?)');
  } else if (beats.length === 0) {
    console.log('pouls du worker: JAMAIS reçu. Le worker n\'envoie pas encore POST /api/voice-core/heartbeat, la veille reste désarmée.');
  } else {
    for (const b of beats) {
      const age = now - b.lastSeenAt.getTime();
      const etat = age >= HEARTBEAT_STALE_MS ? 'MUET' : 'vivant';
      console.log(
        `pouls du worker ${b.workerId}: ${etat}, il y a ${minutes(age)}` +
          `${b.agentName ? ` · agent ${b.agentName}` : ''}${b.version ? ` · v${b.version}` : ''}` +
          `${b.region ? ` · ${b.region}` : ''}${b.activeCalls !== null ? ` · ${b.activeCalls} appel(s) en cours` : ''}`,
      );
    }
  }

  // ── La boîte de fin d'appel ──
  const clientFilter = email ? await prisma.client.findFirst({ where: { contactEmail: email }, select: { id: true, businessName: true } }) : null;
  if (email && !clientFilter) {
    console.log(`\nAucun client avec contact_email = ${email}.\n`);
    return;
  }
  const where = clientFilter ? { clientId: clientFilter.id } : {};
  const [dead, retry] = await Promise.all([
    prisma.agentCrmActivity.count({ where: { ...where, type: 'voice_completion', status: 'dead_letter' } }),
    prisma.agentCrmActivity.count({ where: { ...where, type: 'voice_completion', status: 'retry' } }),
  ]);
  console.log(
    `fins d'appel en lettre morte: ${dead}${dead > 0 ? ' (À LIRE: ces appels n\'ont pas de fiche complète)' : ''}` +
      ` · en reprise: ${retry}`,
  );

  // ── Les numéros que le worker peut résoudre ──
  const clients = await prisma.client.findMany({
    where: clientFilter ? { id: clientFilter.id } : { OR: [{ vapiPhoneNumber: { not: null } }, { phoneNumbers: { some: { isActive: true } } }] },
    select: {
      businessName: true, vapiPhoneNumber: true,
      phoneNumbers: { where: { isActive: true }, select: { number: true, label: true } },
    },
    take: 50,
  });
  console.log(`\nnuméros résolus par GET /context/by-number (${clients.length} client(s)):`);
  for (const c of clients) {
    const nums = [c.vapiPhoneNumber, ...c.phoneNumbers.map(p => `${p.number}${p.label ? ` (${p.label})` : ''}`)].filter(Boolean);
    console.log(`  ${c.businessName}: ${nums.length ? nums.join(', ') : 'AUCUN numéro, le worker ne le trouvera pas'}`);
  }
  console.log(
    `trunk SIP sur CE poste: région ${env.TWILIO_TRUNK_REGION || '(défaut)'} · edge ${env.TWILIO_TRUNK_EDGE || '(défaut)'}` +
      ' (l\'aiguillage du numéro vers LiveKit se lit dans la console Twilio, pas ici)',
  );

  // ── Les derniers appels du core ──
  const calls = await prisma.clientCall.findMany({
    where: { ...where, metadata: { path: ['source'], equals: 'voice-core' } },
    orderBy: { startedAt: 'desc' },
    take: limit,
    select: {
      vapiCallId: true, status: true, startedAt: true, durationSeconds: true, recordingUrl: true,
      transcript: true, metadata: true, client: { select: { businessName: true } },
    },
  });
  console.log(`\nderniers appels du core (${calls.length}):`);
  if (calls.length === 0) console.log('  aucun. Tant qu\'aucun appel réel n\'est passé, latence et coût restent inconnus.');
  for (const c of calls) {
    const meta = obj(c.metadata);
    const silent = !String(c.transcript ?? '').trim();
    console.log(
      `\n  ${c.startedAt?.toISOString() ?? '?'} · ${c.client?.businessName ?? '?'} · ${c.status} · ${c.durationSeconds ?? 0} s` +
        ` · cerveau ${String(meta?.brain ?? 'inconnu')}${silent ? ' · SANS UNE PAROLE' : ''}`,
    );
    console.log(`    salle ${c.vapiCallId}`);
    console.log(`    ${describeLatency(meta)}`);
    console.log(`    ${describeUsage(meta)}`);
    console.log(
      `    enregistrement: ${c.recordingUrl ? 'présent' : meta?.recordingSid ? `SID ${String(meta.recordingSid)} sans URL` : 'aucun (normal si le client a coupé l\'enregistrement)'}`,
    );
  }
  console.log('');
}

if (require.main === module) {
  main()
    .catch(e => {
      console.error(`[core-doctor] ${(e as Error).message}`);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
