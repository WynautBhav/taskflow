import mongoose from 'mongoose';

// Append-only flow ledger: one row each time a task is created (fromCol null), changes column, or is
// deleted (toCol null). Column ids, not names, so a rename never rewrites history.
const transitionSchema = new mongoose.Schema(
  {
    board: { type: mongoose.Schema.Types.ObjectId, ref: 'Board', required: true },
    task: { type: mongoose.Schema.Types.ObjectId, required: true }, // no ref: the task may be gone
    fromCol: { type: mongoose.Schema.Types.ObjectId, default: null },
    toCol: { type: mongoose.Schema.Types.ObjectId, default: null },
    at: { type: Date, required: true, default: Date.now },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, // null for automations
  },
  { versionKey: false },
);

transitionSchema.index({ board: 1, at: 1 });

export const Transition = mongoose.model('Transition', transitionSchema);
