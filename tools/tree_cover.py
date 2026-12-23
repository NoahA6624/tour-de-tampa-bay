"""Find the woods and tree belts a course still lacks, and plant them.

    python tools/tree_cover.py fetch brooksville     # once: sharp infrared photos of the strip along the road (USGS, public domain)
    python tools/tree_cover.py plant brooksville     # writes public/courses/<id>/cover.bin and prints cover before and after
    python tools/tree_cover.py report brooksville    # the same table without writing anything

Run `plant` again after dress_course.py. It keeps every tree that is already there and only adds to them, in a file of
its own, so the trees noted on the street stay as they are.

How it works: tree crowns are green in infrared, dark and rough, while grass is smooth, water and roofs are not green.
That gives a mask of real canopy at one metre per pixel. The crowns of the trees in the game are drawn over it, and
new trees go where canopy is left uncovered. They take after the trees around them, so a pine wood stays a pine wood.
Within NEAR metres of the road every tree is planted on its own, with undergrowth where it is a real wood; further out,
one clump stands for a whole group of crowns.
"""
import io, json, pathlib, sys, urllib.parse
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import cKDTree
import sections as detail
from fetch_data import NAIP, get

ROOT = pathlib.Path(__file__).resolve().parent.parent
REACH = 330          # metres on both sides of the road that get a photo
TILE = 1000          # metres per photo, at one pixel per metre
NEAR = 60            # from here on clumps stand in for single trees
BAND = 150           # cover is compared within this distance of the road
BACK = 30            # trees this far from the road need no shadow; src/world/trees.ts knows them by 32 added to their kind
OAK, COCO, FAN, ROYAL, DATE, PINE, MANGROVE, LEAFY, NORFOLK, SABAL, PALMETTO, DEAD, MOSSY, THICKET, QUEEN, CRAPE, WOOD, PINEWOOD, SWAMP = range(19)


def load(p):
    return json.loads(p.read_text(encoding="utf8"))


def tiles(cid, course):
    """Photos needed along the road: column, row and corners in local metres."""
    C = np.column_stack([course["x"], course["z"]])
    sx, sz = course["size"]
    for j in range(int(np.ceil(sz / TILE))):
        for i in range(int(np.ceil(sx / TILE))):
            x0, z0 = -sx / 2 + i * TILE, -sz / 2 + j * TILE
            away = np.hypot(np.maximum(np.maximum(x0 - C[:, 0], C[:, 0] - x0 - TILE), 0), np.maximum(np.maximum(z0 - C[:, 1], C[:, 1] - z0 - TILE), 0))
            if away.min() < REACH:
                yield i, j, x0, z0


def fetch(cid):
    course, raw = load(ROOT / f"public/courses/{cid}/course.json"), ROOT / "data/raw" / cid
    if "aerialSource" not in load(ROOT / f"tools/courses/{cid}.json"):
        return print(cid, "already has infrared photos from fetch_data.py")
    o = course["origin"]

    def one(t):
        i, j, x0, z0 = t
        out = raw / f"canopy_{i}_{j}.tif"
        if out.exists():
            return f"have    {out.name}"
        b = (o["lon"] + x0 / o["mx"], o["lat"] - (z0 + TILE) / o["my"], o["lon"] + (x0 + TILE) / o["mx"], o["lat"] - z0 / o["my"])
        for _ in range(3):                                 # the service is slow and sometimes gives up
            try:
                q = urllib.parse.urlencode(dict(bbox=",".join(f"{v:.7f}" for v in b), bboxSR=4326, imageSR=4326, size=f"{TILE},{round(TILE * o['mx'] / o['my'])}",
                                                adjustAspectRatio="false", format="tiff", bandIds="0,1,2,3", f="image"))
                d = get(f"{NAIP}?{q}", timeout=150)
                if d[:2] == b"II":
                    out.write_bytes(d)
                    return f"ok      {out.name} {Image.open(io.BytesIO(d)).size}"
            except Exception as e:
                why = e
        return f"FAILED  {out.name}: {why}"
    with ThreadPoolExecutor(3) as ex:
        for line in ex.map(one, tiles(cid, course)):
            print(line, flush=True)


