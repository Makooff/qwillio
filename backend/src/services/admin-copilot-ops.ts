import crypto from 'crypto';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { PLANS } from '../config/plans';
import { getErrors, markResolved } from '../utils/error-store';
import { prospectWorkbenchService } from './prospect-workbench.service';
import { socialPostsService, pickPost, brusselsToday } from './social-posts.service';

/**
 * Ce que l'agent sait faire EN PLUS de la prospection : tout ce que le tableau
 * de bord admin montre (chiffres, clients, appels, facturation, lignes,
 * erreurs, bot) et ce qu'il fait (bot, lignes, conversion, recherche de
 * prospects), plus un « quoi faire aujourd'hui » qu'aucun écran ne donne.
 *
 * Les gestes qui engagent (allumer le bot qui appelle des inconnus, payer une
 * recherche Apify, créer un client, déclarer une ligne active) ne partent pas
 * sur la parole du modèle. L'outil rend une ACTION EN ATTENTE signée, l'écran
 * affiche un bouton « Confirmer », et c'est le clic du fondateur qui l'exécute
 * (`executeConfirmed`). Le modèle ne voit jamais de quoi la déclencher lui-même.
 */

export interface CopilotPending {
  tool: string;
  label: string;
  details: string[];
  token: string;
}

export interface OpsContext {
  activity: { tool: string; label: string; ok: boolean; prospectId?: string }[];
  pending: CopilotPending[];
}

const fn = (name: string, description: string, properties: Record<string, any> = {}, required: string[] = []) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required } },
});

/** Les gestes qui attendent le clic du fondateur. */
export const CONFIRMED_TOOLS = new Set(['bot_control', 'convert_prospect', 'set_line_state', 'scrape_prospects']);

const CLIENT_STATUSES = ['active', 'trialing', 'past_due', 'canceled', 'incomplete', 'unpaid', 'paused'];
const LINE_STATES = ['none', 'shared', 'provisioning', 'pending_regulatory', 'active', 'failed'];

