import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { parseWeekHours, dayWindow, minutesOf, describeHours, type WeekHours } from '../utils/opening-hours';
import { isValidTimeZone } from '../utils/zoned-time';
import { wouldLoop } from './voice/transfer-loop';
import { claimAdditionalNumberForClient, type StockClaim } from './voice/phone-stock.service';

/**
 * Les SITES d'un client multi-sites (offre Enterprise, 12/12/2026).
 *
 * La page tarifs vendait « Multi-sites & numéros multiples » sans qu'aucun
 * modèle ne porte un site. Un site est une SURCHARGE de la fiche client, comme
 * `ClientPhoneNumber`: nom, adresse, fuseau, horaires et transfert propres,
 * chaque champ vide valant « celui du client ». Il est désigné au décroché par
 * la ligne appelée (`client_phone_numbers.location_id`), jamais par ce que
 * l'appelant dit.
 *
 * Toute écriture porte `clientId` dans son WHERE (garde-fou
 * `tenant-scope.test.ts`, qui lit ce fichier).
 */

export interface LocationInput {
  name?: string;
  address?: string | null;
  timezone?: string | null;
  weekHours?: WeekHours | null;
  transferNumber?: string | null;
  forwardingType?: string | null;
  isActive?: boolean;
}

export type LocationValidation =
  | { ok: true; data: LocationInput }
  | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

/**
 * Lit un corps du portail. PARTIEL comme le PUT des réglages: une clé absente
 * ne touche rien, `null` ou `''` efface (le site reprend la valeur du client).
 * Les horaires passent par `parseWeekHours`, LA lecture des horaires: une
 * forme qu'il refuse est refusée ici, au lieu d'être stockée puis ignorée.
 */
export function parseLocationInput(body: unknown, creating: boolean): LocationValidation {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const data: LocationInput = {};

  if (b.name !== undefined || creating) {
    const name = text(b.name, 120);
    if (!name) return { ok: false, error: 'name_required' };
    data.name = name;
  }
  if (b.address !== undefined) data.address = text(b.address, 500);
  if (b.timezone !== undefined) {
    const tz = text(b.timezone, 64);
    if (tz && !isValidTimeZone(tz)) return { ok: false, error: 'invalid_timezone' };
    data.timezone = tz;
  }
  if (b.weekHours !== undefined) {
    if (b.weekHours === null || b.weekHours === '') data.weekHours = null;
    else {
      const hours = parseWeekHours(b.weekHours);
      if (!hours) return { ok: false, error: 'invalid_hours' };
      data.weekHours = hours;
    }
  }
  if (b.transferNumber !== undefined) {
    const n = text(b.transferNumber, 50);
    if (n && n.replace(/\D/g, '').length < 8) return { ok: false, error: 'invalid_transfer_number' };
    data.transferNumber = n;
  }
  if (b.forwardingType !== undefined) {
    const f = text(b.forwardingType, 50);
    if (f && !/^[a-z_]{1,50}$/.test(f)) return { ok: false, error: 'invalid_forwarding_type' };
    data.forwardingType = f;
  }
  if (b.isActive !== undefined) {
    if (typeof b.isActive !== 'boolean') return { ok: false, error: 'invalid_active' };
    data.isActive = b.isActive;
  }
  return { ok: true, data };
}

const LOCATION_SELECT = {
  id: true, name: true, address: true, timezone: true, weekHours: true,
  transferNumber: true, forwardingType: true, isActive: true, createdAt: true, updatedAt: true,
  phoneNumbers: { where: { isActive: true }, select: { id: true, number: true, label: true } },
} as const;

/** Le même refus de boucle que le transfert du client (`transfer-loop.ts`). */
async function transferLoops(clientId: string, transferNumber: string | null | undefined, forwardingType: unknown) {
  if (!transferNumber) return false;
  const lignes = await prisma.client.findUnique({
    where: { id: clientId },
    select: { vapiPhoneNumber: true, phoneNumbers: { select: { number: true } } },
  });
  return wouldLoop(transferNumber, { vapiPhoneNumber: lignes?.vapiPhoneNumber, declared: lignes?.phoneNumbers }, forwardingType);
}

