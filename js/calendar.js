import { S, getDay } from './store.js';
import { keyOf, todayKey, norm } from './util.js';

/** Pull every top-level {...} JSON object out of a blob of text (Shortcut output, JSON lines, arrays). */
function extractObjects(text) {
  try {
    const j = JSON.parse(text);
    if (Array.isArray(j)) return j;
    if (j && typeof j === 'object') return Array.isArray(j.events) ? j.events : [j];
  } catch { /* fall through */ }
  const out = [];
  let depth = 0, start = -1, inStr = false, escp = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (escp) escp = false; else if (c === '\\') escp = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') { inStr = true; continue; }
    if (c === '{') { if (depth === 0) start = i; depth++; }
    else if (c === '}' && depth > 0) {
      depth--;
      if (depth === 0 && start >= 0) { try { out.push(JSON.parse(text.slice(start, i + 1))); } catch { /* skip */ } start = -1; }
    }
  }
  return out;
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
export function parseDate(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  let t = Date.parse(s);
  if (!isNaN(t)) return t;
  t = Date.parse(s.replace(/\s+at\s+/i, ' ').replace(/ /g, ' '));
  if (!isNaN(t)) return t;
  let m = s.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\D+(\d{1,2})[:.](\d{2})/); // 3. 12. 2026 v 9:00
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]).getTime();
  m = s.match(/(\d{1,2})\.?\s+([a-z]{3})[a-z]*\.?\s+(\d{4})\D+(\d{1,2}):(\d{2})\s*(am|pm)?/i); // 3 Dec 2026 at 9:00
  if (m && MONTHS[m[2].toLowerCase()] != null) {
    let h = +m[4]; if (m[6]) h = (h % 12) + (/pm/i.test(m[6]) ? 12 : 0);
    return new Date(+m[3], MONTHS[m[2].toLowerCase()], +m[1], h, +m[5]).getTime();
  }
  m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]).getTime();
  return null;
}

const pick = (o, ...keys) => { for (const k of keys) if (o[k] != null && o[k] !== '') return o[k]; return null; };
const truthy = v => v === true || /^(yes|true|1|ano)$/i.test(String(v ?? ''));
export const eventId = (title, start) => hash(title + '|' + start);
function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36); }

export function parseEvents(text) {
  const list = [];
  for (const o of extractObjects(text)) {
    const title = String(pick(o, 't', 'title', 'Title', 'name') ?? 'Event').trim();
    const start = parseDate(pick(o, 's', 'start', 'Start Date', 'startDate'));
    let end = parseDate(pick(o, 'e', 'end', 'End Date', 'endDate'));
    if (start == null) continue;
    if (end == null || end < start) end = start + 3600e3;
    const allDay = truthy(pick(o, 'a', 'allDay', 'Is All Day', 'isAllDay'));
    const location = String(pick(o, 'l', 'location', 'Location') ?? '').trim();
    list.push({ id: hash(title + '|' + start), title, start, end, allDay, location, source: 'cal' });
  }
  return list;
}

/** Replace calendar events for the imported days, keeping decisions the user already made. */
export function importEvents(list, { days, keepFeeds = [] } = {}) {
  const byDay = {};
  for (const d of days || []) byDay[d] = [];
  for (const e of list) (byDay[keyOf(e.start)] ||= []).push(e);
  if (!days && !byDay[todayKey()] && list.length) byDay[todayKey()] = []; // shortcut always covers today
  const keep = e => e.source !== 'cal' || (e.feed != null && keepFeeds.includes(e.feed));
  const changed = [];
  for (const [key, evs] of Object.entries(byDay)) {
    const d = getDay(key);
    const old = Object.fromEntries(d.events.map(e => [e.id, e]));
    const sig = es => es.filter(e => e.source === 'cal').map(e => [e.id, e.end, norm(e.location)].join()).sort().join(';');
    const before = sig(d.events);
    const merged = evs.map(e => {
      const o = old[e.id];
      if (!o) return e;
      // keep decisions and planner-only edits; the calendar's own values become the "original"
      return { ...e, ...(o.edit || {}), edit: o.edit, orig: o.edit ? { title: e.title, start: e.start, end: e.end } : undefined,
        skip: o.skip, movedTo: o.movedTo, place: o.place, leaveEarly: o.leaveEarly, pillow: o.pillow, mealsOk: o.mealsOk, tasksOk: o.tasksOk, okTasks: o.okTasks, noTasks: o.noTasks };
    });
    d.events = [...d.events.filter(keep), ...merged];
    if (sig(d.events) !== before) changed.push(key);
  }
  return { count: list.length, changed };
}
