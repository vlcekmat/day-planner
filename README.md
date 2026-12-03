# Day Planner

A phone-first time-blocking planner. It reads today's calendar (via an iOS Shortcut), works out travel
time between events (car with live traffic, public transport, car + public transport via a station,
walking, cycling), then fits your to-do list and three meals around it. When the day changes, tap
**Replan** — it asks what you finished and re-plans the rest of the day from where you are now.

Everything is stored locally on the phone (localStorage). No server, no account.

## Setup on iPhone
1. Open the app URL in Safari once, set your home address.
2. Settings → Calendar → follow the "Plan my day" Shortcut steps, then add the Shortcut to your Home Screen.
   One tap: reads today's events, opens the planner, plans the day.
3. Optional: Settings → Travel → paste a Google Maps Platform key with the **Routes API** enabled
   (restrict it to this site). Without a key, travel times are rough estimates from OpenStreetMap.

## Files
- `js/planner.js` – pure scheduling (meals, tasks, splitting)
- `js/plan.js` – builds a day: events, locations, travel legs, car tracking, questions
- `js/travel.js` – Google Routes API + fallback estimates
- `js/calendar.js` – parses Shortcut output
- `js/app.js` – UI