export const OPS_TOOLS = [
  fn('today_briefing',
    'Ce qui demande l’attention du fondateur AUJOURD’HUI : rappels dus, essais qui finissent, paiements en échec, clients sans appel, lignes en panne, erreurs serveur, post réseaux du jour. '
      + 'À utiliser pour « quoi de neuf », « je fais quoi aujourd’hui », « des urgences ? ».'),
  fn('dashboard', 'Les chiffres du tableau de bord : clients actifs, essais, MRR, nouveaux clients, prospects, appels du bot et des clients, état du bot.'),
  fn('list_clients', 'Liste des clients filtrés, avec forfait, statut, fin d’essai, état de la ligne et appels sur 30 jours.',
    {
      status: { type: 'string', description: CLIENT_STATUSES.join(' | ') },
      plan: { type: 'string', description: Object.keys(PLANS).join(' | ') },
      trialEndingInDays: { type: 'number', description: 'Seulement les essais qui finissent dans ce nombre de jours.' },
      limit: { type: 'number' },
    }),
  fn('client_calls', 'Les appels REÇUS par les réceptionnistes des clients (résumés, leads, rendez-vous demandés).',
    {
      clientId: { type: 'string', description: 'Un client précis, sinon tous.' },
      days: { type: 'number', description: 'Fenêtre en jours (défaut 7).' },
      leadsOnly: { type: 'boolean' },
      limit: { type: 'number' },
    }),
  fn('prospect_calls', 'Les appels PASSÉS par le bot de prospection (issue, intérêt, résumé).',
    {
      days: { type: 'number', description: 'Fenêtre en jours (défaut 7).' },
      minInterest: { type: 'number', description: 'Intérêt minimum, de 0 à 10.' },
      limit: { type: 'number' },
    }),
  fn('revenue', 'La facturation : MRR, clients payants par forfait, essais en cours, paiements en échec.'),
  fn('lines_status', 'Les lignes téléphoniques des clients qui demandent une action (en échec, partagée sur un abonnement payé, dossier en cours).'),
  fn('server_errors', 'Les dernières erreurs du serveur non résolues.'),
  fn('resolve_error', 'Marque une erreur serveur comme résolue.', { errorId: { type: 'string' } }, ['errorId']),
  fn('prospect_brief',
    'Le brief avant d’appeler un prospect : ce que dit son site, points d’accroche, douleurs probables. Plus riche que get_prospect.',
    { prospectId: { type: 'string' } }, ['prospectId']),
  fn('sales_script', 'Le script d’appel sur mesure pour ce prospect (généré une fois puis gardé).',
    { prospectId: { type: 'string' }, refresh: { type: 'boolean', description: 'Régénérer même s’il existe.' } }, ['prospectId']),
  fn('update_prospect', 'Corrige ou complète une fiche prospect (seulement les champs donnés).',
    {
      prospectId: { type: 'string' },
      contactName: { type: 'string' }, email: { type: 'string' }, phone: { type: 'string' },
      website: { type: 'string' }, city: { type: 'string' }, niche: { type: 'string' },
      interestLevel: { type: 'number', description: '0 à 10' },
      favorite: { type: 'boolean' },
    },
    ['prospectId']),
  fn('add_client_note', 'Ajoute une note datée à la fiche d’un client (elle s’ajoute, n’efface rien).',
    { clientId: { type: 'string' }, note: { type: 'string' } }, ['clientId', 'note']),
  fn('bot_control', 'Allume ou éteint le bot d’appels de prospection. Affiche un bouton Confirmer au fondateur, rien ne change avant son clic.',
    { action: { type: 'string', enum: ['start', 'stop'] } }, ['action']),
  fn('convert_prospect', 'Transforme un prospect en client (crée la fiche client). Affiche un bouton Confirmer, rien n’est créé avant le clic.',
    {
      prospectId: { type: 'string' },
      planType: { type: 'string', description: Object.keys(PLANS).join(' | ') },
      contactEmail: { type: 'string', description: 'Obligatoire si la fiche n’a pas d’e-mail.' },
      contactName: { type: 'string' },
    },
    ['prospectId']),
  fn('set_line_state', 'Consigne l’état de la ligne d’un client (ex. dossier déposé, ligne active). Affiche un bouton Confirmer.',
    {
      clientId: { type: 'string' },
      state: { type: 'string', enum: LINE_STATES },
      number: { type: 'string', description: 'Obligatoire pour « active ».' },
      reason: { type: 'string' },
    },
    ['clientId', 'state']),
  fn('scrape_prospects', 'Lance une recherche de nouveaux prospects (Google Maps via Apify, payante) par métiers et villes. Affiche un bouton Confirmer.',
    {
      niches: { type: 'array', items: { type: 'string' }, description: 'Métiers, ex. ["dentiste", "kiné"].' },
      cities: { type: 'array', items: { type: 'string' }, description: 'Villes, ex. ["Wavre", "Namur"].' },
    },
    ['niches', 'cities']),
];

// ── Utilitaires ──────────────────────────────────────────────────────────────

function str(value: unknown, max = 200): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function day(d: Date | null | undefined): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

function clampInt(value: unknown, def: number, min: number, max: number): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : def;
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
const daysAhead = (n: number) => new Date(Date.now() + n * 86_400_000);

function words(list: unknown, max: number): string[] {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map(v => str(v, 60)).filter(Boolean))].slice(0, max);
}

// ── Les actions en attente ──────────────────────────────────────────────────

const TOKEN_TTL_MS = 30 * 60_000;

function sign(payload: string): string {
  return crypto.createHmac('sha256', `copilot:${env.JWT_SECRET}`).update(payload).digest('base64url');
}

export function issueToken(tool: string, args: Record<string, unknown>, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ tool, args, exp: now + TOKEN_TTL_MS })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

/** Les jetons déjà exécutés : un double clic ne relance pas une recherche payante. */
const usedTokens = new Map<string, number>();

/**
 * L'action signée, ou null si le jeton est faux, modifié, périmé ou déjà
 * utilisé. `consume` le marque utilisé (une instance : suffisant pour un
 * double clic, qui arrive sur la même).
 */
