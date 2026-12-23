import { Request, Response } from 'express';
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { knowledgePreset } from '../config/knowledge-presets';
import { UnsafeUrlError } from '../utils/safe-fetch';
import { crawlSite } from '../services/knowledge-import/crawler';
import { docxToText } from '../services/knowledge-import/docx-text';
import { proposeKnowledge, transcribePdf, type SourceText } from '../services/knowledge-import/proposer';

/**
 * Importer la base de connaissances depuis le site du client ou un document.
 *
 * Ces routes ne LISENT que: elles rendent des propositions, chacune avec sa
 * source et l'extrait qui la prouve. Rien n'est écrit en base ici; le gérant
 * valide dans le portail, et c'est le PUT partiel de `/settings` (champs
 * nommés, services) qui enregistre ce qu'il a gardé.
 */

export const MAX_DOCUMENT_BYTES = 6 * 1024 * 1024;
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

async function presetFor(clientId: string) {
  const client = await prisma.client.findUnique({ where: { id: clientId }, select: { businessType: true } });
  return knowledgePreset(client?.businessType);
}

function failure(res: Response, error: unknown) {
  const message = (error as Error)?.message || '';
  if (error instanceof UnsafeUrlError) return res.status(400).json({ error: 'unsafe_url', reason: error.reason });
  if (message === 'extraction_unavailable') return res.status(503).json({ error: 'extraction_unavailable' });
  if (message === 'docx_unreadable') return res.status(422).json({ error: 'document_unreadable' });
  logger.warn(`[KnowledgeImport] failed: ${message}`);
  return res.status(502).json({ error: 'import_failed' });
}

export const knowledgeImportController = {
  /** POST /my-dashboard/knowledge/import/url { url } */
  async fromUrl(req: Request, res: Response) {
    const clientId = (req as any).clientId as string;
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!url || url.length > 500) return res.status(400).json({ error: 'unsafe_url', reason: 'invalid' });
    try {
      const [preset, crawl] = await Promise.all([presetFor(clientId), crawlSite(url)]);
      if (crawl.pages.length === 0) {
        return res.status(422).json({ error: 'nothing_read', blockedByRobots: crawl.blockedByRobots, failed: crawl.failed });
      }
      const sources: SourceText[] = crawl.pages.map(p => ({ url: p.url, text: p.text }));
      const proposals = await proposeKnowledge(sources, preset);
      res.json({
        source: {
          kind: 'website',
          pages: crawl.pages.map(p => ({ url: p.url, title: p.title })),
          blockedByRobots: crawl.blockedByRobots,
          failed: crawl.failed,
        },
        proposals,
      });
    } catch (error) {
      failure(res, error);
    }
  },

  /** POST /my-dashboard/knowledge/import/document { fileName, mimeType, data } (base64) */
  async fromDocument(req: Request, res: Response) {
    const clientId = (req as any).clientId as string;
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.slice(0, 200) : 'document';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : '';
    const data = typeof req.body?.data === 'string' ? Buffer.from(req.body.data, 'base64') : Buffer.alloc(0);
    if (!data.length) return res.status(400).json({ error: 'document_missing' });
    if (data.length > MAX_DOCUMENT_BYTES) return res.status(413).json({ error: 'document_too_large' });
    const isPdf = mimeType === 'application/pdf' || data.subarray(0, 5).toString('latin1') === '%PDF-';
    const isDocx = mimeType === DOCX_MIME || /\.docx$/i.test(fileName);
    if (!isPdf && !isDocx) return res.status(415).json({ error: 'document_type' });
    try {
      const preset = await presetFor(clientId);
      // Le document est tenu en mémoire le temps de la requête, jamais stocké.
      const text = isPdf ? await transcribePdf(data, fileName) : docxToText(data);
      if (text.trim().length < 40) return res.status(422).json({ error: 'nothing_read' });
      const label = fileName.replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 120) || 'document';
      const proposals = await proposeKnowledge([{ url: label, text: text.slice(0, 60_000) }], preset);
      res.json({ source: { kind: 'document', pages: [{ url: label, title: label }], blockedByRobots: 0, failed: 0 }, proposals });
    } catch (error) {
      failure(res, error);
    }
  },
};
