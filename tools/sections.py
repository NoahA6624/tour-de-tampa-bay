"""Hand-noted detail, one file per stretch of road: tools/sections/<course>/<name>.json. The format is in docs/SECTIONS.md."""
import json, math, pathlib
import numpy as np
from scipy.spatial import cKDTree

LOOK = ("plants", "hedges", "paint", "welcome", "gables", "pitched", "strip", "poleSigns", "places", "fences", "surfaces", "lights", "clear", "mangroves", "rename")
KIND = dict(oak=0, coco=1, coconut=1, fan=2, washingtonia=2, royal=3, date=4, pine=5, mangrove=6, leafy=7, norfolk=8, sabal=9, palmetto=10, dead=11, mossy=12, thicket=13, queen=14, crape=15)
SIZE = dict(oak=5, coco=2.6, coconut=2.6, fan=1.7, washingtonia=1.7, royal=2.8, date=3, pine=3.2, mangrove=3, leafy=3.4, norfolk=2.5, sabal=2.1, palmetto=1.4, dead=2.5, mossy=6.5, thicket=1.6, queen=2.7, crape=2.2)
FENCE_GAP = dict(wall=5, vinyl=2.4, iron=2.4, guard=3.8, hedge=2.1, screen=2.1)


def grassy(ground):
    """Plain ground is a lawn when its colour is green, and paving, sand or clay when it is not."""
    if ground["t"] != "plain":
        return False
    r, g, b = [int(ground["c"][i:i + 2], 16) for i in (0, 2, 4)]
    return min(g - r, g - b) > 4                            # near-white slabs lean green by a hair


def load(root, cid):
    return [json.loads(f.read_text(encoding="utf8")) | {"_name": f.stem} for f in sorted((root / "tools/sections" / cid).glob("*.json"))]


def borrow(root, cid, source):
    """Sections written for another course, moved here for the streets both use."""
    here, there = [json.loads((root / f"public/courses/{c}/course.json").read_text(encoding="utf8")) for c in (cid, source)]
    o, w = here["origin"], there["origin"]
    move = lambda x, z: ((w["lon"] + x / w["mx"] - o["lon"]) * o["mx"], (o["lat"] - w["lat"] + z / w["my"]) * o["my"])
    C, S = np.column_stack([here["x"], here["z"]]), np.column_stack(move(np.array(there["x"]), np.array(there["z"])))
    tree, away = cKDTree(C), cKDTree(S).query(C)[0]
    shared, km = away < 15, lambda i: round(float(i * here["step"]) / 1000, 3)
    to_here = tree.query(S)                                 # for each point of the other course, the nearest one of this
    TC, TS = np.gradient(C, axis=0), np.gradient(S, axis=0)

    def near(p):
        d, i = tree.query(p)
        return shared[i] and d < 260

    def spot(at_km):
        """This course's km and direction (1 or -1) for a km of the other course, or None off the shared streets."""
        i = min(int(at_km * 1000 / there["step"]), len(S) - 1)
        d, j = to_here[0][i], to_here[1][i]
        return (km(j), 1 if TC[j] @ TS[i] > 0 else -1) if d < 15 else None

    def span(a, b):
        """The stretches of this course that a km range of the other one covers."""
        js = np.unique([to_here[1][i] for i in range(int(a * 1000 / there["step"]), min(int(b * 1000 / there["step"]), len(S) - 1) + 1) if to_here[0][i] < 15])
        runs = np.split(js, np.flatnonzero(np.diff(js) > 12) + 1) if len(js) else []
        return [(km(r[0]), km(r[-1])) for r in runs if len(r) * here["step"] > 25]           # not where it only crosses

    def flat(p):
        q = np.array(p, float).reshape(-1, 2)
        return np.round(np.column_stack(move(q[:, 0], q[:, 1])), 1)

    out = []
    for s in load(root, source):
        n = {"_name": f"{source}/{s['_name']}"}
        for key in ("homes", "flats", "build", "signs", "props", "rows", "grounds", "lines", "trees", "cut"):
            for q in s.get(key, []):
                if key in ("trees", "cut"):
                    k = 1 if key == "trees" else 0
                    p = flat(q[k:k + 2])[0]
                    new = [*q[:k], *p.tolist(), *q[k + 2:]]
                else:
                    f = "at" if "at" in q else "row" if "row" in q else "p"
                    pts = flat(q[f])
                    p = pts.mean(0)
                    new = q | {f: pts[0].tolist() if f == "at" else pts.tolist() if f == "row" else pts.ravel().tolist()}
                if near(p):
                    n.setdefault(key, []).append(new)
        for at_km, side, what in s.get("paint", []):
            if q := spot(at_km):
                n.setdefault("paint", []).append([q[0], side * q[1], what])
        for name, kind, at_km, off in s.get("places", []):
            if q := spot(at_km):
                n.setdefault("places", []).append([name, kind, q[0], off * q[1]])
        for key in ("lights", "plants", "surfaces"):
            for a, b, *rest in s.get(key, []):
                n.setdefault(key, []).extend([*r, *rest] for r in span(a, b))
        for q in s.get("rename", []):
            if len(q) < 3:
                n.setdefault("rename", []).append(q)
            elif r := spot(q[2]):
                n.setdefault("rename", []).append([*q[:2], r[0]])
        out.append(n)
    return out


