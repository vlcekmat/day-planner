export const MIN = 60000;
export const pad = n => String(n).padStart(2, '0');
export const keyOf = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const todayKey = () => keyOf(Date.now());
export const at = (key, hm) => {
  const [y, m, d] = key.split('-').map(Number);
  const [h, mi] = String(hm || '0:0').split(':').map(Number);
  return new Date(y, m - 1, d, h || 0, mi || 0).getTime();
};
export const addDays = (key, n) => { const [y, m, d] = key.split('-').map(Number); return keyOf(new Date(y, m - 1, d + n)); };
export const ceil5 = t => Math.ceil(t / (5 * MIN)) * 5 * MIN;
/** Language for dates and times, set from Settings > Appearance. */
export let LOC = [];
export const setLoc = l => { LOC = l; };
export const fmt = t => new Date(t).toLocaleTimeString(LOC, { hour: 'numeric', minute: '2-digit' });
export const dur = min => {
  min = Math.max(0, Math.round(min));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
};
export const uid = () => Math.random().toString(36).slice(2, 10);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Whole days from key a to key b (b - a). */
export const daysBetween = (a, b) => Math.round((at(b, '12:00') - at(a, '12:00')) / 864e5);

export function dayLabel(key) {
  const t = todayKey();
  if (key === t) return 'Today';
  if (key === addDays(t, 1)) return 'Tomorrow';
  if (key === addDays(t, -1)) return 'Yesterday';
  return new Date(at(key, '12:00')).toLocaleDateString(LOC, { weekday: 'short', day: 'numeric', month: 'short' });
}
export const dateLong = key => new Date(at(key, '12:00')).toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long' });

export function getPosition(timeout = 6000) {
  return new Promise(res => {
    if (!navigator.geolocation) return res(null);
    const timer = setTimeout(() => res(null), timeout + 500);
    navigator.geolocation.getCurrentPosition(
      p => { clearTimeout(timer); res({ lat: p.coords.latitude, lng: p.coords.longitude }); },
      () => { clearTimeout(timer); res(null); },
      { enableHighAccuracy: false, timeout, maximumAge: 5 * MIN });
  });
}

/** "!Write report 1h30" -> {title, min, prio} */
export function parseTaskLine(raw) {
  let s = String(raw).trim().replace(/^([-*•]|\[\s?\]|\d+[.)])\s+/, '');
  if (!s) return null;
  let prio = false;
  if (/^!+|!+$/.test(s)) { prio = true; s = s.replace(/^!+\s*|\s*!+$/g, ''); }
  let min = null, m;
  if ((m = s.match(/\s+(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hod|hours?)\s*(?:(\d+)\s*(?:m|min|mins|minutes?)?)?$/i))) {
    min = Math.round(parseFloat(m[1].replace(',', '.')) * 60) + (m[2] ? +m[2] : 0);
  } else if ((m = s.match(/\s+(\d{1,2}):(\d{2})$/))) {
    min = +m[1] * 60 + +m[2];
  } else if ((m = s.match(/\s+(\d+)\s*(?:m|min|mins|minut|minutes?)$/i))) {
    min = +m[1];
  } else if ((m = s.match(/\s+(\d+)$/)) && +m[1] >= 5) {
    min = +m[1];
  }
  if (m && min) s = s.slice(0, m.index).trim();
  if (!s) return null;
  return { title: s, min: min || null, prio };
}
