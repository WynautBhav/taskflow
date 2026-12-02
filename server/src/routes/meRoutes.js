import { Router } from 'express';
import * as c from '../controllers/meController.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParams, notificationQuerySchema } from '../validators/schemas.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';

// Mounted at /api: personal endpoints that are not tied to one board.
const r = Router();
r.get('/me/tasks', requireAuth, h(c.myTasks));
r.get('/notifications', requireAuth, validate({ query: notificationQuerySchema }), h(c.listNotifications));
r.post('/notifications/read-all', requireAuth, h(c.markAllRead));
r.patch('/notifications/:id/read', requireAuth, validate({ params: idParams }), h(c.markRead));
export default r;
