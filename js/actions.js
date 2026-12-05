// Changes you make to a day (tick off, answer a question, set a place), shared by the web app and the iPhone app.
// No screen code here: callers redraw and replan afterwards.
import { S, getDay, save } from './store.js';
import * as U from './util.js';
import { titleOptions, addTitleOption, placeLabel, locText, locKey, titleKey } from './plan.js';

const MIN = 60000;
export const findTask = id => S.tasks.find(t => t.id === id);
export const findEvIn = (day, id) => getDay(day).events.find(e => e.id === id);
export const habitWhens = t => { const w = t.habit?.when; return Array.isArray(w) ? w : w ? [w] : []; };
/** Key for "done today": one per moment when a habit happens several times a day. */
export const habitKey = (t, occ) => habitWhens(t).length > 1 && occ != null ? t.id + '#' + occ : t.id;

/** Addresses you've used recently, newest first. */
export function savedPlaces() {
  const seen = new Set(), out = [];
  for (const p of Object.values(S.places).sort((a, b) => (b.usedAt || 0) - (a.usedAt || 0))) {
    if (p.type !== 'addr' || seen.has(U.norm(p.address))) continue;
    seen.add(U.norm(p.address)); out.push(p);
    if (out.length >= 4) break;
  }
  return out;
}

/** Tick a planned block off (or back on). */
export function markDone(day, b, on = true) {
  const d = getDay(day), now = Date.now();
  if (b.type === 'meal') {
    if (on) { d.meals[b.meal] = 'done'; b.done = true; if (now > b.start && now < b.end) b.doneAt = now; }
    else { delete d.meals[b.meal]; b.done = false; delete b.doneAt; }
  } else if (b.type === 'task' && findTask(b.taskId)?.habit) {
    d.habits ||= {};
    const k = habitKey(findTask(b.taskId), b.occ);
    if (on) { d.habits[k] = true; b.done = true; if (now > b.start && now < b.end) b.doneAt = now; }
    else { delete d.habits[k]; b.done = false; delete b.doneAt; }
  } else if (b.type === 'task') {
    const t = findTask(b.taskId);
    if (on) {
      if (t) {
        b.prevRemaining = t.remaining;
        if (b.part) t.remaining = Math.max(0, t.remaining - (b.end - b.start) / MIN);
        if (!b.part || t.remaining < 5) { t.done = true; t.doneAt = now; }
      }
      b.done = true; if (now > b.start && now < b.end) b.doneAt = now;
    } else {
      if (t) { t.done = false; delete t.doneAt; if (b.prevRemaining) t.remaining = b.prevRemaining; }
      b.done = false; delete b.doneAt;
    }
  }
  save();
}

/** Answer one of the plan's questions (not "where"; see choosePlace). Replan afterwards. */
export function answer(day, q, v) {
  const d = getDay(day), ev = id => findEvIn(day, id);
  if (q.kind === 'overlap') {
    if (v === 'a') ev(q.b).skip = true;
    else if (v === 'b') ev(q.a).skip = true;
    else d.okPairs.push(q.a + '|' + q.b);
  } else if (q.kind === 'taskDuring') {
    const e = ev(q.ev);
    if (v === 'any') ((S.eventRules ||= {})[titleKey(e)] ||= {}).tasks = true;
    else { const k = v === 'yes' ? 'okTasks' : 'noTasks'; e[k] = [...new Set([...(e[k] || []), q.task])]; }
  } else if (q.kind === 'mealDuring') {
    const e = ev(q.ev);
    if (v === 'always') ((S.eventRules ||= {})[titleKey(e)] ||= {}).meals = true;
    else e.mealsOk = v === 'today';
  } else if (q.kind === 'carry') {
    (d.carry ||= {})[q.thing] = v === 'yes';
  } else if (q.kind === 'late') {
    if (v === 'early') ev(q.prev).leaveEarly = true;
    else if (v === 'alt') d.legModes[q.ev] = { mode: q.alt.mode, via: q.alt.via };
    else if (v === 'skip') ev(q.ev).skip = true;
    else d.okLate.push(q.ev);
  }
  save();
}

/** The quick choices offered when asking where an event is: [{ v, label }]. */
export function placeChoices(ev, { yes = false } = {}) {
  const out = [];
  if (yes) out.push({ v: 'ok', label: "Yes, that's right" });
  const opts = ev ? titleOptions(ev) : [];
  opts.forEach((o, i) => out.push({ v: 'opt:' + i, label: placeLabel(o) }));
  const has = (type, addr) => opts.some(o => o.type === type && (!addr || U.norm(o.address) === U.norm(addr)));
  if (S.settings.home && !has('home')) out.push({ v: 'home', label: 'Home' });
  if (!has('same')) out.push({ v: 'same', label: 'Same place as before' });
  if (!has('online')) out.push({ v: 'online', label: 'Online / no travel' });
  savedPlaces().forEach((p, i) => { if (!has('addr', p.address)) out.push({ v: 'saved:' + i, label: (p.label || p.address).slice(0, 28) }); });
  return out;
}

/**
 * Set where an event happens. `q` is the plan question being answered (or null when editing the event itself),
 * `v` a choice from placeChoices or 'addr' with `address`. Returns an error message, or null. Replan afterwards.
 */
export function choosePlace(day, { q = null, evId }, v, { address = '', remember = false } = {}) {
  const e = findEvIn(day, q ? q.ev : evId);
  if (!e) return 'Event not found';
  let place;
  if (v === 'home') place = { type: 'home' };
  else if (v === 'same') place = { type: 'same' };
  else if (v === 'online') place = { type: 'online' };
  else if (v.startsWith('saved:')) place = { ...savedPlaces()[+v.slice(6)] };
  else if (v.startsWith('opt:')) place = { ...titleOptions(e)[+v.slice(4)] };
  else if (v === 'addr') {
    const a = address.trim();
    if (!a) return 'Type an address first';
    place = { type: 'addr', address: a, label: a };
  }
  if (q && q.kind !== 'where') { // a location text we couldn't resolve: remember what it means
    if (v === 'ok') { S.verified[U.norm(locText(e))] = 1; S.verified[U.norm(locText(e)) + '#far'] = 1; }
    else if (place) S.places[locKey(e)] = { ...place, saved: true, usedAt: Date.now() };
    save(); return null;
  }
  if (!place) return null;
  e.place = { ...place, saved: true };
  if (remember) addTitleOption(e, { ...place, usedAt: Date.now() });
  save(); return null;
}

/** Today only: 'in' = do it this day (first, even if it would wait), 'out' = leave it out this day, '' = as usual. */
export function setToday(day, id, mode) {
  const d = getDay(day);
  d.include = (d.include || []).filter(x => x !== id); d.exclude = (d.exclude || []).filter(x => x !== id);
  if (mode === 'in') d.include.push(id); else if (mode === 'out') d.exclude.push(id);
  if (!d.include.length) delete d.include; if (!d.exclude.length) delete d.exclude;
  if (d.plan) d.plan.stale = true;
  save();
}
/** When a task should happen this day: '' | morning | midday | afternoon | evening */
export function setTodayWhen(day, id, tod) {
  const d = getDay(day);
  if (tod) (d.when ||= {})[id] = tod; else if (d.when) { delete d.when[id]; if (!Object.keys(d.when).length) delete d.when; }
  if (d.plan) d.plan.stale = true;
  save();
}
export const todayMode = (day, id) => (getDay(day).include || []).includes(id) ? 'in' : (getDay(day).exclude || []).includes(id) ? 'out' : '';
