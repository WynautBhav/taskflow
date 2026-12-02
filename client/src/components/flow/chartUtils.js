import { useSyncExternalStore } from 'react';

// Non-component helpers shared by the flow charts: tick style, motion preference, date and number wording.
export const AXIS = { fontSize: 12, fill: 'var(--muted)' };
export const AXIS_LINE = { stroke: 'var(--line-strong)' };

const reduced = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
const subscribe = (fn) => {
  reduced?.addEventListener('change', fn);
  return () => reduced?.removeEventListener('change', fn);
};
// Charts draw in once, quickly; with reduced motion they appear at once.
export function useChartMotion() {
  const off = useSyncExternalStore(subscribe, () => reduced?.matches ?? false, () => false);
  return { isAnimationActive: !off, animationDuration: 320, animationEasing: 'ease-out' };
}

const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const longDayFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
// 'YYYY-MM-DD' (an IST calendar day from the server) as a local date, without a timezone shift.
export const parseDay = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const shortDate = (s) => dayFmt.format(parseDay(s));
export const longDate = (s) => longDayFmt.format(parseDay(s));
export const shortStamp = (ms) => dayFmt.format(new Date(ms));
export const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
export const dayCount = (n) => (Number.isInteger(n) ? n : n.toFixed(1)) + 'd';

// How a task's age compares with how long finished tasks took: calm below the median, amber past it,
// red once it is older than 85% of the tasks that finished (the board's service level).
export function agingTone(age, sle, p50) {
  if (sle == null) return 'calm';
  if (age >= sle) return 'late';
  if (p50 != null && age >= p50) return 'watch';
  return 'calm';
}

export const ageLabel = (age) => (age < 1 ? '<1d' : Math.floor(age) + 'd');
