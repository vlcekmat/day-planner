import { S, save } from './store.js';
import { MIN, fmt, dur } from './util.js';

const API = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const FIELDS = 'routes.duration,routes.legs.steps.travelMode,routes.legs.steps.staticDuration,routes.legs.steps.transitDetails,geocodingResults';
export const MODE_LABEL = { best: 'Fastest', car: 'Car', transit: 'Public transport', pr: 'Car + public transport', walk: 'Walk', bike: 'Bike' };
export const VEHICLES = [['BUS', 'Bus'], ['TRAIN', 'Train'], ['LIGHT_RAIL', 'Tram'], ['SUBWAY', 'Metro']];
const GMODE = { car: 'DRIVE', transit: 'TRANSIT', walk: 'WALK', bike: 'BICYCLE' };

const wp = p => p.lat != null ? { location: { latLng: { latitude: p.lat, longitude: p.lng } } } : { address: p.address };
export const pkey = p => p.lat != null ? `${p.lat.toFixed(3)},${p.lng.toFixed(3)}` : String(p.address).toLowerCase().trim();
const secs = s => (parseInt(s) || 0) * 1000;
const KIND = { SUBWAY: 'Metro', METRO_RAIL: 'Metro', BUS: 'Bus', INTERCITY_BUS: 'Bus', TROLLEYBUS: 'Trolleybus', TRAM: 'Tram', LIGHT_RAIL: 'Tram', FERRY: 'Ferry', CABLE_CAR: 'Cable car', FUNICULAR: 'Funicular' };
const lineLabel = td => `${KIND[td.transitLine?.vehicle?.type] || 'Train'} ${td.transitLine?.nameShort || td.transitLine?.name || ''}`.trim();
const mins = ms => Math.max(1, Math.round(ms / MIN));

/** Short one-line summary from a list of steps. */
export function summarize(steps) {
  return steps.filter(s => s.type !== 'park' && !(s.type === 'walk' && s.min < 3))
    .map(s => s.type === 'transit' ? s.line : `${MODE_LABEL[s.type] || s.type} ${dur(s.min)}`).join(' → ');
}

