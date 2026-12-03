// Reads Apple (iCloud) calendars through their "Public Calendar" links, via the user's own relay.
import ICAL from './vendor/ical.min.js';
import { S, save } from './store.js';
import { todayKey, addDays, at } from './util.js';
import { importEvents, eventId } from './calendar.js';

export const SYNC_DAYS = 8; // today + the next week

export const hasFeeds = () => !!(S.settings.relay && (S.settings.icalFeeds || []).some(f => f.url));

function relayUrl(feed) {
  const url = feed.trim().replace(/^webcal:\/\//i, 'https://');
  return `${S.settings.relay.trim().replace(/\/+$/, '')}/?url=${encodeURIComponent(url)}`;
}

/** Expand an .ics document into concrete events overlapping [fromMs, toMs). */
export function parseIcs(text, fromMs, toMs) {
  const comp = new ICAL.Component(ICAL.parse(text));
  for (const tz of comp.getAllSubcomponents('vtimezone')) {
    try { ICAL.TimezoneService.register(new ICAL.Timezone(tz)); } catch { /* already known */ }
  }
  const masters = new Map(), orphans = [];
  const all = comp.getAllSubcomponents('vevent').map(v => new ICAL.Event(v));
  for (const ev of all) if (!ev.isRecurrenceException()) masters.set(ev.uid, ev);
  for (const ev of all) if (ev.isRecurrenceException()) {
    const m = masters.get(ev.uid);
    if (m) m.relateException(ev); else orphans.push(ev);
  }
  const out = [];
  const add = (item, start, end) => {
    if (item.component.getFirstPropertyValue('status') === 'CANCELLED') return;
    const s = start.toJSDate().getTime();
    let e = end ? end.toJSDate().getTime() : s;
    if (e <= s) e = start.isDate ? s + 864e5 : s + 3600e3;
    if (e <= fromMs || s >= toMs) return;
    const title = (item.summary || 'Event').trim();
    let geo = null;
    const sl = item.component.getFirstPropertyValue('x-apple-structured-location');
    const m = String(sl || '').match(/geo:(-?[\d.]+),(-?[\d.]+)/);
    if (m) geo = { lat: +m[1], lng: +m[2] };
    out.push({ id: eventId(title, s), title, start: s, end: e, allDay: !!start.isDate, location: (item.location || '').trim(), geo, source: 'cal' });
  };
  for (const ev of [...masters.values(), ...orphans]) {
    if (!ev.isRecurring()) { add(ev, ev.startDate, ev.endDate); continue; }
    const it = ev.iterator();
    for (let next, n = 0; (next = it.next()) && n < 20000; n++) {
      if (next.toJSDate().getTime() >= toMs) break;
      const d = ev.getOccurrenceDetails(next);
      add(d.item, d.startDate, d.endDate);
    }
  }
  return out;
}

/** Fetch all calendar links and merge today + next days into the planner. */
export async function syncCalendars({ maxAge = 0 } = {}) {
  if (!hasFeeds()) return { skipped: true, changed: [] };
  if (maxAge && Date.now() - (S.sync?.at || 0) < maxAge) return { skipped: true, changed: [] };
  const today = todayKey();
  const days = Array.from({ length: SYNC_DAYS }, (_, i) => addDays(today, i));
  const from = at(today, '00:00'), to = at(addDays(today, SYNC_DAYS), '00:00');
  const feeds = S.settings.icalFeeds.map((f, i) => ({ ...f, i })).filter(f => f.url);
  const results = await Promise.allSettled(feeds.map(async f => {
    const r = await fetch(relayUrl(f.url), { cache: 'no-store' });
    const t = await r.text();
    if (!r.ok || !t.includes('BEGIN:VCALENDAR')) throw new Error(`${f.name || 'Calendar'}: ${r.ok ? 'not a calendar link' : 'HTTP ' + r.status}`);
    return parseIcs(t, from, to).map(e => ({ ...e, feed: f.i }));
  }));
  const failed = feeds.filter((f, k) => results[k].status === 'rejected');
  const errors = results.filter(r => r.status === 'rejected').map(r => r.reason?.message || 'failed');
  if (failed.length === feeds.length) { S.sync = { ...S.sync, error: errors[0] }; save(); throw new Error(errors[0]); }
  const list = results.filter(r => r.status === 'fulfilled').flatMap(r => r.value);
  const res = importEvents(list, { days, keepFeeds: failed.map(f => f.i) });
  S.sync = { at: Date.now(), count: list.filter(e => e.start < at(addDays(today, 1), '00:00')).length, error: errors[0] || null };
  save();
  return { ...res, errors };
}

/** Source for the Cloudflare Worker relay (only forwards iCloud public calendar feeds). */
export function workerCode(origin) {
  return `// Calendar relay for Day Planner. Only forwards iCloud "Public Calendar" feeds.
const ALLOWED_ORIGIN = '${origin}';

export default {
  async fetch(req) {
    const cors = { 'Access-Control-Allow-Origin': ALLOWED_ORIGIN, 'Vary': 'Origin' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: { ...cors, 'Access-Control-Allow-Methods': 'GET' } });
    let target;
    try { target = new URL(new URL(req.url).searchParams.get('url').replace(/^webcal:/i, 'https:')); }
    catch { return new Response('Missing or bad ?url=', { status: 400, headers: cors }); }
    if (target.protocol !== 'https:' || !/^p\\d+-caldav\\.icloud\\.com$/.test(target.hostname) || !target.pathname.startsWith('/published/')) {
      return new Response('Only iCloud public calendar links are allowed', { status: 403, headers: cors });
    }
    const r = await fetch(target, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (DayPlanner relay)' } });
    return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' } });
  },
};
`;
}