export function readToken(token: unknown, now = Date.now(), consume = true): { tool: string; args: Record<string, unknown> } | null {
  if (typeof token !== 'string' || token.length > 4000) return null;
  const [payload, mac] = token.split('.');
  if (!payload || !mac) return null;
  const expected = sign(payload);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!CONFIRMED_TOOLS.has(data?.tool) || typeof data.exp !== 'number' || data.exp < now) return null;
    if (usedTokens.has(mac)) return null;
    if (consume) {
      for (const [k, exp] of usedTokens) if (exp < now) usedTokens.delete(k);
      usedTokens.set(mac, data.exp);
    }
    return { tool: data.tool, args: data.args && typeof data.args === 'object' ? data.args : {} };
  } catch {
    return null;
  }
}

// ── Préparation (sans effet) puis exécution (après clic) ────────────────────

type Prepared = { ok: true; args: Record<string, unknown>; label: string; details: string[] } | { ok: false; error: string };

async function prepare(name: string, a: any): Promise<Prepared> {
  switch (name) {
    case 'bot_control': {
      const action = a.action === 'start' ? 'start' : a.action === 'stop' ? 'stop' : null;
      if (!action) return { ok: false, error: 'Action inconnue (start ou stop).' };
      const bot = await prisma.botStatus.findFirst();
      return {
        ok: true, args: { action },
        label: action === 'start' ? 'Allumer le bot d’appels' : 'Éteindre le bot d’appels',
        details: [
          `État actuel : ${bot?.isActive ? 'allumé' : 'éteint'}`,
          `Appels aujourd’hui : ${bot?.callsToday ?? 0} / ${bot?.callsQuotaDaily ?? 50}`,
        ],
      };
    }
    case 'convert_prospect': {
      const p = await prisma.prospect.findUnique({
        where: { id: str(a.prospectId, 64) },
        select: { id: true, businessName: true, email: true, status: true, city: true },
      }).catch(() => null);
      if (!p) return { ok: false, error: 'Fiche introuvable.' };
      if (p.status === 'converted') return { ok: false, error: 'Ce prospect est déjà client.' };
      const planType = (str(a.planType, 20) || 'starter').toLowerCase();
      const plan = PLANS[planType as keyof typeof PLANS];
      if (!plan) return { ok: false, error: `Forfait inconnu. Choix : ${Object.keys(PLANS).join(', ')}.` };
      const contactEmail = str(a.contactEmail, 200) || p.email || '';
      if (!contactEmail) return { ok: false, error: 'Il faut un e-mail pour créer le client : demande-le au fondateur.' };
      return {
        ok: true,
        args: { prospectId: p.id, planType, contactEmail, contactName: str(a.contactName, 120) || undefined },
        label: `Créer le client ${p.businessName}`,
        details: [`Forfait ${plan.name}, ${plan.monthlyPriceEur} €/mois`, `E-mail : ${contactEmail}`, p.city ? `Ville : ${p.city}` : ''].filter(Boolean),
      };
    }
    case 'set_line_state': {
      const state = str(a.state, 30);
      if (!LINE_STATES.includes(state)) return { ok: false, error: `État inconnu. Choix : ${LINE_STATES.join(', ')}.` };
      const number = str(a.number, 30);
      if (state === 'active' && !number) return { ok: false, error: 'Un numéro est obligatoire pour une ligne active.' };
      const c = await prisma.client.findUnique({
        where: { id: str(a.clientId, 64) },
        select: { id: true, businessName: true, phoneSetupState: true, vapiPhoneNumber: true },
      }).catch(() => null);
      if (!c) return { ok: false, error: 'Client introuvable.' };
      return {
        ok: true,
        args: { clientId: c.id, state, number: number || undefined, reason: str(a.reason, 500) || undefined },
        label: `Ligne de ${c.businessName} : ${state}`,
        details: [`Avant : ${c.phoneSetupState}${c.vapiPhoneNumber ? ` (${c.vapiPhoneNumber})` : ''}`, number ? `Numéro : ${number}` : ''].filter(Boolean),
      };
    }
    case 'scrape_prospects': {
      if (!env.APIFY_API_KEY) return { ok: false, error: 'APIFY_API_KEY manque sur le serveur : la recherche est impossible.' };
      const niches = words(a.niches, 5);
      const cities = words(a.cities, 10);
      if (!niches.length || !cities.length) return { ok: false, error: 'Il faut au moins un métier et une ville.' };
      return {
        ok: true, args: { niches, cities },
        label: 'Chercher de nouveaux prospects',
        details: [`Métiers : ${niches.join(', ')}`, `Villes : ${cities.join(', ')}`, 'Recherche Apify payante, en arrière-plan.'],
      };
    }
    default:
      return { ok: false, error: 'Action inconnue.' };
  }
}

