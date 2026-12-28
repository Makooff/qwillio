/**
 * Autofix routes — gateway for the Claude scheduled task + user approval flow.
 *
 * Endpoints:
 *   GET  /api/autofix/errors?since=X        — Claude pulls recent errors (token auth)
 *   POST /api/autofix/propose                — Claude submits a proposed fix (token auth)
 *   GET  /api/autofix/approve/:id            — Page de confirmation, ne change RIEN (l'id est le jeton)
 *   POST /api/autofix/approve/:id            — Le bouton de cette page approuve
 *   GET+POST /api/autofix/reject/:id         — Même forme pour rejeter
 *   GET  /api/autofix/list?status=approved   — Claude polls approved fixes to apply (token auth)
 *   POST /api/autofix/:id/mark-applied       — Claude reports a fix was applied (token auth)
 */

import { Router, Request, Response, NextFunction } from 'express';
import { getLogs, getLastId } from '../config/log-store';
import { proposeFix, getFix, updateStatus, listFixes } from '../config/autofix-store';
import { logger } from '../config/logger';
import { discordService } from '../services/discord.service';
import { sameSecret } from '../utils/same-secret';

const router = Router();

// ─── Token middleware (for Claude-side endpoints) ─────────────────────────
/**
 * Le jeton est comparé APRÈS suppression des blancs qui l'entourent.
 *
 * Payé le 08/10/2026, et ça a coûté une heure. Un jeton collé dans Render depuis
 * un fichier `.env` en CRLF arrive avec un retour chariot final que l'interface
 * de Render n'affiche pas : le service portait donc un `AUTOFIX_TOKEN` qui
 * AVAIT L'AIR juste, et la seule réponse était un `401` sans un mot. Trois
 * valeurs candidates testées, quatre variantes d'espaces, avant que
 * `jeton + '\r'` rende enfin 200.
 *
 * Un blanc autour d'un secret n'élève personne : la valeur reste connue d'un
 * seul côté, et personne ne devine un jeton. Ce n'est donc pas une tolérance de
 * sécurité, c'est le retrait d'un caractère INVISIBLE que l'écran ne montre pas.
 * Le refus est désormais journalisé avec les LONGUEURS — jamais les valeurs —
 * pour que la prochaine configuration se diagnostique toute seule.
 */
function normaliseJeton(value: string | undefined | null): string {
  return (value ?? '').trim();
}

export function requireAutofixToken(req: Request, res: Response, next: NextFunction): void {
  const token = normaliseJeton(req.header('X-Autofix-Token'));
  const expected = normaliseJeton(process.env.AUTOFIX_TOKEN);
  if (!expected) {
    res.status(503).json({ error: 'AUTOFIX_TOKEN not configured on server' });
    return;
  }
  if (!sameSecret(token, expected)) {
    logger.warn(
      `[autofix] jeton refusé — reçu ${token.length} caractère(s), attendu ${expected.length}`,
    );
    res.status(401).json({ error: 'invalid token' });
    return;
  }
  next();
}

// ─── Claude-side: fetch recent errors ─────────────────────────────────────
router.get('/errors', requireAutofixToken, (req: Request, res: Response) => {
  const since = req.query.since ? parseInt(req.query.since as string) : undefined;
  res.json({
    errors: getLogs({ since, level: 'error', limit: 100 }),
    lastId: getLastId(),
  });
});

// ─── Claude-side: submit a proposed fix ───────────────────────────────────
router.post('/propose', requireAutofixToken, async (req: Request, res: Response) => {
  const { errorFingerprint, errorMessage, errorStack, riskLevel, title, filePath, diff, reasoning } = req.body;

  if (!errorFingerprint || !errorMessage || !title || !reasoning || !riskLevel) {
    res.status(400).json({ error: 'missing required fields' });
    return;
  }

  const fix = proposeFix({
    errorFingerprint,
    errorMessage,
    errorStack,
    riskLevel,
    title,
    filePath,
    diff,
    reasoning,
  });

  // Build approval URLs
  const base = process.env.PUBLIC_BASE_URL || 'https://qwillio-eu.onrender.com';
  const approveUrl = `${base}/api/autofix/approve/${fix.id}`;
  const rejectUrl = `${base}/api/autofix/reject/${fix.id}`;

  // Notify Discord (skip if this is a duplicate of an existing pending fix)
  const isNew = fix.createdAt.getTime() === fix.updatedAt.getTime();
  if (isNew) {
    const riskEmoji = { low: '🟢', medium: '🟡', high: '🔴' }[fix.riskLevel];
    const diffPreview = (diff ?? '').split('\n').slice(0, 20).join('\n');
    const content = [
      `🔧 **Fix proposé** ${riskEmoji} \`${fix.riskLevel}\``,
      `**${fix.title}**`,
      fix.filePath ? `📄 \`${fix.filePath}\`` : '',
      '',
      '**Raison**:',
      fix.reasoning.slice(0, 400),
      '',
      diffPreview ? '```diff\n' + diffPreview.slice(0, 900) + '\n```' : '',
      `✅ Approve: ${approveUrl}`,
      `❌ Reject: ${rejectUrl}`,
    ]
      .filter(Boolean)
      .join('\n');

    await discordService.notify(content.slice(0, 1990), 'alerts');
  }

  res.json({ id: fix.id, isNew, approveUrl, rejectUrl });
});

