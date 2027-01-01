import { Request, Response } from 'express';
import { prisma } from '../config/database';
import { prospectQuerySchema } from '../utils/validators';
import { Prisma } from '@prisma/client';
import { parseProspectSearch, prospectSearchWhere, phonePatterns } from '../utils/prospect-search';
import { publicErrorMessage } from '../utils/public-error';

/** Les fiches dont le numéro, réduit à ses chiffres, contient la saisie. */
async function prospectIdsByPhone(digits: string): Promise<string[]> {
  const patterns = phonePatterns(digits);
  if (!patterns.length) return [];
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id::text AS id FROM prospects
    WHERE phone IS NOT NULL AND regexp_replace(phone, '[^0-9]', '', 'g') LIKE ANY (${patterns})
    LIMIT 500`;
  return rows.map(r => r.id);
}

export class ProspectsController {
  async list(req: Request, res: Response) {
    try {
      const query = prospectQuerySchema.parse(req.query);
      const where: Prisma.ProspectWhereInput = {};

      if (query.status) where.status = query.status;
      if (query.warm === 'true') where.status = { in: ['hot_lead', 'interested', 'qualified'] };
      if (query.businessType) where.businessType = query.businessType;
      if (query.niche) where.niche = query.niche;
      if (query.city) where.city = query.city;
      if (query.favorite === 'true') where.isFavorite = true;
      if (query.minScore !== undefined) where.score = { ...((where.score as any) || {}), gte: query.minScore };
      if (query.maxScore !== undefined) where.score = { ...((where.score as any) || {}), lte: query.maxScore };
      if (query.minInterest !== undefined) where.interestLevel = { gte: query.minInterest };
      // Calling by hand means a row without a number is noise.
      if (query.hasPhone === 'true') where.phone = { not: null };
      const parsed = parseProspectSearch(query.search ?? '');
      if (query.search) {
        const phoneIds = parsed.phoneDigits ? await prospectIdsByPhone(parsed.phoneDigits) : [];
        const searchWhere = prospectSearchWhere(parsed, phoneIds);
        if (searchWhere) where.AND = [searchWhere];
      }

      const [prospects, total] = await Promise.all([
        prisma.prospect.findMany({
          where,
          /* « Jamais visité » et « jamais contacté » finissent la liste dans les deux sens. */
          orderBy: ['lastVisitAt', 'lastContactDate', 'interestLevel', 'googleRating', 'googleReviewsCount'].includes(query.sortBy)
            ? { [query.sortBy]: { sort: query.sortOrder, nulls: 'last' } }
            : { [query.sortBy]: query.sortOrder },
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        }),
        prisma.prospect.count({ where }),
      ]);

      res.json({
        data: prospects,
        /* Ce que la case a compris : l'écran s'en sert pour proposer de
           chercher de NOUVEAUX business à cet endroit, pour ce métier. */
        interpreted: query.search ? {
          city: parsed.city ? { name: parsed.city.name, country: parsed.city.country } : null,
          niche: parsed.niche ? { key: parsed.niche.key, label: parsed.niche.label } : null,
          phone: Boolean(parsed.phoneDigits),
          // Des mots qui ne sont ni commune ni métier : un nom, que l'écran cherche aussi sur Google.
          rest: parsed.terms.length > 0,
        } : null,
        pagination: {
          total,
          page: query.page,
          limit: query.limit,
          totalPages: Math.ceil(total / query.limit),
        },
      });
    } catch (error: any) {
      res.status(400).json({ error: publicErrorMessage(error) });
    }
  }

  async getById(req: Request, res: Response) {
    try {
      const prospect = await prisma.prospect.findUnique({
        where: { id: req.params.id as string },
        include: {
          calls: { orderBy: { createdAt: 'desc' }, take: 10 },
          quotes: { orderBy: { createdAt: 'desc' } },
        },
      });

      if (!prospect) return res.status(404).json({ error: 'Prospect non trouvé' });
      res.json(prospect);
    } catch (error: any) {
      res.status(500).json({ error: publicErrorMessage(error) });
    }
  }

  async update(req: Request, res: Response) {
    try {
      const prospect = await prisma.prospect.update({
        where: { id: req.params.id as string },
        data: req.body,
      });
      res.json(prospect);
    } catch (error: any) {
      res.status(400).json({ error: publicErrorMessage(error) });
    }
  }

  // PATCH /api/prospects/:id/favorite — toggle/set the bookmark flag only.
  async setFavorite(req: Request, res: Response) {
    try {
      const favorite = req.body?.favorite === true || req.body?.favorite === 'true';
      const prospect = await prisma.prospect.update({
        where: { id: req.params.id as string },
        data: { isFavorite: favorite },
        select: { id: true, isFavorite: true },
      });
      res.json(prospect);
    } catch (error: any) {
      res.status(400).json({ error: publicErrorMessage(error) });
    }
  }

  async delete(req: Request, res: Response) {
    try {
      await prisma.prospect.delete({ where: { id: req.params.id as string } });
      res.json({ success: true });
    } catch (error: any) {
      res.status(400).json({ error: publicErrorMessage(error) });
    }
  }

  async getStats(_req: Request, res: Response) {
    try {
      const [total, byStatus, byCity, byType] = await Promise.all([
        prisma.prospect.count(),
        prisma.prospect.groupBy({ by: ['status'], _count: { id: true } }),
        prisma.prospect.groupBy({ by: ['city'], _count: { id: true }, orderBy: { _count: { id: 'desc' } }, take: 10 }),
        prisma.prospect.groupBy({ by: ['businessType'], _count: { id: true } }),
      ]);

      res.json({ total, byStatus, byCity, byType });
    } catch (error: any) {
      res.status(500).json({ error: publicErrorMessage(error) });
    }
  }
}

export const prospectsController = new ProspectsController();
