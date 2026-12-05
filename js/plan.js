import { S, getDay } from './store.js';
import * as U from './util.js';
import { schedule, freeGaps, splitByZones } from './planner.js';
import { legOptions, pickOption, carAfter, geocode, km } from './travel.js';

export const legPref = v => !v ? {} : typeof v === 'string' ? { mode: v } : v;

const { MIN } = U;
const MEAL_NAMES = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };
/** Your meals, in the order of the day. Deleted built-in meals are kept as {deleted} so they don't come back. */
export const mealList = () => Object.entries(S.settings.meals || {}).filter(([, c]) => c && !c.deleted)
  .map(([k, c]) => ({ k, name: c.name || MEAL_NAMES[k] || 'Meal' }))
  .sort((a, b) => (S.settings.meals[a.k].at || '').localeCompare(S.settings.meals[b.k].at || ''));
const ONLINE_RE = /(https?:\/\/|www\.|zoom|teams|meet\.google|webex|skype|discord|online|hangouts?|facetime|\bcall\b)/i;

export const locText = ev => (ev.location || '').replace(/\s*\n\s*/g, ', ').trim();
export const locKey = ev => U.norm(locText(ev));
export const titleKey = ev => 'title:' + U.norm(ev.title);

/** What we know about where an event happens: {type: home|addr|online|same|unknown, address?} */
export function placeFor(ev) {
  if (ev.place) return ev.place;
  const loc = locText(ev);
  if (!loc) { const o = titleOptions(ev); return o.length === 1 ? o[0] : { type: 'unknown', options: o.length }; }
  if (S.places[locKey(ev)]) return S.places[locKey(ev)];
  if (ONLINE_RE.test(loc)) return { type: 'online' };
  return ev.geo ? { type: 'addr', address: loc, lat: ev.geo.lat, lng: ev.geo.lng } : { type: 'addr', address: loc };
}
/** Places this event (by name) can happen at. More than one -> ask each day. */
export const titleOptions = ev => S.placeOptions?.[titleKey(ev)] || (S.places[titleKey(ev)] ? [S.places[titleKey(ev)]] : []);
const sameOpt = (a, b) => a.type === b.type && U.norm(a.address) === U.norm(b.address);
export function addTitleOption(ev, place) {
  const list = titleOptions(ev).filter(o => !sameOpt(o, place));
  list.push({ ...place, saved: true });
  (S.placeOptions ||= {})[titleKey(ev)] = list;
  delete S.places[titleKey(ev)];
}
export function removeTitleOption(ev, i) {
  const list = titleOptions(ev).slice(); list.splice(i, 1);
  (S.placeOptions ||= {})[titleKey(ev)] = list;
  delete S.places[titleKey(ev)];
}
export const placeLabel = p => p.type === 'home' ? 'Home' : p.type === 'online' ? 'Online' : p.type === 'same' ? 'Same place as before' : (p.label || p.address || '?');
export const eventRule = ev => ({ meals: ev.mealsOk ?? S.eventRules?.[titleKey(ev)]?.meals, tasks: ev.tasksOk ?? S.eventRules?.[titleKey(ev)]?.tasks });

export function toRoute(p) {
  if (p.type === 'home') return S.settings.home ? { address: S.settings.home, label: 'Home', key: 'a:' + U.norm(S.settings.home) } : null;
  if (p.type === 'addr' && p.address) return { address: p.address, label: p.label || p.address.split(',')[0], key: 'a:' + U.norm(p.address), ...(p.lat != null ? { lat: p.lat, lng: p.lng } : {}) };
  return null;
}
const same = (a, b) => a && b && a.key === b.key;

/** If tomorrow starts earlier than usual, the bedtime that still leaves enough sleep (null otherwise). */
export function earlyBedtime(key) {
  const st = S.settings, nx = S.days[U.addDays(key, 1)]?.plan;
  if (!nx?.wake) return null;
  const bed = Math.floor((nx.wake - (+st.sleepH || 8) * 3600e3) / 3e5) * 3e5; // on a 5-minute mark
  let usual = U.at(key, st.dayEnd); if (usual <= U.at(key, st.dayStart)) usual += 864e5;
  return bed < usual ? { bed, wake: nx.wake } : null;
}

