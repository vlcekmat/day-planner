// Pure scheduling logic (no DOM, no network) – testable in node.
export const MIN = 60000;
const FIVE = 5 * MIN;
const up5 = t => Math.ceil(t / FIVE) * FIVE;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function freeGaps(start, end, busy) {
  const gaps = [];
  let cur = start;
  for (const b of [...busy].sort((a, b) => a.start - b.start)) {
    if (b.end <= cur) continue;
    if (b.start >= end) break;
    if (b.start > cur) gaps.push({ start: cur, end: Math.min(b.start, end) });
    cur = Math.max(cur, b.end);
  }
  if (cur < end) gaps.push({ start: cur, end });
  return gaps;
}

/**
 * @param o.planStart, o.dayEnd  ms
 * @param o.busy     [{start,end,mealsOk?,tasksOk?}] fixed blocks (events, travel); flags allow meals/tasks during them
 * @param o.meals    [{key,name,winStart,winEnd,pref,dur}] (dur in ms)
 * @param o.tasks    [{id,title,remaining(ms),prio,order,first,splittable, where?, needs?}]
 * @param o.zones    [{start,end,place}] where you are over the day ('home', a place key, 'travel', '?'); optional
 * @param o.carried  Set of things you have with you away from home
 */
export function splitByZones(gs, zones) {
  if (!zones?.length) return gs;
  const out = [];
  for (const g of gs) for (const z of zones) {
    const s = up5(Math.max(g.start, z.start)), e = Math.min(g.end, z.end);
    if (e - s >= 5 * MIN) out.push({ start: s, end: e, place: z.place });
  }
  return out;
}
export const canDoAt = (t, place, carried = new Set()) => place === undefined || (
  (!t.where || t.where === 'any' || t.where === place) &&
  (t.needs || []).every(n => place === 'home' || carried.has(n)));

export function schedule({ planStart, dayEnd, busy, meals = [], tasks = [], breakMin = 5, minChunk = 20, zones = null, carried = new Set() }) {
  const occupied = busy.map(b => ({ start: b.start, end: b.end, mealsOk: !!b.mealsOk, tasksOk: !!b.tasksOk, okTasks: b.okTasks || [] }));
  const blocks = [], warnings = [], unplaced = [];
  const gaps = (kind = 'task', id) => freeGaps(planStart, dayEnd, occupied.filter(b => !(kind === 'meal' ? b.mealsOk : b.tasksOk || b.okTasks?.includes(id))))
    .map(g => ({ start: up5(g.start), end: g.end }))
    .filter(g => g.end - g.start >= 5 * MIN);

  // 1) meals: closest to preferred time inside their window
  for (const m of meals) {
    const ws = Math.max(m.winStart, planStart);
    let best = null;
    for (const g of gaps('meal')) {
      const s0 = Math.max(g.start, ws), e0 = Math.min(g.end, m.winEnd);
      const len = Math.min(m.dur, e0 - s0);
      if (len < Math.min(m.dur, 15 * MIN)) continue;
      const s = up5(clamp(m.pref, s0, e0 - len)) > e0 - len ? s0 : up5(clamp(m.pref, s0, e0 - len));
      const score = Math.abs(s - m.pref) + (m.dur - len) * 10;
      if (!best || score < best.score) best = { s, len, score };
    }
    if (!best) { warnings.push(`No free time for ${m.name.toLowerCase()} in its window`); continue; }
    const b = { type: 'meal', meal: m.key, title: m.name, start: best.s, end: best.s + best.len };
    blocks.push(b); occupied.push(b);
  }

  // 2) tasks: priority order, earliest gap that fits whole, else split across gaps
  const queue = [...tasks].sort((a, b) => (b.first ? 1 : 0) - (a.first ? 1 : 0) || b.prio - a.prio || a.order - b.order);
  const brk = breakMin * MIN;
  const place = (t, start, len, part) => {
    const b = { type: 'task', taskId: t.id, title: t.title, start, end: start + len, part };
    blocks.push(b); occupied.push({ start, end: start + len + brk });
  };
  const splitPlan = (t, gs) => {
    const chunks = [];
    let rem = t.remaining;
    for (const g of gs) {
      if (rem <= 0) break;
      const len = Math.min(rem, g.end - g.start);
      if (len < minChunk * MIN) continue;
      // avoid leaving a tiny tail
      const take = rem - len > 0 && rem - len < minChunk * MIN ? len - (minChunk * MIN - (rem - len)) : len;
      if (take < minChunk * MIN) continue;
      chunks.push([g.start, take]);
      rem -= take;
    }
    return { chunks, rem };
  };
  for (const t of queue) {
    const gs = splitByZones(gaps('task', t.id), zones)
      .map(g => ({ ...g, start: Math.max(g.start, t.winStart ?? -Infinity), end: Math.min(g.end, t.winEnd ?? Infinity) })).filter(g => g.end - g.start >= 5 * 60e3).filter(g => canDoAt(t, g.place, carried));
    if (!gs.length) { unplaced.push({ id: t.id, title: t.title, min: t.remaining / MIN, nowhere: true }); continue; }
    const whole = gs.find(g => g.end - g.start >= t.remaining);
    const split = t.splittable ? splitPlan(t, gs) : null;
    // important tasks: start early in chunks rather than wait hours for one long gap
    const preferSplit = split && split.rem <= 0 && t.prio > 0 && whole && split.chunks[0][0] < whole.start - 2 * 3600e3;
    if (whole && !preferSplit) { place(t, whole.start, t.remaining); continue; }
    if (!split) { unplaced.push({ id: t.id, title: t.title, min: t.remaining / MIN }); continue; }
    split.chunks.forEach(([st, len], i) => place(t, st, len, i + 1));
    if (split.rem > 0) unplaced.push({ id: t.id, title: t.title, min: split.rem / MIN, partial: split.chunks.length > 0 });
  }
  blocks.sort((a, b) => a.start - b.start);
  return { blocks, warnings, unplaced };
}
