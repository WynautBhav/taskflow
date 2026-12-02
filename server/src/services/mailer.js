import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { queues } from './queue.js';

// Delivery order: an HTTP email API (Brevo or Resend: Render's free tier blocks SMTP ports),
// then SMTP, then a log-only transport for local dev and tests.
export const sentLog = []; // dev and test only: the last 50 messages, in memory

const TIMEOUT_MS = 10000;

// "TaskFlow <no-reply@x.app>" -> { name, email }
export function parseFrom(from) {
  const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  return m ? { name: m[1].replace(/^"|"$/g, '') || 'TaskFlow', email: m[2] } : { name: 'TaskFlow', email: from.trim() };
}

async function postJson(url, headers, body, provider) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 200);
    throw new Error(`${provider} answered ${res.status}${detail ? `: ${detail}` : ''}`);
  }
}

const apiKeyOrThrow = (provider) => {
  if (!env.email.apiKey) throw new Error(`EMAIL_PROVIDER=${provider} but EMAIL_API_KEY is not set`);
  return env.email.apiKey;
};

const brevo = {
  name: 'brevo',
  send: ({ to, subject, text, html }) =>
    postJson(
      'https://api.brevo.com/v3/smtp/email',
      { 'api-key': apiKeyOrThrow('brevo') },
      { sender: parseFrom(env.email.from), to: [{ email: to }], subject, textContent: text, ...(html ? { htmlContent: html } : {}) },
      'Brevo',
    ),
};

const resend = {
  name: 'resend',
  send: ({ to, subject, text, html }) =>
    postJson('https://api.resend.com/emails', { authorization: `Bearer ${apiKeyOrThrow('resend')}` }, { from: env.email.from, to: [to], subject, text, ...(html ? { html } : {}) }, 'Resend'),
};

let smtpTransport = null;
const smtp = () => {
  smtpTransport ??= nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.port === 465,
    auth: { user: env.smtp.user, pass: env.smtp.pass },
  });
  return { name: 'smtp', send: (m) => smtpTransport.sendMail({ from: env.smtp.from, ...m }) };
};

const logOnly = {
  name: 'log',
  async send(message) {
    if (!env.isProd) sentLog.push({ from: env.email.from, ...message, at: new Date().toISOString() });
    if (sentLog.length > 50) sentLog.shift();
    // Message bodies carry sign-in codes and reset links, so they are only printed outside production.
    if (!env.isTest) console.log(`[mail:log] to=${message.to} subject="${message.subject}"${env.isProd ? '' : `\n${message.text}`}`);
  },
};

let override = null; // tests swap in a mock transport
const current = () => {
  if (override) return override;
  if (env.email.provider === 'brevo') return brevo;
  if (env.email.provider === 'resend') return resend;
  if (env.smtp.host) return smtp();
  return logOnly;
};

// Tests swap in a mock transport: { send(message) }. Returns a function that restores the real one.
export function setTransport(next) {
  const previous = override;
  override = next;
  return () => {
    override = previous;
  };
}

// True when real mail can leave this server. Features that depend on a code arriving by email
// (2FA) refuse to switch on in production without it.
export const canSendRealMail = () => {
  const t = current();
  if (t === logOnly) return !env.isProd;
  return !((t === brevo || t === resend) && !env.email.apiKey); // a provider without its key cannot deliver
};

// Sends now. Throws on failure, which is what makes the queue retry.
export async function sendMail(message) {
  return current().send(message);
}

// Puts the message on the mail queue (retried 3 times with backoff). If the queue itself is
// unreachable, falls back to one direct attempt so a sign-in code is not silently lost.
export async function queueMail(message, { sensitive = false } = {}) {
  try {
    const result = await Promise.race([
      queues.enqueue('mail', 'mail:send', message, { label: message.subject, sensitive }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('queue unreachable')), 3000).unref?.()),
    ]);
    return { queued: true, id: result.id };
  } catch (err) {
    console.error('[mail] could not queue, sending directly:', err.message);
    await sendMail(message);
    return { queued: false };
  }
}

// ---- Message templates -----------------------------------------------------------------------
const wrap = (heading, body, footer) =>
  `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#161513"><h2 style="margin:0 0 12px">${heading}</h2>${body}<p style="color:#6b675f;font-size:13px;margin-top:24px">${footer}</p></div>`;

export const otpMail = (to, code) => ({
  to,
  subject: 'Your TaskFlow sign-in code',
  text: `Your TaskFlow sign-in code is ${code}. It expires in 10 minutes. If this was not you, change your password.`,
  html: wrap('Your sign-in code', `<p style="font-size:32px;letter-spacing:6px;font-weight:700;margin:8px 0">${code}</p><p>It expires in 10 minutes.</p>`, 'If this was not you, change your password.'),
});

export const resetMail = (to, link) => ({
  to,
  subject: 'Reset your TaskFlow password',
  text: `Open this link to choose a new password. It works once and expires in 30 minutes:\n${link}\nIf you did not ask for this, ignore this email.`,
  html: wrap('Reset your password', `<p><a href="${link}" style="color:#d9480f">Choose a new password</a></p><p>The link works once and expires in 30 minutes.</p>`, 'If you did not ask for this, ignore this email.'),
});