export const clientLocationService = {
  list(clientId: string) {
    return prisma.clientLocation.findMany({
      where: { clientId },
      orderBy: { createdAt: 'asc' },
      select: LOCATION_SELECT,
    });
  },

  async create(clientId: string, data: LocationInput) {
    if (await transferLoops(clientId, data.transferNumber, data.forwardingType)) return { error: 'transfer_loop' as const };
    const created = await prisma.clientLocation.create({
      data: {
        clientId,
        name: data.name as string,
        address: data.address ?? null,
        timezone: data.timezone ?? null,
        weekHours: data.weekHours ? (data.weekHours as Prisma.InputJsonObject) : undefined,
        transferNumber: data.transferNumber ?? null,
        forwardingType: data.forwardingType ?? null,
        isActive: data.isActive ?? true,
      },
      select: LOCATION_SELECT,
    });
    return { location: created };
  },

  async update(clientId: string, id: string, data: LocationInput) {
    if (!isUuid(id)) return { error: 'not_found' as const };
    const before = await prisma.clientLocation.findFirst({ where: { id, clientId }, select: { forwardingType: true } });
    if (!before) return { error: 'not_found' as const };
    const forwarding = data.forwardingType !== undefined ? data.forwardingType : before.forwardingType;
    if (await transferLoops(clientId, data.transferNumber, forwarding)) return { error: 'transfer_loop' as const };
    const { weekHours, ...rest } = data;
    await prisma.clientLocation.updateMany({
      where: { id, clientId },
      data: {
        ...rest,
        /* `null` efface en base (JSON nul) : le site reprend les horaires du client. */
        ...(weekHours !== undefined
          ? { weekHours: weekHours === null ? Prisma.JsonNull : (weekHours as Prisma.InputJsonObject) }
          : {}),
      },
    });
    const location = await prisma.clientLocation.findFirst({ where: { id, clientId }, select: LOCATION_SELECT });
    return { location };
  },

  /**
   * Supprime le site. Ses lignes, appels et rendez-vous NE disparaissent PAS:
   * `ON DELETE SET NULL` les rend au client entier. Une ligne de site continue
   * donc de sonner, au nom du client.
   */
  async remove(clientId: string, id: string): Promise<boolean> {
    if (!isUuid(id)) return false;
    const { count } = await prisma.clientLocation.deleteMany({ where: { id, clientId } });
    return count > 0;
  },

  /**
   * Une ligne belge du STOCK pour ce site. Aucun nouveau chemin d'achat: la
   * prise atomique de `phone-stock.service` (ligne inscrite dans
   * `client_phone_numbers`, rendue au lot si elle ne sonne nulle part).
   */
  async assignLine(clientId: string, id: string): Promise<StockClaim | { kind: 'not_found' }> {
    if (!isUuid(id)) return { kind: 'not_found' };
    const site = await prisma.clientLocation.findFirst({
      where: { id, clientId },
      select: { name: true, client: { select: { vapiAssistantId: true } } },
    });
    if (!site) return { kind: 'not_found' };
    return claimAdditionalNumberForClient(clientId, {
      locationId: id,
      label: site.name.slice(0, 120),
      assistantId: site.client?.vapiAssistantId ?? null,
    });
  },
};

/** Le site actif qui dessert la ligne appelée, s'il y en a un. */
export async function locationIdForLine(clientId: string, numberForms: string[]): Promise<string | null> {
  if (!numberForms.length) return null;
  const ligne = await prisma.clientPhoneNumber.findFirst({
    where: { clientId, number: { in: numberForms }, isActive: true, location: { isActive: true } },
    select: { locationId: true },
  });
  return ligne?.locationId ?? null;
}

export interface LocationProfileBase {
  businessName: string;
  timezone: string;
  transferNumber: string | null;
  forwardingType?: string | null;
  weekHours: WeekHours | null;
  openingHours: string | null;
  language: string;
}

export interface LocationRow {
  id: string;
  name: string;
  address: string | null;
  timezone: string | null;
  weekHours: unknown;
  transferNumber: string | null;
  forwardingType: string | null;
}

/**
 * Ce que le site REMPLACE dans le profil d'appel. Pur, testé à part. Un champ
 * nul du site garde celui du client: un site qui n'a réglé que son adresse
 * répond avec les horaires du client, pas avec des horaires vides.
 */
export function overlayLocation(profil: LocationProfileBase, site: LocationRow) {
  const weekHours = parseWeekHours(site.weekHours);
  const lang = (['fr', 'en', 'nl'].includes(profil.language) ? profil.language : 'fr') as 'fr' | 'en' | 'nl';
  const timezone = site.timezone && isValidTimeZone(site.timezone) ? site.timezone : profil.timezone;
  return {
    locationId: site.id,
    locationName: site.name,
    locationAddress: site.address,
    timezone,
    weekHours: weekHours ?? profil.weekHours,
    openingHours: weekHours ? describeHours(weekHours, lang) : profil.openingHours,
    transferNumber: site.transferNumber || profil.transferNumber,
    forwardingType: site.forwardingType || profil.forwardingType || null,
  };
}

export async function loadLocation(clientId: string, locationId: string): Promise<LocationRow | null> {
  return prisma.clientLocation.findFirst({
    where: { id: locationId, clientId, isActive: true },
    select: { id: true, name: true, address: true, timezone: true, weekHours: true, transferNumber: true, forwardingType: true },
  });
}

/**
 * Le créneau tombe-t-il dans les horaires du SITE ? `null` = oui (ou rien à
 * juger: site sans horaires propres, le moteur a déjà appliqué ceux du client).
 */
export function closedReason(site: LocationRow, ymd: string, slot: string, fallbackTz: string):
  | null
  | { error: 'location_closed' | 'outside_hours'; window?: { from: string; to: string } } {
  const hours = parseWeekHours(site.weekHours);
  if (!hours) return null;
  const tz = site.timezone && isValidTimeZone(site.timezone) ? site.timezone : fallbackTz;
  const w = dayWindow(hours, ymd, tz);
  if (!w.open) return { error: 'location_closed' };
  const m = minutesOf(slot), from = minutesOf(w.from), to = minutesOf(w.to);
  if (m === null || from === null || to === null) return null;
  if (m < from || m >= to) return { error: 'outside_hours', window: { from: w.from, to: w.to } };
  return null;
}