def merge_look(look, sections):
    for s in sections:
        for k in LOOK:
            if k in s:                                      # the first match counts for street lights, so a section goes ahead of the course
                look[k] = s[k] + look.get(k, []) if k == "lights" else look.get(k, []) + s[k]


class Placer:
    """Applies what the sections say, once the map's own buildings have been worked out."""

    def __init__(self, sections, buildings, polys, roads, C, hw, height):
        self.sections, self.b, self.polys, self.hw, self.height = sections, buildings, polys, hw, height
        self.course, self.new, self.warn = cKDTree(C), [], []
        for s in sections:
            for q in s.get("build", []):
                self.add(q, s["_name"])
        self.mid = np.array([p.mean(0) for p in polys])
        self.near = cKDTree(self.mid)
        self.low, self.high = np.array([p.min(0) for p in polys]), np.array([p.max(0) for p in polys])
        self.drives = []
        lines = [(np.array(r["p"]).reshape(-1, 3)[:, :2], r["w"] / 2) for r in roads] + [(C, hw)]
        lines = [(self.dense(q), w) for q, w in lines]
        self.road = np.vstack([q for q, _ in lines])
        self.half = np.concatenate([np.full(len(q), w) for q, w in lines])
        self.road_tree, self.trees = cKDTree(self.road), []

    @staticmethod
    def dense(q, gap=2.0):
        """The same line with a point at least every two metres, so distances to it are true."""
        out = [q[:1]]
        for a, z in zip(q, q[1:]):
            m = max(1, math.ceil(np.hypot(*(z - a)) / gap))
            out.append(a + (z - a) * np.arange(1, m + 1)[:, None] / m)
        return np.vstack(out)

    def off_street(self, p, margin, verge, reach=5):
        """The nearest spot to p that is off every carriageway and `verge` metres from the course's kerb, or None if there is none within reach."""
        p = np.array(p, float)
        for r in np.arange(0, reach + .1, .4):
            for a in np.arange(0, 2 * math.pi, math.pi / 8) if r else (0,):
                q = p + r * np.array([math.cos(a), math.sin(a)])
                near = self.road_tree.query_ball_point(q, 12)
                if self.course.query(q)[0] > self.hw + verge and all(np.hypot(*(self.road[i] - q)) > self.half[i] + margin for i in near):
                    return q
        return None

    def add(self, q, name):
        """A building the map does not have: a rectangle, `axis` being the compass direction of its long side."""
        a, (L, W) = math.radians(q["axis"]), q["size"]
        u, m = np.array([math.sin(a), -math.cos(a)]), np.array(q["at"], float)
        v = np.array([-u[1], u[0]])
        p = np.array([m + u * L / 2 * i + v * W / 2 * j for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        edge = np.vstack([p[i] + (p[(i + 1) % 4] - p[i]) * f for i in range(4) for f in np.linspace(0, 1, 20)])
        if self.course.query(edge)[0].min() < self.hw + 4:
            self.warn.append(f"{name}: new building at {q['at']} is too close to the course, left out")
            return
        self.b.append(dict(h=q.get("floors", 1) * 3.35 + .3, y=round(min(float(self.height(*c)) for c in p), 2), s=q.get("style", "mid"), p=np.round(p, 1).ravel().tolist(), c=q["wall"], k=q["roof"], r=dict(hip="h", gable="g", flat="f")[q.get("roofShape", "flat")]))
        self.polys.append(p)
        self.new.append((m, u, v, L / 2, W / 2))

    def inside_new(self, t, margin):
        """Which of these points stand in, or within `margin` of, a building added by a section."""
        hit = np.zeros(len(t), bool)
        for m, u, v, a, b in self.new:
            hit |= (np.abs((t - m) @ u) < a + margin) & (np.abs((t - m) @ v) < b + margin)
        return hit

    def indoors(self, q):
        q = np.array(q[:2], float)
        for k in np.flatnonzero(((self.low < q) & (self.high > q)).all(1)):
            a, b = self.polys[k], np.roll(self.polys[k], -1, 0)
            up = (a[:, 1] > q[1]) != (b[:, 1] > q[1])
            if self.b[k]["s"] != "drop" and (q[0] < a[up, 0] + (q[1] - a[up, 1]) * (b[up, 0] - a[up, 0]) / (b[up, 1] - a[up, 1])).sum() % 2:
                return True
        return False

    def on_drive(self, t, margin=.4):
        """Which of these points stand on the drive of a home."""
        hit = np.zeros(len(t), bool)
        for start, n, L, half in self.drives:
            w = t - start
            hit |= (w @ n > -.5) & (w @ n < L) & (np.abs(w @ [n[1], -n[0]]) < half + margin)
        return hit

    def clear_of_streets(self, c):
        d, i = self.road_tree.query(c)
        return d > self.half[i] + .3

    def beside_drive(self, t):
        """The same spot, or the nearest one beside the drive it stands on."""
        q = np.array(t[:2], float)
        for start, n, L, half in self.drives:
            w, r = q - start, np.array([n[1], -n[0]])
            if -.5 < w @ n < L and abs(w @ r) < half + .4:
                spots = [q + r * (e * (half + .9) - w @ r) for e in ((1, -1) if w @ r > 0 else (-1, 1))]
                return next((c for c in spots if not self.indoors(c) and not self.on_drive(c[None])[0] and self.clear_of_streets(c)), None)
        return q

    def cuts(self, roads):
        """Where drives on the map run through a building newer than the map: [road, first point, last point]."""
        out = []
        for n, r in enumerate(roads):
            inside = np.flatnonzero(self.inside_new(np.array(r["p"]).reshape(-1, 3)[:, :2], r["w"] / 2)) if self.new else []
            for run in np.split(inside, np.flatnonzero(np.diff(inside) > 1) + 1) if len(inside) else []:
                out.append([n, int(run[0]), int(run[-1])])
                if r["w"] > 5:
                    m = r["p"][run[0] * 3:run[0] * 3 + 2]
                    print(f"  ! a new building stands on the street at {m}")
        return out

    def find(self, at, name):
        d, k = self.near.query(at)
        if d > 7:
            self.warn.append(f"{name}: no building at {at}, nearest is {d:.0f} m away")
            return None
        return int(k)

    def median(self, p):
        """The middle of the strip between two passes of the course running side by side, if p is beside one wide enough for a trunk."""
        C, n = self.course.data, len(self.course.data)
        d = np.hypot(*(C - np.array(p)).T)
        i = int(d.argmin())
        away = np.minimum(np.abs(np.arange(n) - i), n - np.abs(np.arange(n) - i)) > 40
        j = int(np.where(away, np.hypot(*(C - C[i]).T), 1e9).argmin())
        gap = np.hypot(*(C[i] - C[j]))
        ti, tj = C[(i + 1) % n] - C[i - 1], C[(j + 1) % n] - C[j - 1]
        side_by_side = abs(ti @ tj) > .9 * np.hypot(*ti) * np.hypot(*tj)
        mid = (C[i] + C[j]) / 2
        near_side = (np.array(p) - C[i]) @ (mid - C[i]) > -1 and np.hypot(*(mid - p)) < 6.5
        return mid if near_side and side_by_side and 2 * self.hw + 1.4 < gap < 2 * self.hw + 9 and self.course.query(mid)[0] > self.hw + .6 else None

    def paving(self, p, up, cell=2.5):
        """Triangles, as x, y, z in turn, that lay an outline over the ground."""
        out = []
        for i in range(int(p[:, 0].min() // cell), int(p[:, 0].max() // cell) + 1):
            for j in range(int(p[:, 1].min() // cell), int(p[:, 1].max() // cell) + 1):
                part = p.tolist()
                for axis, edge, sign in ((0, i * cell, 1), (0, (i + 1) * cell, -1), (1, j * cell, 1), (1, (j + 1) * cell, -1)):
                    cut = []
                    for a, b in zip(part, part[1:] + part[:1]):
                        da, db = (a[axis] - edge) * sign, (b[axis] - edge) * sign
                        if da >= 0:
                            cut.append(a)
                        if da * db < 0:
                            cut.append([a[k] + (b[k] - a[k]) * da / (da - db) for k in (0, 1)])
                    part = cut
                for a, b in zip(part[1:], part[2:]):
                    if abs((a[0] - part[0][0]) * (b[1] - part[0][1]) - (a[1] - part[0][1]) * (b[0] - part[0][0])) > 1e-4:
                        tri = (part[0], b, a) if (a[0] - part[0][0]) * (b[1] - part[0][1]) > (a[1] - part[0][1]) * (b[0] - part[0][0]) else (part[0], a, b)
                        out += [round(float(v), 2) for q in tri for v in (q[0], self.height(*q) + up, q[1])]
        return out

    def y(self, p):
        return round(float(self.height(*p)), 2)

    def face(self, k, spec, to=None):
        """Unit vector from the house to its street, square to one of its walls."""
        m, p = self.mid[k], self.polys[k]
        if "face" in spec:
            a = math.radians(spec["face"])
            want = np.array([math.sin(a), -math.cos(a)])
        else:
            want = (np.array(to) if to is not None else self.road[self.road_tree.query(m)[1]]) - m
        want = want / max(np.hypot(*want), .01)
        e = np.roll(p, -1, 0) - p
        n, L = np.column_stack([e[:, 1], -e[:, 0]]), np.hypot(*e.T)
        n = n / np.maximum(L, .01)[:, None]
        ok = L > 1.5
        j = np.argmax(np.where(ok, n @ want, -9))
        return n[j]

    def drive(self, start, n):
        """Distance to the kerb and ground heights on the way."""
        for t in np.arange(1.5, 32, .5):
            q = start + n * t
            d, i = self.road_tree.query(q)
            if d < self.half[i] + .4:
                L = round(t, 1)
                return L, [self.y(start + n * L * f) for f in (0, .25, .5, .75, 1)]
        return None, None

    def home(self, spec, name):
        k = self.find(spec["at"], name)
        if k is None:
            return
        b, p, m = self.b[k], self.polys[k], self.mid[k]
        n = self.face(k, spec)
        r = np.array([n[1], -n[0]])                        # to the right as seen from the street
        u, v = p @ r, p @ n
        s = {"l": -1, "r": 1}[spec.get("side", "r")]
        doors = [float(w) for w in spec.get("garage", [4.9])]
        b.update(s="house", r="g" if spec.get("roofShape") == "gable" else "h", c=spec["wall"])
        b.pop("f", None), b.pop("a", None)
        if "roof" in spec:
            b["k"] = spec["roof"]
        two = spec.get("floors", 1) == 2
        b["h"] = 7.5 if two else 5
        e = dict(q="home", d=[round(float(n[0]), 3), round(float(n[1]), 3)], s=s, g=doors)
        for a, z in dict(gc="garageColor", t="trim", dc="door", en="porch", dk="driveColor").items():
            if z in spec:
                e[a] = spec[z]
        e.update({q: 1 for q, z in dict(gb="gable", aw="archWindow", pv="pavers", mb="mailbox").items() if spec.get(z)})
        if two:
            e["floors"] = 2
        W = sum(doors) + .5 * max(0, len(doors) - 1)
        gu = (u.max() - .55 - W / 2) if s > 0 else (u.min() + .55 + W / 2)
        if doors:
            q = np.array([m @ r, m @ n])
            hit = [vv for a, z in zip(range(len(p)), np.roll(np.arange(len(p)), -1)) if min(u[a], u[z]) - .1 <= gu <= max(u[a], u[z]) + .1 for vv in [max(v[a], v[z])]]
            start = r * gu + n * (max(hit) if hit else v.max())
            e["dl"], e["dy"] = self.drive(start, n)
            if not e["dl"]:
                e.pop("dl"), e.pop("dy"), e.pop("mb", None)
            else:
                self.drives.append((start, n, e["dl"], W / 2 + .15))
        b["e"] = e
        self.yard(spec.get("yard", []), k, n, r, u, v, s, gu, W, name)

    def yard(self, names, k, n, r, u, v, s, gu, W, name):
        """Plants in the front garden, spread over the side away from the drive."""
        if not names:
            return
        lo, hi = (u.min() - .5, gu - W / 2 - 1.4) if s > 0 else (gu + W / 2 + 1.4, u.max() + .5)
        big = {"oak", "mossy", "leafy", "date", "royal", "coco", "coconut"}
        want = [(q.rstrip("0123456789"), int(q[len(q.rstrip("0123456789")):] or 1)) for q in names]
        flat = [q for q, c in want for _ in range(c) if q in KIND]
        for i, q in enumerate(flat):
            a = lo + (hi - lo) * (i + .5) / len(flat)
            out = 6.5 if q in big else 2.6 + (i % 2) * 1.2
            for f in (out, out - 1.5, out - 3, 1.8):
                c = r * a + n * (v.max() + f)
                d, j = self.road_tree.query(c)
                if d > self.half[j] + 2.6 and self.course.query(c)[0] > self.hw + 4:
                    self.trees.append((c[0], c[1], SIZE[q] * (.86 + .28 * ((i * 7 + k) % 5) / 4), KIND[q]))
                    break
        for q, c in want:
            if q == "hedge":
                a, z = r * lo + n * (v.max() + 1), r * hi + n * (v.max() + 1)
                self.lines.append(dict(k="hedge", p=[a.tolist(), z.tolist()]))
            elif q == "flowers":
                c = r * (lo + (hi - lo) * .3) + n * (v.max() + 2.2)
                self.props.append(dict(k="flowers", x=c[0], z=c[1], s=1.2))
            elif q not in KIND:
                self.warn.append(f"{name}: unknown yard plant {q}")

    def row(self, spec, name):
        """A terrace: every unit whose middle lies on the line from the first to the last."""
        a, z = np.array(spec["row"][0], float), np.array(spec["row"][1], float)
        L = np.hypot(*(z - a))
        w = (z - a) / max(L, .01)
        q = self.mid - a
        t, off = q @ w, np.abs(q @ np.array([-w[1], w[0]]))
        ks = [int(k) for k in np.nonzero((t > -3) & (t < L + 3) & (off < 4))[0]]
        ks.sort(key=lambda k: t[k])
        if not ks:
            self.warn.append(f"{name}: no terrace at {spec['row']}")
            return
        n = self.face(ks[len(ks) // 2], spec)
        r = np.array([n[1], -n[0]])
        ks.sort(key=lambda k: self.mid[k] @ r)
        first = 1 if spec.get("start", "in") == "in" else -1
        for i, k in enumerate(ks):
            b, p = self.b[k], self.polys[k]
            u, v = p @ r, p @ n
            s = first if i % 2 == 0 else -first
            b.update(s="house", r="g", c=spec["wall"], h=8)
            b.pop("f", None), b.pop("a", None)
            if "roof" in spec:
                b["k"] = spec["roof"]
            e = dict(q="town", d=[round(float(n[0]), 3), round(float(n[1]), 3)], s=s)
            for c, x in dict(gc="garageColor", t="trim", dc="door").items():
                if x in spec:
                    e[c] = spec[x]
            if s > 0 and i + 1 < len(ks):
                e["gb"] = 1
            start = r * (self.mid[k] @ r + s * (u.max() - u.min()) / 4) + n * (v.max() + 1.1)
            L_, y_ = self.drive(start, n)
            if L_:
                self.drives.append((start, n, L_, 2.4))
                e.update(dl=L_, dy=y_)
            b["e"] = e
            if spec.get("plants") and s < 0 and i + 1 < len(ks):
                for j, q_ in enumerate(spec["plants"]):
                    c = r * (u.max() + (j - (len(spec["plants"]) - 1) / 2) * 2.2) + n * (v.max() + 3 + (j % 2))
                    d, g = self.road_tree.query(c)
                    if d > self.half[g] + 2 and self.course.query(c)[0] > self.hw + 4:
                        self.trees.append((c[0], c[1], SIZE[q_] * .85, KIND[q_]))

    def flats(self, spec, name):
        k = self.find(spec["at"], name)
        if k is None:
            return
        b, fl = self.b[k], spec.get("floors", 3)
        b.update(s="mid", c=spec["wall"], h=round(fl * 3.35 + .3, 2), r=dict(hip="h", gable="g", flat="f")[spec.get("roofShape", "hip")])
        b.pop("f", None), b.pop("a", None)
        if "roof" in spec:
            b["k"] = spec["roof"]
        e = dict(q="flats", d=[0, 1])
        if "base" in spec:
            e["b"] = spec["base"]
        if "rail" in spec:
            e["rl"] = spec["rail"]
        b["e"] = e

    def run(self):
        self.signs, self.grounds, self.lines, self.props, clear = [], [], [], [], []
        for s in self.sections:
            for key, act in dict(homes=self.home, rows=self.row, flats=self.flats).items():
                for spec in s.get(key, []):
                    act(spec, s["_name"])
            for q in s.get("signs", []):
                kind = q.get("kind", "entrance")
                spot = np.array(q["at"], float) if kind == "wall" else self.off_street(q["at"], .3, dict(street=1.5, traffic=1.5).get(kind, 4.3))
                if spot is None:
                    self.warn.append(f"sign {q['text']} at {q['at']} stands in a street, left out")
                    continue
                x, z = spot
                o = dict(t=q["text"], b=q["board"], f=q["letters"], k=dict(wall=0, pole=1, low=2, entrance=3, street=4, traffic=5)[q.get("kind", "entrance")], x=round(x, 1), y=round(q.get("up", 0) + self.y((x, z)), 2), z=round(z, 1), a=round(math.radians(180 - q["face"]), 3), w=q["w"], h=q["h"])
                o.update({a: q[b] for a, b in dict(u="under", m="masonry", q="cap").items() if b in q})
                self.signs.append(o)
            for q in s.get("grounds", []):
                p = np.array(q["p"], float).reshape(-1, 2)
                if self.course.query(p)[0].min() < self.hw + 3.1:
                    self.warn.append(f"{q['kind']} ground at {p[0].tolist()} is too close to the course, left out")
                    continue
                y = max(self.y(v) for v in p)
                if q["kind"] == "lot":                      # paving follows the ground in small tiles
                    self.grounds.append(dict(t="lot", c=q["color"], p=np.round(p, 2).ravel().tolist(), y=round(y, 2), m=self.paving(p, .06 + q.get("up", 0))))
                    continue
                if q["kind"] == "pond":                     # the elevation survey shows the water's own level inside the banks
                    c = p.mean(0)
                    y = float(np.median([self.y(c + (v - c) * f) for v in p for f in (0, .3, .55, .75)])) + .1
                g = dict(t=q["kind"], p=np.round(p, 1).ravel().tolist(), y=round(y + q.get("up", 0), 2))
                self.grounds.append(g | ({"c": q["color"]} if "color" in q else {}))
            self.lines += [dict(k=q["kind"], p=np.array(q["p"], float).reshape(-1, 2).tolist()) | {a: q[b] for a, b in dict(h="h", c="color").items() if b in q} for q in s.get("lines", [])]
            self.props += [dict(k=q["kind"], x=q["at"][0], z=q["at"][1], a=round(math.radians(180 - q.get("face", 180)), 3)) | {a: q[b] for a, b in dict(s="size", c="color").items() if b in q} for q in s.get("props", [])]
            self.trees += [(t[1], t[2], t[3] if len(t) > 3 else SIZE[t[0]], KIND[t[0]]) for t in s.get("trees", [])]
            clear += s.get("cut", [])
        kept, self.on_median = [], []
        paved = self.on_drive(np.array([t[:2] for t in self.trees], float).reshape(-1, 2))
        for t, on in zip(self.trees, paved):
            spot = self.beside_drive(t) if on else t[:2]
            if spot is None:
                self.warn.append(f"tree at {t[0]:.1f},{t[1]:.1f} stands on a drive, left out")
                continue
            t = (*spot, *t[2:])
            d, i = self.road_tree.query(t[:2])
            if self.indoors(t) or self.new and self.inside_new(np.array([t[:2]]), 1)[0]:
                self.warn.append(f"tree at {t[0]:.1f},{t[1]:.1f} stands inside a building, left out")
                continue
            if self.course.query(t[:2])[0] < self.hw + 2.5:
                m = self.median(t[:2])
                if m is not None:
                    kept.append((m[0], m[1], *t[2:]))
                    self.on_median.append(m)
                    continue
                spot = self.off_street(t[:2], .3, 2.6)
                if spot is None:
                    self.warn.append(f"tree at {t[0]:.1f},{t[1]:.1f} is too close to the course, left out")
                    continue
                t = (*spot, *t[2:])
            elif d < self.half[i] + .3 and (spot := self.off_street(t[:2], .3, 2.6, 2.6)) is not None:
                t = (*spot, *t[2:])
            elif d < self.half[i] - 1:
                self.warn.append(f"tree at {t[0]:.1f},{t[1]:.1f} stands in a side street (fine on a median)")
            kept.append(t)
        self.trees = kept
        fences = []
        for f in self.lines:
            gap, run = FENCE_GAP.get(f["k"], 2.6), []
            for a, z in zip(f["p"], f["p"][1:]):
                a, z = np.array(a), np.array(z)
                m = max(1, round(np.hypot(*(z - a)) / gap))
                for j in range(m + (z.tolist() == f["p"][-1])):
                    c = a + (z - a) * j / m
                    d, i = self.road_tree.query(c)
                    if d > self.half[i] + .5 and self.course.query(c)[0] > self.hw + 3.4 and not self.indoors(c):
                        run += [round(c[0], 2), round(c[1], 2), self.y(c)]
                    elif run:                                # leave a gap for the street or the building
                        fences.append({**f, "p": run}); run = []
                    if len(run) >= 96:
                        fences.append({**f, "p": run}); run = run[-3:]
            fences.append({**f, "p": run})
        for p in self.props:
            spot = None if p["k"] == "column" else self.off_street((p["x"], p["z"]), .3, 3.05, 14 if p["k"] == "signal" else 9)   # columns belong to their canopy
            if spot is None and p["k"] != "column":
                self.warn.append(f"{p['k']} at {p['x']},{p['z']} stands in a street")
            if spot is not None:
                p.update(x=float(spot[0]), z=float(spot[1]))
            p.setdefault("a", 0)
            p.update(x=round(p["x"], 1), z=round(p["z"], 1), y=self.y((p["x"], p["z"])))
        ok = [p for p in self.props if self.course.query((p["x"], p["z"]))[0] > self.hw + 3]
        self.warn += [f"{p['k']} at {p['x']},{p['z']} is on the road" for p in self.props if p not in ok]
        self.props = ok
        for w in self.warn:
            print("  !", w)
        return [f for f in fences if len(f["p"]) >= 6], clear
