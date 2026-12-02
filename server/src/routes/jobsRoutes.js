import { Router } from 'express';
import * as c from '../controllers/jobController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { z } from 'zod';

const retryParams = z.object({ queue: z.string().max(20), id: z.string().regex(/^[\w:.-]{1,60}$/, 'Invalid job id') });

// Admin only: 401 signed out, 403 for a normal user.
const r = Router();
r.use(requireAuth, requireRole('admin'));
r.get('/', h(c.list));
r.post('/:queue/:id/retry', validate({ params: retryParams }), h(c.retry));
export default r;