def strip(cid, course):
    """The photo at one pixel per metre: red, green, blue, near-infrared, and zero where there is none."""
    sx, sz = course["size"]
    out, raw, cfg = np.zeros((int(np.ceil(sz)), int(np.ceil(sx)), 4), np.uint8), ROOT / "data/raw" / cid, load(ROOT / f"tools/courses/{cid}.json")
    if "aerialSource" in cfg:
        for i, j, _, _ in tiles(cid, course):
            if (raw / f"canopy_{i}_{j}.tif").exists():
                a = np.array(Image.open(raw / f"canopy_{i}_{j}.tif").resize((TILE, TILE), Image.BILINEAR))
                part = out[j * TILE:(j + 1) * TILE, i * TILE:(i + 1) * TILE]
                part[:] = a[:part.shape[0], :part.shape[1]]
        return out
    nx, ny = cfg["aerialGrid"]
    t = {(i, j): np.array(Image.open(raw / f"naip_{i}_{j}.tif")) for i in range(nx) for j in range(ny)}
    h = min(a.shape[0] for a in t.values())
    return np.array(Image.fromarray(np.vstack([np.hstack([t[i, j][:h] for i in range(nx)]) for j in reversed(range(ny))])).resize(out.shape[1::-1], Image.BOX))


def canopy(a):
    """Tree crowns, and lower scrub, in a photo of one pixel per metre."""
    r, g, b, n = [a[..., i].astype(np.float32) for i in range(4)]
    lum = (r + g + b) / 3
    mean = ndimage.uniform_filter(lum, 7)
    rough = np.sqrt(np.maximum(ndimage.uniform_filter(lum ** 2, 7) - mean ** 2, 0)) / (mean + 20)
    green = ndimage.uniform_filter((n - r) / (n + r + 1), 3) > .13
    k = green & (mean < 115) & (rough > .075) & (ndimage.uniform_filter(lum, 11) > 46)     # darker still is the shadow of a tall building
    k = ndimage.binary_opening(ndimage.binary_closing(k))
    gaps = ndimage.binary_closing(k, iterations=3) & ~k    # shade between crowns, but no clearing
    k |= gaps & (mean < 80)
    low = ndimage.uniform_filter(rough, 25) < .1           # even and pale: bushes under a power line, say
    return k & ~low, k & low


