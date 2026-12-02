import { z } from 'zod';
import { PRIORITIES } from '../models/Task.js';

const objectId = z.string({ error: 'Invalid id' }).regex(/^[a-f\d]{24}$/i, 'Invalid id');
const label = z.string({ error: 'Label is required' }).trim().min(1, 'Label is required').max(24, 'Label must be at most 24 characters');

// Route params
export const boardIdParams = z.object({ boardId: objectId });
export const depTaskParams = z.object({ boardId: objectId, taskId: objectId });
export const ruleParams = z.object({ boardId: objectId, ruleId: objectId });

// Dependencies
export const blockedBySchema = z.object({
  blockedBy: z
    .array(objectId, { error: 'blockedBy must be a list of task ids' })
    .max(20, 'A task can wait on at most 20 others')
    .transform((ids) => [...new Set(ids)]),
});

// Rules: one trigger, one to five actions.
export const TRIGGER_TYPES = ['moved_to', 'label_added', 'due_within'];
export const ACTION_TYPES = ['assign', 'add_label', 'set_priority', 'move', 'notify'];

const trigger = z.discriminatedUnion(
  'type',
  [
    z.object({ type: z.literal('moved_to'), column: objectId }),
    z.object({ type: z.literal('label_added'), label }),
    z.object({ type: z.literal('due_within'), days: z.number({ error: 'Days must be a number' }).int().min(1, 'At least 1 day').max(30, 'At most 30 days') }),
  ],
  { error: 'Pick a trigger: moved_to, label_added or due_within' },
);

const action = z.discriminatedUnion(
  'type',
  [
    z.object({ type: z.literal('assign'), user: objectId }),
    z.object({ type: z.literal('add_label'), label }),
    z.object({ type: z.literal('set_priority'), priority: z.enum(PRIORITIES, { error: 'Priority must be low, medium, high or urgent' }) }),
    z.object({ type: z.literal('move'), column: objectId }),
    z.object({ type: z.literal('notify'), user: objectId }),
  ],
  { error: 'Unknown action' },
);

const name = z.string().trim().max(60, 'Name must be at most 60 characters');
const actions = z.array(action, { error: 'Add at least one action' }).min(1, 'Add at least one action').max(5, 'At most 5 actions');

export const ruleCreateSchema = z.object({ name: name.optional(), trigger, actions, enabled: z.boolean().optional() });
export const ruleUpdateSchema = z
  .object({ name, trigger, actions, enabled: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

// Search
export const searchQuerySchema = z.object({
  q: z.string({ error: 'Type something to search' }).trim().min(1, 'Type something to search').max(80, 'Search text is at most 80 characters'),
  limit: z.coerce.number().int().min(1).max(30).optional().default(15),
});
