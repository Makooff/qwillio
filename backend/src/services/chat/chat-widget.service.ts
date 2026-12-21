import crypto from 'crypto';
import { prisma } from '../../config/database';
import type { ChatLang } from './chat-engine.service';
import { CHARACTERS, DEFAULT_CHARACTER_FR } from '../../config/voice-characters';
import { defaultCharacterForNiche } from '../../config/niche-personas';
import { resolveNiche } from '../../config/niches';

/**
 * Les gardes du widget PUBLIC. La clé publique se lit dans le code de la
 * page, donc elle désigne un client sans rien autoriser: ce sont l'origine
 * déclarée, le débit et les plafonds qui protègent.
 */

export const DEFAULT_BRAND_COLOR = '#7A5FFF';
const HEX = /^#[0-9a-fA-F]{6}$/;

export function newPublicKey(): string {
  return `qw_${crypto.randomBytes(18).toString('base64url')}`;
}

export function brandColorOf(raw: string | null | undefined): string {
  return raw && HEX.test(raw) ? raw : DEFAULT_BRAND_COLOR;
}

/** « https://www.Exemple.be/contact » → « www.exemple.be ». `null` si ce n'est pas un domaine. */
export function normaliseDomain(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let s = raw.trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/^[a-z]+:\/\//, '').replace(/^\*\./, '');
  s = s.split(/[/?#]/)[0].replace(/:\d+$/, '').replace(/\.$/, '');
  if (s === 'localhost') return s;
  return /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(s) ? s : null;
}

export function normaliseDomains(raw: unknown, max = 10): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[\s,]+/) : [];
  const out = new Set<string>();
  for (const d of list) {
    const n = normaliseDomain(d);
    if (n) out.add(n);
    if (out.size >= max) break;
  }
  return Array.from(out);
}

/**
 * L'origine est-elle un des domaines déclarés (ou un de ses sous-domaines)?
 * « exemple.be » couvre « www.exemple.be », jamais « exemple.be.evil.com » ni
 * « notexemple.be ». Sans domaine déclaré, rien n'est autorisé.
 */
export function originAllowed(origin: string | undefined | null, allowed: string[]): boolean {
  if (!origin || allowed.length === 0) return false;
  let host: string;
  try {
    const u = new URL(origin);
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && u.hostname === 'localhost')) return false;
    host = u.hostname.toLowerCase();
  } catch {
    return false;
  }
  return allowed.some((d) => host === d || host.endsWith(`.${d}`));
}

export function pageLang(raw: unknown): ChatLang {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase().slice(0, 2) : '';
  return s === 'nl' ? 'nl' : s === 'en' ? 'en' : 'fr';
}

/**
 * Fenêtre glissante en mémoire. Un processus seul sert l'API (Render), donc
 * la mémoire suffit; au pire un redémarrage remet les compteurs à zéro.
 */
export class SlidingLimiter {
  private hits = new Map<string, number[]>();
  constructor(private readonly max: number, private readonly windowMs: number, private readonly maxKeys = 50_000) {}

  take(key: string, now: number = Date.now()): boolean {
    const since = now - this.windowMs;
    const list = (this.hits.get(key) ?? []).filter((t) => t > since);
    if (list.length >= this.max) {
      this.hits.set(key, list);
      return false;
    }
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > this.maxKeys) {
      const first = this.hits.keys().next().value;
      if (first !== undefined) this.hits.delete(first);
    }
    return true;
  }
}

export interface WidgetSettings {
  clientId: string;
  widgetEnabled: boolean;
  allowedDomains: string[];
  brandColor: string | null;
}

export async function settingsByPublicKey(key: string): Promise<WidgetSettings | null> {
  if (!/^qw_[A-Za-z0-9_-]{10,60}$/.test(key)) return null;
  return prisma.chatChannelSettings.findUnique({
    where: { publicKey: key },
    select: { clientId: true, widgetEnabled: true, allowedDomains: true, brandColor: true },
  });
}

/** Les réglages du client, créés au premier accès avec une clé neuve et tout éteint. */
export async function ensureSettings(clientId: string) {
  const found = await prisma.chatChannelSettings.findUnique({ where: { clientId } });
  if (found) return found;
  return prisma.chatChannelSettings.upsert({
    where: { clientId },
    update: {},
    create: { clientId, publicKey: newPublicKey() },
  });
}

/**
 * Le portrait de l'agent, le même que dans le portail: le personnage choisi,
 * sinon celui du métier, sinon celui par défaut. Un chemin servi par le site
 * (`/characters/<id>.webp`), jamais une adresse venue du client.
 */
export function agentAvatarOf(client: { businessType?: string | null; vapiConfig?: unknown } | null): string | null {
  const cfg = (client?.vapiConfig ?? {}) as { characterId?: unknown };
  const id = typeof cfg.characterId === 'string' ? cfg.characterId : null;
  const picked = id ? CHARACTERS[id] : undefined;
  if (picked?.avatar) return picked.avatar;
  const fallback = defaultCharacterForNiche(resolveNiche(client?.businessType ?? null)) ?? DEFAULT_CHARACTER_FR;
  return CHARACTERS[fallback]?.avatar ?? null;
}
