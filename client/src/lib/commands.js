// Ranking and the command list behind the Ctrl+K palette. Pure functions, no React, so the
// ranking can be exercised on its own.
//
// Ranking is typo tolerant: every typed word must match a word of the text, and a word matches when it
// is the start of it, sits inside it, is within one or two typos of it ("logn" -> "login"), or is its
// letters in order ("lgn"). Scores run 0..1; 0 means "not a match".

const strip = (s = '') => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
export const wordsOf = (s) =>
  strip(s)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

// Optimal string alignment distance (insert, delete, swap, transposition) that gives up past `max`.
export function distance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2 = new Array(b.length + 1);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    for (let j = 0; j <= b.length; j += 1) prev2[j] = prev[j];
    prev = cur;
  }
  return prev[b.length];
}

const inOrder = (q, w) => {
  let i = 0;
  for (const ch of w) if (ch === q[i]) i += 1;
  return i === q.length;
};

// One typed word against one word of the text.
export function wordScore(q, w) {
  if (w === q) return 1;
  if (w.startsWith(q)) return 0.92 - Math.min(0.2, (w.length - q.length) * 0.01);
  if (q.length >= 3 && w.includes(q)) return 0.6;
  if (q.length >= 4) {
    const allow = q.length <= 5 ? 1 : 2; // a short word gets one typo, a long one two
    const d = Math.min(distance(q, w, allow), distance(q, w.slice(0, q.length), allow));
    // A dropped letter ("logn" for "login") is the commonest slip, and it leaves the typed letters in order
    // inside the word. A swapped letter ("logo", "logs") does not, so the dropped-letter reading wins ties.
    if (d <= allow) return 0.82 - 0.14 * d + (inOrder(q, w) ? 0.1 : 0);
  }
  if (q.length >= 3 && inOrder(q, w)) return 0.3;
  return 0;
}

// How well `text` answers `query` (0..1). Every typed word has to find a home.
export function textScore(query, text) {
  const qs = wordsOf(query);
  if (!qs.length || !text) return 0;
  const ws = wordsOf(text);
  let total = 0;
  for (const q of qs) {
    let best = 0;
    for (const w of ws) {
      const s = wordScore(q, w);
      if (s > best) best = s;
    }
    if (best === 0) return 0;
    total += best;
  }
  let score = total / qs.length;
  const flat = strip(text);
  if (flat.startsWith(strip(query).trim())) score += 0.08;
  return Math.min(1, score);
}

// ---- tasks ----------------------------------------------------------------------------------

// "FEST-12" or "fest12" names a task exactly.
const REF = /^([a-z]{2,5})-?(\d{1,6})$/i;

// Weights follow the server's index: title first, labels next, description a distant third.
export function scoreTask(query, task, boardKey) {
  const ref = REF.exec(strip(query).trim());
  if (ref && boardKey && ref[1] === strip(boardKey) && Number(ref[2]) === task.number) return 2;
  const title = textScore(query, task.title);
  const labels = Math.max(0, ...(task.labels || []).map((l) => textScore(query, l))) * 0.55;
  const description = textScore(query, task.description) * 0.2;
  return Math.max(title, labels, description);
}

// candidates: [{ task, board: { key }, serverScore? }]. Ranked by the typo-tolerant score; a result
// the server found (word stems, other boards) but this ranking cannot place sinks to the bottom
// instead of vanishing. Ties go to the server's text score, then the lower task number.
export function rankTasks(query, candidates, limit = 8) {
  const seen = new Set();
  const scored = [];
  for (const c of candidates) {
    if (seen.has(c.task._id)) continue;
    seen.add(c.task._id);
    const own = scoreTask(query, c.task, c.board?.key);
    const score = own > 0 ? own : c.serverScore != null ? 0.05 : 0;
    if (score > 0) scored.push({ ...c, score });
  }
  scored.sort((a, b) => b.score - a.score || (b.serverScore ?? 0) - (a.serverScore ?? 0) || a.task.number - b.task.number);
  return scored.slice(0, limit);
}

// ---- commands -------------------------------------------------------------------------------

