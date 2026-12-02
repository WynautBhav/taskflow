import { GATE, MAX_DAYS, TRIALS, atLeastAsc, gateStatus, mulberry32, percentile, percentileAsc, seedFrom, simulateHowMany, simulateWhen } from '../src/services/forecast.js';

// Exact answer by dynamic programming, to check the simulation against something it did not produce:
// the chance that `remaining` tasks are done within k days is the chance that k random days add up to at least that many.
function exactWhen(samples, remaining, p) {
  let dist = Array(remaining + 1).fill(0); // dist[s] = P(finished s so far); index `remaining` absorbs "done"
  dist[0] = 1;
  for (let day = 1; day <= 500; day += 1) {
    const next = Array(remaining + 1).fill(0);
    dist.forEach((prob, s) => {
      for (const n of samples) next[Math.min(remaining, s + n)] += prob / samples.length;
    });
    dist = next;
    if (dist[remaining] >= p / 100 - 1e-12) return day;
  }
  return Infinity;
}

describe('mulberry32', () => {
  test('same seed gives the same sequence, a different seed does not', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    const c = mulberry32(8);
    const seqA = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(seqA);
    expect(Array.from({ length: 5 }, c)).not.toEqual(seqA);
  });

  test('stays in [0, 1) and is roughly uniform', () => {
    const rng = mulberry32(123);
    const buckets = Array(10).fill(0);
    for (let i = 0; i < 100000; i += 1) {
      const x = rng();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
      buckets[Math.floor(x * 10)] += 1;
    }
    buckets.forEach((n) => expect(Math.abs(n - 10000)).toBeLessThan(500));
  });

  test('seedFrom is stable and separates inputs', () => {
    expect(seedFrom('board-1')).toBe(seedFrom('board-1'));
    expect(seedFrom('board-1')).not.toBe(seedFrom('board-2'));
  });
});

