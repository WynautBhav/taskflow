import { User } from '../../src/models/User.js';
import { Board, DEFAULT_COLUMNS } from '../../src/models/Board.js';
import { Task } from '../../src/models/Task.js';
import { Comment } from '../../src/models/Comment.js';
import { Notification } from '../../src/models/Notification.js';
import { Activity } from '../../src/models/Activity.js';
import { DAY_MS, istDayStart } from '../../src/utils/time.js';

export const DEMO_PASSWORD = 'Demo@1234';

const hoursAgo = (h) => new Date(Date.now() - h * 3600 * 1000);
// A moment on the IST calendar day `d` days from today, at a wall-clock time in India.
const at = ([d, h, m = 0]) => new Date(istDayStart().getTime() + d * DAY_MS + (h * 60 + m) * 60 * 1000);
// Same, but never in the future (so "today" events do not land after the moment of seeding).
const pastAt = (t) => new Date(Math.min(at(t).getTime(), Date.now() - 30 * 60 * 1000));

// Tasks for a board: [title, column, priority, labels, assignees, due, created, done, extras]
// `due`, `created` and `done` are [daysFromToday, istHour, istMinute] or null; done may be 'today'.
function buildTasks(board, rows, people) {
  const col = (name) => board.columns.find((c) => c.name === name)._id;
  const perColumn = {};
  return rows.map(([title, column, priority, labels, who, due, created, done, extra = {}], i) => {
    perColumn[column] = (perColumn[column] ?? 0) + 1024;
    const createdAt = pastAt(created);
    return {
      board: board._id,
      column: col(column),
      order: perColumn[column],
      number: i + 1,
      title,
      description: extra.description ?? '',
      assignees: who.map((w) => people[w]._id),
      due: due ? at(due) : null,
      priority,
      labels,
      checklist: (extra.checklist ?? []).map(([text, isDone]) => ({ text, done: isDone })),
      createdBy: people[extra.by ?? 'aarav']._id,
      completedAt: done ? (done === 'today' ? hoursAgo(1.5) : pastAt(done)) : null,
      createdAt,
      updatedAt: done ? (done === 'today' ? hoursAgo(1.5) : pastAt(done)) : createdAt,
    };
  });
}

