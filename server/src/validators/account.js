import { z } from 'zod';
import { registerSchema } from './schemas.js';

const objectId = z.string({ error: 'Invalid id' }).regex(/^[a-f\d]{24}$/i, 'Invalid id');
const email = z.string({ error: 'Email is required' }).trim().toLowerCase().email('Enter a valid email');

export const verify2faSchema = z.object({
  challengeId: objectId,
  code: z.string({ error: 'Enter the 6-digit code' }).trim().regex(/^\d{6}$/, 'The code is 6 digits'),
});

// Turning 2FA on or off asks for the password again, so a stolen session cannot weaken the account.
export const passwordConfirmSchema = z.object({ password: z.string({ error: 'Password is required' }).min(1, 'Password is required') });

export const forgotSchema = z.object({ email });

export const resetSchema = z.object({
  token: z.string({ error: 'This reset link is not valid' }).regex(/^[a-f\d]{64}$/i, 'This reset link is not valid'),
  password: registerSchema.shape.password, // the same policy as signing up
});
