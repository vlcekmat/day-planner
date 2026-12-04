// Changing single blocks of a plan: keep it here, move it, more time, finish an event early...
// Shared by the web app and the iPhone app.
import { S, getDay } from './store.js';
import * as U from './util.js';
import { freeGaps } from './planner.js';
import { findTask } from './actions.js';

const MIN = U.MIN;

/** Free times on a planned day where something of this length fits (not counting the thing itself). */
export function freeSlots(k, durMin, isSelf) {
  const p = S.days[k]?.plan; if (!p) return [];
  const st = S.settings, now = Date.now(), len = durMin * MIN;
  let s0 = U.at(k, st.dayStart), e0 = U.at(k, st.dayEnd);
  if (e0 <= s0) e0 += 864e5;
  if (k === U.todayKey()) s0 = Math.max(s0, U.ceil5(now));
  const busy = p.blocks.filter(b => !b.skip && b.type !== 'break' && !isSelf(b));
  const here = p.blocks.filter(isSelf).map(b => b.start);
  const out = [];
  for (const g of freeGaps(s0, e0, busy)) {
    const a = U.ceil5(g.start);
    if (g.end - a < len) continue;
    out.push(a);
    if (g.end - len - a >= 90 * MIN) out.push(Math.floor((g.end - len) / (5 * MIN)) * 5 * MIN); // also late in a long gap
  }
  return out.filter(t => !here.some(h => Math.abs(h - t) < 15 * MIN)).slice(0, 5); // not where it already is
}

/** Change an event only inside the planner. Calendar events keep their edit across syncs. */
export function editEvent(e, patch) {
  if (e.source === 'cal' || e.source === 'manual') {
    if (!e.orig) e.orig = { title: e.title, start: e.start, end: e.end };
    e.edit = { ...(e.edit || {}), ...patch };
  }
  Object.assign(e, patch);
}


export function moveEventDay(fromKey, e, toKey, start, end) {
  if (e.movedFrom) { // already a moved copy
    const home = e.movedFrom;
    getDay(fromKey).events = getDay(fromKey).events.filter(x => x !== e);
    if (toKey === home.key) { const o = getDay(home.key).events.find(x => x.id === home.id); if (o) { delete o.movedTo; editEvent(o, { start, end }); } return; }
    getDay(toKey).events = getDay(toKey).events.filter(x => x.id !== e.id);
    getDay(toKey).events.push({ ...e, start, end }); return;
  }
  e.movedTo = toKey;
  const copy = { ...e, id: e.id + '@moved', source: 'moved', movedFrom: { key: fromKey, id: e.id, start: e.orig?.start ?? e.start }, start, end };
  delete copy.movedTo; delete copy.edit; delete copy.orig;
  getDay(toKey).events = getDay(toKey).events.filter(x => x.id !== copy.id);
  getDay(toKey).events.push(copy);
}
export function unmoveEvent(key, id) {
  const c = getDay(key).events.find(x => x.id === id); if (!c?.movedFrom) return;
  getDay(key).events = getDay(key).events.filter(x => x !== c);
  const o = getDay(c.movedFrom.key).events.find(x => x.id === c.movedFrom.id);
  if (o) { delete o.movedTo; if (o.orig) { Object.assign(o, o.orig); delete o.edit; delete o.orig; } }
}
/** Fixed blocks ("keep it here"): a task part is pinned on the task; a habit or meal is pinned for that day. */
const pinKey = b => b.type === 'meal' ? 'meal:' + b.meal : 'task:' + b.taskId + (b.occ && b.occ !== 'pin' ? '#' + b.occ : '');
export const isFixed = (b, key) => b.type === 'task' && !findTask(b.taskId)?.habit ? b.occ === 'pin' : getDay(key).pins?.[pinKey(b)] != null;
export function fixBlock(b, key, start) {
  if (b.type === 'task' && !findTask(b.taskId)?.habit) { const t = findTask(b.taskId); t.pin = { day: key, start, min: Math.round((b.end - b.start) / MIN) }; delete t.notBefore; }
  else (getDay(key).pins ||= {})[pinKey(b)] = start;
}
export function unfixBlock(b, key) {
  if (b.type === 'task' && !findTask(b.taskId)?.habit) delete findTask(b.taskId).pin;
  else if (getDay(key).pins) delete getDay(key).pins[pinKey(b)];
}

/** "Can it move to another time?": free times where it fits. kind 'ev' = only that day; tasks over the next 4 days
 *  (not past their deadline). Returns { title, min, groups: [{ k, times: [start ms] }], pinned, edited, cal }. */
export function moveOptions(key, kind, id) {
  const d = getDay(key);
  const ev = kind === 'ev' ? d.events.find(e => e.id === id) : null, t = kind === 'task' ? findTask(id) : null;
  const blk = d.plan?.blocks.find(b => kind === 'ev' ? b.ev === id : b.taskId === id);
  const durMin = ev ? (ev.end - ev.start) / MIN : t ? Math.min(t.remaining, blk ? (blk.end - blk.start) / MIN : t.remaining) : 30;
  const isSelf = b => kind === 'ev' ? b.ev === id || b.leg === id : b.taskId === id;
  const from = key < U.todayKey() ? U.todayKey() : key;
  const days = kind === 'ev' ? [key] : Array.from({ length: 4 }, (_, i) => U.addDays(from, i)).filter(k => !t?.due || k <= t.due);
  return { title: ev ? ev.title : t?.title || '', min: durMin, groups: days.map(k => ({ k, times: freeSlots(k, durMin, isSelf) })).filter(g => g.times.length),
    pinned: !!t?.pin, edited: !!ev?.edit, cal: ev?.source === 'cal' };
}
/** Move a task or an event to a time from moveOptions. */
export function moveTo(key, kind, id, k, start, min) {
  if (kind === 'ev') { const e = getDay(key).events.find(x => x.id === id); if (e) editEvent(e, { start, end: start + (e.end - e.start) }); }
  else { const t = findTask(id); if (t) { t.pin = { day: k, start, min }; delete t.notBefore; } }
}
/** More time for a task: it stays open and the rest is planned. */
export function addTime(b, m) {
  const t = findTask(b.taskId); if (!t) return false;
  t.remaining += +m; t.min = Math.max(t.min, t.remaining);
  if (b.start <= Date.now()) t.first = true;
  return true;
}
/** Leave a task out of this day (and today): it's considered again from the day after. Returns that day. */
export function leaveOut(key, taskId) {
  const t = findTask(taskId); if (!t) return null;
  t.notBefore = U.addDays(key > U.todayKey() ? key : U.todayKey(), 1);
  return t.notBefore;
}
export function skipMeal(key, meal) { getDay(key).meals[meal] = 'skipped'; }
/** An event that is on right now ended early, or runs late. */
export function finishEvent(key, id) { const e = getDay(key).events.find(x => x.id === id); if (e) editEvent(e, { end: Math.max(e.start + MIN, Date.now()) }); }
export function extendEvent(key, id, m) { const e = getDay(key).events.find(x => x.id === id); if (e) editEvent(e, { end: Math.max(e.end, Date.now()) + +m * MIN }); }
export function toggleSkipEvent(key, id) { const e = getDay(key).events.find(x => x.id === id); if (e) e.skip = !e.skip; }
/** Put an edited event back as it was (in the calendar, or when it was added). */
export function resetEvent(key, id) {
  const e = getDay(key).events.find(x => x.id === id); if (!e?.orig) return;
  Object.assign(e, e.orig); delete e.edit; delete e.orig;
}
