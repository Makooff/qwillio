import { Router, Request, Response } from 'express';
import { findIntegration, isConnectable, catalogueForBusinessType, CLIENT_CALENDAR_INTEGRATIONS } from '../config/integrations';
import { authMiddleware, clientMiddleware } from '../middleware/auth.middleware';
import { requireCapability } from '../middleware/plan.middleware';
import { prisma } from '../config/database';
import { googleCalendarService } from '../services/google-calendar.service';
import { outlookCalendarService } from '../services/outlook-calendar.service';
import { calendarAccountState, type CalendarAccountState } from '../services/calendar-provider.service';
import { publicErrorMessage } from '../utils/public-error';

const router = Router();

// All routes require JWT auth + client role (clientId is set by clientMiddleware)
router.use(authMiddleware);
router.use(clientMiddleware);
/* « Intégrations CRM natives », vendues à partir de Pro. Posé sur le routeur
   entier: une route CRM ajoutée demain hérite du contrôle sans y penser.

   Une seule exception, et elle est nommée ici plutôt que laissée à l'ordre de
   déclaration: le CATALOGUE se lit sans forfait Pro. Il ne donne accès à rien,
   il dit ce qui existe — et la porte fermée dessus produisait un écran mort
   (« la liste n'a pas pu être chargée »), là où le client Solo devrait au
   contraire voir ce qu'il gagnerait à monter. Google Agenda achève de le
   justifier: il figure au catalogue, il se branche par une route
   `my-dashboard` qui n'a jamais été réservée à Pro, et le gardien du CRM le
   rendait invisible à ceux qui y ont droit. */
const crmGate = requireCapability('crm');
router.use((req, res, next) =>
  req.method === 'GET' && req.path === '/integrations/catalog'
    ? next()
    : crmGate(req, res, next),
);

// ─── Contacts ────────────────────────────────────────────

// GET /api/crm/contacts — list contacts (with search, filter, pagination)
router.get('/contacts', async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).clientId as string;
    const {
      search,
      status,
      niche,
      tag,
      page = '1',
      limit = '50',
    } = req.query as Record<string, string>;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const take = Math.min(parseInt(limit), 100); // cap at 100

    const where: any = { clientId };

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (status) where.status = status;
    if (niche) where.niche = niche;
    if (tag) where.tags = { has: tag };

    const [contacts, total] = await Promise.all([
      prisma.contact.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip,
        take,
      }),
      prisma.contact.count({ where }),
    ]);

    res.json({
      contacts,
      pagination: {
        total,
        page: parseInt(page),
        limit: take,
        pages: Math.ceil(total / take),
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch contacts' });
  }
});

// POST /api/crm/contacts/deduplicate — check for duplicates before creating
// Must be declared BEFORE /contacts/:id to avoid route collision
router.post('/contacts/deduplicate', async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).clientId as string;
    const { email, phone, name } = req.body;

    const conditions: any[] = [];
    if (email) conditions.push({ email: { equals: email, mode: 'insensitive' } });
    if (phone) conditions.push({ phone });
    if (name) conditions.push({ name: { equals: name, mode: 'insensitive' } });

    if (conditions.length === 0) {
      return res.json({ duplicates: [] });
    }

    const duplicates = await prisma.contact.findMany({
      where: {
        clientId,
        OR: conditions,
      },
      select: { id: true, name: true, email: true, phone: true, status: true },
    });

    res.json({ duplicates });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to check duplicates' });
  }
});

// POST /api/crm/contacts — create contact
router.post('/contacts', async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).clientId as string;
    const { name, email, phone, address, niche, leadScore, status, tags, notes, externalIds } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'name is required' });
    }

    const contact = await prisma.contact.create({
      data: {
        clientId,
        name,
        email: email ?? null,
        phone: phone ?? null,
        address: address ?? null,
        niche: niche ?? null,
        leadScore: leadScore ?? null,
        status: status ?? 'new',
        tags: tags ?? [],
        notes: notes ?? null,
        externalIds: externalIds ?? null,
      },
    });

    res.status(201).json(contact);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to create contact' });
  }
});

// GET /api/crm/contacts/:id — get contact detail with activities
router.get('/contacts/:id', async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).clientId as string;
    const id = String(req.params.id);

    const contact = await prisma.contact.findFirst({
      where: { id, clientId },
      include: {
        activities: {
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
        deals: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!contact) {
      return res.status(404).json({ error: 'Contact not found' });
    }

    res.json(contact);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch contact' });
  }
});

