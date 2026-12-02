import { mentionHandle } from './mentions.js';
// Turns one line like "Fix login bug @kabir fri !high #backend" into a task.
// Recognised tokens: @person, #label, !priority, and a due date (today, tomorrow, a whole weekday word, "next week", "in 3 days", 25/12).
// Returns the clean title plus every recognised token with its position, so the input can colour them as you type.

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
// A weekday counts only as a whole word ("fri", "friday"), never as the start of another word ("Monitor", "Satellite").
const WEEKDAY_WORD = /^(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b/;
const PRIORITY_WORDS = { urgent: 'urgent', u: 'urgent', '!!': 'urgent', high: 'high', h: 'high', '!': 'high', medium: 'medium', med: 'medium', m: 'medium', low: 'low', l: 'low' };

function atEvening(d) {
  const x = new Date(d);
  x.setHours(18, 0, 0, 0);
  return x;
}

function addDays(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return atEvening(d);
}

// Recognises a date phrase at the start of `rest`. Returns { date, length } or null.
function matchDate(rest) {
  const lower = rest.toLowerCase();
  let m;
  if ((m = /^(today|tonight)\b/.exec(lower))) return { date: addDays(0), length: m[0].length };
  if ((m = /^(tomorrow|tmrw|tmr|tom)\b/.exec(lower))) return { date: addDays(1), length: m[0].length };
  if ((m = /^next week\b/.exec(lower))) return { date: addDays(7), length: m[0].length };
  if ((m = /^in (\d{1,2}) days?\b/.exec(lower))) return { date: addDays(Number(m[1])), length: m[0].length };
  if ((m = WEEKDAY_WORD.exec(lower))) {
    const target = WEEKDAYS.indexOf(m[1].slice(0, 3));
    const today = new Date().getDay();
    const diff = (target - today + 7) % 7 || 7;
    return { date: addDays(diff), length: m[0].length };
  }
  if ((m = /^(\d{1,2})\/(\d{1,2})\b/.exec(lower))) {
    const dd = Number(m[1]);
    const mm = Number(m[2]) - 1;
    if (dd < 1 || dd > 31 || mm < 0 || mm > 11) return null;
    const now = new Date();
    let d = new Date(now.getFullYear(), mm, dd, 18);
    if (d < new Date(now.getFullYear(), now.getMonth(), now.getDate())) d = new Date(now.getFullYear() + 1, mm, dd, 18);
    return { date: d, length: m[0].length };
  }
  return null;
}

export function quickParse(text, members = []) {
  const tokens = [];
  const assignees = [];
  const labels = [];
  let priority = null;
  let due = null;
  const keep = [];
  let i = 0;

  while (i < text.length) {
    const atWordStart = i === 0 || /\s/.test(text[i - 1]);
    const rest = text.slice(i);
    if (atWordStart) {
      let m;
      if ((m = /^@([\p{L}\p{N}._]+)/u.exec(rest))) {
        const q = m[1].toLowerCase();
        // An exact mention handle first (unique even when two people share a first name), then a name prefix.
        const person =
          members.find((u) => mentionHandle(u, members) === q) ||
          members.find((u) => u.name.toLowerCase().split(' ')[0].startsWith(q) || u.name.toLowerCase().startsWith(q));
        if (person) {
          if (!assignees.includes(person._id)) assignees.push(person._id);
          tokens.push({ type: 'person', start: i, end: i + m[0].length, value: person });
          i += m[0].length;
          continue;
        }
      }
      if ((m = /^#([\p{L}\d-]{1,24})/u.exec(rest))) {
        const label = m[1].toLowerCase();
        if (!labels.includes(label)) labels.push(label);
        tokens.push({ type: 'label', start: i, end: i + m[0].length, value: label });
        i += m[0].length;
        continue;
      }
      if ((m = /^!(!!?|urgent|high|medium|med|low|u|h|m|l)?(?=\s|$)/i.exec(rest))) {
        priority = PRIORITY_WORDS[(m[1] || '!').toLowerCase()] || 'high';
        tokens.push({ type: 'priority', start: i, end: i + m[0].length, value: priority });
        i += m[0].length;
        continue;
      }
      const d = !due && matchDate(rest);
      if (d && (rest.length === d.length || /\s/.test(rest[d.length]))) {
        due = d.date;
        tokens.push({ type: 'due', start: i, end: i + d.length, value: d.date });
        i += d.length;
        continue;
      }
    }
    keep.push(text[i]);
    i += 1;
  }

  const title = keep.join('').replace(/\s+/g, ' ').trim();
  return { title, assignees, labels, priority, due, tokens };
}
