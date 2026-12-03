# Day Planner

A phone-first time-blocking planner. It reads your Apple (iCloud) calendar, works out travel
time between events (car with live traffic, public transport, car + public transport via a station,
walking, cycling), then fits your to-do list and three meals around it. When the day changes, tap
**Replan** — it asks what you finished and re-plans the rest of the day from where you are now.

Everything is stored locally on the phone (localStorage). No server, no account.

## Setup on iPhone
1. Open the app URL in Safari → Share → Add to Home Screen. Open it from there and set your home address.
2. Settings → Apple Calendar: deploy the small relay (`relay/worker.js`) as a free Cloudflare Worker,
   paste its address, then paste the "Public Calendar" share link of each iCloud calendar.
   From then on, opening the app syncs today's events and plans the day automatically.
3. Optional: Settings → Travel → paste a Google Maps Platform key with the **Routes API** enabled
   (restrict it to this site). Without a key, travel times are rough estimates from OpenStreetMap.

## Files
- `js/planner.js` – pure scheduling (meals, tasks, splitting)
- `js/plan.js` – builds a day: events, locations, travel legs, car tracking, questions
- `js/travel.js` – Google Routes API + fallback estimates
- `js/icloud.js` – fetches and expands iCloud calendar feeds (recurrence via ical.js)
- `js/calendar.js` – merges events into days, keeps your per-event decisions
- `relay/worker.js` – Cloudflare Worker that forwards only iCloud public calendar feeds
- `js/vendor/ical.min.js` – [ical.js](https://github.com/kewisch/ical.js) (MPL-2.0)
- `js/app.js` – UI

## Releasing
Bump the version in `js/version.js`, `version.json` and the `CACHE` name in `sw.js`, then push and tag
(`git tag vX.Y.Z && git push --tags`). Open apps notice the new `version.json` and offer an update;
Settings → App → "Reload latest version" forces it.
