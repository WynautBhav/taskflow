import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { buildOpenApi } from '../docs/openapi.js';

// Public, like the docs themselves. Mounted at /api in app.js so one router serves both
// /api/docs (Swagger UI) and /api/docs.json (the raw OpenAPI document).
const r = Router();
const spec = buildOpenApi();

r.get('/docs.json', (_req, res) => res.json(spec));
r.use('/docs', swaggerUi.serve);
// Swagger UI uses relative links, so the page lives at /api/docs/ (serve redirects /api/docs there).
r.get('/docs', swaggerUi.setup(spec, { customSiteTitle: 'TaskFlow API' }));

export default r;
