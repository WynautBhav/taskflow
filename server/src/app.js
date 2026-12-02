import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import authRoutes from './routes/authRoutes.js';
import boardRoutes from './routes/boardRoutes.js';
import meRoutes from './routes/meRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import flowRoutes from './routes/flowRoutes.js';
import dependencyRoutes from './routes/dependencyRoutes.js';
import ruleRoutes from './routes/ruleRoutes.js';
import searchRoutes from './routes/searchRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
import jobsRoutes from './routes/jobsRoutes.js';
import docsRoutes from './routes/docsRoutes.js';
import shareRoutes from './routes/shareRoutes.js';
import githubRoutes from './routes/githubRoutes.js';
import { apiLimiter } from './middleware/rateLimiters.js';
import { errorHandler, notFoundRoute } from './middleware/errorHandler.js';
import { cache } from './services/cache.js';
import { requestLog } from './middleware/requestLog.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', env.trustProxy); // real client IPs for rate limits behind Vercel + Render only
  app.disable('x-powered-by');

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || env.clientOrigins.includes(origin)),
      credentials: true,
      exposedHeaders: ['X-Cache', 'RateLimit', 'RateLimit-Policy', 'Retry-After'],
    }),
  );
  // CSRF guard: the session cookie is SameSite=None in production, so writes must come from our own front end.
  app.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    if (origin && !env.clientOrigins.includes(origin)) return res.status(403).json({ message: 'Request blocked: unknown origin' });
    next();
  });
  // GitHub webhooks need the raw body for the HMAC check, so they are mounted before the JSON parser.
  app.use('/api/github', githubRoutes);
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(requestLog); // JSON log line + X-Request-Id per request

  app.get('/api/health', (_req, res) => res.json({ ok: true, cache: cache.backend(), time: new Date().toISOString() }));
  app.use('/api', apiLimiter);
  app.use('/api/auth', authRoutes);
  app.use('/api/boards', boardRoutes);
  // Feature routers.
  app.use('/api/flow', flowRoutes);
  app.use('/api/deps', dependencyRoutes);
  app.use('/api/rules', ruleRoutes);
  app.use('/api/search', searchRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/share', shareRoutes); // owner share-link management + public read-only board
  app.use('/api', docsRoutes); // serves /api/docs and /api/docs.json
  app.use('/api/admin/jobs', jobsRoutes); // before /api/admin so the admin router does not swallow it
  app.use('/api/admin', adminRoutes);
  app.use('/api', meRoutes);

  app.use('/api', notFoundRoute);
  app.use(errorHandler);
  return app;
}
