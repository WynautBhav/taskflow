import { sendMail } from '../../services/mailer.js';

// Delivers one queued email. A throw here makes the queue retry with backoff.
export const mailWorker = (message) => sendMail(message);