// PUT /api/crm/contacts/:id — update contact
router.put('/contacts/:id', async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).clientId as string;
    const id = String(req.params.id);
    const { name, email, phone, address, niche, leadScore, status, tags, notes, externalIds, enrichedData } = req.body;

    const existing = await prisma.contact.findFirst({ where: { id, clientId } });
    if (!existing) {
      return res.status(404).json({ error: 'Contact not found' });
    }

    const contact = await prisma.contact.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(email !== undefined && { email }),
        ...(phone !== undefined && { phone }),
        ...(address !== undefined && { address }),
        ...(niche !== undefined && { niche }),
        ...(leadScore !== undefined && { leadScore }),
        ...(status !== undefined && { status }),
        ...(tags !== undefined && { tags }),
        ...(notes !== undefined && { notes }),
        ...(externalIds !== undefined && { externalIds }),
        ...(enrichedData !== undefined && { enrichedData }),
      },
    });

    res.json(contact);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to update contact' });
  }
});

// DELETE /api/crm/contacts/:id — delete contact
router.delete('/contacts/:id', async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).clientId as string;
    const id = String(req.params.id);

    const existing = await prisma.contact.findFirst({ where: { id, clientId } });
    if (!existing) {
      return res.status(404).json({ error: 'Contact not found' });
    }

    await prisma.contact.delete({ where: { id } });
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to delete contact' });
  }
});

// ─── Deals ───────────────────────────────────────────────

// GET /api/crm/deals — list deals (filterable by stage)
router.get('/deals', async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).clientId as string;
    const { stage, contactId } = req.query as Record<string, string>;

    const where: any = { clientId };
    if (stage) where.stage = stage;
    if (contactId) where.contactId = contactId;

    const deals = await prisma.deal.findMany({
      where,
      include: {
        contact: {
          select: { id: true, name: true, email: true, phone: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(deals);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch deals' });
  }
});

// POST /api/crm/deals — create deal
router.post('/deals', async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).clientId as string;
    const { contactId, title, stage, value, probability, closeDate } = req.body;

    if (!contactId || !title) {
      return res.status(400).json({ error: 'contactId and title are required' });
    }

    // Verify contact belongs to this client
    const contact = await prisma.contact.findFirst({ where: { id: contactId, clientId } });
    if (!contact) {
      return res.status(404).json({ error: 'Contact not found' });
    }

    const deal = await prisma.deal.create({
      data: {
        clientId,
        contactId,
        title,
        stage: stage ?? 'new',
        value: value ?? null,
        probability: probability ?? null,
        closeDate: closeDate ? new Date(closeDate) : null,
      },
      include: {
        contact: {
          select: { id: true, name: true, email: true, phone: true },
        },
      },
    });

    res.status(201).json(deal);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to create deal' });
  }
});

// PUT /api/crm/deals/:id — update deal (including stage change for kanban)
router.put('/deals/:id', async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).clientId as string;
    /* `String(...)` et non une assertion de type: Express rend
       `string | string[]` parce qu'un client PEUT envoyer `?id[]=a&id[]=b`.
       Mentir au compilateur avec `as string` laisserait un tableau descendre
       jusqu'à Prisma, qui refuserait la requête en cours d'appel plutôt qu'à
       l'entrée. On coerce, la valeur devient inoffensive, et la recherche par
       identifiant ne trouve simplement rien. */
    const id = String(req.params.id);
    const { title, stage, value, probability, closeDate } = req.body;

    const existing = await prisma.deal.findFirst({ where: { id, clientId } });
    if (!existing) {
      return res.status(404).json({ error: 'Deal not found' });
    }

    const deal = await prisma.deal.update({
      where: { id },
      data: {
        ...(title !== undefined && { title }),
        ...(stage !== undefined && { stage }),
        ...(value !== undefined && { value }),
        ...(probability !== undefined && { probability }),
        ...(closeDate !== undefined && { closeDate: closeDate ? new Date(closeDate) : null }),
      },
      include: {
        contact: {
          select: { id: true, name: true, email: true, phone: true },
        },
      },
    });

    res.json(deal);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to update deal' });
  }
});

// DELETE /api/crm/deals/:id — delete deal
router.delete('/deals/:id', async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).clientId as string;
    /* `String(...)` et non une assertion de type: Express rend
       `string | string[]` parce qu'un client PEUT envoyer `?id[]=a&id[]=b`.
       Mentir au compilateur avec `as string` laisserait un tableau descendre
       jusqu'à Prisma, qui refuserait la requête en cours d'appel plutôt qu'à
       l'entrée. On coerce, la valeur devient inoffensive, et la recherche par
       identifiant ne trouve simplement rien. */
    const id = String(req.params.id);

    const existing = await prisma.deal.findFirst({ where: { id, clientId } });
    if (!existing) {
      return res.status(404).json({ error: 'Deal not found' });
    }

    await prisma.deal.delete({ where: { id } });
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to delete deal' });
  }
});

