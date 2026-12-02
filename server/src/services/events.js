import { EventEmitter } from 'node:events';
import { Transition } from '../models/Transition.js';

// A tiny in-process bus. Controllers emit what happened; features (automation rules, flow
// metrics) subscribe instead of being called from inside the controllers.
//   emit(type, payload, depth)  listeners get (payload, depth)
// `depth` counts how many automations led to this event (0 = a person did it), so rules can
// refuse to chain forever.
const bus = new EventEmitter();
bus.setMaxListeners(50);

export const events = {
  on(type, listener) {
    bus.on(type, (payload, depth) => {
      // A failing subscriber must never break the request that emitted the event.
      Promise.resolve()
        .then(() => listener(payload, depth))
        .catch((err) => console.error(`[events] ${type} listener failed:`, err.message));
    });
  },
  emit(type, payload, depth = 0) {
    bus.emit(type, payload, depth);
  },
  _reset() {
    bus.removeAllListeners();
  },
};

// Writes the ledger row and announces it. `type` is 'task:created' | 'task:moved' | 'task:deleted'.
export async function recordTransition({ type, board, task, fromCol = null, toCol = null, actor, at = new Date(), depth = 0 }) {
  const transition = await Transition.create({ board: board._id ?? board, task: task._id, fromCol, toCol, at, actor: actor?._id ?? null });
  events.emit(type, { board, task, fromCol, toCol, actor, at, transition }, depth);
  return transition;
}
