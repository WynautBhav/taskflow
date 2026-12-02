import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { registerSchema } from '../validators/schemas.js';

// Makes sure the platform admin from ADMIN_EMAIL / ADMIN_PASSWORD exists. Runs on every start.
//   missing user  -> create it with role admin (password must pass the normal password policy)
//   existing user -> only make sure role is admin; the password is never touched
//   no env vars   -> do nothing
// It creates no boards and never prints the password. Returns what it did.
export async function ensureAdmin({ email, password, name } = env.admin) {
  if (!email && !password) return { status: 'skipped' };
  if (!email || !password) {
    console.warn('[bootstrap] ADMIN_EMAIL and ADMIN_PASSWORD must both be set; skipping admin setup');
    return { status: 'skipped' };
  }

  const found = registerSchema.shape.email.safeParse(email);
  if (!found.success) throw new Error('ADMIN_EMAIL is not a valid email address');
  const address = found.data;

  const promote = async (user) => {
    const res = await User.updateOne({ _id: user._id, role: { $ne: 'admin' } }, { $set: { role: 'admin' } });
    return { status: res.modifiedCount ? 'promoted' : 'exists' };
  };

  const existing = await User.findOne({ email: address }).select('_id');
  if (existing) return promote(existing);

  const checked = registerSchema.shape.password.safeParse(password);
  if (!checked.success) {
    // Say which rule failed, never the value.
    throw new Error(`ADMIN_PASSWORD does not meet the password policy: ${checked.error.issues.map((i) => i.message).join('; ')}`);
  }
  const named = registerSchema.shape.name.safeParse(name || 'Admin');
  try {
    await User.create({ name: named.success ? named.data : 'Admin', email: address, passwordHash: await User.hashPassword(password), role: 'admin' });
    return { status: 'created' };
  } catch (err) {
    // Two servers starting together: the other one created it first.
    if (err?.code === 11000) return promote(await User.findOne({ email: address }).select('_id'));
    throw err;
  }
}
