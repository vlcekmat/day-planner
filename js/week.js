// The week at a glance: per day, what's planned, how busy it is and what's at risk.
// Shared by the web app and the iPhone app. No screen code here.
import { S, save } from './store.js';
import * as U from './util.js';
import { freeGaps } from './planner.js';

const MIN = 60000;

/** Tasks that will miss their deadline with the current plans (late: already past it). */
export function deadlineRisks() {
  const today = U.todayKey(), now = Date.now(), out = [];
  for (const t of S.tasks) {
    if (t.done || t.habit || !t.due) continue;
    const dueAt = U.at(t.due, t.dueTime || S.settings.dayEnd);
    if (dueAt <= now) { out.push({ t, late: true, missing: t.remaining }); continue; }
    let planned = 0, known = true;
    for (let k = today; k <= t.due; k = U.addDays(k, 1)) {
      const p = S.days[k]?.plan;
      // only judge from plans made after the task last changed; older ones never had a chance to fit it
      if (!p || p.stale || (S.tasksAt && p.createdAt < S.tasksAt)) { known = false; break; }
      for (const b of p.blocks) if (b.type === 'task' && b.taskId === t.id && !b.done && b.end > now && b.end <= dueAt) planned += (b.end - b.start) / MIN;
    }
    if (!known) continue; // not all days up to the deadline are planned yet
    const missing = Math.round(t.remaining - planned);
    if (missing >= 1) out.push({ t, missing });
  }
  return out;
}

/** Give tasks that would miss their deadline top priority, and mark the plans from today on for replanning.
 *  Returns true if anything changed (then plan the days again, once). */
export function rushRisky() {
  let changed = false;
  for (const { t, late } of deadlineRisks()) if (!late && !t.rush) { t.rush = true; changed = true; }
  for (const t of S.tasks) if (t.rush && (t.done || !t.due || t.due < U.todayKey())) { delete t.rush; changed = true; }
  if (!changed) return false;
  for (const [k, d] of Object.entries(S.days)) if (k >= U.todayKey() && d.plan) d.plan.stale = true;
  save(); return true;
}

/**
 * Today and the coming days (at least a week). For a planned day: events, task minutes, free minutes,
 * tasks that didn't fit, whether a deadline is at risk that day, task names, and timeline bars
 * (l, w: percent of 6:00–24:00).
 */
export function weekDays(risks = deadlineRisks()) {
  const today = U.todayKey(), st = S.settings, n = Math.max(7, +st.planDays || 7);
  const H0 = 6, H1 = 24, pct = (k, t) => Math.max(0, Math.min(100, ((t - U.at(k, '00:00')) / 3600e3 - H0) / (H1 - H0) * 100));
  return Array.from({ length: n }, (_, i) => {
    const k = U.addDays(today, i), d = S.days[k], p = d?.plan;
    const events = (d?.events || []).filter(e => !e.allDay && e.kind !== 'move' && !e.skip).length;
    if (!p) return { k, i, planned: false, events };
    const sum = type => p.blocks.filter(b => b.type === type && !b.skip).reduce((a, b) => a + (b.end - b.start) / MIN, 0);
    let s0 = U.at(k, st.dayStart), e0 = U.at(k, st.dayEnd); if (e0 <= s0) e0 += 864e5;
    if (i === 0) s0 = Math.min(Math.max(s0, Date.now()), e0); // today: only what's left of it
    const free = freeGaps(s0, e0, p.blocks.filter(b => !b.skip && b.type !== 'break')).filter(g => g.end - g.start >= 10 * MIN).reduce((a, g) => a + (g.end - g.start) / MIN, 0);
    const bars = p.blocks.filter(b => !b.skip && ['event', 'travel', 'task', 'meal', 'fun', 'ready'].includes(b.type))
      .map(b => ({ type: b.type, fun: !!b.fun, l: pct(k, b.start), w: Math.max(0.6, pct(k, b.end) - pct(k, b.start)) }));
    return { k, i, planned: true, stale: !!p.stale, events, taskMin: Math.round(sum('task')), freeMin: Math.round(free),
      unplaced: (p.unplaced || []).length, deadline: risks.some(r => r.t.due === k),
      tasks: p.blocks.filter(b => b.type === 'task').map(b => b.title).filter((x, j, a) => a.indexOf(x) === j), bars };
  });
}
