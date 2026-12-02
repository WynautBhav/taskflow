import { User } from '../../models/User.js';
import { standupFor } from '../../services/ai.js';
import { sendMail } from '../../services/mailer.js';
import { Board } from '../../models/Board.js';

// "Email me this standup": rebuilds the digest and mails it to the person who asked.
export async function digestWorker({ userId, boardId }) {
  const [user, board] = await Promise.all([User.findById(userId).select('name email'), Board.findById(boardId).select('name key members columns')]);
  if (!user || !board || !board.roleOf(userId)) return; // account or board is gone, or they left: nothing to send
  const digest = await standupFor(board);
  const line = (i) => `- ${i.key} ${i.title}${i.text ? ` (${i.text})` : ''}`;
  const part = (title, list) => `${title}\n${list.length ? list.map(line).join('\n') : '- nothing'}`;
  await sendMail({
    to: user.email,
    subject: `${board.name}: standup for the last 24 hours`,
    text: [`Hi ${user.name.split(' ')[0]}, here is what happened on ${board.name} (${digest.ai ? 'summarised by AI' : 'from the activity log'}).`, part('Done', digest.done), part('Doing', digest.doing), part('Blocked', digest.blocked)].join('\n\n'),
  });
}