export const PRIORITY_ORDER = ['urgent', 'high', 'medium', 'low'];
const PRIORITY_LABEL = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' };
const PRIORITY_BANG = { urgent: '!urgent !!', high: '!high !', medium: '!medium !med', low: '!low' };

const ids = (list = []) => list.map((a) => a._id ?? a);

// What can be done to one task. `role` is the caller's role on that task's board: viewers get
// the read-only commands only. Each command is plain data; the palette knows how to run it.
export function taskCommands({ task, board, me, role }) {
  const out = [{ id: 'open', kind: 'open', title: 'Open task', keywords: 'show view go' }];
  out.push({ id: 'copy', kind: 'copy', title: 'Copy link', keywords: 'url share clipboard' });
  if (role !== 'owner' && role !== 'editor') return out;
  const mine = ids(task.assignees).includes(me._id);
  out.unshift(
    mine
      ? { id: 'unassign', kind: 'unassign', title: 'Unassign me', keywords: 'remove myself' }
      : { id: 'assign', kind: 'assign', title: 'Assign to me', keywords: 'assign me mine myself take' },
  );
  for (const c of board.columns) {
    if (c._id === task.column) continue;
    out.push({
      id: `move:${c._id}`,
      kind: 'move',
      column: c._id,
      title: `Move to ${c.name}`,
      keywords: `column status ${c.isDone ? 'done finish complete ship' : ''}`,
    });
  }
  for (const p of PRIORITY_ORDER) {
    if (p === task.priority) continue;
    out.push({ id: `priority:${p}`, kind: 'priority', priority: p, title: `Set priority ${PRIORITY_LABEL[p]}`, keywords: `${PRIORITY_BANG[p]} urgency` });
  }
  return out;
}

// Places to go: every board, the board's own tabs, and the account pages.
export function navCommands({ boards = [], boardId, isAdmin }) {
  const out = [];
  if (boardId) {
    for (const [slug, title] of [
      ['', 'Board'],
      ['flow', 'Flow'],
      ['calendar', 'Calendar'],
      ['dashboard', 'Dashboard'],
      ['automations', 'Automations'],
      ['settings', 'Members and settings'],
    ]) {
      out.push({
        id: `tab:${slug || 'board'}`,
        group: 'This board',
        kind: 'go',
        to: `/app/b/${boardId}${slug ? `/${slug}` : ''}`,
        title: `Go to ${title}`,
        keywords: `tab view ${title}`,
      });
    }
  }
  for (const b of boards) {
    if (b._id === boardId) continue;
    out.push({
      id: `board:${b._id}`,
      group: 'Boards',
      kind: 'go',
      to: `/app/b/${b._id}`,
      title: `Go to ${b.name}`,
      keywords: `board project ${b.key}`,
      color: b.color,
    });
  }
  out.push({ id: 'page:home', group: 'Pages', kind: 'go', to: '/app', title: 'Go to Home', keywords: 'boards all start' });
  out.push({ id: 'page:my', group: 'Pages', kind: 'go', to: '/app/my-tasks', title: 'Go to My tasks', keywords: 'assigned to me mine todo' });
  out.push({
    id: 'page:security',
    group: 'Pages',
    kind: 'go',
    to: '/app/security',
    title: 'Go to Account security',
    keywords: 'two factor 2fa password settings',
  });
  if (isAdmin) {
    out.push({ id: 'page:admin', group: 'Pages', kind: 'go', to: '/app/admin', title: 'Go to Admin', keywords: 'users stats platform' });
    out.push({ id: 'page:jobs', group: 'Pages', kind: 'go', to: '/app/jobs', title: 'Go to Jobs', keywords: 'queue background mail retry' });
  }
  return out;
}

// Commands whose title or keywords answer the query, best first. An empty query keeps the list order.
export function rankCommands(query, commands, limit = 50) {
  if (!query.trim()) return commands.slice(0, limit);
  return commands
    .map((c) => ({ c, s: Math.max(textScore(query, c.title), textScore(query, c.keywords) * 0.7) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.c);
}
