import { env } from '../src/config/env.js';
import { sendMail, parseFrom, canSendRealMail } from '../src/services/mailer.js';

const realFetch = globalThis.fetch;
const saved = { ...env.email };
afterEach(() => {
  globalThis.fetch = realFetch;
  Object.assign(env.email, saved);
});

const msg = { to: 'a@b.co', subject: 'Hi', text: 'Body', html: '<p>Body</p>' };

describe('mail providers (HTTP APIs, because Render blocks SMTP)', () => {
  test('parseFrom splits a display name and address', () => {
    expect(parseFrom('TaskFlow <no-reply@taskflow.app>')).toEqual({ name: 'TaskFlow', email: 'no-reply@taskflow.app' });
    expect(parseFrom('plain@x.co')).toEqual({ name: 'TaskFlow', email: 'plain@x.co' });
  });

  test('a provider with no API key is not sendable, so 2FA cannot be switched on against it', () => {
    Object.assign(env.email, { provider: 'resend', apiKey: '' });
    expect(canSendRealMail()).toBe(false);
    env.email.apiKey = 'k';
    expect(canSendRealMail()).toBe(true);
  });

  test('without any provider or SMTP it logs, and that counts as sendable only outside production', async () => {
    expect(canSendRealMail()).toBe(true); // tests are not production
    await expect(sendMail(msg)).resolves.toBeUndefined();
  });
});

describe('HTTP providers', () => {
  const stub = (impl) => {
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) });
      return impl();
    };
    return calls;
  };
  const ok = () => ({ ok: true, status: 201, text: async () => '' });

  test('Brevo: v3 API, api-key header, sender parsed from MAIL_FROM', async () => {
    Object.assign(env.email, { provider: 'brevo', apiKey: 'brevo-key', from: 'TaskFlow <no-reply@taskflow.app>' });
    const calls = stub(ok);
    await sendMail(msg);
    expect(calls[0].url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(calls[0].init.headers['api-key']).toBe('brevo-key');
    expect(calls[0].body).toEqual({ sender: { name: 'TaskFlow', email: 'no-reply@taskflow.app' }, to: [{ email: 'a@b.co' }], subject: 'Hi', textContent: 'Body', htmlContent: '<p>Body</p>' });
  });

  test('Resend: bearer token', async () => {
    Object.assign(env.email, { provider: 'resend', apiKey: 're-key', from: 'TaskFlow <no-reply@taskflow.app>' });
    const calls = stub(ok);
    await sendMail(msg);
    expect(calls[0].url).toBe('https://api.resend.com/emails');
    expect(calls[0].init.headers.authorization).toBe('Bearer re-key');
    expect(calls[0].body).toMatchObject({ from: 'TaskFlow <no-reply@taskflow.app>', to: ['a@b.co'], subject: 'Hi', text: 'Body' });
  });

  test('a provider error or a missing key throws, so the queue retries and the console shows why', async () => {
    Object.assign(env.email, { provider: 'brevo', apiKey: 'revoked' });
    stub(() => ({ ok: false, status: 401, text: async () => '{"message":"Key not found"}' }));
    await expect(sendMail(msg)).rejects.toThrow(/Brevo answered 401.*Key not found/);
    Object.assign(env.email, { provider: 'resend', apiKey: '' });
    await expect(sendMail(msg)).rejects.toThrow(/EMAIL_API_KEY is not set/);
  });

  test('the API key never appears in an error message', async () => {
    Object.assign(env.email, { provider: 'resend', apiKey: 'super-secret-key' });
    stub(() => ({ ok: false, status: 500, text: async () => 'oops' }));
    await expect(sendMail(msg)).rejects.not.toThrow(/super-secret-key/);
  });
});
