import { S, save, saveNow, getDay, replaceAll } from './store.js';
import * as U from './util.js';
import { buildPlan, placeFor, locText, locKey, titleKey, mealList, earlyBedtime } from './plan.js';
import { effortOf, freeGaps } from './planner.js';
import { parseEvents, importEvents } from './calendar.js';
import { MODE_LABEL, VEHICLES, navUrl, testKey } from './travel.js';
import { legPref, placeFor as placeOf, locText as locOf, titleOptions, addTitleOption, removeTitleOption, placeLabel, eventRule } from './plan.js';
import { hasFeeds, syncCalendars, workerCode } from './icloud.js';
import { VERSION } from './version.js';
import { startI18n, lang, locale, tr } from './i18n.js';
U.setLoc(locale());

const { MIN, esc } = U;
const $ = s => document.querySelector(s);
const main = $('#main');
let view = 'today', curDay = U.todayKey(), planning = null, dirty = false, scrollNow = true, sheetOpen = false;
let checkin = null, resetArmed = false;

// ───────────────────────── helpers ─────────────────────────
function toast(msg, action) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button data-act="toast-act">${esc(action.label)}</button>` : ''}`;
  t.classList.add('show');
  toast.action = action?.fn;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), action ? 6000 : 3000);
}
/** Long single-choice chip rows become a dropdown so they don't take half the screen.
 *  The chips stay (hidden) and the dropdown just taps the chosen one, so every action works as before.
 *  Rows where you can pick several (items, days, vehicles...) stay as chips. */
