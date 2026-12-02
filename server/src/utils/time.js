// Day boundaries are computed in India Standard Time (UTC+05:30, no daylight saving), the
// timezone this app is used in, so "today" and the burndown days match what users see.
const IST_OFFSET_MS = 330 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

// The instant at which the IST calendar day containing `date` began.
export const istDayStart = (date = new Date()) => new Date(Math.floor((date.getTime() + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS);

// 'YYYY-MM-DD' of the IST calendar day containing `date`.
export const istDayKey = (date = new Date()) => new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
