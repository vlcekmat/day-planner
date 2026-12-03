// Calendar relay for Day Planner. Only forwards iCloud "Public Calendar" feeds.
const ALLOWED_ORIGIN = 'https://vlcekmat.github.io';

export default {
  async fetch(req) {
    const cors = { 'Access-Control-Allow-Origin': ALLOWED_ORIGIN, 'Vary': 'Origin' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: { ...cors, 'Access-Control-Allow-Methods': 'GET' } });
    let target;
    try { target = new URL(new URL(req.url).searchParams.get('url').replace(/^webcal:/i, 'https:')); }
    catch { return new Response('Missing or bad ?url=', { status: 400, headers: cors }); }
    if (target.protocol !== 'https:' || !/^p\d+-caldav\.icloud\.com$/.test(target.hostname) || !target.pathname.startsWith('/published/')) {
      return new Response('Only iCloud public calendar links are allowed', { status: 403, headers: cors });
    }
    const r = await fetch(target, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (DayPlanner relay)' } });
    return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' } });
  },
};
