import mongoose from 'mongoose';

export const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

const checklistSchema = new mongoose.Schema({
  text: { type: String, required: [true, 'Checklist item text is required'], trim: true, minlength: 1, maxlength: 200 },
  done: { type: Boolean, default: false },
});

const attachmentSchema = new mongoose.Schema({
  url: { type: String, required: true },
  name: { type: String, required: true, maxlength: 120 },
  size: { type: Number, required: true, min: 0 },
  type: { type: String, required: true },
  publicId: { type: String, required: true },
});

const taskSchema = new mongoose.Schema(
  {
    board: { type: mongoose.Schema.Types.ObjectId, ref: 'Board', required: true },
    column: { type: mongoose.Schema.Types.ObjectId, required: true },
    order: { type: Number, required: true },
    number: { type: Number, required: true, min: 1 },
    title: { type: String, required: [true, 'Title is required'], trim: true, minlength: 1, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 5000, default: '' },
    assignees: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    due: { type: Date, default: null },
    priority: { type: String, enum: PRIORITIES, default: 'medium' },
    labels: {
      type: [{ type: String, trim: true, minlength: 1, maxlength: 24 }],
      validate: { validator: (v) => v.length <= 10, message: 'A task has at most 10 labels' },
    },
    checklist: {
      type: [checklistSchema],
      validate: { validator: (v) => v.length <= 50, message: 'A checklist has at most 50 items' },
    },
    attachments: {
      type: [attachmentSchema],
      validate: { validator: (v) => v.length <= 10, message: 'A task has at most 10 attachments' },
    },
    // Tasks on the same board that must finish first. Cycles are rejected by the dependency API.
    blockedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Task' }],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    completedAt: { type: Date, default: null },
    // Set by the cron jobs so each reminder is sent once per due date.
    reminders: {
      dueSoonAt: { type: Date, default: null },
      overdueAt: { type: Date, default: null },
    },
  },
  { timestamps: true },
);

taskSchema.index({ board: 1, column: 1, order: 1 });
taskSchema.index({ board: 1, due: 1 });
taskSchema.index({ assignees: 1 });
taskSchema.index({ board: 1, number: 1 }, { unique: true });

// Internal fields (reminder bookkeeping, Cloudinary ids) never leave the server.
taskSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.reminders;
    delete ret.__v;
    if (ret.attachments) ret.attachments = ret.attachments.map(({ publicId: _p, ...a }) => a);
    return ret;
  },
});

export const Task = mongoose.model('Task', taskSchema);
