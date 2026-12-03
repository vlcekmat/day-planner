import { S, getDay } from './store.js';
import * as U from './util.js';
import { schedule } from './planner.js';
import { legOptions, pickOption, carAfter } from './travel.js';

export const legPref = v => !v ? {} : typeof v === 'string' ? { mode: v } : v;

const { MIN } = U;
export const MEALS = [
  { k: 'breakfast', name: 'Breakfast' },
  { k: 'lunch', name: 'Lunch' },
  { k: 'dinner', name: 'Dinner' },
];
const ONLINE_RE = /(https?:\/\/|www\.|zoom|teams|meet\.google|webex|skype|discord|online|hangouts?|facetime|\bcall\b)/i;

export const locText = ev => (ev.location || '').replace(/\s*\n\s*/g, ', ').trim();
export const locKey = ev => U.norm(locText(ev));
export const titleKey = ev => 'title:' + U.norm(ev.title);

/** What we know about where an event happens: {type: home|addr|online|same|unknown, address?} */
export function placeFor(ev) {
  if (ev.place) return ev.place;
  const loc = locText(ev);
  if (!loc) return S.places[titleKey(ev)] || { type: 'unknown' };
  if (S.places[locKey(ev)]) return S.places[locKey(ev)];
  if (ONLINE_RE.test(loc)) return { type: 'online' };
  return ev.geo ? { type: 'addr', address: loc, lat: ev.geo.lat, lng: ev.geo.lng } : { type: 'addr', address: loc };
}
export function toRoute(p) {
  if (p.type === 'home') return S.settings.home ? { address: S.settings.home, label: 'Home', key: 'a:' + U.norm(S.settings.home) } : null;
  if (p.type === 'addr' && p.address) return { address: p.address, label: p.label || p.address.split(',')[0], key: 'a:' + U.norm(p.address), ...(p.lat != null ? { lat: p.lat, lng: p.lng } : {}) };
  return null;
}
const same = (a, b) => a && b && a.key === b.key;

