import mongoose from 'mongoose';

export const VERBS = ['created', 'moved', 'completed', 'assigned', 'commented', 'updated', 'deleted', 'joined'];

// The task is stored as a small snapshot so the feed still reads well after the task is deleted.
const taskRefSchema = new mongoose.Schema(
  { _id: mongoose.Schema.Types.ObjectId, title: String, number: Number },
  { _id: false },
);

const activitySchema = new mongoose.Schema(
  {
    board: { type: mongoose.Schema.Types.ObjectId, ref: 'Board', required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    verb: { type: String, enum: VERBS, required: true },
    task: { type: taskRefSchema, default: null },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

activitySchema.index({ board: 1, createdAt: -1 });
activitySchema.index({ board: 1, 'task._id': 1, createdAt: -1 });

export const Activity = mongoose.model('Activity', activitySchema);
