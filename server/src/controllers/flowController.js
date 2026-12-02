import { cache, boardKey } from '../services/cache.js';
import { DAY_MS, istDayKey, istDayStart } from '../utils/time.js';
import * as flow from '../services/flow.js';
import { gateStatus, mulberry32, seedFrom, simulateHowMany, simulateWhen, TRIALS } from '../services/forecast.js';

const TTL = 60; // seconds; every task, column or member write also clears `board:<id>:`
const flowKey = (board, name) => `${boardKey(board._id)}flow:${name}`;

// Answers from the cache when it can and says which, like the dashboard does.
async function cached(req, res, name, loader) {
  const { value, hit } = await cache.wrap(flowKey(req.board, name), TTL, loader);
  return res.set('X-Cache', hit ? 'HIT' : 'MISS').json(value);
}

// The raw ledger, oldest first. Replay uses it to show exactly where every card was.
const MAX_ROWS = 20000;
export async function transitions(req, res) {
  const { from, to } = req.query;
  const rows = await flow.loadLedger(req.board._id, { from, to, limit: MAX_ROWS + 1 });
  const truncated = rows.length > MAX_ROWS;
  res.json({ transitions: truncated ? rows.slice(0, MAX_ROWS) : rows, truncated });
}

export const cfd = (req, res) =>
  cached(req, res, `cfd:${req.query.days}`, () => flow.cumulativeFlow(req.board, { days: req.query.days }));

async function load(board) {
  const [rows, tasks] = await Promise.all([flow.loadLedger(board._id), flow.loadTasks(board._id)]);
  return { rows, tasks, rowsByTask: flow.groupByTask(rows), intakeId: flow.intakeColumnId(board), doneIds: flow.doneColumnIds(board) };
}

export const cycleTime = (req, res) =>
  cached(req, res, 'cycle', async () => {
    const m = await load(req.board);
    const { points, unmeasured } = flow.cycleTimes(m);
    return { points, ...flow.cycleSummary(points), measured: points.length, unmeasured };
  });

export const aging = (req, res) =>
  cached(req, res, 'aging', async () => {
    const m = await load(req.board);
    const { points } = flow.cycleTimes(m);
    const enough = points.length >= flow.MIN_SLE_SAMPLES;
    const { p50, p85 } = flow.cycleSummary(points);
    return { aging: flow.wipAges({ ...m, now: new Date() }), sle: enough ? p85 : null, p50: enough ? p50 : null, measured: points.length, needForSle: flow.MIN_SLE_SAMPLES };
  });

const dateAfter = (days, now) => istDayKey(new Date(istDayStart(now).getTime() + days * DAY_MS));

// Thrown inside the cache loader when there is too little history, so nothing is cached for it.
class NotEnoughData extends Error {
  constructor(gate) {
    super('not enough finished tasks');
    this.gate = gate;
  }
}

export async function forecast(req, res) {
  const { remaining, days } = req.query;
  const name = remaining !== undefined ? `forecast:when:${remaining}` : `forecast:howmany:${days}`;
  try {
    const { value, hit } = await cache.wrap(flowKey(req.board, name), TTL, async () => {
      const now = new Date();
      const { rows, doneIds } = await load(req.board);
      const samples = flow.dailyThroughput({ rows, doneIds, now });
      const gate = gateStatus(samples);
      if (!gate.ok) throw new NotEnoughData(gate);
      // Seeded from the board, the question and the data, so the same question always gets the same answer.
      const rng = mulberry32(seedFrom(`${req.board._id}:${name}:${samples.join(',')}`));
      const basis = { sampleDays: samples.length, finished: gate.have, perDay: Math.round((gate.have / samples.length) * 100) / 100, trials: TRIALS };
      if (remaining !== undefined) {
        const r = simulateWhen({ samples, remaining, rng });
        return {
          mode: 'when',
          remaining,
          days: { p50: r.p50, p85: r.p85, p95: r.p95 },
          p50: dateAfter(r.p50, now),
          p85: dateAfter(r.p85, now),
          p95: dateAfter(r.p95, now),
          basis,
        };
      }
      const r = simulateHowMany({ samples, days, rng });
      return { mode: 'howMany', days, p50: r.p50, p85: r.p85, p95: r.p95, basis };
    });
    return res.set('X-Cache', hit ? 'HIT' : 'MISS').json(value);
  } catch (err) {
    if (!(err instanceof NotEnoughData)) throw err;
    const g = err.gate;
    return res.status(422).json({
      message: `Forecast unlocks after ${g.need} finished tasks across ${g.needDays} days`,
      have: g.have,
      need: g.need,
      days: g.days,
      needDays: g.needDays,
    });
  }
}
