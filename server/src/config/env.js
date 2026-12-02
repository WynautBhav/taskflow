import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';

if (isProd) {
  for (const key of ['MONGO_URI', 'JWT_SECRET', 'CLIENT_ORIGIN']) {
    if (!process.env[key]) throw new Error(`Missing required env var ${key}`);
  }
}

const mailFrom = process.env.MAIL_FROM || 'TaskFlow <no-reply@taskflow.app>';

export const env = {
  isProd,
  // Number of proxies in front of the app (Vercel rewrite + Render). 0 locally, so X-Forwarded-For cannot be spoofed.
  trustProxy: Number(process.env.TRUST_PROXY ?? (isProd ? 2 : 0)),
  isTest: process.env.NODE_ENV === 'test',
  port: Number(process.env.PORT) || 5050,
  mongoUri: process.env.MONGO_URI || '',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5180,http://localhost:5173').split(',').map((s) => s.trim()),
  redisUrl: process.env.REDIS_URL || '',
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
  },
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: mailFrom,
  },
  // Optional first admin, created at start-up when missing (see bootstrap/admin.js). Never logged.
  admin: {
    email: (process.env.ADMIN_EMAIL || '').trim(),
    password: process.env.ADMIN_PASSWORD || '',
    name: (process.env.ADMIN_NAME || 'Admin').trim(),
  },
  // Mail over an HTTP API (Render's free tier blocks SMTP ports). Empty provider means SMTP or log-only.
  email: {
    provider: (process.env.EMAIL_PROVIDER || '').toLowerCase(), // 'brevo' | 'resend'
    apiKey: process.env.EMAIL_API_KEY || '',
    from: mailFrom,
  },
  // AI features need a key; without one the API answers 503 and the deterministic fallbacks are used.
  ai: { geminiApiKey: process.env.GEMINI_API_KEY || '' },
  enableCron: process.env.ENABLE_CRON !== 'false',
};