describe('percentiles', () => {
  test('nearest rank: the smallest value that p% of the list does not exceed', () => {
    expect(percentileAsc([1, 2, 3, 4, 5], 50)).toBe(3);
    expect(percentileAsc([1, 2, 3, 4, 5], 85)).toBe(5);
    expect(percentileAsc([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 85)).toBe(9);
    expect(percentile([10, 1, 4, 2, 3], 50)).toBe(3);
    expect(percentile([], 85)).toBeNull();
  });

  test('"at least" reads from the other end, so more confidence means fewer tasks', () => {
    const list = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(atLeastAsc(list, 50)).toBe(6); // half of the trials reached 6 or more
    expect(atLeastAsc(list, 85)).toBe(2);
    expect(atLeastAsc(list, 95)).toBe(1);
  });
});

describe('simulateWhen', () => {
  test('a team that always finishes 2 a day needs exactly ceil(remaining / 2) days, at every confidence', () => {
    const r = simulateWhen({ samples: [2], remaining: 7, rng: mulberry32(1) });
    expect([r.p50, r.p85, r.p95]).toEqual([4, 4, 4]);
  });

  test('nothing left means zero days', () => {
    const r = simulateWhen({ samples: [1, 0, 2], remaining: 0, rng: mulberry32(1) });
    expect([r.p50, r.p85, r.p95]).toEqual([0, 0, 0]);
  });

  test('analytic check: a coin flip between 0 and 4 tasks a day, 4 tasks left, is a geometric wait', () => {
    // P(done within k days) = 1 - 0.5^k: 0.5, 0.75, 0.875, 0.9375, 0.969 -> p85 is 3 days, p95 is 5 days
    const r = simulateWhen({ samples: [0, 4], remaining: 4, rng: mulberry32(42) });
    expect(r.p85).toBe(3);
    expect(r.p95).toBe(5);
  });

  test.each([
    [[0, 1, 2, 0, 3, 1, 0, 2, 1, 4], 8],
    [[0, 0, 1, 0, 0, 2, 0, 1], 5],
    [[3, 0, 0, 1, 5, 0, 2], 20],
  ])('the 10,000-trial answer matches the exact distribution for %j with %i left', (samples, remaining) => {
    const r = simulateWhen({ samples, remaining, rng: mulberry32(2026) });
    for (const [key, p] of [['p50', 50], ['p85', 85], ['p95', 95]]) {
      // The simulation may land one day either side only when the exact probability is within sampling noise of p.
      expect(Math.abs(r[key] - exactWhen(samples, remaining, p))).toBeLessThanOrEqual(1);
    }
  });

  test('golden values for a fixed seed (a change here means the maths or the random stream changed)', () => {
    const samples = [0, 1, 2, 0, 3, 1, 0, 2, 1, 4, 0, 0, 2, 1];
    const r = simulateWhen({ samples, remaining: 8, rng: mulberry32(2026) });
    expect({ p50: r.p50, p85: r.p85, p95: r.p95, trials: r.trials }).toEqual({ p50: 7, p85: 10, p95: 12, trials: TRIALS });
    // the same numbers, worked out exactly rather than simulated
    expect([50, 85, 95].map((p) => exactWhen(samples, 8, p))).toEqual([7, 10, 12]);
  });

  test('is reproducible with the same seed and ordered p50 <= p85 <= p95', () => {
    const args = { samples: [0, 1, 3, 0, 2], remaining: 12 };
    const a = simulateWhen({ ...args, rng: mulberry32(9) });
    const b = simulateWhen({ ...args, rng: mulberry32(9) });
    expect([a.p50, a.p85, a.p95]).toEqual([b.p50, b.p85, b.p95]);
    expect(a.p50).toBeLessThanOrEqual(a.p85);
    expect(a.p85).toBeLessThanOrEqual(a.p95);
    expect(a.results).toHaveLength(TRIALS);
  });

  test('a very slow team is cut off at the day limit instead of looping for ever', () => {
    const r = simulateWhen({ samples: [0, 0, 0, 0, 1], remaining: 500000, trials: 20, rng: mulberry32(1) });
    expect(r.p95).toBe(MAX_DAYS);
  });

  test('rejects samples and counts that cannot be simulated', () => {
    expect(() => simulateWhen({ samples: [], remaining: 3 })).toThrow(RangeError);
    expect(() => simulateWhen({ samples: [0, 0], remaining: 3 })).toThrow(/at least one day/);
    expect(() => simulateWhen({ samples: [1, -1], remaining: 3 })).toThrow(RangeError);
    expect(() => simulateWhen({ samples: [1], remaining: 2.5 })).toThrow(RangeError);
    expect(() => simulateWhen({ samples: [1], remaining: -1 })).toThrow(RangeError);
  });
});

describe('simulateHowMany', () => {
  test('a constant 2 a day for 5 days is exactly 10 at every confidence', () => {
    const r = simulateHowMany({ samples: [2], days: 5, rng: mulberry32(1) });
    expect([r.p50, r.p85, r.p95]).toEqual([10, 10, 10]);
  });

  test('more confidence promises fewer tasks: p95 <= p85 <= p50', () => {
    const r = simulateHowMany({ samples: [0, 0, 1, 3, 5, 0, 2], days: 5, rng: mulberry32(5) });
    expect(r.p95).toBeLessThanOrEqual(r.p85);
    expect(r.p85).toBeLessThanOrEqual(r.p50);
  });

  test('golden values for a fixed seed; the exact distribution gives the same counts', () => {
    const samples = [0, 1, 2, 0, 3, 1, 0, 2, 1, 4, 0, 0, 2, 1];
    const r = simulateHowMany({ samples, days: 5, rng: mulberry32(2026) });
    expect({ p50: r.p50, p85: r.p85, p95: r.p95 }).toEqual({ p50: 6, p85: 3, p95: 2 });
    // exact: P(5 days add up to >= v), by convolving the daily distribution five times
    let dist = new Map([[0, 1]]);
    for (let i = 0; i < 5; i += 1) {
      const next = new Map();
      for (const [sum, pr] of dist) for (const n of samples) next.set(sum + n, (next.get(sum + n) ?? 0) + pr / samples.length);
      dist = next;
    }
    const exact = (p) => Math.max(...[...dist.keys()].filter((v) => [...dist].filter(([k]) => k >= v).reduce((a, [, pr]) => a + pr, 0) >= p / 100));
    expect([50, 85, 95].map(exact)).toEqual([6, 3, 2]);
  });

  test('rejects a bad day count', () => {
    expect(() => simulateHowMany({ samples: [1], days: 0 })).toThrow(RangeError);
    expect(() => simulateHowMany({ samples: [1], days: 1.5 })).toThrow(RangeError);
  });
});

describe('gateStatus', () => {
  test('needs 10 finished tasks and 5 distinct days with a finish', () => {
    expect(GATE).toEqual({ tasks: 10, days: 5 });
    expect(gateStatus([])).toMatchObject({ ok: false, have: 0, need: 10, days: 0, needDays: 5 });
    expect(gateStatus([10, 0, 0, 0, 0, 0])).toMatchObject({ ok: false, have: 10, days: 1 }); // enough tasks, one busy day
    expect(gateStatus([1, 1, 1, 1])).toMatchObject({ ok: false, have: 4, days: 4 });
    expect(gateStatus([2, 2, 2, 2, 2])).toMatchObject({ ok: true, have: 10, days: 5 });
    expect(gateStatus([1, 1, 1, 1, 1, 0, 0, 0, 0, 0])).toMatchObject({ ok: false, have: 5, days: 5 });
  });
});