export async function buildPlan(key, progress = () => {}, { dry = false } = {}) {
  const st = S.settings, d = getDay(key), now = Date.now(), today = U.todayKey(), isToday = key === today;
  const dayStart = U.at(key, st.dayStart);
  let dayEnd = U.at(key, st.dayEnd);
  if (dayEnd <= dayStart) dayEnd += 864e5;
  const planStart = isToday ? Math.max(dayStart, U.ceil5(now)) : key < today ? dayEnd : dayStart;
  // an early start tomorrow: end today in time to get enough sleep
  const early = earlyBedtime(key);
  if (early && early.bed < dayEnd) dayEnd = Math.max(early.bed, dayStart + 3600e3);
  if (planStart > dayEnd) dayEnd = planStart;

  // what already happened stays as history
  const history = (isToday || key < today ? d.plan?.blocks || [] : []) // on later days nothing has happened yet
    .filter(b => b.start < planStart && ((b.type === 'travel' && b.end <= planStart) || ((b.type === 'task' || b.type === 'meal') && b.done)))
    .map(b => b.doneAt && b.doneAt > b.start && b.doneAt < b.end ? { ...b, end: Math.max(b.doneAt, b.start + 5 * MIN) } : b);

  const questions = [], warnings = [];
  const timed = d.events.filter(e => !e.allDay && !e.movedTo).sort((a, b) => a.start - b.start); // moved to another day: planned there
  const active = timed.filter(e => !e.skip);

  // time conflicts
  for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) {
    const a = active[i], b = active[j];
    if (a.kind === 'move' || b.kind === 'move' || b.start >= a.end || a.end <= planStart) continue;
    if (!d.okPairs.includes(a.id + '|' + b.id)) questions.push({ kind: 'overlap', a: a.id, b: b.id });
  }

  // where am I starting from?
  const home = st.home ? { address: st.home, label: 'Home', key: 'a:' + U.norm(st.home) } : null;
  let origin = null;
  if (isToday && st.useGps && planStart < dayEnd) {
    progress('Finding your location…');
    const p = await U.getPosition();
    if (p) origin = { ...p, label: 'Current location', key: 'gps' };
  }
  if (!origin) origin = home;
  // is the GPS position actually home?
  let originPlace = 'home';
  if (origin?.key === 'gps' && home) {
    const h = await geocode({ address: home.address }).catch(() => null);
    if (h && km(h, origin) > 0.4) originPlace = 'gps';
  }

  // events still ahead; "change location" entries in the past still tell us where you are (unless GPS knows better)
  // on later days, events before your usual wake-up still get a trip (and an earlier wake-up)
  const legFloor = isToday || key < today ? planStart : U.at(key, '00:00');
  const upcoming = active.filter(e => e.end > legFloor || (e.kind === 'move' && origin?.key !== 'gps'));

  // travel legs between events
  const legs = [], effEnd = {};
  let loc = origin, prevEnd = legFloor, prevEv = null, carAt = 'me', carLeftKey = null;
  const hows = {};
  const moveCar = ch => {
    const next = carAfter(ch, carAt);
    if (next === 'left' && carAt === 'me') carLeftKey = loc?.key;
    carAt = next;
  };
  const after = ev => { prevEnd = Math.max(prevEnd, ev.end); prevEv = ev; };
  for (const ev of upcoming) {
    const p = placeFor(ev);
    if (p.type === 'unknown') { questions.push({ kind: 'where', ev: ev.id }); after(ev); continue; }
    const dest = toRoute(p);
    if (!dest) { after(ev); continue; } // online / same place
    if (ev.start <= legFloor || !loc || same(loc, dest) || history.some(b => b.type === 'travel' && b.leg === ev.id)) { loc = dest; after(ev); continue; }

    progress(`Travel to ${ev.title}…`);
    if (carAt === 'left' && loc.key === carLeftKey) carAt = 'me';
    const pref = legPref(d.legModes[ev.id]);
    // arrive early: your usual margin plus any extra time for this event (or every event with this name)
    const pillow = ev.pillow ?? S.eventRules?.[titleKey(ev)]?.pillow ?? 0;
    const r = await legOptions(loc, dest, { arriveBy: ev.start - (ev.kind === 'move' ? 0 : (+st.buffer || 0) + pillow) * MIN }, pref, carAt);
    if (r.apiError) warnings.push(`Google Maps: ${r.apiError} — using rough estimates.`);
    if (r.geoError === 'destination') { questions.push({ kind: 'unclear', ev: ev.id }); after(ev); continue; }
    if (r.geoError) { warnings.push(`Couldn't find “${loc.label}” on the map.`); loc = dest; after(ev); continue; }
    const vk = U.norm(dest.address);
    if (r.partial && p.type === 'addr' && !S.verified[vk] && !p.saved) questions.push({ kind: 'partial', ev: ev.id });
    else if (!r.partial && r.options.every(o => o.arrive - o.leave <= 3 * 3600e3)) S.verified[vk] = 1;

    const ch = pickOption(r.options, pref, true, carAt);
    if (!ch) { warnings.push(`No route found to ${ev.title}.`); loc = dest; after(ev); continue; }
    const fastest = Math.min(...r.options.map(o => o.arrive - o.leave));
    if (fastest > 3 * 3600e3 && p.type === 'addr' && !p.saved && !S.verified[vk + '#far']) {
      // suspiciously far — probably matched the wrong place with the same name
      questions.push({ kind: 'partial', far: Math.round(fastest / MIN), ev: ev.id }); after(ev); continue;
    }
    if (ch.arrive - ch.leave < 3 * MIN && ch.mode !== 'pr') { loc = dest; after(ev); continue; }
    const blk = {
      type: 'travel', id: 'tr-' + ev.id, leg: ev.id, title: ev.kind === 'move' ? 'To ' + ev.title.replace(/^At /, '') : `To ${ev.title}`, start: ch.leave, end: ch.arrive,
      mode: ch.mode, summary: ch.summary, steps: ch.steps, est: ch.est, via: ch.via || null, pref,
      from: loc, to: dest, options: r.options.map(o => ({ mode: o.mode, via: o.via || null, leave: o.leave, arrive: o.arrive, summary: o.summary, steps: o.steps, est: o.est })),
    };
    if (ch.leave < prevEnd) {
      const prevRunning = !!prevEv && prevEv.end > planStart;
      if (prevRunning && prevEv.leaveEarly) {
        effEnd[prevEv.id] = Math.max(prevEv.start, ch.leave);
      } else {
        let len = ch.arrive - ch.leave, newStart = prevEnd, newArrive = prevEnd + len;
        if (ch.steps?.some(s => s.src)) { // a timetable trip: catch a later connection, not the same one later
          const later = (await legOptions(loc, dest, { departAt: prevEnd }, pref, carAt)).options.find(o => o.mode === ch.mode && o.steps?.some(s => s.src));
          if (later) { newStart = later.leave; newArrive = later.arrive; len = newArrive - newStart; Object.assign(blk, { summary: later.summary, steps: later.steps }); }
        }
        const late = Math.round((newArrive - ev.start) / MIN);
        blk.start = newStart; blk.end = newArrive;
        if (late > 0) {
          blk.warn = prevRunning ? `~${late} min late` : `Leave now · ~${late} min late`;
          if (prevRunning && prevEv.end <= ev.start && !d.okLate.includes(ev.id)) {
            const alt = r.options.filter(o => o.mode !== ch.mode && o.leave >= prevEnd).sort((a, b) => a.arrive - b.arrive)[0];
            questions.push({ kind: 'late', ev: ev.id, prev: prevEv.id, late, need: Math.round(len / MIN), have: Math.max(0, Math.round((ev.start - prevEnd) / MIN)), alt: alt ? { mode: alt.mode, via: alt.via || null, arrive: alt.arrive } : null });
          }
        }
      }
    }
    legs.push(blk); hows[ev.id] = blk; moveCar(ch); loc = dest; after(ev);
  }

  // back home at the end of the day
  if (st.returnHome && home && loc && loc !== origin && !same(loc, home)) {
    progress('Travel home…');
    if (carAt === 'left' && loc.key === carLeftKey) carAt = 'me';
    const pref = legPref(d.legModes.home);
    const r = await legOptions(loc, home, { departAt: Math.max(prevEnd, planStart) }, pref, carAt);
    if (r.apiError) warnings.push(`Google Maps: ${r.apiError} — using rough estimates.`);
    const ch = pickOption(r.options, pref, false, carAt, true);
    if (ch && ch.arrive - ch.leave >= 3 * MIN) legs.push({
      type: 'travel', id: 'tr-home', leg: 'home', title: 'Back home', start: ch.leave, end: ch.arrive, mode: ch.mode,
      summary: ch.summary, steps: ch.steps, est: ch.est, via: ch.via || null, pref, from: loc, to: home,
      options: r.options.map(o => ({ mode: o.mode, via: o.via || null, leave: o.leave, arrive: o.arrive, summary: o.summary, steps: o.steps, est: o.est })),
    });
  }

  // where will I be over the day? (for tasks that need a place or a thing)
  const pk = r => (home && r.key === home.key ? 'home' : r.key);
  const isHome = p => !!(p && home && p.key === home.key);
  const pts = [{ t: planStart, place: originPlace }];
  const placeObj = new Map([['home', home], [originPlace, origin]].filter(([, v]) => v));
  const evPlace = {};
  for (const ev of upcoming) {
    const p = placeFor(ev);
    if (p.type === 'unknown') { pts.push({ t: Math.max(ev.start, planStart), place: '?' }); continue; }
    const dest = toRoute(p);
    if (!dest) continue;
    placeObj.set(pk(dest), dest); evPlace[ev.id] = pk(dest);
    const leg = legs.find(l => l.leg === ev.id);
    if (leg) pts.push({ t: leg.start, place: 'travel' }, { t: leg.end, place: pk(dest) });
    else pts.push({ t: Math.max(ev.start, planStart), place: pk(dest) });
  }
  const homeLeg = legs.find(l => l.leg === 'home');
  if (homeLeg) pts.push({ t: homeLeg.start, place: 'travel' }, { t: homeLeg.end, place: 'home' });
  pts.sort((a, b) => a.t - b.t);
  const zones = pts.map((p, i) => ({ start: Math.max(p.t, planStart), end: i + 1 < pts.length ? pts[i + 1].t : Math.max(dayEnd, p.t), place: p.place }))
    .filter(z => z.end > z.start);

  const evBlocks = timed.map(e => ({
    type: 'event', id: 'ev-' + e.id, ev: e.id, title: e.title, start: e.start, end: effEnd[e.id] ?? e.end,
    location: locText(e), place: placeFor(e).type, skip: !!e.skip, move: e.kind === 'move',
    mealsOk: !!eventRule(e).meals, tasksOk: !!eventRule(e).tasks,
    // tasks you said can be done during this event (just today, or during every event with this name)
    okTasks: [...(e.okTasks || []), ...S.tasks.filter(t => t.duringEv?.some(x => U.norm(x) === U.norm(e.title))).map(t => t.id),
      ...S.tasks.filter(t => t.duringEv?.some(x => U.norm(x) === U.norm(e.title))).map(t => t.id + '#pin'),
      // what you put at a time yourself may go there even during an event
      ...Object.keys(d.pins || {}).filter(k => k.startsWith('task:')).map(k => k.slice(5)),
      ...S.tasks.filter(t => t.pin?.day === key).map(t => t.id + '#pin')],
    how: hows[e.id] ? { leg: hows[e.id].id, leave: hows[e.id].start, mode: hows[e.id].mode, summary: hows[e.id].summary, steps: hows[e.id].steps, warn: hows[e.id].warn } : null,
  }));

  // getting ready: time before the first trip out of home; wake up earlier than usual if needed
  const prep = (st.prepMin ?? 60) * MIN;
  const firstLeg = [...legs].sort((a, b) => a.start - b.start)[0];
  let ready = null, wake = null;
  if (prep > 0 && firstLeg && isHome(firstLeg.from) && firstLeg.start > (isToday ? planStart - prep : legFloor)) {
    let rs = firstLeg.start - prep;
    const before = active.filter(e => e.end <= firstLeg.start && e.end > rs).map(e => e.end);
    if (before.length) rs = Math.max(...before); // something at home right before you leave: get ready after it
    if (rs < dayStart && !isToday) wake = rs = Math.floor(rs / 3e5) * 3e5; // early wake-up on a 5-minute mark
    const s0 = Math.max(rs, isToday ? planStart : rs);
    if (firstLeg.start - s0 >= 5 * MIN) ready = { type: 'ready', id: 'ready', title: 'Get ready', start: s0, end: firstLeg.start, mealsOk: true };
  }
  if (wake) {
    const slept = wake - (U.at(U.addDays(key, -1), st.dayEnd) + (U.at(key, st.dayEnd) <= dayStart ? 864e5 : 0));
    if (slept < Math.min(7, +st.sleepH || 8) * 3600e3 && key > today && !S.days[U.addDays(key, -1)]?.plan) warnings.push(`Only about ${U.dur(Math.round(slept / MIN))} of sleep before this day. Go to bed earlier the night before?`);
  }

  // meals
  const meals = [];
  for (const m of mealList()) {
    const c = st.meals[m.k];
    if (!c?.on || d.meals[m.k] || history.some(b => b.meal === m.k)) continue;
    let winStart = U.at(key, c.from);
    if (m.k === 'breakfast' && ready && ready.start < winStart) winStart = ready.start; // breakfast while getting ready
    let winEnd = U.at(key, c.to);
    if (isToday && now > winEnd) { if (now < winEnd + 90 * MIN) winEnd = planStart + 60 * MIN; else continue; }
    let pref = U.at(key, c.at);
    if (m.k === 'breakfast' && ready && pref < ready.end && pref + c.dur * MIN > ready.start - 60 * MIN) pref = Math.max(pref, ready.start); // eat while getting ready
    const mp = d.pins?.['meal:' + m.k]; // you fixed it at a time: it stays there
    if (mp != null) { winStart = mp; winEnd = mp + (c.dur + 30) * MIN; pref = mp; }
    meals.push({ key: m.k, name: m.name, winStart, winEnd, pref, dur: c.dur * MIN, where: c.where?.key, must: !!(c.where && c.whereMust), needs: c.needs || [] });
  }

  // no free time for a meal? ask whether it's fine to eat during an event in its window
  for (const m of meals) {
    const blocking = evBlocks.filter(b => !b.skip && !b.move && !b.mealsOk);
    const free = freeGaps(Math.max(m.winStart, planStart), m.winEnd, [...blocking, ...legs, ...(ready ? [ready] : [])].filter(b => !b.mealsOk)).reduce((a, g) => a + g.end - g.start, 0);
    if (free >= Math.min(m.dur, 15 * MIN)) continue;
    const cand = active.find(e => e.kind !== 'move' && e.start < m.winEnd && e.end > Math.max(m.winStart, planStart) && eventRule(e).meals === undefined);
    if (cand) questions.push({ kind: 'mealDuring', meal: m.key, name: m.name, ev: cand.id });
  }

  // tasks already planned on an earlier day (today or later) count as done for this day
  const reserved = {};
  if (key > today) for (const [k, dd] of Object.entries(S.days)) {
    if (k < today || k >= key || !dd.plan) continue;
    for (const b of dd.plan.blocks) if (b.type === 'task' && !b.done) reserved[b.taskId] = (reserved[b.taskId] || 0) + (b.end - b.start) / MIN;
  }

  // tasks
  // only after / only before a time of day (e.g. opening hours)
  const taskWindow = t => ({ winStart: t.after ? U.at(key, t.after) : -Infinity, winEnd: t.before ? U.at(key, t.before) : Infinity });
  // deadlines: never after it; the closer it is, the more urgent
  const dueAt = t => t.due ? U.at(t.due, t.dueTime || st.dayEnd) : Infinity;
  const urgency = t => {
    if (!t.due) return -Infinity;
    if (t.rush && t.due >= key) return 2; // at risk of missing its deadline: before everything else
    const n = U.daysBetween(key, t.due);
    return n <= 0 ? 1.5 : n === 1 ? 1 : n <= 3 ? 0.75 : -Infinity;
  };
  // spread over several days: today's share
  const share = t => {
    const left = t.remaining - (reserved[t.id] || 0);
    if (!t.spread) return left;
    const days = t.due ? Math.max(1, U.daysBetween(key, t.due) + 1) : 0;
    const per = t.perDay || (days ? Math.ceil(left / days / 5) * 5 : 60);
    return Math.min(left, Math.max(per, days ? Math.ceil(left / days / 5) * 5 : 0));
  };
  // blocked: until you unblock it, until a date/time, or until another task is done
  const prereqDone = dep => !dep || dep.done || (reserved[dep.id] || 0) >= dep.remaining; // finished on an earlier planned day
  const blockedToday = t => {
    const b = t.block; if (!b) return false;
    if (b.kind === 'manual') return true;
    if (b.kind === 'until') return (b.until || today) > key; // only a time: from that time today
    return false;
  };
  // preferences: only on some days of the week, before/after a certain event
  const weekday = new Date(U.at(key, '12:00')).getDay();
  const evMatch = t => t.evRel ? active.filter(e => e.kind !== 'move' && U.norm(e.title).includes(U.norm(t.evRel.title))) : null;
  // habits: come back every day, anchored to waking up, bedtime, getting home, or another task
  const wakeAt = wake || dayStart;
  const homeAt = zones.find((z, i) => z.place === 'home' && i > 0 && zones[i - 1].place !== 'home' && z.start >= planStart)?.start;
  const habitOk = t => {
    if (!t.habit) return true;
    if (d.habits?.[t.id]) return false; // done today
    if (!habitDueOn(t, key)) return false; // a few times a week, every 2 weeks...: not this day
    const w = t.habit.when;
    if (w === 'home') return !!homeAt;
    if (w === 'wake') return wakeAt + 30 * MIN > planStart;
    return true;
  };
  // what a habit (or task) is tied to: 'meal:lunch', 'ev:Gym', 'cat:work', 'task:<id>' (or a bare task id from before)
  const parseRef = r => { if (!r) return null; const i = r.indexOf(':'); return i < 0 ? { kind: 'task', id: r } : { kind: r.slice(0, i), id: r.slice(i + 1) }; };
  const refTaskIds = (r, self) => S.tasks.filter(x => x.id !== self && !x.done && (r.kind === 'cat' ? x.cat === r.id : x.id === r.id)).map(x => x.id);
  const refEvents = r => active.filter(e => e.kind !== 'move' && !e.skip && U.norm(e.title) === U.norm(r.id));
  const leaveFor = e => legs.find(l => l.leg === e.id)?.start ?? e.start; // "before the gym" = before you leave for it
  const followIds = t => { const r = parseRef(t.habit?.after); return r && (r.kind === 'cat' || r.kind === 'task') ? refTaskIds(r, t.id.split('#')[0]) : []; };
  // soft preferences: a preferred day coming up soon (and before any deadline) is worth waiting for
  const PREF_DAYS = { wd: [1, 2, 3, 4, 5], we: [0, 6] };
  const prefDays = t => { const d = t.pref?.days; return !d ? null : Array.isArray(d) ? (d.length ? d : null) : PREF_DAYS[d]; };
  const prefTods = t => { const v = t.pref?.tod; return !v ? [] : Array.isArray(v) ? v : [v]; };
  const offDay = t => !!prefDays(t) && !prefDays(t).includes(weekday);
  const waitForPrefDay = t => {
    if (t.habit || !offDay(t) || t.first || t.rush) return false;
    for (let i = 1; i <= 6; i++) {
      const k = U.addDays(key, i);
      if (prefDays(t).includes(new Date(U.at(k, '12:00')).getDay())) return !t.due || t.due >= k;
    }
    return false;
  };
  const TOD = { morning: ['06:00', '12:00'], midday: ['11:00', '14:00'], afternoon: ['12:00', '17:00'], evening: ['17:00', '23:59'] };
  // a habit can happen several times a day (e.g. brush teeth after waking and before bed): one entry per moment
  const whens = t => { const w = t.habit?.when; return Array.isArray(w) ? (w.length ? w : ['']) : [w || '']; };
  // a part you moved to a set time ("pin"): that part goes exactly there, the rest is planned as usual
  const pinOk = t => t.pin && !t.habit && !t.done && t.pin.day >= today;
  const pool = S.tasks.flatMap(t => pinOk(t) ? (() => {
      const m = Math.min(t.pin.min || t.remaining, t.remaining), rest = { ...t, remaining: t.remaining - m, spread: t.spread };
      const out = rest.remaining >= 1 ? [rest] : [];
      if (t.pin.day === key) out.push({ ...t, id: t.id + '#pin', remaining: m, _pin: true, spread: false });
      return out;
    })() : !t.habit ? [t] : whens(t).length > 1
    ? whens(t).map(a => ({ ...t, id: t.id + '#' + a, habit: { ...t.habit, when: a } }))
    : [{ ...t, habit: { ...t.habit, when: whens(t)[0] } }]);
  // your choices for this day: do it today (first, even when it would wait), leave it out, and when today
  const base = id => String(id).split('#')[0];
  const inToday = t => (d.include || []).includes(base(t.id)), outToday = t => (d.exclude || []).includes(base(t.id));
  const tasks = pool
    .filter(t => !outToday(t))
    .filter(t => inToday(t) || !t.days?.length || t.days.includes(weekday))
    .filter(t => inToday(t) || !waitForPrefDay(t))
    .filter(t => inToday(t) && t.habit ? !d.habits?.[t.id] : habitOk(t))
    .filter(t => !t.evRel || evMatch(t).length)
    .filter(t => !t.done && (inToday(t) || ((!t.notBefore || t.notBefore <= key) && (!t.onDay || t.onDay <= key))) && (t.habit || t.remaining - (reserved[t.id] || 0) >= 1) && !blockedToday(t))
    .map((t, i) => {
      const w = taskWindow(t);
      const tod = d.when?.[base(t.id)];
      if (tod && TOD[tod]) { w.winStart = Math.max(w.winStart, U.at(key, TOD[tod][0])); w.winEnd = Math.min(w.winEnd, U.at(key, TOD[tod][1])); }
      const em = evMatch(t);
      if (em) {
        if (t.evRel.when === 'after') w.winStart = Math.max(w.winStart, Math.min(...em.map(e => effEnd[e.id] ?? e.end)));
        else w.winEnd = Math.min(w.winEnd, Math.max(...em.map(e => e.start)));
      }
      if (t.block?.kind === 'until' && (t.block.until || today) === key && t.block.untilTime) w.winStart = Math.max(w.winStart, U.at(key, t.block.untilTime));
      const dep = t.block?.kind === 'task' ? S.tasks.find(x => x.id === t.block.task) : null;
      if (t.due === key) w.winEnd = Math.min(w.winEnd, dueAt(t));
      const pinned = !!t._pin;
      if (pinned) { w.winStart = t.pin.start; w.winEnd = t.pin.start + Math.max(t.remaining, 5) * MIN + 30 * MIN; }
      const hw = t.habit?.when, hx = {};
      if (hw === 'wake') { w.winStart = Math.max(w.winStart, wakeAt); w.winEnd = Math.min(w.winEnd, wakeAt + 60 * MIN); hx.morning = true; }
      if (hw === 'bed') { w.winStart = Math.max(w.winStart, dayEnd - 90 * MIN); hx.late = true; }
      if (hw === 'home') { w.winStart = Math.max(w.winStart, homeAt); w.winEnd = Math.min(w.winEnd, homeAt + 60 * MIN); }
      if (hw === 'after') {
        const r = parseRef(t.habit.after);
        if (r?.kind === 'meal') hx.afterMeal = r.id;
        else if (r?.kind === 'ev') { const es = refEvents(r); if (es.length) { const e0 = Math.min(...es.map(e => effEnd[e.id] ?? e.end)); w.winStart = Math.max(w.winStart, e0); w.winEnd = Math.min(w.winEnd, e0 + 90 * MIN); } else hx.drop = true; }
        else hx.follows = followIds(t);
      }
      if (hw === 'before') {
        const r = parseRef(t.habit.before);
        if (r?.kind === 'meal') { hx.beforeMeal = r.id; hx.late = true; }
        else if (r?.kind === 'ev') { const es = refEvents(r); if (es.length) { const e0 = Math.min(...es.map(leaveFor)); w.winEnd = Math.min(w.winEnd, e0); w.winStart = Math.max(w.winStart, e0 - 90 * MIN); hx.late = true; } else hx.drop = true; }
        else if (r) { hx.beforeTasks = refTaskIds(r, t.id.split('#')[0]); hx.late = true; }
        else hx.drop = true;
      }
      const hp = t.habit ? d.pins?.['task:' + t.id] : null; // a habit you fixed at a time today
      if (hp != null) { for (const x in hx) delete hx[x]; w.winStart = hp; w.winEnd = hp + (t.min + 30) * MIN; hx.exact = true; }
      else if (hw === 'at' && t.habit.at) { const a = U.at(key, t.habit.at); w.winStart = Math.max(w.winStart, a); w.winEnd = Math.min(w.winEnd, a + Math.max(30, t.min + 15) * MIN); hx.exact = true; }
      // after a task / habit / meal
      const ar = t.afterRef;
      if (ar?.ref) {
        const [kind, rid] = ar.ref.split(':');
        if (kind === 'meal') { if (!d.meals[rid] && st.meals[rid]?.on) hx.afterRef = { meal: rid, must: !!ar.must }; }
        else if (kind === 'ev') {
          const es = refEvents({ id: rid });
          if (es.length) hx.afterRef = { at: Math.min(...es.map(e => effEnd[e.id] ?? e.end)), must: !!ar.must };
          else if (ar.must) hx.drop = true; // only after an event that isn't on today
        }
        else if (kind === 'cat') {
          const ids = S.tasks.filter(x => x.id !== t.id.split('#')[0] && !x.done && x.cat === rid).map(x => x.id);
          if (ids.length) hx.afterRef = { tasks: ids, must: !!ar.must }; else if (ar.must) hx.drop = true;
        }
        else {
          const rt = S.tasks.find(x => x.id === rid);
          const doneNow = !rt || rt.done || (rt.habit && Object.keys(d.habits || {}).some(k => k.split('#')[0] === rid));
          if (!doneNow) hx.afterRef = { task: rid, must: !!ar.must };
        }
      }
      if (prefTods(t).length) hx.prefWins = prefTods(t).filter(x => TOD[x]).map(x => [U.at(key, TOD[x][0]), U.at(key, TOD[x][1])]);
      if (offDay(t)) hx.offDay = true;
      return { id: t.id, title: t.title, remaining: Math.max(1, t.habit ? t.min : pinned ? t.remaining : t.rush ? t.remaining - (reserved[t.id] || 0) : share(t)) * MIN, first: !!t.first || inToday(t) || pinned || !!hx.exact, prio: (t.habit ? 1 : Math.max(t.prio ? 1 : t.low ? -1 : 0, urgency(t))) - (offDay(t) ? 0.5 : 0), habit: !!t.habit, ...hx, order: i,
        splittable: !pinned && t.split !== 'no' && (typeof t.split === 'number' || (st.split && t.remaining >= 45) || !!t.spread),
        minChunk: typeof t.split === 'number' ? t.split : undefined, where: t.where?.key || 'any', needs: t.needs || [], ...w,
        dueAt: t.due && t.due < key ? Infinity : dueAt(t), // a deadline still ahead today beats one already missed
        afterTask: dep && !prereqDone(dep) ? dep.id : undefined,
        withTask: t.withTask && S.tasks.some(x => x.id === t.withTask && !x.done) ? t.withTask : undefined,
        effort: t.effort, fun: !!(t.fun || t.cat === 'fun' || (t.cat && (S.categories || []).find(c => c.id === t.cat)?.fun)) };
    });
  // work/fun balance: if your list doesn't have enough fun for today, keep some evening time for yourself
  const funTarget = (+st.funMin || 0) * MIN;
  const funListed = tasks.filter(t => t.fun).reduce((a, t) => a + t.remaining, 0);
  if (funTarget && !d.noFun && funListed < funTarget) {
    tasks.push({ id: '__fun', title: 'Time for yourself', remaining: Math.max(15 * MIN, funTarget - funListed), prio: 0.5, order: 1e6,
      first: false, splittable: false, where: 'any', needs: [], fun: true, winStart: U.at(key, st.funFrom || '17:00'), winEnd: Infinity });
  }

  // things (e.g. laptop): always available at home; away only if you take them
  const things = st.things || [];
  d.carry ||= {};
  // things you pack for an event come along that day anyway
  const keptAt = th => th.at?.length ? th.at : ['home'];
  const portable = th => !th.fixed && keptAt(th).includes('home'); // you can only pack what's at home
  const thingAt = Object.fromEntries(things.map(th => [th.id, keptAt(th)]));
  const evNeeds = e => (S.eventRules?.[titleKey(e)]?.bring || []).filter(id => things.some(th => th.id === id && portable(th)));
  const packed = new Set([...active.filter(e => e.end > planStart).flatMap(evNeeds),
    ...meals.flatMap(m => m.needs).filter(id => things.some(th => th.id === id && portable(th)))]); // a meal's things get packed too
  const carried = new Set(things.filter(th => portable(th) && (packed.has(th.id) || (d.carry[th.id] ?? th.usually))).map(th => th.id));
  const busyAll = [...evBlocks.filter(b => !b.skip && !b.move), ...legs, ...(ready ? [ready] : [])];
  const awayFree = splitByZones(freeGaps(planStart, dayEnd, busyAll), zones)
    .filter(g => !['home', 'travel', '?'].includes(g.place)).reduce((a, g) => a + g.end - g.start, 0);
  if (awayFree >= 30 * MIN) for (const th of things) {
    if (!portable(th) || th.usually || th.id in d.carry || packed.has(th.id)) continue;
    if (tasks.some(t => t.needs.includes(th.id)) || meals.some(m => m.needs.includes(th.id))) questions.push({ kind: 'carry', thing: th.id, name: th.name, awayMin: Math.round(awayFree / MIN) });
  }
  if (!dry) for (const t of S.tasks) delete t.first;
  // "after a task" habits only when such a task is planned today; morning habits fit into getting ready
  const listed = new Set(tasks.map(t => t.id));
  for (let i = tasks.length - 1; i >= 0; i--) {
    const t = tasks[i];
    if (t.drop) { tasks.splice(i, 1); continue; }
    if (t.follows) { t.follows = t.follows.filter(id => listed.has(id)); if (!t.follows.length) tasks.splice(i, 1); }
    else if (t.beforeTasks) { t.beforeTasks = t.beforeTasks.filter(id => listed.has(id)); if (!t.beforeTasks.length) tasks.splice(i, 1); }
  }
  if (ready) ready.okTasks = tasks.filter(t => t.morning).map(t => t.id);

  progress('Fitting tasks…');
  const res = schedule({ planStart, dayEnd, busy: busyAll, meals, tasks, breakMin: +st.breakMin || 0, zones, carried, thingAt,
    focusMin: +st.focusMin || 30, pauseMin: st.pauseMin === undefined ? 5 : +st.pauseMin, recoverMin: 15 });
  for (const b of res.blocks) if (b.taskId === '__fun') { b.type = 'fun'; delete b.taskId; }
  for (const x of [...res.blocks, ...res.unplaced]) {
    const id = x.taskId ?? x.id;
    if (typeof id === 'string' && id.includes('#')) { const [base, occ] = id.split('#'); if ('taskId' in x) x.taskId = base; else x.id = base; x.occ = occ; }
  }
  res.unplaced = res.unplaced.filter(u => u.id !== '__fun');
  const thingName = id => things.find(th => th.id === id)?.name || id;
  for (const u of res.unplaced) {
    if (!u.nowhere) continue;
    const t = S.tasks.find(x => x.id === u.id);
    const why = [];
    if (t?.where?.key === 'home') why.push('only at home');
    else if (t?.where?.key) why.push(`only at ${t.where.label}`);
    if (t?.needs?.length) why.push(`needs ${t.needs.map(thingName).join(' and ')}`);
    if (t?.after || t?.before) why.push(t.after && t.before ? `only ${t.after}–${t.before}` : t.after ? `only after ${t.after}` : `only before ${t.before}`);
    u.reason = `${why.join(', ') || 'no time'}: no free time when that's possible today`;
  }
  for (const u of res.unplaced) {
    if (!u.waitingFor) continue;
    const dep = S.tasks.find(x => x.id === u.waitingFor);
    u.reason = u.sameDay ? `only after “${dep?.title || 'another task'}”, which isn't planned today` : `waiting for “${dep?.title || 'another task'}” to be done`;
  }
  for (const u of res.unplaced) {
    const t = S.tasks.find(x => x.id === u.id);
    if (!t?.due || t.due > key) continue;
    u.reason = t.due < key ? `overdue since ${U.dayLabel(t.due)}` : `due ${t.dueTime || 'today'}: not enough free time before then`;
    u.urgent = true;
  }
  // A task at a place you won't be at anyway: side trip there, do it, then back to the event you're at
  // if it's still on, otherwise straight on to the next trip's destination (replacing that trip).
  const errands = [];
  const legBlock = (id, legKey, title, ch, r, from, to) => ({
    type: 'travel', id, leg: legKey, title, start: ch.leave, end: ch.arrive, mode: ch.mode, summary: ch.summary, steps: ch.steps, est: ch.est,
    via: ch.via || null, from, to, options: r.options.map(o => ({ mode: o.mode, via: o.via || null, leave: o.leave, arrive: o.arrive, summary: o.summary, steps: o.steps, est: o.est })),
  });
  const travelMin = o => (o.arrive - o.leave) / MIN;
  // events where you haven't said yet whether this task can happen during them
  const undecided = id => active.filter(e => e.kind !== 'move' && !e.skip && e.end > planStart && eventRule(e).tasks === undefined
    && !(e.okTasks || []).includes(id) && !(e.noTasks || []).includes(id));
  // extra cost of a trip: minutes, with driving counted 1.5x (fuel)
  const cost = o => travelMin(o) * (o.mode === 'car' || o.mode === 'pr' ? 1.5 : 1);
  const blocksFor = id => evBlocks.filter(b => !b.skip && !b.move && !b.tasksOk && !b.okTasks.includes(id));
  const clash = (s0, e0, skip, id) => [...blocksFor(id), ...legs, ...res.blocks, ...errands]
    .some(b => b !== skip && b.start < e0 && b.end > s0);
  for (const u of [...res.unplaced]) {
    const t = S.tasks.find(x => x.id === u.id);
    if (!t?.where?.address || !(t.needs || []).every(n => carried.has(n) || (thingAt[n] || []).includes(t.where.key))) continue;
    const target = { address: t.where.address, label: t.where.label, key: t.where.key };
    const need = u.min * MIN;
    let { winStart, winEnd } = taskWindow(t);
    // the same rules as at home: deadline, blocked until a time, only after a meal / task / event
    if (t.due === key) winEnd = Math.min(winEnd, dueAt(t));
    if (t.block?.kind === 'until' && (t.block.until || today) === key && t.block.untilTime) winStart = Math.max(winStart, U.at(key, t.block.untilTime));
    if (t.afterRef?.must && t.afterRef.ref) {
      const r = parseRef(t.afterRef.ref);
      const ofTask = id => res.blocks.filter(b => b.type === 'task' && String(b.taskId).split('#')[0] === id);
      let after = null;
      if (r.kind === 'meal') { const m = res.blocks.filter(b => b.meal === r.id); if (m.length) after = Math.max(...m.map(b => b.end)); else if (d.meals[r.id]) after = -Infinity; }
      else if (r.kind === 'ev') { const es = refEvents(r); if (es.length) after = Math.min(...es.map(e => effEnd[e.id] ?? e.end)); }
      else if (r.kind === 'cat') { const ends = S.tasks.filter(x => x.cat === r.id && x.id !== t.id).map(x => ofTask(x.id)).filter(x => x.length).map(x => Math.max(...x.map(b => b.end))); if (ends.length) after = Math.min(...ends); }
      else { const rt = S.tasks.find(x => x.id === r.id); const bs = ofTask(r.id); if (bs.length) after = Math.max(...bs.map(b => b.end)); else if (!rt || rt.done) after = -Infinity; }
      if (after == null) { u.reason = `only after ${r.kind === 'meal' ? r.id : 'something'} that isn't planned today`; continue; }
      winStart = Math.max(winStart, after);
    }
    if (winEnd - winStart < need) { u.reason = `not enough time for a trip to ${t.where.label} in its allowed time`; continue; }
    const inWin = (a, b) => a >= winStart && b <= winEnd;
    const userGo = d.legModes['errand-' + t.id], userBack = d.legModes['errand-back-' + t.id];
    progress(`Trip for ${t.title}…`);
    const cands = [];

    // A) on the way: replace a trip you make anyway (e.g. work -> home becomes work -> errand -> home)
    for (const L of legs.filter(l => l.from && l.to && l.start >= planStart && !String(l.leg || '').startsWith('errand'))) {
      if (L.from.key === target.key || L.to.key === target.key) continue;
      const evb = evBlocks.find(e => e.how?.leg === L.id);
      const keep = { mode: L.mode, via: L.via }; // same vehicle as the original trip, so the car ends up where it would anyway
      const goPref = userGo ? legPref(userGo) : keep, backPref = userBack ? legPref(userBack) : keep;
      let go, back, rGo, rBack, tStart, tEnd;
      if (evb) {
        rBack = await legOptions(target, L.to, { arriveBy: L.end }, backPref, 'me');
        if (rBack.geoError) { u.reason = `couldn't find “${t.where.label}” on the map`; break; }
        back = pickOption(rBack.options, backPref, true); if (!back) continue;
        tEnd = Math.floor(back.leave / (5 * MIN)) * 5 * MIN; tStart = tEnd - need;
        rGo = await legOptions(L.from, target, { arriveBy: tStart }, goPref, 'me');
        go = pickOption(rGo.options, goPref, true);
      } else {
        rGo = await legOptions(L.from, target, { departAt: L.start }, goPref, 'me');
        if (rGo.geoError) { u.reason = `couldn't find “${t.where.label}” on the map`; break; }
        go = pickOption(rGo.options, goPref, false); if (!go) continue;
        tStart = U.ceil5(go.arrive); tEnd = tStart + need;
        rBack = await legOptions(target, L.to, { departAt: tEnd }, backPref, 'me');
        back = pickOption(rBack.options, backPref, false);
      }
      if (!go || !back || go.leave < planStart || back.arrive > dayEnd || !inWin(tStart, tEnd)) continue;
      if (clash(go.leave, back.arrive, L, t.id)) continue;
      cands.push({ kind: 'via', L, evb, go, back, rGo, rBack, tStart, tEnd, from: L.from, to: L.to, extra: cost(go) + cost(back) - cost(L) });
    }

    // B) a round trip from where you are during free time (back to the event if it's still on)
    const taken = [...blocksFor(t.id), ...legs, ...res.blocks, ...errands];
    const gaps = freeGaps(planStart, dayEnd, taken).filter(g => g.end - g.start >= need + 10 * MIN && g.end > winStart + need && g.start < winEnd).slice(0, 4);
    for (const g of gaps) {
      const zone = zones.find(z => z.start <= g.start && g.start < z.end);
      const from = zone && placeObj.get(zone.place);
      if (!from || from.key === target.key) continue;
      // car parked somewhere (not home): get around by public transport and come back to it
      const parked = !isHome(from);
      const goPref = userGo ? legPref(userGo) : {}, backPref = userBack ? legPref(userBack) : {};
      const carAt = parked && !userGo ? from : 'me';
      // leave so you arrive when the window opens, if it opens later
      let dep = U.ceil5(g.start);
      if (winStart > dep + 30 * MIN) dep = U.ceil5(winStart - 40 * MIN);
      if (dep >= g.end) continue;
      const rGo = await legOptions(from, target, { departAt: dep }, goPref, carAt);
      if (rGo.geoError) { u.reason = `couldn't find “${t.where.label}” on the map`; break; }
      const go = pickOption(rGo.options, goPref, false, carAt); if (!go) continue;
      const tStart = U.ceil5(Math.max(go.arrive, winStart)), tEnd = tStart + need;
      if (!inWin(tStart, tEnd)) continue;
      const backCar = go.mode === 'car' ? 'me' : carAt;
      const rBack = await legOptions(target, from, { departAt: tEnd }, backPref, backCar);
      const back = pickOption(rBack.options, go.mode === 'car' && !userBack ? { mode: 'car' } : backPref, false, backCar);
      if (!back || back.arrive > g.end) continue;
      const running = evBlocks.find(e => !e.skip && !e.move && e.start <= tEnd && tEnd < e.end && evPlace[e.ev] === zone.place);
      cands.push({ kind: 'round', go, back, rGo, rBack, tStart, tEnd, from, to: from, running, extra: cost(go) + cost(back) });
    }

    // least extra travel wins; on a near tie, the earlier one
    const c = cands.length ? cands.reduce((a, b) => (b.extra < a.extra - 5 || (Math.abs(b.extra - a.extra) <= 5 && b.go.leave < a.go.leave)) ? b : a) : null;
    // would a quick trip during an event (not yet allowed) be clearly better? then ask
    for (const e of undecided(t.id)) {
      const from = placeObj.get(evPlace[e.id]);
      if (!from || from.key === target.key) continue;
      const s0 = Math.max(e.start, planStart), mid = U.ceil5(s0 + (e.end - s0) / 2 - need / 2);
      const rT = await legOptions(from, target, { departAt: mid }, {}, from);
      const go = pickOption(rT.options, {}, false, from);
      if (!go || go.arrive + need + (go.arrive - go.leave) > e.end) continue;
      if (!c || 2 * cost(go) + 10 < c.extra) { questions.push({ kind: 'taskDuring', task: t.id, name: t.title, ev: e.id, trip: Math.round(travelMin(go)) }); break; }
    }
    if (!c) { if (!/on the map/.test(u.reason || '')) u.reason = `no free time for a trip to ${t.where.label} and back`; continue; }
    const goB = legBlock('tr-e-' + t.id, 'errand-' + t.id, `To ${t.where.label}`, c.go, c.rGo, c.from, target);
    const taskB = { type: 'task', taskId: t.id, title: t.title, start: c.tStart, end: c.tEnd, errand: true };
    const backTitle = c.kind === 'via' ? c.L.title : `Back to ${c.running ? c.running.title : c.from.label}`;
    const backB = legBlock('tr-eb-' + t.id, 'errand-back-' + t.id, backTitle, c.back, c.rBack, target, c.to);
    if (c.kind === 'via') {
      legs.splice(legs.indexOf(c.L), 1);
      if (c.evb) c.evb.how = { leg: backB.id, leave: goB.start, mode: c.back.mode, summary: `${t.where.label} first, then ${c.back.summary}`, steps: [...c.go.steps, { type: 'park', text: `${t.title} (${U.dur(need / MIN)})` }, ...c.back.steps] };
    }
    errands.push(goB, taskB, backB);
    res.unplaced.splice(res.unplaced.indexOf(u), 1);
  }
  // could this task happen where the event is? (a shower doesn't fit into a meeting at the office)
  const HOME_WHEN = ['wake', 'bed', 'home'];
  const couldBeThere = (t, e) => {
    const at = evPlace[e.id]; if (!at) return true;   // where it is isn't known (or it's online): ask
    const needPlace = t.where?.key || (t.habit && [t.habit.when].flat().some(w => HOME_WHEN.includes(w)) ? 'home' : null);
    if (needPlace && needPlace !== at) return false;
    return (t.needs || []).every(n => carried.has(n) || (thingAt[n] || []).includes(at));
  };
  for (const u of res.unplaced) {
    const t = S.tasks.find(x => x.id === u.id);
    if (!t || t.where?.address || questions.some(q => q.kind === 'taskDuring' && q.task === t.id)) continue;
    const e = undecided(t.id).find(e => e.end - Math.max(e.start, planStart) >= u.min * MIN && couldBeThere(t, e));
    if (e) questions.push({ kind: 'taskDuring', task: t.id, name: t.title, ev: e.id });
  }
  res.blocks.push(...errands.filter(b => b.type === 'task'));
  legs.push(...errands.filter(b => b.type === 'travel'));

  for (const b of res.blocks) {
    if (b.errand) continue;
    const ev = evBlocks.find(e => !e.skip && !e.move && e.start < b.end && e.end > b.start);
    if (ev && !b.during) b.during = ev.title;
  }
  // "Bring X": things a task away from home needs, noted on the trip out of home before it
  const bringTop = new Set();
  for (const b of [...res.blocks, ...evBlocks.filter(e => !e.skip && e.end > planStart)]) {
    const t = b.taskId && S.tasks.find(x => x.id === b.taskId);
    const ev = b.type === 'event' && active.find(e => e.id === b.ev);
    const ids = ev ? evNeeds(ev) : b.type === 'meal' ? (st.meals[b.meal]?.needs || []) : t?.needs || [];
    if (ev && ids.length) b.bring = ids.map(id => things.find(th => th.id === id).name);
    const place = b.errand ? (S.tasks.find(x => x.id === b.taskId)?.where?.key || 'away') : zones.find(z => z.start <= b.start && b.start < z.end)?.place;
    if (!place || place === 'home') continue;
    // only what you'd pack: kept at home, can be taken, and not already where you're going
    const need = ids.map(id => things.find(th => th.id === id)).filter(th => th && portable(th) && !keptAt(th).includes(place));
    if (!need.length) continue;
    const out = legs.filter(l => isHome(l.from) && l.start <= b.start).sort((a, c) => c.start - a.start)[0];
    const backHome = out && legs.some(l => isHome(l.to) && l.end > out.start && l.end <= b.start);
    if (out && !backHome) { out.bring = [...new Set([...(out.bring || []), ...need.map(th => th.name)])]; }
    else if (!out) need.forEach(th => bringTop.add(th.name));
  }
  if (!dry) for (const [k, dd] of Object.entries(S.days)) if (k > key && dd.plan) dd.plan.stale = true;
  const blocks = [...history, ...evBlocks, ...legs, ...(ready ? [ready] : []), ...res.blocks.map(b => ({ ...b, id: `${b.type}-${b.taskId || b.meal}-${b.part || 0}-${U.uid()}` }))]
    .sort((a, b) => a.start - b.start || (a.type === 'event' ? -1 : 1));

  return {
    blocks, planStart, dayEnd, questions, warnings: [...new Set([...warnings, ...res.warnings])],
    unplaced: res.unplaced, bring: [...bringTop], wake, unblocks: (() => {
      // moments a blocked task becomes available today, to show on the timeline
      const out = [];
      for (const t of S.tasks) {
        const b = t.block; if (!b || t.done) continue;
        if (b.kind === 'until' && (b.until || today) === key && b.untilTime) out.push({ at: U.at(key, b.untilTime), title: t.title, id: t.id });
        if (b.kind === 'task') {
          const pre = res.blocks.filter(x => x.type === 'task' && x.taskId === b.task);
          const dep = S.tasks.find(x => x.id === b.task);
          if (pre.length && dep) out.push({ at: Math.max(...pre.map(x => x.end)), title: t.title, id: t.id, after: dep.title });
        }
      }
      return out.filter(u => u.at >= dayStart && u.at <= dayEnd).sort((a, c) => a.at - c.at);
    })(), wakeAt, bedAt: dayEnd, allDay: d.events.filter(e => e.allDay).map(e => e.title),
    createdAt: now, origin: origin?.label || null, zones,
  };
}

/**
 * Does a habit with a frequency come up on this day? Spread out: not within a few days of the last time
 * (done, or already planned on an earlier day), and not more often than asked in a week (Monday to Sunday).
 */
export function habitDueOn(t, key) {
  const f = t.habit?.freq; if (!f) return true;
  const weeks = f.weeks || 1, times = f.times || 1, gap = Math.max(1, Math.floor(7 * weeks / times)), today = U.todayKey();
  const happened = k => {
    const d = S.days[k]; if (!d) return false;
    if (Object.keys(d.habits || {}).some(h => h.split('#')[0] === t.id)) return true;
    return k >= today && !!d.plan?.blocks?.some(b => b.type === 'task' && String(b.taskId).split('#')[0] === t.id && !b.skip);
  };
  for (let i = 1; i < gap; i++) if (happened(U.addDays(key, -i))) return false;
  if (weeks === 1) {
    const back = (new Date(U.at(key, '12:00')).getDay() + 6) % 7;   // days since Monday
    let n = 0; for (let i = 1; i <= back; i++) if (happened(U.addDays(key, -i))) n++;
    if (n >= times) return false;
  }
  return true;
}