const MULTI_ACTS = new Set(['ev-bring', 'veh', 'tpref', 'tneed', 'item-at', 'meal-need', 'tduring', 'thwhen', 'edit-task', 'tfilter']);
function chipsToSelects(root) {
  for (const box of root.querySelectorAll('.chips:not(.nosel)')) {
    if (box.dataset.sel) continue;
    const btns = [...box.children].filter(b => b.tagName === 'BUTTON' && b.dataset.act);
    if (btns.length !== box.children.length) continue;
    const acts = new Set(btns.map(b => b.dataset.act));
    const long = btns.some(b => /\s/.test(b.textContent.trim()) || b.textContent.trim().length > 12);
    if (acts.size !== 1 || MULTI_ACTS.has([...acts][0]) || !(btns.length >= 5 || (btns.length >= 4 && long))) continue;
    const on = btns.findIndex(b => b.classList.contains('on'));
    if (btns.filter(b => b.classList.contains('on')).length > 1) continue;
    box.dataset.sel = '1'; box.hidden = true;
    const sel = document.createElement('select'); sel.className = 'chipsel';
    sel.innerHTML = (on < 0 ? '<option value="" selected disabled>Choose…</option>' : '') + btns.map((b, i) => `<option value="${i}" ${i === on ? 'selected' : ''}>${esc(b.textContent.trim())}</option>`).join('');
    sel.addEventListener('change', () => btns[+sel.value]?.click());
    box.after(sel);
  }
}
// ── place lookup: type a place's name or address, see the real matches, tap the one you mean ──
let lookupT = null, lookupSeq = 0;
const fmtPlace = r => {
  const a = r.address || {}, street = [a.road || a.pedestrian || a.footway, a.house_number].filter(Boolean).join(' ');
  const town = a.city || a.town || a.village || a.municipality || a.suburb || '';
  const name = r.name && r.name !== a.road ? r.name : '';
  return { label: name || street || r.display_name.split(',')[0], address: [name, street, town].filter(Boolean).join(', ') || r.display_name };
};
async function lookupPlaces(q) {
  const h = S.geo[String(S.settings.home).toLowerCase().trim()];
  const bias = h ? `&viewbox=${h.lng - 1},${h.lat + .7},${h.lng + 1},${h.lat - .7}` : '';
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=4${bias}&accept-language=${encodeURIComponent(navigator.language || 'en')}&q=${encodeURIComponent(q)}`);
  return (await r.json()).map(x => ({ ...fmtPlace(x), lat: +x.lat, lng: +x.lon }));
}
function showLookup(inp) {
  clearTimeout(lookupT);
  const host = inp.closest('.addr') || inp, q = inp.value.trim();
  let box = host.nextElementSibling?.classList.contains('lookup') ? host.nextElementSibling : null;
  if (q.length < 3) { box?.remove(); return; }
  lookupT = setTimeout(async () => {
    const seq = ++lookupSeq;
    let res = [];
    try { res = await lookupPlaces(q); } catch { return; }
    if (seq !== lookupSeq || !inp.isConnected) return;
    if (!box) { box = document.createElement('div'); box.className = 'lookup'; host.after(box); }
    box.innerHTML = res.length ? `<p class="lbl">Which place do you mean?</p>${res.map((r, i) => `<button type="button" data-i="${i}"><b>${esc(r.label)}</b><small>${esc(r.address)}</small></button>`).join('')}`
      : '<p class="muted small">No match found. Check the spelling, or add the street and town.</p>';
    box.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      const r = res[+b.dataset.i];
      S.geo[r.address.toLowerCase().trim()] = { lat: r.lat, lng: r.lng }; save(); // so travel times use exactly this spot
      inp.value = r.address; box.remove();
      host.querySelector('button')?.click(); // confirm right away where there's a Save/Set button
    }));
  }, 650);
}
document.addEventListener('input', e => { if (e.target.matches?.('[data-lookup]')) showLookup(e.target); });
function openSheet(html) {
  $('#sheet .body').innerHTML = html;
  chipsToSelects($('#sheet .body'));
  $('#sheet .panel').scrollTop = 0;
  $('#sheet').classList.add('open');
  sheetOpen = true;
}
/** Side-by-side fields: keep a label's text and its "?" together, above the input. */
function tidyLabels(root = document) {
  for (const l of root.querySelectorAll('.two > label, .times > label')) {
    if (l.querySelector(':scope > .lt')) continue;
    const head = [...l.childNodes].filter(n => !(n.nodeType === 1 && (/^(INPUT|SELECT|TEXTAREA)$/.test(n.tagName) || n.classList.contains('inclr'))));
    if (!head.length) continue;
    const span = document.createElement('span'); span.className = 'lt';
    l.insertBefore(span, l.firstChild); head.forEach(n => span.appendChild(n));
  }
}
/** A button that acts on what you typed stays disabled until there's something typed. */
const TYPED = 'input[type=text], input[type=password], input[type=number], input[type=search], input[type=url], input:not([type]), textarea';
function needsFor(btn) {
  if (btn.dataset.needs) return document.querySelector(btn.dataset.needs);
  const prev = btn.previousElementSibling;
  return prev?.matches?.(TYPED) && !btn.classList.contains('tip') ? prev : null;
}
function syncNeeds(root = document) {
  for (const b of root.querySelectorAll('button')) { const i = needsFor(b); if (i) b.disabled = !i.value.trim(); }
}
document.addEventListener('input', e => {
  if (!e.target.matches?.(TYPED)) return;
  const n = e.target.nextElementSibling;
  if (n?.tagName === 'BUTTON' && !n.classList.contains('tip')) n.disabled = !e.target.value.trim();
  for (const b of document.querySelectorAll('button[data-needs]')) { const i = needsFor(b); if (i === e.target) b.disabled = !i.value.trim(); }
});
/** Date and time fields in the editors get a clear button: iOS pickers can't be emptied once set. */
function addClears(root = document) {
  for (const inp of root.querySelectorAll('.tedit input[type=time], .tedit input[type=date]')) {
    if (inp.nextElementSibling?.classList.contains('clr')) continue;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'clr'; b.setAttribute('aria-label', 'Clear'); b.textContent = '×';
    b.hidden = !inp.value;
    b.addEventListener('click', ev => {
      ev.preventDefault(); ev.stopPropagation();
      inp.value = ''; b.hidden = true;
      inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
    });
    inp.addEventListener('input', () => { b.hidden = !inp.value; });
    inp.addEventListener('change', () => { b.hidden = !inp.value; });
    const wrap = document.createElement('span'); wrap.className = 'inclr';
    inp.parentNode.insertBefore(wrap, inp); wrap.append(inp, b);
  }
}
new MutationObserver(() => { tidyLabels(); syncNeeds(); addClears(); }).observe(document.body, { childList: true, subtree: true });
const keepScroll = fn => { const y = scrollY; fn(); scrollTo(0, y); };
function closeSheet() { $('#sheet').classList.remove('open'); sheetOpen = false; checkin = null; }
const findTask = id => S.tasks.find(t => t.id === id);
const plan = () => getDay(curDay).plan;
const findBlock = id => plan()?.blocks.find(b => b.id === id);
const findEv = id => getDay(curDay).events.find(e => e.id === id);
// after a task changes, bring the plans up to date in the background (so deadline checks are never judged from old plans)
let touchT;
function refreshSoon(ms = 2000) { clearTimeout(touchT); touchT = setTimeout(refreshNow, ms); }
function refreshNow() {
  if (sheetOpen || planning || aheadP) return refreshSoon();
  const p = S.days[curDay]?.plan;
  if (curDay >= U.todayKey() && p && S.tasksAt && p.createdAt < S.tasksAt) replan({ ask: false, auto: true });
  else planAhead();
}
const touch = () => {
  refreshSoon();
  dirty = true; S.tasksAt = Date.now(); // plans made before this don't know about the change yet
  for (const [k, d] of Object.entries(S.days)) if (k > U.todayKey() && d.plan) d.plan.stale = true;
  save();
};
const refreshIfStale = () => { const p = getDay(curDay).plan; if (p?.stale && curDay > U.todayKey() && !planning) replan({ ask: false, auto: true }); };
const svg = d => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONS = {
  today: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
  tasks: svg('<path d="M9 6.5h11M9 12h11M9 17.5h11"/><path d="M3.5 6.5l1.5 1.5 2.5-3M3.5 12l1.5 1.5 2.5-3M3.5 17.5l1.5 1.5 2.5-3"/>'),
  habits: svg('<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 3.5V8h4.5"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 20.5V16h-4.5"/><path d="M9 12l2 2 4-4"/>'),
  items: svg('<path d="M8 7V5.5A2.5 2.5 0 0 1 10.5 3h3A2.5 2.5 0 0 1 16 5.5V7"/><rect x="4" y="7" width="16" height="14" rx="4"/><path d="M4 13h16M10 13v2.5h4V13"/>'),
  settings: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
};
const MODE_ICONS = {
  car: svg('<path d="M5 17H3.6a.6.6 0 0 1-.6-.6v-3.2c0-.7.4-1.3 1-1.6l1.3-.6 1.7-3.4A2 2 0 0 1 8.8 6.5h6.4a2 2 0 0 1 1.8 1.1l1.7 3.4 1.3.6c.6.3 1 .9 1 1.6v3.2a.6.6 0 0 1-.6.6H19"/><path d="M5.5 11h13"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/><path d="M9.5 17h5"/>'),
  transit: svg('<rect x="4.5" y="3" width="15" height="15.5" rx="3"/><path d="M4.5 11.5h15"/><path d="M8 6.5h8"/><path d="M7.5 21v-2.5M16.5 21v-2.5"/><circle cx="8.2" cy="15" r=".9" fill="currentColor" stroke="none"/><circle cx="15.8" cy="15" r=".9" fill="currentColor" stroke="none"/>'),
  walk: svg('<circle cx="13.2" cy="4.2" r="1.9"/><path d="M12.4 8.2 11 13.4"/><path d="M11 13.4l-1.6 3.4-2.6 3.7"/><path d="M11 13.4l2.7 2.6.8 4.5"/><path d="M12.3 8.6l2.9 2.4 2.6.4"/><path d="M12.3 8.6 9.6 10.4l-1 3"/>'),
  bike: svg('<circle cx="5.8" cy="16" r="3.6"/><circle cx="18.2" cy="16" r="3.6"/><path d="M5.8 16 9.5 9h6.2l2.5 7"/><path d="M9.5 9l3 7h-6.7"/><path d="M12.5 16l3.2-7"/><path d="M8.5 6.5h2.5M14.5 6h2.5l-1.3 3"/>'),
  park: svg('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M10 17V7.5h3.2a3 3 0 0 1 0 6H10"/>'),
};
const modeIcon = m => MODE_ICONS[m === 'best' ? 'transit' : m] || MODE_ICONS.transit;

// ───────────────────────── planning ─────────────────────────
let replanAgain = false, aheadP = null, stopAhead = false, aheadAgain = false;
/** Quietly plan the next days (default: a week ahead) so they're ready when you look. */
/**
 * Deadlines are a must: how much of each task with a deadline is planned before it (across the planned days)?
 * Returns the ones that won't make it, or are already late.
 */
function deadlineRisks() {
  const today = U.todayKey(), now = Date.now(), out = [];
  for (const t of S.tasks) {
    if (t.done || t.habit || !t.due) continue;
    const dueAt = U.at(t.due, t.dueTime || S.settings.dayEnd);
    if (dueAt <= now) { out.push({ t, late: true, missing: t.remaining }); continue; }
    let planned = 0, known = true;
    for (let k = today; k <= t.due; k = U.addDays(k, 1)) {
      const p = S.days[k]?.plan;
      // only judge from plans made after the task last changed; older ones never had a chance to fit it
      if (!p || p.stale || (S.tasksAt && p.createdAt < S.tasksAt)) { known = false; break; }
      for (const b of p.blocks) if (b.type === 'task' && b.taskId === t.id && !b.done && b.end > now && b.end <= dueAt) planned += (b.end - b.start) / MIN;
    }
    if (!known) continue; // not all days up to the deadline are planned yet
    const missing = Math.round(t.remaining - planned);
    if (missing >= 1) out.push({ t, missing });
  }
  return out;
}
/** Give tasks that would miss their deadline top priority, then replan the days before it (once). */
function rushRisky() {
  let changed = false;
  for (const { t, late } of deadlineRisks()) if (!late && !t.rush) { t.rush = true; changed = true; }
  for (const t of S.tasks) if (t.rush && (t.done || !t.due || t.due < U.todayKey())) { delete t.rush; changed = true; }
  if (!changed) return false;
  for (const [k, d] of Object.entries(S.days)) if (k >= U.todayKey() && d.plan) d.plan.stale = true;
  save(); return true;
}
function planAhead() {
  if (aheadP || planning || !S.settings.onboarded) return;
  aheadP = (async () => {
    const today = U.todayKey(), n = Math.max(1, +S.settings.planDays || 7);
    for (let i = 0; i < n && !stopAhead; i++) {
      const k = U.addDays(today, i), d = getDay(k);
      if (d.plan && !d.plan.stale) continue;
      if (i === 0 && curDay === today) continue; // today is planned in the foreground
      const wasWake = d.plan?.wake;
      try { d.plan = await buildPlan(k, () => {}); } catch (e) { console.error(e); }
      const pk = U.addDays(k, -1), pd = S.days[pk];
      if (d.plan?.wake !== wasWake && pk > today && pd?.plan) pd.plan.stale = true; // the evening before needs a new bedtime
      if (stopAhead) break;
      saveNow();
      if (curDay === k && view === 'today' && !sheetOpen && !planning) render();
    }
    // deadline check over the whole week: rush what won't make it and plan again (today too)
    if (!stopAhead && rushRisky()) { aheadAgain = true; }
  })();
  aheadP.finally(() => {
    aheadP = null; stopAhead = false;
    if (aheadAgain) { aheadAgain = false; replan({ ask: false, auto: true }); }
    // redraw so warnings show up, but never while you're typing or in a sheet
    else if (!sheetOpen && !planning && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) render();
  });
}
/** Your edits aren't in the plan yet: a calm notice at the top, like the deadline alert. */
const replanNotice = (actName = 'plan-now') => dirty && !planning ? `<div class="notice ask"><div class="nh"><span><b>Your changes aren't in the plan yet</b><small>${esc(U.dayLabel(curDay))}'s plan still shows the old version</small></span><button class="pill" data-act="${actName}">Replan</button></div></div>` : '';
/** What changed for your tasks between two plans, in a few short lines. */
function planDiff(a, b) {
  if (!a || !b) return [];
  const first = p => { const m = new Map(); for (const x of p.blocks) if (x.type === 'task' && !x.done) { const k = x.taskId + (x.occ ? '#' + x.occ : ''); if (!m.has(k) || x.start < m.get(k).start) m.set(k, x); } return m; };
  const A = first(a), B = first(b), out = [];
  for (const [k, x] of B) {
    const o = A.get(k);
    if (!o) out.push({ title: x.title, to: x.start });
    else if (Math.abs(o.start - x.start) >= 15 * MIN) out.push({ title: x.title, from: o.start, to: x.start });
  }
  for (const [k, o] of A) if (!B.has(k) && o.end > Date.now()) out.push({ title: o.title, from: o.start, gone: true });
  return out;
}
const unplacedMin = p => (p?.unplaced || []).reduce((a, u) => a + (u.min || 0), 0);
/** Quietly try a fresh plan for today; if it fits more of your tasks, say so loudly and let you take it. */
let seeking = false;
async function seekBetter() {
  const key = U.todayKey(), d = S.days[key];
  if (seeking || planning || aheadP || curDay !== key || !d?.plan || d.better || !(d.plan.unplaced || []).length) return;
  seeking = true;
  try {
    const cand = await buildPlan(key, () => {}, { dry: true });
    const gain = unplacedMin(d.plan) - unplacedMin(cand);
    if (gain >= 10 && !cand.questions.length && !(d.betterNo != null && unplacedMin(cand) >= d.betterNo)) {
      d.better = { plan: cand, gain, lines: planDiff(d.plan, cand).slice(0, 4) };
      if (view === 'today' && !sheetOpen && !weekView) render();
    }
  } catch (e) { console.error(e); }
  seeking = false;
}
setInterval(seekBetter, 5 * 60e3);
async function replan({ ask = true, auto = false } = {}) {
  if (planning) { replanAgain = true; return; } // e.g. switched day while another day was still planning
  if (aheadP) { stopAhead = true; await aheadP; }
  const key = curDay, d = getDay(key), now = Date.now();
  if (ask && curDay === U.todayKey() && d.plan) {
    const pending = d.plan.blocks.filter(b => (b.type === 'task' || b.type === 'meal') && !b.done && b.start < now);
    if (pending.length) return openCheckin(pending);
  }
  planning = 'Planning…'; render();
  try {
    if (hasFeeds()) {
      planning = 'Syncing Apple Calendar…'; render();
      try { await syncCalendars({ maxAge: 60e3 }); } catch (e) { toast('Calendar sync failed: ' + e.message); }
    }
    const prev = d.plan;
    d.plan = await buildPlan(key, msg => { planning = msg; const el = $('#progress'); if (el) el.textContent = msg; });
    delete d.better; delete d.betterNo;
    // changed on its own (calendar, deadline rescue): say what moved
    if (auto) { const lines = planDiff(prev, d.plan); if (lines.length) d.planNote = { lines: lines.slice(0, 5), more: Math.max(0, lines.length - 5) }; }
    else delete d.planNote;
    dirty = false; scrollNow = true;
  } catch (e) {
    console.error(e); toast('Planning failed: ' + e.message);
  }
  planning = null; saveNow(); render();
  setTimeout(planAhead, 800);
  if (replanAgain) {
    replanAgain = false;
    const p = getDay(curDay).plan;
    if (curDay >= U.todayKey() && (curDay !== key || !p || p.stale)) replan({ ask: false });
  }
}

function markDone(b, on = true) {
  const d = getDay(curDay), now = Date.now();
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

function openCheckin(pending) {
  checkin = pending.map(b => ({ b, v: 'no' })); // nothing is ticked off unless you say so
  renderCheckin();
}
function renderCheckin() {
  const now = Date.now();
  openSheet(`<h3>Quick check-in ${tip("What happened with these? Then I'll plan the rest of your day.")}</h3>
    ${checkin.map((c, i) => {
      const opts = c.b.type === 'meal' ? [['done', 'Eaten'], ['skip', 'Skipped'], ['no', 'Not yet']] : [['done', 'Done'], ['part', c.b.end > now ? 'Still on it' : 'Partly'], ['no', 'Not yet']];
      return `<div class="ci"><div><b>${esc(c.b.title)}</b><small>${U.fmt(c.b.start)}–${U.fmt(c.b.end)}</small></div>
        <div class="seg">${opts.map(([v, l]) => `<button class="${c.v === v ? 'on' : ''}" data-act="ci" data-i="${i}" data-v="${v}">${l}</button>`).join('')}</div></div>`;
    }).join('')}
    <button class="primary" data-act="ci-go">↻ Replan rest of day</button>`);
}
function applyCheckin() {
  const d = getDay(curDay), now = Date.now();
  for (const { b, v } of checkin) {
    if (b.type === 'meal') {
      if (v === 'done') markDone(b);
      else if (v === 'skip') d.meals[b.meal] = 'skipped';
    } else if (v === 'done') markDone(b);
    else if (v === 'part') {
      const t = findTask(b.taskId);
      if (t) {
        const spent = b.end > now ? now - b.start : (b.end - b.start) / 2;
        t.remaining = Math.max(10, Math.round(t.remaining - spent / MIN));
        t.first = true;
      }
      b.done = true; b.partial = true; b.doneAt = Math.min(now, b.end);
    }
  }
  closeSheet();
  replan({ ask: false });
}

// ───────────────────────── calendar import ─────────────────────────
function doImport(text, quiet) {
  const list = parseEvents(text);
  if (!list.length) { if (!quiet) toast('No events found in that text'); return false; }
  const r = importEvents(list);
  saveNow();
  toast(`${r.count} event${r.count === 1 ? '' : 's'} imported`);
  return r;
}
function handleHash() {
  const h = location.hash;
  if (!h.startsWith('#cal=')) return false;
  let text = h.slice(5);
  for (let i = 0; i < 3 && /%[0-9A-F]{2}/i.test(text); i++) { try { text = decodeURIComponent(text); } catch { break; } }
  history.replaceState(null, '', location.pathname + location.search);
  const r = doImport(text);
  view = 'today'; curDay = U.todayKey();
  if (!r) toast('No events today — planning tasks & meals');
  replan();
  return true;
}

// ───────────────────────── views ─────────────────────────
function render() {
  const n = S.tasks.filter(t => !t.done && !t.habit).length;
  $('#tabs').innerHTML = [['today', ICONS.today, 'Plan'], ['habits', ICONS.habits, 'Habits'], ['tasks', ICONS.tasks, 'Tasks'], ['items', ICONS.items, 'Items'], ['settings', ICONS.settings, 'Settings']]
    .map(([v, i, l]) => `<button class="${view === v ? 'on' : ''}" data-act="tab" data-v="${v}"><span>${i}</span>${l}${v === 'tasks' && n ? `<em>${n}</em>` : ''}</button>`).join('');
  $('#fab').hidden = view === 'settings' || (view === 'today' && weekView);
  main.classList.toggle('pager', view === 'today' && !weekView);
  // a floating, secondary "Today" button opposite the +, only when you're looking at another day
  let tb = $('#todaybtn');
  if (!tb) { tb = document.createElement('button'); tb.id = 'todaybtn'; tb.dataset.act = 'goto-today'; tb.innerHTML = '<span>‹</span>Today'; document.body.appendChild(tb); }
  tb.classList.toggle('show', view === 'today' && !weekView && curDay !== U.todayKey());
  if (view === 'today') renderToday(); else if (view === 'tasks' || view === 'habits') renderTasks(); else if (view === 'items') renderItems(); else renderSettings();
  chipsToSelects(main);
  animateScreen();
}

/** Gentle motion when you move to another screen; plain redraws of the same screen stay still. */
const TAB_ORDER = ['today', 'habits', 'tasks', 'items', 'settings'];
let lastScreen = null, pagedIn = false;
function animateScreen() {
  const sc = { view, day: view === 'today' ? curDay : '', week: view === 'today' && weekView, page: view === 'settings' ? setPage || '' : '' };
  const prev = lastScreen; lastScreen = sc;
  if (!prev || JSON.stringify(prev) === JSON.stringify(sc)) return;
  let dir = 0; // -1 comes from the left, 1 from the right, 0 fades up
  if (prev.view !== sc.view) dir = Math.sign(TAB_ORDER.indexOf(sc.view) - TAB_ORDER.indexOf(prev.view));
  else if (prev.week !== sc.week) dir = 0;
  else if (prev.day !== sc.day) dir = sc.day > prev.day ? 1 : -1;
  else if (prev.page !== sc.page) dir = sc.page ? 1 : -1;
  const el = prev.view === sc.view && prev.day !== sc.day && $('#daybody') || main; // another day: the header and week stay put
  el.classList.remove('in-l', 'in-r', 'in-up', 'far');
  void el.offsetWidth; // restart the animation
  el.classList.add(dir > 0 ? 'in-r' : dir < 0 ? 'in-l' : 'in-up');
  if (pagedIn) { el.classList.add('far'); pagedIn = false; } // after a swipe the new day keeps the motion going
  clearTimeout(animateScreen.t); animateScreen.t = setTimeout(() => el.classList.remove('in-l', 'in-r', 'in-up', 'far'), 450);
}

let weekView = false;
const WEEK_ICON = svg('<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2"/>');
function renderWeek() {
  const today = U.todayKey(), st = S.settings, n = Math.max(7, +st.planDays || 7), risks = deadlineRisks();
  const dt = (k, o) => new Date(U.at(k, '12:00')).toLocaleDateString(U.LOC, o);
  const wname = (k, i) => i < 2 ? U.dayLabel(k) : dt(k, { weekday: 'long' }).replace(/^./, c => c.toUpperCase());
  const short = k => dt(k, { day: 'numeric', month: 'short' });
  const H0 = 6, H1 = 24, pct = (k, t) => Math.max(0, Math.min(100, ((t - U.at(k, '00:00')) / 3600e3 - H0) / (H1 - H0) * 100));
  let h = `<header class="top"><button class="nav" data-act="week-toggle" aria-label="Back to the day">‹</button>
    <div class="ttl"><b>Week</b><small>${esc(short(today))} – ${esc(short(U.addDays(today, n - 1)))}</small></div>
    <button class="pill" data-act="replan" ${planning ? 'disabled' : ''}>${planning ? '<i class="spin">↻</i>' : '↻'} Replan</button></header>`;
  if (planning) h += `<div class="progress"><div class="bar"></div><span id="progress">${esc(planning)}</span></div>`;
  if (risks.length) h += `<div class="alarm"><b>${risks.length === 1 ? 'A deadline will be missed' : risks.length + ' deadlines will be missed'}</b>${risks.map(({ t }) => `<div class="al"><span><b>${esc(t.title)}</b><small>${esc(dueText(t))}</small></span><button data-act="edit-task" data-id="${t.id}">Open</button></div>`).join('')}</div>`;
  h += '<div class="week">';
  for (let i = 0; i < n; i++) {
    const k = U.addDays(today, i), d = S.days[k], p = d?.plan;
    const evs = (d?.events || []).filter(e => !e.allDay && e.kind !== 'move' && !e.skip);
    if (!p) {
      h += `<div class="wday none" data-act="week-day" data-k="${k}"><div class="wh"><b>${esc(wname(k, i))}</b><small>${esc(short(k))}</small></div>
        <div class="ws">Not planned yet · ${evs.length} event${evs.length === 1 ? '' : 's'}</div></div>`;
      continue;
    }
    const sum = type => p.blocks.filter(b => b.type === type && !b.skip).reduce((a, b) => a + (b.end - b.start) / MIN, 0);
    let s0 = U.at(k, st.dayStart), e0 = U.at(k, st.dayEnd); if (e0 <= s0) e0 += 864e5;
    const free = freeGaps(s0, e0, p.blocks.filter(b => !b.skip && b.type !== 'break')).filter(g => g.end - g.start >= 10 * MIN).reduce((a, g) => a + (g.end - g.start) / MIN, 0);
    const bars = p.blocks.filter(b => !b.skip && ['event', 'travel', 'task', 'meal', 'fun', 'ready'].includes(b.type))
      .map(b => `<i class="${b.type}${b.fun ? ' fun' : ''}" style="left:${pct(k, b.start)}%;width:${Math.max(0.6, pct(k, b.end) - pct(k, b.start))}%"></i>`).join('');
    const due = risks.filter(r => r.t.due === k).length, un = (p.unplaced || []).length;
    const tasks = p.blocks.filter(b => b.type === 'task').map(b => b.title).filter((x, j, a) => a.indexOf(x) === j);
    h += `<div class="wday${k === curDay ? ' cur' : ''}" data-act="week-day" data-k="${k}">
      <div class="wh"><b>${esc(wname(k, i))}</b><small>${esc(short(k))}</small>${p.stale ? '<em>needs replan</em>' : ''}</div>
      <div class="wbar">${bars}</div>
      <div class="ws">${evs.length} event${evs.length === 1 ? '' : 's'} · tasks ${U.dur(sum('task'))} · free ${U.dur(free)}${un ? ` · <b class="bad">${un} didn't fit</b>` : ''}${due ? ` · <b class="bad">deadline</b>` : ''}</div>
      ${tasks.length ? `<div class="wt">${tasks.slice(0, 4).map(esc).join(', ')}${tasks.length > 4 ? ` +${tasks.length - 4}` : ''}</div>` : ''}</div>`;
  }
  h += `<div class="wscale"><span>6:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div></div>`;
  main.innerHTML = h;
}
/** The week the selected day is in, with a marker that slides to the selected day. */
const weekStart = k => { const wd = (new Date(U.at(k, '12:00')).getDay() + 6) % 7; return U.addDays(k, -wd); };
let stripFrom = null; // where the marker was: { week, pos }
function weekStrip() {
  const w0 = weekStart(curDay), today = U.todayKey();
  const days = Array.from({ length: 7 }, (_, i) => U.addDays(w0, i));
  const idx = days.indexOf(curDay);
  const nm = k => new Date(U.at(k, '12:00')).toLocaleDateString(U.LOC, { weekday: 'narrow' });
  return `<div class="stripbar"><div class="wstrip" id="wstrip" data-week="${w0}" data-i="${idx}" style="--i:${idx}"><i class="wcur"></i>${days.map(k => `<button class="${k === today ? 'tday' : ''}${k === curDay ? ' on' : ''}" data-act="goday" data-k="${k}" ${k < today ? 'disabled' : ''}><small>${esc(nm(k))}</small><b>${+k.slice(8)}</b></button>`).join('')}</div></div>`;
}
/** Draw the day but keep the week strip itself: replacing it would cut the marker's slide short
 *  (the plan redraws several times while a new day loads). */
function paintDay(h) {
  const i = h.indexOf('<div class="stripbar"'), j = h.indexOf('<div id="daybody">');
  const old = $('#wstrip'), head = main.querySelector(':scope > header.top'), body = $('#daybody');
  const tmp = document.createElement('div'); tmp.innerHTML = h.slice(i, j); const nw = tmp.querySelector('.wstrip');
  if (i < 0 || j < 0 || !nw || !old || !head || !body || old.parentElement?.parentElement !== main || old.dataset.week !== nw.dataset.week) {
    main.innerHTML = h + '</div>'; stripSlide(); chipsToSelects(main); pinHeight(); return;
  }
  head.outerHTML = h.slice(0, i);
  const nb = nw.querySelectorAll('button');
  old.querySelectorAll('button').forEach((b, n) => { b.className = nb[n].className; b.disabled = nb[n].disabled; });
  old.dataset.i = nw.dataset.i; old.classList.remove('still'); old.style.setProperty('--i', nw.dataset.i); // slides on from wherever it is
  stripFrom = { week: old.dataset.week, pos: +nw.dataset.i };
  body.outerHTML = h.slice(j) + '</div>';
  chipsToSelects(main); pinHeight();
}
/** The week strip sticks right under the header, whatever the header's height. */
function pinHeight() { const hd = main.querySelector(':scope > header.top'); if (hd) main.style.setProperty('--headh', hd.offsetHeight + 'px'); }
/** After a redraw, start the marker where it was and let it slide to the new day. */
function stripSlide() {
  const el = $('#wstrip'); if (!el) return;
  const to = +el.dataset.i, week = el.dataset.week, f = stripFrom;
  stripFrom = { week, pos: to };
  if (!f) return;
  const from = f.week === week ? f.pos : f.week < week ? to - 1.2 : to + 1.2; // another week: come in from the side
  if (from === to) return;
  el.classList.add('still'); el.style.setProperty('--i', from);
  void el.offsetWidth;
  el.classList.remove('still'); el.style.setProperty('--i', to);
}
function renderToday() {
  if (weekView) return renderWeek();
  if (curDay < U.todayKey()) curDay = U.todayKey(); // past days aren't shown (e.g. the app stayed open overnight)
  const d = getDay(curDay), p = d.plan, now = Date.now(), isToday = curDay === U.todayKey();
  const st = S.settings;
  let h = `<header class="top">
    <button class="nav" data-act="day" data-n="-1" aria-label="Previous day" ${curDay <= U.todayKey() ? 'disabled' : ''}>‹</button>
    <button class="ttl" data-act="goto-today"><b>${Math.abs(U.daysBetween(U.todayKey(), curDay)) <= 1 ? U.dayLabel(curDay) : (w => w.charAt(0).toUpperCase() + w.slice(1))(new Date(U.at(curDay, '12:00')).toLocaleDateString(U.LOC, { weekday: 'long' }))}</b><small>${new Date(U.at(curDay, '12:00')).toLocaleDateString(U.LOC, { day: 'numeric', month: 'long' })}</small></button>
    <button class="nav" data-act="day" data-n="1" aria-label="Next day">›</button>
    <button class="iconbtn wk" data-act="week-toggle" aria-label="Week overview">${WEEK_ICON}</button>
    <button class="pill" data-act="replan" ${planning ? 'disabled' : ''}>${planning ? '<i class="spin">↻</i>' : '↻'} Replan</button>
  </header>${weekStrip()}<div id="daybody">`;

  if (!st.onboarded) h += welcomeCard();
  if (planning) h += `<div class="progress"><div class="bar"></div><span id="progress">${esc(planning)}</span></div>`;

  if (!p) {
    const nEv = d.events.filter(e => !e.allDay).length, past = curDay < U.todayKey();
    h += past ? `<div class="empty"><p>Nothing was planned for this day.</p></div>` : `<div class="empty">
      <p><b>${esc(U.dayLabel(curDay))} isn't planned yet</b></p>
      <p class="muted">${nEv} event${nEv === 1 ? '' : 's'} in your calendar</p>
      <button class="primary" data-act="replan">Plan ${isToday ? 'my day' : esc(U.dayLabel(curDay).toLowerCase())}</button>
      ${hasFeeds() ? '' : tip('Connect your Apple Calendar in Settings and your events appear here automatically.')}</div>`;
    paintDay(h); return;
  }

  // one change per row: what, and from when to when
  const chg = c => typeof c === 'string' ? `<li><span class="cn">${esc(c)}</span></li>` : `<li><span class="cn">${esc(c.title)}</span><span class="ct">${c.gone ? `<s>${U.fmt(c.from)}</s><em>not today</em>`
    : c.from != null ? `<s>${U.fmt(c.from)}</s><i>→</i><b>${U.fmt(c.to)}</b>` : `<em>new</em><b>${U.fmt(c.to)}</b>`}</span></li>`;
  if (dirty && p) h += replanNotice('replan');
  if (d.better) h += `<div class="notice good"><div class="nh"><span><b>Found a better plan</b><small>${d.better.gain >= 60 ? U.dur(d.better.gain) + ' more' : 'More'} of your tasks fit today</small></span></div>
    ${d.better.lines.length ? `<ul class="chg">${d.better.lines.map(chg).join('')}</ul>` : ''}
    <div class="two"><button class="primary" data-act="better-use">Use it</button><button data-act="better-no">Not now</button></div></div>`;
  if (d.planNote) h += `<div class="notice"><div class="nh"><span><b>Your plan changed</b><small>Updated on its own</small></span><button class="nx" data-act="note-ok" aria-label="Dismiss">×</button></div>
    <ul class="chg">${d.planNote.lines.map(chg).join('')}</ul>${d.planNote.more ? `<p class="more">and ${d.planNote.more} more</p>` : ''}</div>`;
  const risks = deadlineRisks();
  if (risks.length) h += `<div class="alarm"><b>${risks.length === 1 ? 'A deadline will be missed' : risks.length + ' deadlines will be missed'}</b>
    ${risks.map(({ t, late, missing }) => `<div class="al"><span><b>${esc(t.title)}</b><small>${late ? 'deadline passed: ' + esc(U.dayLabel(t.due) + (t.dueTime ? ' ' + t.dueTime : '')) + ', ' + U.dur(missing) + ' left' : `${U.dur(missing)} doesn't fit before ${esc(dueText(t).replace(/^due (by )?/, ''))}`}</small></span><button data-act="edit-task" data-id="${t.id}">Open</button></div>`).join('')}
    ${tip('Free up time (skip or move something), make the task shorter, or move the deadline.')}</div>`;
  const early = curDay >= U.todayKey() ? earlyBedtime(curDay) : null;
  // an early start tomorrow: the evening's bedtime mark says so (no banner, it belongs to the evening)
  const bedAt = early ? Math.min(p.bedAt || Infinity, early.bed) : p.bedAt, bedLabel = early ? `Suggested bedtime · up at ${U.fmt(early.wake)} tomorrow` : 'Bedtime';
  if (p.wake) h += `<div class="wake">Wake up at <b>${U.fmt(p.wake)}</b> · earlier than usual to get ready</div>`;
  if (p.bring?.length) h += `<div class="bring top">Bring ${esc(listJoin(p.bring))} with you today</div>`;
  if (p.allDay?.length) h += `<div class="allday">${p.allDay.map(t => `<span>${esc(t)}</span>`).join('')}</div>`;
  p.questions.forEach((q, i) => { h += questionCard(q, i, d); });
  for (const w of p.warnings) h += `<div class="warn">${esc(w)}</div>`;

  h += '<div class="timeline">';
  let cursor = null, nowPlaced = !isToday;
  const nowLine = () => `<div class="nowline" id="nowline"><span>${U.fmt(now)}</span></div>`;
  // things that happen during something else are drawn inside it, on a rail in its colour
  const blocks = p.blocks;
  const holds = (a, x) => a !== x && !a.skip && a.type !== 'break' && x.start >= a.start && x.start < a.end && (x.end <= a.end || a.end - a.start >= x.end - x.start);
  const isHost = (b, i) => blocks.some((x, j) => j > i && holds(b, x));
  const mark = (cls, label, t) => `<div class="daymark ${cls}"><span>${U.fmt(t)}</span>${label}</div>`;
  if (p.wakeAt && !p.wake && (!blocks[0] || p.wakeAt <= blocks[0].start) && p.wakeAt >= (isToday ? now - 3 * 3600e3 : 0)) h += mark('wake', 'Wake up', p.wakeAt);
  let bedShown = false;
  const unb = [...(p.unblocks || [])];
  const unbMark = u => `<div class="daymark unblock" data-act="edit-task" data-id="${u.id}"><span>${U.fmt(u.at)}</span>${esc(u.title)} ${u.after ? `can start (${esc(u.after)} done)` : 'unblocked'}</div>`;
  const stack = [];
  const close = () => { const top = stack.pop(); h += `<div class="span-end"><span>${esc(top.title)} until ${U.fmt(top.end)}</span></div></div>`; };
  blocks.forEach((b, i) => {
    while (stack.length && b.start >= stack.at(-1).end) close();
    if (!bedShown && bedAt && b.start >= bedAt && !stack.length) { h += mark('bed', bedLabel, bedAt); bedShown = true; }
    if (!nowPlaced && b.start > now) { h += nowLine(); nowPlaced = true; }
    if (cursor != null && b.start - cursor >= 10 * MIN && !b.skip) h += `<div class="free"><span>${U.fmt(cursor)}</span>Free · ${U.dur((b.start - cursor) / MIN)}</div>`;
    while (unb.length && unb[0].at <= b.start && !stack.length) h += unbMark(unb.shift());
    const host = stack.length < 2 && isHost(b, i);
    h += blockRow(b, now, host);
    // happening right now: the block itself shows it, so no separate now line (except inside a long event)
    if (!nowPlaced && !host && !b.skip && !b.done && now >= b.start && now < b.end && b.type !== 'break') nowPlaced = true;
    if (host) { stack.push(b); h += `<div class="inside" style="--c:${railColor(b)}">`; }
    if (!b.skip) cursor = Math.max(cursor ?? b.end, b.end);
  });
  while (stack.length) close();
  while (unb.length) h += unbMark(unb.shift());
  if (!bedShown && bedAt) h += mark('bed', bedLabel, bedAt);
  if (!nowPlaced && now < (p.dayEnd || 0) + 3 * 3600e3) h += nowLine();
  if (!p.blocks.length) h += `<p class="muted center">Nothing planned. Add tasks or events with the + button</p>`;
  h += '</div>';

  if (p.unplaced?.length) {
    h += `<div class="card-box"><div class="cb-head"><b>Didn't fit today</b>${tip('These stay on your list and come back tomorrow.')}</div>
      ${p.unplaced.map(u => `<div class="unpl" data-act="edit-task" data-id="${u.id}"><span>${esc(u.title)}${u.reason ? `<small class="muted">${esc(u.reason)}</small>` : ''}</span> <span class="chip">${u.partial ? 'remaining ' : ''}${U.dur(u.min)}</span></div>`).join('')}</div>`;
  }
  h += `<p class="meta">Planned ${new Date(p.createdAt).toLocaleTimeString(U.LOC, { hour: 'numeric', minute: '2-digit' })}${p.origin ? ` · from ${esc(p.origin)}` : ''}</p>`;
  paintDay(h);
  if (scrollNow) { scrollNow = false; requestAnimationFrame(() => ($('#nowblk') || $('#nowline'))?.scrollIntoView({ block: 'center' })); }
}

function railColor(b) {
  if (b.type === 'task') { const c = catOf(findTask(b.taskId) || {}); return c?.color || (b.fun ? 'var(--fun)' : 'var(--task)'); }
  return { event: 'var(--event)', travel: 'var(--travel)', meal: 'var(--meal)' }[b.type] || 'var(--muted)';
}
function blockRow(b, now, host = false) {
  const cur = now >= b.start && now < b.end, past = b.end <= now;
  const len = (b.end - b.start) / MIN;
  if (b.type === 'ready') return `<div class="row ready${past ? ' past' : ''}${cur ? ' cur' : ''}"${cur ? ' id="nowblk"' : ''}><div class="tm"><b>${U.fmt(b.start)}</b><span>${U.fmt(b.end)}</span></div><div class="card"><div class="t">Get ready</div><div class="s">${U.dur(len)} before you leave</div></div></div>`;
  if (b.type === 'break') return `<div class="row break${past ? ' past' : ''}${cur ? ' cur' : ''}"${cur ? ' id="nowblk"' : ''}><div class="tm"><b>${U.fmt(b.start)}</b></div><div class="brk">Break · ${U.dur(len)}</div></div>`;
  const hgt = host ? 54 : Math.round(Math.min(170, Math.max(54, len * 1.15))); // a group's length shows as its rail
  let icon = '', sub = '';
  if (b.type === 'event' && b.move) {
    sub = 'Change of location · planner only' + (b.how && !b.skip ? `<span class="how">Leave ${U.fmt(b.how.leave)} · ${esc(b.how.summary || MODE_LABEL[b.how.mode])}</span>` : '');
    return `<div class="row event move${past ? ' past' : ''}${b.skip ? ' skipped' : ''}" data-act="open" data-id="${b.id}">
      <div class="tm"><b>${U.fmt(b.start)}</b></div><div class="card"><div class="t">${esc(b.title)}</div><div class="s">${sub}</div></div></div>`;
  } else if (b.type === 'event') {
    icon = '';
    const fe = findEv(b.ev);
    sub = (fe?.movedFrom ? `<b>Moved by you</b> from ${esc(U.dayLabel(fe.movedFrom.key).toLowerCase())} · ` : fe?.edit?.start != null ? '<b>Moved by you</b> · ' : fe?.edit ? '<b>Edited</b> · ' : '') + (b.skip ? 'Skipped' : b.place === 'online' ? 'Online' : b.place === 'unknown' ? 'Location unknown' : b.location ? esc(b.location) : '');
    if (b.how && !b.skip) sub += `<span class="how">Leave ${U.fmt(b.how.leave)} · ${esc(b.how.summary || MODE_LABEL[b.how.mode])}</span>`;
    if (b.bring?.length && !b.skip) sub += `<span class="bring">Bring ${esc(listJoin(b.bring))}</span>`;
  } else if (b.type === 'travel') {
    icon = modeIcon(b.mode);
    sub = `${esc(b.summary || MODE_LABEL[b.mode] || '')}${b.bring?.length ? `<span class="bring">Bring ${esc(listJoin(b.bring))}</span>` : ''}${b.warn ? `<br><b class="bad">${esc(b.warn)}</b>` : ''}`;
  } else if (b.type === 'fun') {
    sub = `${U.dur(len)} · something fun or relaxing`;
  } else if (b.type === 'meal') {
     sub = U.dur(len) + (isFixed(b) ? ' · <b>fixed by you</b>' : '') + (b.during ? ` · during ${esc(b.during)}` : '');
  } else {
    const tk = findTask(b.taskId), dt = tk && !tk.done && tk.due && tk.due <= curDay ? ` · <b class="due soon">${esc(dueText(tk))}</b>` : '';
    icon = ''; sub = U.dur(len) + dt + (isFixed(b) ? ' · <b>fixed by you</b>' : '') + (b.part ? ` · part ${b.part}` : '') + (b.partial ? ' · partly done' : '') + (b.during ? ` · during ${esc(b.during)}` : '');
  }
  const chk = (b.type === 'task' || b.type === 'meal')
    ? `<button class="chk ${b.done ? 'on' : ''}" data-act="check" data-id="${b.id}" aria-label="Done">✓</button>` : '';
  // tasks take their category's colour
  const c = b.type === 'task' ? catOf(findTask(b.taskId) || {}) : null;
  const tint = c ? ` style="--task:${c.color};--task-bg:color-mix(in srgb, ${c.color} 16%, var(--panel));--fun:${c.color};--fun-bg:color-mix(in srgb, ${c.color} 16%, var(--panel))"` : '';
  const fe2 = b.type === 'event' ? findEv(b.ev) : null;
  const fixed = (b.type === 'task' || b.type === 'meal') ? isFixed(b) : !!(fe2?.movedFrom || fe2?.edit?.start != null);
  return `<div class="row ${b.type}${fixed ? ' fixed' : ''}${b.fun ? ' fun' : ''}${b.done ? ' done' : ''}${past ? ' past' : ''}${cur ? ' cur' : ''}${b.skip ? ' skipped' : ''}"${tint} data-act="open" data-id="${b.id}"${cur ? ' id="nowblk"' : ''}>
    <div class="tm"><b>${U.fmt(b.start)}</b><span>${U.fmt(b.end)}</span></div>
    <div class="card" style="min-height:${hgt}px"><div class="t">${b.type === 'travel' ? `<i class="mi">${modeIcon(b.steps?.length && b.steps.every(x => x.type === 'walk') ? 'walk' : b.mode)}</i>` : ''}${esc(b.title)}</div><div class="s">${cur && !b.done && !b.skip ? `<b class="nowtag">Now · ${U.dur(Math.max(1, Math.ceil((b.end - now) / MIN)))} left</b>` : ''}${sub}</div>${cur && !b.done && !b.skip ? `<i class="nowbar" style="--p:${Math.round((now - b.start) / (b.end - b.start) * 100)}%"></i>` : ''}</div>${chk}</div>`;
}

function savedPlaces() {
  const seen = new Set(), out = [];
  for (const p of Object.values(S.places).sort((a, b) => (b.usedAt || 0) - (a.usedAt || 0))) {
    if (p.type !== 'addr' || seen.has(U.norm(p.address))) continue;
    seen.add(U.norm(p.address)); out.push(p);
    if (out.length >= 4) break;
  }
  return out;
}
function placePicker(ctx, { remember = true, prefill = '', yes = false, ev = null } = {}) {
  const chips = [];
  if (yes) chips.push(['ok', 'Yes, that\'s right']);
  const opts = ev ? titleOptions(ev) : [];
  opts.forEach((o, i) => chips.push(['opt:' + i, placeLabel(o)]));
  const has = (type, addr) => opts.some(o => o.type === type && (!addr || U.norm(o.address) === U.norm(addr)));
  if (S.settings.home && !has('home')) chips.push(['home', 'Home']);
  if (!has('same')) chips.push(['same', 'Same place as before']);
  if (!has('online')) chips.push(['online', 'Online / no travel']);
  savedPlaces().forEach((p, i) => { if (!has('addr', p.address)) chips.push(['saved:' + i, (p.label || p.address).slice(0, 28)]); });
  return `<div class="chips">${chips.map(([v, l]) => `<button data-act="place" data-ctx="${ctx}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>
    <div class="addr"><input type="text" placeholder="Name of the place or its address" value="${esc(prefill)}" id="addr-${ctx}" autocomplete="off" enterkeyhint="search" data-lookup><button data-act="place" data-ctx="${ctx}" data-v="addr">Save</button></div>
    ${remember ? `<label class="rem"><input type="checkbox" id="rem-${ctx}" ${opts.length ? '' : 'checked'}> Add as a possible place for “${esc(ev?.title || 'this event')}”</label>` : ''}`;
}

function questionCard(q, i, d) {
  const ev = id => d.events.find(e => e.id === id) || { title: '?', start: 0, end: 0 };
  const when = e => `${U.fmt(e.start)}–${U.fmt(e.end)}`;
  if (q.kind === 'where') {
    const e = ev(q.ev);
    const n = titleOptions(e).length;
    return `<div class="q"><b>${n ? `Where is “${esc(e.title)}” today?` : `Where is “${esc(e.title)}”?`}</b><small>${when(e)}${n ? '' : ' · no location in calendar'}</small>${placePicker('q' + i, { ev: e })}</div>`;
  }
  if (q.kind === 'unclear' || q.kind === 'partial') {
    const e = ev(q.ev);
    return `<div class="q"><b>${q.kind === 'unclear' ? `Can't find “${esc(locText(e))}” on the map` : q.far ? `“${esc(locText(e))}” — the place I found is ~${U.dur(q.far)} away. Is that right?` : `Is “${esc(locText(e))}” the right place?`}</b>
      <small>${esc(e.title)} · ${when(e)}</small>${placePicker('q' + i, { remember: false, prefill: locText(e), yes: q.kind === 'partial' })}</div>`;
  }
  if (q.kind === 'overlap') {
    const a = ev(q.a), b = ev(q.b);
    return `<div class="q"><b>These overlap — which will you go to?</b><small>“${esc(a.title)}” ${when(a)} and “${esc(b.title)}” ${when(b)}</small>
      <div class="chips"><button data-act="ans" data-i="${i}" data-v="a">${esc(a.title)}</button><button data-act="ans" data-i="${i}" data-v="b">${esc(b.title)}</button><button data-act="ans" data-i="${i}" data-v="both">Both are fine</button></div></div>`;
  }
  if (q.kind === 'taskDuring') {
    const e = ev(q.ev);
    return `<div class="q"><b>Can you do “${esc(q.name)}” during “${esc(e.title)}”?</b><small>${when(e)}${q.trip ? ` · about ${q.trip} min there by public transport` : ''}</small>
      <div class="chips"><button data-act="ans" data-i="${i}" data-v="yes">Yes</button><button data-act="ans" data-i="${i}" data-v="any">Yes, any task during “${esc(e.title)}”</button><button data-act="ans" data-i="${i}" data-v="no">No</button></div></div>`;
  }
  if (q.kind === 'mealDuring') {
    const e = ev(q.ev);
    return `<div class="q"><b>No free time for ${esc(q.name.toLowerCase())}. Can you eat during “${esc(e.title)}”?</b><small>${when(e)}</small>
      <div class="chips"><button data-act="ans" data-i="${i}" data-v="always">Yes, always during “${esc(e.title)}”</button><button data-act="ans" data-i="${i}" data-v="today">Yes, today</button><button data-act="ans" data-i="${i}" data-v="no">No</button></div></div>`;
  }
  if (q.kind === 'carry') {
    return `<div class="q"><b>Are you taking your ${esc(q.name.toLowerCase())} with you today?</b><small>Some tasks need it, and you'll have about ${U.dur(q.awayMin)} free away from home.</small>
      <div class="chips"><button data-act="ans" data-i="${i}" data-v="yes">Yes</button><button data-act="ans" data-i="${i}" data-v="no">No</button></div></div>`;
  }
  if (q.kind === 'late') {
    const e = ev(q.ev), pr = ev(q.prev);
    return `<div class="q"><b>You can't make “${esc(e.title)}” on time</b><small>Travel takes ${q.need} min but “${esc(pr.title)}” ends ${q.have} min before — ~${q.late} min late.</small>
      <div class="chips"><button data-act="ans" data-i="${i}" data-v="early">Leave “${esc(pr.title)}” early</button>
      ${q.alt ? `<button data-act="ans" data-i="${i}" data-v="alt">${MODE_LABEL[q.alt.mode]} instead (arrive ${U.fmt(q.alt.arrive)})</button>` : ''}
      <button data-act="ans" data-i="${i}" data-v="skip">Skip “${esc(e.title)}”</button><button data-act="ans" data-i="${i}" data-v="late">I'll be late</button></div></div>`;
  }
  return '';
}

function welcomeCard() {
  return `<div class="welcome"><h3>Welcome! Quick setup</h3>
    <label>1. Your home address<input type="text" data-bind="settings.home" value="${esc(S.settings.home)}" placeholder="Street, city" autocomplete="street-address"></label>
    <p>2. Connect your Apple Calendar (one-time setup) in <a href="#" data-act="set-open" data-k="cal">Settings</a>.</p>
    <p>3. Optional: add a Google Maps key in Settings for live traffic & transit times (otherwise rough estimates).</p>
    <p>4. Add your tasks in the <a href="#" data-act="tab" data-v="tasks">Tasks</a> tab, then tap <b>Plan my day</b>.</p>
    <button class="primary" data-act="onboarded">Got it</button></div>`;
}

// ───────────────────────── block sheets ─────────────────────────
function openBlock(b) {
  const d = getDay(curDay);
  if (b.type === 'break' || b.type === 'ready') return;
  if (b.type === 'fun') {
    const ideas = S.tasks.filter(t => !t.done && isFun(t)).slice(0, 6);
    return openSheet(`<h3>Time for yourself ${tip('Kept free so the day is not all work. Change how much in Settings.')}</h3><p class="muted">${U.fmt(b.start)} – ${U.fmt(b.end)}</p>
      ${ideas.length ? `<p class="lbl">From your list</p><div class="chips">${ideas.map(t => `<button data-act="edit-task" data-id="${t.id}">${esc(t.title)}</button>`).join('')}</div>` : ''}
      <button data-act="fun-add">Add something fun to my tasks</button>
      <button data-act="fun-skip">Not today</button>`);
  }
  const time = `${U.fmt(b.start)} – ${U.fmt(b.end)} · ${U.dur((b.end - b.start) / MIN)}`;
  if (b.type === 'task') {
    const t = findTask(b.taskId);
    openSheet(`<p class="kind">${t?.habit ? 'Habit' : 'Task'}</p><h3>${esc(b.title)}</h3><p class="muted">${time}${t && !t.done ? ` · ${U.dur(t.remaining)} left in total` : ''}</p>
      <button class="primary" data-act="sheet-check" data-id="${b.id}">${b.done ? 'Not done' : '✓ Done'}</button>
      ${t ? `<p class="lbl">Needs more time?</p><div class="chips"><button data-act="more" data-id="${b.id}" data-m="15">+15 min</button><button data-act="more" data-id="${b.id}" data-m="30">+30 min</button><button data-act="more" data-id="${b.id}" data-m="60">+1 h</button></div>
      ${fixBtn(b)}
      <button data-act="mv-open" data-kind="task" data-id="${t.id}">Can it move to another time?</button>
      <button data-act="snooze" data-id="${t.id}">Leave it out ${dayIn(curDay)}</button>
      <button data-act="edit-task" data-id="${t.id}">Edit task…</button>` : ''}`);
  } else if (b.type === 'meal') {
    openSheet(`<p class="kind">Meal</p><h3>${esc(b.title)}</h3><p class="muted">${time}</p>
      <button class="primary" data-act="sheet-check" data-id="${b.id}">${b.done ? 'Not eaten' : '✓ Eaten'}</button>
      ${fixBtn(b)}
      <button data-act="skip-meal" data-k="${b.meal}">Skip ${esc(b.title.toLowerCase())} today</button>`);
  } else if (b.type === 'event') {
    const e = findEv(b.ev); if (!e) return;
    const p = placeFor(e);
    const where = p.type === 'online' ? 'Online / no travel' : p.type === 'same' ? 'Same place as before' : p.type === 'home' ? 'Home' : p.type === 'addr' ? '' + esc(p.address) : 'Unknown';
    const now = Date.now(), running = curDay === U.todayKey() && e.start <= now && now < e.end;
    openSheet(`<p class="kind">Event${e.source === 'cal' ? ' · from your calendar' : ''}</p><h3>${esc(e.title)}</h3><p class="muted">${U.fmt(e.start)} – ${U.fmt(e.end)}${e.source === 'manual' ? ' · added manually' : ''}${e.edit ? ' · edited in planner' : ''}</p>
      ${running ? `<button class="primary" data-act="ev-finish" data-id="${e.id}">Finished now</button>
        <div class="chips"><button data-act="ev-extend" data-id="${e.id}" data-m="15">Running late +15 min</button><button data-act="ev-extend" data-id="${e.id}" data-m="30">+30 min</button></div>` : ''}
      <button data-act="mv-open" data-kind="ev" data-id="${e.id}">Can it move to another time?</button>
      <button data-act="ev-edit" data-id="${e.id}">Edit in planner (name, time)</button>
      ${e.movedFrom ? `<button data-act="ev-unmove" data-id="${e.id}">Undo the move (back to ${esc(U.dayLabel(e.movedFrom.key).toLowerCase())} ${U.fmt(e.movedFrom.start)})</button>` : ''}
      ${e.edit && e.source === 'manual' ? `<button data-act="ev-reset" data-id="${e.id}">Back to ${U.fmt(e.orig?.start)}–${U.fmt(e.orig?.end)}</button>` : ''}
      ${e.edit && e.source === 'cal' ? `<button data-act="ev-reset" data-id="${e.id}">Back to calendar version (${esc(e.orig?.title || '')} ${e.orig ? U.fmt(e.orig.start) + '–' + U.fmt(e.orig.end) : ''})</button>` : ''}
      <p><b>Where:</b> ${where}</p>
      ${b.how ? `<p class="lbl">How to get there · leave ${U.fmt(b.how.leave)}</p>${stepList(b.how.steps)}<button data-act="open" data-id="${b.how.leg}">Change how I get there</button>` : ''}
      ${p.type === 'addr' ? `<a class="btn" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.address)}" target="_blank" rel="noopener">Open in Maps</a>` : ''}
      <p class="lbl">Change location</p>${placePicker('ev:' + e.id, { prefill: locText(e), ev: e })}
      ${titleOptions(e).length ? `<p class="lbl">Possible places for “${esc(e.title)}”${titleOptions(e).length > 1 ? ' (I ask each day)' : ''}</p>
        ${titleOptions(e).map((o, i) => `<div class="place"><span>${esc(placeLabel(o))}</span><button class="mini danger" data-act="opt-del" data-id="${e.id}" data-i="${i}">✕</button></div>`).join('')}` : ''}
      <p class="lbl">Bring to “${esc(e.title)}” ${tip('Remembered for every event with this name. The plan reminds you on the way there.')}</p>
      <div class="chips">${(S.settings.things || []).filter(th => !th.fixed).map(th => `<button class="${evBring(e).includes(th.id) ? 'on' : ''}" data-act="ev-bring" data-id="${e.id}" data-th="${esc(th.id)}">${esc(th.name)}</button>`).join('')}</div>
      <div class="addr"><input type="text" id="evthing" placeholder="Something else, e.g. Gym bag"><button data-act="ev-bring-new" data-id="${e.id}">Add</button></div>
      <p class="lbl">During “${esc(e.title)}” I can also</p>
      <div class="chips"><button class="${eventRule(e).meals ? 'on' : ''}" data-act="ev-rule" data-id="${e.id}" data-r="meals">Eat meals</button><button class="${eventRule(e).tasks ? 'on' : ''}" data-act="ev-rule" data-id="${e.id}" data-r="tasks">Do tasks</button></div>
      <button data-act="ev-skip" data-id="${e.id}">${e.skip ? 'I\'m going after all' : 'Skip this event'}</button>
      ${e.source === 'manual' ? `<button class="danger" data-act="ev-del" data-id="${e.id}">Delete event</button>` : ''}`);
  } else if (b.type === 'travel') {
    openTravel(b);
  }
}

/** Free times on a planned day where something of this length fits (not counting the thing itself). */
function freeSlots(k, durMin, isSelf) {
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
/** "Can it move to another time?" Offer times where it fits; the choice is remembered and can be changed again. */
function openMove(kind, id) {
  const ev = kind === 'ev' ? findEv(id) : null, t = kind === 'task' ? findTask(id) : null;
  const blk = getDay(curDay).plan?.blocks.find(b => kind === 'ev' ? b.ev === id : b.taskId === id);
  const durMin = ev ? (ev.end - ev.start) / MIN : t ? Math.min(t.remaining, blk ? (blk.end - blk.start) / MIN : t.remaining) : 30;
  const isSelf = b => kind === 'ev' ? b.ev === id || b.leg === id : b.taskId === id;
  const days = kind === 'ev' ? [curDay] : Array.from({ length: 4 }, (_, i) => U.addDays(curDay < U.todayKey() ? U.todayKey() : curDay, i)).filter(k => !t?.due || k <= t.due);
  const groups = days.map(k => ({ k, times: freeSlots(k, durMin, isSelf) })).filter(g => g.times.length);
  const title = ev ? ev.title : t?.title || '';
  openSheet(`<p class="kind">${ev ? 'Event' : t?.habit ? 'Habit' : 'Task'}</p><h3>Move “${esc(title)}”</h3><p class="muted">${U.dur(durMin)}${ev?.source === 'cal' ? ' · only in the planner, your calendar stays as it is' : ''}</p>
    ${groups.length ? groups.map(g => `<p class="lbl">${esc(U.dayLabel(g.k))}</p><div class="chips">${g.times.map(st => `<button data-act="mv-pick" data-kind="${kind}" data-id="${id}" data-k="${g.k}" data-s="${st}" data-m="${durMin}">${U.fmt(st)}–${U.fmt(st + durMin * MIN)}</button>`).join('')}</div>`).join('')
      : `<p>There's no free time for it${kind === 'ev' ? ' this day' : ' in the next days'}.</p>`}
    ${t?.pin ? `<button data-act="mv-unpin" data-id="${id}">Let the planner choose again</button>` : ''}
    ${ev?.edit ? `<button data-act="ev-reset" data-id="${id}">Back to the calendar's time</button>` : ''}`);
}

const stepList = steps => `<ol class="route">${(steps || []).map(st => `<li class="st-${st.type}"><i class="mi">${modeIcon(st.type)}</i><span>${esc(st.text)}</span></li>`).join('')}</ol>`;

/** Extra time on a trip to an event: arrive earlier, just to be sure. */
function pillowPick(b) {
  const e = findEv(b.leg); if (!e) return '';
  const rule = S.eventRules?.[titleKey(e)]?.pillow, cur = e.pillow ?? rule ?? 0, usual = +S.settings.buffer || 0;
  return `<p class="lbl">Extra time, just to be sure ${tip(`Arrive this much earlier.${usual ? ` On top of your usual ${usual} min for every trip (Settings).` : ''}`)}</p>
    <div class="chips">${[0, 5, 10, 15, 30].map(m => `<button class="${cur === m ? 'on' : ''}" data-act="pillow" data-ev="${e.id}" data-m="${m}">${m ? '+' + m + ' min' : 'None'}</button>`).join('')}</div>
    ${cur ? `<div class="chips"><button class="${rule === cur ? 'on' : ''}" data-act="pillow-all" data-ev="${e.id}">Every time for “${esc(e.title)}”</button></div>` : ''}`;
}
function openTravel(b) {
  const d = getDay(curDay), pref = legPref(d.legModes[b.leg]);
  const veh = pref.vehicles || [];
  const optBtn = (o, i) => `<button class="opt ${o.mode === b.mode && (o.via?.address || '') === (b.via?.address || '') ? 'on' : ''}" data-act="pick-opt" data-id="${b.id}" data-i="${i}"><i class="mi">${modeIcon(o.mode)}</i>
      <b>${MODE_LABEL[o.mode]}${o.via ? ` via ${esc(o.via.name || o.via.address)}` : ''}</b>
      <span>Leave ${U.fmt(o.leave)}, arrive ${U.fmt(o.arrive)} · ${U.dur((o.arrive - o.leave) / MIN)}</span><small>${esc(o.summary || '')}</small></button>`;
  const nav = b.via
    ? `<a class="btn" href="${navUrl(b.from, { address: b.via.address }, b.from && b.via && b.steps?.[0]?.type === 'car' ? 'car' : 'transit')}" target="_blank" rel="noopener">Directions to ${esc(b.via.name || b.via.address)}</a>
       <a class="btn" href="${navUrl({ address: b.via.address }, b.to, b.steps?.at(-1)?.type === 'car' ? 'car' : 'transit')}" target="_blank" rel="noopener">Directions from ${esc(b.via.name || b.via.address)}</a>`
    : `<a class="btn primary" href="${navUrl(b.from, b.to, b.mode)}" target="_blank" rel="noopener">Open directions in Google Maps</a>`;
  openSheet(`<p class="kind">Trip</p><h3>${esc(b.title)}</h3><p class="muted">${esc(b.from?.label || '')} → ${esc(b.to?.label || '')}</p>
    ${b.warn ? `<p class="bad">${esc(b.warn)}</p>` : ''}
    <p class="lbl">Your route · leave ${U.fmt(b.start)} ${b.est ? tip('Times are rough estimates. Add a Google Maps key in Settings for live traffic and timetables.') : ''}</p>${stepList(b.steps)}
    ${nav}
    <p class="lbl">Choose how to get there</p>
    ${(b.options || []).map(optBtn).join('')}
    <div class="chips">${['walk', 'bike'].filter(m => !(b.options || []).some(o => o.mode === m)).map(m => `<button data-act="pick-mode" data-leg="${b.leg}" data-m="${m}">${MODE_LABEL[m]}</button>`).join('')}</div>
    <p class="lbl">Public transport — use only</p>
    <div class="chips">${VEHICLES.map(([v, l]) => `<button class="${veh.includes(v) ? 'on' : ''}" data-act="veh" data-leg="${b.leg}" data-v="${v}">${l}</button>`).join('')}${veh.length ? `<button data-act="veh" data-leg="${b.leg}" data-v="">Any</button>` : ''}</div>
    ${S.settings.hasCar !== false ? `<p class="lbl">Drive to a station, then public transport</p>
    <div class="addr"><input type="text" id="via-addr" placeholder="e.g. a train station or P+R"><button data-act="via-new" data-leg="${b.leg}">Use</button></div>
    <label class="rem"><input type="checkbox" id="via-rem" checked> Save as a transfer point</label>` : ''}
    ${pillowPick(b)}
    ${pref.mode || veh.length ? `<button data-act="pick-mode" data-leg="${b.leg}" data-m="">Reset to my default (${MODE_LABEL[S.settings.mode]})</button>` : ''}
`);
}

function setLegPref(leg, patch) {
  const d = getDay(curDay);
  const next = { ...legPref(d.legModes[leg]), ...patch };
  if (!next.mode && !next.vehicles?.length) delete d.legModes[leg]; else d.legModes[leg] = next;
  closeSheet(); save(); replan({ ask: false });
}

/** Change an event only inside the planner. Calendar events keep their edit across syncs. */
function editEvent(e, patch) {
  if (e.source === 'cal' || e.source === 'manual') {
    if (!e.orig) e.orig = { title: e.title, start: e.start, end: e.end };
    e.edit = { ...(e.edit || {}), ...patch };
  }
  Object.assign(e, patch);
}

// ───────────────────────── tasks ─────────────────────────
/** Places you can pin a task to: home + places from your events and answers. */
function knownPlaces() {
  const out = new Map();
  const add = (address, label) => { const k = 'a:' + U.norm(address); if (address && !out.has(k)) out.set(k, { key: k, address, label: label || address.split(',')[0].trim() }); };
  for (const p of Object.values(S.places)) if (p.type === 'addr') add(p.address, p.label && p.label !== p.address ? p.label : null);
  const evs = Object.values(S.days).flatMap(d => d.events).sort((a, b) => b.start - a.start);
  for (const e of evs) { const p = placeOf(e); if (p.type === 'addr') add(p.address); }
  if (S.settings.home) out.delete('a:' + U.norm(S.settings.home));
  return [...out.values()].slice(0, 10);
}
const thingName = id => (S.settings.things || []).find(t => t.id === id)?.name || id;
/** A small "?" that shows a hint on tap; hints stay out of sight otherwise. */
const tip = html => `<button class="tip" data-act="tip" data-t="${esc(html)}" aria-label="Help">?</button>`;

const HABIT_WHEN = [['', 'Any time'], ['wake', 'After waking up'], ['bed', 'Before bed'], ['home', 'Arriving home'], ['after', 'After…'], ['before', 'Before…'], ['at', 'At a set time']];
const habitWhens = t => { const w = t.habit?.when; return Array.isArray(w) ? w : w ? [w] : []; };
/** Key for "done today": one per moment when a habit happens several times a day. */
const habitKey = (t, occ) => habitWhens(t).length > 1 && occ != null ? t.id + '#' + occ : t.id;
function habitText(t, occ) {
  const h = t.habit; if (!h) return '';
  const ws = occ != null ? [occ] : habitWhens(t);
  const name = w => w === 'after' ? 'after ' + (refName(h.after) || '…') : w === 'before' ? 'before ' + (refName(h.before) || '…')
    : w === 'at' ? 'at ' + (h.at || '…') : HABIT_WHEN.find(([v]) => v === w)?.[1].toLowerCase() || '';
  const parts = ws.filter(Boolean).map(name);
  return (habitWhens(t).length > 1 ? `${habitWhens(t).length}× daily` : 'daily') + (parts.length ? ' · ' + parts.join(', ') : '');
}
function constraintText(t) {
  const parts = [];
  if (t.habit) parts.push(habitText(t, t._occ));
  parts.push(...prefText(t));
  if (t.afterRef?.must) parts.push('only after ' + refName(t.afterRef.ref));
  if (daysText(t)) parts.push(daysText(t));
  if (t.evRel) parts.push(`${t.evRel.when} ${t.evRel.title}`);
  if (t.duringEv?.length) parts.push('during ' + t.duringEv.join(', '));
  if (t.withTask) { const w = findTask(t.withTask); if (w) parts.push('with ' + w.title); }
  if (windowText(t)) parts.push(windowText(t));
  if (t.where?.key) parts.push(t.where.key === 'home' ? 'Home' : 'At ' + t.where.label);
  for (const n of t.needs || []) parts.push(thingName(n));
  return parts;
}

function addTasks(text, opts = {}) {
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
      toast(`New item “${tag}” added, see Items`);
      needs.push(id); return sp;
    });
    const l = U.parseTaskLine(line);
    if (!l) continue;
    const min = l.min || (opts.asHabit ? 10 : +S.settings.defaultTaskMin || 30);
    if (opts.asHabit) habit ||= {};
    const curFilter = taskView().filter;
    if (!cat && cats().some(c => c.id === curFilter)) cat = curFilter; // adding while a category is shown
    S.tasks.push({ id: U.uid(), title: l.title, min, remaining: min, created: Date.now(), ...(l.prio ? { prio: true } : {}),
      ...(where ? { where } : {}), ...(needs.length ? { needs } : {}), ...(cat ? { cat } : {}), ...(after ? { after } : {}), ...(before ? { before } : {}),
      ...(days ? { days } : {}), ...(evRel ? { evRel } : {}), ...(habit ? { habit } : {}), ...(pref ? { pref } : {}), ...(duringEv ? { duringEv } : {}),
      ...(due ? { due } : {}), ...(dueTime ? { dueTime } : {}), ...(spread ? { spread } : {}), ...(perDay ? { perDay } : {}) });
    n++;
  }
  if (n) touch();
  return n;
}

const CAT_COLORS = ['#3b82f6', '#0ea5a4', '#f08c2e', '#eab308', '#d946ef', '#ec4899', '#84cc16', '#a3a3a3'];
function cats() {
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
const catOf = t => cats().find(c => c.id === t.cat);
const isFun = t => !!(t.fun || t.cat === 'fun' || catOf(t)?.fun);
const EFF = { light: 'Light', normal: 'Normal', hard: 'Hard' };
/** "today", "tomorrow", "on Fri 5.12." */
const dayIn = k => { const l = U.dayLabel(k); return /^(today|tomorrow)$/i.test(l) ? l.toLowerCase() : 'on ' + l; };
const priOf = t => t.prio ? 'high' : t.low ? 'low' : 'normal';
const PRI = { high: 'High', normal: 'Normal', low: 'Low' };
const priRank = t => t.prio ? 0 : t.low ? 2 : 1;
function windowText(t) {
  if (t.after && t.before) return `${t.after}–${t.before}`;
  if (t.after) return `after ${t.after}`;
  if (t.before) return `before ${t.before}`;
  return '';
}
/** "due today 14:00", "overdue", "due Fri 5 Dec" */
function dueText(t) {
  if (!t.due) return '';
  // midnight is the end of the day before: "due Sat 00:00" reads as "by end of Fri"
  const mid = t.dueTime === '00:00', key = mid ? U.addDays(t.due, -1) : t.due;
  const n = U.daysBetween(U.todayKey(), key), tm = t.dueTime && !mid ? ' ' + t.dueTime : '';
  if (n < 0 || (mid && n < 0)) return 'overdue';
  const day = n === 0 ? 'today' : n === 1 ? 'tomorrow' : U.dayLabel(key);
  return mid ? 'due by end of ' + day : 'due ' + day + tm;
}
const dueSoon = t => t.due && U.daysBetween(U.todayKey(), t.due) <= 3;
/** How much of a task you'd do in one day (spread tasks: the daily share). */
const dailyMin = t => !t.spread ? t.remaining : t.perDay || (t.due ? Math.ceil(t.remaining / Math.max(1, U.daysBetween(U.todayKey(), t.due) + 1)) : 60);
const perDayText = t => t.spread ? (t.perDay ? `${U.dur(t.perDay)}/day` : 'spread over days') : '';
/** Next date for "fri", "tomorrow", "12.12", "2026-12-12". */
function parseDay(w) {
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
function blockedNow(t) {
  const b = t.block; if (!b) return false;
  if (b.kind === 'manual') return true;
  if (b.kind === 'until') return U.at(b.until || U.todayKey(), b.untilTime || '00:00') > Date.now();
  if (b.kind === 'task') { const d = findTask(b.task); return !!d && !d.done; }
  return false;
}
function blockText(t) {
  const b = t.block; if (!b) return '';
  if (b.kind === 'manual') return b.note ? 'waiting: ' + b.note : 'blocked';
  if (b.kind === 'until') return 'blocked until ' + (b.until ? U.dayLabel(b.until) : '?') + (b.untilTime ? ' ' + b.untilTime : '');
  if (b.kind === 'task') return 'after “' + (findTask(b.task)?.title || '?') + '”';
  return '';
}
/** Event names you have, most frequent first (for picking "after Gym", "during Work"). */
function eventTitles() {
  const n = new Map();
  for (const d of Object.values(S.days)) for (const e of d.events || []) {
    if (e.allDay || e.kind === 'move') continue;
    const k = U.norm(e.title); const c = n.get(k) || { title: e.title, n: 0 }; c.n++; n.set(k, c);
  }
  return [...n.values()].sort((a, b) => b.n - a.n).map(c => c.title);
}
const DAYS = [[1, 'Mo'], [2, 'Tu'], [3, 'We'], [4, 'Th'], [5, 'Fr'], [6, 'Sa'], [0, 'Su']];
function daysText(t) {
  const d = t.days; if (!d?.length) return '';
  const k = [...d].sort().join();
  if (k === '1,2,3,4,5') return 'weekdays';
  if (k === '0,6') return 'weekends';
  return DAYS.filter(([v]) => d.includes(v)).map(([, l]) => l).join(' ');
}
const listJoin = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
/** Upcoming planned pieces of a task: [{k, start, end}] from now on, across planned days. */
function plannedOf(id) {
  const today = U.todayKey(), now = Date.now(), out = [];
  for (const k of Object.keys(S.days).filter(k => k >= today).sort()) {
    for (const b of S.days[k].plan?.blocks || []) if (b.type === 'task' && b.taskId === id && !b.skip && b.end > now) out.push({ k, start: b.start, end: b.end });
  }
  return out;
}
const plannedText = id => { const l = plannedOf(id); return l.length ? l.map(b => `${U.dayLabel(b.k).toLowerCase()} ${U.fmt(b.start)}–${U.fmt(b.end)}`).join(', ') : ''; };
const FILTER_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>';
const taskView = () => (S.settings.taskView ||= { group: 'cat', filter: 'all' });

let taskViewChips = [];
/** Sort and filter, kept out of the list itself. */
function openTaskView() {
  const tv = taskView();
  openSheet(`<p class="kind">Tasks</p><h3>Sort and filter</h3>
    <p class="lbl">Group by</p>
    <div class="seg">${[['cat', 'Category'], ['prio', 'Priority'], ['list', 'My order']].map(([v, l]) => `<button class="${tv.group === v ? 'on' : ''}" data-act="tgroup" data-v="${v}">${l}</button>`).join('')}</div>
    <p class="lbl">Show</p>
    <div class="chips">${taskViewChips.map(([id, name, n, color]) => `<button class="${tv.filter === id ? 'on' : ''}" data-act="tfilter" data-v="${id}">${color ? `<i class="dot" style="background:${color}"></i> ` : ''}${esc(name)} <span class="muted">${n}</span></button>`).join('')}</div>`);
}
function renderTasks() {
  cats();
  const today = U.todayKey(), tv = taskView();
  const isLater = t => (t.notBefore && t.notBefore > today) || (t.onDay && t.onDay > today);
  const pass = t => tv.filter === 'all' ? true : tv.filter === 'high' ? !!t.prio : tv.filter === 'due' ? dueSoon(t) : tv.filter === 'none' ? !catOf(t) : t.cat === tv.filter;
  const doneToday = (t, occ) => !!S.days[today]?.habits?.[habitKey(t, occ)];
  const open = S.tasks.filter(t => !t.done && !t.habit);
  const active = open.filter(t => !isLater(t) && !blockedNow(t));
  const shown = active.filter(pass), later = open.filter(t => isLater(t) && !blockedNow(t) && pass(t));
  const blocked = open.filter(t => blockedNow(t) && pass(t));
  const done = S.tasks.filter(t => t.done);
  const total = active.reduce((a, t) => a + t.remaining, 0);
  const order = new Map(S.tasks.map((t, i) => [t.id, i]));
  const dueKey = t => t.due ? t.due + (t.dueTime || '99') : '9';
  const sortT = list => tv.group === 'list' ? list : [...list].sort((a, b) => priRank(a) - priRank(b) || dueKey(a).localeCompare(dueKey(b)) || order.get(a.id) - order.get(b.id));

  const atRisk = new Set(deadlineRisks().map(r => r.t.id));
  const row = t => {
    const c = catOf(t), pr = priOf(t);
    const eff = isFun(t) ? '' : effortOf({ ...t, remaining: dailyMin(t) * MIN });
    // keep rows calm: time, deadline, and whether it's planned; everything else is in the detail
    const meta = [...(t.block && !t.done && blockedNow(t) ? [blockText(t)] : []), U.dur(t.remaining)];
    void eff;
    if (t.notBefore && t.notBefore > today && !t.done) meta.push('from ' + U.dayLabel(t.notBefore));
    if (t.onDay && !t.done) meta.push('on ' + U.dayLabel(t.onDay));
    return `<li class="task pri-${pr}" style="--c:${c?.color || 'var(--line)'}" data-act="edit-task" data-id="${t.id}" data-swipe="task:${t.id}">
      <button class="chk ${t.done || (t.habit && doneToday(t, t._occ)) ? 'on' : ''}" data-act="tdone" data-id="${t.id}"${t._occ != null ? ` data-occ="${t._occ}"` : ''} aria-label="Done">✓</button>
      <div class="tb"><span class="tt">${esc(t.title)}</span>
        <span class="meta">${t.due && !t.done ? `<b class="due${dueSoon(t) ? ' soon' : ''}${atRisk.has(t.id) ? ' risk' : ''}">${esc(dueText(t))}${atRisk.has(t.id) ? ' · won\'t make it' : ''}</b>` : ''}${tv.group !== 'cat' && c ? `<i class="cat">${esc(c.name)}</i>` : ''}${meta.map(m => `<span>${esc(m)}</span>`).join('')}${!t.done && !t.habit && plannedOf(t.id).length ? '<span class="planned">Planned</span>' : ''}</span></div>
      ${t.done ? '' : `<button class="flag ${pr}" data-act="tpri-cycle" data-id="${t.id}" aria-label="Priority: ${PRI[pr]}">${pr === 'normal' ? '' : PRI[pr]}</button>`}</li>`;
  };
  const section = (title, list, color) => list.length ? `<section class="tgroup">
      <h4>${color ? `<i class="dot" style="background:${color}"></i>` : ''}${esc(title)}<small>${list.length} · ${U.dur(list.reduce((a, t) => a + t.remaining, 0))}</small></h4>
      <ul class="tasks">${sortT(list).map(row).join('')}</ul></section>` : '';
  let body;
  if (!shown.length) body = `<div class="empty">${active.length ? 'Nothing here with this filter.' : 'No tasks yet. Type one above, or paste a whole list.'}</div>`;
  else if (tv.group === 'cat') body = [...cats().map(c => section(c.name, shown.filter(t => t.cat === c.id), c.color)), section('No category', shown.filter(t => !catOf(t)))].join('');
  else if (tv.group === 'prio') body = ['high', 'normal', 'low'].map(p => section(PRI[p] + ' priority', shown.filter(t => priOf(t) === p))).join('');
  else body = `<section class="tgroup"><ul class="tasks">${shown.map(row).join('')}</ul></section>`;

  const count = f => active.filter(f).length;
  const fchips = [['all', 'All', active.length], ['high', 'High', count(t => t.prio)], ['due', 'Due soon', count(dueSoon)], ...cats().map(c => [c.id, c.name, count(t => t.cat === c.id), c.color]), ['none', 'No category', count(t => !catOf(t))]]
    .filter(([id, , n]) => id === 'all' || n || tv.filter === id);
  const modeSeg = '';
  if (view === 'habits') {
    const all = S.tasks.filter(t => t.habit && !t.done)
      .flatMap(t => { const ws = habitWhens(t); return (ws.length ? ws : ['']).map(w => ({ ...t, _w: w, _occ: ws.length > 1 ? w : undefined })); });
    const groups = [['wake', 'After waking up'], ['', 'During the day'], ['after', 'After a task'], ['home', 'Arriving home'], ['bed', 'Before bed']];
    main.innerHTML = `<header class="top"><div class="ttl left"><b>Habits</b><small>${all.filter(t => doneToday(t, t._occ)).length} of ${all.length} done today</small></div></header>${replanNotice()}
      ${all.length ? groups.map(([w, l]) => { const g = all.filter(t => t._w === w); return g.length ? `<section class="tgroup"><h4>${l}<small>${g.length}</small></h4><ul class="tasks">${g.map(row).join('')}</ul></section>` : ''; }).join('') : '<div class="empty">No habits yet.</div>'}`;
    return;
  }
  taskViewChips = fchips;
  const curF = fchips.find(f => f[0] === tv.filter);
  const fold = (title, list, extra = '') => list.length ? `<details class="donebox"><summary>${title} (${list.length})</summary><ul class="tasks${extra}">${sortT(list).map(row).join('')}</ul>${extra === ' done' ? '<button data-act="clear-done">Clear done tasks</button>' : ''}</details>` : '';
  main.innerHTML = `<header class="top"><div class="ttl left"><b>Tasks</b><small>${active.length} to do · ${U.dur(total)}</small></div>
    <button class="iconbtn" data-act="tview" aria-label="Sort and filter">${FILTER_ICON}</button></header>${replanNotice()}
    ${tv.filter !== 'all' && curF ? `<div class="chips fnow"><button class="on" data-act="tfilter" data-v="all">${esc(curF[1])} ×</button></div>` : ''}
    ${body}
    ${fold('Later', later)}${fold('Blocked', blocked)}${fold('Done', done, ' done')}
`;
}

function durChips(id, cur) {
  const preset = [1, 5, 10, 30, 60, 120, 180];
  const custom = !preset.includes(cur);
  return `<div class="chips">${preset.map(m => `<button class="${m === cur ? 'on' : ''}" data-act="setdur" data-id="${id}" data-m="${m}">${U.dur(m)}</button>`).join('')}<button class="${custom ? 'on' : 'ghost'}" data-act="dur-other" data-id="${id}">${custom ? U.dur(cur) : 'Other'}</button></div>`;
}
/** "15h", "1h30", "1.5h", "90", "90m" -> minutes */
function parseDur(txt) {
  const x = String(txt || '').trim().toLowerCase().replace(',', '.');
  let m;
  if ((m = x.match(/^(\d+(?:\.\d+)?)\s*h(?:\s*(\d+)\s*m?(?:in)?)?$/))) return Math.round(parseFloat(m[1]) * 60) + (+m[2] || 0);
  if ((m = x.match(/^(\d+):(\d{2})$/))) return +m[1] * 60 + +m[2];
  if ((m = x.match(/^(\d+)\s*(?:m|min)?$/))) return +m[1];
  return 0;
}
function syncTaskChips(t) {
  document.querySelectorAll('[data-act="twin"]').forEach(b => b.classList.toggle('on', (t.after || '') === b.dataset.a && (t.before || '') === b.dataset.b));
  document.querySelectorAll('[data-act="tdue"]').forEach(b => { if (b.dataset.v) b.classList.toggle('on', t.due === b.dataset.v); });
}
const evBring = e => S.eventRules?.[titleKey(e)]?.bring || [];
/** Redraw the open sheet in place, keeping the scroll position. */
function refreshSheet(draw) { const panel = $('#sheet .panel'), y = panel.scrollTop; draw(); panel.scrollTop = y; }
function setPri(t, v) { delete t.low; t.prio = v === 'high'; if (v === 'low') t.low = true; if (!t.prio) delete t.prio; }
function setWin(t, a, b) { if (a) t.after = a; else delete t.after; if (b) t.before = b; else delete t.before; }

/** Re-render the open task editor in place (keeps it open and keeps the scroll position). */
function refreshTaskEdit(t) {
  if (wiz) return wizRender();
  const panel = $('#sheet .panel'), y = panel.scrollTop;
  openTaskEdit(t);
  panel.scrollTop = y;
}
const editing = () => sheetOpen && !!$('#ttitle');

const TOD = [['', 'Any time'], ['morning', 'Morning'], ['midday', 'Midday'], ['afternoon', 'Afternoon'], ['evening', 'Evening']];
const editOpen = new Set();
document.addEventListener('toggle', e => { const g = e.target.dataset?.g; if (g) e.target.open ? editOpen.add(g) : editOpen.delete(g); }, true);
const prefTod = t => { const v = t.pref?.tod; return !v ? [] : Array.isArray(v) ? v : [v]; };
const prefDays = t => { const d = t.pref?.days; return !d ? [] : Array.isArray(d) ? d : d === 'we' ? [0, 6] : [1, 2, 3, 4, 5]; };
function refName(ref) {
  if (!ref) return '';
  const i = ref.indexOf(':'), k = i < 0 ? 'task' : ref.slice(0, i), id = i < 0 ? ref : ref.slice(i + 1);
  if (k === 'meal') return mealList().find(m => m.k === id)?.name || id;
  if (k === 'ev') return id;
  if (k === 'cat') return 'any ' + (cats().find(c => c.id === id)?.name || '?') + ' task';
  return findTask(id)?.title || '?';
}
/** Pick a meal, event, habit, task or category to tie something to. */
function refOptions(cur, selfId, { cats: withCats = false } = {}) {
  const others = S.tasks.filter(x => !x.done && x.id !== selfId);
  const opt = (v, l) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(l)}</option>`;
  const evs = eventTitles();
  return `<optgroup label="Meals">${mealList().map(m => opt('meal:' + m.k, m.name)).join('')}</optgroup>
    ${evs.length ? `<optgroup label="Events">${evs.map(e => opt('ev:' + e, e)).join('')}</optgroup>` : ''}
    ${others.some(x => x.habit) ? `<optgroup label="Habits">${others.filter(x => x.habit).map(x => opt('task:' + x.id, x.title)).join('')}</optgroup>` : ''}
    ${others.some(x => !x.habit) ? `<optgroup label="Tasks">${others.filter(x => !x.habit).map(x => opt('task:' + x.id, x.title)).join('')}</optgroup>` : ''}
    ${withCats ? `<optgroup label="Any task in a category">${cats().map(c => opt('cat:' + c.id, 'Any ' + c.name + ' task')).join('')}</optgroup>` : ''}`;
}
/** A picker for "after a task / habit / meal". */
function afterSelect(t, must) {
  const cur = t.afterRef && !!t.afterRef.must === must ? t.afterRef.ref : '';
  return `<select class="afterref" data-id="${t.id}" data-must="${must ? 1 : ''}"><option value="">${must ? 'Only after: anything' : 'Ideally after: anything'}</option>${refOptions(cur, t.id, { cats: true })}</select>`;
}
function prefText(t) {
  const out = [], tod = prefTod(t), d = prefDays(t);
  if (tod.length) out.push('ideally ' + TOD.filter(([v]) => tod.includes(v)).map(([, l]) => l.toLowerCase()).join(' or '));
  if (d.length) out.push('ideally ' + daysText({ days: d }));
  if (t.afterRef && !t.afterRef.must) out.push('ideally after ' + refName(t.afterRef.ref));
  return out;
}
let editId = null;
/* ---------- adding a task or habit: one question at a time ---------- */
// The essentials are always asked; a question only shows up when it matters (a long task, an item that isn't where the task is);
// everything else is offered at the end as optional details, each on its own small screen.
let wiz = null;
const longTask = t => !t.habit && t.min >= 90;
/** Items the task needs that can't be there: kept elsewhere and not portable. */
function itemClash(t) {
  const at = t.where?.key; if (!at) return [];
  return (t.needs || []).map(id => (S.settings.things || []).find(x => x.id === id)).filter(th => th && !canTake(th) && !keptAt(th).includes(at));
}
const wizSteps = () => {
  const t = wiz.id && findTask(wiz.id);
  const all = wiz.kind === 'task'
    ? ['name', 'cat', 'time', 'split', 'where', 'prio', 'due', 'items', 'clash', 'more', 'sum']
    : ['name', 'cat', 'time', 'moment', 'ref', 'days', 'where', 'items', 'clash', 'more', 'sum'];
  return all.filter(k => !t ? true
    : k === 'ref' ? habitWhens(t).some(w => ['after', 'before', 'at'].includes(w))
    : k === 'split' ? longTask(t)
    : k === 'clash' ? itemClash(t).length > 0 : true);
};
/** Closing while adding never loses anything: it pauses, and you can carry on from the same question. */
let wizPaused = null;
function wizClose() {
  if (!wiz) return closeSheet();
  const name = $('#wzname')?.value;
  if (name != null) wiz.draft = name;
  wizPaused = wiz; wiz = null; closeSheet();
  if (wizPaused.id) render(); // the task already exists with what you answered so far
  if (!wizPaused.id && !(wizPaused.draft || '').trim()) { wizPaused = null; return; }
  toast(`${wizPaused.kind === 'habit' ? 'Habit' : 'Task'} paused`, { label: 'Continue', fn: wizResume });
}
function wizResume() { if (!wizPaused) return; wiz = wizPaused; wizPaused = null; wizRender(); }
function wizStart(kind) {
  if (wizPaused?.kind === kind && (!wizPaused.id || findTask(wizPaused.id))) return wizResume(); // pick up where you left off
  wizPaused = null;
  wiz = { kind, step: 0, id: null, ret: false, from: view, detail: null }; wizRender(); setTimeout(() => $('#wzname')?.focus(), 320); }
function wizGo(key) { const i = wizSteps().indexOf(key); if (i >= 0) { wiz.step = i; wizRender(); } }
function wizNext() {
  const cur = wiz.key || wizSteps()[wiz.step]; // the question on screen (answers can change the list of steps)
  if (cur === 'name') {
    const v = ($('#wzname')?.value || '').trim(); if (!v) return;
    if (wiz.id) { findTask(wiz.id).title = v; touch(); }
    else {
      const lines = v.split(/\n+/).filter(x => x.trim());
      const n = addTasks(v, { asHabit: wiz.kind === 'habit' });
      if (!n) return;
      if (lines.length > 1) { const hab = wiz.kind === 'habit'; wiz = null; closeSheet(); render(); return toast(`${n} ${hab ? 'habits' : 'tasks'} added`); }
      wiz.id = S.tasks[S.tasks.length - 1].id;
    }
  }
  const steps = wizSteps();
  // a changed answer can add or remove a follow-up question: continue with the next question that still applies
  const full = wiz.kind === 'task' ? ['name', 'cat', 'time', 'split', 'where', 'prio', 'due', 'items', 'clash', 'more', 'sum'] : ['name', 'cat', 'time', 'moment', 'ref', 'days', 'where', 'items', 'clash', 'more', 'sum'];
  const nextKey = full.slice(full.indexOf(cur) + 1).find(k => steps.includes(k)) || 'sum';
  wiz.step = steps.indexOf(wiz.ret && !['split', 'clash', 'ref'].includes(nextKey) ? 'sum' : nextKey);
  if (steps[wiz.step] === 'sum') wiz.ret = false;
  wizRender();
}
function wizBack() { if (wiz.detail) { wiz.detail = null; return wizRender(); } if (wiz.step > 0) { wiz.step--; wiz.ret = false; wizRender(); } }
function wizAnswer(k, v) {
  const t = findTask(wiz.id); if (!t) return;
  if (k === 'cat') { if (v === 'new') { wiz.newCat = true; return wizRender(); } if (v) t.cat = v; else delete t.cat; }
  else if (k === 'time') { if (v === 'other') { wiz.other = true; return wizRender(); } t.min = t.remaining = +v; }
  else if (k === 'split') {
    delete t.spread; delete t.perDay; delete t.split;
    if (v === 'no') t.split = 'no'; else if (v === 'spread') t.spread = true; else if (v) t.split = +v;
  }
  else if (k === 'due') { if (v === 'pick') { wiz.pick = true; return wizRender(); } if (v) t.due = v; else { delete t.due; delete t.dueTime; } }
  else if (k === 'where') {
    if (v === 'new') { wiz.newPlace = true; return wizRender(); }
    if (!v) delete t.where; else if (v === 'home') t.where = { key: 'home', label: 'Home' }; else { const pl = knownPlaces().find(x => x.key === v); if (pl) t.where = { key: pl.key, label: pl.label, address: pl.address }; }
  }
  else if (k === 'prio') setPri(t, v);
  else if (k === 'moment') { // several moments are fine (e.g. brush teeth after waking and before bed)
    const cur = habitWhens(t), when = !v ? [] : cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v];
    t.habit = { ...(t.habit || {}), when }; touch(); return wizRender();
  }
  else if (k === 'days') { if (v) t.days = v.split(',').map(Number); else delete t.days; }
  else if (k === 'item') { const n = t.needs || []; t.needs = n.includes(v) ? n.filter(x => x !== v) : [...n, v]; if (!t.needs.length) delete t.needs; touch(); return wizRender(); }
  else if (k === 'clash') {
    if (v === 'drop') t.needs = (t.needs || []).filter(id => !itemClash(t).some(th => th.id === id));
    else if (v === 'take') { for (const th of itemClash(t)) { delete th.fixed; th.at = [...new Set([...keptAt(th), 'home'])]; } save(); }
    else { const pl = [{ key: 'home', label: 'Home' }, ...knownPlaces()].find(x => x.key === v) || { key: v, label: placeName(v) }; t.where = { key: pl.key, label: pl.label, ...(pl.address ? { address: pl.address } : {}) }; }
  }
  touch(); wiz.pick = wiz.other = wiz.newCat = wiz.newPlace = false; wizNext();
}
function wizFinish(more) {
  const t = findTask(wiz.id), from = wiz.from; wiz = null;
  if (!t) return closeSheet();
  touch();
  if (more) return openTaskEdit(t);
  closeSheet(); toast(`${t.habit ? 'Habit' : 'Task'} added`);
  if (from === 'today') replan({ ask: false }); else render();
}
/** Optional details offered at the end: [key, label, current value or '' when not set]. */
function wizDetails(t) {
  const hab = !!t.habit, dur = [...(t.duringEv || []), ...(t.withTask ? ['with ' + (findTask(t.withTask)?.title || '?')] : [])];
  return [
    !hab && ['pref', 'Preferred time and days', prefText(t).join(' · ')],
    ['win', 'Only between certain times', [t.after && 'from ' + t.after, t.before && 'by ' + t.before, !hab && t.onDay && 'on ' + U.dayLabel(t.onDay)].filter(Boolean).join(' · ')],
    !hab && ['days', 'Only on certain days', daysText(t)],
    !hab && ['after', 'After something', t.afterRef ? (t.afterRef.must ? 'only after ' : 'ideally after ') + refName(t.afterRef.ref) : ''],
    !hab && ['ev', 'Before or after an event', t.evRel ? `${t.evRel.when} ${t.evRel.title}` : ''],
    ['during', 'Can be done during something', dur.join(', ')],
    !hab && !longTask(t) && ['split', 'Splitting', t.spread ? 'over several days' : t.split === 'no' ? 'in one go' : typeof t.split === 'number' ? `pieces of ${t.split}+ min` : ''],
    !hab && ['block', 'Blocked for now', t.block ? blockText(t) : ''],
    ['eff', 'How demanding it is', t.effort ? EFF[t.effort] : ''],
  ].filter(Boolean);
}
function wizDetailBody(t, k) {
  const id = t.id, chips = (act2, opts, on) => `<div class="chips">${opts.map(([v, l]) => `<button class="${on(v) ? 'on' : ''}" data-act="${act2}" data-id="${id}" data-v="${v}">${l}</button>`).join('')}</div>`;
  if (k === 'pref') return `<p class="muted small">A hint: planned like this when it fits.</p><p class="lbl">Time of day</p>
    <div class="chips">${TOD.map(([v, l]) => `<button class="${v ? (prefTod(t).includes(v) ? 'on' : '') : (!prefTod(t).length ? 'on' : '')}" data-act="tpref" data-id="${id}" data-k="tod" data-v="${v}">${l}</button>`).join('')}</div>
    <p class="lbl">Days</p><div class="chips">${[['', 'Any day'], ['1,2,3,4,5', 'Weekdays'], ['0,6', 'Weekends']].map(([v, l]) => `<button class="${[...prefDays(t)].sort().join() === v ? 'on' : ''}" data-act="tpref" data-id="${id}" data-k="days" data-v="${v}">${l}</button>`).join('')}</div>
    <div class="chips days">${DAYS.map(([v, l]) => `<button class="${prefDays(t).includes(v) ? 'on' : ''}" data-act="tpref" data-id="${id}" data-k="day1" data-v="${v}">${l}</button>`).join('')}</div>`;
  if (k === 'win') return `<p class="muted small">A rule: never planned outside this.</p><div class="times"><label>Not before<input type="time" id="tafter" data-id="${id}" value="${t.after || ''}"></label>
    <label>Done by<input type="time" id="tbefore" data-id="${id}" value="${t.before || ''}"></label>
    ${t.habit ? '' : `<label class="full">Only on this date<input type="date" id="tday" data-id="${id}" value="${t.onDay || ''}"></label>`}</div>`;
  if (k === 'days') return `<p class="muted small">A rule: never planned on other days.</p>${chips('tdays', [['', 'Any day'], ['1,2,3,4,5', 'Weekdays'], ['0,6', 'Weekends']], v => [...(t.days || [])].sort().join() === v)}
    <div class="chips days">${DAYS.map(([v, l]) => `<button class="${t.days?.includes(v) ? 'on' : ''}" data-act="tday1" data-id="${id}" data-v="${v}">${l}</button>`).join('')}</div>`;
  if (k === 'after') return `<p class="lbl">Ideally after</p>${afterSelect(t, false)}<p class="lbl">Only after (a rule)</p>${afterSelect(t, true)}`;
  if (k === 'ev') return `${chips('tevrel', [['', 'No'], ['after', 'After'], ['before', 'Before']], v => (t.evRel?.when || '') === v)}
    ${t.evRel ? `<input type="text" id="tevtitle" data-id="${id}" list="evtitles" value="${esc(t.evRel.title || '')}" placeholder="Event name, e.g. Gym"><datalist id="evtitles">${eventTitles().map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}`;
  if (k === 'during') return `<p class="lbl">During these events</p><div class="chips">${[...new Set([...(t.duringEv || []), ...eventTitles().slice(0, 8)])].map(x => `<button class="${t.duringEv?.includes(x) ? 'on' : ''}" data-act="tduring" data-id="${id}" data-v="${esc(x)}">${esc(x)}</button>`).join('') || '<span class="muted small">No events yet</span>'}</div>
    <p class="lbl">Alongside a task</p><select id="twith" data-id="${id}"><option value="">None</option>${S.tasks.filter(x => !x.done && x.id !== id && x.withTask !== id).map(x => `<option value="${x.id}" ${t.withTask === x.id ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select>`;
  if (k === 'split') return `${chips('tsplit', [['', 'Auto'], ['no', 'In one go'], ['15', 'Pieces of 15+ min'], ['30', 'Pieces of 30+ min']], v => String(t.split ?? '') === v && !t.spread)}
    <p class="lbl">Over several days</p>${chips('tspread', [['', 'No'], ['auto', 'Auto'], ['30', '30 min/day'], ['60', '1h/day']], v => v ? t.spread && String(t.perDay || 'auto') === v : !t.spread)}`;
  if (k === 'block') return `${chips('tblock', [['', 'No'], ['manual', 'Until I unblock'], ['until', 'Until a date'], ['task', 'Until a task is done']], v => (t.block?.kind || '') === v)}
    ${t.block?.kind === 'until' ? `<div class="times due2"><label>Date<input type="date" id="tbuntil" data-id="${id}" value="${t.block.until || ''}"></label><label>Time<input type="time" id="tbtime" data-id="${id}" value="${t.block.untilTime || ''}"></label></div>` : ''}
    ${t.block?.kind === 'task' ? `<select id="tbtask" data-id="${id}"><option value="">Choose a task…</option>${S.tasks.filter(x => !x.done && x.id !== id && x.block?.task !== id).map(x => `<option value="${x.id}" ${t.block.task === x.id ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select>` : ''}`;
  if (k === 'eff') return `<p class="muted small">Demanding tasks get a longer break after them and aren't planned back to back.</p>${chips('teff', [['', 'Auto'], ['light', EFF.light], ['normal', EFF.normal], ['hard', EFF.hard]], v => (t.effort || '') === v)}`;
  return '';
}
function wizRender() {
  const steps = wizSteps(), key = steps[wiz.step], t = wiz.id && findTask(wiz.id), hab = wiz.kind === 'habit';
  const shown = key + '|' + (wiz.detail || ''), moved = wiz.shown && wiz.shown !== shown, back = moved && (wiz.detail ? false : steps.indexOf(wiz.shown.split('|')[0]) > wiz.step || wiz.shown.split('|')[1]);
  wiz.key = key; wiz.shown = shown;
  const kind = hab ? 'Habit' : 'Task';
  const dots = `<div class="wzdots">${steps.map((_, i) => `<i class="${i === wiz.step ? 'on' : i < wiz.step ? 'done' : ''}"></i>`).join('')}</div>`;
  const big = (k, opts, cur) => `<div class="wzlist">${opts.map(([v, l, sub, style]) => `<button class="${String(cur ?? '') === String(v) ? 'on' : ''}" ${style || ''} data-act="wz" data-k="${k}" data-v="${esc(String(v))}"><b>${l}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`).join('')}</div>`;
  const grid = (k, opts, cur) => `<div class="wzgrid">${opts.map(([v, l]) => `<button class="${String(cur ?? '') === String(v) ? 'on' : ''}" data-act="wz" data-k="${k}" data-v="${esc(String(v))}">${esc(l)}</button>`).join('')}</div>`;
  let q = '', body = '', next = '', skip = true;
  if (wiz.detail) {
    const d = wizDetails(t).find(x => x[0] === wiz.detail);
    q = d[1]; body = wizDetailBody(t, wiz.detail); next = `<button class="primary" data-act="wz-detail" data-k="">Done</button>`; skip = false;
  } else if (key === 'name') {
    q = hab ? 'What do you want to do regularly?' : 'What do you need to do?';
    body = `<textarea id="wzname" rows="2" placeholder="${hab ? 'e.g. Stretch' : 'e.g. Call the bank'}" enterkeyhint="next">${esc(t?.title || wiz.draft || '')}</textarea>`;
    next = `<button class="primary" data-act="wz-next" data-needs="#wzname">Next</button>`; skip = false;
  } else if (key === 'cat') {
    q = 'Which category?';
    body = big('cat', [['', 'No category'], ...cats().map(c => [c.id, `<i class="dot" style="background:${c.color}"></i>${esc(c.name)}`]), ['new', '+ New category']], t.cat || '')
      + (wiz.newCat ? `<div class="addr"><input type="text" id="wzcat" placeholder="Category name"><button data-act="wz-cat-new" data-needs="#wzcat">Add</button></div>` : '');
  } else if (key === 'time') {
    q = 'How long does it take?';
    const opts = hab ? [1, 2, 5, 10, 15, 20, 30, 45] : [5, 15, 30, 45, 60, 90, 120, 180];
    body = grid('time', [...opts.map(m => [m, U.dur(m)]), ['other', opts.includes(t.min) ? 'Other' : U.dur(t.min)]], opts.includes(t.min) ? t.min : 'other')
      + (wiz.other ? `<div class="addr"><input type="text" id="wzmin" placeholder="e.g. 1h30 or 50" autocapitalize="off"><button data-act="wz-min" data-needs="#wzmin">Set</button></div>` : '');
  } else if (key === 'split') {
    q = `${U.dur(t.min)} is a lot. How should it be done?`;
    body = big('split', [['', 'Let the planner decide', 'Split only when it doesn\'t fit in one go'], ['no', 'In one go'], ['15', 'In pieces', 'Each at least 15 minutes'], ['spread', 'A bit every day', t.due ? 'Spread evenly until the deadline' : '1 hour a day']],
      t.spread ? 'spread' : t.split === 'no' ? 'no' : typeof t.split === 'number' ? '15' : '');
  } else if (key === 'where') {
    q = 'Where can you do it?';
    const cur = t.where?.key || '', custom = cur && cur !== 'home' && !knownPlaces().some(p => p.key === cur) ? [[cur, esc(t.where.label)]] : [];
    body = big('where', [['', 'Anywhere'], ['home', 'At home'], ...knownPlaces().slice(0, 5).map(pl => [pl.key, esc(pl.label)]), ...custom, ['new', '+ Another place']], cur)
      + (wiz.newPlace ? `<div class="addr"><input type="text" id="wzplace" placeholder="Name of the place or its address" data-lookup autocomplete="off"><button data-act="wz-place-new" data-needs="#wzplace">Set</button></div>` : '');
  } else if (key === 'prio') {
    q = 'How important is it?';
    body = big('prio', [['high', 'High', 'Planned first, as early as possible'], ['normal', 'Normal', ''], ['low', 'Low', 'Only when there is time left']], priOf(t));
  } else if (key === 'due') {
    q = 'Is there a deadline?';
    const ds = [['', 'No deadline'], [U.todayKey(), 'Today'], [U.addDays(U.todayKey(), 1), 'Tomorrow'], [parseDay('fri'), 'Friday'], [parseDay('sun'), 'Sunday']]
      .filter((x, i, a) => a.findIndex(y => y[0] === x[0]) === i);
    const known = ds.some(([v]) => v === (t.due || ''));
    body = grid('due', [...ds, ['pick', known ? 'Other date' : U.dayLabel(t.due)]], wiz.pick ? 'pick' : known ? (t.due || '') : 'pick')
      + (wiz.pick || (t.due && !known) ? `<div class="times due2"><label>Date<input type="date" id="tdue" data-id="${t.id}" value="${t.due || ''}" min="${U.todayKey()}"></label><label>By (optional)<input type="time" id="tduetime" data-id="${t.id}" value="${t.dueTime || ''}"></label></div>` : '');
    if (wiz.pick) { next = `<button class="primary" data-act="wz-next">Next</button>`; skip = false; }
  } else if (key === 'items') {
    q = 'Do you need anything for it?';
    const things = S.settings.things || [];
    body = `<div class="wzgrid two">${things.map(th => `<button class="${(t.needs || []).includes(th.id) ? 'on' : ''}" data-act="wz" data-k="item" data-v="${esc(th.id)}">${esc(th.name)}</button>`).join('')}</div>
      <div class="addr"><input type="text" id="wzthing" placeholder="Something else, e.g. Camera"><button data-act="wz-thing-new" data-needs="#wzthing">Add</button></div>`;
    next = `<button class="primary" data-act="wz-next">${(t.needs || []).length ? 'Next' : 'Nothing needed'}</button>`; skip = false;
  } else if (key === 'clash') {
    const th = itemClash(t);
    q = `${listJoin(th.map(x => x.name))} ${th.length > 1 ? "aren't" : "isn't"} at ${esc(t.where.label)}`;
    const places = [...new Set(th.flatMap(keptAt))];
    body = `<p class="muted">${th.length > 1 ? 'They stay' : 'It stays'} at ${esc(listJoin(places.map(placeName)))}.</p>`
      + big('clash', [...places.map(k => [k, `Do it at ${esc(placeName(k))}`]), ['take', `I'll bring ${th.length > 1 ? 'them' : 'it'}`, 'Mark as something you can carry'], ['drop', `Don't need ${th.length > 1 ? 'them' : 'it'}`]], '');
    skip = false;
  } else if (key === 'moment') {
    q = 'When does it happen?';
    const ws = habitWhens(t);
    body = `<p class="muted small">Pick one or more.</p><div class="wzgrid">${HABIT_WHEN.map(([v, l]) => `<button class="${v ? (ws.includes(v) ? 'on' : '') : (!ws.length ? 'on' : '')}" data-act="wz" data-k="moment" data-v="${v}">${esc(v === 'after' ? 'After something' : v === 'before' ? 'Before something' : l)}</button>`).join('')}</div>`;
    next = `<button class="primary" data-act="wz-next">Next</button>`; skip = false;
  } else if (key === 'ref') {
    q = 'Tell me more';
    const ws = habitWhens(t);
    body = (ws.includes('after') ? `<p class="lbl">After what?</p><select class="habref" data-id="${t.id}" data-k="after"><option value="">Choose…</option>${refOptions(t.habit.after, t.id, { cats: true })}</select>` : '')
      + (ws.includes('before') ? `<p class="lbl">Before what?</p><select class="habref" data-id="${t.id}" data-k="before"><option value="">Choose…</option>${refOptions(t.habit.before, t.id, { cats: true })}</select>` : '')
      + (ws.includes('at') ? `<div class="times due2"><label>At what time?<input type="time" id="thtime" data-id="${t.id}" value="${t.habit.at || ''}"></label></div>` : '');
    next = `<button class="primary" data-act="wz-next">Next</button>`; skip = false;
  } else if (key === 'days') {
    q = 'On which days?';
    body = big('days', [['', 'Every day'], ['1,2,3,4,5', 'Weekdays'], ['0,6', 'Weekends']], [...(t.days || [])].sort().join());
  } else if (key === 'more') {
    q = 'Anything else?';
    body = `<div class="wzsum">${wizDetails(t).map(([k, l, v]) => `<button class="wzrow" data-act="wz-detail" data-k="${k}"><span>${l}</span><b>${v ? esc(v) : '<i class="muted">no</i>'}</b></button>`).join('')}</div>`;
    next = `<button class="primary" data-act="wz-next">That's all</button>`; skip = false;
  } else if (key === 'sum') {
    q = 'All set?';
    const row = (k, l, v) => `<button class="wzrow" data-act="wz-go" data-s="${steps.indexOf(k)}"><span>${l}</span><b>${esc(v)}</b></button>`;
    const extras = wizDetails(t).filter(x => x[2]).map(x => x[2]);
    body = `<div class="wzsum">${row('name', kind, t.title)}${row('cat', 'Category', cats().find(c => c.id === t.cat)?.name || 'none')}${row('time', 'Takes', U.dur(t.min))}${hab
      ? row('moment', 'When', habitText(t) || 'any time') + row('days', 'Days', daysText(t) || 'every day')
      : row('prio', 'Importance', PRI[priOf(t)]) + row('due', 'Deadline', t.due ? dueText(t).replace(/^due /, '') : 'none')}${row('where', 'Where', t.where?.label || 'anywhere')}${row('items', 'Needs', (t.needs || []).map(thingName).join(', ') || 'nothing')}${row('more', 'Details', extras.length ? extras.join(' · ') : 'none')}</div>
      <p class="muted small">Tap a line to change it.</p>`;
    next = `<button class="primary" data-act="wz-done">Add ${kind.toLowerCase()}</button><button data-act="wz-done" data-more="1">Open the full editor</button>`; skip = false;
  }
  const skipBtn = skip ? `<button class="ghost" data-act="wz-next">${wiz.ret ? 'Keep as is' : 'Skip'}</button>` : '';
  openSheet(`<div class="wiz"><div class="wzhead">${wiz.step > 0 || wiz.detail ? '<button class="wzback" data-act="wz-back" aria-label="Back">‹</button>' : '<span></span>'}<p class="kind">New ${kind.toLowerCase()}</p>${dots}<button class="wzx" data-act="wz-close" aria-label="Close">×</button></div>
    <div class="wzstep ${moved ? (back ? 'in-l' : 'in-r') : ''}"><h3 class="wzq">${q}</h3>${body}</div><div class="wzfoot">${next}${skipBtn}</div></div>`);
  const enter = (sel, fn) => { const el = $(sel); if (el) el.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); fn(); } }); };
  enter('#wzname', wizNext); enter('#wzmin', () => act['wz-min']()); enter('#wzcat', () => act['wz-cat-new']()); enter('#wzplace', () => act['wz-place-new']()); enter('#wzthing', () => act['wz-thing-new']());
  (wiz.other ? $('#wzmin') : wiz.newCat ? $('#wzcat') : wiz.newPlace ? $('#wzplace') : null)?.focus();
}

function openTaskEdit(t) {
  if (editId !== t.id) { editOpen.clear(); editId = t.id; }
  const w = t.where, pr = priOf(t), id = t.id, hab = !!t.habit;
  const custom = w?.address && !knownPlaces().some(p => p.key === w.key) ? [{ key: w.key, label: w.label, address: w.address }] : [];
  const later = t.notBefore && t.notBefore > U.todayKey();
  const grp = (g, title, sum, body, hint = '') => `<details class="grp" data-g="${g}" ${editOpen.has(g) ? 'open' : ''}><summary><b>${title}</b>${hint}<span>${sum ? esc(sum) : 'None'}</span></summary><div class="gbody">${body}</div></details>`;

  // summaries of what's set inside each group
  const effTxt = t.effort ? EFF[t.effort] : '';
  const dur = [...(t.duringEv || []), ...(t.withTask ? ['with ' + (findTask(t.withTask)?.title || '?')] : [])];
  const prefSum = [...prefText(t), effTxt && effTxt.toLowerCase(), dur.length ? 'during ' + dur.join(', ') : ''].filter(Boolean).join(' · ');
  const ruleSum = [t.after && 'from ' + t.after, t.before && 'by ' + t.before, t.onDay && 'on ' + U.dayLabel(t.onDay), daysText(t),
    t.evRel && `${t.evRel.when} ${t.evRel.title}`, t.afterRef?.must && 'only after ' + refName(t.afterRef.ref), w && 'at ' + w.label, ...(t.needs || []).map(n => (S.settings.things || []).find(x => x.id === n)?.name).filter(Boolean),
    t.block && blockText(t)].filter(Boolean).join(' · ');
  const dueSum = [t.due && dueText(t), t.spread && perDayText(t)].filter(Boolean).join(' · ');

  const effort = isFun(t) ? '<p class="muted small">Fun: counts toward your time for yourself.</p>' : `<div class="seg">${['', 'light', 'normal', 'hard'].map(v =>
      `<button class="${(t.effort || '') === v ? 'on' : ''}" data-act="teff" data-id="${id}" data-v="${v}">${v ? EFF[v] : 'Auto'}</button>`).join('')}</div>`;

  openSheet(`<div class="tedit">
    <p class="kind">${hab ? 'Habit' : 'Task'}</p>
    <input type="text" class="ttl-in" id="ttitle" data-id="${id}" value="${esc(t.title)}">
    ${hab || t.done ? '' : `<p class="whenplanned ${plannedText(id) ? 'on' : ''}">${plannedText(id) ? 'Planned ' + esc(plannedText(id)) : 'Not planned yet'}</p>`}
    <p class="lbl">Priority ${tip('High: planned before other tasks, earlier in the day, and started in pieces if needed. Low: planned only when there is time left; it may wait for another day. A close deadline raises the priority on its own.')}</p>
    <div class="seg pri">${['low', 'normal', 'high'].map(p => `<button class="${pr === p ? 'on ' + p : ''}" data-act="tpri" data-id="${id}" data-v="${p}">${PRI[p]}</button>`).join('')}</div>

    <section><p class="lbl">Time needed${t.remaining !== t.min && !hab ? ` <span class="muted">(originally ${U.dur(t.min)})</span>` : ''}</p>${durChips(id, t.remaining)}</section>
    ${hab ? '' : `<section><p class="lbl">Splitting ${tip('Split: done in pieces of any length, each at least this long, fitting into free gaps. Auto: long tasks may be split into pieces of 20 min or more.')}</p>
    <div class="chips">${[['', 'Auto'], ['no', 'In one go'], ['5', 'At least 5 min'], ['10', '10 min'], ['15', '15 min'], ['30', '30 min']].map(([v, l]) => `<button class="${String(t.split ?? '') === v ? 'on' : ''}" data-act="tsplit" data-id="${id}" data-v="${v}">${l}</button>`).join('')}</div></section>`}

    <section><p class="lbl">Category</p>
    <div class="chips"><button class="${!t.cat ? 'on' : ''}" data-act="tcat" data-id="${id}" data-v="">None</button>${cats().map(c => `<button class="${t.cat === c.id ? 'on' : ''}" style="--c:${c.color}" data-act="tcat" data-id="${id}" data-v="${c.id}"><i class="dot"></i>${esc(c.name)}</button>`).join('')}
      <button class="ghost" data-act="tcat-new" data-id="${id}">+ New</button></div></section>

    ${hab ? `<section><p class="lbl">Habit ${tip('Comes back every day, or on the days set under Rules. Ticking it off counts for that day only.')}</p>
    <div class="chips">${HABIT_WHEN.map(([v, l]) => `<button class="${v ? (habitWhens(t).includes(v) ? 'on' : '') : (!habitWhens(t).length ? 'on' : '')}" data-act="thwhen" data-id="${id}" data-v="${v}">${l}</button>`).join('')}</div>
    ${habitWhens(t).includes('after') ? `<p class="lbl">After</p><select class="habref" data-id="${id}" data-k="after"><option value="">After what?</option>${refOptions(t.habit.after && !t.habit.after.includes(':') ? 'task:' + t.habit.after : t.habit.after, id, { cats: true })}</select>` : ''}
    ${habitWhens(t).includes('before') ? `<p class="lbl">Before</p><select class="habref" data-id="${id}" data-k="before"><option value="">Before what?</option>${refOptions(t.habit.before, id, { cats: true })}</select>` : ''}
    ${habitWhens(t).includes('at') ? `<div class="times due2"><label>At a set time<input type="time" id="thtime" data-id="${id}" value="${t.habit.at || ''}"></label></div>` : ''}</section>` : ''}

    <div class="grps">
    ${hab ? '' : grp('due', 'Deadline', dueSum, `
      <div class="chips">${[['today', 'Today'], ['tomorrow', 'Tomorrow'], ['fri', 'Friday'], ['sun', 'Sunday']].map(([w, l]) => { const k = parseDay(w); return `<button class="${t.due === k ? 'on' : ''}" data-act="tdue" data-id="${id}" data-v="${k}">${l}</button>`; }).join('')}
        ${t.due ? `<button class="ghost" data-act="tdue" data-id="${id}" data-v="">No deadline</button>` : ''}</div>
      <div class="times due2"><label>Date<input type="date" id="tdue" data-id="${id}" value="${t.due || ''}"></label><label>Time<input type="time" id="tduetime" data-id="${id}" value="${t.dueTime || ''}"></label></div>
      <p class="lbl">Several days ${tip('Work on it a bit each day instead of all at once. With a deadline, Auto splits the time evenly until then; without one, 1h a day.')}</p>
      <div class="chips"><button class="${!t.spread ? 'on' : ''}" data-act="tspread" data-id="${id}" data-v="">One go</button>${[['auto', 'Auto'], [30, '30 min/day'], [60, '1h/day'], [120, '2h/day']].map(([v, l]) =>
        `<button class="${t.spread && String(t.perDay || 'auto') === String(v) ? 'on' : ''}" data-act="tspread" data-id="${id}" data-v="${v}">${l}</button>`).join('')}</div>`, tip('Never planned after the deadline. The closer it gets, the higher it moves.'))}

    ${grp('pref', 'Preferences', prefSum, `
      <p class="lbl">Time of day</p>
      <div class="chips">${TOD.map(([v, l]) => `<button class="${v ? (prefTod(t).includes(v) ? 'on' : '') : (!prefTod(t).length ? 'on' : '')}" data-act="tpref" data-id="${id}" data-k="tod" data-v="${v}">${l}</button>`).join('')}</div>
      <p class="lbl">Days</p>
      <div class="chips">${[['', 'Any day'], ['1,2,3,4,5', 'Weekdays'], ['0,6', 'Weekends']].map(([v, l]) => `<button class="${[...prefDays(t)].sort().join() === v ? 'on' : ''}" data-act="tpref" data-id="${id}" data-k="days" data-v="${v}">${l}</button>`).join('')}</div>
      <div class="chips days">${DAYS.map(([v, l]) => `<button class="${prefDays(t).includes(v) ? 'on' : ''}" data-act="tpref" data-id="${id}" data-k="day1" data-v="${v}">${l}</button>`).join('')}</div>
      <p class="lbl">After</p>
      ${afterSelect(t, false)}
      <p class="lbl">Effort ${tip("Hard tasks get a longer break after them and aren't planned back to back. Auto: 1h 30m or longer counts as hard, 15 min or less as light.")}</p>
      ${effort}
      <p class="lbl">Can be done during ${tip('Events where you can do this too (e.g. emails on the train), or a task to do it alongside (e.g. a podcast while cleaning).')}</p>
      <div class="chips">${[...new Set([...(t.duringEv || []), ...eventTitles().slice(0, 8)])].map(x => `<button class="${t.duringEv?.includes(x) ? 'on' : ''}" data-act="tduring" data-id="${id}" data-v="${esc(x)}">${esc(x)}</button>`).join('') || '<span class="muted small">No events yet</span>'}</div>
      <select id="twith" data-id="${id}"><option value="">Alongside a task: none</option>${S.tasks.filter(x => !x.done && x.id !== id && x.withTask !== id).map(x => `<option value="${x.id}" ${t.withTask === x.id ? 'selected' : ''}>Alongside: ${esc(x.title)}</option>`).join('')}</select>`,
      tip('Hints, not rules: the planner tries to follow them but plans it anyway when they don\'t fit.'))}

    ${grp('rules', 'Rules', ruleSum, `
      <p class="lbl">Time</p>
      <div class="times"><label>Not before<input type="time" id="tafter" data-id="${id}" value="${t.after || ''}"></label>
        <label>Done by<input type="time" id="tbefore" data-id="${id}" value="${t.before || ''}"></label>
        ${hab ? '' : `<label class="full">Only on<input type="date" id="tday" data-id="${id}" value="${t.onDay || ''}"></label>`}</div>
      <p class="lbl">Days</p>
      <div class="chips">${[['', 'Any day'], ['1,2,3,4,5', 'Weekdays'], ['0,6', 'Weekends']].map(([v, l]) => `<button class="${[...(t.days || [])].sort().join() === v ? 'on' : ''}" data-act="tdays" data-id="${id}" data-v="${v}">${l}</button>`).join('')}</div>
      <div class="chips days">${DAYS.map(([v, l]) => `<button class="${t.days?.includes(v) ? 'on' : ''}" data-act="tday1" data-id="${id}" data-v="${v}">${l}</button>`).join('')}</div>
      <p class="lbl">After a task, habit or meal ${tip("Never planned before it. If it isn't planned that day, this waits.")}</p>
      ${afterSelect(t, true)}
      <p class="lbl">Around an event ${tip('E.g. after Gym, or before Work. Only planned on days with that event.')}</p>
      <div class="chips">${[['', 'No'], ['after', 'After'], ['before', 'Before']].map(([v, l]) => `<button class="${(t.evRel?.when || '') === v ? 'on' : ''}" data-act="tevrel" data-id="${id}" data-v="${v}">${l}</button>`).join('')}</div>
      ${t.evRel ? `<input type="text" id="tevtitle" data-id="${id}" list="evtitles" value="${esc(t.evRel.title || '')}" placeholder="Event name, e.g. Gym"><datalist id="evtitles">${eventTitles().map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}
      <p class="lbl">Where ${tip("A place you won't be at anyway gets a trip planned into your day, on the way somewhere if possible.")}</p>
      <div class="chips">${[{ key: '', label: 'Anywhere' }, { key: 'home', label: 'Home' }, ...knownPlaces(), ...custom].map(p => `<button class="${(w?.key || '') === p.key ? 'on' : ''}" data-act="twhere" data-id="${id}" data-k="${esc(p.key)}" data-l="${esc(p.label)}" data-a="${esc(p.address || '')}">${esc(p.label)}</button>`).join('')}</div>
      <div class="addr"><input type="text" id="tplace" placeholder="Name of the place or its address" data-lookup autocomplete="off"><button data-act="twhere-new" data-id="${id}">Set</button></div>
      <p class="lbl">Items needed</p>
      <div class="chips">${(S.settings.things || []).map(th => `<button class="${(t.needs || []).includes(th.id) ? 'on' : ''}" data-act="tneed" data-id="${id}" data-th="${esc(th.id)}">${esc(th.name)}</button>`).join('')}</div>
      <div class="addr"><input type="text" id="newthing" placeholder="Something else, e.g. Camera"><button data-act="tneed-new" data-id="${id}">Add</button></div>
      ${hab ? '' : `<p class="lbl">Blocked ${tip("Not planned until it's unblocked: by you, at a date and time, or once another task is done (then it can follow right after it).")}</p>
      <div class="chips">${[['', 'No'], ['manual', 'Until I unblock'], ['until', 'Until a date'], ['task', 'Until a task is done']].map(([v, l]) =>
        `<button class="${(t.block?.kind || '') === v ? 'on' : ''}" data-act="tblock" data-id="${id}" data-v="${v}">${l}</button>`).join('')}</div>
      ${t.block?.kind === 'manual' ? `<input type="text" id="tbnote" data-id="${id}" value="${esc(t.block.note || '')}" placeholder="Waiting for… (optional)">` : ''}
      ${t.block?.kind === 'until' ? `<div class="times due2"><label>Date<input type="date" id="tbuntil" data-id="${id}" value="${t.block.until || ''}"></label><label>Time<input type="time" id="tbtime" data-id="${id}" value="${t.block.untilTime || ''}"></label></div>` : ''}
      ${t.block?.kind === 'task' ? `<select id="tbtask" data-id="${id}"><option value="">Choose a task…</option>${S.tasks.filter(x => !x.done && x.id !== id && x.block?.task !== id).map(x => `<option value="${x.id}" ${t.block.task === x.id ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select>` : ''}`}`,
      tip('Strict: the planner never breaks these.'))}

    ${grp('more', 'More', [later && 'left out until ' + U.dayLabel(t.notBefore).toLowerCase(), t.pin && `set for ${U.dayLabel(t.pin.day).toLowerCase()} ${U.fmt(t.pin.start)}`].filter(Boolean).join(' · '), `
      <div class="chips">${hab ? '' : later ? `<button class="on" data-act="unsnooze" data-id="${id}">Left out until ${esc(U.dayLabel(t.notBefore).toLowerCase())} · tap to undo</button>` : `<button data-act="snooze" data-id="${id}">Leave it out ${dayIn(view === 'today' && curDay > U.todayKey() ? curDay : U.todayKey())}</button>`}
        ${hab ? '' : `<button data-act="ttop" data-id="${id}">${S.tasks[0]?.id === id ? 'At the top of my order' : 'Move to top of my order'}</button>`}
        ${t.pin ? `<button class="on" data-act="mv-unpin" data-id="${id}">Set for ${esc(U.dayLabel(t.pin.day).toLowerCase())} ${U.fmt(t.pin.start)} · tap to undo</button>` : ''}
        <button data-act="thabit" data-id="${id}" data-v="${hab ? '' : 'habit'}">${hab ? 'Make it a one-off task' : 'Make it a habit'}</button></div>`)}
    </div>

    <div class="tfoot"><button class="danger" data-act="tdel" data-id="${id}">Delete</button><button class="primary" data-act="tsave" data-id="${id}">Done</button></div>
  </div>`);
}


// ───────────────────────── items ─────────────────────────
const keptAt = th => th.at?.length ? th.at : ['home'];
const placeName = k => k === 'home' ? 'Home' : knownPlaces().find(p => p.key === k)?.label || S.itemPlaces?.[k] || k.replace(/^a:/, '');
const canTake = th => !th.fixed && keptAt(th).includes('home');
function itemUses(th) {
  const tasks = S.tasks.filter(t => !t.done && t.needs?.includes(th.id));
  const names = eventTitles();
  const evs = Object.entries(S.eventRules || {}).filter(([, r]) => r.bring?.includes(th.id)).map(([k]) => k.replace(/^title:/, ''))
    .map(k => names.find(x => U.norm(x) === k) || k.charAt(0).toUpperCase() + k.slice(1));
  for (const m of mealList()) if (S.settings.meals[m.k]?.needs?.includes(th.id)) evs.push(m.name);
  return { tasks, evs };
}
function renderItems() {
  const things = S.settings.things ||= [];
  const card = (th, i) => {
    const u = itemUses(th), where = keptAt(th).map(placeName);
    const tags = [`<i class="loc">${esc(listJoin(where))}</i>`];
    if (!canTake(th)) tags.push('<i>Stays there</i>');
    else if (th.usually) tags.push('<i class="on">Always with me</i>');
    const use = [u.tasks.length ? `${u.tasks.length} task${u.tasks.length > 1 ? 's' : ''}` : '', u.evs.length ? u.evs.map(esc).join(', ') : ''].filter(Boolean).join(' · ');
    return `<li class="item" data-act="item-edit" data-i="${i}" data-swipe="item:${i}"><span class="ic">${ICONS.items}</span>
      <div class="ib"><b>${esc(th.name || 'Unnamed')}</b><span class="tags">${tags.join('')}</span>${use ? `<small>For ${use}</small>` : ''}</div></li>`;
  };
  main.innerHTML = `<header class="top"><div class="ttl left"><b>Items</b><small>${things.length} item${things.length === 1 ? '' : 's'}</small></div></header>
    ${things.length ? `<ul class="items">${things.map(card).join('')}</ul>` : '<div class="empty">No items yet.</div>'}`;
}
function openItem(i) {
  const th = S.settings.things[i]; if (!th) return;
  const at = keptAt(th), u = itemUses(th);
  const places = [{ key: 'home', label: 'Home' }, ...knownPlaces(), ...Object.entries(S.itemPlaces || {}).map(([key, label]) => ({ key, label }))]
    .filter((p, j, a) => a.findIndex(x => x.key === p.key) === j);
  openSheet(`<div class="tedit">
    <p class="kind">Item</p>
    <input type="text" class="ttl-in" id="iname" data-i="${i}" value="${esc(th.name)}" placeholder="Item name">
    <section><p class="lbl">Kept at ${tip('Where the item normally is. Tasks needing it can be done there.')}</p>
    <div class="chips">${places.map(p => `<button class="${at.includes(p.key) ? 'on' : ''}" data-act="item-at" data-i="${i}" data-k="${esc(p.key)}" data-l="${esc(p.label)}">${esc(p.label)}</button>`).join('')}</div>
    <div class="addr"><input type="text" id="iplace" placeholder="Name of the place or its address" data-lookup autocomplete="off"><button data-act="item-at-new" data-i="${i}">Add</button></div></section>
    ${at.includes('home') ? `<section><p class="lbl">Taking it with you</p>
    <div class="seg">${[['take', 'I can take it'], ['stay', 'Stays at home']].map(([v, l]) => `<button class="${(v === 'stay') === !!th.fixed ? 'on' : ''}" data-act="item-take" data-i="${i}" data-v="${v}">${l}</button>`).join('')}</div>
    ${th.fixed ? '' : `<label class="tog">Always with me ${tip("Counted as with you every day. Otherwise the planner asks when it matters and reminds you to pack it.")}<input type="checkbox" data-act="item-usually" data-i="${i}" ${th.usually ? 'checked' : ''}></label>`}</section>` : ''}
    <section><p class="lbl">Needed for</p>
    ${u.tasks.length || u.evs.length ? `<div class="chips">${u.tasks.map(t => `<button data-act="edit-task" data-id="${t.id}">${esc(t.title)}</button>`).join('')}${u.evs.map(e => `<button disabled>${esc(e)} (event)</button>`).join('')}</div>` : '<p class="muted small">Nothing yet. Add it to a task or an event.</p>'}</section>
    <div class="tfoot"><button class="danger" data-act="item-del" data-i="${i}">Delete</button><button class="primary" data-act="item-done">Done</button></div>
  </div>`);
}

/** Where a meal happens (preferred or required) and what it needs, folded away under one line. */
function mealMore(k, c) {
  const things = S.settings.things || [];
  const places = [{ key: 'home', label: 'Home', address: S.settings.home }, ...knownPlaces()];
  const sum = [c.where ? (c.whereMust ? 'only at ' : 'ideally at ') + c.where.label : '', ...(c.needs || []).map(id => things.find(t => t.id === id)?.name).filter(Boolean)].filter(Boolean).join(' · ');
  return `<details class="mealmore" ${mealOpen === k ? 'open' : ''} data-meal="${k}"><summary>${sum ? esc(sum) : 'Place and items'}</summary>
    <p class="lbl">Where</p>
    <div class="chips">${[{ key: '', label: 'Anywhere' }, ...places].map(p => `<button class="${(c.where?.key || '') === p.key ? 'on' : ''}" data-act="meal-where" data-k="${k}" data-p="${esc(p.key)}">${esc(p.label)}</button>`).join('')}</div>
    ${c.where ? `<div class="seg">${[['', 'Preferred'], ['1', 'Required']].map(([v, l]) => `<button class="${!!c.whereMust === !!v ? 'on' : ''}" data-act="meal-must" data-k="${k}" data-v="${v}">${l}</button>`).join('')}</div>` : ''}
    <p class="lbl">Items needed ${tip('E.g. a lunch box. Planned where the item is, or you get a reminder to bring it.')}</p>
    <div class="chips">${things.map(t => `<button class="${c.needs?.includes(t.id) ? 'on' : ''}" data-act="meal-need" data-k="${k}" data-id="${t.id}">${esc(t.name)}</button>`).join('') || '<span class="muted small">Add items in the Items tab</span>'}</div>
  </details>`;
}
let mealOpen = null;
/** One meal: name, when, how long, where and what it needs. */
function openMeal(k) {
  const c = S.settings.meals[k]; if (!c) return;
  const bind = (path, val) => `data-bind="${path}" value="${esc(val)}"`;
  const name = mealList().find(m => m.k === k)?.name || 'Meal', st = S.settings;
  mealOpen = k;
  openSheet(`<div class="mealedit"><p class="kind">Meal</p>
    <input type="text" class="ttl-in" id="mealname" data-meal="${k}" value="${esc(c.name ? name : tr(name))}">
    <label class="tog">Plan it every day<input type="checkbox" data-act="meal-on" data-k="${k}" ${c.on ? 'checked' : ''}></label>
    <p class="lbl">When ${tip('Ideal is when the planner aims for. It never goes before Earliest or after Latest.')}</p>
    <div class="three"><label>Earliest<input type="time" ${bind(`settings.meals.${k}.from`, c.from)}></label><label>Ideal<input type="time" ${bind(`settings.meals.${k}.at`, c.at)}></label><label>Latest<input type="time" ${bind(`settings.meals.${k}.to`, c.to)}></label></div>
    <p class="lbl">How long</p>
    <div class="chips">${[10, 15, 20, 30, 45, 60].map(m => `<button class="${+c.dur === m ? 'on' : ''}" data-act="meal-dur" data-k="${k}" data-m="${m}">${U.dur(m)}</button>`).join('')}</div>
    ${mealMore(k, c).replace('<details class="mealmore"', '<details class="mealmore" open')}
    <button class="danger" data-act="meal-del" data-k="${k}">Delete this meal</button></div>`);
  void st;
}
function mealRefresh(k) { if (sheetOpen && $('#mealname')) refreshSheet(() => openMeal(k)); render(); }

// ───────────────────────── settings ─────────────────────────
let setPage = null;
// [id, name, preview colours light, preview colours dark] (background, card, line)
const STYLES = [['minimal', 'Minimal', ['#f4f3f8', '#fff', '#e4e2ec'], ['#111015', '#1d1b24', '#2e2b38']],
  ['tinted', 'Tinted', ['color-mix(in srgb, var(--accent-l) 9%, #f6f5fa)', '#fff', 'color-mix(in srgb, var(--accent-l) 14%, #e6e4ee)'], ['color-mix(in srgb, var(--accent-d) 12%, #0e0d12)', 'color-mix(in srgb, var(--accent-d) 12%, #1a1920)', 'color-mix(in srgb, var(--accent-d) 18%, #2a2833)']],
  ['paper', 'Paper', ['#f4efe6', '#fffcf6', '#e5ddcf'], ['#171512', '#221f1b', '#35302a']],
  ['contrast', 'Contrast', ['#fff', '#fff', '#d4d4da'], ['#000', '#0d0d0f', '#2c2c31']]];
const ACCENTS = [['violet', 'Violet', '#5b4cf0'], ['blue', 'Blue', '#2f6fec'], ['teal', 'Teal', '#0f8f87'], ['green', 'Green', '#1f9d55'],
  ['orange', 'Orange', '#dc6414'], ['pink', 'Pink', '#d6337a'], ['graphite', 'Graphite', '#474656']];
/** Light/dark and accent colour from Settings > Appearance. */
function applyTheme() {
  window.themeColor?.(S.settings); // in index.html, so it also runs before the app loads
}
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
const SET_PAGES = [
  ['cal', 'Apple Calendar'], ['travel', 'Home and travel'], ['day', 'Your day'], ['breaks', 'Breaks and tasks'],
  ['fun', 'Time for yourself'], ['meals', 'Meals'], ['look', 'Appearance'], ['lang', 'Language'], ['places', 'Remembered places'], ['data', 'Backup'], ['app', 'About the app'],
];
function setSummary(k) {
  const st = S.settings;
  if (k === 'cal') return !hasFeeds() ? 'Not connected' : S.sync?.error ? 'Sync problem' : `${st.icalFeeds.length} calendar${st.icalFeeds.length === 1 ? '' : 's'}${S.sync?.at ? ' · synced ' + new Date(S.sync.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''}`;
  if (k === 'travel') return [st.home ? st.home.split(',')[0] : 'No home address', st.hasCar !== false ? 'car' : 'no car', st.apiKey ? 'live traffic' : ''].filter(Boolean).join(' · ');
  if (k === 'day') return `${st.dayStart}–${st.dayEnd} · get ready ${st.prepMin} min`;
  if (k === 'breaks') return `${st.breakMin} min between tasks · default task ${st.defaultTaskMin} min`;
  if (k === 'fun') return +st.funMin ? `${U.dur(+st.funMin)} from ${st.funFrom}` : 'Off';
  if (k === 'meals') return mealList().filter(m => st.meals[m.k]?.on).map(m => m.name).join(', ') || 'None';
  if (k === 'look') return [STYLES.find(x => x[0] === (st.style || 'minimal'))[1], (lang() === 'cs' ? { auto: 'Automaticky', light: 'Světlý', dark: 'Tmavý' } : { auto: 'Automatic', light: 'Light', dark: 'Dark' })[st.theme || 'auto'], ACCENTS.find(a => a[0] === (st.accent || 'orange'))[1]].map(x => lang() === 'cs' ? tr(x) : x).join(' · ');
  if (k === 'lang') return (st.lang || 'auto') === 'auto' ? `${lang() === 'cs' ? 'Automaticky' : 'Automatic'} · ${lang() === 'cs' ? 'Čeština' : 'English'}` : st.lang === 'cs' ? 'Čeština' : 'English';
  if (k === 'places') { const n = Object.keys(S.places).length; return n ? `${n} remembered` : 'None yet'; }
  if (k === 'data') return 'Export or restore';
  if (k === 'app') return 'Version ' + VERSION;
  return '';
}
function renderSettings() {
  const st = S.settings;
  const url = location.origin + location.pathname;
  const bind = (path, val, attrs = '') => `data-bind="${path}" value="${esc(val)}" ${attrs}`;
  const places = [...Object.entries(S.places), ...Object.entries(S.placeOptions || {}).filter(([, l]) => l.length)
    .map(([k, l]) => [k, l.length === 1 ? l[0] : { type: 'multi', label: l.map(placeLabel).join(' / ') }])];
  if (!setPage) {
    const warn = k => (k === 'cal' && S.sync?.error) || (k === 'travel' && !st.home);
    main.innerHTML = `<header class="top"><div class="ttl left"><b>Settings</b><small>Changes save automatically</small></div></header>
      <div class="setmenu">${[SET_PAGES.slice(0, 2), SET_PAGES.slice(2, 6), SET_PAGES.slice(6)].map(g => `<div class="setgrp">${g.map(([k, l]) =>
        `<button class="setrow" data-act="set-page" data-k="${k}"><span><b>${l}</b><small class="${warn(k) ? 'bad' : ''}">${esc(setSummary(k))}</small></span><i>›</i></button>`).join('')}</div>`).join('')}</div>`;
    return;
  }
  const pages = {
    cal: `
    <p class="small ${S.sync?.error ? 'bad' : 'muted'}">${!hasFeeds() ? 'Not connected yet.' : S.sync?.error ? 'Last sync problem: ' + esc(S.sync.error) : S.sync?.at ? `Synced ${new Date(S.sync.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · ${S.sync.count} event${S.sync.count === 1 ? '' : 's'} today` : 'Not synced yet.'}</p>
    <details ${hasFeeds() ? '' : 'open'}><summary>Set up (one time, about 5 minutes)</summary>
    <ol class="steps">
      <li><b>Create your relay</b> (lets this app read your calendar link). Go to <a href="https://dash.cloudflare.com/sign-up/workers-and-pages" target="_blank" rel="noopener">Cloudflare</a> and sign up for free. Open <b>Workers &amp; Pages</b> → <b>Create</b> → <b>Create Worker</b>, name it e.g. <code>calendar-relay</code> → <b>Deploy</b>. Then <b>Edit code</b>, replace everything with the code below and press <b>Deploy</b> again.
        <button class="mini" data-act="copy" data-v="${esc(workerCode(location.origin))}">Copy relay code</button>
        <details><summary>Show code</summary><pre class="code">${esc(workerCode(location.origin))}</pre></details></li>
      <li>Paste the worker's address (looks like <code>https://calendar-relay.yourname.workers.dev</code>):
        <input type="text" ${bind('settings.relay', st.relay)} placeholder="https://….workers.dev" autocomplete="off" autocapitalize="off"></li>
      <li>On your iPhone open the <b>Calendar</b> app → <b>Calendars</b> → tap <b>(i)</b> next to a calendar → turn on <b>Public Calendar</b> → <b>Share Link…</b> → <b>Copy</b>. Paste it below. Repeat for every calendar you want planned.</li>
    </ol>
</details>
    <p class="lbl">Calendar links ${tip('Only iCloud calendars can be shared this way (not “On My iPhone” ones). Anyone who has a public link can see that calendar, so keep the links to yourself; they are stored only on this phone.')}</p>
    ${(st.icalFeeds || []).map((f, i) => `<div class="pr"><input type="text" ${bind(`settings.icalFeeds.${i}.name`, f.name)} placeholder="Name"><input type="text" ${bind(`settings.icalFeeds.${i}.url`, f.url)} placeholder="webcal://p…-caldav.icloud.com/published/…" autocapitalize="off"><button class="mini danger" data-act="feed-del" data-i="${i}">✕</button></div>`).join('')}
    <button class="mini" data-act="feed-add">+ Add calendar link</button>
    <button data-act="sync-now">Sync now</button>
    <details><summary>Other ways to add events</summary>
      <button data-act="add-event">+ Add an event manually</button>
      <button data-act="clip">Import events from clipboard</button>
    </details>
  `,
    travel: `
    <label>Home address<input type="text" ${bind('settings.home', st.home)} placeholder="Street, city" autocomplete="street-address"></label>
    <label class="tog">Start from my current GPS location when replanning<input type="checkbox" data-bind="settings.useGps" ${st.useGps ? 'checked' : ''}></label>
    <label class="tog">I have a car available<input type="checkbox" data-bind="settings.hasCar" ${st.hasCar !== false ? 'checked' : ''}></label>
    <label>Preferred way to travel<select data-bind="settings.mode">${Object.entries(MODE_LABEL).filter(([k]) => k !== 'walk' && k !== 'bike').map(([k, l]) => `<option value="${k}" ${st.mode === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label>Extra time for every trip (min) ${tip('A time pillow: you arrive this much early everywhere. Add more for a single trip in its sheet.')}<input type="number" inputmode="numeric" ${bind('settings.buffer', st.buffer)}></label>
    <label class="tog">Plan the trip back home at the end of the day<input type="checkbox" data-bind="settings.returnHome" ${st.returnHome ? 'checked' : ''}></label>
    
    <details class="adv"><summary>Advanced</summary><p class="lbl">Transfer points ${tip('E.g. the train station or P+R where you park and continue by public transport.')}</p>
    ${st.prSpots.map((s, i) => `<div class="pr"><input type="text" ${bind(`settings.prSpots.${i}.name`, s.name)} placeholder="Name"><input type="text" ${bind(`settings.prSpots.${i}.address`, s.address)} placeholder="Address"><button class="mini danger" data-act="pr-del" data-i="${i}">✕</button></div>`).join('')}
    <button class="mini" data-act="pr-add">+ Add transfer point</button>
    <label>Google Maps API key ${tip('Stored only on this phone.')}<input type="password" ${bind('settings.apiKey', st.apiKey)} placeholder="AIza…" autocomplete="off"></label>
    <button class="mini" data-act="test-key" data-needs='[data-bind="settings.apiKey"]'>Test key</button>
    <details><summary>How to get a free key (~5 min)</summary><ol class="steps">
      <li>Go to <a href="https://console.cloud.google.com/" target="_blank" rel="noopener">console.cloud.google.com</a>, create a project and add a billing account (the monthly free tier easily covers personal use).</li>
      <li>APIs & Services → Library → enable <b>Routes API</b>.</li>
      <li>Credentials → Create credentials → <b>API key</b>.</li>
      <li>Edit the key → Application restrictions: <b>Websites</b> → add <code>${esc(location.origin)}/*</code>. API restrictions: <b>Routes API</b> only.</li>
      <li>Paste it above. It gives live traffic for car trips and real timetables for public transport.</li></ol></details>
  </details>`,
    day: `<div class="two"><label>Usually wake up<input type="time" ${bind('settings.dayStart', st.dayStart)}></label><label>Bedtime<input type="time" ${bind('settings.dayEnd', st.dayEnd)}></label></div>
    <label>Sleep I need (hours) ${tip('Used when you have to get up earlier than usual: the evening before ends in time, with a suggested bedtime.')}<input type="number" inputmode="decimal" step="0.5" min="4" max="12" ${bind('settings.sleepH', st.sleepH ?? 8)}></label>
    <div class="two"><label>Get ready before leaving home (min) ${tip("Kept free before your first trip of the day. If you have to leave early, the plan tells you when to wake up. Breakfast can happen in it.")}<input type="number" inputmode="numeric" ${bind('settings.prepMin', st.prepMin)}></label><label>Plan ahead (days)<input type="number" inputmode="numeric" ${bind('settings.planDays', st.planDays)}></label></div>`,
    breaks: `    <div class="two"><label>Break between tasks (min)<input type="number" inputmode="numeric" ${bind('settings.breakMin', st.breakMin)}></label><label>Default task length (min)<input type="number" inputmode="numeric" ${bind('settings.defaultTaskMin', st.defaultTaskMin)}></label></div>
    <div class="two"><label>Break during a task every (min)<input type="number" inputmode="numeric" ${bind('settings.focusMin', st.focusMin)}></label><label>Break length (min)<input type="number" inputmode="numeric" ${bind('settings.pauseMin', st.pauseMin)}></label></div>
    <label class="tog">Split long tasks (45 min+) into chunks when needed<input type="checkbox" data-bind="settings.split" ${st.split ? 'checked' : ''}></label>`,
    fun: `<p class="muted small">If your task list has less fun than this, the planner keeps some time free for something you enjoy. 0 turns it off.</p>
        <div class="two"><label>Time for yourself per day (min)<input type="number" inputmode="numeric" ${bind('settings.funMin', st.funMin)}></label><label>From<input type="time" ${bind('settings.funFrom', st.funFrom)}></label></div>`,
    meals: `
    <div class="setgrp">${mealList().map(m => { const c = st.meals[m.k]; return `<button class="setrow" data-act="meal-open" data-k="${m.k}" data-swipe="meal:${m.k}">
      <span><b>${esc(m.name)}</b><small>${c.on ? `around ${esc(String(c.at).replace(/^0(?=\d:)/, ''))} · ${U.dur(+c.dur || 0)}` : 'Off'}</small></span><i>›</i></button>`; }).join('') || '<p class="muted small center">No meals planned.</p>'}</div>
    <button class="addrow" data-act="meal-add">+ Add a meal</button>
  `,
    look: `<p class="lbl">Style</p>
    <div class="styles">${STYLES.map(([v, l, lt, dk]) => { const [b, p2, ln] = document.documentElement.hasAttribute('data-dark') ? dk : lt;
      return `<button class="${(st.style || 'minimal') === v ? 'on' : ''}" data-act="look-style" data-v="${v}"><span class="pv" style="--pb:${b};--pp:${p2};--pl:${ln}"><i></i><i></i><i></i></span>${l}</button>`; }).join('')}</div>
    <p class="lbl">Light or dark</p>
    <div class="seg" data-noi18n>${(lang() === 'cs' ? [['auto', 'Automaticky'], ['light', 'Světlý'], ['dark', 'Tmavý']] : [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']]).map(([v, l]) => `<button class="${(st.theme || 'auto') === v ? 'on' : ''}" data-act="look-mode" data-v="${v}">${l}</button>`).join('')}</div>
    <p class="muted small">Automatic follows your phone.</p>
    <p class="lbl">Colour</p>
    <div class="swatches">${ACCENTS.map(([v, l, c]) => `<button class="${(st.accent || 'orange') === v ? 'on' : ''}" style="--sw:${c}" data-act="look-accent" data-v="${v}"><i></i>${l}</button>`).join('')}</div>`,
    lang: `<div class="seg" data-noi18n>${[['auto', 'Automatic'], ['en', 'English'], ['cs', 'Čeština']].map(([v, l]) => `<button class="${(st.lang || 'auto') === v ? 'on' : ''}" data-act="look-lang" data-v="${v}">${v === 'auto' ? (lang() === 'cs' ? 'Automaticky' : 'Automatic') : l}</button>`).join('')}</div>
    <p class="muted small">Automatic follows your phone.</p>`,
    places: `
    ${places.length ? places.map(([k, p]) => `<div class="place" data-swipe="place:${esc(k)}"><span><b>${esc(k.replace(/^title:/, '“') + (k.startsWith('title:') ? '”' : ''))}</b><small>${p.type === 'multi' ? esc(p.label) + ' (asks each day)' : p.type === 'addr' ? esc(p.address) : p.type === 'home' ? 'Home' : p.type === 'online' ? 'Online' : 'Same place as before'}</small></span><button class="mini danger" data-act="place-del" data-k="${esc(k)}">✕</button></div>`).join('') : '<p class="muted small">Answers you give to “Where is…?” are remembered here.</p>'}
  `,
    data: `
    <div class="two"><button data-act="export">Export backup</button><label class="btn">Import backup<input type="file" accept="application/json,.json" id="importfile" hidden></label></div>
    <button class="danger" data-act="reset">${resetArmed ? 'Tap again to erase everything' : 'Erase all data'}</button>
  `,
    app: `<p class="small">Version <b>${VERSION}</b> · <span id="latest" class="muted">checking for updates…</span></p>
    <button class="primary" data-act="update">Reload latest version</button>`,
  };
  main.innerHTML = `<header class="top"><button class="nav" data-act="set-page" data-k="" aria-label="Back to settings">‹</button><div class="ttl left"><b>${SET_PAGES.find(x => x[0] === setPage)[1]}</b></div></header>
    <section class="setpage${['meals', 'places', 'look', 'lang'].includes(setPage) ? ' bare' : ''}">${pages[setPage]}</section>`;
  if (setPage === 'app') latestVersion().then(v => { const el = $('#latest'); if (el) el.textContent = !v ? 'offline, can\'t check' : v === VERSION ? 'up to date' : `version ${v} is available`; });
  $('#importfile')?.addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try { replaceAll(JSON.parse(await f.text())); toast('Backup restored'); render(); } catch { toast('That file is not a valid backup'); }
  });
}

function setPath(path, val) {
  const parts = path.split('.');
  let o = S;
  for (const p of parts.slice(0, -1)) o = o[p];
  o[parts.at(-1)] = val;
}

function openAddEvent() {
  const now = new Date(U.ceil5(Date.now() + 30 * MIN));
  const hm = t => `${U.pad(t.getHours())}:${U.pad(t.getMinutes())}`;
  openSheet(`<h3>Add event · ${U.dayLabel(curDay)}</h3>
    <input type="text" id="evt" placeholder="What?">
    <div class="two"><label>Start<input type="time" id="evs" value="${hm(now)}"></label><label>End<input type="time" id="eve" value="${hm(new Date(+now + 3600e3))}"></label></div>
    <input type="text" id="evl" placeholder="Where? name of the place or its address (optional)" data-lookup autocomplete="off">
    <button class="primary" data-act="ev-save">Add & replan</button>`);
  setTimeout(() => $('#evt')?.focus(), 300);
}

// ───────────────────────── actions ─────────────────────────
const act = {
  tab({ v }) {
    if (v === 'settings') setPage = null;
    if (v === 'today' && view === 'today') { curDay = U.todayKey(); weekView = false; scrollNow = true; render(); return; } // tap Plan again: back to today, at now
    view = v; render(); window.scrollTo(0, 0);
    if (v === 'today') { scrollNow = true; if (dirty && getDay(curDay).plan) replan(); else refreshIfStale(); }
  },
  day({ n }) { curDay = U.addDays(curDay, +n); if (curDay < U.todayKey()) curDay = U.todayKey(); scrollNow = true; render(); refreshIfStale(); },
  goday({ k }) { curDay = k < U.todayKey() ? U.todayKey() : k; scrollNow = true; render(); refreshIfStale(); },
  'goto-today'() { curDay = U.todayKey(); weekView = false; scrollNow = true; render(); refreshIfStale(); },
  replan() { // always the whole week: the day you're on first, the rest right after
    for (const [k, d] of Object.entries(S.days)) if (k >= U.todayKey() && d.plan) d.plan.stale = true;
    if (weekView || curDay < U.todayKey()) curDay = U.todayKey();
    replan();
  },
  'plan-now'() { view = 'today'; replan(); },
  onboarded() { S.settings.onboarded = true; save(); render(); },
  open({ id }) { const b = findBlock(id); if (b) openBlock(b); },
  check({ id }) {
    const b = findBlock(id); if (!b) return;
    markDone(b, !b.done);
    if (b.done && navigator.vibrate) navigator.vibrate(10);
    render();
    if (b.done && b.end - Date.now() > 10 * MIN) setTimeout(seekBetter, 300); // finished early: maybe more fits now
  },
  'sheet-check'({ id }) { closeSheet(); act.check({ id }); },
  ci({ i, v }) { checkin[+i].v = v; renderCheckin(); },
  'ci-go'() { applyCheckin(); },
  more({ id, m }) {
    const b = findBlock(id), t = b && findTask(b.taskId); if (!t) return;
    t.remaining += +m; t.min = Math.max(t.min, t.remaining);
    if (b.start <= Date.now()) t.first = true;
    if (b.done) markDone(b, false);
    b.done = false; closeSheet(); save(); replan({ ask: false });
  },
  snooze({ id }) {
    // leave it out of the day you're looking at: it's considered again from the day after
    const base = view === 'today' && curDay > U.todayKey() ? curDay : U.todayKey();
    const t = findTask(id); t.notBefore = U.addDays(base, 1); touch();
    if (editing()) return refreshTaskEdit(t);
    closeSheet(); toast(`Left out ${dayIn(base)} · planned from ${U.dayLabel(t.notBefore).toLowerCase()}`); view === 'today' ? replan({ ask: false }) : render();
  },
  unsnooze({ id }) { const t = findTask(id); delete t.notBefore; touch(); if (editing()) return refreshTaskEdit(t); closeSheet(); render(); },
  'skip-meal'({ k }) { getDay(curDay).meals[k] = 'skipped'; closeSheet(); save(); replan({ ask: false }); },
  'opt-del'({ id, i }) { const e = findEv(id); removeTitleOption(e, +i); save(); openBlock(findBlock('ev-' + id)); dirty = true; },
  'ev-bring'({ id, th }) {
    const e = findEv(id), r = ((S.eventRules ||= {})[titleKey(e)] ||= {}), l = r.bring || [];
    r.bring = l.includes(th) ? l.filter(x => x !== th) : [...l, th];
    if (!r.bring.length) delete r.bring;
    dirty = true; save(); refreshSheet(() => openBlock(findBlock('ev-' + id)));
  },
  'ev-bring-new'({ id }) {
    const name = $('#evthing').value.trim(); if (!name) return;
    const tid = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-');
    if (!S.settings.things.some(x => x.id === tid)) S.settings.things.push({ id: tid, name, usually: false });
    const r = ((S.eventRules ||= {})[titleKey(findEv(id))] ||= {});
    if (!(r.bring ||= []).includes(tid)) r.bring.push(tid);
    dirty = true; save(); refreshSheet(() => openBlock(findBlock('ev-' + id)));
  },
  'ev-rule'({ id, r }) {
    const e = findEv(id), rules = ((S.eventRules ||= {})[titleKey(e)] ||= {});
    const on = !eventRule(e)[r];
    rules[r] = on; delete e[r === 'meals' ? 'mealsOk' : 'tasksOk'];
    closeSheet(); save(); replan({ ask: false });
  },
  'ev-finish'({ id }) {
    const e = findEv(id), now = Date.now();
    editEvent(e, { end: Math.max(e.start + MIN, now) });
    toast('Freed up the rest of the time');
    closeSheet(); save(); replan({ ask: false });
  },
  'ev-extend'({ id, m }) { const e = findEv(id); editEvent(e, { end: Math.max(e.end, Date.now()) + +m * MIN }); closeSheet(); save(); replan({ ask: false }); },
  'ev-edit'({ id }) {
    const e = findEv(id), hm = t => `${U.pad(new Date(t).getHours())}:${U.pad(new Date(t).getMinutes())}`;
    openSheet(`<h3>Edit in planner ${tip('Only changes this plan. Your calendar stays as it is.')}</h3>
      <input type="text" id="ee-t" value="${esc(e.title)}">
      <div class="two"><label>Start<input type="time" id="ee-s" value="${hm(e.start)}"></label><label>End<input type="time" id="ee-e" value="${hm(e.end)}"></label></div>
      <button class="primary" data-act="ev-edit-save" data-id="${id}">Save & replan</button>`);
  },
  'ev-edit-save'({ id }) {
    const e = findEv(id), key = U.keyOf(e.start);
    const start = U.at(key, $('#ee-s').value), end = Math.max(U.at(key, $('#ee-e').value), start + 5 * MIN);
    editEvent(e, { title: $('#ee-t').value.trim() || e.title, start, end });
    closeSheet(); save(); replan({ ask: false });
  },
  fix({ id }) { const b = getDay(curDay).plan?.blocks.find(x => x.id === id); if (!b) return; fixBlock(b, curDay, b.start); touch(); save(); closeSheet(); render(); toast('Kept here when replanning'); },
  unfix({ id }) { const b = getDay(curDay).plan?.blocks.find(x => x.id === id); if (!b) return; unfixBlock(b, curDay); touch(); save(); closeSheet(); replan({ ask: false }); },
  'ev-unmove'({ id }) { unmoveEvent(curDay, id); closeSheet(); touch(); save(); replan({ ask: false }); toast('Back where it was'); },
  'ev-reset'({ id }) { const e = findEv(id); Object.assign(e, e.orig || {}); delete e.edit; delete e.orig; closeSheet(); save(); replan({ ask: false }); },
  'ev-skip'({ id }) { const e = findEv(id); e.skip = !e.skip; closeSheet(); save(); replan({ ask: false }); },
  'ev-del'({ id }) { const d = getDay(curDay); d.events = d.events.filter(e => e.id !== id); closeSheet(); save(); replan({ ask: false }); },
  'pick-opt'({ id, i }) { const b = findBlock(id), o = b.options[+i]; setLegPref(b.leg, { mode: o.mode, via: o.via || null }); },
  'pick-mode'({ leg, m }) { m ? setLegPref(leg, { mode: m, via: null }) : setLegPref(leg, { mode: null, via: null, vehicles: [] }); },
  veh({ leg, v }) {
    const cur = legPref(getDay(curDay).legModes[leg]).vehicles || [];
    setLegPref(leg, { vehicles: !v ? [] : cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v] });
  },
  'via-new'({ leg }) {
    const a = $('#via-addr').value.trim(); if (!a) return toast('Type a station or address first');
    const via = { name: a.split(',')[0], address: a };
    if ($('#via-rem')?.checked && !S.settings.prSpots.some(p => U.norm(p.address) === U.norm(a))) S.settings.prSpots.push(via);
    setLegPref(leg, { mode: 'pr', via });
  },
  place({ ctx, v }) {
    const d = getDay(curDay);
    let place;
    if (v === 'home') place = { type: 'home' };
    else if (v === 'same') place = { type: 'same' };
    else if (v === 'online') place = { type: 'online' };
    else if (v.startsWith('saved:')) place = { ...savedPlaces()[+v.slice(6)] };
    else if (v.startsWith('opt:')) {
      const e0 = ctx.startsWith('ev:') ? findEv(ctx.slice(3)) : findEv(d.plan.questions[+ctx.slice(1)].ev);
      place = { ...titleOptions(e0)[+v.slice(4)] };
    }
    else if (v === 'addr') {
      const a = $(`#addr-${CSS.escape(ctx)}`)?.value.trim();
      if (!a) return toast('Type an address first');
      place = { type: 'addr', address: a, label: a };
    }
    const remember = $(`#rem-${CSS.escape(ctx)}`)?.checked;
    let e;
    if (ctx.startsWith('ev:')) e = findEv(ctx.slice(3));
    else {
      const q = d.plan.questions[+ctx.slice(1)];
      e = findEv(q.ev);
      if (q.kind !== 'where') { // a location string we couldn't resolve → remember the mapping for that text
        if (v === 'ok') { S.verified[U.norm(locText(e))] = 1; S.verified[U.norm(locText(e)) + '#far'] = 1; }
        else S.places[locKey(e)] = { ...place, saved: true, usedAt: Date.now() };
        save(); return replan({ ask: false });
      }
    }
    if (!e || !place) return;
    e.place = { ...place, saved: true };
    if (remember) addTitleOption(e, { ...place, usedAt: Date.now() });
    closeSheet(); save(); replan({ ask: false });
  },
  ans({ i, v }) {
    const d = getDay(curDay), q = d.plan.questions[+i];
    if (q.kind === 'overlap') {
      if (v === 'a') findEv(q.b).skip = true;
      else if (v === 'b') findEv(q.a).skip = true;
      else d.okPairs.push(q.a + '|' + q.b);
    } else if (q.kind === 'taskDuring') {
      const e = findEv(q.ev);
      if (v === 'any') ((S.eventRules ||= {})[titleKey(e)] ||= {}).tasks = true;
      else { const k = v === 'yes' ? 'okTasks' : 'noTasks'; e[k] = [...new Set([...(e[k] || []), q.task])]; }
    } else if (q.kind === 'mealDuring') {
      const e = findEv(q.ev);
      if (v === 'always') ((S.eventRules ||= {})[titleKey(e)] ||= {}).meals = true;
      else e.mealsOk = v === 'today';
    } else if (q.kind === 'carry') {
      (d.carry ||= {})[q.thing] = v === 'yes';
    } else if (q.kind === 'late') {
      if (v === 'early') findEv(q.prev).leaveEarly = true;
      else if (v === 'alt') d.legModes[q.ev] = { mode: q.alt.mode, via: q.alt.via };
      else if (v === 'skip') findEv(q.ev).skip = true;
      else d.okLate.push(q.ev);
    }
    save(); replan({ ask: false });
  },
  // tasks
  addtask() {
    const ta = $('#newtask') || $('#qtask'); if (!ta) return;
    const n = addTasks(ta.value, { asHabit: view === 'habits' });
    ta.value = ''; ta.style.height = '';
    if (!n) return;
    if (n === 1) { // one new task or habit: open it right away to fine-tune
      const t = S.tasks[S.tasks.length - 1];
      if (view !== 'tasks' && view !== 'habits') closeSheet(); else render();
      ta.blur(); return openTaskEdit(t);
    }
    if (view === 'tasks' || view === 'habits') { render(); $('#newtask')?.focus(); } else { closeSheet(); replan(); }
    toast(`${n} ${view === 'habits' ? 'habits' : 'tasks'} added`);
  },
  tdone({ id, occ }) {
    const t = findTask(id);
    if (t.habit) { const d = getDay(U.todayKey()), k = habitKey(t, occ); d.habits ||= {}; d.habits[k] ? delete d.habits[k] : (d.habits[k] = true); touch(); return render(); }
    t.done = !t.done; t.done ? (t.doneAt = Date.now()) : delete t.doneAt;
    touch(); render();
  },
  tip({ t }, el) {
    $('#tipbox')?.remove();
    const r = el.getBoundingClientRect(), box = document.createElement('div');
    box.id = 'tipbox'; box.innerHTML = t; document.body.append(box);
    const w = box.offsetWidth, x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
    const below = r.bottom + 8 + box.offsetHeight < innerHeight;
    box.style.left = x + 'px'; box.style.top = (below ? r.bottom + 8 : r.top - 8 - box.offsetHeight) + 'px';
  },
  'dur-other'({ id }, el) {
    el.parentElement.insertAdjacentHTML('afterend', `<div class="addr"><input type="text" placeholder="e.g. 15h, 1h30 or 50" id="cdur" autocapitalize="off"><button data-act="setdur" data-id="${id}" data-m="custom">Set</button></div>`);
    el.remove(); $('#cdur').focus();
  },
  'fun-skip'() { getDay(curDay).noFun = true; closeSheet(); save(); replan({ ask: false }); },
  'fun-add'() { closeSheet(); taskView().filter = 'fun'; view = 'tasks'; render(); wizStart('task'); },
  'meal-open'({ k }) { openMeal(k); },
  'meal-add'() {
    const k = 'm' + Date.now().toString(36);
    S.settings.meals[k] = { on: true, name: 'Snack', from: '15:00', at: '15:30', to: '17:00', dur: 15 };
    touch(); save(); render(); openMeal(k); setTimeout(() => { const i = $('#mealname'); i?.focus(); i?.select(); }, 350);
  },
  'meal-dur'({ k, m }) { S.settings.meals[k].dur = +m; touch(); save(); mealRefresh(k); },
  'meal-on'({ k }) { const c = S.settings.meals[k]; c.on = !c.on; touch(); save(); mealRefresh(k); },
  'meal-del'({ k }) { closeSheet(); swipeDelete('meal:' + k); },
  'meal-where'({ k, p }) {
    const c = S.settings.meals[k]; mealOpen = k;
    if (!p) { delete c.where; delete c.whereMust; }
    else { const pl = p === 'home' ? { key: 'home', label: 'Home' } : knownPlaces().find(x => x.key === p); if (pl) c.where = { key: pl.key, label: pl.label }; }
    touch(); mealRefresh(k);
  },
  'meal-must'({ k, v }) { const c = S.settings.meals[k]; c.whereMust = !!v; mealOpen = k; touch(); mealRefresh(k); },
  'meal-need'({ k, id }) {
    const c = S.settings.meals[k], n = c.needs || [];
    c.needs = n.includes(id) ? n.filter(x => x !== id) : [...n, id];
    if (!c.needs.length) delete c.needs;
    mealOpen = k; touch(); mealRefresh(k);
  },
  tsplit({ id, v }) { const t = findTask(id); if (!v) delete t.split; else t.split = v === 'no' ? 'no' : +v; touch(); refreshTaskEdit(t); },
  tpref({ id, k, v }) {
    const t = findTask(id); t.pref ||= {};
    const toggle = (a, x) => a.includes(x) ? a.filter(y => y !== x) : [...a, x];
    if (k === 'tod') t.pref.tod = v ? toggle(prefTod(t), v) : [];
    else if (k === 'days') t.pref.days = v ? v.split(',').map(Number) : [];
    else if (k === 'day1') t.pref.days = toggle(prefDays(t), +v);
    for (const x of ['tod', 'days']) if (!t.pref[x]?.length) delete t.pref[x];
    if (!Object.keys(t.pref).length) delete t.pref;
    touch(); refreshTaskEdit(t);
  },
  'better-use'() { const d = getDay(curDay); if (!d.better) return; d.plan = d.better.plan; delete d.better; delete d.planNote; saveNow(); scrollNow = true; render(); toast('Using the better plan'); setTimeout(planAhead, 800); },
  'better-no'() { const d = getDay(curDay); d.betterNo = unplacedMin(d.better?.plan); delete d.better; save(); render(); },
  'note-ok'() { delete getDay(curDay).planNote; save(); render(); },
  'mv-open'({ kind, id }) { openMove(kind, id); },
  'mv-pick'({ kind, id, k, s: st, m }) {
    const start = +st;
    if (kind === 'ev') { const e = findEv(id); editEvent(e, { start, end: start + (e.end - e.start) }); toast('Moved. Change it again any time.'); }
    else { const t = findTask(id); t.pin = { day: k, start, min: +m }; delete t.notBefore; toast(`Moved to ${U.dayLabel(k).toLowerCase()} ${U.fmt(start)}`); }
    closeSheet(); touch(); save(); replan({ ask: false });
  },
  'mv-unpin'({ id }) { const t = findTask(id); delete t.pin; touch(); closeSheet(); replan({ ask: false }); },
  'week-toggle'() { weekView = !weekView; scrollNow = !weekView; render(); window.scrollTo(0, 0); },
  'week-day'({ k }) { curDay = k; weekView = false; scrollNow = true; render(); refreshIfStale(); if (!getDay(k).plan && k >= U.todayKey()) replan(); },
  thabit({ id, v }) { const t = findTask(id); if (v) t.habit = t.habit || {}; else delete t.habit; touch(); refreshTaskEdit(t); },
  thwhen({ id, v }) {
    const t = findTask(id), cur = habitWhens(t);
    const when = !v ? [] : cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v];
    t.habit = { ...(t.habit || {}), when };
    if (!when.includes('after')) delete t.habit.after;
    touch(); refreshTaskEdit(t);
  },
  tmode({ v }) { taskView().mode = v; save(); render(); },
  tdays({ id, v }) { const t = findTask(id); if (v) t.days = v.split(',').map(Number); else delete t.days; touch(); refreshTaskEdit(t); },
  tday1({ id, v }) {
    const t = findTask(id), n = +v, d = t.days || [];
    t.days = d.includes(n) ? d.filter(x => x !== n) : [...d, n];
    if (!t.days.length) delete t.days;
    touch(); refreshTaskEdit(t);
  },
  tevrel({ id, v }) { const t = findTask(id); if (v) t.evRel = { when: v, title: t.evRel?.title || eventTitles()[0] || '' }; else delete t.evRel; touch(); refreshTaskEdit(t); },
  tduring({ id, v }) {
    const t = findTask(id), d = t.duringEv || [];
    t.duringEv = d.includes(v) ? d.filter(x => x !== v) : [...d, v];
    if (!t.duringEv.length) delete t.duringEv;
    touch(); refreshTaskEdit(t);
  },
  tblock({ id, v }) {
    const t = findTask(id);
    if (!v) delete t.block;
    else t.block = { kind: v, ...(v === 'until' ? { until: U.addDays(U.todayKey(), 1) } : {}) };
    touch(); refreshTaskEdit(t);
  },
  tdue({ id, v }) { const t = findTask(id); if (v) t.due = v; else { delete t.due; delete t.dueTime; } touch(); refreshTaskEdit(t); },
  tspread({ id, v }) {
    const t = findTask(id);
    if (!v) { delete t.spread; delete t.perDay; } else { t.spread = true; if (v === 'auto') delete t.perDay; else t.perDay = +v; }
    touch(); refreshTaskEdit(t);
  },
  teff({ id, v }) { const t = findTask(id); if (v) t.effort = v; else delete t.effort; touch(); refreshTaskEdit(t); },
  tfilter({ v }) { taskView().filter = v; save(); if (sheetOpen) closeSheet(); render(); },
  tgroup({ v }) { taskView().group = v; save(); render(); openTaskView(); },
  tview() { openTaskView(); },
  tpri({ id, v }) { const t = findTask(id); setPri(t, v); touch(); editing() ? refreshTaskEdit(t) : render(); },
  'tpri-cycle'({ id }) { const t = findTask(id); setPri(t, { normal: 'high', high: 'low', low: 'normal' }[priOf(t)]); touch(); render(); },
  tcat({ id, v }) { const t = findTask(id); t.cat = !v || t.cat === v ? undefined : v; if (!t.cat) delete t.cat; touch(); refreshTaskEdit(t); },
  'tcat-new'({ id }) {
    const panel = $('#sheet .tedit section .chips'); if ($('#newcat')) return;
    panel.insertAdjacentHTML('afterend', `<div class="addr"><input type="text" id="newcat" placeholder="Category name"><button data-act="tcat-add" data-id="${id}">Add</button></div>`);
    $('#newcat').focus();
  },
  'tcat-add'({ id }) {
    const name = $('#newcat').value.trim(); if (!name) return;
    const cid = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-');
    if (!cats().some(c => c.id === cid)) cats().push({ id: cid, name, color: CAT_COLORS[cats().length % CAT_COLORS.length] });
    const t = findTask(id); t.cat = cid; touch(); refreshTaskEdit(t);
  },
  twin({ id, a, b }) { const t = findTask(id); setWin(t, a, b); touch(); refreshTaskEdit(t); },
  tprio({ id }) { const t = findTask(id); t.prio = !t.prio; touch(); editing() ? refreshTaskEdit(t) : render(); },
  tdur({ id }) { const t = findTask(id); openSheet(`<h3>${esc(t.title)}</h3><p class="lbl">How long will it take?</p>${durChips(id, t.remaining)}`); },
  setdur({ id, m }) {
    const t = findTask(id);
    const v = m === 'custom' ? parseDur($('#cdur')?.value) : +m;
    if (!v || v < 1) return toast('Enter a time, e.g. 15h or 90');
    t.min = t.remaining = v; touch();
    if (editing()) return refreshTaskEdit(t);
    closeSheet(); render();
  },
  'edit-task'({ id }) { const t = findTask(id); if (t) openTaskEdit(t); },
  tsave({ id }) { const t = findTask(id); const v = $('#ttitle').value.trim(); if (v) t.title = v; touch(); closeSheet(); render(); if (view === 'today') replan(); },
  ttop({ id }) { const i = S.tasks.findIndex(t => t.id === id); S.tasks.unshift(...S.tasks.splice(i, 1)); touch(); editing() ? refreshTaskEdit(findTask(id)) : (closeSheet(), render()); },
  tdel({ id }) { S.tasks = S.tasks.filter(t => t.id !== id); touch(); closeSheet(); render(); },
  'clear-done'() { S.tasks = S.tasks.filter(t => !t.done); save(); render(); },
  // events / import
  'add-event'() { openAddEvent(); },
  move() {
    const t = new Date(U.ceil5(Date.now() + 30 * MIN));
    const places = [{ key: 'home', label: 'Home' }, ...knownPlaces()];
    openSheet(`<h3>Change location · ${U.dayLabel(curDay)} ${tip("Tell the planner where you'll be from a certain time. It plans the trip there and fits tasks to that place. Nothing is added to your calendar.")}</h3>

      <label>From<input type="time" id="mvt" value="${U.pad(t.getHours())}:${U.pad(t.getMinutes())}"></label>
      <p class="lbl">Where?</p>
      <div class="chips">${places.map(p => `<button data-act="move-save" data-k="${esc(p.key)}" data-l="${esc(p.label)}" data-a="${esc(p.address || '')}">${esc(p.label)}</button>`).join('')}</div>
      <div class="addr"><input type="text" id="mva" placeholder="Name of the place or its address" data-lookup autocomplete="off"><button data-act="move-save" data-k="new">Save</button></div>`);
  },
  'move-save'({ k, l, a }) {
    const start = U.at(curDay, $('#mvt').value || '12:00');
    let place;
    if (k === 'home') { if (!S.settings.home) return toast('Set your home address in Settings first'); place = { type: 'home' }; l = 'Home'; }
    else if (k === 'new') { a = $('#mva').value.trim(); if (!a) return toast('Type an address'); l = a.split(',')[0]; place = { type: 'addr', address: a, label: l }; }
    else place = { type: 'addr', address: a, label: l };
    getDay(curDay).events.push({ id: 'm' + U.uid(), title: 'At ' + l, start, end: start, location: '', place: { ...place, saved: true }, kind: 'move', source: 'manual' });
    closeSheet(); save(); view = 'today'; replan({ ask: false });
  },
  async update() {
    toast('Updating…');
    saveNow();
    try { for (const r of await navigator.serviceWorker?.getRegistrations?.() || []) await r.update().catch(() => {}); } catch { /* ignore */ }
    try { if (window.caches) for (const k of await caches.keys()) await caches.delete(k); } catch { /* ignore */ }
    location.reload();
  },
  'ev-save'() {
    const title = $('#evt').value.trim() || 'Event';
    const start = U.at(curDay, $('#evs').value), end = Math.max(U.at(curDay, $('#eve').value), start + 5 * MIN);
    getDay(curDay).events.push({ id: 'm' + U.uid(), title, start, end, location: $('#evl').value.trim(), allDay: false, source: 'manual' });
    closeSheet(); save(); view = 'today'; replan({ ask: false });
  },
  async clip() {
    try {
      const text = await navigator.clipboard.readText();
      if (doImport(text)) { view = 'today'; curDay = U.todayKey(); replan(); }
    } catch { toast('Clipboard not available — allow paste when asked'); }
  },
  fab() {
    if (view === 'tasks') return wizStart('task');
    if (view === 'habits') return wizStart('habit');
    if (view === 'items') {
      openSheet(`<p class="kind">New item</p><h3 class="wzq">What is it?</h3><input type="text" id="newitem" class="bigin" placeholder="e.g. Camera" enterkeyhint="done">
        <p class="muted small">${tip('Items your tasks or events need. By default an item is at home and you can take it with you; the plan reminds you to bring it. Items kept somewhere else (e.g. the office printer) are only available there.')} At home and portable unless you change it.</p>
        <button class="primary" data-act="item-add" data-needs="#newitem">Add item</button>`);
      $('#newitem').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); act['item-add'](); } });
      return setTimeout(() => $('#newitem')?.focus(), 300);
    }
    openSheet(`<h3>Add</h3><div class="wzlist">
      <button data-act="wiz-new" data-k="task"><b>Task</b><small>Something to get done</small></button>
      <button data-act="wiz-new" data-k="habit"><b>Habit</b><small>Something you do regularly</small></button>
      <button data-act="add-event"><b>Event</b><small>Something at a fixed time</small></button>
      <button data-act="move"><b>Change of location</b><small>Where you'll be from a certain time</small></button></div>`);
  },
  'wiz-new'({ k }) { wizStart(k); },
  wz({ k, v }) { wizAnswer(k, v); },
  'wz-next'() { wizNext(); },
  'wz-close'() { wizClose(); },
  pillow({ ev, m }) {
    const e = findEv(ev); if (!e) return;
    const r = S.eventRules?.[titleKey(e)];
    if (r?.pillow != null && r.pillow !== +m) { if (+m) r.pillow = +m; else delete r.pillow; } // changing it changes the "every time" too
    if (+m === (r?.pillow ?? 0)) delete e.pillow; else e.pillow = +m;
    touch(); save(); closeSheet(); replan({ ask: false }); toast(+m ? `Leaving ${m} min earlier` : 'No extra time');
  },
  'pillow-all'({ ev }) {
    const e = findEv(ev); if (!e) return;
    const r = ((S.eventRules ||= {})[titleKey(e)] ||= {}), cur = e.pillow ?? r.pillow ?? 0;
    if (r.pillow === cur) { delete r.pillow; e.pillow = cur; } else { r.pillow = cur; delete e.pillow; } // this trip keeps its extra time either way
    touch(); save(); refreshSheet(() => openTravel(getDay(curDay).plan.blocks.find(x => x.type === 'travel' && x.leg === ev)));
  },
  'wz-detail'({ k }) { wiz.detail = k || null; wizRender(); },
  'wz-cat-new'() {
    const name = $('#wzcat')?.value.trim(); if (!name) return;
    const cid = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-');
    if (!cats().some(c => c.id === cid)) cats().push({ id: cid, name, color: CAT_COLORS[cats().length % CAT_COLORS.length] });
    wizAnswer('cat', cid);
  },
  'wz-place-new'() {
    const a = $('#wzplace')?.value.trim(); if (!a) return;
    findTask(wiz.id).where = { key: 'a:' + U.norm(a), label: a.split(',')[0].trim(), address: a };
    touch(); wiz.newPlace = false; wizNext();
  },
  'wz-thing-new'() {
    const name = $('#wzthing')?.value.trim(); if (!name) return;
    const tid = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-');
    if (!S.settings.things.some(x => x.id === tid)) S.settings.things.push({ id: tid, name, usually: false });
    const t = findTask(wiz.id); if (!(t.needs || []).includes(tid)) t.needs = [...(t.needs || []), tid];
    touch(); wizRender();
  },
  'wz-min'() { const m = parseDur($('#wzmin')?.value || ''); if (m) wizAnswer('time', m); else toast('Try e.g. 1h30 or 50'); },
  'wz-back'() { wizBack(); },
  'wz-go'({ s: st }) { wiz.ret = true; wiz.step = +st; wizRender(); },
  'wz-done'({ more }) { wizFinish(!!more); },
  copy({ v }) { navigator.clipboard?.writeText(v).then(() => toast('Copied'), () => toast('Copy failed — select the text manually')); },
  // settings
  twhere({ id, k, l, a }) { const t = findTask(id); if (k) t.where = { key: k, label: l, ...(a ? { address: a } : {}) }; else delete t.where; touch(); refreshTaskEdit(t); },
  'twhere-new'({ id }) {
    const a = $('#tplace').value.trim(); if (!a) return toast('Type a place or address');
    findTask(id).where = { key: 'a:' + U.norm(a), label: a.split(',')[0].trim(), address: a };
    touch(); refreshTaskEdit(findTask(id));
  },
  tneed({ id, th }) {
    const t = findTask(id);
    const n = t.needs || []; t.needs = n.includes(th) ? n.filter(x => x !== th) : [...n, th];
    if (!t.needs.length) delete t.needs;
    touch(); refreshTaskEdit(t);
  },
  'thing-portable'({ i }, el) {
    const th = S.settings.things[+i];
    if (el.checked) delete th.fixed; else { th.fixed = true; th.usually = false; }
    dirty = true; save(); render();
  },
  'tneed-new'({ id }) {
    const name = $('#newthing').value.trim(); if (!name) return;
    const tid = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-');
    if (!S.settings.things.some(x => x.id === tid)) S.settings.things.push({ id: tid, name, usually: false });
    act.tneed({ id, th: tid });
  },
  'item-add'() {
    const name = $('#newitem')?.value.trim(); if (!name) return;
    const id = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-');
    if (!S.settings.things.some(x => x.id === id)) S.settings.things.push({ id, name, usually: false });
    save(); render(); openItem(S.settings.things.findIndex(x => x.id === id));
  },
  'swipe-edit'({ w }) { swClose(); swOpenEditor(w); },
  'swipe-del'({ w }) {
    const s = swOpen; swOpen = null;
    if (s) { s.bg.classList.add('full'); swReveal(s, -s.el.offsetWidth - 20, true); }
    setTimeout(() => swipeDelete(w), s ? 200 : 0);
  },
  'look-style'({ v }) { S.settings.style = v; save(); applyTheme(); render(); },
  'look-mode'({ v }) { S.settings.theme = v; save(); applyTheme(); render(); },
  undo() {
    clearTimeout(settleT); settle(); // anything not yet recorded counts as the last change
    const prev = undoStack.pop(); if (!prev) { $('#undobtn')?.classList.remove('show'); return toast('Nothing to undo'); }
    const o = JSON.parse(prev);
    S.tasks = o.tasks; S.settings = o.settings; S.eventRules = o.eventRules; S.places = o.places; S.placeOptions = o.placeOptions; S.days = o.days;
    stableUser = userPart(); stableFull = fullPart();
    dirty = true; S.tasksAt = Date.now(); saveNow(); applyTheme();
    if (sheetOpen) closeSheet();
    render(); refreshSoon(); toast('Undone');
    if (undoStack.length) showUndo(); else $('#undobtn')?.classList.remove('show');
  },
  'look-lang'({ v }) { S.settings.lang = v; save(); location.reload(); }, // a clean redraw in the new language
  'look-accent'({ v }) { S.settings.accent = v; save(); applyTheme(); render(); },
  'set-open'({ k }) { view = 'settings'; setPage = k; render(); window.scrollTo(0, 0); },
  'set-page'({ k }) { setPage = k || null; render(); window.scrollTo(0, 0); },
  'item-edit'({ i }) { openItem(+i); },
  'item-done'() { closeSheet(); render(); },
  'item-at'({ i, k }) {
    const th = S.settings.things[+i], at = keptAt(th);
    th.at = at.includes(k) ? at.filter(x => x !== k) : [...at, k];
    if (!th.at.length) th.at = ['home'];
    if (th.at.length === 1 && th.at[0] === 'home') delete th.at;
    touch(); refreshSheet(() => openItem(+i));
  },
  'item-at-new'({ i }) {
    const a = $('#iplace').value.trim(); if (!a) return;
    const k = 'a:' + U.norm(a); (S.itemPlaces ||= {})[k] = a.split(',')[0].trim();
    const th = S.settings.things[+i]; th.at = [...new Set([...keptAt(th), k])];
    touch(); refreshSheet(() => openItem(+i));
  },
  'item-take'({ i, v }) { const th = S.settings.things[+i]; if (v === 'stay') { th.fixed = true; th.usually = false; } else delete th.fixed; touch(); refreshSheet(() => openItem(+i)); },
  'item-usually'({ i }, el) { S.settings.things[+i].usually = el.checked; touch(); },
  'item-del'({ i }) {
    const [th] = S.settings.things.splice(+i, 1);
    for (const t of S.tasks) if (t.needs) { t.needs = t.needs.filter(n => n !== th.id); if (!t.needs.length) delete t.needs; }
    for (const r of Object.values(S.eventRules || {})) if (r.bring) r.bring = r.bring.filter(x => x !== th.id);
    touch(); closeSheet(); render();
  },
  'thing-add'() { S.settings.things.push({ id: 'thing-' + U.uid(), name: '', usually: false }); save(); render(); },
  'thing-del'({ i }) { const [th] = S.settings.things.splice(+i, 1); for (const t of S.tasks) if (t.needs) t.needs = t.needs.filter(n => n !== th.id); touch(); render(); },
  'feed-add'() { (S.settings.icalFeeds ||= []).push({ name: '', url: '' }); save(); render(); },
  'feed-del'({ i }) { S.settings.icalFeeds.splice(+i, 1); save(); render(); },
  async 'sync-now'() {
    if (!hasFeeds()) return toast('Add the relay address and at least one calendar link first');
    try {
      const r = await syncCalendars();
      toast(r.errors?.length ? 'Synced with problems: ' + r.errors[0] : `Synced · ${S.sync.count} event${S.sync.count === 1 ? '' : 's'} today`);
      if (r.changed?.includes(curDay) || !getDay(curDay).plan) dirty = true;
    } catch (e) { toast('Sync failed: ' + e.message); }
    render();
  },
  'pr-add'() { S.settings.prSpots.push({ name: '', address: '' }); touch(); render(); },
  'pr-del'({ i }) { S.settings.prSpots.splice(+i, 1); touch(); render(); },
  'place-del'({ k }) { delete S.places[k]; if (S.placeOptions) delete S.placeOptions[k]; touch(); render(); },
  async 'test-key'() {
    if (!S.settings.apiKey) return toast('Paste a key first');
    toast('Testing…');
    try { const r = await testKey(); toast(r.error ? 'Key works, but route failed: ' + r.error : `Key works (Prague→Brno: ${U.dur((r.arrive - r.leave) / MIN)})`); }
    catch (e) { toast('' + e.message); }
  },
  async export() {
    saveNow();
    const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
    const name = `day-planner-backup-${U.todayKey()}.json`;
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch { /* cancelled */ } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  },
  reset() {
    if (!resetArmed) { resetArmed = true; render(); setTimeout(() => { resetArmed = false; if (view === 'settings') render(); }, 4000); return; }
    localStorage.clear(); location.reload();
  },
  'toast-act'() { $('#toast').classList.remove('show'); toast.action?.(); },
  'close-sheet'() { closeSheet(); },
};

// ───────────────────────── events ─────────────────────────
/* ---------- swipe a row from right to left to delete it (with undo) ---------- */
function swipeDelete(what) {
  const i = what.indexOf(':'), kind = what.slice(0, i), id = what.slice(i + 1);
  const snap = JSON.stringify({ tasks: S.tasks, things: S.settings.things, rules: S.eventRules || {}, places: S.places, opts: S.placeOptions || {} });
  let name = '';
  if (kind === 'task') { const t = findTask(id); if (!t) return; name = t.title; S.tasks = S.tasks.filter(x => x !== t); }
  else if (kind === 'item') { name = S.settings.things[+id]?.name || 'Item'; act['item-del']({ i: id }); }
  else if (kind === 'place') { name = 'Place'; act['place-del']({ k: id }); }
  else if (kind === 'meal') {
    const c = S.settings.meals[id]; if (!c) return; name = mealList().find(m => m.k === id)?.name || 'Meal';
    const before = JSON.stringify(c);
    if (/^(breakfast|lunch|dinner)$/.test(id)) c.deleted = true; else delete S.settings.meals[id]; // built-in ones stay as "deleted" so defaults don't bring them back
    touch(); save(); render();
    toast(`“${name}” deleted`, { label: 'Undo', fn: () => { S.settings.meals[id] = JSON.parse(before); touch(); save(); render(); } });
    return;
  }
  touch(); save(); render();
  toast(`${name ? `“${name}” deleted` : 'Deleted'}`, { label: 'Undo', fn: () => {
    const o = JSON.parse(snap); S.tasks = o.tasks; S.settings.things = o.things; S.eventRules = o.rules; S.places = o.places; S.placeOptions = o.opts;
    touch(); save(); render();
  } });
}
// Swipe a row from right to left to reveal Edit and Delete; nothing happens until you tap one.
const SW_BTN = 78, SW_EASE = 'cubic-bezier(.22,1,.36,1)';
let swipe = null, swOpen = null;
const swCanEdit = what => /^(task|item|meal):/.test(what);
function swReveal(s, x, anim) {
  const t = anim ? `transform .32s ${SW_EASE}` : '';
  s.el.style.transition = t; s.el.style.transform = x ? `translate3d(${x}px,0,0)` : '';
  s.sa.style.transition = anim ? `width .32s ${SW_EASE}` : ''; s.sa.style.width = -x + 'px';
}
function swClose() {
  if (!swOpen) return; const s = swOpen; swOpen = null;
  s.bg.classList.remove('open'); swReveal(s, 0, true);
  setTimeout(() => { s.bg.remove(); s.el.style.transition = ''; s.el.classList.remove('swiping'); }, 330);
}
function swOpenEditor(what) {
  const k = what.slice(0, what.indexOf(':')), id = what.slice(what.indexOf(':') + 1);
  if (k === 'task') { const t = findTask(id); if (t) openTaskEdit(t); } else if (k === 'item') openItem(+id); else if (k === 'meal') openMeal(id);
}
document.addEventListener('pointerdown', ev => {
  if (swOpen) {
    if (ev.target.closest('.swipeacts button')) return; // tapping Edit or Delete
    const same = swOpen.el.contains(ev.target);
    swClose(); dragEatClick = true; setTimeout(() => { dragEatClick = false; }, 450); // a tap just closes it
    if (same) return;
  }
  const el = ev.target.closest('[data-swipe]');
  if (!el || ev.target.closest('.chk, input, select, textarea')) return;
  swipe = { el, x0: ev.clientX, y0: ev.clientY, dx: 0, on: false };
});
addEventListener('pointermove', ev => {
  if (!swipe) return;
  const dx = ev.clientX - swipe.x0, dy = ev.clientY - swipe.y0;
  if (!swipe.on) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { swipe = null; return; } // scrolling
    if (dx > 12) { swipe = null; return; } // left to right does nothing
    if (dx < -12 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      swipe.on = true;
      const el = swipe.el, host = el.parentElement, what = el.dataset.swipe;
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
      const bg = document.createElement('div'); bg.className = 'swipeacts';
      bg.innerHTML = `<div class="sa">${swCanEdit(what) ? `<button class="sw-edit" data-act="swipe-edit" data-w="${esc(what)}">Edit</button>` : ''}<button class="sw-del" data-act="swipe-del" data-w="${esc(what)}">Delete</button></div>`;
      Object.assign(bg.style, { top: el.offsetTop + 'px', left: el.offsetLeft + 'px', width: el.offsetWidth + 'px', height: el.offsetHeight + 'px', borderRadius: getComputedStyle(el).borderRadius });
      host.insertBefore(bg, el); swipe.bg = bg; swipe.sa = bg.firstChild; swipe.n = swCanEdit(what) ? 2 : 1;
      el.classList.add('swiping');
    } else return;
  }
  ev.preventDefault();
  const w = swipe.el.offsetWidth;
  const open = swipe.n * SW_BTN; // past the buttons it resists, like iOS
  swipe.dx = Math.max(-w * 0.7, Math.min(0, dx < -open ? -open + (dx + open) / 3 : dx));
  swReveal(swipe, swipe.dx, false);
}, { passive: false });
document.addEventListener('touchmove', ev => { if (swipe?.on) ev.preventDefault(); }, { passive: false });
const swipeEnd = () => {
  if (!swipe) return;
  const s0 = swipe; swipe = null;
  if (!s0.on) return;
  dragEatClick = true; setTimeout(() => { dragEatClick = false; }, 400);
  const w = s0.el.offsetWidth;
  if (-s0.dx > 40) { // part way: stay open on Edit / Delete
    swOpen = s0; s0.bg.classList.add('open'); swReveal(s0, -s0.n * SW_BTN, true);
  } else { swOpen = s0; swClose(); }
};
addEventListener('pointerup', swipeEnd);
addEventListener('pointercancel', swipeEnd);

/* ---------- drag to move: long-press an event or task on the timeline ---------- */
/** Move an event to another day: it's hidden on its own day and a copy lives on the new one (survives calendar syncs). */
function moveEventDay(fromKey, e, toKey, start, end) {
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
function unmoveEvent(key, id) {
  const c = getDay(key).events.find(x => x.id === id); if (!c?.movedFrom) return;
  getDay(key).events = getDay(key).events.filter(x => x !== c);
  const o = getDay(c.movedFrom.key).events.find(x => x.id === c.movedFrom.id);
  if (o) { delete o.movedTo; if (o.orig) { Object.assign(o, o.orig); delete o.edit; delete o.orig; } }
}
/** Fixed blocks ("keep it here"): a task part is pinned on the task; a habit or meal is pinned for that day. */
const pinKey = b => b.type === 'meal' ? 'meal:' + b.meal : 'task:' + b.taskId + (b.occ && b.occ !== 'pin' ? '#' + b.occ : '');
const isFixed = (b, key = curDay) => b.type === 'task' && !findTask(b.taskId)?.habit ? b.occ === 'pin' : getDay(key).pins?.[pinKey(b)] != null;
function fixBlock(b, key, start) {
  if (b.type === 'task' && !findTask(b.taskId)?.habit) { const t = findTask(b.taskId); t.pin = { day: key, start, min: Math.round((b.end - b.start) / MIN) }; delete t.notBefore; }
  else (getDay(key).pins ||= {})[pinKey(b)] = start;
}
function unfixBlock(b, key) {
  if (b.type === 'task' && !findTask(b.taskId)?.habit) delete findTask(b.taskId).pin;
  else if (getDay(key).pins) delete getDay(key).pins[pinKey(b)];
}
const fixBtn = b => isFixed(b) ? `<button class="on" data-act="unfix" data-id="${b.id}">Fixed here · let the planner move it</button>` : `<button data-act="fix" data-id="${b.id}">Keep it here when replanning</button>`;
// ── swipe the plan sideways to page through days, like a calendar ──
let pager = null;
document.addEventListener('pointerdown', ev => {
  if (view !== 'today' || weekView || sheetOpen || ev.button > 0) return;
  if (!ev.target.closest('#main') || ev.target.closest('input, select, textarea, .chips, .filters, [data-swipe]')) return;
  pager = { x0: ev.clientX, y0: ev.clientY, t0: Date.now(), dx: 0, on: false };
});
addEventListener('pointermove', ev => {
  if (!pager || drag) { pager = drag ? null : pager; return; }
  const dx = ev.clientX - pager.x0, dy = ev.clientY - pager.y0;
  if (!pager.on) {
    if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) { pager = null; return; } // scrolling up or down
    if (Math.abs(dx) < 14 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
    pager.on = true; clearTimeout(dragTimer); pager.el = $('#daybody') || main; pager.el.classList.remove('in-l', 'in-r', 'in-up', 'far'); pager.el.style.transition = 'none';
    $('#wstrip')?.classList.add('still');
  }
  ev.preventDefault();
  const atStart = curDay <= U.todayKey(), pg = pager.el;
  pager.dx = dx > 0 && atStart ? dx * 0.25 : dx; // no days before today: it only gives a little
  pg.style.transform = `translateX(${pager.dx}px)`;
  pg.style.opacity = String(1 - Math.min(0.5, Math.abs(pager.dx) / innerWidth));
  const ws = $('#wstrip'); if (ws) { const p = +ws.dataset.i - pager.dx / innerWidth; ws.style.setProperty('--i', p); stripFrom = { week: ws.dataset.week, pos: p }; }
}, { passive: false });
const pagerEnd = () => {
  const g = pager; pager = null;
  if (!g?.on) return;
  dragEatClick = true; setTimeout(() => { dragEatClick = false; }, 400);
  const w = innerWidth, fast = Math.abs(g.dx) > 40 && Math.abs(g.dx) / (Date.now() - g.t0) > 0.45;
  const dir = g.dx < 0 ? 1 : -1, ok = (Math.abs(g.dx) > w * 0.28 || fast) && !(dir < 0 && curDay <= U.todayKey());
  const pg = g.el, ws = $('#wstrip');
  if (!ok) { // spring back
    pg.style.transition = 'transform .38s cubic-bezier(.22,1,.36,1), opacity .3s ease';
    pg.style.transform = ''; pg.style.opacity = ''; setTimeout(() => { pg.style.transition = ''; }, 400);
    if (ws) { ws.classList.remove('still'); ws.style.setProperty('--i', ws.dataset.i); stripFrom = { week: ws.dataset.week, pos: +ws.dataset.i }; }
    return;
  }
  pg.style.transition = 'transform .16s cubic-bezier(.4,0,1,1), opacity .16s linear';
  pg.style.transform = `translateX(${-dir * w * 0.45}px)`; pg.style.opacity = '0';
  // the marker heads for the new day right away, while the day itself loads
  const ni = ws ? +ws.dataset.i + dir : -1;
  if (ws && ni >= 0 && ni <= 6) { ws.classList.remove('still'); ws.style.setProperty('--i', ni); stripFrom = { week: ws.dataset.week, pos: ni }; }
  setTimeout(() => {
    pg.style.transition = 'none'; pg.style.transform = ''; pg.style.opacity = '';
    pagedIn = true; act.day({ n: dir });
    requestAnimationFrame(() => { main.style.transition = ''; });
  }, 150);
};
addEventListener('pointerup', pagerEnd);
addEventListener('pointercancel', () => { if (pager?.on) pagerEnd(); else pager = null; });

let drag = null, dragTimer = null, dragEatClick = false;
const DRAG_PX_PER_5MIN = 7, DRAG_DAY_PX = 80;
document.addEventListener('pointerdown', ev => {
  const row = ev.target.closest('.timeline .row.event:not(.move), .timeline .row.task, .timeline .row.meal');
  if (!row || ev.target.closest('.chk') || view !== 'today' || weekView) return;
  const p = getDay(curDay).plan, b = p?.blocks.find(x => x.id === row.dataset.id);
  if (!b || b.done || (b.type === 'task' && (!findTask(b.taskId) || findTask(b.taskId).done)) || (b.type === 'event' && !findEv(b.ev))) return;
  const x0 = ev.clientX, y0 = ev.clientY;
  clearTimeout(dragTimer);
  const cancel = e2 => { if (!drag && (Math.abs(e2.clientX - x0) > 8 || Math.abs(e2.clientY - y0) > 8)) { clearTimeout(dragTimer); off(); } };
  const off = () => { removeEventListener('pointermove', cancel); removeEventListener('pointerup', off); };
  addEventListener('pointermove', cancel); addEventListener('pointerup', off);
  dragTimer = setTimeout(() => {
    off();
    navigator.vibrate?.(15);
    const badge = document.createElement('div'); badge.className = 'dragbadge'; document.body.appendChild(badge);
    drag = { row, b, x0, y0, dMin: 0, dDay: 0, badge, key: curDay };
    row.classList.add('dragging');
    dragShow();
  }, 450);
});
function dragShow() {
  const { b, dMin, dDay, badge, key } = drag;
  const k = U.addDays(key, dDay), s0 = U.at(k, new Date(b.start).toTimeString().slice(0, 5)) + dMin * MIN;
  drag.to = { k, start: s0, end: s0 + (b.end - b.start) };
  const dayOk = b.type === 'event' || (b.type === 'task' && !findTask(b.taskId)?.habit);
  badge.innerHTML = `<b>${esc(U.dayLabel(k))} · ${U.fmt(s0)}</b><small>${dayOk ? 'Sideways: another day' : 'Up or down to change the time'}</small>`;
}
addEventListener('pointermove', ev => {
  if (!drag) return;
  ev.preventDefault();
  const dy = ev.clientY - drag.y0, dx = ev.clientX - drag.x0;
  drag.dMin = Math.round(dy / DRAG_PX_PER_5MIN) * 5;
  const dd = Math.trunc(dx / DRAG_DAY_PX);
  const dayOk = drag.b.type === 'event' || (drag.b.type === 'task' && !findTask(drag.b.taskId)?.habit); // habits and meals: same day only
  drag.dDay = dayOk ? Math.max(U.todayKey() <= drag.key ? -U.daysBetween(U.todayKey(), drag.key) : 0, dd) : 0;
  drag.row.style.transform = `translate(${Math.max(-40, Math.min(40, dx / 3))}px, ${dy}px)`;
  dragShow();
}, { passive: false });
document.addEventListener('touchmove', ev => { if (drag) ev.preventDefault(); }, { passive: false });
const dragEnd = () => {
  clearTimeout(dragTimer);
  if (!drag) return;
  const { row, b, badge, to, key } = drag; drag = null;
  badge.remove(); row.classList.remove('dragging'); row.style.transform = '';
  dragEatClick = true; setTimeout(() => { dragEatClick = false; }, 400);
  if (!to || (to.k === key && to.start === b.start)) return;
  if (to.start < Date.now() - 5 * MIN) return toast("Can't move into the past");
  let undo;
  if (b.type === 'event') {
    const e = findEv(b.ev);
    const snap = JSON.stringify({ from: getDay(key).events, to: getDay(to.k).events });
    undo = () => { const s = JSON.parse(snap); getDay(key).events = s.from; if (to.k !== key) getDay(to.k).events = s.to; };
    if (to.k === key) editEvent(e, { start: to.start, end: to.end });
    else moveEventDay(key, e, to.k, to.start, to.end);
  } else {
    const t = b.type === 'task' ? findTask(b.taskId) : null;
    const old = JSON.stringify({ pin: t?.pin || null, pins: getDay(key).pins || {} });
    undo = () => { const o = JSON.parse(old); if (t) { if (o.pin) t.pin = o.pin; else delete t.pin; } getDay(key).pins = o.pins; };
    fixBlock(b, to.k, to.start);
  }
  touch(); save();
  toast(`Moved to ${to.k === key ? '' : U.dayLabel(to.k).toLowerCase() + ' '}${U.fmt(to.start)}`, { label: 'Undo', fn: () => { undo(); touch(); save(); replan({ ask: false }); } });
  if (to.k !== key) { curDay = to.k; scrollNow = true; }
  replan({ ask: false });
};
addEventListener('pointerup', dragEnd);
addEventListener('pointercancel', dragEnd);
document.addEventListener('contextmenu', ev => { if (drag || ev.target.closest('.timeline .row')) ev.preventDefault(); });
document.addEventListener('click', e => {
  if (dragEatClick) { e.preventDefault(); e.stopPropagation(); return; }
  const el = e.target.closest('[data-act]');
  if (el?.dataset.act !== 'tip') $('#tipbox')?.remove();
  else e.preventDefault(); // a "?" inside a label shouldn't toggle the label's input
  if (!el) return;
  if (el.tagName === 'A' && el.getAttribute('href') === '#') e.preventDefault();
  const fn = act[el.dataset.act];
  if (fn) { e.stopPropagation(); fn({ ...el.dataset }, el); if (el.dataset.act !== 'undo') settleSoon(); }
});
// ── undo: every change keeps the state from before it; the Undo button steps back one change at a time ──
const userPart = () => JSON.stringify({ t: S.tasks, s: S.settings, r: S.eventRules, p: S.places, o: S.placeOptions,
  d: Object.fromEntries(Object.entries(S.days).map(([k, d]) => [k, { ...d, plan: undefined, better: undefined, betterNo: undefined, planNote: undefined }])) });
const fullPart = () => JSON.stringify({ tasks: S.tasks, settings: S.settings, eventRules: S.eventRules, places: S.places, placeOptions: S.placeOptions, days: S.days });
let undoStack = [], stableUser = userPart(), stableFull = fullPart(), settleT = null;
/** After a change settles, remember how things were before it (replans alone don't count as a change). */
function settle() {
  const u = userPart();
  if (u !== stableUser) { undoStack.push(stableFull); if (undoStack.length > 30) undoStack.shift(); stableUser = u; showUndo(); }
  stableFull = fullPart();
}
function settleSoon() { clearTimeout(settleT); settleT = setTimeout(settle, 350); }
function showUndo() {
  let b = $('#undobtn');
  if (!b) { b = document.createElement('button'); b.id = 'undobtn'; b.dataset.act = 'undo'; document.body.appendChild(b); }
  b.innerHTML = `${svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>')}<span>Undo</span>`;
  b.classList.add('show');
  clearTimeout(showUndo.t); showUndo.t = setTimeout(() => b.classList.remove('show'), 8000);
}
function onBind(e) {
  const el = e.target;
  if (['tafter', 'tbefore', 'tday', 'tdue', 'tduetime'].includes(el.id)) {
    if (e.type !== 'change') return;
    const t = findTask(el.dataset.id); if (!t) return;
    if (el.id === 'tdue' || el.id === 'tduetime') {
      const k = el.id === 'tdue' ? 'due' : 'dueTime';
      if (el.value) t[k] = el.value; else delete t[k];
      if (t.dueTime && !t.due) { t.due = U.todayKey(); const di = $('#tdue'); if (di) di.value = t.due; }
    } else if (el.id === 'tday') { if (el.value) t.onDay = el.value; else delete t.onDay; }
    else setWin(t, el.id === 'tafter' ? el.value : t.after, el.id === 'tbefore' ? el.value : t.before);
    // iOS fires change while the wheel picker is still open: don't redraw (that closes it), just update the chips
    touch(); syncTaskChips(t); return;
  }
  if (el.id === 'iname') { const th = S.settings.things[+el.dataset.i]; if (th && el.value.trim()) { th.name = el.value.trim(); save(); } return; }
  if (el.classList?.contains('afterref')) {
    if (e.type !== 'change') return;
    const t = findTask(el.dataset.id); if (!t) return;
    if (el.value) t.afterRef = { ref: el.value, must: !!el.dataset.must };
    else if (t.afterRef && !!t.afterRef.must === !!el.dataset.must) delete t.afterRef;
    touch(); refreshTaskEdit(t); return;
  }
  if (el.classList?.contains('habref')) {
    if (e.type !== 'change') return;
    const t = findTask(el.dataset.id); if (!t?.habit) return;
    t.habit[el.dataset.k] = el.value || undefined; touch(); wiz ? wizRender() : refreshTaskEdit(t); return;
  }
  if (el.id === 'thtime') {
    if (e.type !== 'change') return;
    const t = findTask(el.dataset.id); if (!t?.habit) return;
    t.habit.at = el.value || undefined; touch(); return;
  }
  if (el.id === 'thafter') { if (e.type !== 'change') return; const t = findTask(el.dataset.id); if (t?.habit) { t.habit.after = el.value || undefined; touch(); } return; }
  if (el.id === 'tevtitle' || el.id === 'twith') {
    const t = findTask(el.dataset.id); if (!t) return;
    if (el.id === 'tevtitle') { if (t.evRel) t.evRel.title = el.value.trim(); }
    else if (e.type === 'change') { if (el.value) t.withTask = el.value; else delete t.withTask; }
    touch(); return;
  }
  if (['tbnote', 'tbuntil', 'tbtime', 'tbtask'].includes(el.id)) {
    if (el.id !== 'tbnote' && e.type !== 'change') return;
    const t = findTask(el.dataset.id); if (!t?.block) return;
    const k = { tbnote: 'note', tbuntil: 'until', tbtime: 'untilTime', tbtask: 'task' }[el.id];
    if (el.value) t.block[k] = el.value; else delete t.block[k];
    if (k === 'untilTime' && el.value && !t.block.until) t.block.until = U.todayKey();
    touch(); return;
  }
  if (el.id === 'ttitle') { const t = findTask(el.dataset.id); if (t && el.value.trim()) { t.title = el.value.trim(); touch(); } return; }
  if (el.id === 'mealname') { const c = S.settings.meals[el.dataset.meal]; if (c && el.value.trim()) { c.name = el.value.trim(); touch(); save(); if (e.type === 'change') render(); } return; }
  const path = el.dataset?.bind; if (!path) return;
  let v = el.type === 'checkbox' ? el.checked : el.value;
  if (el.type === 'number') v = el.value === '' ? 0 : +el.value;
  setPath(path, v);
  if (path.startsWith('settings.')) dirty = true;
  save();
  if (path.startsWith('settings.meals.') && e.type === 'change') render(); // keep the meal list's summaries current
}
document.addEventListener('input', onBind);
document.addEventListener('change', onBind);
document.addEventListener('change', settleSoon);
addEventListener('pointerup', () => setTimeout(settleSoon, 50)); // drags and swipes
document.addEventListener('focusout', settleSoon); // typed names
$('#sheet .backdrop').addEventListener('click', () => { if (wiz) wizClose(); else closeSheet(); });
addEventListener('scroll', () => $('#tipbox')?.remove(), true);

// Swipe the sheet down to dismiss it (from the handle, or anywhere when its content is scrolled to the top).
(() => {
  const panel = $('#sheet .panel'), backdrop = $('#sheet .backdrop');
  let y0 = null, t0 = 0, dy = 0, dragging = false, fromGrab = false;
  panel.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || e.target.closest('input, textarea, select')) return;
    fromGrab = !!e.target.closest('.grab');
    if (!fromGrab && panel.scrollTop > 0) return;
    y0 = e.touches[0].clientY; t0 = Date.now(); dy = 0; dragging = false;
  }, { passive: true });
  panel.addEventListener('touchmove', e => {
    if (y0 == null) return;
    dy = e.touches[0].clientY - y0;
    if (!dragging) {
      if (dy < -6) { y0 = null; return; } // scrolling up through the content
      if (dy < 6 || (!fromGrab && panel.scrollTop > 0)) return;
      dragging = true; panel.style.transition = 'none'; backdrop.style.transition = 'none';
    }
    e.preventDefault();
    const d = Math.max(0, dy);
    panel.style.transform = `translateY(${d}px)`;
    backdrop.style.opacity = String(Math.max(0, 1 - d / panel.offsetHeight));
  }, { passive: false });
  const end = () => {
    if (y0 == null) return;
    y0 = null;
    if (!dragging) return;
    dragging = false;
    const speed = dy / Math.max(1, Date.now() - t0); // px per ms
    panel.style.transition = backdrop.style.transition = '';
    panel.style.transform = backdrop.style.opacity = '';
    if (dy > panel.offsetHeight * 0.25 || (dy > 40 && speed > 0.5)) { if (wiz) wizClose(); else closeSheet(); }
  };
  panel.addEventListener('touchend', end);
  panel.addEventListener('touchcancel', end);
})();