export async function buildPlan(key, progress = () => {}) {
  const st = S.settings, d = getDay(key), now = Date.now(), today = U.todayKey(), isToday = key === today;
  const dayStart = U.at(key, st.dayStart);
  let dayEnd = U.at(key, st.dayEnd);
  if (dayEnd <= dayStart) dayEnd += 864e5;
  const planStart = isToday ? Math.max(dayStart, U.ceil5(now)) : key < today ? dayEnd : dayStart;
  if (planStart > dayEnd) dayEnd = planStart;

  // what already happened stays as history
  const history = (d.plan?.blocks || [])
    .filter(b => b.start < planStart && ((b.type === 'travel' && b.end <= planStart) || ((b.type === 'task' || b.type === 'meal') && b.done)))
    .map(b => b.doneAt && b.doneAt > b.start && b.doneAt < b.end ? { ...b, end: Math.max(b.doneAt, b.start + 5 * MIN) } : b);

  const questions = [], warnings = [];
  const timed = d.events.filter(e => !e.allDay).sort((a, b) => a.start - b.start);
  const active = timed.filter(e => !e.skip);

  // time conflicts
  for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) {
    const a = active[i], b = active[j];
    if (b.start >= a.end || a.end <= planStart) continue;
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

  // travel legs between events
  const legs = [], effEnd = {};
  let loc = origin, prevEnd = planStart, prevEv = null, carAt = 'me', carLeftKey = null;
  const hows = {};
  const moveCar = ch => {
    const next = carAfter(ch, carAt);
    if (next === 'left' && carAt === 'me') carLeftKey = loc?.key;
    carAt = next;
  };
  const after = ev => { prevEnd = Math.max(prevEnd, ev.end); prevEv = ev; };
  for (const ev of active.filter(e => e.end > planStart)) {
    const p = placeFor(ev);
    if (p.type === 'unknown') { questions.push({ kind: 'where', ev: ev.id }); after(ev); continue; }
    const dest = toRoute(p);
    if (!dest) { after(ev); continue; } // online / same place
    if (ev.start <= planStart || !loc || same(loc, dest) || history.some(b => b.type === 'travel' && b.leg === ev.id)) { loc = dest; after(ev); continue; }

    progress(`Travel to ${ev.title}…`);
    if (carAt === 'left' && loc.key === carLeftKey) carAt = 'me';
    const pref = legPref(d.legModes[ev.id]);
    const r = await legOptions(loc, dest, { arriveBy: ev.start - st.buffer * MIN }, pref, carAt);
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
      type: 'travel', id: 'tr-' + ev.id, leg: ev.id, title: `To ${ev.title}`, start: ch.leave, end: ch.arrive,
      mode: ch.mode, summary: ch.summary, steps: ch.steps, est: ch.est, via: ch.via || null, pref,
      from: loc, to: dest, options: r.options.map(o => ({ mode: o.mode, via: o.via || null, leave: o.leave, arrive: o.arrive, summary: o.summary, steps: o.steps, est: o.est })),
    };
    if (ch.leave < prevEnd) {
      const prevRunning = !!prevEv && prevEv.end > planStart;
      if (prevRunning && prevEv.leaveEarly) {
        effEnd[prevEv.id] = Math.max(prevEv.start, ch.leave);
      } else {
        const len = ch.arrive - ch.leave, newArrive = prevEnd + len, late = Math.round((newArrive - ev.start) / MIN);
        blk.start = prevEnd; blk.end = newArrive;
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

  const evBlocks = timed.map(e => ({
    type: 'event', id: 'ev-' + e.id, ev: e.id, title: e.title, start: e.start, end: effEnd[e.id] ?? e.end,
    location: locText(e), place: placeFor(e).type, skip: !!e.skip,
    how: hows[e.id] ? { leg: hows[e.id].id, leave: hows[e.id].start, mode: hows[e.id].mode, summary: hows[e.id].summary, steps: hows[e.id].steps, warn: hows[e.id].warn } : null,
  }));

  // meals
  const meals = [];
  for (const m of MEALS) {
    const c = st.meals[m.k];
    if (!c?.on || d.meals[m.k] || history.some(b => b.meal === m.k)) continue;
    const winStart = U.at(key, c.from);
    let winEnd = U.at(key, c.to);
    if (isToday && now > winEnd) { if (now < winEnd + 90 * MIN) winEnd = planStart + 60 * MIN; else continue; }
    meals.push({ key: m.k, name: m.name, winStart, winEnd, pref: U.at(key, c.at), dur: c.dur * MIN });
  }

  // tasks
  const tasks = S.tasks
    .filter(t => !t.done && (!t.notBefore || t.notBefore <= key))
    .map((t, i) => ({ id: t.id, title: t.title, remaining: Math.max(5, t.remaining) * MIN, prio: t.prio ? 1 : 0, order: i, first: !!t.first, splittable: st.split && t.remaining >= 45 }));
  for (const t of S.tasks) delete t.first;

  progress('Fitting tasks…');
  const res = schedule({ planStart, dayEnd, busy: [...evBlocks.filter(b => !b.skip), ...legs], meals, tasks, breakMin: +st.breakMin || 0 });
  const blocks = [...history, ...evBlocks, ...legs, ...res.blocks.map(b => ({ ...b, id: `${b.type}-${b.taskId || b.meal}-${b.part || 0}-${U.uid()}` }))]
    .sort((a, b) => a.start - b.start || (a.type === 'event' ? -1 : 1));

  return {
    blocks, planStart, dayEnd, questions, warnings: [...new Set([...warnings, ...res.warnings])],
    unplaced: res.unplaced, allDay: d.events.filter(e => e.allDay).map(e => e.title),
    createdAt: now, origin: origin?.label || null,
  };
}
