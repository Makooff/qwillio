/**
 * L'AUDIO D'UN APPEL, enregistré par l'agent et gardé dans notre base.
 *
 * Avant, on demandait à Twilio d'enregistrer l'appel en cours. Un appel de
 * trunk SIP n'existe dans l'API Twilio qu'une fois terminé
 * (help.twilio.com/articles/43051781532059) : la demande échouait à chaque
 * appel et le portail n'a jamais eu un audio. L'agent entend les deux voix, il
 * remet donc lui-même un MP3 à la fin (`POST /api/voice-core/calls/recording`).
 *
 * `client_calls.recording_url` porte `qwillio-recording:<id>` : le portail et
 * la purge savent ainsi où est l'audio, comme pour une adresse Twilio.
 */
import { prisma } from '../../config/database';
import { logger } from '../../config/logger';

const PREFIXE = 'qwillio-recording:';
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** L'identifiant de notre audio, ou null si l'adresse n'est pas la nôtre. */
export function ownRecordingId(url: string | null | undefined): string | null {
  if (!url?.startsWith(PREFIXE)) return null;
  const id = url.slice(PREFIXE.length);
  return UUID.test(id) ? id : null;
}

/** Un vrai MP3 commence par une étiquette ID3 ou une trame MPEG. */
export function isMp3(data: Buffer): boolean {
  return data.length > 1000
    && (data.subarray(0, 3).toString('latin1') === 'ID3' || (data[0] === 0xff && (data[1] & 0xe0) === 0xe0));
}

/* La fiche finale est écrite après l'analyse, en arrière-plan : l'audio peut
   arriver avant elle comme après. On repasse donc, sans jamais remplacer. */
const REPASSES_MS = [15_000, 60_000, 180_000];

async function rattacher(clientId: string, room: string, url: string): Promise<void> {
  await prisma.clientCall.updateMany({
    where: { clientId, vapiCallId: room, recordingUrl: null },
    data: { recordingUrl: url },
  });
}

export const callRecordingService = {
  /** Garde l'audio et le relie à sa fiche. Rejouable : un audio par appel. */
  async store(clientId: string, room: string, data: Buffer): Promise<void> {
    const bytes = new Uint8Array(data);
    const { id } = await prisma.callRecording.upsert({
      where: { clientId_room: { clientId, room } },
      create: { clientId, room, data: bytes },
      update: { data: bytes },
      select: { id: true },
    });
    const url = PREFIXE + id;
    await rattacher(clientId, room, url);
    for (const attente of REPASSES_MS) {
      setTimeout(() => {
        rattacher(clientId, room, url).catch((e: Error) =>
          logger.warn(`[Enregistrement] rattachement à ${room}: ${e.message}`));
      }, attente).unref();
    }
    logger.info(`[Enregistrement] audio reçu pour ${room} (${Math.round(data.length / 1024)} Ko)`);
  },

  /** L'adresse de l'audio déjà reçu pour cet appel, sinon undefined. */
  async urlFor(clientId: string, room: string): Promise<string | undefined> {
    const row = await prisma.callRecording
      .findUnique({ where: { clientId_room: { clientId, room } }, select: { id: true } })
      .catch(() => null);
    return row ? PREFIXE + row.id : undefined;
  },

  async read(clientId: string, id: string): Promise<{ data: Buffer; mimeType: string } | null> {
    const row = await prisma.callRecording.findFirst({
      where: { id, clientId }, select: { data: true, mimeType: true },
    });
    return row ? { data: Buffer.from(row.data), mimeType: row.mimeType } : null;
  },

  /** Vrai aussi quand l'audio n'y était déjà plus : l'objectif est atteint. */
  async remove(clientId: string, id: string): Promise<boolean> {
    await prisma.callRecording.deleteMany({ where: { id, clientId } });
    return true;
  },
};
