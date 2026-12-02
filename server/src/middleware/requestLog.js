import { randomUUID } from 'node:crypto';
import pino from 'pino';
import { env } from '../config/env.js';

// One JSON line per request with a request id, for log search in production.
// Never logs cookies, headers or bodies, and drops the query string (it can carry tokens).
export const logger = pino({
  level: env.isTest ? 'silent' : process.env.LOG_LEVEL || 'info',
  base: { service: 'taskflow-api' },
  timestamp: pino.stdTimeFunctions.isoTime,
});

const SAFE_ID = /^[\w.-]{8,64}$/;

export function createRequestLog(log = logger) {
  return function requestLog(req, res, next) {
    const incoming = req.get('x-request-id');
    req.id = incoming && SAFE_ID.test(incoming) ? incoming : randomUUID();
    res.setHeader('X-Request-Id', req.id);
    const start = process.hrtime.bigint();
    let done = false;

    const write = (aborted) => {
      if (done) return;
      done = true;
      const path = req.originalUrl.split('?')[0];
      const status = res.statusCode;
      const entry = {
        reqId: req.id,
        method: req.method,
        path,
        status,
        ms: Math.round(Number(process.hrtime.bigint() - start) / 1e5) / 10,
        ip: req.ip,
        ...(req.user ? { userId: String(req.user._id) } : {}),
        ...(aborted ? { aborted: true } : {}),
      };
      const level = path === '/api/health' ? 'debug' : status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';
      log[level](entry, 'request');
    };
    res.on('finish', () => write(false));
    res.on('close', () => write(!res.writableFinished));
    next();
  };
}

export const requestLog = createRequestLog();
