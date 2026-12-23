"""Turn a recorded ride of several laps into one clean lap on the mapped roads.

    python tools/route_from_ride.py pinellas-park

Needs data/raw/<id>/ride.json ({"location": [[lat, lon], ...], "distance": [...]}) and osm.json; writes route.json.
GPS wanders by a few metres, so the lap follows the road centre lines from OpenStreetMap wherever they pass close by.
"""
import heapq, json, math, pathlib, sys
import numpy as np
from scipy.spatial import cKDTree

ROOT = pathlib.Path(__file__).resolve().parent.parent
cfg = json.loads((ROOT / f"tools/courses/{sys.argv[1]}.json").read_text(encoding="utf8"))
RAW = ROOT / "data/raw" / cfg["id"]
ride = json.loads((RAW / "ride.json").read_text())
lat0 = (cfg["bbox"][1] + cfg["bbox"][3]) / 2
K = np.array([111320 * math.cos(math.radians(lat0)), 110900])
gps = np.array(ride["location"])[:, ::-1] * K
dist = np.array(ride["distance"], float)

# One lap: from the start line to the first time the ride comes back to it.
start = cfg.get("lapStart")
first = int(np.argmin(np.hypot(*(gps[: len(gps) // 3] - np.array(start) * K).T))) if start else 0
again = np.nonzero((np.hypot(*(gps - gps[first]).T) < 60) & (dist > dist[first] + 1500))[0]
near = again[dist[again] < dist[again[0]] + 200]
last = near[np.argmin(np.hypot(*(gps[near] - gps[first]).T))]
lap = gps[first:last + 1]
step = 10.0
s = np.r_[0, np.cumsum(np.hypot(*np.diff(lap, axis=0).T))]
track = np.column_stack([np.interp(np.arange(0, s[-1], step), s, lap[:, k]) for k in (0, 1)])

# Road graph near the ride, cut into short edges.
pos, edges, tree = {}, {}, cKDTree(gps)
SKIP = {"footway", "path", "steps", "cycleway", "pedestrian", "service", "construction", "proposed", "track"}
names = {}
for e in json.loads((RAW / "osm.json").read_text(encoding="utf8"))["elements"]:
    t = e.get("tags", {})
    if e["type"] != "way" or t.get("highway", "footway") in SKIP:
        continue
    g = [(p["lon"], p["lat"]) for p in e["geometry"]]
    oneway = t.get("oneway") == "yes" or t.get("junction") == "roundabout"
    for a, b in zip(g, g[1:]):
        A, B = np.array(a) * K, np.array(b) * K
        n = max(1, int(np.hypot(*(B - A)) // 12))
        chain = [a] + [tuple((A + (B - A) * i / n) / K) for i in range(1, n)] + [b]
        for p, q in zip(chain, chain[1:]):
            P, Q = np.array(p) * K, np.array(q) * K
            off = tree.query((P + Q) / 2)[0]
            if off > 45:
                continue
            pos[p], pos[q] = P, Q
            w = np.hypot(*(Q - P)) * (1 + (off / 8) ** 2)
            edges.setdefault(p, []).append((q, w))
            if not oneway:
                edges.setdefault(q, []).append((p, w))
            names[p] = names[q] = t.get("name", "")
keys = list(pos)
index = cKDTree(np.array([pos[k] for k in keys]))


def path(a, b):
    best, back, heap = {a: 0}, {}, [(0, a)]
    while heap:
        d, u = heapq.heappop(heap)
        if u == b:
            out = [b]
            while out[-1] != a:
                out.append(back[out[-1]])
            return out[::-1]
        if d > best[u]:
            continue
        for v, w in edges.get(u, []):
            if d + w < best.get(v, 1e18):
                best[v], back[v] = d + w, u
                heapq.heappush(heap, (d + w, v))
    return None


# Pin the lap to the road every 300 m, away from corners, and join the pins along the graph.
turn = np.zeros(len(track))
for i in range(len(track)):
    a, b = track[i] - track[max(i - 6, 0)], track[min(i + 6, len(track) - 1)] - track[i]
    if np.hypot(*a) > 1 and np.hypot(*b) > 1:
        turn[i] = abs(math.atan2(a[0] * b[1] - a[1] * b[0], a @ b))
pins = []
for i in range(0, len(track), 30):
    j = min(range(i, min(i + 20, len(track))), key=lambda q: turn[q])
    pins.append(keys[index.query(track[j])[1]])
pins.append(pins[0])
line = []
for a, b in zip(pins, pins[1:]):
    part = path(a, b) if a != b else [a]
    if part is None:
        raise SystemExit(f"no road between {a} and {b}: check osm.json")
    line += part[:-1] if len(part) > 1 else []
xy = np.array([pos[p] for p in line])
length = np.hypot(*np.diff(np.vstack([xy, xy[:1]]), axis=0).T).sum()
off = cKDTree(xy).query(track)[0]
print(f"lap recorded {s[-1]:.0f} m, on the road {length:.0f} m; GPS to road: median {np.median(off):.1f} m, worst {off.max():.0f} m")
km, seen = 0.0, None
for i, p in enumerate(line):
    if i:
        km += np.hypot(*(xy[i] - xy[i - 1])) / 1000
    if names[p] != seen:
        seen = names[p]
        print(f"  km {km:5.2f}  {seen or '(unnamed)'}")
(RAW / "route.json").write_text(json.dumps({"route": {"track_points": [{"x": p[0], "y": p[1]} for p in line]}}))
