// Turns a rule into plain words. Used by the list and by the builder's live preview.
export function describeTrigger(trigger, board) {
  if (trigger.type === 'moved_to') return `a card moves to ${board.columns.find((c) => c._id === trigger.column)?.name ?? 'a deleted column'}`;
  if (trigger.type === 'label_added') return `the label #${trigger.label} is added`;
  return `a card is due within ${trigger.days} ${trigger.days === 1 ? 'day' : 'days'}`;
}

export function describeAction(action, board, byId) {
  const person = (id) => byId[id]?.name ?? 'someone who left';
  switch (action.type) {
    case 'assign':
      return `assign ${person(action.user)}`;
    case 'add_label':
      return `add #${action.label}`;
    case 'set_priority':
      return `set priority to ${action.priority}`;
    case 'move':
      return `move it to ${board.columns.find((c) => c._id === action.column)?.name ?? 'a deleted column'}`;
    case 'notify':
      return `notify ${person(action.user)}`;
    default:
      return action.type;
  }
}

// A draft is complete when its trigger and every action have their value.
export function draftProblem(d) {
  const t = d.trigger;
  if (t.type === 'moved_to' && !t.column) return 'Pick the column.';
  if (t.type === 'label_added' && !t.label?.trim()) return 'Type the label.';
  if (t.type === 'due_within' && !t.days) return 'Pick the number of days.';
  if (!d.actions.length) return 'Add at least one action.';
  for (const a of d.actions) {
    if ((a.type === 'assign' || a.type === 'notify') && !a.user) return 'Pick a person for each action.';
    if (a.type === 'add_label' && !a.label?.trim()) return 'Type the label to add.';
    if (a.type === 'set_priority' && !a.priority) return 'Pick a priority.';
    if (a.type === 'move' && !a.column) return 'Pick a column to move to.';
  }
  return '';
}

// What the server expects: only the fields each type uses.
export function toPayload(d) {
  const t = d.trigger;
  const trigger = t.type === 'moved_to' ? { type: t.type, column: t.column } : t.type === 'label_added' ? { type: t.type, label: t.label.trim() } : { type: t.type, days: Number(t.days) };
  const actions = d.actions.map((a) => {
    if (a.type === 'assign' || a.type === 'notify') return { type: a.type, user: a.user };
    if (a.type === 'add_label') return { type: a.type, label: a.label.trim() };
    if (a.type === 'set_priority') return { type: a.type, priority: a.priority };
    return { type: a.type, column: a.column };
  });
  return { name: d.name.trim(), trigger, actions };
}