// ─── Activities ──────────────────────────────────────────

// GET /api/crm/activities — list activities (filterable by type, contact)
router.get('/activities', async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).clientId as string;
    const { type, contactId, page = '1', limit = '50' } = req.query as Record<string, string>;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const take = Math.min(parseInt(limit), 100);

    const where: any = { clientId };
    if (type) where.type = type;
    if (contactId) where.contactId = contactId;

    const [activities, total] = await Promise.all([
      prisma.activity.findMany({
        where,
        include: {
          contact: {
            select: { id: true, name: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      prisma.activity.count({ where }),
    ]);

    res.json({
      activities,
      pagination: {
        total,
        page: parseInt(page),
        limit: take,
        pages: Math.ceil(total / take),
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch activities' });
  }
});

// POST /api/crm/activities — create activity
router.post('/activities', async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).clientId as string;
    const { contactId, type, description, callId } = req.body;

    if (!contactId || !type) {
      return res.status(400).json({ error: 'contactId and type are required' });
    }

    // Verify contact belongs to this client
    const contact = await prisma.contact.findFirst({ where: { id: contactId, clientId } });
    if (!contact) {
      return res.status(404).json({ error: 'Contact not found' });
    }

    const activity = await prisma.activity.create({
      data: {
        clientId,
        contactId,
        type,
        description: description ?? null,
        callId: callId ?? null,
      },
      include: {
        contact: {
          select: { id: true, name: true },
        },
      },
    });

    res.status(201).json(activity);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to create activity' });
  }
});

// ─── CRM Integrations ────────────────────────────────────

/**
 * GET /api/crm/integrations/catalog — ce que CE client peut brancher.
 *
 * Filtré par son métier: une page de quarante logos ne se lit pas, et un
 * garagiste n'a rien à faire de Doctolib. Le tri met en tête ce qui marche
 * aujourd'hui, jamais les promesses.
 *
 * Chaque entrée dit son `transport`, et l'écran doit le reproduire tel quel:
 * `native` marche, `relay` demande un scénario Make ou Zapier, `planned`
 * n'existe pas encore. C'est la différence entre un catalogue et une vitrine.
 */
router.get('/integrations/catalog', async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).clientId as string;

    const [client, connected] = await Promise.all([
      prisma.client.findUnique({
        where: { id: clientId },
        select: { businessType: true, googleCalendarRefreshToken: true, outlookRefreshToken: true, calcomCredentials: true, calendlyCredentials: true },
      }),
      prisma.crmIntegration.findMany({
        where: { clientId },
        select: { provider: true, config: true, syncStatus: true, lastSync: true },
      }),
    ]);

    const connectedIds = new Set(connected.map(row => row.provider));

    /* Google Agenda ne se range PAS dans `crmIntegration`.
     *
     * Son jeton vit sur la fiche client (`googleCalendarRefreshToken`), posé
     * là par le tour OAuth bien avant que ce catalogue existe. Le catalogue,
     * lui, ne regardait que les lignes `crmIntegration`: l'agenda s'affichait
     * donc « disponible » à un client qui l'avait déjà branché la veille, et
     * aucun état de cette page ne pouvait devenir « connecté ». Deux magasins
     * pour un même fait, et l'écran lisait le mauvais. */
    if (client?.googleCalendarRefreshToken) connectedIds.add('google-calendar');
    /* Outlook suit exactement la même règle, et pour la même raison : son jeton
       vit sur la fiche client. L'oublier ici afficherait « disponible » à un
       client dont l'agenda Microsoft est branché, et cette page lui proposerait
       de le rebrancher. */
    if (client?.outlookRefreshToken) connectedIds.add('outlook-calendar');
    // Calendly et Cal.com: même règle, leurs identifiants vivent sur la fiche client.
    if (client?.calcomCredentials) connectedIds.add('cal-com');
    if (client?.calendlyCredentials) connectedIds.add('calendly');

    /* L'adresse du compte branché — pour afficher QUEL agenda est connecté.
     *
     * Les jetons d'agenda vivent sur la fiche client, pas dans `crmIntegration` :
     * sans cette lecture, la page Intégrations affiche « Connecté » sans dire à
     * quel compte, et le client vérifie « Test Qwillio » dans le mauvais agenda.
     * Best-effort : un jeton révoqué ou un fournisseur lent ne doit pas casser
     * le chargement du catalogue — l'email reste simplement absent. */
    const none: CalendarAccountState = { email: null, needsReconnect: false };
    const googleToken = client?.googleCalendarRefreshToken;
    const outlookToken = client?.outlookRefreshToken;
    const [googleAccount, outlookAccount] = await Promise.all([
      googleToken
        ? calendarAccountState(
            () => googleCalendarService.getAccessTokenFromRefresh(googleToken),
            t => googleCalendarService.getConnectedAccount(t),
          )
        : none,
      outlookToken
        ? calendarAccountState(
            () => outlookCalendarService.getAccessTokenFromRefresh(
              outlookToken,
              /* Microsoft tourne le refresh token : le nouveau doit être réécrit
                 avant que l'ancien ne soit révoqué (voir outlook-calendar.service). */
              async next => { await prisma.client.update({ where: { id: clientId }, data: { outlookRefreshToken: next } }); },
            ),
            t => outlookCalendarService.getConnectedAccount(t),
          )
        : none,
    ]);

    const catalogue = catalogueForBusinessType(client?.businessType).map(entry => {
      const account =
        entry.id === 'google-calendar' ? googleAccount
        : entry.id === 'outlook-calendar' ? outlookAccount
        : none;
      return {
        ...entry,
        connected: connectedIds.has(entry.id),
        ...(account.email ? { accountEmail: account.email } : {}),
        /* Un jeton enregistré n'est pas un agenda qui répond: sans ce champ,
           l'écran disait « Connecté » pendant que la page de réservation ne
           pouvait lire aucun créneau (25/12/2026). */
        ...(account.needsReconnect ? { needsReconnect: true } : {}),
      };
    });

    res.json({ businessType: client?.businessType ?? null, integrations: catalogue });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch integration catalog' });
  }
});

