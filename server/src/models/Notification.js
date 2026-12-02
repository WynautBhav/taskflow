import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = ['assigned', 'mentioned', 'due_soon', 'overdue'];

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    task: { type: mongoose.Schema.Types.ObjectId, ref: 'Task', required: true },
    board: { type: mongoose.Schema.Types.ObjectId, ref: 'Board', required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    read: { type: Boolean, default: false },
  },
  { timestamps: true },
);

notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ task: 1 });
notificationSchema.index({ board: 1 });

export const Notification = mongoose.model('Notification', notificationSchema);
