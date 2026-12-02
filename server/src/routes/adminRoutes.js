import { Router } from 'express';
import * as c from '../controllers/adminController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { adminRoleSchema, adminUsersQuery, idParams } from '../validators/schemas.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';

const r = Router();
r.use(requireAuth, requireRole('admin'));
r.get('/stats', h(c.stats));
r.get('/users', validate({ query: adminUsersQuery }), h(c.listUsers));
r.patch('/users/:id/role', validate({ params: idParams, body: adminRoleSchema }), h(c.setRole));
r.get('/boards', h(c.listBoards));
export default r;
