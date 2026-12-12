import compression from 'compression';
import type { Request, Response } from 'express';

/**
 * Compression gzip/brotli des réponses JSON du portail.
 *
 * La liste des appels rend le transcript de chaque ligne, l'aperçu une série
 * de trente jours : du texte très répétitif, qui se compresse d'un facteur
 * 5 à 10 et que le navigateur décompresse gratuitement.
 *
 * TROIS EXCLUSIONS, et elles comptent plus que le gain :
 * - le FLUX (`text/event-stream`, chat de configuration, custom-LLM Vapi) :
 *   un flux compressé est mis en tampon par zlib jusqu'à remplir un bloc,
 *   donc l'utilisateur voit la réponse arriver d'un coup à la fin au lieu
 *   d'arriver mot à mot ;
 * - le pont `/api/voice-core` : il sert le worker PENDANT l'appel, dans la
 *   même région, en petites réponses. Il n'y a rien à gagner, et le moindre
 *   écart de client HTTP côté Python se paierait en silence sur la ligne ;
 * - un `Range` (lecture d'enregistrement) : compresser une plage d'octets en
 *   casse le sens, et l'audio est déjà compressé.
 */
export function shouldCompress(req: Request, res: Response): boolean {
  const url = req.originalUrl || req.url || '';
  if (url.startsWith('/api/voice-core')) return false;
  if (req.headers.range) return false;
  if (String(req.headers.accept || '').includes('text/event-stream')) return false;
  const type = String(res.getHeader('Content-Type') || '');
  if (type.includes('text/event-stream')) return false;
  return compression.filter(req, res);
}

export const compressionMiddleware = compression({ filter: shouldCompress, threshold: 1024 });
