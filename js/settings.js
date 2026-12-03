// Changing settings and meals. Shared by the web app and the iPhone app. No screen code here.
import { S, save } from './store.js';
import { mealList } from './plan.js';
import { tasksChanged } from './tasks.js';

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
