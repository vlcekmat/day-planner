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
/** Items are where they're kept (home unless set otherwise), or with you if you took them along. */
export const canDoAt = (t, place, carried = new Set(), thingAt = {}) => place === undefined || (
  (!t.where || t.where === 'any' || t.where === place) &&
  (t.needs || []).every(n => (thingAt[n] || ['home']).includes(place) || carried.has(n)));

/** Light / normal / hard: set on the task, or guessed from its length. Fun things count as light. */
export const effortOf = t => t.fun ? 'light' : t.effort || (t.remaining >= 90 * MIN ? 'hard' : t.remaining <= 15 * MIN ? 'light' : 'normal');

/**
 * Keep demanding tasks apart: after a hard one, pull the next lighter task (same priority, within the
 * next few) forward. Order otherwise stays priority first, then your order.
 */
export function balance(queue) {
  const pool = [...queue], out = [];
  let prevHard = false;
  while (pool.length) {
    let i = 0;
    if (prevHard) {
      const j = pool.findIndex((x, k) => k < 4 && x.prio === pool[0].prio && !!x.first === !!pool[0].first && effortOf(x) !== 'hard');
      if (j > 0) i = j;
    }
    const [x] = pool.splice(i, 1);
    out.push(x); prevHard = effortOf(x) === 'hard';
  }
  return out;
}

