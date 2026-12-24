"""Join the roads between courses to the course they leave from, for free rides.

    python tools/build_network.py [place ...] [--raw data/raw]      ->  public/courses/<place>/network.json

A place is one course, or st-pete, where tools/join_courses.py has put two together. Roads to other places come from
tools/courses/world.json. No other street is opened, except where a tunnel starts away from the course: then the street in
between, from the OpenStreetMap data that tools/fetch_data.py saved, becomes rideable.
"""
import argparse
import json
from collections import defaultdict
from pathlib import Path

import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

ap = argparse.ArgumentParser()
ap.add_argument("places", nargs="*")
ap.add_argument("--raw", default="data/raw", type=Path)
args = ap.parse_args()
WORLD = json.loads(Path("tools/courses/world.json").read_text(encoding="utf8"))
WIDTH = dict(residential=7.5, unclassified=8, living_street=6.5, tertiary=9, secondary=10, primary=11, trunk=11)
STEP = 6.0            # spacing of the stored points
REACH = 270           # how far from a course streets are looked at


SHORT = {"Northeast": "NE", "Northwest": "NW", "Southeast": "SE", "Southwest": "SW", "Avenue": "Ave", "Street": "St", "Boulevard": "Blvd", "Drive": "Dr", "Road": "Rd", "Highway": "Hwy", "Parkway": "Pkwy", "Place": "Pl", "Court": "Ct", "Lane": "Ln", "Terrace": "Ter", "Circle": "Cir"}


def tidy(name):
    """Street names as they are written on the signs."""
    words = [SHORT.get(w, "MCI" if w == "Mci" else w) for w in name.split()]
    first = {"North": "N", "South": "S", "East": "E", "West": "W"}
    if len(words) > 2:
        words[0], words[-1] = first.get(words[0], words[0]), first.get(words[-1], words[-1])
    return " ".join(words)


def resample(p, step):
    c = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    n = max(2, int(round(c[-1] / step)) + 1)
    s = np.linspace(0, c[-1], n)
    return np.column_stack([np.interp(s, c, p[:, k]) for k in range(p.shape[1])])


def walls(polygons, q):
    """For each point: whether it is inside a building, and how far away the nearest wall is (99 when none is near)."""
    inside, gap = np.zeros(len(q), bool), np.full(len(q), 99.0)
    lo, hi = q.min(0) - 10, q.max(0) + 10
    for p in polygons:
        if (p.max(0) < lo).any() or (p.min(0) > hi).any():
            continue
        own = np.zeros(len(q), bool)
        for u, v in zip(p, np.roll(p, -1, 0)):
            if (u[1] > q[:, 1]).any() or (v[1] > q[:, 1]).any():
                if u[1] != v[1]:
                    own ^= ((u[1] > q[:, 1]) != (v[1] > q[:, 1])) & (q[:, 0] < (v[0] - u[0]) * (q[:, 1] - u[1]) / (v[1] - u[1]) + u[0])
            e = v - u
            t = np.clip(((q - u) @ e) / max(e @ e, 1e-6), 0, 1)
            gap = np.minimum(gap, np.hypot(*(q - u - t[:, None] * e).T))
        inside |= own
    return inside, gap


class Loop:
    """A course, with the junctions on it and the names of its streets."""

    def __init__(self, d, own=()):
        self.id, self.step, self.own = d["id"], d["step"], own
        self.C, self.Y, self.n = np.column_stack([d["x"], d["z"]]), np.array(d["y"]), len(d["x"])
        self.T = np.roll(self.C, -1, 0) - np.roll(self.C, 1, 0)
        self.T /= np.maximum(np.hypot(*self.T.T), 1e-6)[:, None]
        self.tree, self.main, self.names, self.streets = cKDTree(self.C), [], [[] for _ in range(self.n)], []      # main: station, node

    def gap(self, i, j):
        return min(abs(i - j), self.n - abs(i - j)) * self.step