async function google(mode, from, to, { arriveBy, departAt, vehicles }) {
  const soon = Date.now() + MIN;
  const body = { origin: wp(from), destination: wp(to), travelMode: GMODE[mode], languageCode: navigator.language || 'en', units: 'METRIC' };
  const rc = (navigator.language || '').split('-')[1];
  if (rc) body.regionCode = rc.toLowerCase();
  if (mode === 'transit') {
    if (vehicles?.length) body.transitPreferences = { allowedTravelModes: vehicles };
    if (arriveBy != null && arriveBy > soon + 5 * MIN) body.arrivalTime = new Date(arriveBy).toISOString();
    else body.departureTime = new Date(Math.max(departAt ?? soon, soon)).toISOString();
  } else if (mode === 'car') {
    body.routingPreference = 'TRAFFIC_AWARE';
    body.departureTime = new Date(Math.max(departAt ?? arriveBy - 30 * MIN, soon)).toISOString();
  }
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': S.settings.apiKey, 'X-Goog-FieldMask': FIELDS }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j.error?.message || `HTTP ${r.status}`;
    if (r.status === 400 && /geocod|address|waypoint|location/i.test(msg)) return { error: 'geocode', side: 'destination' };
    throw new Error(msg);
  }
  const g = j.geocodingResults || {};
  for (const side of ['origin', 'destination']) if (g[side]?.geocoderStatus?.code) return { error: 'geocode', side };
  const partial = !!g.destination?.partialMatch;
  const route = j.routes?.[0];
  if (!route) return { error: 'noroute', partial };
  const total = secs(route.duration);
  const raw = (route.legs || []).flatMap(l => l.steps || []);
  const ti = raw.map((s, i) => s.transitDetails ? i : -1).filter(i => i >= 0);
  let leave, arrive;
  const steps = [];
  if (mode === 'transit' && ti.length) {
    let walk = 0;
    for (const s of raw) {
      const td = s.transitDetails;
      if (!td) { walk += secs(s.staticDuration); continue; }
      if (walk >= MIN) steps.push({ type: 'walk', min: mins(walk), text: `Walk ${dur(mins(walk))}` });
      walk = 0;
      const sd = td.stopDetails || {}, dep = Date.parse(sd.departureTime), arr = Date.parse(sd.arrivalTime);
      steps.push({
        type: 'transit', line: lineLabel(td), min: mins(arr - dep),
        text: `${lineLabel(td)}${td.headsign ? ` (towards ${td.headsign})` : ''}: ${sd.departureStop?.name || '?'} ${fmt(dep)} → ${sd.arrivalStop?.name || '?'} ${fmt(arr)}`,
      });
    }
    if (walk >= MIN) steps.push({ type: 'walk', min: mins(walk), text: `Walk ${dur(mins(walk))}` });
    const first = raw[ti[0]].transitDetails.stopDetails, last = raw[ti.at(-1)].transitDetails.stopDetails;
    const walkBefore = raw.slice(0, ti[0]).reduce((a, s) => a + secs(s.staticDuration), 0);
    const walkAfter = raw.slice(ti.at(-1) + 1).reduce((a, s) => a + secs(s.staticDuration), 0);
    leave = Date.parse(first.departureTime) - walkBefore;
    arrive = Date.parse(last.arrivalTime) + walkAfter;
  } else {
    leave = departAt != null ? Math.max(departAt, Date.now()) : arriveBy - total;
    arrive = leave + total;
    const m = mode === 'transit' ? 'walk' : mode;
    steps.push({ type: m, min: mins(total), text: m === 'car' ? `Drive ${dur(mins(total))} (with current traffic)` : `${MODE_LABEL[m]} ${dur(mins(total))}` });
  }
  return { mode, leave, arrive, steps, partial };
}

// ---- the iPhone app: Apple Maps search and travel times (set by the app; the web app never sets it) ----
let native = null; // { geocode(text, near) -> {lat,lng} | null, route(mode, from, to, opt) -> {seconds} | {error},
                   //   transit?(from, to, opt) -> {leave, arrive, legs: [{kind: 'walk'|'ride', dep, arr, line, headsign, from, to}]} | null }
export const useNativeMaps = n => { native = n; };

async function apple(mode, from, to, { arriveBy, departAt }) {
  const [a, b] = await Promise.all([geocode(from), geocode(to)]);
  if (!a) return { error: 'geocode', side: 'origin' };
  if (!b) return { error: 'geocode', side: 'destination' };
  const soon = Date.now() + MIN;
  if (mode === 'transit' && native.transit) { // a timetable on the phone (e.g. PID in Prague): real lines and departures
    const j = await native.transit(a, b, arriveBy != null ? { arriveBy } : { departAt: Math.max(departAt ?? soon, soon) }).catch(() => null);
    if (j) return timetableRoute(j);
  }
  const r = await native.route(mode, a, b, arriveBy != null ? { arriveBy: Math.max(arriveBy, soon) } : { departAt: Math.max(departAt ?? soon, soon) });
  if (r.error) return { error: r.error === 'geocode' ? 'geocode' : 'noroute' };
  const total = Math.round(r.seconds / 60) * MIN || MIN;
  const leave = departAt != null ? Math.max(departAt, Date.now()) : arriveBy - total;
  // Apple gives a public transport time but not the lines; short trips may simply be walks
  const m = mode === 'transit' && km(a, b) < 1.2 ? 'walk' : mode;
  const label = m === 'car' ? `Drive ${dur(mins(total))}` : m === 'transit' ? `Public transport ${dur(mins(total))}` : `${MODE_LABEL[m]} ${dur(mins(total))}`;
  return { mode, leave, arrive: leave + total, steps: [{ type: m, min: mins(total), line: m === 'transit' ? label : undefined, text: label }] };
}