// Pull calendar changes when the app is opened / brought back, replan if today changed.
async function autoSync() {
  if (!hasFeeds() || planning || sheetOpen) return;
  let r = null;
  planning = 'Syncing Apple Calendar…'; if (view === 'today') render();
  try { r = await syncCalendars({ maxAge: 5 * 60e3 }); } catch (e) { toast('Calendar sync failed: ' + e.message); }
  planning = null;
  const d = getDay(curDay);
  for (const k of r?.changed || []) if (k !== curDay && S.days[k]?.plan) S.days[k].plan.stale = true;
  if (S.settings.onboarded && curDay >= U.todayKey() && (!d.plan || r?.changed?.includes(curDay))) {
    return replan({ ask: false, auto: !!d.plan });
  }
  render();
  planAhead();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (handleHash()) return;
  if (curDay < U.todayKey()) { curDay = U.todayKey(); scrollNow = true; }
  if (hasFeeds()) return autoSync();
  if (view === 'today' && !sheetOpen && !planning) render();
});
addEventListener('hashchange', handleHash);
setInterval(() => {
  if (view === 'today' && !sheetOpen && !planning && document.activeElement?.tagName !== 'INPUT') {
    const y = scrollY; renderToday(); scrollTo(0, y);
  }
}, 60000);

async function latestVersion() {
  try { return (await (await fetch('version.json', { cache: 'no-store' })).json()).version; } catch { return null; }
}
latestVersion().then(v => { if (v && v !== VERSION) toast(`Version ${v} is available`, { label: 'Update', fn: () => act.update() }); });

// ───────────────────────── start ─────────────────────────
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
render();
startI18n();
if (!handleHash()) {
  const d = getDay(curDay);
  if (hasFeeds()) autoSync();
  else if (!d.plan && (d.events.length || S.tasks.some(t => !t.done)) && S.settings.onboarded) replan();
}
setTimeout(planAhead, 3000);
