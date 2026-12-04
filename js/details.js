// The optional details of a task or habit ("Anything else?"): what they say and how they change.
// Shared by the web app and the iPhone app. No screen code here.
import { S, save } from './store.js';
import * as U from './util.js';
import { EFF, daysText, refName, blockText, longTask, setWin, itemClash, keptAt, placeName, knownPlaces, cats, eventTitles, tasksChanged } from './tasks.js';
import { findTask } from './actions.js';
import { mealList } from './plan.js';

export const TOD = [['', 'Any time'], ['morning', 'Morning'], ['midday', 'Midday'], ['afternoon', 'Afternoon'], ['evening', 'Evening']];
export const prefTod = t => { const v = t.pref?.tod; return !v ? [] : Array.isArray(v) ? v : [v]; };
export const prefDays = t => { const d = t.pref?.days; return !d ? [] : Array.isArray(d) ? d : d === 'we' ? [0, 6] : [1, 2, 3, 4, 5]; };
const toggle = (a, x) => a.includes(x) ? a.filter(y => y !== x) : [...a, x];

/** "ideally morning or evening", "ideally weekdays", "ideally after Lunch" */
export function prefText(t) {
  const out = [], tod = prefTod(t), d = prefDays(t);
  if (tod.length) out.push('ideally ' + TOD.filter(([v]) => tod.includes(v)).map(([, l]) => l.toLowerCase()).join(' or '));
  if (d.length) out.push('ideally ' + daysText({ days: d }));
  if (t.afterRef && !t.afterRef.must) out.push('ideally after ' + refName(t.afterRef.ref));
  return out;
}

/** The optional details: [key, title, current value ('' = not set)]. */
export function detailList(t) {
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

/** Things to tie a task or habit to ("after Lunch", "after any Work task"): [{ title, options: [{ v, label }] }] */
export function refGroups(selfId, { cats: withCats = false } = {}) {
  const others = S.tasks.filter(x => !x.done && x.id !== selfId), evs = eventTitles();
  return [
    { title: 'Meals', options: mealList().map(m => ({ v: 'meal:' + m.k, label: m.name })) },
    { title: 'Events', options: evs.map(e => ({ v: 'ev:' + e, label: e })) },
    { title: 'Habits', options: others.filter(x => x.habit).map(x => ({ v: 'task:' + x.id, label: x.title })) },
    { title: 'Tasks', options: others.filter(x => !x.habit).map(x => ({ v: 'task:' + x.id, label: x.title })) },
    ...(withCats ? [{ title: 'Any task in a category', options: cats().map(c => ({ v: 'cat:' + c.id, label: 'Any ' + c.name + ' task' })) }] : []),
  ].filter(g => g.options.length);
}

/**
 * Change one detail. what:
 *  prefTod (''|morning...), prefDays ('' | '1,2,3,4,5' | '0,6'), prefDay (0-6), days, day (0-6),
 *  from / by ('HH:MM' or ''), onDay ('YYYY-MM-DD' or ''), after / afterMust (a ref or ''),
 *  evRel (''|after|before), evTitle, during (an event name), with (task id or ''),
 *  split ('' | no | 15 | 30), spread ('' | auto | 30 | 60), block ('' | manual | until | task),
 *  blockUntil, blockTime, blockTask, blockNote, effort ('' | light | normal | hard),
 *  habitAfter / habitBefore (a ref), habitAt ('HH:MM')
 */
export function setDetail(t, what, v) {
  v = v == null ? '' : String(v);
  switch (what) {
    case 'prefTod': case 'prefDays': case 'prefDay': {
      t.pref ||= {};
      if (what === 'prefTod') t.pref.tod = v ? toggle(prefTod(t), v) : [];
      else if (what === 'prefDays') t.pref.days = v ? v.split(',').map(Number) : [];
      else t.pref.days = toggle(prefDays(t), +v);
      for (const x of ['tod', 'days']) if (!t.pref[x]?.length) delete t.pref[x];
      if (!Object.keys(t.pref).length) delete t.pref;
      break;
    }
    case 'days': if (v) t.days = v.split(',').map(Number); else delete t.days; break;
    case 'day': { const n = +v, d = t.days || []; t.days = d.includes(n) ? d.filter(x => x !== n) : [...d, n]; if (!t.days.length) delete t.days; break; }
    case 'from': setWin(t, v, t.before); break;
    case 'by': setWin(t, t.after, v); break;
    case 'onDay': if (v) t.onDay = v; else delete t.onDay; break;
    case 'after': case 'afterMust': {
      const must = what === 'afterMust';
      if (v) t.afterRef = { ref: v, must };
      else if (t.afterRef && !!t.afterRef.must === must) delete t.afterRef;
      break;
    }
    case 'evRel': if (v) t.evRel = { when: v, title: t.evRel?.title || eventTitles()[0] || '' }; else delete t.evRel; break;
    case 'evTitle': if (t.evRel) t.evRel.title = v.trim(); break;
    case 'during': { const d = t.duringEv || []; t.duringEv = d.includes(v) ? d.filter(x => x !== v) : [...d, v]; if (!t.duringEv.length) delete t.duringEv; break; }
    case 'with': if (v) t.withTask = v; else delete t.withTask; break;
    case 'split': if (!v) delete t.split; else t.split = v === 'no' ? 'no' : +v; delete t.spread; delete t.perDay; break;
    case 'spread': if (!v) { delete t.spread; delete t.perDay; } else { t.spread = true; delete t.split; if (v === 'auto') delete t.perDay; else t.perDay = +v; } break;
    case 'block': if (!v) delete t.block; else t.block = { kind: v, ...(v === 'until' ? { until: U.addDays(U.todayKey(), 1) } : {}) }; break;
    case 'blockUntil': case 'blockTime': case 'blockTask': case 'blockNote': {
      if (!t.block) break;
      const k = { blockUntil: 'until', blockTime: 'untilTime', blockTask: 'task', blockNote: 'note' }[what];
      if (v) t.block[k] = v; else delete t.block[k];
      if (k === 'untilTime' && v && !t.block.until) t.block.until = U.todayKey();
      break;
    }
    case 'effort': if (v) t.effort = v; else delete t.effort; break;
    case 'habitAfter': case 'habitBefore': case 'habitAt': {
      if (!t.habit) break;
      const k = { habitAfter: 'after', habitBefore: 'before', habitAt: 'at' }[what];
      t.habit[k] = v || undefined;
      break;
    }
    default: return false;
  }
  tasksChanged(); save();
  return true;
}

/** Items the task needs aren't where it happens: do it there instead (a place key), 'take' them along, or 'drop' them. */
export function solveClash(t, v) {
  if (v === 'drop') t.needs = (t.needs || []).filter(id => !itemClash(t).some(th => th.id === id));
  else if (v === 'take') { for (const th of itemClash(t)) { delete th.fixed; th.at = [...new Set([...keptAt(th), 'home'])]; } }
  else { const pl = [{ key: 'home', label: 'Home' }, ...knownPlaces()].find(x => x.key === v) || { key: v, label: placeName(v) }; t.where = { key: pl.key, label: pl.label, ...(pl.address ? { address: pl.address } : {}) }; }
  tasksChanged(); save();
}
