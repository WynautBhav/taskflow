// Monte Carlo forecasting from throughput samples. Pure: no database, no clock, no global random.
//
// A "sample" is how many tasks were finished on one calendar day (zeros included). Each trial replays
// the future by drawing random past days with replacement, so the forecast uses the team's real rhythm
// (slow days, bursts) instead of an average or a story-point estimate.
//
//   simulateWhen     "8 tasks are left: on which day will the last one be done?"
//   simulateHowMany  "How many tasks will be done in the next 5 days?"

export const TRIALS = 10000;
export const MAX_DAYS = 3650; // a trial that has not finished in ten years is cut off, never an endless loop
export const CONFIDENCE = { p50: 50, p85: 85, p95: 95 };

// Small, fast, seedable generator (public domain). Same seed, same sequence, so tests and cached
// results are reproducible.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A stable 32-bit seed from any string (FNV-1a), so one board always gets one forecast for one input.
export function seedFrom(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function checkSamples(samples) {
  if (!Array.isArray(samples) || samples.length === 0) throw new RangeError('samples must be a non-empty array');
  if (!samples.every((n) => Number.isFinite(n) && n >= 0)) throw new RangeError('samples must be numbers of at least 0');
  if (!samples.some((n) => n > 0)) throw new RangeError('samples must contain at least one day with finished work');
}

// "Done within this many days, at p% confidence": the smallest value that p% of the trials do not exceed.
// Nearest-rank percentile on an ascending list.
export function percentileAsc(sortedAsc, p) {
  if (!sortedAsc.length) return null;
  const rank = Math.ceil((p / 100) * sortedAsc.length);
  return sortedAsc[Math.min(sortedAsc.length, Math.max(1, rank)) - 1];
}

// "At least this many, at p% confidence": the largest value that p% of the trials reach or beat.
// More confidence means a smaller number, so p95 <= p85 <= p50.
export function atLeastAsc(sortedAsc, p) {
  if (!sortedAsc.length) return null;
  const rank = Math.ceil((p / 100) * sortedAsc.length);
  return sortedAsc[sortedAsc.length - Math.min(sortedAsc.length, Math.max(1, rank))];
}

const sortAsc = (list) => Float64Array.from(list).sort();
const pick = (list, rng) => list[Math.floor(rng() * list.length)];

// How many days until `remaining` tasks are finished? Returns the day counts at 50, 85 and 95 percent
// confidence ("85% of the time it was done within p85 days") and the full sorted trial results.
export function simulateWhen({ samples, remaining, trials = TRIALS, rng = Math.random }) {
  checkSamples(samples);
  if (!Number.isInteger(remaining) || remaining < 0) throw new RangeError('remaining must be a whole number of at least 0');
  const days = new Float64Array(trials);
  for (let t = 0; t < trials; t += 1) {
    let done = 0;
    let day = 0;
    while (done < remaining && day < MAX_DAYS) {
      done += pick(samples, rng);
      day += 1;
    }
    days[t] = day;
  }
  days.sort();
  return {
    p50: percentileAsc(days, CONFIDENCE.p50),
    p85: percentileAsc(days, CONFIDENCE.p85),
    p95: percentileAsc(days, CONFIDENCE.p95),
    trials,
    results: days,
  };
}

// How many tasks will be finished in `days` days? Confidence reads as "at least": p85 is the count
// that was reached or beaten in 85% of the trials.
export function simulateHowMany({ samples, days, trials = TRIALS, rng = Math.random }) {
  checkSamples(samples);
  if (!Number.isInteger(days) || days < 1) throw new RangeError('days must be a whole number of at least 1');
  const totals = new Float64Array(trials);
  for (let t = 0; t < trials; t += 1) {
    let done = 0;
    for (let d = 0; d < days; d += 1) done += pick(samples, rng);
    totals[t] = done;
  }
  totals.sort();
  return {
    p50: atLeastAsc(totals, CONFIDENCE.p50),
    p85: atLeastAsc(totals, CONFIDENCE.p85),
    p95: atLeastAsc(totals, CONFIDENCE.p95),
    trials,
    results: totals,
  };
}

// Nearest-rank percentile of an unsorted list of numbers (used for cycle times).
export function percentile(values, p) {
  if (!values.length) return null;
  return percentileAsc(sortAsc(values), p);
}

// The gate: a forecast from a handful of tasks would be a guess dressed as a number.
export const GATE = { tasks: 10, days: 5 };

// samples: per-day finished counts. have/days come from them: tasks finished and distinct days with a finish.
export function gateStatus(samples) {
  const have = samples.reduce((n, v) => n + v, 0);
  const days = samples.filter((v) => v > 0).length;
  return { ok: have >= GATE.tasks && days >= GATE.days, have, need: GATE.tasks, days, needDays: GATE.days };
}