class Site:
    """A course and everything on it that a tree has to stay clear of."""

    def __init__(self, cid):
        self.cid, out = cid, ROOT / "public/courses" / cid
        self.course, self.cfg = load(out / "course.json"), load(ROOT / f"tools/courses/{cid}.json")
        c, sc = self.course, load(out / "scenery.json")
        self.look = self.cfg.get("look", {})
        detail.merge_look(self.look, [q for b in self.cfg.get("borrow", []) for q in detail.borrow(ROOT, cid, b)] + detail.load(ROOT, cid))
        self.C, self.hw, self.step, (self.sx, self.sz) = np.column_stack([c["x"], c["z"]]), c["roadHalfWidth"], c["step"], c["size"]
        self.shape, self.road = (int(np.ceil(self.sz)), int(np.ceil(self.sx))), cKDTree(self.C)
        (gw, gh), t = c["terrain"], np.fromfile(out / "terrain.bin", "<i2")
        rows, cols = [(np.arange(n) + .5) / size * (m - 1) for n, size, m in ((self.shape[0], self.sz, gh), (self.shape[1], self.sx, gw))]      # read as the game reads it
        self.ground = ndimage.map_coordinates(t.reshape(gh, gw).astype(np.float32) / 100, np.meshgrid(rows, cols, indexing="ij"), order=1, mode="nearest")
        self.trees = np.fromfile(out / "trees.bin", "<i2").reshape(-1, 4) * [c["treeUnit"], c["treeUnit"], .1, 1]
        z, x = np.mgrid[0:self.shape[0]:2, 0:self.shape[1]:2]
        d, i = self.road.query(np.column_stack([x.ravel() + .5 - self.sx / 2, z.ravel() + .5 - self.sz / 2]), distance_upper_bound=REACH + 5)
        up = lambda v: np.repeat(np.repeat(v.reshape(x.shape), 2, 0), 2, 1)[:self.shape[0], :self.shape[1]]
        self.away, self.near = up(np.where(np.isfinite(d), d, 999).astype(np.float32)), up(np.minimum(i, len(self.C) - 1))
        # Walls, streets, fences and the rest, drawn as wide as a trunk has to stay away from them.
        # `solid` holds what a crown must not grow into either; a street may have branches over it, but no clump.
        im, solid, street = [Image.new("L", self.shape[::-1]) for _ in range(3)]
        hard, lane = ImageDraw.Draw(solid), ImageDraw.Draw(street)
        g, p2 = ImageDraw.Draw(im), lambda p, n: [(p[k] + self.sx / 2, p[k + 1] + self.sz / 2) for k in range(0, len(p), n)]
        dot = lambda x, z, r: g.ellipse([x + self.sx / 2 - r, z + self.sz / 2 - r, x + self.sx / 2 + r, z + self.sz / 2 + r], fill=1)
        self.houses = []
        for b in load(out / "buildings.json"):
            q = p2(b["p"], 2)
            g.polygon(q, fill=1)
            g.line(q + q[:1], fill=1, width=4)
            hard.polygon(q, fill=1)
            m = np.reshape(b["p"], (-1, 2))
            self.houses.append(m.mean(0))
            if "dl" in b.get("e", {}):                     # keep the front yard as it is: a drive runs through it
                n = np.array(b["e"]["d"], float)
                a = m[(m @ n).argmax()]
                w = np.array([n[1], -n[0]])
                s = (m - a) @ w
                box = [a + w * s.min(), a + w * s.max(), a + w * s.max() + n * b["e"]["dl"], a + w * s.min() + n * b["e"]["dl"]]
                g.polygon([(u + self.sx / 2, v + self.sz / 2) for u, v in box], fill=1)
        for r in load(out / "roads.json"):
            g.line(p2(r["p"], 3), fill=1, width=int(np.ceil(r["w"] + 5)), joint="curve")
            lane.line(p2(r["p"], 3), fill=1, width=int(np.ceil(r["w"])), joint="curve")
        for f in sc.get("fences", []):
            g.line(p2(f["p"], 3), fill=1, width=4)
        for q in sc["grounds"]:
            if not grassy(q):
                pts = p2(q["p"], 2)
                hard.polygon(pts, fill=1)
                g.polygon(pts, fill=1)
                g.line(pts + pts[:1], fill=1, width=4)
        for q in sc["canopies"]:
            g.polygon(p2(q["p"], 2), fill=1)
            g.line(p2(q["p"], 2), fill=1, width=7)
        for q in sc.get("props", []):
            dot(q["x"], q["z"], 3.5)
        for x, z, *_ in sc.get("cattle", []) + sc.get("bales", []) + sc.get("towers", []):
            dot(x, z, 4)
        for x, z, r in self.look.get("clear", []):
            dot(x, z, r)
        for q in sc["signs"]:                              # and riders still have to be able to read the signs
            dot(q["x"], q["z"], 4)
            d, i = self.road.query([q["x"], q["z"]])
            if d < 45:
                a, b = [self.C[(i + k) % len(self.C)] for k in (-12, 12)]
                g.polygon([(q["x"] + self.sx / 2, q["z"] + self.sz / 2)] + [(u + self.sx / 2, v + self.sz / 2) for u, v in (a, b)], fill=1)
        self.taken = np.array(im) > 0
        self.wall = ndimage.distance_transform_edt(np.array(solid) == 0)                                # metres to the nearest wall, court, pond or paving
        self.kerb = np.minimum(self.wall, ndimage.distance_transform_edt(np.array(street) == 0))       # the same, side streets included
        for km, side in sc.get("billboards", []):
            i = int(km * 1000 / self.step)
            self.taken[np.hypot(*(np.mgrid[0:self.shape[0], 0:self.shape[1]] - (self.C[i][::-1] + [self.sz / 2, self.sx / 2])[:, None, None])) < 45] = True

    def mown(self):
        """Parks and golf courses, where grass is cut under the trees, unless the map calls that part a wood."""
        im, o = Image.new("L", self.shape[::-1]), self.course["origin"]
        g, wild = ImageDraw.Draw(im), ("wood", "scrub", "wetland", "heath")
        shapes = []
        for e in load(ROOT / "data/raw" / self.cid / "osm.json")["elements"]:
            t = e.get("tags", {})
            kind = 0 if t.get("natural") in wild or t.get("landuse") == "forest" else 1 if t.get("leisure") in ("park", "golf_course", "garden", "marina", "playground") or t.get("landuse") in ("cemetery", "recreation_ground", "grass", "residential", "commercial", "retail") else None
            if kind is None:
                continue
            for w in [e] + e.get("members", []):
                if len(w.get("geometry") or []) > 3 and w.get("role") != "inner":
                    shapes.append((kind, [((q["lon"] - o["lon"]) * o["mx"] + self.sx / 2, -(q["lat"] - o["lat"]) * o["my"] + self.sz / 2) for q in w["geometry"]]))
        for kind, p in sorted(shapes, key=lambda q: -q[0]):
            g.polygon(p, fill=kind)
        return np.array(im) > 0

    def px(self, p):
        p = np.atleast_2d(p)
        return np.clip((p[:, 1] + self.sz / 2).astype(int), 0, self.shape[0] - 1), np.clip((p[:, 0] + self.sx / 2).astype(int), 0, self.shape[1] - 1)

    def drawn(self, trees):
        """Ground under the crowns of these trees, seen from above. Undergrowth does not count."""
        im = Image.new("L", self.shape[::-1])
        g = ImageDraw.Draw(im)
        for x, z, size, k in trees:
            r = radius(size, int(k))
            if r:
                x, z, r = x + self.sx / 2 - .5, z + self.sz / 2 - .5, r - .5      # an ellipse includes the pixels its edge runs through
                g.ellipse([x - r, z - r, x + r, z + r], fill=1)
        return np.array(im) > 0

    def table(self, real, trees):
        """Share of the ground under trees per 200 m of road and side: real, in the game."""
        z, x = np.nonzero((self.away[::2, ::2] < BAND) & (self.away[::2, ::2] > self.hw))
        z, x = z * 2, x * 2
        i = self.near[z, x]
        t = np.roll(self.C, -1, 0) - np.roll(self.C, 1, 0)
        v = np.column_stack([x - self.sx / 2, z - self.sz / 2]) - self.C[i]
        right = v[:, 0] * -t[i, 1] + v[:, 1] * t[i, 0] > 0
        cell = (i * self.step // 200).astype(int) * 2 + right
        n = np.bincount(cell)
        game = self.drawn(trees)
        share = lambda m: np.bincount(cell, m[z, x], len(n)) / np.maximum(n, 1)
        return n, share(real), share(game), share(real & game)


def to_line(p, a, b):
    """Distance from each point to the nearest of the lines from a to b."""
    out = np.full(len(p), 1e9)
    for u, v in zip(a, b):
        w = v - u
        t = np.clip((p - u) @ w / max(w @ w, 1e-9), 0, 1)
        out = np.minimum(out, np.hypot(*(p - u - t[:, None] * w).T))
    return out


def grassy(ground):
    """Plain ground is a lawn when its colour is green, and paving, sand or clay when it is not."""
    if ground["t"] != "plain":
        return False
    r, g, b = [int(ground["c"][i:i + 2], 16) for i in (0, 2, 4)]
    return g > r and g > b


def radius(size, kind):
    """Crown radius in metres as src/world/trees.ts draws it."""
    fixed = {COCO: 2.4, FAN: 1.6, ROYAL: 3.2, DATE: 3.6, PINE: 3.0, NORFOLK: 2.5, SABAL: 1.7, DEAD: 1.5, QUEEN: 2.8, PALMETTO: 0, THICKET: 0}
    return fixed.get(kind, size * (.85 if kind == LEAFY else 1))


def plant(cid, write=True):
    s = Site(cid)
    rng = np.random.default_rng(5)
    photo = strip(cid, s.course)
    real, scrub = canopy(photo)
    real &= s.away < 990
    scrub &= s.away < 990
    seen = photo.any(-1) & (s.away < BAND)
    print(f"{cid}: {seen.sum() / max((s.away < BAND).sum(), 1):.0%} of the strip has a photo")
    fine = lambda x, z, room: (lambda v, u: s.away[v, u] > s.hw + room and not s.taken[v, u] and s.ground[v, u] > .3)(*[int(q[0]) for q in s.px([x, z])])
    # New trees take after the natural ones around them; street palms and the like do not spread.
    wild = s.trees[np.isin(s.trees[:, 3], [OAK, PINE, MANGROVE, LEAFY, SABAL, MOSSY])]
    kin = cKDTree(wild[:, :2])
    shores = s.look.get("mangroves", [])

    def tidal(x, z, kind=OAK):
        """Along the stretches known for their mangroves: flooded ground, and low coastal bush where oaks would grow inland."""
        v, u = [int(q[0]) for q in s.px([x, z])]
        km = s.near[v, u] * s.step / 1000
        return any(a - .1 < km < b + .1 for a, b in shores) and (s.ground[v, u] < 1 or solid[v, u] and kind in (OAK, LEAFY, MOSSY))

    solid = ndimage.maximum_filter(ndimage.uniform_filter((real | scrub).astype(np.float32), 41) > .65, 25)     # out to the edge along the road
    trunks = {}
    for x, z, size, k in s.trees:
        if k not in (THICKET, PALMETTO):
            trunks.setdefault((int(x // 4), int(z // 4)), []).append((x, z))
    new, bare = [], real & ~s.drawn(s.trees)
    depth = ndimage.distance_transform_edt(real)
    start = np.minimum(s.near * s.step, s.course["length"] - s.near * s.step)

    def crown(x, z, r, share):
        """Claim the ground under a crown when enough of it is still bare."""
        v, u = int(z + s.sz / 2), int(x + s.sx / 2)
        n = int(np.ceil(r))
        if v < n or u < n or v + n >= s.shape[0] or u + n >= s.shape[1]:
            return False
        yy, xx = np.ogrid[-n:n + 1, -n:n + 1]
        disc, part = yy * yy + xx * xx <= r * r, bare[v - n:v + n + 1, u - n:u + n + 1]
        if part[disc].mean() < share:
            return False
        part[disc] = False
        return True

    def room(x, z, gap):
        a, b = int(x // 4), int(z // 4)
        return all((x - p) ** 2 + (z - q) ** 2 > gap * gap for i in (-1, 0, 1) for j in (-1, 0, 1) for p, q in trunks.get((a + i, b + j), ()))

    def spots(where, gap):
        v, u = np.nonzero(where)
        keep = rng.random(len(v)) < 1 / gap ** 2
        v, u = v[keep], u[keep]
        return v, u, np.column_stack([u + rng.random(len(u)) - s.sx / 2, v + rng.random(len(v)) - s.sz / 2])

    # Far off: clumps in the woods. What they leave goes to single trees.
    v, u, p = spots(bare & (s.away >= NEAR) & (s.away < REACH) & (depth > 6), 2.2)
    for k in np.argsort(-depth[v, u] + rng.random(len(v)) * 4):
        x, z = p[k]
        r = rng.uniform(6.5, 9)
        if fine(x, z, NEAR - 10) and s.kerb[v[k], u[k]] > r - 1 and crown(x, z, r, .62):
            q = wild[rng.choice(kin.query([x, z], 6)[1]), 3]
            q = MANGROVE if tidal(x, z, q) else q
            new.append((x, z, r, PINEWOOD if q == PINE else SWAMP if q == MANGROVE else WOOD))
    for turn in range(3):
        v, u, p = spots(bare & (s.away < REACH), 1.6)
        for k in np.argsort(-depth[v, u] + rng.random(len(v)) * 5):
            x, z = p[k]
            finish = start[v[k], u[k]] < 120
            if not fine(x, z, 11 if finish else 6) or not room(x, z, 2.6):
                continue
            kind = int(wild[rng.choice(kin.query([x, z], 8)[1]), 3])
            r = np.clip(depth[v[k], u[k]] * 1.15, 2.3, 6.2) * rng.uniform(.8, 1.05)
            if r < 3 and s.away[v[k], u[k]] > BAND:        # too small to be missed from there
                continue
            if kind == SABAL and r > 3 and rng.random() < .5:
                kind = LEAFY
            if tidal(x, z, kind):
                kind = MANGROVE
            if kind == PINE:
                r = 3
            if kind == MANGROVE:
                r = min(r, 3.8)
            if finish:
                r = min(r, 4)
            r = min(r, (s.wall[v[k], u[k]] - .7) * 2)          # branches may lean over a roof, not fill the house; the map is good to 0.7 m
            if r < (3 if kind == PINE else 1.8):
                continue
            if s.away[v[k], u[k]] < s.hw + 2 + r * .6 or not crown(x, z, max(r, 2.3), .55 - .08 * turn):
                continue
            trunks.setdefault((int(x // 4), int(z // 4)), []).append((x, z))
            new.append((x, z, r / .85 if kind == LEAFY else r, kind))
    # Undergrowth: thick along the edge of a wood, thinner inside. Gardens under old oaks are not a wood.
    woods = (ndimage.uniform_filter((real | scrub).astype(np.float32), 31) > .7) & (real | scrub)
    woods &= ~s.mown() | (ndimage.uniform_filter(real.astype(np.float32), 71) > .85)     # a solid forest is one whatever the map says
    if s.houses:
        v, u = s.px(np.array(s.houses))
        lots = np.ones(s.shape, bool)
        lots[v, u] = False
        woods &= ndimage.distance_transform_edt(lots) > 24
    edge = ndimage.distance_transform_edt(real | scrub)
    low = cKDTree(s.trees[np.isin(s.trees[:, 3], [THICKET, PALMETTO, MANGROVE])][:, :2]) if np.isin(s.trees[:, 3], [THICKET, PALMETTO, MANGROVE]).any() else None
    grown = {}
    v, u, p = spots(woods & (s.away < NEAR + 5), 1.8)
    for k in range(len(v)):
        x, z = p[k]
        rim = edge[v[k], u[k]] < 9 or scrub[v[k], u[k]]
        gap = 3.3 if rim else 5.2
        r = rng.uniform(1.6, 2.7)
        if not fine(x, z, max(4.6 + r, 11 if start[v[k], u[k]] < 120 else 0)) or low and low.query([x, z])[0] < gap - .6:
            continue
        a, b = int(x // 6), int(z // 6)
        if any((x - q) ** 2 + (z - w) ** 2 < gap * gap for i in (-1, 0, 1) for j in (-1, 0, 1) for q, w in grown.get((a + i, b + j), ())):
            continue
        q = wild[rng.choice(kin.query([x, z], 4)[1]), 3]
        q = MANGROVE if tidal(x, z, q) else q
        if q == MANGROVE:
            continue
        grown.setdefault((a, b), []).append((x, z))
        new.append((x, z, r, PALMETTO if rng.random() < (.55 if q == PINE else .12) else THICKET))
    new = np.array(new).reshape(-1, 4)
    # The maps above are good to a metre or two. Where it matters, measure again.
    unit = s.course["treeUnit"]
    new[:, :2] = np.round(new[:, :2] / unit) * unit
    d, i = s.road.query(new[:, :2])
    end = np.minimum(i * s.step, s.course["length"] - i * s.step) < 120
    off = np.ones(len(new), bool)
    planted = cKDTree(new[:, :2])
    for r in load(ROOT / f"public/courses/{cid}/roads.json"):
        for hit in planted.query_ball_point(detail.Placer.dense(np.array(r["p"]).reshape(-1, 3)[:, :2], 1.0), r["w"] / 2 + 2):
            off[hit] = False
    clump, wide = new[:, 3] >= WOOD, np.array([radius(q, int(k)) for _, _, q, k in new])
    for b in load(ROOT / f"public/courses/{cid}/buildings.json"):
        q = np.array(b["p"], float).reshape(-1, 2)
        mid = (q.min(0) + q.max(0)) / 2
        hit = np.array(planted.query_ball_point(mid, np.hypot(*(q.max(0) - mid)) + 10), int)
        if len(hit):
            away = to_line(new[hit, :2], q, np.roll(q, -1, 0))
            sized = np.isin(new[hit, 3], [OAK, LEAFY, MANGROVE, MOSSY])
            fit = np.where(sized & (wide[hit] > away * 2), away * 2 / np.maximum(wide[hit], .1), 1)      # a smaller tree by the wall
            new[hit, 2] *= fit
            wide[hit] *= fit
            off[hit[np.where(clump[hit], away < wide[hit] - 2.5, (wide[hit] > away * 2 + .1) | sized & (wide[hit] < 1.5))]] = False
    for r in load(ROOT / f"public/courses/{cid}/roads.json"):
        q = np.array(r["p"], float).reshape(-1, 3)[:, :2]
        mid = (q.min(0) + q.max(0)) / 2
        hit = np.array(planted.query_ball_point(mid, np.hypot(*(q.max(0) - mid)) + r["w"] / 2 + 10), int)
        hit = hit[clump[hit]] if len(hit) else hit
        if len(hit):
            off[hit[to_line(new[hit, :2], q[:-1], q[1:]) - r["w"] / 2 < wide[hit] - 2.5]] = False
    new = new[(d > s.hw + np.where(end, 11, 6)) & off]
    n, a, b, both = s.table(real, s.trees)
    _, _, c, both2 = s.table(real, np.vstack([s.trees, new]))
    w = lambda v: float((v * n).sum() / n.sum())
    print(f"  cover within {BAND} m: real {w(a):.1%}, game before {w(b):.1%}, after {w(c):.1%}; real canopy that has trees: before {w(both) / w(a):.0%}, after {w(both2) / w(a):.0%}")
    print(f"  stretches more than 15 points short: before {(a - b > .15).sum()}, after {(a - c > .15).sum()} of {len(n)}")
    for k in np.argsort(b - a)[:14]:
        print(f"    km {k // 2 * .2:5.1f} {'right' if k % 2 else 'left '}  real {a[k]:4.0%}  before {b[k]:4.0%}  after {c[k]:4.0%}")
    names = ["oak", "coco", "fan", "royal", "date", "pine", "mangrove", "leafy", "norfolk", "sabal", "palmetto", "dead", "mossy", "thicket", "queen", "crape", "wood", "pinewood", "swamp"]
    print("  planted:", {names[k]: int(c_) for k, c_ in enumerate(np.bincount(new[:, 3].astype(int))) if c_})
    if write:
        new[(new[:, 3] < WOOD) & (s.road.query(new[:, :2])[0] > BACK), 3] += 32
        np.round(new * [1 / unit, 1 / unit, 10, 1]).astype("<i2").tofile(ROOT / f"public/courses/{cid}/cover.bin")
        # What was measured, for the tests: share of the ground under real trees, and under those in the game before and after.
        (ROOT / f"public/courses/{cid}/cover.json").write_text(json.dumps(dict(real=round(w(a), 4), before=round(w(b), 4), after=round(w(c), 4))), encoding="utf8")
    return s, real, scrub, new


if __name__ == "__main__":
    dict(fetch=fetch, plant=plant, report=lambda c: plant(c, False))[sys.argv[1]](sys.argv[2])
