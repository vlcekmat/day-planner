// Changing settings and meals. Shared by the web app and the iPhone app. No screen code here.
import { S, save } from './store.js';
import { mealList, placeLabel } from './plan.js';
import { tasksChanged, knownPlaces } from './tasks.js';

/** Set a value by its path, e.g. setPath('settings.home', 'Street 1, Prague'). */
export function setPath(path, val) {
  const parts = path.split('.');
  let o = S;
  for (const p of parts.slice(0, -1)) o = o[p] ||= {};
  o[parts.at(-1)] = val;
}

/** Change a setting; plans for the coming days get redone. */
export function setSetting(path, val) {
  setPath('settings.' + path, val);
  tasksChanged();
}

/** A new meal (a snack by default). Returns its key. */
export function addMeal() {
  const k = 'm' + Date.now().toString(36);
  S.settings.meals[k] = { on: true, name: 'Snack', from: '15:00', at: '15:30', to: '17:00', dur: 15 };
  tasksChanged(); return k;
}

/** Delete a meal. Built-in ones stay as "deleted" so the defaults don't bring them back. Returns its name. */
export function deleteMeal(k) {
  const c = S.settings.meals[k]; if (!c) return '';
  const name = mealList().find(m => m.k === k)?.name || 'Meal';
  if (/^(breakfast|lunch|dinner)$/.test(k)) c.deleted = true; else delete S.settings.meals[k];
  tasksChanged(); return name;
}

/** Remembered answers to "Where is…?" and saved places of events: [{ k, name, sub, own }] (own: name is the event's title or your text). */
export function rememberedPlaces() {
  const all = [...Object.entries(S.places), ...Object.entries(S.placeOptions || {}).filter(([, l]) => l.length)
    .map(([k, l]) => [k, l.length === 1 ? l[0] : { type: 'multi', label: l.map(placeLabel).join(' / ') }])];
  return all.map(([k, p]) => ({ k, name: k.replace(/^title:/, '“') + (k.startsWith('title:') ? '”' : ''),
    sub: p.type === 'multi' ? p.label + ' (asks each day)' : p.type === 'addr' ? p.address : p.type === 'home' ? 'Home' : p.type === 'online' ? 'Online' : 'Same place as before' }));
}
/** Forget a remembered place. */
export function forgetPlace(k) { delete S.places[k]; if (S.placeOptions) delete S.placeOptions[k]; save(); }

/** Where a meal can happen: [{ key, label }] ('' = anywhere) */
export const mealPlaces = () => [{ key: 'home', label: 'Home' }, ...knownPlaces().map(p => ({ key: p.key, label: p.label }))];
/** A meal's place ('' = anywhere), whether it's required, and items it needs. */
export function setMealWhere(k, p) {
  const c = S.settings.meals[k]; if (!c) return;
  if (!p) { delete c.where; delete c.whereMust; }
  else { const pl = mealPlaces().find(x => x.key === p); if (pl) c.where = { key: pl.key, label: pl.label }; }
  tasksChanged(); save();
}
export function setMealMust(k, must) { const c = S.settings.meals[k]; if (!c) return; c.whereMust = !!must; tasksChanged(); save(); }
export function toggleMealNeed(k, id) {
  const c = S.settings.meals[k]; if (!c) return;
  const n = c.needs || [];
  c.needs = n.includes(id) ? n.filter(x => x !== id) : [...n, id];
  if (!c.needs.length) delete c.needs;
  tasksChanged(); save();
}
