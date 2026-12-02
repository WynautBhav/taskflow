import mongoose from 'mongoose';
import crypto from 'node:crypto';

export const ROLES = ['owner', 'editor', 'viewer'];
export const ROLE_RANK = { viewer: 1, editor: 2, owner: 3 };
export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

export const makeInviteCode = () => Array.from({ length: 6 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');

export const DEFAULT_COLUMNS = [
  { name: 'Backlog', color: '#8a8f98', isDone: false },
  { name: 'To do', color: '#5b8def', isDone: false },
  { name: 'In progress', color: '#f5a524', isDone: false },
  { name: 'Review', color: '#a78bfa', isDone: false },
  { name: 'Done', color: '#3ecf8e', isDone: true },
];

const memberSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ROLES, required: true, default: 'editor' },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const columnSchema = new mongoose.Schema({
  name: { type: String, required: [true, 'Column name is required'], trim: true, minlength: 1, maxlength: 30 },
  color: { type: String, match: [HEX_COLOR, 'Color must look like #1a2b3c'], default: '#8a8f98' },
  isDone: { type: Boolean, default: false },
  // Kanban work-in-progress limit; 0 means no limit.
  wipLimit: { type: Number, min: 0, max: 99, default: 0 },
});

const boardSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Board name is required'], trim: true, minlength: 2, maxlength: 60 },
    key: { type: String, required: true, uppercase: true, trim: true, match: [/^[A-Z]{2,5}$/, 'Key must be 2 to 5 letters'] },
    color: { type: String, match: [HEX_COLOR, 'Color must look like #1a2b3c'], default: '#c6f432' },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    inviteCode: { type: String, required: true, unique: true, match: [/^[A-Z0-9]{6}$/, 'Invite code must be 6 letters or digits'], default: makeInviteCode },
    members: {
      type: [memberSchema],
      validate: { validator: (v) => v.length >= 1 && v.length <= 50, message: 'A board has 1 to 50 members' },
    },
    columns: {
      type: [columnSchema],
      validate: { validator: (v) => v.length >= 1 && v.length <= 12, message: 'A board has 1 to 12 columns' },
    },
    nextNumber: { type: Number, default: 1, min: 1 },
    githubSecret: { type: String, default: null, select: false },
    shareToken: { type: String, default: null, select: false },
  },
  { timestamps: true },
);

boardSchema.index({ 'members.user': 1 });
// Partial instead of plain sparse: sparse still indexes explicit nulls, which revoked boards hold.
boardSchema.index({ shareToken: 1 }, { unique: true, partialFilterExpression: { shareToken: { $type: 'string' } } });

const idOf = (ref) => String(ref._id ?? ref);

// The member's board role, or null when they are not a member. Works populated or not.
boardSchema.methods.roleOf = function roleOf(userId) {
  return this.members.find((m) => idOf(m.user) === String(userId))?.role ?? null;
};

// Board JSON as sent to a given role. Only owners and editors may see the invite code (it
// grants editor access, so a viewer who could read it could promote anyone to editor).
// The internal task counter is never sent.
boardSchema.methods.present = function present(role) {
  const { nextNumber: _n, __v, ...obj } = this.toJSON();
  if (role !== 'owner' && role !== 'editor') delete obj.inviteCode;
  return obj;
};

export const Board = mongoose.model('Board', boardSchema);

// A code no other board uses.
export async function uniqueInviteCode() {
  for (let i = 0; i < 5; i += 1) {
    const code = makeInviteCode();
    if (!(await Board.exists({ inviteCode: code }))) return code;
  }
  throw new Error('Could not generate an invite code');
}