// GET /api/crm/integrations — list connected integrations
router.get('/integrations', async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).clientId as string;

    const integrations = await prisma.crmIntegration.findMany({
      where: { clientId },
      select: {
        id: true,
        clientId: true,
        provider: true,
        config: true,
        lastSync: true,
        syncStatus: true,
        createdAt: true,
        // Omit raw tokens
        accessToken: false,
        refreshToken: false,
      },
    });

    // Add connected flag
    const result = integrations.map((i) => ({ ...i, connected: true }));
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch integrations' });
  }
});

// POST /api/crm/integrations/:provider/connect — initiate OAuth / store token
router.post('/integrations/:provider/connect', async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).clientId as string;
    /* `String(...)` et non une assertion de type: Express rend
       `string | string[]` parce qu'un client PEUT envoyer `?id[]=a&id[]=b`.
       Mentir au compilateur avec `as string` laisserait un tableau descendre
       jusqu'à Prisma, qui refuserait la requête en cours d'appel plutôt qu'à
       l'entrée. On coerce, la valeur devient inoffensive, et la recherche par
       identifiant ne trouve simplement rien. */
    const provider = String(req.params.provider);
    const { accessToken, refreshToken, config } = req.body;

    /* Une URL de webhook n'est pas un jeton.
     *
     * Exiger `accessToken` fermait la porte aux seules intégrations que le
     * client peut brancher SEUL: Slack, Zapier, Make, n8n se connectent en
     * collant une URL, il n'y a pas d'OAuth ni de clé à obtenir. Elles
     * restaient donc affichées « bientôt » alors que le service de synchro
     * savait déjà les servir.
     *
     * L'URL est validée AVANT d'être enregistrée: sans ça, une adresse
     * pointant sur le réseau interne serait acceptée ici puis appelée toutes
     * les quinze minutes par le cron, depuis notre propre serveur. */
    /* Un fournisseur qu'on ne sait pas synchroniser est REFUSÉ, il n'est pas
       enregistré « connecté ».
       Sans ce garde, la route acceptait n'importe quelle chaîne et écrivait
       `syncStatus: 'connected'`: le client voyait « connecté » sur une
       intégration que `crm-sync.service.ts` ignore (`default: no sync handler,
       skipping`), et il l'aurait découvert en cherchant ses leads chez lui.
       Afficher « bientôt » est honnête; afficher « connecté » sur du vide ne
       l'est pas. */
    const entry = findIntegration(provider);
    if (!entry) {
      return res.status(404).json({ error: `Unknown integration "${provider}"` });
    }
    if ((CLIENT_CALENDAR_INTEGRATIONS as readonly string[]).includes(provider)) {
      return res.status(409).json({ error: 'calendar_has_own_route' });
    }
    if (!isConnectable(provider)) {
      return res.status(409).json({
        error: `"${entry.name}" n'est pas encore disponible`,
        transport: entry.transport,
      });
    }
    /* Un relais se branche en collant l'URL du scénario Make, Zapier ou n8n.
       Il est enregistré sous SON nom et non sous `webhook`: la clé unique est
       `(clientId, provider)`, donc les ranger tous sous `webhook` n'en aurait
       laissé brancher qu'un seul par client, le deuxième écrasant le premier
       sans rien dire. C'est `crm-sync` qui les aiguille, via le catalogue. */
    const needsUrl = entry.setup === 'url';
    const webhookUrl = (config as Record<string, unknown> | undefined)?.webhookUrl;

    if (needsUrl) {
      if (typeof webhookUrl !== 'string' || !webhookUrl.trim()) {
        return res.status(400).json({ error: 'webhookUrl is required' });
      }
      try {
        const { crmSyncService } = await import('../services/crm-sync.service');
        crmSyncService.validateWebhookUrl(webhookUrl);
      } catch (e: any) {
        return res.status(400).json({ error: publicErrorMessage(e) });
      }
    } else if (!accessToken) {
      return res.status(400).json({ error: 'accessToken is required' });
    }

    const integration = await prisma.crmIntegration.upsert({
      where: { clientId_provider: { clientId, provider } },
      create: {
        clientId,
        provider,
        // Colonne obligatoire au schéma; ces intégrations n'ont pas de jeton,
        // leur secret est l'URL elle-même.
        accessToken: accessToken ?? '',
        refreshToken: refreshToken ?? null,
        config: config ?? null,
        syncStatus: 'connected',
      },
      update: {
        ...(accessToken !== undefined && { accessToken }),
        ...(refreshToken !== undefined && { refreshToken }),
        ...(config !== undefined && { config }),
        syncStatus: 'connected',
      },
      select: {
        id: true,
        clientId: true,
        provider: true,
        config: true,
        lastSync: true,
        syncStatus: true,
        createdAt: true,
      },
    });

    res.json({ connected: true, integration });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to connect integration' });
  }
});