/** Exécute une action CONFIRMÉE par le clic du fondateur. */
export async function executeConfirmed(tool: string, a: Record<string, any>): Promise<{ ok: boolean; message: string; clientId?: string }> {
  switch (tool) {
    case 'bot_control': {
      const isActive = a.action === 'start';
      const existing = await prisma.botStatus.findFirst();
      if (existing) await prisma.botStatus.update({ where: { id: existing.id }, data: { isActive } });
      else await prisma.botStatus.create({ data: { isActive, callsQuotaDaily: 50, callsToday: 0 } });
      return { ok: true, message: isActive ? 'Bot allumé.' : 'Bot éteint.' };
    }
    case 'convert_prospect': {
      const result: any = await prospectWorkbenchService.convert(String(a.prospectId), {
        planType: a.planType, contactEmail: a.contactEmail, contactName: a.contactName,
      });
      if (!result.ok) return { ok: false, message: `Client non créé (${result.error}).` };
      return { ok: true, message: `Client créé : ${result.client.businessName}.`, clientId: result.client.id };
    }
    case 'set_line_state': {
      const updated = await prisma.client.updateMany({
        where: { id: String(a.clientId) },
        data: {
          phoneSetupState: String(a.state),
          phoneSetupReason: a.reason ? String(a.reason).slice(0, 500) : null,
          phoneSetupAt: new Date(),
          ...(a.number ? { vapiPhoneNumber: String(a.number).trim() } : {}),
        },
      });
      return updated.count ? { ok: true, message: `Ligne passée à « ${a.state} ».` } : { ok: false, message: 'Client introuvable.' };
    }
    case 'scrape_prospects': {
      const { apifyScrapingService } = await import('./apify-scraping.service');
      const niches = words(a.niches, 5);
      const cities = words(a.cities, 10);
      setImmediate(() => {
        apifyScrapingService.runCustomScrape({ niches, cities }).catch(() => { /* journalisé par le service */ });
      });
      return { ok: true, message: `Recherche lancée (${niches.join(', ')} à ${cities.join(', ')}). Les fiches arrivent dans Leads d’ici quelques minutes.` };
    }
    default:
      return { ok: false, message: 'Action inconnue.' };
  }
}

// ── Les outils ───────────────────────────────────────────────────────────────

