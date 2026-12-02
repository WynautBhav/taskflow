import { Rule } from '../models/Rule.js';
import { AppError, notFound } from '../utils/AppError.js';
import { emitToBoard } from '../sockets/index.js';
import '../services/rules.js'; // subscribes the rule engine to the events bus

const MAX_RULES = 25;
const sid = (x) => String(x._id ?? x);

// A rule may only point at columns and people that are on this board.
function checkRule(board, { trigger, actions }) {
  const bad = (field, message) => new AppError(400, message, { [field]: message });
  const columns = new Set(board.columns.map((c) => sid(c._id)));
  const people = new Set(board.members.map((m) => sid(m.user)));
  if (trigger?.type === 'moved_to' && !columns.has(sid(trigger.column))) throw bad('trigger.column', 'That column is not on this board');
  for (const a of actions ?? []) {
    if (a.type === 'move' && !columns.has(sid(a.column))) throw bad('actions', 'That column is not on this board');
    if ((a.type === 'assign' || a.type === 'notify') && !people.has(sid(a.user))) throw bad('actions', 'That person is not a member of this board');
  }
}

const loadRule = async (req) => {
  const rule = await Rule.findOne({ _id: req.params.ruleId, board: req.board._id });
  if (!rule) throw notFound('Rule');
  return rule;
};

export async function listRules(req, res) {
  const rules = await Rule.find({ board: req.board._id }).sort({ createdAt: 1 });
  res.json({ rules });
}

export async function createRule(req, res) {
  const { board, user } = req;
  checkRule(board, req.body);
  if ((await Rule.countDocuments({ board: board._id })) >= MAX_RULES) throw new AppError(409, `A board can have at most ${MAX_RULES} rules`);
  const rule = await Rule.create({ ...req.body, board: board._id, createdBy: user._id });
  emitToBoard(board._id, 'rules:changed', { boardId: sid(board) });
  res.status(201).json({ rule });
}

export async function updateRule(req, res) {
  const { board } = req;
  const rule = await loadRule(req);
  checkRule(board, { trigger: req.body.trigger, actions: req.body.actions });
  Object.assign(rule, req.body);
  await rule.save();
  emitToBoard(board._id, 'rules:changed', { boardId: sid(board) });
  res.json({ rule });
}

export async function deleteRule(req, res) {
  const rule = await loadRule(req);
  await rule.deleteOne();
  emitToBoard(req.board._id, 'rules:changed', { boardId: sid(req.board) });
  res.status(204).end();
}