def build(cid):
    out = Path("public/courses") / cid
    joined = json.loads((out / "joined.json").read_text(encoding="utf8")) if (out / "joined.json").exists() else None
    home = "north-loop" if joined else cid                    # whose frame and street map it uses
    d = json.loads((out.parent / home / "course.json").read_text(encoding="utf8"))
    raw = json.loads((args.raw / home / "osm.json").read_text(encoding="utf8"))
    raw = raw["elements"] if isinstance(raw, dict) else raw
    o, (sx, sz), (gw, gh), hw = d["origin"], d["size"], d["terrain"], d["roadHalfWidth"]
    grid = np.fromfile(out / "terrain.bin", dtype="<i2").reshape(gh, gw) / 100
    ground = lambda p: ndimage.map_coordinates(grid, [(p[:, 1] / sz + .5) * (gh - 1), (p[:, 0] / sx + .5) * (gw - 1)], order=1, mode="nearest")
    built = [np.array(b["p"], float).reshape(-1, 2) for b in json.loads((out / "buildings.json").read_text(encoding="utf8"))]
    loops = [Loop(d)] + ([Loop(joined["course"], joined["own"])] if joined else [])
    C, T, Y = (np.concatenate([getattr(q, k) for q in loops]) for k in "CTY")
    tree = cKDTree(C)

    # ------------------------------------------------ streets, cut where they meet each other or the course
    ways = []
    for e in raw:
        t = e.get("tags", {})
        kind = t.get("highway", "")
        if e["type"] != "way" or kind.replace("_link", "") not in WIDTH and kind != "service" or len(e.get("geometry") or []) < 2:
            continue
        p = np.array([((g["lon"] - o["lon"]) * o["mx"], -(g["lat"] - o["lat"]) * o["my"]) for g in e["geometry"]])
        q = resample(p, 4)
        run = np.diff(q, axis=0, prepend=q[:1] - (q[1:2] - q[:1]))
        run /= np.maximum(np.hypot(*run.T), 1e-6)[:, None]
        if t.get("name"):
            for loop in loops:
                far, near = loop.tree.query(q)
                for i in near[(far < hw + 7) & (np.abs((run * loop.T[near]).sum(1)) > .8)]:
                    loop.names[i].append(tidy(t["name"]))
        if kind not in WIDTH or t.get("tunnel") or t.get("bridge") or t.get("access") in ("private", "no") or t.get("area") == "yes":
            continue
        if t.get("oneway") == "yes" and kind in ("primary", "trunk"):
            continue
        ways.append((e["nodes"], p, WIDTH[kind], tidy(t.get("name", ""))))

    use = defaultdict(int)
    for ids, *_ in ways:
        for k, i in enumerate(ids):
            use[i] += 1 if 0 < k < len(ids) - 1 else 2      # ends always count as a junction for now
    P, key = [], {}

    def node(k, p):
        if k not in key:
            key[k] = len(P)
            P.append(np.array(p, float))
        return key[k]

    edges, parting = [], set()    # a, b, width, name, points
    for i, j, *at in joined["own"] if joined else []:         # where the second course leaves the first, and comes back to it
        for station, there in zip((i, j), at):
            k = node(("main", there), C[there])
            loops[0].main.append((there, k))
            loops[1].main.append((station, k))
            parting.add(k)

    def on_course(at):
        """A junction on a course itself; ones within 14 m of each other are the same place."""
        i = int(tree.query(at)[1])
        here = [(q, int(near)) for q in loops for far, near in [q.tree.query(C[i])] if far < 1.5]
        for q, s in here:
            for t, k in q.main:
                if q.gap(s, t) < 14:
                    return k
        k = node(("main", i), C[i])
        for q, s in here:
            q.main.append((s, k))
        return k

    def add(a, b, p, w, name):
        """One street between two of its own junctions: split it again wherever the course cuts through."""
        q = resample(p, 3)
        far, near = tree.query(q)
        ok = (far > hw - 1) & (far < REACH) & (ground(q) > .3)
        run = np.gradient(q, axis=0)
        run /= np.maximum(np.hypot(*run.T), 1e-6)[:, None]
        hug = ndimage.uniform_filter1d(((far < hw + 4.5) & (np.abs((run * T[near]).sum(1)) > .75)).astype(float), 7) > .6
        ok &= ~hug
        i = 0
        while i < len(q):
            if not ok[i]:
                i += 1
                continue
            j = i
            while j + 1 < len(q) and ok[j + 1]:
                j += 1
            piece, ends = q[i:j + 1], []
            for end, inner, own in ((i, 0, a), (j, -1, b)):
                close = far[end] < hw + 6
                whole = end in (0, len(q) - 1)
                if close and not (whole and far[end] > hw + 3):
                    k = on_course(q[end])
                    ends.append((k, P[k]))
                elif whole:
                    ends.append((own, P[own]))
                else:
                    ends.append((None, None))
            if ends[0][0] is not None and ends[1][0] is not None and len(piece) > 3:
                pts = piece[1:-1]
                body = np.vstack([ends[0][1], pts, ends[1][1]])
                if np.hypot(*np.diff(body, axis=0).T).sum() > 24:
                    edges.append([ends[0][0], ends[1][0], w, name, body])
            i = j + 1

    for ids, p, w, name in ways:
        cut = [k for k, i in enumerate(ids) if use[i] > 1]
        for a, b in zip(cut, cut[1:]):
            add(node(ids[a], p[a]), node(ids[b], p[b]), p[a:b + 1], w, name)

    # Where a course crosses itself, both passes share a junction.
    for loop in loops:
        near = loop.tree.query_ball_point(loop.C, 4)
        done = []
        for i in range(loop.n):
            for j in near[i]:
                if j > i and loop.gap(i, j) > 60 and abs(np.dot(loop.T[i], loop.T[j])) < .75 and all(abs(i - a) > 12 or abs(j - b) > 12 for a, b in done):
                    js = [k for k in near[i] if abs(k - j) < 12]
                    j = min(js, key=lambda k: np.hypot(*(loop.C[k] - loop.C[i])))
                    done.append((i, j))
                    k = on_course(loop.C[i])
                    if all(loop.gap(s, j) >= 14 for s, q in loop.main):
                        loop.main.append((j, k))

    # ------------------------------------------------ roads to other places
    portals = []
    for spec in WORLD["roads"].get(cid, []):
        road = np.array(spec["road"], float)
        k = None
        if spec.get("from") != "street":
            k = on_course(road[0])
        else:                                                # leave from the nearest street, splitting it there
            best = min(range(len(edges)), key=lambda q: cKDTree(edges[q][4]).query(road[0])[0])
            a, b, w, name, p = edges[best]
            q = resample(p, 3)
            i = int(np.clip(cKDTree(q).query(road[0])[1], 5, len(q) - 6))
            k = node(("portal", spec["to"]), q[i])
            edges[best] = [a, k, w, name, q[:i + 1]]
            edges.append([k, b, w, name, q[i:]])
        road[0] = P[k]
        end = node(("end", spec["to"]), road[-1])
        q = resample(road, 2)
        for ax in (0, 1):
            keep = q[[0, -1], ax]
            q[:, ax] = ndimage.gaussian_filter1d(q[:, ax], spec.get("ease", 5), mode="nearest")
            q[[0, -1], ax] = keep
        if spec["kind"] == "tunnel":
            q = bend(q, spec["bend"])
            P[end] = q[-1]
        portals.append(dict(edge=len(edges), to=spec["to"], kind=spec["kind"], name=spec["name"], sign=spec["sign"], mouth=spec["mouth"], follow=spec.get("follow", home)))
        edges.append([k, end, spec.get("width", 9), spec["name"], q, spec])
    fixed = {key[("end", s["to"])] for s in WORLD["roads"].get(cid, [])}

    # ------------------------------------------------ keep what leads somewhere
    # A street that newer buildings now stand on is not a street any more.
    alive = {i for i, e in enumerate(edges) if len(e) > 5 or walls(built, resample(e[4], 2))[0].sum() < 3}
    mainset = {k for q in loops for _, k in q.main}
    while True:
        deg = defaultdict(int)
        for e in alive:
            deg[edges[e][0]] += 1
            deg[edges[e][1]] += 1
        dead = [e for e in alive if any(deg[v] == 1 and v not in mainset and v not in fixed for v in edges[e][:2]) or edges[e][0] == edges[e][1]]
        if not dead:
            break
        alive -= set(dead)
    # Free ride links the courses and nothing more: of the streets, only the shortest way from a tunnel to a course stays.
    arms = defaultdict(list)
    for e in alive:
        if len(edges[e]) == 5:
            size = float(np.hypot(*np.diff(edges[e][4], axis=0).T).sum())
            arms[edges[e][0]].append((edges[e][1], e, size))
            arms[edges[e][1]].append((edges[e][0], e, size))
    needed = {e for e in alive if len(edges[e]) > 5}
    for q in portals:
        start = edges[q["edge"]][0]
        far, back, todo = {start: 0.0}, {}, {start}
        while todo:
            v = min(todo, key=far.get)
            todo.remove(v)
            if v in mainset:
                while v != start:
                    v, e = back[v]
                    needed.add(e)
                break
            for u, e, size in arms[v]:
                if far[v] + size < far.get(u, np.inf):
                    far[u], back[u] = far[v] + size, (v, e)
                    todo.add(u)
        else:
            raise SystemExit(f"{cid}: no street leads from the course to {q['name']}")
    alive = sorted(needed)
    # Join streets end to end where nothing else meets them.
    deg = defaultdict(list)
    for e in alive:
        deg[edges[e][0]].append(e)
        deg[edges[e][1]].append(e)
    gone = set()
    for v, es in list(deg.items()):
        if len(es) != 2 or es[0] == es[1] or v in mainset or v in fixed or any(len(edges[e]) > 5 for e in es):
            continue
        a, b = es
        A, B = edges[a], edges[b]
        pa = A[4] if A[1] == v else A[4][::-1]
        pb = B[4] if B[0] == v else B[4][::-1]
        s, t = (A[0] if A[1] == v else A[1]), (B[1] if B[0] == v else B[0])
        if s == t:
            continue
        edges[a] = [s, t, max(A[2], B[2]), A[3] or B[3], np.vstack([pa, pb[1:]])]
        gone.add(b)
        deg[t] = [a if e == b else e for e in deg[t]]
    keep = [e for e in alive if e not in gone]

    # ------------------------------------------------ write it down
    crossings = {k for q in loops for i, k in q.main for j, u in q.main if k == u and i != j}
    used = sorted({v for e in keep for v in edges[e][:2]} | crossings | parting)
    for q in loops:
        q.main = [(i, k) for i, k in sorted(q.main) if k in used]
    nid = {v: i for i, v in enumerate(used)}
    ymain = {k: q.Y[i] for q in loops for i, k in q.main}
    hts = {v: ymain.get(v, float(ground(P[v][None])[0])) for v in used}
    rows = []
    for e in keep:
        a, b, w, name, p = edges[e][:5]
        spec = edges[e][5] if len(edges[e]) > 5 else None
        q = resample(p, 2)
        if spec is None:
            for ax in (0, 1):
                ends = q[[0, -1], ax]
                q[:, ax] = ndimage.gaussian_filter1d(q[:, ax], 3, mode="nearest")
                q[[0, -1], ax] = ends
        t = np.gradient(q, axis=0)
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        if spec is None:                                       # it stays clear of the walls beside it
            w = round(float(np.clip(2 * (walls(built, q)[1].min() - .4), 5, w)), 1)
        side = np.column_stack([-t[:, 1], t[:, 0]]) * w / 2
        high = np.maximum.reduce([ground(q), ground(q + side), ground(q - side)])           # the road lies on the highest ground across it
        y = ndimage.gaussian_filter1d(ndimage.maximum_filter1d(np.maximum(high, .6), 5), 5, mode="nearest") + .04
        s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))])
        if spec:
            y = profile(spec, s, y, hts[a])
        ease = lambda at: np.clip(1 - at / min(40, s[-1] / 2), 0, 1)
        ease2 = lambda at: ease(at) ** 2 * (3 - 2 * ease(at))
        y += (hts[a] - y[0]) * ease2(s)
        if not spec:
            y += (hts[b] - y[-1]) * ease2(s[-1] - s)
        else:
            hts[b] = y[-1]
        step = 1 if spec else int(round(STEP / 2))
        pick = np.unique(np.r_[np.arange(0, len(q), step), len(q) - 1])
        rows.append(dict(a=nid[a], b=nid[b], w=w, name=name, p=np.round(np.column_stack([q, y])[pick], 2).ravel().tolist()))
    order = {e: i for i, e in enumerate(keep)}
    for q in portals:
        q["edge"] = order[q["edge"]]
    for q in loops:                                           # the courses' own street names
        last = None
        for i in range(0, q.n, 5):
            near_ = [x for j in range(i - 6, i + 11) for x in q.names[j % q.n]]
            top = max(sorted(set(near_)), key=near_.count) if near_ else (last or "")
            if top != last:
                q.streets.append([i, top])
                last = top
    laps = [dict(id=q.id, main=[[i, nid[k]] for i, k in q.main], own=[w[:2] for w in q.own], streets=q.streets) for q in loops]
    data = dict(nodes=[[*np.round(P[v], 2).tolist(), round(float(hts[v]), 2)] for v in used], loops=laps, edges=rows, portals=portals)
    (out / "network.json").write_text(json.dumps(data, separators=(",", ":")), encoding="utf8")
    km = sum(np.hypot(*np.diff(edges[e][4], axis=0).T).sum() for e in keep) / 1000
    print(f"{cid}: {len(keep)} streets, {km:.1f} km of streets and links, {len(used) - len(fixed)} junctions, {len(portals)} roads to other places, {(out / 'network.json').stat().st_size / 1024:.0f} kB")


