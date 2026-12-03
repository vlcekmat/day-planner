#!/usr/bin/env python3
"""
Pack the PID (Prague public transport) timetable into a small file the app can route on.

Input: the GTFS feed from https://data.pid.cz/PID_GTFS.zip (open data, CC BY 4.0, "Data: PID / ROPID").
Output: gzipped JSON with only the days the planner needs:
  days:     ["2026-12-03", ...]       service days covered (the first is yesterday: night trips run past midnight)
  stops:    [[name, lat*1e5, lon*1e5], ...]
  routes:   [[short name, type, color], ...]   type: 0 tram, 1 metro, 2 train, 3 bus, 4 ferry, 7 funicular, 11 trolleybus
  patterns: [[route, [stop, ...], [trip, ...]], ...]
            trip = [days bitmask, headsign, departure at first stop (min after midnight), minutes to each next stop...]
  walks:    [[stop, [other stop, minutes, other stop, minutes, ...]], ...]   short walks between nearby stops
Only standard library: it runs as a nightly GitHub Action.

usage: pack.py PID_GTFS.zip out.json.gz [days=8]
"""
import csv, gzip, io, json, math, sys, zipfile
from collections import defaultdict
from datetime import date, timedelta

WALK_M = 400          # walking connections between stops up to this far apart (straight line)
WALK_SPEED = 75       # metres per minute, with detours (about 4.5 km/h)

def read(z, name):
    with z.open(name) as f:
        yield from csv.DictReader(io.TextIOWrapper(f, 'utf-8-sig'))

def hms(t):
    h, m, s = map(int, t.split(':'))
    return h * 60 + m + (1 if s >= 30 else 0)

def main(src, out, ndays=8):
    z = zipfile.ZipFile(src)
    first = date.today() - timedelta(days=1)
    days = [first + timedelta(days=i) for i in range(ndays + 1)]
    ymd = [d.strftime('%Y%m%d') for d in days]

    # which service runs on which of our days (bitmask)
    svc = defaultdict(int)
    for c in read(z, 'calendar.txt'):
        for i, d in enumerate(days):
            if c['start_date'] <= ymd[i] <= c['end_date'] and c[d.strftime('%A').lower()] == '1':
                svc[c['service_id']] |= 1 << i
    for c in read(z, 'calendar_dates.txt'):
        if c['date'] in ymd:
            i = ymd.index(c['date'])
            if c['exception_type'] == '1': svc[c['service_id']] |= 1 << i
            else: svc[c['service_id']] &= ~(1 << i)

    routes, route_ix = [], {}
    for r in read(z, 'routes.txt'):
        route_ix[r['route_id']] = len(routes)
        routes.append([r['route_short_name'], int(r['route_type']), r['route_color'] or ''])

    trips = {}
    for t in read(z, 'trips.txt'):
        mask = svc.get(t['service_id'], 0)
        if mask: trips[t['trip_id']] = (route_ix[t['route_id']], mask, t['trip_headsign'])

    # stop times of the trips we keep (passengers only: skip non-public runs to and from depots)
    times = defaultdict(list)
    for st in read(z, 'stop_times.txt'):
        tid = st['trip_id']
        if tid not in trips or st.get('trip_operation_type', '1') not in ('', '1'): continue
        if st['pickup_type'] == '1' and st['drop_off_type'] == '1': continue
        times[tid].append((int(st['stop_sequence']), st['stop_id'], hms(st['departure_time'] or st['arrival_time'])))

    stops_raw = {s['stop_id']: s for s in read(z, 'stops.txt')}
    stop_ix, stops = {}, []
    def stop(sid):
        if sid not in stop_ix:
            s = stops_raw[sid]
            stop_ix[sid] = len(stops)
            stops.append([s['stop_name'], round(float(s['stop_lat']) * 1e5), round(float(s['stop_lon']) * 1e5)])
        return stop_ix[sid]

    patterns = {}
    for tid, seq in times.items():
        if len(seq) < 2: continue
        seq.sort()
        r, mask, head = trips[tid]
        key = (r, tuple(sid for _, sid, _ in seq))
        mins = [m for _, _, m in seq]
        trip = [mask, head, mins[0]] + [max(0, b - a) for a, b in zip(mins, mins[1:])]
        patterns.setdefault(key, []).append(trip)
    out_patterns = []
    for (r, sids), tl in patterns.items():
        tl.sort(key=lambda t: t[2])
        out_patterns.append([r, [stop(s) for s in sids], tl])

    # short walks between nearby stops (grid lookup)
    cell = lambda lat, lon: (int(lat * 250), int(lon * 160))   # ~450 m cells
    grid = defaultdict(list)
    pos = [(s[1] / 1e5, s[2] / 1e5) for s in stops]
    for i, (la, lo) in enumerate(pos): grid[cell(la, lo)].append(i)
    walks = []
    for i, (la, lo) in enumerate(pos):
        ci, cj = cell(la, lo); near = []
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                for j in grid.get((ci + di, cj + dj), ()):
                    if j == i: continue
                    d = dist(la, lo, *pos[j])
                    if d <= WALK_M: near += [j, max(1, round(d * 1.25 / WALK_SPEED))]
        if near: walks.append([i, near])

    data = {'source': 'PID (ROPID), CC BY 4.0', 'days': [d.isoformat() for d in days], 'stops': stops, 'routes': routes,
            'patterns': out_patterns, 'walks': walks}
    raw = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
    with gzip.open(out, 'wb', 9) as f: f.write(raw)
    print(f'{len(stops)} stops, {len(out_patterns)} patterns, {sum(len(p[2]) for p in out_patterns)} trips; '
          f'{len(raw) / 1e6:.1f} MB raw, {len(gzip.compress(raw, 9)) / 1e6:.2f} MB packed')

def dist(a, b, c, d):
    x = math.radians(d - b) * math.cos(math.radians((a + c) / 2)); y = math.radians(c - a)
    return 6371000 * math.hypot(x, y)

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 8)
