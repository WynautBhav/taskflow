import { z } from 'zod';
import { boardParams } from './schemas.js';

export { boardParams };

const int = (min, max, label) => z.coerce.number({ error: `${label} must be a number` }).int(`${label} must be a whole number`).min(min, `${label} must be at least ${min}`).max(max, `${label} must be at most ${max}`);
const date = (label) => z.coerce.date({ error: `${label} must be a date` });

export const transitionsQuery = z.object({ from: date('from').optional(), to: date('to').optional() });
export const cfdQuery = z.object({ days: int(7, 180, 'days').optional().default(30) });

// One of `remaining` (when will it be done?) or `days` (how many by then?).
export const forecastQuery = z
  .object({ remaining: int(1, 500, 'remaining').optional(), days: int(1, 365, 'days').optional() })
  .refine((q) => (q.remaining === undefined) !== (q.days === undefined), { message: 'Give either remaining (tasks left) or days, not both', path: ['remaining'] });
