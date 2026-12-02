// One handle per board member for @mentions. The first name when nobody else on the board shares it,
// otherwise the part of the email before the "@" (two people called Vaibhav get two different handles).
// The server uses the same rule (server/src/controllers/taskController.js), so what the picker inserts is what gets notified.

const clean = (s = '') => s.toLowerCase().replace(/[^\p{L}\p{N}_]/gu, '');
const firstKey = (name = '') => clean(name.trim().split(/\s+/)[0]);

export function mentionHandle(user, members) {
  const first = firstKey(user?.name);
  const shared = members.filter((m) => firstKey(m.name) === first).length > 1;
  return shared && user?.email ? clean(user.email.split('@')[0]) : first;
}

// Members a typed handle refers to: an exact handle wins; a shared first name still reaches everyone with it.
export function membersForHandle(handle, members) {
  const h = clean(handle);
  if (!h) return [];
  const exact = members.filter((m) => mentionHandle(m, members) === h);
  return exact.length ? exact : members.filter((m) => firstKey(m.name) === h);
}

// The "@query" right before the caret, or null when the caret is not inside a mention.
export function mentionQueryAt(text, caret) {
  const m = /(^|\s)@([\p{L}\p{N}_]*)$/u.exec(text.slice(0, caret));
  return m ? { query: m[2], start: caret - m[2].length - 1 } : null;
}

export const MENTION_SPLIT = /(@[\p{L}\p{N}_]+)/u;
