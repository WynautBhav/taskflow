import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { search } from '../controllers/searchController.js';
import { searchQuerySchema } from '../validators/workflow.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';

const r = Router();
r.use(requireAuth);
r.get('/', validate({ query: searchQuerySchema }), h(search));

export default r;