def profile(spec, s, y, start):
    """Height along a road to another course: a tunnel dives under the ground, a bridge climbs clear of the water."""
    m = spec["mouth"]
    if spec["kind"] == "tunnel":
        slope, ease, cut, deep = .065, 20, 2.8, 9.5            # an open cut leads down to the mouth, then on until the roof is well under the ground
        begin = max(8, m - cut / slope - ease / 2)
        g0 = float(np.interp(begin, s, y))
        way = np.clip(s - begin, 0, None)
        total = deep / slope + ease
        fall = np.where(way < ease, way ** 2 / (2 * ease), way - ease / 2)
        fall = np.where(way > total - ease, deep / slope - np.clip(total - way, 0, None) ** 2 / (2 * ease), fall)
        t = np.clip(s / begin, 0, 1)
        return np.where(s < begin, start + (g0 - start) * t * t * (3 - 2 * t), g0) - slope * fall
    land = np.maximum(ndimage.gaussian_filter1d(y, 10, mode="nearest"), 1.2)
    t = np.clip((s - m) / spec.get("rise", 150), 0, 1)
    t = t * t * (3 - 2 * t)
    y = land * (1 - t) + spec["deck"] * t
    for at, high, half in spec.get("humps", []):               # the taller spans boats pass under
        u = np.clip(1 - np.abs(s - at) / half, 0, 1)
        y = y + high * u * u * (3 - 2 * u)
    return y


def bend(p, side):
    """Turn a tunnel through 30 degrees once it is inside, so that nobody can see from one end to the other."""
    t = p[-1] - p[-2]
    a = np.arctan2(t[1], t[0])
    at, out = p[-1], [p]
    for k in range(48 + 20):
        a += side * np.radians(30) / 48 if k < 48 else 0
        at = at + 2 * np.array([np.cos(a), np.sin(a)])
        out.append(at[None])
    return np.vstack(out)


for place in args.places or WORLD["roads"]:
    build(place)