// POST /api/crm/integrations/:provider/disconnect — revoke + cleanup
router.post('/integrations/:provider/disconnect', async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).clientId as string;
    /* `String(...)` et non une assertion de type: Express rend
       `string | string[]` parce qu'un client PEUT envoyer `?id[]=a&id[]=b`.
       Mentir au compilateur avec `as string` laisserait un tableau descendre
       jusqu'à Prisma, qui refuserait la requête en cours d'appel plutôt qu'à
       l'entrée. On coerce, la valeur devient inoffensive, et la recherche par
       identifiant ne trouve simplement rien. */
    const provider = String(req.params.provider);

    const existing = await prisma.crmIntegration.findUnique({
      where: { clientId_provider: { clientId, provider } },
    });

    if (!existing) {
      return res.status(404).json({ error: 'Integration not found' });
    }

    await prisma.crmIntegration.delete({
      where: { clientId_provider: { clientId, provider } },
    });

    res.json({ disconnected: true, provider });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to disconnect integration' });
  }
});

// POST /api/crm/integrations/:provider/sync — trigger manual sync (records attempt)
router.post('/integrations/:provider/sync', async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).clientId as string;
    /* `String(...)` et non une assertion de type: Express rend
       `string | string[]` parce qu'un client PEUT envoyer `?id[]=a&id[]=b`.
       Mentir au compilateur avec `as string` laisserait un tableau descendre
       jusqu'à Prisma, qui refuserait la requête en cours d'appel plutôt qu'à
       l'entrée. On coerce, la valeur devient inoffensive, et la recherche par
       identifiant ne trouve simplement rien. */
    const provider = String(req.params.provider);

    const integration = await prisma.crmIntegration.findUnique({
      where: { clientId_provider: { clientId, provider } },
    });

    if (!integration) {
      return res.status(404).json({ error: 'Integration not found' });
    }

    // Update sync timestamp and status
    const updated = await prisma.crmIntegration.update({
      where: { clientId_provider: { clientId, provider } },
      data: {
        lastSync: new Date(),
        syncStatus: 'syncing',
      },
      select: {
        id: true,
        provider: true,
        lastSync: true,
        syncStatus: true,
      },
    });

    // Log the sync attempt
    await prisma.syncLog.create({
      data: {
        clientId,
        provider,
        direction: 'bidirectional',
        entity: 'contacts',
        status: 'initiated',
      },
    });

    res.json({ syncing: true, integration: updated });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to trigger sync' });
  }
});

export default router;
