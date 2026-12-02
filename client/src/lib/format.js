export const firstName = (name = '') => name.split(' ')[0];
export const initials = (name = '') => name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();

const dayFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const shortFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true });
export const day = (d) => dayFmt.format(new Date(d));
export const shortDay = (d) => shortFmt.format(new Date(d));
export const time = (d) => timeFmt.format(new Date(d));

const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
export const daysFromToday = (d) => Math.round((startOf(new Date(d)) - startOf(new Date())) / 86400000);

export function relativeDay(d) {
  const diff = daysFromToday(d);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return new Intl.DateTimeFormat('en-GB', { weekday: 'long' }).format(new Date(d));
  return shortDay(d);
}

// How a due date should read on a card: overdue and today need attention, the rest is calm.
export function dueState(task) {
  if (!task?.due || task.completedAt) return null;
  const diff = daysFromToday(task.due);
  if (diff < 0) return { tone: 'bad', label: diff === -1 ? 'Overdue 1 day' : `Overdue ${-diff} days` };
  if (diff === 0) return { tone: 'flame', label: 'Due today' };
  if (diff === 1) return { tone: 'warn', label: 'Tomorrow' };
  return { tone: 'muted', label: relativeDay(task.due) };
}

export function ago(d) {
  const mins = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} h ago`;
  return relativeDay(d);
}

export const PRIORITIES = ['urgent', 'high', 'medium', 'low'];
export const PRIORITY = {
  urgent: { label: 'Urgent', color: 'var(--bad)', bars: 4 },
  high: { label: 'High', color: 'var(--flame)', bars: 3 },
  medium: { label: 'Medium', color: 'var(--ink-2)', bars: 2 },
  low: { label: 'Low', color: 'var(--muted)', bars: 1 },
};

// Stable label colours: pale tint + dark text from a hash of the label, so "design" is always the same colour.
export function labelHue(label = '') {
  let h = 0;
  for (const ch of label) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export const taskRef = (board, task) => (board?.key && task?.number ? `${board.key}-${task.number}` : '');