export async function runOpsTool(name: string, args: any, ctx: OpsContext): Promise<unknown> {
  const a = args && typeof args === 'object' ? args : {};

  if (CONFIRMED_TOOLS.has(name)) {
    const prepared = await prepare(name, a);
    if (!prepared.ok) {
      ctx.activity.push({ tool: name, label: prepared.error, ok: false });
      return { ok: false, error: prepared.error };
    }
    ctx.pending.push({ tool: name, label: prepared.label, details: prepared.details, token: issueToken(name, prepared.args) });
    ctx.activity.push({ tool: name, label: `En attente de ta confirmation : ${prepared.label}`, ok: true });
    return {
      ok: true, statut: 'en_attente_de_confirmation',
      note: 'Un bouton « Confirmer » est affiché au fondateur. RIEN n’est fait tant qu’il n’a pas cliqué : ne dis pas que c’est fait, dis-lui de confirmer.',
    };
  }

  switch (name) {
    case 'today_briefing': {
      const now = new Date();
      const endOfDay = new Date(now); endOfDay.setHours(23, 59, 59, 999);
      const [callbacks, nextActions, trials, pastDue, activeClients, recentCallers, lines] = await Promise.all([
        prisma.prospectCallLog.findMany({
          where: { callbackAt: { lte: endOfDay }, prospect: { callListAt: { not: null } } },
          orderBy: { callbackAt: 'asc' }, take: 15,
          select: { callbackAt: true, note: true, prospect: { select: { id: true, businessName: true, phone: true } } },
        }).catch(() => []),
        prisma.prospect.findMany({
          where: { nextActionDate: { lte: endOfDay }, status: { notIn: ['converted', 'lost'] } },
          orderBy: { nextActionDate: 'asc' }, take: 15,
          select: { id: true, businessName: true, nextAction: true, nextActionDate: true },
        }).catch(() => []),
        prisma.client.findMany({
          where: { trialEndDate: { gte: now, lte: daysAhead(3) }, subscriptionStatus: { in: ['trialing', 'active'] } },
          select: { id: true, businessName: true, trialEndDate: true, planType: true },
        }).catch(() => []),
        prisma.client.findMany({
          where: { subscriptionStatus: { in: ['past_due', 'unpaid', 'incomplete'] } },
          select: { id: true, businessName: true, subscriptionStatus: true, contactEmail: true },
        }).catch(() => []),
        prisma.client.findMany({
          where: { subscriptionStatus: { in: ['active', 'trialing'] }, createdAt: { lte: daysAgo(3) } },
          select: { id: true, businessName: true },
        }).catch(() => []),
        prisma.clientCall.groupBy({ by: ['clientId'], where: { createdAt: { gte: daysAgo(7) } } }).catch(() => []),
        prisma.client.count({
          where: {
            subscriptionStatus: { in: ['active', 'trialing'] },
            OR: [{ phoneSetupState: 'failed' }, { phoneSetupState: 'shared', subscriptionStatus: 'active' }],
          },
        }).catch(() => 0),
      ]);
      const posts = await socialPostsService.calendar().catch(() => null);
      const todayPost = posts ? pickPost(posts, brusselsToday()) : null;
      const called = new Set((recentCallers as any[]).map(r => r.clientId));
      const silent = activeClients.filter(c => !called.has(c.id));
      const errors = getErrors().filter(e => !e.resolved);
      ctx.activity.push({ tool: name, label: 'Briefing du jour préparé', ok: true });
      return {
        rappelsDus: callbacks.map(c => ({ prospectId: c.prospect.id, commerce: c.prospect.businessName, telephone: c.prospect.phone, le: day(c.callbackAt), note: c.note })),
        prochainesActionsDues: nextActions.map(p => ({ prospectId: p.id, commerce: p.businessName, action: p.nextAction, le: day(p.nextActionDate) })),
        essaisQuiFinissent: trials.map(c => ({ clientId: c.id, commerce: c.businessName, fin: day(c.trialEndDate), forfait: c.planType })),
        paiementsEnEchec: pastDue.map(c => ({ clientId: c.id, commerce: c.businessName, statut: c.subscriptionStatus, email: c.contactEmail })),
        clientsSansAppel7j: silent.slice(0, 10).map(c => ({ clientId: c.id, commerce: c.businessName })),
        lignesAReparer: lines,
        erreursServeur: errors.length,
        postReseauxDuJour: todayPost?.exact
          ? { heure: todayPost.exact.time, titre: todayPost.exact.title, note: 'send_social_post le lui envoie.' }
          : todayPost?.next ? { aucunAujourdhui: true, prochain: { date: todayPost.next.date, titre: todayPost.next.title } } : null,
      };
    }

    case 'dashboard': {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
      const [active, trialing, mrr, newClients, prospects, newProspects, botCallsToday, botCalls7, hot7, clientCallsToday, clientCalls30, bot] = await Promise.all([
        prisma.client.count({ where: { subscriptionStatus: 'active' } }),
        prisma.client.count({ where: { subscriptionStatus: 'trialing' } }),
        prisma.client.aggregate({ where: { subscriptionStatus: 'active' }, _sum: { monthlyFee: true } }),
        prisma.client.count({ where: { createdAt: { gte: monthStart } } }),
        prisma.prospect.count(),
        prisma.prospect.count({ where: { createdAt: { gte: monthStart } } }),
        prisma.call.count({ where: { createdAt: { gte: today } } }),
        prisma.call.count({ where: { createdAt: { gte: daysAgo(7) } } }),
        prisma.call.count({ where: { createdAt: { gte: daysAgo(7) }, interestLevel: { gte: 7 } } }),
        prisma.clientCall.count({ where: { createdAt: { gte: today } } }),
        prisma.clientCall.count({ where: { createdAt: { gte: daysAgo(30) } } }),
        prisma.botStatus.findFirst(),
      ]);
      ctx.activity.push({ tool: name, label: 'Tableau de bord lu', ok: true });
      return {
        clientsActifs: active, essaisEnCours: trialing, mrrEur: Number(mrr._sum.monthlyFee ?? 0),
        nouveauxClientsCeMois: newClients, prospects, nouveauxProspectsCeMois: newProspects,
        bot: { allume: Boolean(bot?.isActive), appelsAujourdhui: bot?.callsToday ?? 0, quota: bot?.callsQuotaDaily ?? 50 },
        appelsBotAujourdhui: botCallsToday, appelsBot7j: botCalls7, leadsChauds7j: hot7,
        appelsRecusParLesClientsAujourdhui: clientCallsToday, appelsRecusParLesClients30j: clientCalls30,
      };
    }

    case 'list_clients': {
      const where: any = {};
      const status = str(a.status, 30);
      if (status) where.subscriptionStatus = status;
      const plan = str(a.plan, 20).toLowerCase();
      if (plan) where.planType = plan;
      if (a.trialEndingInDays != null) {
        where.trialEndDate = { gte: new Date(), lte: daysAhead(clampInt(a.trialEndingInDays, 7, 0, 60)) };
      }
      const limit = clampInt(a.limit, 15, 1, 40);
      const [rows, total] = await Promise.all([
        prisma.client.findMany({
          where, orderBy: { createdAt: 'desc' }, take: limit,
          select: {
            id: true, businessName: true, city: true, planType: true, subscriptionStatus: true,
            trialEndDate: true, phoneSetupState: true, monthlyFee: true, createdAt: true,
          },
        }),
        prisma.client.count({ where }),
      ]);
      const calls = rows.length
        ? await prisma.clientCall.groupBy({
          by: ['clientId'], where: { clientId: { in: rows.map(r => r.id) }, createdAt: { gte: daysAgo(30) } }, _count: { _all: true },
        }).catch(() => [])
        : [];
      const byClient = new Map((calls as any[]).map(c => [c.clientId, c._count._all]));
      ctx.activity.push({ tool: name, label: `${total} client(s)`, ok: true });
      return {
        total,
        clients: rows.map(c => ({
          id: c.id, commerce: c.businessName, ville: c.city, forfait: c.planType, statut: c.subscriptionStatus,
          mensuelEur: Number(c.monthlyFee ?? 0), finEssai: day(c.trialEndDate), ligne: c.phoneSetupState,
          clientDepuis: day(c.createdAt), appels30j: byClient.get(c.id) ?? 0,
        })),
      };
    }

    case 'client_calls': {
      const where: any = { createdAt: { gte: daysAgo(clampInt(a.days, 7, 1, 90)) }, isSpam: false };
      const clientId = str(a.clientId, 64);
      if (clientId) where.clientId = clientId;
      if (a.leadsOnly === true) where.isLead = true;
      const rows = await prisma.clientCall.findMany({
        where, orderBy: { createdAt: 'desc' }, take: clampInt(a.limit, 15, 1, 40),
        select: {
          createdAt: true, callerName: true, callerNumber: true, durationSeconds: true, outcome: true, summary: true,
          isLead: true, bookingRequested: true, bookingDate: true, client: { select: { businessName: true } },
        },
      });
      ctx.activity.push({ tool: name, label: `${rows.length} appel(s) reçu(s) lus`, ok: true });
      return {
        appels: rows.map(r => ({
          le: r.createdAt.toISOString().slice(0, 16).replace('T', ' '), client: r.client?.businessName,
          appelant: r.callerName ?? r.callerNumber, duree: r.durationSeconds, issue: r.outcome,
          lead: r.isLead || undefined, rdv: r.bookingRequested ? day(r.bookingDate) ?? 'demandé' : undefined,
          resume: r.summary?.slice(0, 240) ?? null,
        })),
      };
    }

    case 'prospect_calls': {
      const where: any = { createdAt: { gte: daysAgo(clampInt(a.days, 7, 1, 90)) } };
      if (a.minInterest != null) where.interestLevel = { gte: clampInt(a.minInterest, 0, 0, 10) };
      const rows = await prisma.call.findMany({
        where, orderBy: { createdAt: 'desc' }, take: clampInt(a.limit, 15, 1, 40),
        select: {
          createdAt: true, status: true, outcome: true, interestLevel: true, durationSeconds: true, summary: true,
          prospect: { select: { id: true, businessName: true, city: true } },
        },
      });
      ctx.activity.push({ tool: name, label: `${rows.length} appel(s) du bot lus`, ok: true });
      return {
        appels: rows.map(r => ({
          le: r.createdAt.toISOString().slice(0, 16).replace('T', ' '), prospectId: r.prospect?.id,
          commerce: r.prospect?.businessName, ville: r.prospect?.city, statut: r.status, issue: r.outcome,
          interet: r.interestLevel, duree: r.durationSeconds, resume: r.summary?.slice(0, 240) ?? null,
        })),
      };
    }

    case 'revenue': {
      const [byPlan, mrr, trialing, failing, canceled30] = await Promise.all([
        prisma.client.groupBy({ by: ['planType'], where: { subscriptionStatus: 'active' }, _count: { _all: true }, _sum: { monthlyFee: true } }),
        prisma.client.aggregate({ where: { subscriptionStatus: 'active' }, _sum: { monthlyFee: true } }),
        prisma.client.count({ where: { subscriptionStatus: 'trialing' } }),
        prisma.client.findMany({ where: { subscriptionStatus: { in: ['past_due', 'unpaid', 'incomplete'] } }, select: { id: true, businessName: true, subscriptionStatus: true, monthlyFee: true } }),
        prisma.client.count({ where: { cancellationDate: { gte: daysAgo(30) } } }),
      ]);
      ctx.activity.push({ tool: name, label: 'Facturation lue', ok: true });
      return {
        mrrEur: Number(mrr._sum.monthlyFee ?? 0),
        parForfait: byPlan.map(p => ({ forfait: p.planType, clients: p._count._all, mensuelEur: Number(p._sum.monthlyFee ?? 0) })),
        essaisEnCours: trialing,
        paiementsEnEchec: failing.map(c => ({ clientId: c.id, commerce: c.businessName, statut: c.subscriptionStatus, mensuelEur: Number(c.monthlyFee ?? 0) })),
        resiliations30j: canceled30,
      };
    }

    case 'lines_status': {
      const rows = await prisma.client.findMany({
        where: {
          phoneSetupState: { in: ['none', 'shared', 'provisioning', 'pending_regulatory', 'failed'] },
          subscriptionStatus: { in: ['active', 'trialing'] },
        },
        select: { id: true, businessName: true, subscriptionStatus: true, vapiPhoneNumber: true, phoneSetupState: true, phoneSetupReason: true },
        take: 50,
      });
      ctx.activity.push({ tool: name, label: `${rows.length} ligne(s) à suivre`, ok: true });
      return {
        lignes: rows.map(c => ({
          clientId: c.id, commerce: c.businessName, abonnement: c.subscriptionStatus, etat: c.phoneSetupState,
          numero: c.vapiPhoneNumber, raison: c.phoneSetupReason?.slice(0, 200) ?? null,
        })),
      };
    }

    case 'server_errors': {
      const errors = getErrors().filter(e => !e.resolved).slice(0, 15);
      ctx.activity.push({ tool: name, label: `${errors.length} erreur(s) non résolue(s)`, ok: true });
      return { erreurs: errors.map(e => ({ id: e.id, le: e.timestamp.slice(0, 16).replace('T', ' '), route: e.route, message: e.message.slice(0, 300) })) };
    }

    case 'resolve_error': {
      const id = str(a.errorId, 40);
      const exists = getErrors().some(e => e.id === id);
      if (!exists) return { ok: false, error: 'Erreur introuvable.' };
      markResolved(id);
      ctx.activity.push({ tool: name, label: 'Erreur marquée résolue', ok: true });
      return { ok: true };
    }

    case 'prospect_brief': {
      const brief: any = await prospectWorkbenchService.brief(str(a.prospectId, 64)).catch(() => null);
      if (!brief) return { error: 'Fiche introuvable.' };
      ctx.activity.push({ tool: name, label: `Brief de ${brief.businessName}`, ok: true, prospectId: brief.id });
      const s = brief.website_signals || {};
      return {
        commerce: brief.businessName, metier: brief.niche || brief.businessType, ville: brief.city, site: brief.website,
        google: brief.google, pointsAccroche: brief.talkingPoints, douleurs: brief.painPoints,
        siteDit: s.scraped ? { rdvEnLigne: s.hasOnlineBooking, chat: s.hasChatWidget, eCommerce: s.hasEcommerce, dejaUneIA: s.hasAIReceptionist, outils: s.techStack } : null,
        notes: brief.notes?.slice(-800) ?? null, tentativesAppel: brief.callAttempts, scriptDejaPret: brief.hasScript,
      };
    }

    case 'sales_script': {
      const result: any = await prospectWorkbenchService.script(str(a.prospectId, 64), a.refresh === true).catch(() => null);
      if (!result) return { error: 'Fiche introuvable ou script indisponible.' };
      ctx.activity.push({ tool: name, label: result.cached ? 'Script relu' : 'Script généré', ok: true, prospectId: str(a.prospectId, 64) });
      return { script: JSON.stringify(result.script).slice(0, 3500) };
    }

    case 'update_prospect': {
      const id = str(a.prospectId, 64);
      const data: Record<string, unknown> = {};
      for (const key of ['contactName', 'email', 'phone', 'website', 'city', 'niche'] as const) {
        const v = str(a[key], 255);
        if (v) data[key] = v;
      }
      if (typeof data.email === 'string' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return { ok: false, error: 'E-mail illisible.' };
      if (a.interestLevel != null) data.interestLevel = clampInt(a.interestLevel, 0, 0, 10);
      if (typeof a.favorite === 'boolean') data.isFavorite = a.favorite;
      if (!Object.keys(data).length) return { ok: false, error: 'Aucun champ à modifier.' };
      const updated = await prisma.prospect.update({ where: { id }, data, select: { id: true, businessName: true } }).catch(() => null);
      ctx.activity.push({ tool: name, label: updated ? `Fiche ${updated.businessName} mise à jour` : 'Fiche introuvable', ok: Boolean(updated), prospectId: updated?.id });
      return updated ? { ok: true, champs: Object.keys(data) } : { ok: false, error: 'Fiche introuvable.' };
    }

    case 'add_client_note': {
      const id = str(a.clientId, 64);
      const note = str(a.note, 1000);
      if (!note) return { ok: false, error: 'Note vide.' };
      const c = await prisma.client.findUnique({ where: { id }, select: { id: true, notes: true, businessName: true } }).catch(() => null);
      if (!c) return { ok: false, error: 'Client introuvable.' };
      await prisma.client.update({
        where: { id },
        data: { notes: [c.notes?.trim(), `[${new Date().toISOString().slice(0, 10)}] ${note}`].filter(Boolean).join('\n') },
      });
      ctx.activity.push({ tool: name, label: `Note ajoutée à ${c.businessName}`, ok: true });
      return { ok: true };
    }

    default:
      return undefined;
  }
}

export const OPS_TOOL_NAMES = new Set(OPS_TOOLS.map(t => t.function.name));
