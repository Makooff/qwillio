import { Router } from 'express';
import { requireMemberRole } from '../middleware/auth.middleware';
import { chatPortalController } from '../controllers/chat-portal.controller';

/** Monté sous `/api/my-dashboard/chat`, donc derrière le jeton et `clientMiddleware`. */
const router = Router();
const managers = requireMemberRole('owner', 'admin');

router.get('/settings', (req, res) => chatPortalController.getSettings(req, res));
router.put('/settings', managers, (req, res) => chatPortalController.updateSettings(req, res));
router.post('/send-instructions', managers, (req, res) => chatPortalController.sendInstructions(req, res));
router.get('/conversations', (req, res) => chatPortalController.listConversations(req, res));
router.get('/conversations/:id', (req, res) => chatPortalController.getConversation(req, res));
router.post('/preview', (req, res) => chatPortalController.preview(req, res));

export default router;
