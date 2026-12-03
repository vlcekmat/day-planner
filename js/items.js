// Items (things tasks and events need) and where they're kept. Shared by the web app and the iPhone app.
// Items are found by id (stable), not by position in the list.
import { S, save } from './store.js';
import * as U from './util.js';
import { mealList } from './plan.js';
import { eventTitles, keptAt, knownPlaces, tasksChanged } from './tasks.js';

export const things = () => (S.settings.things ||= []);
export const findThing = id => things().find(x => x.id === id);

/** Add an item (or find one with that name). Returns its id. */
export function addItem(name) {
  const id = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-');
  if (!things().some(x => x.id === id)) things().push({ id, name, usually: false });
  save(); return id;
}
export function renameItem(id, name) { const th = findThing(id); if (th && name.trim()) { th.name = name.trim(); save(); } }

/** What needs the item: open tasks, and events or meals by name. */
export function itemUses(th) {
  const tasks = S.tasks.filter(t => !t.done && t.needs?.includes(th.id));
  const names = eventTitles();
  const evs = Object.entries(S.eventRules || {}).filter(([, r]) => r.bring?.includes(th.id)).map(([k]) => k.replace(/^title:/, ''))
    .map(k => names.find(x => U.norm(x) === k) || k.charAt(0).toUpperCase() + k.slice(1));
  for (const m of mealList()) if (S.settings.meals[m.k]?.needs?.includes(th.id)) evs.push(m.name);
  return { tasks, evs };
}

/** Places an item can be kept at: home, places you go to, and places added for items. */
export const itemPlaceChoices = () => [{ key: 'home', label: 'Home' }, ...knownPlaces(), ...Object.entries(S.itemPlaces || {}).map(([key, label]) => ({ key, label }))]
  .filter((p, j, a) => a.findIndex(x => x.key === p.key) === j);

/** Kept at this place, or not any more (at least one place stays). */
export function toggleItemAt(id, key) {
  const th = findThing(id); if (!th) return;
  const at = keptAt(th);
  th.at = at.includes(key) ? at.filter(x => x !== key) : [...at, key];
  if (!th.at.length) th.at = ['home'];
  if (th.at.length === 1 && th.at[0] === 'home') delete th.at;
  tasksChanged();
}
/** Also kept at a typed place. */
export function addItemPlace(id, address) {
  const th = findThing(id); if (!th || !address.trim()) return;
  const k = 'a:' + U.norm(address); (S.itemPlaces ||= {})[k] = address.split(',')[0].trim();
  th.at = [...new Set([...keptAt(th), k])];
  tasksChanged();
}
/** 'take': you can take it with you; 'stay': it stays where it's kept. */
export function setItemTake(id, v) { const th = findThing(id); if (!th) return; if (v === 'stay') { th.fixed = true; th.usually = false; } else delete th.fixed; tasksChanged(); }
export function setItemUsually(id, on) { const th = findThing(id); if (th) { th.usually = !!on; tasksChanged(); } }

/** Delete an item; tasks and events stop needing it. */
export function deleteItem(id) {
  const i = things().findIndex(x => x.id === id); if (i < 0) return;
  things().splice(i, 1);
  for (const t of S.tasks) if (t.needs) { t.needs = t.needs.filter(n => n !== id); if (!t.needs.length) delete t.needs; }
  for (const r of Object.values(S.eventRules || {})) if (r.bring) r.bring = r.bring.filter(x => x !== id);
  tasksChanged();
}