/**
 * Ouvrir le lien ne décide rien. Discord, comme tout outil qui prévisualise une
 * adresse, OUVRE les liens qu'on y poste: un GET qui approuvait pouvait donc
 * faire appliquer un correctif sans qu'aucun humain n'ait cliqué. Même règle
 * que le récapitulatif de présence.
 */
function confirmPage(action: 'approve' | 'reject') {
  return (req: Request, res: Response) => {
    const fix = getFix(req.params.id as string);
    if (!fix) {
      res.status(404).send('<h2>Fix not found or expired</h2>');
      return;
    }
    if (fix.status !== 'pending') {
      res.send(`<h2>Already ${fix.status}</h2><p>Nothing to do.</p>`);
      return;
    }
    const label = action === 'approve' ? 'Approve this fix' : 'Reject this fix';
    res.send(`
    <html>
      <head><title>${label}</title>
        <style>body { font-family: Outfit, system-ui; background: #0a0a0a; color: #f5f5f7; text-align: center; padding: 80px 20px; }
        button { font: inherit; background: #f5f5f7; color: #0a0a0a; border: 0; border-radius: 999px; padding: 12px 24px; cursor: pointer; }</style>
      </head>
      <body>
        <p><strong>${escapeHtml(fix.title)}</strong></p>
        <form method="post"><button type="submit">${label}</button></form>
      </body>
    </html>
  `);
  };
}
router.get('/approve/:id', confirmPage('approve'));
router.get('/reject/:id', confirmPage('reject'));

// ─── User-side: approve via browser (link in Discord) ─────────────────────
router.post('/approve/:id', async (req: Request, res: Response) => {
  const fix = getFix(req.params.id as string);
  if (!fix) {
    res.status(404).send('<h2>Fix not found or expired</h2>');
    return;
  }
  if (fix.status !== 'pending') {
    res.send(`<h2>Already ${fix.status}</h2><p>Nothing to do.</p>`);
    return;
  }

  updateStatus(fix.id, 'approved', 'user');
  logger.info(`✅ Fix approved by user: ${fix.title}`);
  await discordService.notify(`✅ **Fix approuvé**: ${fix.title}\nSera appliqué à la prochaine run Claude.`, 'alerts');

  res.send(`
    <html>
      <head><title>Fix approved</title>
        <style>body { font-family: Outfit, system-ui; background: #0a0a0a; color: white; text-align: center; padding: 80px; }
        .box { max-width: 500px; margin: auto; background: #111111; padding: 40px; border-radius: 16px; border: 1px solid rgba(255,255,255,0.07); }
        h2 { color: #22c55e; } p { color: rgba(255,255,255,0.6); }</style>
      </head>
      <body>
        <div class="box">
          <h2>✅ Fix approved</h2>
          <p><strong>${escapeHtml(fix.title)}</strong></p>
          <p>Claude will apply it on the next scheduled run (within 1 hour).</p>
        </div>
      </body>
    </html>
  `);
});

// ─── User-side: reject via browser ────────────────────────────────────────
router.post('/reject/:id', async (req: Request, res: Response) => {
  const fix = getFix(req.params.id as string);
  if (!fix) {
    res.status(404).send('<h2>Fix not found or expired</h2>');
    return;
  }
  if (fix.status !== 'pending') {
    res.send(`<h2>Already ${fix.status}</h2>`);
    return;
  }

  updateStatus(fix.id, 'rejected', 'user');
  logger.info(`❌ Fix rejected by user: ${fix.title}`);
  await discordService.notify(`❌ **Fix rejeté**: ${fix.title}`, 'alerts');

  res.send(`
    <html>
      <head><title>Fix rejected</title>
        <style>body { font-family: Outfit, system-ui; background: #0a0a0a; color: white; text-align: center; padding: 80px; }
        .box { max-width: 500px; margin: auto; background: #111111; padding: 40px; border-radius: 16px; border: 1px solid rgba(255,255,255,0.07); }
        h2 { color: #ef4444; } p { color: rgba(255,255,255,0.6); }</style>
      </head>
      <body>
        <div class="box">
          <h2>❌ Fix rejected</h2>
          <p><strong>${escapeHtml(fix.title)}</strong></p>
          <p>This fix will not be applied.</p>
        </div>
      </body>
    </html>
  `);
});

// ─── Claude-side: list fixes by status ────────────────────────────────────
router.get('/list', requireAutofixToken, (req: Request, res: Response) => {
  const status = req.query.status as any;
  const limit = req.query.limit ? parseInt(req.query.limit as string) : 50;
  res.json({ fixes: listFixes({ status, limit }) });
});

// ─── Claude-side: mark a fix as applied ───────────────────────────────────
router.post('/:id/mark-applied', requireAutofixToken, (req: Request, res: Response) => {
  const fix = updateStatus(req.params.id as string, 'applied', 'claude');
  if (!fix) {
    res.status(404).json({ error: 'fix not found' });
    return;
  }
  res.json({ ok: true, fix });
});

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));
}

export default router;
