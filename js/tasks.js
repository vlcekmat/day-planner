// Tasks and habits: wording, categories, places, parsing new tasks. Shared by the web app and the iPhone app.
// No screen code here.
import { S, save, getDay } from './store.js';
import * as U from './util.js';
import { placeFor as placeOf, mealList, habitDueOn } from './plan.js';
export { habitDueOn };
import { findTask, habitWhens, habitKey } from './actions.js';

/** Tasks changed: plans for later days need redoing. (The web app also redraws.) */
export function tasksChanged() {
  S.tasksAt = Date.now(); // plans made before this don't know about the change yet
  for (const [k, d] of Object.entries(S.days)) if (k > U.todayKey() && d.plan) d.plan.stale = true;
  save();
}

/** Places you can pin a task to: home + places from your events and answers. */
export function knownPlaces() {
  const out = new Map();
  const add = (address, label) => { const k = 'a:' + U.norm(address); if (address && !out.has(k)) out.set(k, { key: k, address, label: label || address.split(',')[0].trim() }); };
  for (const p of Object.values(S.places)) if (p.type === 'addr') add(p.address, p.label && p.label !== p.address ? p.label : null);
  const evs = Object.values(S.days).flatMap(d => d.events).sort((a, b) => b.start - a.start);
  for (const e of evs) { const p = placeOf(e); if (p.type === 'addr') add(p.address); }
  if (S.settings.home) out.delete('a:' + U.norm(S.settings.home));
  return [...out.values()].slice(0, 10);
}
export const thingName = id => (S.settings.things || []).find(t => t.id === id)?.name || id;
export const HABIT_WHEN = [['', 'Any time'], ['wake', 'After waking up'], ['bed', 'Before bed'], ['home', 'Arriving home'], ['after', 'After…'], ['before', 'Before…'], ['at', 'At a set time']];
export function habitText(t, occ) {
  const h = t.habit; if (!h) return '';
  const ws = occ != null ? [occ] : habitWhens(t);
  const name = w => w === 'after' ? 'after ' + (refName(h.after) || '…') : w === 'before' ? 'before ' + (refName(h.before) || '…')
    : w === 'at' ? 'at ' + (h.at || '…') : HABIT_WHEN.find(([v]) => v === w)?.[1].toLowerCase() || '';
  const parts = ws.filter(Boolean).map(name);
  return (freqText(t) || (habitWhens(t).length > 1 ? `${habitWhens(t).length}× daily` : 'daily')) + (parts.length ? ' · ' + parts.join(', ') : '');
}
export function addTasks(text, opts = {}) {
  let n = 0;
  for (const raw of String(text).split(/\n+/)) {
    let days = null, evRel = null, duringEv = null, habit = null, pref = null;
    let where = null, cat = null, after = null, before = null, due = null, dueTime = null, perDay = null, spread = false; const needs = [];
    const hm = (h, m) => `${String(+h).padStart(2, '0')}:${m || '00'}`;
    let txt = raw
      .replace(/(^|\s)(?:due|deadline)\s+(\S+)(?:\s+(\d{1,2}(?::\d{2})?)(?=\s|$))?/iu, (m0, sp, w, tm) => {
        const k = parseDay(w); if (!k) return m0;
        due = k; if (tm) { const [h, mi] = tm.split(':'); dueTime = hm(h, mi); } return sp;
      })
      .replace(/(^|\s)(\d+(?:[.,]\d+)?)\s*(h|m|min)\s*(?:\/|per\s+)(?:day|den)(?=\s|$)/iu, (_, sp, n, u) => {
        spread = true; perDay = Math.round(parseFloat(n.replace(',', '.')) * (u.toLowerCase() === 'h' ? 60 : 1)); return sp;
      })
      .replace(/(^|\s)(?:spread|daily)(?=\s|$)/iu, (_, sp) => { spread = true; return sp; })
      .replace(/(^|\s)(?:ideally |preferably )?(?:in the |at )(morning|midday|noon|afternoon|evening|night)(?=\s|$)/iu, (_, sp, w) => { pref = { tod: [{ noon: 'midday', night: 'evening' }[w.toLowerCase()] || w.toLowerCase()] }; return sp; })
      .replace(/(^|\s)(?:every ?day|daily habit|habit)(?=\s|$)/iu, (_, sp) => { habit ||= {}; return sp; })
      .replace(/(^|\s)(?:before bed|at bedtime|evening routine)(?=\s|$)/iu, (_, sp) => { habit = { when: 'bed' }; return sp; })
      .replace(/(^|\s)(?:after waking( up)?|after wake ?up|morning routine)(?=\s|$)/iu, (_, sp) => { habit = { when: 'wake' }; return sp; })
      .replace(/(^|\s)(?:when (?:I )?(?:get|arrive) home|arriving home|when home)(?=\s|$)/iu, (_, sp) => { habit = { when: 'home' }; return sp; })
      .replace(/(^|\s)(weekends?|weekdays?|víkend|vikend)(?=\s|$)/iu, (_, sp, w) => { days = /^week(end|ends)$|^v/i.test(w) ? [0, 6] : [1, 2, 3, 4, 5]; return sp; })
      .replace(/(^|\s)during\s+([\p{L}][\p{L}\p{N}_-]*)/iu, (_, sp, w) => { duringEv = [eventTitles().find(x => U.norm(x) === U.norm(w)) || w]; return sp; })
      .replace(/(^|\s)#([\p{L}\p{N}_-]+)/gu, (_, sp, tag) => {
        const low = tag.toLowerCase();
        let c = cats().find(x => x.id === low || x.name.toLowerCase() === low);
        if (!c) { c = { id: low, name: tag[0].toUpperCase() + tag.slice(1), color: CAT_COLORS[cats().length % CAT_COLORS.length] }; cats().push(c); }
        cat = c.id; return sp;
      })
      .replace(/(^|\s)(\d{1,2})(?::(\d{2}))?\s*[-–]\s*(\d{1,2})(?::(\d{2}))?(?=\s|$)/u, (m0, sp, h1, m1, h2, m2) => {
        if (+h1 > 23 || +h2 > 23 || +h2 <= +h1) return m0;
        after = hm(h1, m1); before = hm(h2, m2); return sp;
      })
      .replace(/(^|\s)(?:after|po|od)\s+(\d{1,2})(?::(\d{2}))?(?=\s|$)/iu, (_, sp, h, m) => { after = hm(h, m); return sp; })
      .replace(/(^|\s)(?:before|by|před|pred)\s+(\d{1,2})(?::(\d{2}))?(?=\s|$)/iu, (_, sp, h, m) => { before = hm(h, m); return sp; })
      .replace(/(^|\s)(after|before)\s+([\p{L}][\p{L}\p{N}_-]*)/iu, (m0, sp, w, x) => {
        if (/^(today|tomorrow)$/i.test(x)) return m0;
        evRel = { when: w.toLowerCase(), title: eventTitles().find(y => U.norm(y) === U.norm(x)) || x }; return sp;
      });
    const line = txt.replace(/(^|\s)@([\p{L}\p{N}_-]+)/gu, (_, sp, tag) => {
      const low = tag.toLowerCase();
      if (low === 'home' || low === 'doma') { where = { key: 'home', label: 'Home' }; return sp; }
      const th = (S.settings.things ||= []).find(x => x.id === low || x.name.toLowerCase() === low);
      if (th) { needs.push(th.id); return sp; }
      const pl = knownPlaces().find(p => p.label.toLowerCase() === low || p.label.toLowerCase().split(' ')[0] === low);
      if (pl) { where = pl; return sp; }
      const id = low.replace(/[^\p{L}\p{N}]+/gu, '-');
      S.settings.things.push({ id, name: tag[0].toUpperCase() + tag.slice(1), usually: false });
      opts.onNote?.(`New item “${tag}” added, see Items`);
      needs.push(id); return sp;
    });
    const l = U.parseTaskLine(line);
    if (!l) continue;
    const min = l.min || (opts.asHabit ? 10 : +S.settings.defaultTaskMin || 30);
    if (opts.asHabit) habit ||= {};
    const curFilter = opts.cat;
    if (!cat && cats().some(c => c.id === curFilter)) cat = curFilter; // adding while a category is shown
    S.tasks.push({ id: U.uid(), title: l.title, min, remaining: min, created: Date.now(), ...(l.prio ? { prio: true } : {}),
      ...(where ? { where } : {}), ...(needs.length ? { needs } : {}), ...(cat ? { cat } : {}), ...(after ? { after } : {}), ...(before ? { before } : {}),
      ...(days ? { days } : {}), ...(evRel ? { evRel } : {}), ...(habit ? { habit } : {}), ...(pref ? { pref } : {}), ...(duringEv ? { duringEv } : {}),
      ...(due ? { due } : {}), ...(dueTime ? { dueTime } : {}), ...(spread ? { spread } : {}), ...(perDay ? { perDay } : {}) });
    n++;
  }
  if (n) tasksChanged();
  return n;
}
export const CAT_COLORS = ['#3b82f6', '#0ea5a4', '#f08c2e', '#eab308', '#d946ef', '#ec4899', '#84cc16', '#a3a3a3'];
export function cats() {
  S.categories ||= [
    { id: 'work', name: 'Work', color: '#3b82f6' }, { id: 'home', name: 'Home', color: '#0ea5a4' },
    { id: 'errands', name: 'Errands', color: '#f08c2e' }, { id: 'personal', name: 'Personal', color: '#eab308' },
  ];
  // earlier defaults clashed with meals (green) and uncategorised tasks (purple)
  for (const c of S.categories) {
    if (c.id === 'home' && c.color === '#18a46b') c.color = '#0ea5a4';
    if (c.id === 'personal' && c.color === '#8b5cf6') c.color = '#eab308';
  }
  if (!S.funCat) { S.funCat = true; if (!S.categories.some(c => c.fun)) S.categories.push({ id: 'fun', name: 'Fun', color: '#d946ef', fun: true }); }
  return S.categories;
}
export const catOf = t => cats().find(c => c.id === t.cat);
export const isFun = t => !!(t.fun || t.cat === 'fun' || catOf(t)?.fun);
export const EFF = { light: 'Light', normal: 'Normal', hard: 'Hard' };
/** "today", "tomorrow", "on Fri 5.12." */
export const dayIn = k => { const l = U.dayLabel(k); return /^(today|tomorrow)$/i.test(l) ? l.toLowerCase() : 'on ' + l; };
export const priOf = t => t.prio ? 'high' : t.low ? 'low' : 'normal';
export const PRI = { high: 'High', normal: 'Normal', low: 'Low' };
export const priRank = t => t.prio ? 0 : t.low ? 2 : 1;
export function windowText(t) {
  if (t.after && t.before) return `${t.after}–${t.before}`;
  if (t.after) return `after ${t.after}`;
  if (t.before) return `before ${t.before}`;
  return '';
}
/** "due today 14:00", "overdue", "due Fri 5 Dec" */
export function dueText(t) {
  if (!t.due) return '';
  // midnight is the end of the day before: "due Sat 00:00" reads as "by end of Fri"
  const mid = t.dueTime === '00:00', key = mid ? U.addDays(t.due, -1) : t.due;
  const n = U.daysBetween(U.todayKey(), key), tm = t.dueTime && !mid ? ' ' + t.dueTime : '';
  if (n < 0 || (mid && n < 0)) return 'overdue';
  const day = n === 0 ? 'today' : n === 1 ? 'tomorrow' : U.dayLabel(key);
  return mid ? 'due by end of ' + day : 'due ' + day + tm;
}
export const dueSoon = t => t.due && U.daysBetween(U.todayKey(), t.due) <= 3;
/** How much of a task you'd do in one day (spread tasks: the daily share). */
export const dailyMin = t => !t.spread ? t.remaining : t.perDay || (t.due ? Math.ceil(t.remaining / Math.max(1, U.daysBetween(U.todayKey(), t.due) + 1)) : 60);
export const perDayText = t => t.spread ? (t.perDay ? `${U.dur(t.perDay)}/day` : 'spread over days') : '';
/** Next date for "fri", "tomorrow", "12.12", "2026-12-12". */
export function parseDay(w) {
  const today = U.todayKey(), x = w.toLowerCase();
  if (['today', 'dnes'].includes(x)) return today;
  if (['tomorrow', 'tmrw', 'zitra', 'zítra'].includes(x)) return U.addDays(today, 1);
  const wd = [['sun', 'ne'], ['mon', 'po'], ['tue', 'út', 'ut'], ['wed', 'st'], ['thu', 'čt', 'ct'], ['fri', 'pá', 'pa'], ['sat', 'so']]
    .findIndex(n => n.some(p => x.startsWith(p) && (p.length > 2 || x.length <= 3)));
  if (wd >= 0) { const d = new Date(U.at(today, '12:00')).getDay(); return U.addDays(today, (wd - d + 7) % 7); }
  let m;
  if ((m = x.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return x;
  if ((m = x.match(/^(\d{1,2})\.(\d{1,2})\.?(\d{4})?$/))) {
    const y = m[3] ? +m[3] : new Date().getFullYear();
    let k = `${y}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
    if (!m[3] && k < today) k = `${y + 1}-${k.slice(5)}`;
    return k;
  }
  return null;
}
/** Is the task blocked right now? (until unblocked, until a date/time, until another task is done) */
export function blockedNow(t) {
  const b = t.block; if (!b) return false;
  if (b.kind === 'manual') return true;
  if (b.kind === 'until') return U.at(b.until || U.todayKey(), b.untilTime || '00:00') > Date.now();
  if (b.kind === 'task') { const d = findTask(b.task); return !!d && !d.done; }
  return false;
}
export function blockText(t) {
  const b = t.block; if (!b) return '';
  if (b.kind === 'manual') return b.note ? 'waiting: ' + b.note : 'blocked';
  if (b.kind === 'until') return 'blocked until ' + (b.until ? U.dayLabel(b.until) : '?') + (b.untilTime ? ' ' + b.untilTime : '');
  if (b.kind === 'task') return 'after “' + (findTask(b.task)?.title || '?') + '”';
  return '';
}
/** Event names you have, most frequent first (for picking "after Gym", "during Work"). */
export function eventTitles() {
  const n = new Map();
  for (const d of Object.values(S.days)) for (const e of d.events || []) {
    if (e.allDay || e.kind === 'move') continue;
    const k = U.norm(e.title); const c = n.get(k) || { title: e.title, n: 0 }; c.n++; n.set(k, c);
  }
  return [...n.values()].sort((a, b) => b.n - a.n).map(c => c.title);
}
export const DAYS = [[1, 'Mo'], [2, 'Tu'], [3, 'We'], [4, 'Th'], [5, 'Fr'], [6, 'Sa'], [0, 'Su']];
// ── How often a habit happens: on some days of the week, or N times every N weeks (habit.freq = { times, weeks }) ──
export const HABIT_OFTEN = [['', 'Every day'], ['1,2,3,4,5', 'Weekdays'], ['0,6', 'Weekends'], ['f:1:1', 'Once a week'], ['f:2:1', '2× a week'],
  ['f:3:1', '3× a week'], ['f:4:1', '4× a week'], ['f:5:1', '5× a week'], ['f:1:2', 'Every 2 weeks'], ['f:1:4', 'Once a month']];
/** The answer to "How often?" ('' = every day) */
export const habitOften = t => t.habit?.freq ? `f:${t.habit.freq.times}:${t.habit.freq.weeks}` : [...(t.days || [])].sort().join();
/** "2× a week", "every 2 weeks" ('' when not set) */
export function freqText(t) {
  const f = t.habit?.freq; if (!f) return '';
  const l = HABIT_OFTEN.find(([v]) => v === `f:${f.times}:${f.weeks}`)?.[1];
  return l ? l.charAt(0).toLowerCase() + l.slice(1) : `${f.times}× in ${f.weeks} weeks`;
}
export function daysText(t) {
  if (t.habit?.freq) return freqText(t);
  const d = t.days; if (!d?.length) return '';
  const k = [...d].sort().join();
  if (k === '1,2,3,4,5') return 'weekdays';
  if (k === '0,6') return 'weekends';
  return DAYS.filter(([v]) => d.includes(v)).map(([, l]) => l).join(' ');
}
export function setPri(t, v) { delete t.low; t.prio = v === 'high'; if (v === 'low') t.low = true; if (!t.prio) delete t.prio; }
export function setWin(t, a, b) { if (a) t.after = a; else delete t.after; if (b) t.before = b; else delete t.before; }
export function refName(ref) {
  if (!ref) return '';
  const i = ref.indexOf(':'), k = i < 0 ? 'task' : ref.slice(0, i), id = i < 0 ? ref : ref.slice(i + 1);
  if (k === 'meal') return mealList().find(m => m.k === id)?.name || id;
  if (k === 'ev') return id;
  if (k === 'cat') return 'any ' + (cats().find(c => c.id === id)?.name || '?') + ' task';
  return findTask(id)?.title || '?';
}
export const longTask = t => !t.habit && t.min >= 90;
/** Items the task needs that can't be there: kept elsewhere and not portable. */
export function itemClash(t) {
  const at = t.where?.key; if (!at) return [];
  return (t.needs || []).map(id => (S.settings.things || []).find(x => x.id === id)).filter(th => th && !canTake(th) && !keptAt(th).includes(at));
}
export const keptAt = th => th.at?.length ? th.at : ['home'];
export const placeName = k => k === 'home' ? 'Home' : knownPlaces().find(p => p.key === k)?.label || S.itemPlaces?.[k] || k.replace(/^a:/, '');
export const canTake = th => !th.fixed && keptAt(th).includes('home');

/** Change one answer of the guided add flow (cat, time, split, due, where, prio, moment, days, item). Saves. */
export function setTaskField(t, k, v) {
  if (k === 'cat') { if (v) t.cat = v; else delete t.cat; }
  else if (k === 'time') t.min = t.remaining = +v;
  else if (k === 'split') {
    delete t.spread; delete t.perDay; delete t.split;
    if (v === 'no') t.split = 'no'; else if (v === 'spread') t.spread = true; else if (v) t.split = +v;
  }
  else if (k === 'due') { if (v) t.due = v; else { delete t.due; delete t.dueTime; } }
  else if (k === 'where') {
    if (!v) delete t.where; else if (v === 'home') t.where = { key: 'home', label: 'Home' };
    else { const pl = knownPlaces().find(x => x.key === v); if (pl) t.where = { key: pl.key, label: pl.label, address: pl.address }; }
  }
  else if (k === 'prio') setPri(t, v);
  else if (k === 'moment') { // several moments are fine (e.g. brush teeth after waking and before bed)
    const cur = habitWhens(t), when = !v ? [] : cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v];
    t.habit = { ...(t.habit || {}), when };
  }
  else if (k === 'days') {
    if (t.habit) delete t.habit.freq;
    if (v.startsWith('f:') && t.habit) { const [, times, weeks] = v.split(':').map(Number); t.habit.freq = { times, weeks }; delete t.days; }
    else if (v) t.days = v.split(',').map(Number); else delete t.days;
  }
  else if (k === 'item') { const n = t.needs || []; t.needs = n.includes(v) ? n.filter(x => x !== v) : [...n, v]; if (!t.needs.length) delete t.needs; }
  tasksChanged();
}

/** "1h30", "90", "1:30" -> minutes (0 when not understood). */
export function parseDur(txt) {
  const x = String(txt || '').trim().toLowerCase().replace(',', '.');
  let m;
  if ((m = x.match(/^(\d+(?:\.\d+)?)\s*h(?:\s*(\d+)\s*m?(?:in)?)?$/))) return Math.round(parseFloat(m[1]) * 60) + (+m[2] || 0);
  if ((m = x.match(/^(\d+):(\d{2})$/))) return +m[1] * 60 + +m[2];
  if ((m = x.match(/^(\d+)\s*(?:m|min)?$/))) return +m[1];
  return 0;
}

/** Add a category (or find one with that name). Returns its id. */
export function newCategory(name) {
  const cid = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-');
  if (!cats().some(c => c.id === cid)) cats().push({ id: cid, name, color: CAT_COLORS[cats().length % CAT_COLORS.length] });
  save(); return cid;
}

/** Set where a task happens from a typed address. */
export function setTaskPlace(t, address) {
  t.where = { key: 'a:' + U.norm(address), label: address.split(',')[0].trim(), address };
  tasksChanged();
}

/** Tick a task done (or back); for habits, done today (one moment `occ` when it happens several times a day). */
export function toggleTaskDone(t, occ) {
  if (t.habit) { const d = getDay(U.todayKey()), k = habitKey(t, occ); d.habits ||= {}; d.habits[k] ? delete d.habits[k] : (d.habits[k] = true); }
  else { t.done = !t.done; t.done ? (t.doneAt = Date.now()) : delete t.doneAt; }
  tasksChanged();
}
