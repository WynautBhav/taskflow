import { jest } from '@jest/globals';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { Board } from '../src/models/Board.js';
import { Task } from '../src/models/Task.js';
import { ensureAdmin } from '../src/bootstrap/admin.js';

const EMAIL = 'owner@example.com';
const PASSWORD = 'Strong#Pass1';

beforeAll(async () => {
  await connectDB();
  await User.init(); // the unique email index must exist before the race test
});
afterAll(disconnectDB);
beforeEach(() => User.deleteMany({}));

const loggedArgs = (...spies) => spies.flatMap((s) => s.mock.calls.flat()).map(String).join(' ');

describe('admin bootstrap', () => {
  test('does nothing without the env vars', async () => {
    expect(await ensureAdmin({ email: '', password: '' })).toEqual({ status: 'skipped' });
    expect(await User.countDocuments()).toBe(0);
  });

  test('does nothing when only one of the two is set', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await ensureAdmin({ email: EMAIL, password: '' })).toEqual({ status: 'skipped' });
    expect(await ensureAdmin({ email: '', password: PASSWORD })).toEqual({ status: 'skipped' });
    expect(await User.countDocuments()).toBe(0);
    expect(loggedArgs(warn)).not.toContain(PASSWORD);
    warn.mockRestore();
  });

  test('creates the admin once, with a working password and no boards or tasks', async () => {
    expect((await ensureAdmin({ email: EMAIL, password: PASSWORD })).status).toBe('created');
    const user = await User.findOne({ email: EMAIL }).select('+passwordHash');
    expect(user.role).toBe('admin');
    expect(user.passwordHash).not.toBe(PASSWORD);
    expect(await user.checkPassword(PASSWORD)).toBe(true);
    expect(await Board.countDocuments()).toBe(0);
    expect(await Task.countDocuments()).toBe(0);
  });

  test('a second run leaves the password alone, even when the env password changed', async () => {
    await ensureAdmin({ email: EMAIL, password: PASSWORD });
    const before = (await User.findOne({ email: EMAIL }).select('+passwordHash')).passwordHash;
    expect((await ensureAdmin({ email: EMAIL, password: 'Another#Pass2' })).status).toBe('exists');
    const after = await User.findOne({ email: EMAIL }).select('+passwordHash');
    expect(after.passwordHash).toBe(before);
    expect(await after.checkPassword(PASSWORD)).toBe(true);
    expect(await after.checkPassword('Another#Pass2')).toBe(false);
    expect(await User.countDocuments()).toBe(1);
  });

  test('an existing normal user is promoted to admin but keeps their password', async () => {
    await User.create({ name: 'Real Person', email: EMAIL, passwordHash: await User.hashPassword('Mine#Pass9') });
    expect((await ensureAdmin({ email: EMAIL.toUpperCase(), password: PASSWORD })).status).toBe('promoted');
    const user = await User.findOne({ email: EMAIL }).select('+passwordHash');
    expect(user.role).toBe('admin');
    expect(user.name).toBe('Real Person');
    expect(await user.checkPassword('Mine#Pass9')).toBe(true);
  });

  test('a weak password is refused and nothing is created; the error never repeats it', async () => {
    for (const weak of ['short1', 'longenoughbutnodigits', '12345678901']) {
      await expect(ensureAdmin({ email: EMAIL, password: weak })).rejects.toThrow(/password policy/);
      await expect(ensureAdmin({ email: EMAIL, password: weak })).rejects.not.toThrow(new RegExp(weak));
    }
    expect(await User.countDocuments()).toBe(0);
  });

  test('a bad email is refused', async () => {
    await expect(ensureAdmin({ email: 'not-an-email', password: PASSWORD })).rejects.toThrow(/ADMIN_EMAIL/);
    expect(await User.countDocuments()).toBe(0);
  });

  test('never logs the password, on any path', async () => {
    const spies = ['log', 'warn', 'error', 'info'].map((m) => jest.spyOn(console, m).mockImplementation(() => {}));
    await ensureAdmin({ email: EMAIL, password: PASSWORD });
    await ensureAdmin({ email: EMAIL, password: PASSWORD });
    await ensureAdmin({ email: '', password: PASSWORD }).catch(() => {});
    await ensureAdmin({ email: 'x@example.com', password: 'weakweak' }).catch((e) => console.error(e.message));
    expect(loggedArgs(...spies)).not.toContain(PASSWORD);
    expect(loggedArgs(...spies)).not.toContain('weakweak');
    spies.forEach((s) => s.mockRestore());
  });

  test('two servers starting together still end with one admin', async () => {
    const results = await Promise.all([ensureAdmin({ email: EMAIL, password: PASSWORD }), ensureAdmin({ email: EMAIL, password: PASSWORD })]);
    expect(results.map((r) => r.status)).toContain('created');
    expect(await User.countDocuments({ email: EMAIL, role: 'admin' })).toBe(1);
  });
});

describe('fresh database', () => {
  test('has 0 boards and 0 tasks after bootstrap', async () => {
    await ensureAdmin({ email: EMAIL, password: PASSWORD });
    expect(await Board.countDocuments()).toBe(0);
    expect(await Task.countDocuments()).toBe(0);
  });
});
