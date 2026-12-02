import { z } from 'zod';
import { PRIORITIES } from '../models/Task.js';

const objectId = z.string({ error: 'Invalid id' }).regex(/^[a-f\d]{24}$/i, 'Invalid id');
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color must look like #1a2b3c');
const trimmed = (min, max, label) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(min, min === 1 ? `${label} is required` : `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`);
const page = z.coerce.number().int().min(1).optional().default(1);
const limit = (def, max) => z.coerce.number().int().min(1).max(max).optional().default(def);

export const registerSchema = z.object({
  name: trimmed(2, 60, 'Name'),
  email: z.string({ error: 'Email is required' }).trim().toLowerCase().email('Enter a valid email'),
  password: z
    .string({ error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password must be at most 72 characters')
    .regex(/[A-Za-z]/, 'Password needs at least one letter')
    .regex(/\d/, 'Password needs at least one number'),
});

export const loginSchema = z.object({
  email: z.string({ error: 'Email is required' }).trim().toLowerCase().email('Enter a valid email'),
  password: z.string({ error: 'Password is required' }).min(1, 'Password is required'),
});

// Route params
export const boardParams = z.object({ boardId: objectId });
// "Plan my day": the optional standup update the plan should take into account.
export const planBody = z.object({ note: z.string().max(1000).optional().default('') }).strict();
export const taskParams = z.object({ boardId: objectId, taskId: objectId });
export const attachmentParams = z.object({ boardId: objectId, taskId: objectId, attachmentId: objectId });
export const memberParams = z.object({ boardId: objectId, userId: objectId });
export const columnParams = z.object({ boardId: objectId, columnId: objectId });
export const idParams = z.object({ id: objectId });

// Boards
export const boardCreateSchema = z.object({
  name: trimmed(2, 60, 'Board name'),
  key: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,5}$/, 'Key must be 2 to 5 letters')
    .optional(),
  color: hexColor.optional(),
});
export const boardUpdateSchema = z.object({ name: trimmed(2, 60, 'Board name'), color: hexColor }).partial();
export const joinSchema = z.object({
  inviteCode: z.string({ error: 'Invite code is required' }).trim().toUpperCase().regex(/^[A-Z0-9]{6}$/, 'Invite codes are 6 letters or digits'),
});
export const memberRoleSchema = z.object({ role: z.enum(['editor', 'viewer'], { error: 'Role must be editor or viewer' }) });
export const columnCreateSchema = z.object({ name: trimmed(1, 30, 'Column name'), color: hexColor.optional() });
export const columnUpdateSchema = z
  .object({ name: trimmed(1, 30, 'Column name'), color: hexColor, wipLimit: z.number({ error: 'Limit must be a number' }).int().min(0, 'Limit cannot be negative').max(99, 'Limit is at most 99') })
  .partial();

// Tasks
const due = z.union([z.null(), z.coerce.date({ error: 'Pick a valid date' })]);
const labels = z.array(trimmed(1, 24, 'Label')).max(10, 'At most 10 labels');
const assignees = z.array(objectId).max(20, 'At most 20 assignees');
const priority = z.enum(PRIORITIES, { error: 'Priority must be low, medium, high or urgent' });

export const taskCreateSchema = z.object({
  title: trimmed(1, 200, 'Title'),
  description: z.string().trim().max(5000, 'Description must be at most 5000 characters').optional(),
  column: objectId.optional(),
  assignees: assignees.optional(),
  due: due.optional(),
  priority: priority.optional(),
  labels: labels.optional(),
});
export const taskUpdateSchema = z
  .object({
    title: trimmed(1, 200, 'Title'),
    description: z.string().trim().max(5000, 'Description must be at most 5000 characters'),
    assignees,
    due,
    priority,
    labels,
    checklist: z
      .array(z.object({ _id: objectId.optional(), text: trimmed(1, 200, 'Checklist item'), done: z.boolean().optional().default(false) }))
      .max(50, 'At most 50 checklist items'),
  })
  .partial();
export const taskMoveSchema = z.object({ column: objectId, order: z.number({ error: 'Order must be a number' }).finite() });
export const commentSchema = z.object({ body: trimmed(1, 2000, 'Comment') });

export const taskQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  assignee: objectId.optional(),
  priority: priority.optional(),
  label: z.string().trim().max(24).optional(),
  column: objectId.optional(),
  due: z.enum(['overdue', 'today', 'week'], { error: 'due must be overdue, today or week' }).optional(),
  page,
  limit: limit(200, 200),
});
export const activityQuerySchema = z.object({ limit: limit(30, 100) });
export const notificationQuerySchema = z.object({ limit: limit(30, 100) });

// Admin
export const adminRoleSchema = z.object({ role: z.enum(['user', 'admin']) });
export const adminUsersQuery = z.object({
  q: z.string().trim().max(60).optional(),
  page,
  limit: limit(20, 50),
});