/** A journey from the phone's timetable as travel steps (same shape as Google's). */
function timetableRoute(j) {
  const steps = []; let walk = 0;
  for (const l of j.legs) {
    if (l.kind === 'walk') { walk += l.arr - l.dep; continue; }
    if (walk >= MIN) steps.push({ type: 'walk', min: mins(walk), text: `Walk ${dur(mins(walk))}` });
    walk = 0;
    steps.push({ type: 'transit', line: l.line, min: mins(l.arr - l.dep), src: j.source,
      text: `${l.line}${l.headsign ? ` (towards ${l.headsign})` : ''}: ${l.from} ${fmt(l.dep)} → ${l.to} ${fmt(l.arr)}` });
  }
  if (walk >= MIN) steps.push({ type: 'walk', min: mins(walk), text: `Walk ${dur(mins(walk))}` });
  if (!steps.length) steps.push({ type: 'walk', min: mins(j.arrive - j.leave), text: `Walk ${dur(mins(j.arrive - j.leave))}` });
  return { mode: 'transit', leave: j.leave, arrive: j.arrive, steps };
}

// ---- fallback: straight-line estimate via OpenStreetMap geocoding (no key needed) ----
let geoQueue = Promise.resolve();
const geoFailed = new Map(), geoPending = new Map(); // lookups that failed recently (not saved) / in progress
export async function geocode(p) {
  if (p.lat != null) return p;
  const k = pkey(p);
  if (k in S.geo) return S.geo[k] || null;
  if (Date.now() - (geoFailed.get(k) || 0) < 10 * 60e3) return null; // don't ask again for a while
  if (geoPending.has(k)) return geoPending.get(k);
  if (native) { // Apple Maps search: no shared rate limit to respect
    const near = S.geo[String(S.settings.home).toLowerCase().trim()] || null; // prefer places near home ("Café X" nearby)
    const job = native.geocode(p.address, near).then(r => { S.geo[k] = r ? { lat: r.lat, lng: r.lng } : 0; save(); return S.geo[k] || null; },
      e => { geoFailed.set(k, Date.now()); throw e; }).finally(() => geoPending.delete(k));
    geoPending.set(k, job); return job;
  }
  const job = geoQueue.then(async () => {
    try {
      // bias results towards home so "Café X" finds the one nearby
      const h = S.geo[String(S.settings.home).toLowerCase().trim()];
      const bias = h ? `&viewbox=${h.lng - 1},${h.lat + .7},${h.lng + 1},${h.lat - .7}` : '';
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1${bias}&q=${encodeURIComponent(p.address)}`);
      if (!r.ok) throw new Error('Address lookup failed (' + r.status + ')');
      const j = await r.json();
      S.geo[k] = j[0] ? { lat: +j[0].lat, lng: +j[0].lon } : 0;
      save();
      return S.geo[k] || null;
    } catch (e) {
      geoFailed.set(k, Date.now()); throw e;
    } finally {
      geoPending.delete(k);
      await new Promise(r => setTimeout(r, 1100)); // usage policy: max 1 request a second, failed ones too
    }
  });
  geoPending.set(k, job);
  geoQueue = job.catch(() => {});
  return job;
}
export function km(a, b) {
  const R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
async function estimate(mode, from, to, { arriveBy, departAt }) {
  if (S.settings.home) await geocode({ address: S.settings.home }).catch(() => {});
  const [a, b] = await Promise.all([geocode(from), geocode(to)]);
  if (!a) return { error: 'geocode', side: 'origin' };
  if (!b) return { error: 'geocode', side: 'destination' };
  const d = km(a, b);
  const min = mode === 'car' ? 4 + d * 1.3 / (d < 3 ? 20 : d < 15 ? 35 : d < 60 ? 60 : 85) * 60
    : mode === 'walk' ? d * 1.3 * 12
    : mode === 'bike' ? 2 + d * 1.3 * 4
    : d < 1.2 ? d * 13 : 10 + d * 1.4 / (d < 10 ? 18 : d < 50 ? 35 : 55) * 60;
  const total = Math.round(min / 5) * 5 * MIN || 5 * MIN;
  const leave = departAt != null ? departAt : arriveBy - total;
  const m = mode === 'transit' && d < 1.2 ? 'walk' : mode;
  return { mode, leave, arrive: leave + total, est: true, steps: [{ type: m === 'transit' ? 'transit' : m, min: total / MIN, line: `Public transport ~${dur(total / MIN)}`, text: `${MODE_LABEL[m]} about ${dur(total / MIN)} (rough estimate)` }] };
}

async function cached(fn, mode, from, to, opt) {
  const t = opt.arriveBy != null ? 'a' + Math.round(opt.arriveBy / (10 * MIN)) : 'd' + Math.round(opt.departAt / (10 * MIN));
  const k = [fn === google ? 'g' : fn === apple ? 'm' : 'e', mode, pkey(from), pkey(to), t, (opt.vehicles || []).join('+')].join('|');
  const c = S.routeCache[k];
  if (c && Date.now() - c.ts < (fn === estimate ? 600 : 20) * MIN) return c.r;
  const r = await fn(mode, from, to, opt);
  if (!r.error || r.error === 'geocode') { S.routeCache[k] = { ts: Date.now(), r }; save(); }
  return r;
}

/**
 * All travel options between two places.
 * opt: {arriveBy} or {departAt}; pref: {mode, via, vehicles}; carAt: 'me' | 'left' | {name,address} (parked at a transfer point)
 */
export async function legOptions(from, to, opt, pref = {}, carAt = 'me') {
  const out = { options: [], geoError: null, partial: false, apiError: null };
  const vehicles = pref.vehicles?.length ? pref.vehicles : null;
  const run = async (mode, a, b, o) => {
    if (S.settings.apiKey) {
      try { return await cached(google, mode, a, b, o); } catch (e) { out.apiError = e.message; }
    } else if (native) {
      try { const r = await cached(apple, mode, a, b, o); if (r.error !== 'noroute') return r; } catch { /* fall back to the estimate */ }
    }
    try { return await cached(estimate, mode, a, b, o); } catch { return { error: 'fail' }; }
  };
  const hasCar = S.settings.hasCar !== false;
  const base = ['transit'];
  if (hasCar) base.push('car');
  if (pref.mode === 'walk' || pref.mode === 'bike') base.push(pref.mode);
  const res = await Promise.all(base.map(m => run(m, from, to, { ...opt, vehicles: m === 'transit' ? vehicles : null })));
  for (const r of res) {
    if (r.error === 'geocode') out.geoError = r.side || 'destination';
    if (r.partial) out.partial = true;
    if (!r.error) out.options.push(r);
  }
  if (out.geoError) return out;

  // car + public transport via transfer points
  const pb = (+S.settings.parkBuffer || 5) * MIN;
  const spots = [...(S.settings.prSpots || []).filter(s => s.address)];
  if (pref.via?.address && !spots.some(s => pkey(s) === pkey(pref.via))) spots.push(pref.via);
  const parked = carAt && typeof carAt === 'object' ? carAt : null;
  if (hasCar) for (const sp of parked ? [parked] : spots) {
    const spot = { address: sp.address }, name = sp.name || sp.address;
    const park = { type: 'park', min: pb / MIN, text: `Park at ${name}` };
    const tOpt = o => ({ ...o, vehicles });
    let o;
    if (!parked) { // drive to the station first, then public transport
      if (opt.arriveBy != null) {
        const t = await run('transit', spot, to, tOpt(opt)); if (t.error) continue;
        const d = await run('car', from, spot, { arriveBy: t.leave - pb }); if (d.error) continue;
        o = { leave: d.leave, arrive: t.arrive, steps: [{ ...d.steps[0], text: `Drive to ${name} (${dur(d.steps[0].min)})` }, park, ...t.steps], est: d.est || t.est };
      } else {
        const d = await run('car', from, spot, opt); if (d.error) continue;
        const t = await run('transit', spot, to, tOpt({ departAt: d.arrive + pb })); if (t.error) continue;
        o = { leave: d.leave, arrive: t.arrive, steps: [{ ...d.steps[0], text: `Drive to ${name} (${dur(d.steps[0].min)})` }, park, ...t.steps], est: d.est || t.est };
      }
      if (o.steps.some(x => x.type === 'transit')) out.options.push({ mode: 'pr', dir: 'out', via: { name: sp.name, address: sp.address }, ...o });
    } else { // car is parked at the station: public transport there, then drive
      const pick = { type: 'park', min: pb / MIN, text: `Pick up your car at ${name}` };
      if (opt.arriveBy != null) {
        const d = await run('car', spot, to, opt); if (d.error) continue;
        const t = await run('transit', from, spot, tOpt({ arriveBy: d.leave - pb })); if (t.error) continue;
        o = { leave: t.leave, arrive: d.arrive, steps: [...t.steps, pick, { ...d.steps[0], text: `Drive from ${name} (${dur(d.steps[0].min)})` }], est: d.est || t.est };
      } else {
        const t = await run('transit', from, spot, tOpt(opt)); if (t.error) continue;
        const d = await run('car', spot, to, { departAt: t.arrive + pb }); if (d.error) continue;
        o = { leave: t.leave, arrive: d.arrive, steps: [...t.steps, pick, { ...d.steps[0], text: `Drive from ${name} (${dur(d.steps[0].min)})` }], est: d.est || t.est };
      }
      if (o.steps.some(x => x.type === 'transit') || parked) out.options.push({ mode: 'pr', dir: 'back', via: { name: sp.name, address: sp.address }, ...o });
    }
  }
  for (const o of out.options) o.summary = summarize(o.steps);
  return out;
}

/** Choose the option to use: explicit per-trip choice, else default preference, respecting where the car is. */
export function pickOption(options, pref, byArrival, carAt = 'me', needCar = false) {
  if (!options.length) return null;
  if (pref?.mode) {
    const m = options.find(o => o.mode === pref.mode && (!pref.via || pkey(o.via || {}) === pkey(pref.via)));
    if (m) return m;
  }
  let cands = options;
  if (carAt === 'left') cands = options.filter(o => o.mode !== 'car' && o.mode !== 'pr');
  else if (carAt && typeof carAt === 'object') {
    cands = options.filter(o => o.mode !== 'car');
    // going home: collect the car from where it's parked
    if (needCar && cands.some(o => o.mode === 'pr')) cands = cands.filter(o => o.mode === 'pr');
  }
  if (!cands.length) cands = options;
  const def = S.settings.mode;
  if (def && def !== 'best') { const m = cands.find(o => o.mode === def); if (m) return m; }
  return byArrival ? cands.reduce((a, b) => b.leave > a.leave ? b : a) : cands.reduce((a, b) => b.arrive < a.arrive ? b : a);
}

/** Where is the car after taking this option? */
export function carAfter(option, carAt) {
  if (!option) return carAt;
  if (option.mode === 'car') return 'me';
  if (option.mode === 'pr') return option.dir === 'out' ? option.via : 'me';
  return carAt === 'me' ? 'left' : carAt;
}

export function navUrl(from, to, mode) {
  const s = p => p.lat != null ? `${p.lat},${p.lng}` : p.address;
  const tm = { car: 'driving', walk: 'walking', bike: 'bicycling' }[mode] || 'transit';
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(s(from))}&destination=${encodeURIComponent(s(to))}&travelmode=${tm}`;
}

export async function testKey() {
  return google('car', { address: 'Václavské náměstí, Praha' }, { address: 'Brno hlavní nádraží' }, { departAt: Date.now() + 5 * MIN });
}
