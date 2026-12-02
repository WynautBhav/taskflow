// Turns a spoken sentence into quick-add syntax: "Fix login for Kabir by Friday high priority" -> "Fix login @kabir fri !high".
const DAY = '(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?';
const DATE_RE = new RegExp(`\\b(?:by|due|on)\\s+(today|tomorrow|next week|${DAY})\\b`, 'i');
const PRIORITY_RE = /\b(high|urgent|low|medium)\s+priority\b/i;
const PRIORITY_OUT = { high: '!high', urgent: '!urgent', low: '!low', medium: '!med' };
const TAG_RE = /\b(?:tag|label)\s+([\p{L}\d-]{1,24})/iu;
const ASSIGN_RE = /\b(?:for|assign(?:ed)? to)\s+([\p{L}.]+)/iu;

export function voiceToQuick(speech, members = []) {
  let text = ` ${String(speech || '').replace(/[.,!?]+(?=\s|$)/g, '')} `;
  const out = [];
  const take = (re, fn) => {
    const m = re.exec(text);
    if (!m) return;
    const token = fn(m);
    if (token === null) return;
    out.push(token);
    text = text.replace(m[0], ' ');
  };

  take(ASSIGN_RE, (m) => {
    const q = m[1].toLowerCase();
    const person = members.find((u) => u.name.toLowerCase().split(' ')[0] === q) || members.find((u) => u.name.toLowerCase().startsWith(q));
    return person ? `@${person.name.toLowerCase().split(' ')[0]}` : null;
  });
  take(DATE_RE, (m) => {
    const w = m[1].toLowerCase();
    return w === 'today' || w === 'tomorrow' || w === 'next week' ? w : w.slice(0, 3);
  });
  take(PRIORITY_RE, (m) => PRIORITY_OUT[m[1].toLowerCase()]);
  take(TAG_RE, (m) => `#${m[1].toLowerCase()}`);

  const title = text.replace(/\s+/g, ' ').trim();
  return [title, ...out].filter(Boolean).join(' ');
}