// Test fixture only (the app never seeds at runtime): a platform admin, five people, a college fest board with a realistic spread of
// tasks over the last three weeks, and a smaller placement portal board.
export async function seed({ quiet = false } = {}) {
  await Promise.all([User.deleteMany({}), Board.deleteMany({}), Task.deleteMany({}), Comment.deleteMany({}), Notification.deleteMany({}), Activity.deleteMany({})]);
  const hash = await User.hashPassword(DEMO_PASSWORD);
  const [admin, aarav, kabir, ishita, meera, rohan] = await User.create([
    { name: 'Admin TaskFlow', email: 'admin@taskflow.app', passwordHash: hash, role: 'admin', hue: 0, createdAt: at([-30, 10, 0]) },
    { name: 'Aarav Mehta', email: 'aarav@taskflow.app', passwordHash: hash, hue: 140, createdAt: at([-21, 10, 5]), lastActiveAt: hoursAgo(0.4) },
    { name: 'Kabir Singh', email: 'kabir@taskflow.app', passwordHash: hash, hue: 210, createdAt: at([-20, 11, 40]), lastActiveAt: hoursAgo(1.2) },
    { name: 'Ishita Rao', email: 'ishita@taskflow.app', passwordHash: hash, hue: 25, createdAt: at([-20, 15, 20]), lastActiveAt: hoursAgo(2.6) },
    { name: 'Meera Joshi', email: 'meera@taskflow.app', passwordHash: hash, hue: 330, createdAt: at([-19, 9, 35]), lastActiveAt: hoursAgo(5.3) },
    { name: 'Rohan Das', email: 'rohan@taskflow.app', passwordHash: hash, hue: 60, createdAt: at([-13, 16, 50]), lastActiveAt: hoursAgo(26) },
  ]);
  const people = { aarav, kabir, ishita, meera, rohan };

  // Board 1: Campus Fest App
  const fest = await Board.create({
    name: 'Campus Fest App',
    key: 'FEST',
    color: '#c6f432',
    owner: aarav._id,
    inviteCode: 'FEST26',
    members: [
      { user: aarav._id, role: 'owner', joinedAt: at([-19, 10, 0]) },
      { user: kabir._id, role: 'editor', joinedAt: at([-19, 10, 5]) },
      { user: ishita._id, role: 'editor', joinedAt: at([-19, 10, 12]) },
      { user: meera._id, role: 'editor', joinedAt: at([-18, 9, 30]) },
      { user: rohan._id, role: 'viewer', joinedAt: at([-12, 16, 45]) },
    ],
    // Work limits make the overloaded column visible in the demo.
    columns: DEFAULT_COLUMNS.map((c) => ({ ...c, wipLimit: { 'In progress': 4, Review: 3 }[c.name] ?? 0 })),
    nextNumber: 29,
    createdAt: at([-19, 10, 0]),
  });

  const festRows = [
    // Done (completedAt spread over the last 13 days so the burndown slopes down)
    ['Set up repo, CI and lint rules', 'Done', 'high', ['backend', 'ops'], ['kabir'], null, [-19, 10, 20], [-13, 16, 40], { description: 'Monorepo with GitHub Actions: lint and tests on every pull request.' }],
    ['Fest brand colours and logo kit', 'Done', 'medium', ['design'], ['ishita'], null, [-19, 11, 5], [-12, 18, 15], { by: 'ishita' }],
    ['Event list API with search and filters', 'Done', 'high', ['backend'], ['kabir'], null, [-18, 10, 45], [-10, 15, 20]],
    ['Home screen with event cards', 'Done', 'medium', ['frontend', 'design'], ['meera'], null, [-18, 14, 10], [-9, 17, 5]],
    ['Student login with college email', 'Done', 'high', ['backend'], ['aarav'], null, [-17, 9, 50], [-8, 11, 30]],
    ['Venue map illustration', 'Done', 'low', ['design'], ['ishita'], null, [-17, 15, 30], [-6, 13, 45], { by: 'ishita' }],
    ['Instagram teaser posts, week one', 'Done', 'medium', ['marketing'], ['meera'], null, [-16, 12, 10], [-5, 19, 10]],
    ['Event detail page with register button', 'Done', 'medium', ['frontend'], ['meera'], null, [-15, 10, 35], [-4, 16, 25]],
    ['Ticket types and pricing table', 'Done', 'medium', ['backend'], ['kabir'], null, [-15, 16, 0], [-3, 12, 10]],
    ['Staging server on Render', 'Done', 'medium', ['ops', 'backend'], ['aarav'], null, [-14, 11, 15], [-2, 18, 30]],
    ['Onboarding screens for first launch', 'Done', 'low', ['design', 'frontend'], ['ishita', 'meera'], null, [-14, 10, 50], [-1, 14, 50], { by: 'ishita' }],
    ['Fix login redirect on slow networks', 'Done', 'high', ['frontend'], ['kabir'], null, [-3, 17, 20], 'today', { by: 'kabir' }],
    // Review
    ['Razorpay test-mode checkout', 'Review', 'urgent', ['backend'], ['kabir'], [0, 18, 0], [-16, 11, 0], null, {
      description: 'Create the order on the server, open Razorpay checkout in test mode and confirm the payment with the webhook.',
      checklist: [['Create test API keys', true], ['Create order on the server', true], ['Verify webhook signature', true], ['Show a clear payment failed screen', false]],
    }],
    ['Design ticket QR flow', 'Review', 'high', ['design'], ['ishita'], [1, 12, 0], [-15, 10, 30], null, {
      description: 'From booking confirmation to a QR ticket that works offline at the gate.',
      checklist: [['Sketch scan flow', true], ['Handle invalid and used tickets', true], ['Offline fallback', false]],
      by: 'ishita',
    }],
    ['Sponsor logo wall', 'Review', 'medium', ['frontend', 'design'], ['meera'], [2, 17, 0], [-15, 15, 0], null],
    // In progress
    ['Push notification for event start', 'In progress', 'high', ['backend'], ['aarav'], [3, 17, 0], [-14, 10, 15], null, {
      description: 'Send a reminder 15 minutes before an event the student has saved.',
      checklist: [['Save device tokens', true], ['Schedule job per event', true], ['Send test push to a real phone', false], ['Respect quiet hours', false]],
    }],
    ['Volunteer shift roster', 'In progress', 'medium', ['ops'], ['ishita', 'meera'], [0, 21, 30], [-14, 13, 40], null, {
      description: 'Three shifts per day at every gate, with a backup volunteer for each.',
      checklist: [['Collect volunteer list', true], ['Assign gates', false], ['Share the roster in the volunteer group', false]],
      by: 'ishita',
    }],
    ['QR scanner screen for gate staff', 'In progress', 'urgent', ['frontend'], ['aarav', 'kabir'], [-1, 18, 0], [-14, 16, 10], null, { description: 'Full-screen camera view, green or red result in under a second.' }],
    ['Sponsor deck v2 with tiered packages', 'In progress', 'medium', ['marketing'], ['meera'], [-2, 12, 0], [-15, 11, 45], null, { by: 'meera' }],
    ['Cache event feed responses', 'In progress', 'low', ['backend'], ['kabir'], null, [-14, 12, 25], null],
    // To do
    ['Food stall booking form', 'To do', 'medium', ['frontend'], ['ishita'], [4, 17, 0], [-14, 15, 0], null],
    ['Parking and entry flow plan', 'To do', 'medium', ['ops'], ['aarav'], [5, 18, 0], [-14, 9, 40], null],
    ['Poster set for hostel notice boards', 'To do', 'medium', ['design', 'marketing'], ['ishita'], [-3, 17, 0], [-16, 12, 20], null, { by: 'meera' }],
    ['Email blast to alumni', 'To do', 'low', ['marketing'], ['meera'], [6, 11, 0], [-14, 10, 10], null, { by: 'meera' }],
    ['Refund policy page', 'To do', 'low', ['frontend'], ['kabir'], null, [-14, 14, 35], null, { by: 'kabir' }],
    ['Load test ticket booking', 'To do', 'high', ['backend', 'ops'], ['kabir'], [7, 18, 0], [-2, 11, 55], null, { by: 'ishita' }],
    // Backlog
    ['Live leaderboard for events', 'Backlog', 'low', ['frontend'], [], null, [-2, 16, 45], null],
    ['Sponsor thank-you video', 'Backlog', 'low', ['marketing'], [], null, [-1, 13, 5], null],
  ];
  const festTasks = await Task.create(buildTasks(fest, festRows, people));
  const byTitle = (t) => festTasks.find((x) => x.title === t);

  // Comments with @mentions
  const task13 = byTitle('Razorpay test-mode checkout');
  const task14 = byTitle('Design ticket QR flow');
  const task17 = byTitle('Volunteer shift roster');
  const task18 = byTitle('QR scanner screen for gate staff');
  const task19 = byTitle('Sponsor deck v2 with tiered packages');
  const comments = [
    [task13, aarav, hoursAgo(5.2), '@Kabir can we test a failed payment and a refund before Friday? The Razorpay test cards are in the shared doc.', [kabir]],
    [task13, kabir, hoursAgo(3.4), 'Failed payment works. Refund is next. @Aarav the webhook signature check is in review too.', [aarav]],
    [task14, ishita, at([-1, 16, 40]), '@Meera please keep a quiet zone around the QR code, scanners fail without one.', [meera]],
    [task18, kabir, at([-1, 19, 5]), '@Aarav the scanner works on Android. The iPhone camera permission still fails on first launch.', [aarav]],
    [task19, meera, at([-2, 15, 20]), '@Ishita can you send the final logo pack? I need it for slide 6.', [ishita]],
    [task17, ishita, at([-1, 11, 30]), 'Draft roster is ready. @Rohan can you check the gate timings?', [rohan]],
  ];
  await Comment.create(
    comments.map(([task, author, createdAt, body, mentions]) => ({
      task: task._id, board: fest._id, author: author._id, body, mentions: mentions.map((u) => u._id), createdAt, updatedAt: createdAt,
    })),
  );

  // Activity feed, spread over the last three weeks
  const ref = (t) => ({ _id: t._id, title: t.title, number: t.number });
  const act = (actor, verb, task, when, meta = {}) => ({ board: fest._id, actor: actor._id, verb, task: task ? ref(task) : null, meta, createdAt: when });
  const doneRows = festRows.filter((r) => r[1] === 'Done');
  await Activity.create([
    act(kabir, 'joined', null, at([-19, 10, 5])),
    act(ishita, 'joined', null, at([-19, 10, 12])),
    act(meera, 'joined', null, at([-18, 9, 30])),
    act(rohan, 'joined', null, at([-12, 16, 45])),
    act(aarav, 'created', task13, pastAt([-16, 11, 0]), { column: 'To do' }),
    act(aarav, 'created', task18, pastAt([-14, 16, 10]), { column: 'To do' }),
    act(kabir, 'created', byTitle('Refund policy page'), pastAt([-14, 14, 35]), { column: 'To do' }),
    act(ishita, 'created', byTitle('Load test ticket booking'), pastAt([-2, 11, 55]), { column: 'To do' }),
    act(aarav, 'created', byTitle('Sponsor thank-you video'), pastAt([-1, 13, 5]), { column: 'Backlog' }),
    ...doneRows.map((r) => {
      const task = byTitle(r[0]);
      return act(people[r[4][0]], 'completed', task, task.completedAt, { from: 'Review', to: 'Done' });
    }),
    act(aarav, 'moved', byTitle('QR scanner screen for gate staff'), at([-4, 10, 0]), { from: 'To do', to: 'In progress' }),
    act(aarav, 'moved', byTitle('Push notification for event start'), at([-3, 10, 30]), { from: 'To do', to: 'In progress' }),
    act(kabir, 'moved', task13, at([-1, 15, 10]), { from: 'In progress', to: 'Review' }),
    act(meera, 'moved', byTitle('Sponsor logo wall'), at([-1, 18, 20]), { from: 'In progress', to: 'Review' }),
    act(ishita, 'moved', task14, hoursAgo(6), { from: 'In progress', to: 'Review' }),
    act(aarav, 'assigned', byTitle('Cache event feed responses'), at([-4, 12, 40]), { users: ['Kabir Singh'] }),
    act(ishita, 'assigned', byTitle('Load test ticket booking'), at([-2, 12, 0]), { users: ['Kabir Singh'] }),
    ...comments.map(([task, author, when]) => act(author, 'commented', task, when)),
  ]);

  // Notifications (Kabir has six, some unread; a few for others so every login has something)
  const note = (user, type, task, actor, when, read) => ({ user: user._id, type, task: task._id, board: fest._id, actor: actor?._id ?? null, read, createdAt: when, updatedAt: when });
  await Notification.create([
    note(kabir, 'assigned', task13, aarav, pastAt([-16, 11, 10]), true),
    note(kabir, 'assigned', byTitle('Cache event feed responses'), aarav, at([-4, 12, 40]), true),
    note(kabir, 'assigned', byTitle('Load test ticket booking'), ishita, at([-2, 12, 5]), false),
    note(kabir, 'mentioned', task13, aarav, hoursAgo(5.2), false),
    note(kabir, 'due_soon', task13, null, hoursAgo(2.1), false),
    note(kabir, 'overdue', task18, null, pastAt([0, 9, 0]), false),
    note(aarav, 'mentioned', task13, kabir, hoursAgo(3.4), false),
    note(aarav, 'mentioned', task18, kabir, at([-1, 19, 5]), true),
    note(ishita, 'mentioned', task19, meera, at([-2, 15, 20]), true),
  ]);

  // Board 2: Placement Portal
  const portal = await Board.create({
    name: 'Placement Portal',
    key: 'PLC',
    color: '#7c5cff',
    owner: ishita._id,
    inviteCode: 'PLACE6',
    members: [
      { user: ishita._id, role: 'owner', joinedAt: at([-15, 10, 0]) },
      { user: aarav._id, role: 'editor', joinedAt: at([-15, 10, 30]) },
      { user: meera._id, role: 'editor', joinedAt: at([-14, 12, 10]) },
    ],
    columns: DEFAULT_COLUMNS,
    nextNumber: 13,
    createdAt: at([-15, 10, 0]),
  });
  const portalRows = [
    ['Company profile page', 'Done', 'medium', ['frontend'], ['aarav'], null, [-15, 10, 0], [-8, 17, 30]],
    ['Resume upload with PDF check', 'Done', 'high', ['backend', 'frontend'], ['meera'], null, [-14, 11, 20], [-6, 16, 10]],
    ['Recruiter login', 'Done', 'medium', ['backend'], ['ishita'], null, [-14, 12, 0], [-5, 12, 45], { by: 'ishita' }],
    ['Eligibility filter by CGPA and branch', 'In progress', 'high', ['backend'], ['aarav'], [2, 17, 0], [-6, 10, 20], null, { by: 'ishita' }],
    ['Interview slot booking', 'In progress', 'high', ['backend', 'frontend'], ['ishita', 'meera'], [4, 18, 0], [-5, 14, 15], null, {
      description: 'Recruiters publish slots, students pick one, both get a calendar invite.',
      checklist: [['Slot model and API', true], ['Student booking screen', false], ['Calendar invite email', false]],
      by: 'ishita',
    }],
    ['Shortlist export to Excel', 'Review', 'medium', ['backend'], ['meera'], [1, 16, 0], [-4, 11, 30], null, { by: 'ishita' }],
    ['Offer letter tracker', 'To do', 'medium', ['frontend'], ['ishita'], [6, 17, 0], [-3, 10, 45], null, { by: 'ishita' }],
    ['Placement stats dashboard', 'To do', 'medium', ['frontend', 'design'], ['aarav'], [9, 12, 0], [-3, 15, 10], null, { by: 'ishita' }],
    ['Email alerts for new drives', 'To do', 'low', ['backend', 'ops'], ['meera'], null, [-2, 12, 25], null, { by: 'ishita' }],
    ['Student profile completeness bar', 'To do', 'low', ['frontend', 'design'], ['ishita'], null, [-2, 17, 5], null, { by: 'ishita' }],
    ['Fix mobile layout of drive list', 'To do', 'high', ['frontend'], ['aarav'], [-1, 17, 0], [-4, 16, 40], null, { by: 'ishita' }],
    ['Write user guide for the placement office', 'Backlog', 'low', ['ops', 'marketing'], [], null, [-1, 11, 15], null, { by: 'ishita' }],
  ];
  const portalTasks = await Task.create(buildTasks(portal, portalRows, people));
  await Activity.create(
    portalTasks
      .filter((t) => t.completedAt)
      .map((t) => ({ board: portal._id, actor: t.assignees[0], verb: 'completed', task: ref(t), meta: { from: 'Review', to: 'Done' }, createdAt: t.completedAt })),
  );

  if (!quiet) console.log(`Seeded: ${await User.countDocuments()} users, ${await Board.countDocuments()} boards, ${await Task.countDocuments()} tasks`);
  return { admin, aarav, kabir, ishita, meera, rohan, fest, portal, festTasks, portalTasks };
}