export function schedule({ planStart, dayEnd, busy, meals = [], tasks = [], breakMin = 5, minChunk = 20, zones = null, carried = new Set(), thingAt = {},
  focusMin = 30, pauseMin = 5, recoverMin = 15 }) {
  const occupied = busy.map(b => ({ start: b.start, end: b.end, mealsOk: !!b.mealsOk, tasksOk: !!b.tasksOk, okTasks: b.okTasks || [] }));
  const blocks = [], warnings = [], unplaced = [];
  const gaps = (kind = 'task', id) => freeGaps(planStart, dayEnd, occupied.filter(b => !(kind === 'meal' ? b.mealsOk : b.tasksOk || b.okTasks?.includes(id))))
    .map(g => ({ start: up5(g.start), end: g.end }))
    .filter(g => g.end - g.start >= 5 * MIN);

  // 1) meals: closest to preferred time inside their window
  for (const m of meals) {
    const ws = Math.max(m.winStart, planStart);
    let best = null;
    // a place you must eat at, and things you need for it (e.g. lunch box): only where that works
    let gs = gaps('meal');
    if (m.must || m.needs?.length) gs = splitByZones(gs, zones).filter(g => canDoAt({ where: m.must ? m.where : undefined, needs: m.needs }, g.place, carried, thingAt));
    else if (m.where) gs = splitByZones(gs, zones);
    for (const g of gs) {
      const s0 = Math.max(g.start, ws), e0 = Math.min(g.end, m.winEnd);
      const len = Math.min(m.dur, e0 - s0);
      if (len < Math.min(m.dur, 15 * MIN)) continue;
      const s = up5(clamp(m.pref, s0, e0 - len)) > e0 - len ? s0 : up5(clamp(m.pref, s0, e0 - len));
      const score = Math.abs(s - m.pref) + (m.dur - len) * 10 + (m.where && g.place !== undefined && g.place !== m.where ? 60 * MIN : 0); // preferred place
      if (!best || score < best.score) best = { s, len, score };
    }
    if (!best) { warnings.push(m.must || m.needs?.length ? `No time for ${m.name.toLowerCase()} where you can have it` : `No free time for ${m.name.toLowerCase()} in its window`); continue; }
    const b = { type: 'meal', meal: m.key, title: m.name, start: best.s, end: best.s + best.len };
    blocks.push(b); occupied.push(b);
  }

  // 2) tasks: priority order, earliest gap that fits whole, else split across gaps
  // tasks with a "done by" time go first among equals, so they aren't squeezed out
  const by = t => Math.min(Number.isFinite(t.winEnd) ? t.winEnd : 9e15, Number.isFinite(t.dueAt) ? t.dueAt : 9e15);
  const queue = balance([...tasks].sort((a, b) => (b.first ? 1 : 0) - (a.first ? 1 : 0) || b.prio - a.prio || by(a) - by(b) || a.order - b.order));
  const brk = breakMin * MIN, focus = Math.max(10, focusMin) * MIN, pause = Math.max(0, pauseMin) * MIN;
  // long tasks get short breaks inside: work time -> time on the clock, and back
  const pieces = (t, work) => t.fun || !pause || work <= focus ? 1 : Math.ceil(work / focus);
  const wall = (t, work) => work + (pieces(t, work) - 1) * pause;
  const workIn = (t, span) => { let w = Math.floor(span / (5 * MIN)) * 5 * MIN; while (w > 0 && wall(t, w) > span) w -= 5 * MIN; return w; };
  const partNo = {};
  const place = (t, start, work, part) => {
    const n = pieces(t, work);
    let at = start, left = work;
    for (let i = 0; i < n; i++) {
      const len = i === n - 1 ? left : Math.round(work / n / (5 * MIN)) * 5 * MIN;
      const p = n > 1 || part ? (partNo[t.id] = (partNo[t.id] || 0) + 1) : undefined;
      blocks.push({ type: 'task', taskId: t.id, title: t.title, start: at, end: at + len, part: p, ...(t.fun ? { fun: true } : {}) });
      at += len; left -= len;
      if (i < n - 1) { blocks.push({ type: 'break', title: 'Break', start: at, end: at + pause, inTask: t.id }); at += pause; }
    }
    // a longer breather after something demanding
    const after = effortOf(t) === 'hard' ? Math.max(brk, recoverMin * MIN) : work < 10 * MIN ? 0 : brk; // quick ones need no break
    occupied.push({ start, end: at + after });
    if (effortOf(t) === 'hard') hardEnds.push(at);
  };
  const hardEnds = [];
  // a task waiting for another one goes right after it in the queue, and can only start once it's done
  for (const t of [...queue]) {
    const refs = t.follows?.length ? t.follows : t.beforeTasks;
    if (!refs?.length) continue;
    queue.splice(queue.indexOf(t), 1);
    const last = Math.max(...refs.map(id => queue.findIndex(x => x.id === id)));
    queue.splice(last + 1, 0, t);
  }
  for (const t of [...queue]) {
    if (t.afterRef?.tasks) { // after any task of a category: go after them in the queue
      queue.splice(queue.indexOf(t), 1);
      const last = Math.max(-1, ...t.afterRef.tasks.map(id => queue.findIndex(x => x.id === id)));
      queue.splice(last + 1, 0, t); continue;
    }
    const pre = t.afterTask || t.withTask || t.afterRef?.task;
    if (!pre) continue;
    const i = queue.indexOf(t), j = queue.findIndex(x => x.id === pre);
    if (j > i) { queue.splice(i, 1); queue.splice(queue.findIndex(x => x.id === pre) + 1, 0, t); }
  }
  const splitPlan = (t, gs) => {
    const chunks = [];
    let rem = t.remaining;
    for (const g of gs) {
      if (rem <= 0) break;
      const len = Math.min(rem, workIn(t, g.end - g.start));
      const mc = (t.minChunk ?? minChunk) * MIN; // smallest piece that makes sense for this task
      if (len < mc) continue;
      // avoid leaving a tail that's too small to do
      const take = rem - len > 0 && rem - len < mc ? len - (mc - (rem - len)) : len;
      if (take < mc) continue;
      if (wall(t, take) > g.end - g.start) continue;
      chunks.push([g.start, take]);
      rem -= take;
    }
    return { chunks, rem };
  };
  const companionUsed = {};
  for (const t of queue) {
    // can be done alongside another task (e.g. a podcast while cleaning): overlap with it if it fits
    if (t.withTask) {
      const host = blocks.filter(b => b.taskId === t.withTask && b.type === 'task').sort((a, b) => a.start - b.start);
      const spans = host.map(b => ({ start: Math.max(b.start, companionUsed[b.start] || b.start, t.winStart ?? -Infinity), end: Math.min(b.end, t.winEnd ?? Infinity), key: b.start }))
        .filter(sp => sp.end > sp.start);
      if (spans.reduce((a, sp) => a + sp.end - sp.start, 0) >= t.remaining) {
        let left = t.remaining, n = 0;
        const parts = [];
        for (const sp of spans) {
          if (left <= 0) break;
          const len = Math.min(left, sp.end - sp.start);
          parts.push({ type: 'task', taskId: t.id, title: t.title, start: sp.start, end: sp.start + len, during: host[0].title, alongside: true });
          companionUsed[sp.key] = sp.start + len; left -= len;
        }
        if (parts.length > 1) parts.forEach(p => { p.part = ++n; });
        blocks.push(...parts);
        continue;
      }
    }
    let from = t.winStart ?? -Infinity;
    // habits around a meal or right before a task
    if (t.afterMeal || t.beforeMeal || t.beforeTasks?.length) {
      const ref = t.afterMeal ? blocks.filter(b => b.meal === t.afterMeal) : t.beforeMeal ? blocks.filter(b => b.meal === t.beforeMeal)
        : blocks.filter(b => b.type === 'task' && t.beforeTasks.includes(String(b.taskId).split('#')[0]));
      if (!ref.length) continue; // not happening today
      if (t.afterMeal) { from = Math.max(from, Math.min(...ref.map(b => b.end))); t.winEnd = Math.min(t.winEnd ?? Infinity, from + 90 * MIN); }
      else { const s0 = Math.min(...ref.map(b => b.start)); t.winEnd = Math.min(t.winEnd ?? Infinity, s0); from = Math.max(from, s0 - 90 * MIN); }
    }
    if (t.follows?.length) {
      // right after the first of those tasks that got planned
      const ends = t.follows.map(id => blocks.filter(b => String(b.taskId).split('#')[0] === id && b.type === 'task')).filter(x => x.length).map(x => Math.max(...x.map(b => b.end)));
      if (!ends.length) continue; // none of those tasks today: skip quietly
      // the first one with room soon after it (else try after the next one)
      const fits = e => splitByZones(gaps('task', t.id), zones).some(g => canDoAt(t, g.place, carried, thingAt)
        && Math.min(g.end, e + 90 * MIN, t.winEnd ?? Infinity) - Math.max(g.start, e, from) >= wall(t, t.remaining));
      const e = ends.sort((a, b) => a - b).find(fits);
      if (e === undefined) { unplaced.push({ id: t.id, title: t.title, min: t.remaining / MIN }); continue; }
      from = Math.max(from, e);
      t.winEnd = Math.min(t.winEnd ?? Infinity, e + 90 * MIN);
    }
    if (t.afterTask) {
      const pre = blocks.filter(b => b.taskId === t.afterTask);
      if (!pre.length || unplaced.some(u => u.id === t.afterTask)) { unplaced.push({ id: t.id, title: t.title, min: t.remaining / MIN, waitingFor: t.afterTask }); continue; }
      from = Math.max(from, ...pre.map(b => b.end));
    }
    // after a certain task, habit or meal: required, or tried first when preferred
    if (t.afterRef) {
      const ofTask = id => blocks.filter(b => b.type === 'task' && String(b.taskId).split('#')[0] === id);
      const ref = t.afterRef.meal ? blocks.filter(b => b.meal === t.afterRef.meal) : t.afterRef.tasks ? t.afterRef.tasks.flatMap(ofTask) : ofTask(t.afterRef.task);
      if (ref.length) {
        // after the whole task; for a category, after the first such task that ends
        const e = t.afterRef.tasks ? Math.min(...t.afterRef.tasks.map(ofTask).filter(x => x.length).map(x => Math.max(...x.map(b => b.end)))) : Math.max(...ref.map(b => b.end));
        if (t.afterRef.must) from = Math.max(from, e); else t.softFrom = e;
      } else if (t.afterRef.at) {
        if (t.afterRef.must) from = Math.max(from, t.afterRef.at); else t.softFrom = t.afterRef.at;
      } else if (t.afterRef.must && t.afterRef.tasks) { unplaced.push({ id: t.id, title: t.title, min: t.remaining / MIN, nowhere: true }); continue;
      } else if (t.afterRef.must && t.afterRef.task) { unplaced.push({ id: t.id, title: t.title, min: t.remaining / MIN, waitingFor: t.afterRef.task, sameDay: true }); continue; }
    }
    let gs = splitByZones(gaps('task', t.id), zones)
      .map(g => ({ ...g, start: Math.max(g.start, from), end: Math.min(g.end, t.winEnd ?? Infinity) })).filter(g => g.end - g.start >= 5 * 60e3).filter(g => canDoAt(t, g.place, carried, thingAt));
    if (t.softFrom) {
      const later = gs.map(g => ({ ...g, start: up5(Math.max(g.start, t.softFrom)) })).filter(g => g.end - g.start >= wall(t, t.remaining));
      if (later.length) gs = later;
    }
    if (!gs.length) { unplaced.push({ id: t.id, title: t.title, min: t.remaining / MIN, nowhere: true }); continue; }
    // two demanding tasks shouldn't follow each other closely: try to keep 45 min after the last one
    const rested = effortOf(t) !== 'hard' ? null : gs.map(g => {
      const e = hardEnds.filter(x => x <= g.start + 45 * MIN && x + 45 * MIN > g.start).sort((a, b) => b - a)[0];
      return e ? { ...g, start: up5(e + 45 * MIN) } : g;
    }).find(g => g.end - g.start >= wall(t, t.remaining));
    if (t.late) { // before bed: as late as it fits
      const g = [...gs].reverse().find(g => g.end - g.start >= wall(t, t.remaining));
      if (g) { place(t, Math.max(g.start, Math.floor((g.end - wall(t, t.remaining)) / FIVE) * FIVE), t.remaining); continue; }
    }
    // preferred time of day: try it first, otherwise anywhere
    const fitsW = g => g.end - g.start >= wall(t, t.remaining);
    const inPref = !t.prefWins?.length ? null : gs.flatMap(g => t.prefWins.map(([ps, pe]) => ({ ...g, start: up5(Math.max(g.start, ps)), end: Math.min(g.end, pe) })))
      .filter(fitsW).sort((a, b) => a.start - b.start)[0];
    const whole = inPref || rested || gs.find(fitsW);
    const split = t.splittable ? splitPlan(t, gs) : null;
    // important tasks: start early in chunks rather than wait hours for one long gap
    const preferSplit = !inPref && split && split.rem <= 0 && (t.prio > 0 || t.minChunk != null) && whole && split.chunks[0][0] < whole.start - 2 * 3600e3; // your preferred time wins
    if (whole && !preferSplit) { place(t, whole.start, t.remaining); continue; }
    if (!split) { unplaced.push({ id: t.id, title: t.title, min: t.remaining / MIN }); continue; }
    split.chunks.forEach(([st, len], i) => place(t, st, len, i + 1));
    if (split.rem > 0) unplaced.push({ id: t.id, title: t.title, min: split.rem / MIN, partial: split.chunks.length > 0 });
  }
  blocks.sort((a, b) => a.start - b.start);
  return { blocks, warnings, unplaced };
}
