const KEY = 'dayplanner.v1';

export const defaults = () => ({
  settings: {
    home: '', useGps: true, hasCar: true, apiKey: '', mode: 'best', buffer: 5,
    dayStart: '07:00', dayEnd: '22:00', breakMin: 5, prepMin: 60, planDays: 7, focusMin: 30, pauseMin: 5, funMin: 60, funFrom: '17:00', split: true, returnHome: true,
    defaultTaskMin: 30, relay: '', icalFeeds: [],
    things: [{ id: 'laptop', name: 'Laptop', usually: false }], parkBuffer: 5, prSpots: [],
    meals: {
      breakfast: { on: true, from: '07:00', to: '09:30', at: '07:30', dur: 20 },
      lunch: { on: true, from: '11:30', to: '14:00', at: '12:15', dur: 30 },
      dinner: { on: true, from: '18:00', to: '20:30', at: '18:45', dur: 30 },
    },
    onboarded: false,
  },
  places: {},     // remembered answers: "title:<name>" or "<location text>" -> {type,address,label}
  verified: {},   // location strings confirmed findable
  geo: {},        // geocode cache for estimates
  tasks: [],
  days: {},
  routeCache: {},
  sync: { at: 0, count: 0, error: null },
});

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
function merge(d, r) {
  if (!isObj(r)) return d;
  for (const k of Object.keys(r)) d[k] = isObj(d[k]) && isObj(r[k]) ? merge(d[k], r[k]) : r[k];
  return d;
}

function load() {
  let s;
  try { s = merge(defaults(), JSON.parse(localStorage.getItem(KEY))); } catch { s = defaults(); }
  // prune old days & stale route cache
  const cutoff = Date.now() - 45 * 864e5;
  for (const k of Object.keys(s.days)) if (new Date(k).getTime() < cutoff) delete s.days[k];
  for (const [k, v] of Object.entries(s.routeCache)) if (Date.now() - v.ts > 864e5) delete s.routeCache[k];
  return s;
}

export const S = load();
let timer;
export function saveNow() { clearTimeout(timer); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { console.error(e); } }
export function save() { clearTimeout(timer); timer = setTimeout(saveNow, 120); }
export function replaceAll(data) {
  const fresh = merge(defaults(), data);
  for (const k of Object.keys(S)) delete S[k];
  Object.assign(S, fresh);
  saveNow();
}
export function getDay(key) {
  return (S.days[key] ||= { events: [], meals: {}, plan: null, okPairs: [], okLate: [], legModes: {} });
}
addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
