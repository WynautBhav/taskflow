import mongoose from 'mongoose';
import { PRIORITIES } from './Task.js';

// A Butler-style rule: when `trigger` happens to a card on `board`, run `actions` on it.
const triggerSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['moved_to', 'label_added', 'due_within'], required: true },
    column: { type: mongoose.Schema.Types.ObjectId }, // moved_to
    label: { type: String, trim: true, maxlength: 24 }, // label_added
    days: { type: Number, min: 1, max: 30 }, // due_within
  },
  { _id: false },
);

const actionSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['assign', 'add_label', 'set_priority', 'move', 'notify'], required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // assign, notify
    label: { type: String, trim: true, maxlength: 24 }, // add_label
    priority: { type: String, enum: PRIORITIES }, // set_priority
    column: { type: mongoose.Schema.Types.ObjectId }, // move
  },
  { _id: false },
);

const ruleSchema = new mongoose.Schema(
  {
    board: { type: mongoose.Schema.Types.ObjectId, ref: 'Board', required: true },
    name: { type: String, trim: true, maxlength: 60, default: '' },
    trigger: { type: triggerSchema, required: true },
    actions: {
      type: [actionSchema],
      validate: { validator: (v) => v.length >= 1 && v.length <= 5, message: 'A rule has 1 to 5 actions' },
    },
    enabled: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    runCount: { type: Number, default: 0 },
    lastRunAt: { type: Date, default: null },
  },
  { timestamps: true },
);

ruleSchema.index({ board: 1, enabled: 1 });
ruleSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

export const Rule = mongoose.model('Rule', ruleSchema);

// "Due within N days" is time based, not event based: this row says a rule already ran for a task
// and due date, so the sweep never runs it twice (the unique index is what makes it atomic).
const ruleRunSchema = new mongoose.Schema(
  {
    rule: { type: mongoose.Schema.Types.ObjectId, ref: 'Rule', required: true },
    task: { type: mongoose.Schema.Types.ObjectId, required: true },
    key: { type: Number, required: true }, // the due date (ms) the rule ran for
    at: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
ruleRunSchema.index({ rule: 1, task: 1, key: 1 }, { unique: true });

export const RuleRun = mongoose.model('RuleRun', ruleRunSchema);
