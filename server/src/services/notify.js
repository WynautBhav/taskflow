import { Notification } from '../models/Notification.js';
import { emitToUser } from '../sockets/index.js';

const idOf = (ref) => (ref ? String(ref._id ?? ref) : null);

export const populateNotification = (target) =>
  target.populate([
    { path: 'task', select: 'title number' },
    { path: 'board', select: 'name key' },
    { path: 'actor', select: 'name email hue' },
  ]);

// Creates a notification and pushes it live to the user's open tabs. Never notifies someone
// about their own action. Returns the populated notification, or null when skipped.
export async function notify({ user, type, task, board, actor = null }) {
  if (actor && idOf(actor) === idOf(user)) return null;
  const doc = await Notification.create({ user: idOf(user), type, task: idOf(task), board: idOf(board), actor: idOf(actor) });
  await populateNotification(doc);
  emitToUser(idOf(user), 'notification', { notification: doc });
  return doc;
}
