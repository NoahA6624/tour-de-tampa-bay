"""Turn plain blocks and trees into the real street: shops with their names, roofs, canopies and the right plants.

    python tools/dress_course.py prologue

Reads what build_course.py left in data/raw/<id>/ (built.json, trees.bin) plus the map's place names, and writes
buildings.json, trees.bin and scenery.json. Colors of roofs come from the aerial photo; colors of walls and the kind
of planting along each stretch were noted by looking down every street, and are listed in tools/courses/<id>.json.
"""
import json, math, pathlib, re, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import cKDTree
import sections as detail

ROOT = pathlib.Path(__file__).resolve().parent.parent
CID = sys.argv[1]
RAW, OUT = ROOT / "data/raw" / CID, ROOT / "public/courses" / CID
load = lambda p: json.loads(p.read_text(encoding="utf8"))
cfg, course, built = load(ROOT / f"tools/courses/{CID}.json"), load(OUT / "course.json"), load(RAW / "built.json")
look, stretches = cfg.get("look", {}), [s for c in cfg.get("borrow", []) for s in detail.borrow(ROOT, CID, c)] + detail.load(ROOT, CID)
detail.merge_look(look, stretches)
brands = [(re.compile(b[0], re.I), b[1:]) for b in load(ROOT / "tools/brands.json")]
LANDMARKS = [(re.compile(k), v) for k, v in load(ROOT / "tools/landmarks.json").items()]
buildings, roads = built["buildings"], load(OUT / "roads.json")
rng = np.random.default_rng(11)
C, step, hw = np.column_stack([course["x"], course["z"]]), course["step"], course["roadHalfWidth"]
N = len(C)
T = np.roll(C, -1, 0) - np.roll(C, 1, 0)
T /= np.hypot(*T.T)[:, None]
R = np.column_stack([-T[:, 1], T[:, 0]])                   # to the rider's right
tree_c, Y = cKDTree(C), np.array(course["y"])
SX, SZ = course["size"]
GW, GH = course["terrain"]
ground = np.fromfile(OUT / "terrain.bin", "<i2").reshape(GH, GW) / 100
for x0, z0, x1, z1 in look.get("sink", []):                # the elevation survey took the pier deck for an island
    i0, i1 = [int(np.clip((v / SX + .5) * (GW - 1), 0, GW - 1)) for v in (x0, x1)]
    j0, j1 = [int(np.clip((v / SZ + .5) * (GH - 1), 0, GH - 1)) for v in (z0, z1)]
    ground[j0:j1 + 1, i0:i1 + 1] = np.minimum(ground[j0:j1 + 1, i0:i1 + 1], -2)
    np.round(ground * 100).astype("<i2").tofile(OUT / "terrain.bin")
side = [detail.Placer.dense(np.array(r["p"]).reshape(-1, 3)[:, :2], 3) for r in roads]
side_w = np.concatenate([np.full(len(p), r["w"] / 2) for p, r in zip(side, roads)])
side = cKDTree(np.vstack(side))
polys = []


def height(x, z):
    x, z = np.atleast_1d(x), np.atleast_1d(z)
    h = ndimage.map_coordinates(ground, [(z / SZ + .5) * (GH - 1), (x / SX + .5) * (GW - 1)], order=1, mode="nearest")
    return h if len(h) > 1 else float(h[0])


def on_street(p, room):
    return any(np.hypot(*(side.data[i] - p)) < side_w[i] + room for i in side.query_ball_point(p, 9 + room))


if look.get("farmhouses"):                                 # few country houses are mapped, but their driveways are
    o, taken = course["origin"], [np.array(b["p"]).reshape(-1, 2).mean(0) for b in buildings]
    for e in load(RAW / "osm.json")["elements"]:
        g = e.get("geometry")
        if e.get("tags", {}).get("highway") != "service" or not g or len(g) < 2:
            continue
        q = np.array([((v["lon"] - o["lon"]) * o["mx"], -(v["lat"] - o["lat"]) * o["my"]) for v in g])
        if tree_c.query(q[0])[0] > tree_c.query(q[-1])[0]:
            q = q[::-1]
        u = q[-1] - q[-2]
        u /= max(np.hypot(*u), .01)
        w = np.array([-u[1], u[0]])
        h = np.random.default_rng(int(abs(q[-1][0]) * 7 + abs(q[-1][1]) * 13))
        todo = [(q[-1] + u * 12, h.uniform(15, 22), h.uniform(9, 12), "house")]
        if h.random() < .45:                               # a barn or an equipment shed beside it
            todo.append((q[-1] + u * 16 + w * h.choice([-1, 1]) * 30, h.uniform(16, 26), h.uniform(10, 14), "barn"))
        for c, lx, lz, what in todo:
            away = tree_c.query(c)[0]
            if not hw + 24 < away < 420 or abs(c[0]) > SX / 2 - 40 or abs(c[1]) > SZ / 2 - 40 or height(*c) < .5 or on_street(c, 9) or any(np.hypot(*(c - z)) < 26 for z in taken):
                continue
            taken.append(c)
            p = np.array([c + w * a * lx / 2 + u * b * lz / 2 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
            if np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]) < 0:
                p = p[::-1]
            wall = h.choice(["f1ece0", "e8dfcb", "d8d4ca", "c7b299", "b9c4c6", "a9b8a4"]) if what == "house" else h.choice(["8a2e22", "b8bcbb", "7d3428", "c9c6bb", "5c6b62"])
            buildings.append(dict(h=3.4 if what == "house" else 4.6, y=round(float(min(height(*v) for v in p)), 2), s="house", p=np.round(p, 1).ravel().tolist(), t=what, lv=1.0, rs="gabled" if what == "barn" else None, c=wall))
polys = [np.array(b["p"]).reshape(-1, 2) for b in buildings]

# Footprints at one pixel per metre: 0 = free, k + 1 = building k.
foot = Image.new("I", (int(SX) + 1, int(SZ) + 1))
draw = ImageDraw.Draw(foot)
for k, p in enumerate(polys):
    draw.polygon([(x + SX / 2, z + SZ / 2) for x, z in p], fill=k + 1)
foot = np.array(foot)
at = lambda x, z: foot[int(np.clip(z + SZ / 2, 0, foot.shape[0] - 1)), int(np.clip(x + SX / 2, 0, foot.shape[1] - 1))]

# ---------------------------------------------------------------- roof colors from above
if cfg.get("aerialSource") == "cache":
    photo = Image.open(RAW / "aerial.png").convert("RGB")
else:
    nx, ny = cfg["aerialGrid"]
    t = {(i, j): np.array(Image.open(RAW / f"naip_{i}_{j}.tif"))[..., :3] for i in range(nx) for j in range(ny)}
    h_ = min(a.shape[0] for a in t.values())
    photo = Image.fromarray(np.vstack([np.hstack([t[i, j][:h_] for i in range(nx)]) for j in reversed(range(ny))]).astype(np.uint8))
photo = np.array(photo.resize((int(SX), int(SZ)), Image.BOX))


def roof_color(p):
    c = p.mean(0)
    q = np.vstack([c + (p - c) * f for f in (.25, .5, .7)] + [c[None]])
    ix = np.clip((q[:, 0] + SX / 2).astype(int), 0, photo.shape[1] - 1)
    iz = np.clip((q[:, 1] + SZ / 2).astype(int), 0, photo.shape[0] - 1)
    v = np.median(photo[iz, ix], 0) * .92
    m = v.mean()
    v = np.clip(m + (v - m) * 1.35, 38, 238)               # haze has washed the colors out a little
    return "%02x%02x%02x" % tuple(int(a) for a in v)


# ---------------------------------------------------------------- places
KEEP = ("shop", "amenity", "tourism", "leisure", "office", "healthcare", "craft")
SKIP = {"atm", "bench", "toilets", "parking", "parking_space", "bicycle_parking", "bicycle_rental", "charging_station", "stripclub", "vending_machine", "waste_basket",
        "fountain", "post_box", "drinking_water", "artwork", "pitch", "swimming_pool", "information", "viewpoint", "track", "boat_rental", "parking_entrance", "loading_dock", "lawyer"}
places = []
for e in load(RAW / "places.json")["elements"] if (RAW / "places.json").exists() else []:
    t = e.get("tags", {})
    kind = next((t[k] for k in KEEP if k in t), None)
    if not kind or kind in SKIP or len(t["name"]) > 46:
        continue
    c, o = e.get("center", e), course["origin"]
    places.append(dict(n=t["name"].split(",")[0].strip().replace("Saint Pete", "St. Pete").replace("Saint ", "St. "), t=kind, x=(c["lon"] - o["lon"]) * o["mx"], z=-(c["lat"] - o["lat"]) * o["my"]))
for p in places:
    here = int(np.hypot(C[:, 0] - p["x"], C[:, 1] - p["z"]).argmin()) * step / 1000
    p["n"] = next((q[1] for q in look.get("rename", []) if q[0] == p["n"] and (len(q) < 3 or abs(q[2] - here) < .25)), p["n"])
places = [p for p in places if p["n"]]
for name, kind, km, off in look.get("places", []):         # seen on the street but missing from the map
    i = int(km * 1000 / step) % N
    x, z = C[i] + R[i] * off
    places.append(dict(n=name, t=kind, x=x, z=z))
PALETTE = [("#14365a", "#ffffff"), ("#7a1f2b", "#fff3dc"), ("#1f5f4a", "#ffffff"), ("#c9542b", "#ffffff"), ("#2b2b2b", "#f3e6c4"), ("#f0ece2", "#23384a"),
           ("#0f6d78", "#ffffff"), ("#5a3e2b", "#f6e3bd"), ("#e0a526", "#22201c"), ("#8c2f56", "#ffffff"), ("#ffffff", "#a11d25"), ("#335c33", "#f5f0dc")]
WALL = ["#e8dfcb", "#d9c4a2", "#f1ece0", "#c7a27e", "#b9c4c6", "#dcb99a", "#a9b8a4", "#e6d3a8", "#c98f72", "#8fa3ad", "#f3e9d6", "#b7a58c", "#d8d4ca", "#e9c9b1", "#9c8f80"]


def brand(name):
    for rx, b in brands:
        if rx.search(name):
            return b
    h = sum(ord(c) * (k + 3) for k, c in enumerate(name))
    bg, fg = PALETTE[h % len(PALETTE)]
    return [bg, fg, WALL[h // 7 % len(WALL)], bg if bg not in ("#ffffff", "#f0ece2") else fg]


for x, z in look.get("drop", []):                         # replaced by a model of its own
    if at(x, z):
        buildings[at(x, z) - 1]["s"] = "drop"
tenants = {}
loose = []
for p in places:
    d, i = tree_c.query([p["x"], p["z"]])
    p.update(d=d, i=int(i))
    if d > 170:
        continue
    k = at(p["x"], p["z"])
    if not k:                                              # a pin in the car park belongs to the nearest building
        best = min(((math.hypot(dx, dz), at(p["x"] + dx, p["z"] + dz)) for dx in range(-24, 25, 3) for dz in range(-24, 25, 3) if at(p["x"] + dx, p["z"] + dz)), default=None)
        k = best[1] if best else 0
    if k and p["t"] not in ("park", "garden", "nature_reserve", "golf_course", "marina", "stadium", "playground"):
        tenants.setdefault(k - 1, []).append(p)
    else:
        loose.append(p)

# ---------------------------------------------------------------- buildings
SHOPS = {"retail", "commercial", "supermarket", "kiosk", "fuel", "fast_food", "restaurant", "cafe", "bar", "convenience", "pharmacy", "bank", "car_repair", "car_wash", "chemist", "bakery", "hairdresser", "tyres",
         "beauty", "car_parts", "department_store", "variety_store", "doityourself", "hardware", "furniture", "bed", "mobile_phone", "laundry", "veterinary", "fitness_centre", "ice_cream", "pub", "dentist", "doctors", "clinic"}
stations, signs, poles = [], [], []
info = []
for k, (b, p) in enumerate(zip(buildings, polys)):
    d, i = tree_c.query(p.mean(0))
    km, off = i * step / 1000, float(np.dot(p.mean(0) - C[i], R[i]))
    info.append((d, int(i), km, off))


def zone(name, km, default):
    for a, b, v in look.get(name, []):
        if a <= km < b:
            return v
    return default


named = {}                                                # hand-noted colors: the building nearest the kerb on that side
for km, sd, what in look.get("paint", []):
    i = int(km * 1000 / step) % N
    best = None
    for k, p in enumerate(polys):
        if abs(p[0, 0] - C[i, 0]) + abs(p[0, 1] - C[i, 1]) > 260:
            continue
        if what.get("s") == "drop" and named.get(k, {}).get("s") == "drop":
            continue                                       # already gone: the next one is meant
        q = p - C[i]
        along, across = np.abs(q @ T[i]).min(), q @ R[i]
        if np.sign(across.mean()) != sd or along > 26:
            continue
        s = np.abs(across).min() + along * .8
        if best is None or s < best[0]:
            best = (s, k)
    if best:
        named.setdefault(best[1], {}).update(what)
    else:
        print(f"no building at km {km} on side {sd}")

for k, (b, p) in enumerate(zip(buildings, polys)):
    d, i, km, off = info[k]
    kind, who = b.pop("t", ""), tenants.get(k, [])
    if b["s"] == "drop":
        continue
    area = abs(np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1])) / 2
    lv, rs = b.pop("lv", None), b.pop("rs", None)
    b["k"] = roof_color(p)
    h = hash((round(p[0, 0]), round(p[0, 1]))) & 0xffff
    for rx, over in LANDMARKS:                             # known buildings: their real colors, roof and height
        if b.get("n") and rx.search(b["n"]):
            named.setdefault(k, {}).update(over)
    PUBLIC = kind in ("hotel", "museum", "public", "theatre", "school", "arts_centre", "attraction", "library", "fire_station")
    if kind in ("stadium", "grandstand"):
        named.setdefault(k, {}).update(s="blank", h=min(b["h"], 10), c="ece6d8", r="f")
    # Heights on the map run too tall along the strip: it is nearly all single-storey shops.
    strip = zone("strip", km, 0) and d < 130 and not lv and not kind and b["s"] == "mid" and b["h"] < 13 and h % 100 < 86
    if strip:
        b["h"] = min(b["h"], 5.6)
    if not PUBLIC and k not in named and b["s"] in ("mid", "house") and b["h"] < 10.5 and (strip or kind in SHOPS or any(q["t"] in SHOPS or q["t"] in ("clothes", "gift", "estate_agent", "insurance", "company", "alcohol") for q in who)):
        b["s"] = "shop"
        if not lv or lv < 2:
            b["h"] = round(float(np.clip(b["h"], 4.6, 5.4 + min(area, 4000) / 1600)), 1)
    if b["s"] == "house" or rs in ("gabled", "hipped", "pyramidal", "saltbox"):
        b["r"] = {"gabled": "g", "saltbox": "g", "hipped": "h", "pyramidal": "h"}.get(rs) or ("g" if h % 100 < zone("gables", km, 40) else "h")
        if b["s"] == "house" and h % 100 > zone("pitched", km, 93):
            b["r"] = "f"
    if kind in ("church", "place_of_worship", "chapel") or any(q["t"] == "place_of_worship" for q in who):
        b["r"], b["s"], b["h"] = "c", "mid" if area > 420 else "house", max(b["h"], 7)
    if who and b["s"] == "shop":
        _, _, b["c"], b["a"] = [s.lstrip("#") for s in brand(max(who, key=lambda q: any(rx.search(q["n"]) for rx, _ in brands))["n"])]
    elif b["s"] == "shop" or (b["s"] == "mid" and b["h"] < 9):
        b["c"], b["a"] = WALL[h % len(WALL)].lstrip("#"), PALETTE[h // 16 % len(PALETTE)][0].lstrip("#")
    b.update(named.get(k, {}))
    if b.get("s") == "drop":
        continue
    # Which walls face the course: they get the shop windows, the awning and the name.
    if d < 170 and (b["s"] == "shop" or who):
        L = np.hypot(*(np.roll(p, -1, 0) - p).T)
        mid = (p + np.roll(p, -1, 0)) / 2
        nr = np.column_stack([np.roll(p, -1, 0)[:, 1] - p[:, 1], -(np.roll(p, -1, 0)[:, 0] - p[:, 0])]) / np.maximum(L, .01)[:, None]
        dm, im = tree_c.query(mid)
        face = np.einsum("ij,ij->i", nr, (C[im] - mid) / np.maximum(dm, .01)[:, None])
        front = [int(j) for j in np.nonzero((face > .55) & (L > 3.5))[0]]
        if front and b["s"] == "shop":
            b["f"] = front
        if front and who:
            j = max(front, key=lambda q: L[q] * face[q] / (dm[q] + 15))
            who = sorted({q["n"]: q for q in who}.values(), key=lambda q: q["d"])[: max(1, min(6, int(L[j] // 7)))]
            u = (np.roll(p, -1, 0)[j] - p[j]) / L[j]
            who.sort(key=lambda q: np.dot([q["x"], q["z"]] - p[j], u))
            slot = L[j] / len(who)
            for m, q in enumerate(who):
                bg, fg = brand(q["n"])[:2]
                hs = 1.0 if b["h"] < 5.2 else 1.35 if b["h"] < 12 else 1.5
                w = min(slot * .82, 9, hs * (1.6 + .52 * len(q["n"])))
                c = p[j] + u * slot * (m + .5) + nr[j] * .16
                y = b["y"] + (b["h"] - hs * .62 if b["h"] < 8 else 4.35)
                signs.append(dict(t=q["n"], b=bg, f=fg, k=0, x=round(c[0], 1), y=round(y, 2), z=round(c[1], 1), a=round(math.atan2(nr[j, 0], nr[j, 1]), 3), w=round(w, 1), h=hs))

placer = detail.Placer(stretches, buildings, polys, roads, C, hw, height)
added_fences, felled = placer.run()
signs += placer.signs

# Signs on tall poles by the kerb, where the shop stands back behind its car park.
POLE = {"fuel", "fast_food", "convenience", "supermarket", "motel", "hotel", "restaurant", "pharmacy", "bank", "car_wash", "bakery", "cafe", "laundry", "storage_rental", "car_repair", "tyres", "car_parts", "fishing", "veterinary", "alcohol"}
stands = []


def stand(q, kind, i, sd, tall):
    for shift in (0, 6, -6, 12, -12, 18, -18):
        j = (i + shift) % N
        x, z = C[j] + R[j] * sd * (hw + 5.2)
        if tree_c.query([x, z])[0] < hw + 4.6 or on_street([x, z], 1.5) or at(x, z) or height(x, z) < .3 or any(math.hypot(x - a, z - b) < 20 for a, b in stands):
            continue
        stands.append((x, z))
        bg, fg = brand(q["n"])[:2]
        signs.append(dict(t=q["n"], b=bg, f=fg, k=kind, x=round(x, 1), y=round(max(float(height(x, z)), Y[j]), 2), z=round(z, 1), a=round(math.atan2(-T[j, 0], -T[j, 1]), 3), w=tall[0], h=tall[1]))
        return True
    return False


for q in sorted((q for ws in tenants.values() for q in ws if q["t"] in POLE), key=lambda q: q["d"]):
    if hw + 16 < q["d"] < 120 and zone("poleSigns", q["i"] * step / 1000, 0):
        stand(q, 1, q["i"], 1 if np.dot([q["x"], q["z"]] - C[q["i"]], R[q["i"]]) > 0 else -1, (3.0, 1.7) if q["t"] in ("fuel", "fast_food") else (2.6, 1.3))
greens = [q for q in loose if q["t"] in ("park", "garden", "nature_reserve", "golf_course", "marina", "place_of_worship", "school")] + [q for ws in tenants.values() for q in ws if q["t"] in ("place_of_worship", "school") and q["d"] < 90]
for q in greens:
    noted = any(s["t"] == q["n"] and math.hypot(s["x"] - q["x"], s["z"] - q["z"]) < 700 for s in placer.signs)
    if q["d"] < 170 and not noted:
        stand(q, 2, q["i"], 1 if np.dot([q["x"], q["z"]] - C[q["i"]], R[q["i"]]) > 0 else -1, (2.8, 1.1))
for text, km, sd in look.get("welcome", []):
    stand(dict(n=text), 2, int(km * 1000 / step), sd, (3.2, 1.4))

# Petrol station canopies and other roofs on columns.
fuel = [(p["x"], p["z"], p["n"]) for p in places if p["t"] == "fuel"]
canopies = []
for c in built["canopies"]:
    p = np.array(c["p"]).reshape(-1, 2)
    m = p.mean(0)
    near = min(((math.hypot(x - m[0], z - m[1]), n) for x, z, n in fuel), default=(999, ""))
    accent = brand(near[1])[3] if near[0] < 60 else ("#1d3557" if -900 < m[0] < -600 and 5200 < m[1] < 5400 else "#d8d5cc")
    canopies.append(dict(p=c["p"], y=round(float(height(*m)), 2), h=5.4 if near[0] < 60 else 4, c=accent.lstrip("#"), n=near[1] if near[0] < 60 else ""))

# ---------------------------------------------------------------- planting
OAK, COCO, FAN, ROYAL, DATE, PINE, MANGROVE, LEAFY, NORFOLK, SABAL, PALMETTO, DEAD, MOSSY, THICKET, QUEEN, CRAPE = range(16)
raw = np.fromfile(RAW / "trees.bin", "<i2").reshape(-1, 4).astype(float) * [course["treeUnit"], course["treeUnit"], .1, 1]
d, i = tree_c.query(raw[:, :2])
km = i * step / 1000
wet = ndimage.distance_transform_edt(ground > 0) * SX / (GW - 1)
shore = ndimage.map_coordinates(wet, [(raw[:, 1] / SZ + .5) * (GH - 1), (raw[:, 0] / SX + .5) * (GW - 1)], order=0, mode="nearest")
y = height(raw[:, 0], raw[:, 1])


def pick(weights, n):
    w = np.array(list(weights.values()), float)
    return rng.choice([int(k) for k in weights], n, p=w / w.sum())


kind = raw[:, 3].astype(int)
small, avenue = kind == 1, kind == 2
new = pick(look.get("flora", {"0": 46, "7": 26, "9": 12, "5": 6, "2": 5, "8": 2, "1": 3}), len(raw))
new[small] = pick(look.get("palms", {"9": 45, "1": 20, "2": 20, "3": 8, "4": 7}), small.sum())
for a, b, w, *reach in look.get("plants", []):
    m = (km >= a) & (km < b) & (d < (reach[0] if reach else 90)) & ~avenue
    new[m] = pick(w, m.sum())
wild = look.get("mangroves", [])
m = np.zeros(len(raw), bool)
for a, b in wild:
    m |= (km >= a) & (km < b)
m &= (shore < 45) & (y < 1.1) & ~avenue
new[m] = np.where(rng.random(m.sum()) < .93, MANGROVE, SABAL)
new[avenue] = FAN
for a, b, k in look.get("avenueKind", []):
    new[avenue & (km >= a) & (km < b)] = k
raw[:, 3] = new
extra = []
for a, b, sides, weights, o0, o1, gap in look.get("hedges", []):   # planting too low or too dense to pick out of the photo
    for s in np.arange(a * 1000, b * 1000, gap):
        for sd in ((-1, 1) if sides == 0 else (sides,)):
            j = int((s + rng.uniform(0, gap)) / step) % N
            x, z = C[j] + R[j] * sd * (hw + rng.uniform(o0, o1))
            if tree_c.query([x, z])[0] < hw + min(o0, 4.2) - .3 or on_street([x, z], 1.2) or at(x, z) or height(x, z) < .3:
                continue
            k = int(pick(weights, 1)[0])
            extra.append((x, z, rng.uniform(1.5, 2.8) if k == THICKET else rng.uniform(2.3, 3.9) if k in (MANGROVE, PALMETTO) else rng.uniform(2.6, 5), k))
if look.get("woods"):                                      # forest reads as one dark mass from above, so fill it in: trunks and undergrowth
    known, dark = cKDTree(raw[:, :2]), ndimage.uniform_filter(photo.mean(2), 5)
    for a, b, reach in look["woods"]:
        n = int((b - a) * 1000 * reach * 2 / 16)
        j = (rng.uniform(a * 1000, b * 1000, n) / step).astype(int) % N
        q = C[j] + R[j] * (rng.choice([-1, 1], n) * (hw + 6.5 + rng.random(n) ** 1.5 * reach))[:, None]
        green = dark[np.clip((q[:, 1] + SZ / 2).astype(int), 0, photo.shape[0] - 1), np.clip((q[:, 0] + SX / 2).astype(int), 0, photo.shape[1] - 1)]
        for (x, z), g in zip(q, green):
            if not 38 < g < 84 or tree_c.query([x, z])[0] < hw + 6 or on_street([x, z], 2.5) or at(x, z):
                continue
            if rng.random() < .3 and known.query([x, z])[0] > 3.2:
                extra.append((x, z, rng.uniform(3.2, 5.6), int(pick(look["woodKinds"], 1)[0])))
            else:
                extra.append((x, z, rng.uniform(1.3, 2.7), THICKET))
trees = np.vstack([raw, np.array(extra).reshape(-1, 4)])
if stands:                                                # keep signs readable
    trees = trees[cKDTree(np.array(stands)).query(trees[:, :2])[0] > 3.5]
for x, z, r_ in look.get("clear", []):                     # room for the landmarks
    trees = trees[np.hypot(trees[:, 0] - x, trees[:, 1] - z) > r_]
if look.get("farmhouses"):                                 # a clearing round every house
    trees = trees[cKDTree(np.array([p.mean(0) for p in polys])).query(trees[:, :2])[0] > 15]

# ---------------------------------------------------------------- fences, cattle and hay
fences, cattle, bales = [], [], []
seen = [q for f in added_fences if f["k"] not in ("hedge", "screen", "guard") for q in np.array(f["p"]).reshape(-1, 3)[:, :2]]
seen = cKDTree(np.array(seen)) if seen else None          # a fence noted on the street replaces the one supposed here
for a, b, sides, what in look.get("fences", []):
    for sd in ((-1, 1) if sides == 0 else (sides,)):
        run, gap = [], 5.0 if what == "wall" else 2.6
        for s in np.append(np.arange(a * 1000, b * 1000, gap), -1):
            j = int(s / step) % N
            c = C[j] + R[j] * sd * (hw + (4.0 if what == "wall" else 5.4))
            ok = s >= 0 and tree_c.query(c)[0] > hw + 3.4 and not on_street(c, 1.4) and not at(*c) and height(*c) > .3 and not (seen and seen.query(c)[0] < 8)
            if ok:
                run += [round(c[0], 2), round(c[1], 2), round(float(height(*c)), 2)]
            if (not ok or len(run) >= 3 * 32) and run:
                if len(run) >= 9:
                    fences.append(dict(k=what, p=run))
                run = run[-3:] if ok else []
if fences:
    trees = trees[cKDTree(np.vstack([np.array(f["p"]).reshape(-1, 3)[:, :2] for f in fences])).query(trees[:, :2])[0] > 1.7]
for x, z, r_ in felled:
    trees = trees[np.hypot(trees[:, 0] - x, trees[:, 1] - z) > r_]
if placer.new:
    trees = trees[~placer.inside_new(trees[:, :2], 3)]
if placer.drives:
    trees = trees[~placer.on_drive(trees[:, :2])]
beside = tree_c.query(trees[:, :2])[0] < 60
trees = trees[~np.array([bool(b) and placer.indoors(t) for b, t in zip(beside, trees)])]
if placer.trees:                                           # trees noted one by one replace whatever the photo suggested there
    own = np.array(placer.trees, float)
    trees = np.vstack([trees[cKDTree(own[:, :2]).query(trees[:, :2])[0] > 4], own])
if added_fences:
    fences += added_fences
near = cKDTree(trees[:, :2])


def pasture(x, z, room):
    v = photo[int(np.clip(z + SZ / 2, 0, SZ - 1)), int(np.clip(x + SX / 2, 0, SX - 1))].mean()
    return near.query([x, z])[0] > room and tree_c.query([x, z])[0] > hw + 9 and not on_street([x, z], 3) and not at(x, z) and not placer.indoors((x, z)) and v > 82   # ponds and woods are dark


for out, name, room, apart in ((cattle, "cattle", 4, 2.6), (bales, "bales", 5, 9)):
    for km_, sd, count, o0, o1 in look.get(name, []):
        n0 = len(out)
        for _ in range(count * 25):
            j = int((km_ * 1000 + rng.normal(0, 38)) / step) % N
            x, z = C[j] + R[j] * sd * rng.uniform(hw + o0, hw + o1)
            if len(out) - n0 < count and pasture(x, z, room) and all(math.hypot(x - q[0], z - q[1]) > apart for q in out[n0:]):
                out.append([round(float(x), 1), round(float(z), 1), round(float(rng.uniform(0, 6.28)), 2)])
planted = cKDTree(np.array(placer.on_median)).query(trees[:, :2])[0] < .3 if placer.on_median else np.zeros(len(trees), bool)
trees = trees[(tree_c.query(trees[:, :2])[0] > hw + 2.2) | planted]
np.round(trees * [1 / course["treeUnit"], 1 / course["treeUnit"], 10, 1]).astype("<i2").tofile(OUT / "trees.bin")

# ---------------------------------------------------------------- courts, pools, playgrounds, greens and towers
grounds, towers = [], [[*q, "mast"] for q in look.get("towers", [])]   # [x, z, height] of masts the map lacks
for e in load(RAW / "osm.json")["elements"] + (load(RAW / "places.json")["elements"] if (RAW / "places.json").exists() else []):
    t, g, o = e.get("tags", {}), e.get("geometry"), course["origin"]
    xy = lambda q: ((q["lon"] - o["lon"]) * o["mx"], -(q["lat"] - o["lat"]) * o["my"])
    if t.get("man_made") in ("tower", "mast", "communications_tower") or t.get("aeroway") == "control_tower":
        c = xy(g[0] if g else e.get("center", e) if "lat" in e.get("center", e) else dict(lat=0, lon=0))
        if hw + 12 < tree_c.query(c)[0] < 900:
            towers.append([round(c[0], 1), round(c[1], 1), round(float(re.sub("[^0-9.]", "", t.get("height", "")) or 45), 1), "control" if "aeroway" in t else t.get("tower:type", "mast")])
        continue
    what = t.get("golf") if t.get("golf") in ("green", "bunker", "tee") else "pool" if t.get("leisure") == "swimming_pool" else "playground" if t.get("leisure") == "playground" else t.get("sport", "").split(";")[0] if t.get("leisure") == "pitch" else "sand" if t.get("natural") in ("beach", "sand") else None
    if not what or not g or len(g) < 4 or g[0] != g[-1]:
        continue
    p = np.array([xy(q) for q in g[:-1]])
    if len(p) > 60:
        p = p[:: len(p) // 40]
    away = tree_c.query(p)[0].min()
    if away < hw + 5 or away > (120 if what == "pool" else 420):
        continue
    level = np.vstack([p.mean(0) + (np.roll(p, k, 0) * w + p * (1 - w) - p.mean(0)) * f for f in (1, .75, .5, .25) for k, w in ((0, 0), (1, .33), (1, .67))]) if what in ("tennis", "pickleball", "basketball") else p   # a flat court has to clear the ground under all of it
    grounds.append(dict(t=what, p=np.round(p, 1).ravel().tolist(), y=round(float(np.max(height(level[:, 0], level[:, 1]))), 2)))
grounds += placer.grounds
if grounds:                                               # nothing grows on a court or in a pool
    lots, paved = [Image.new("L", (int(SX) + 1, int(SZ) + 1)) for _ in range(2)]
    dl, dp = ImageDraw.Draw(lots), ImageDraw.Draw(paved)
    for q in grounds:
        if detail.grassy(q):
            continue
        (dp if q["t"] == "plain" else dl).polygon([(q["p"][n] + SX / 2, q["p"][n + 1] + SZ / 2) for n in range(0, len(q["p"]), 2)], fill=1)
    lots = ndimage.binary_dilation(np.array(lots), iterations=2)
    now = np.fromfile(OUT / "trees.bin", "<i2").reshape(-1, 4)
    iz, ix = (now[:, 1] * course["treeUnit"] + SZ / 2).astype(int), (now[:, 0] * course["treeUnit"] + SX / 2).astype(int)
    ok, at_ = (iz >= 0) & (iz < lots.shape[0]) & (ix >= 0) & (ix < lots.shape[1]), (np.clip(iz, 0, lots.shape[0] - 1), np.clip(ix, 0, lots.shape[1] - 1))
    bush = np.isin(now[:, 3], [PALMETTO, THICKET])        # trees do stand in paving, bushes do not
    now[~(ok & (lots[at_] | bush & np.array(paved)[at_].astype(bool)))].tofile(OUT / "trees.bin")

buildings = [b for b in buildings if b["s"] != "drop"]
compact = dict(separators=(",", ":"), ensure_ascii=False)
(OUT / "buildings.json").write_text(json.dumps(buildings, **compact), encoding="utf8")
# Which stretches run on a one-way carriageway, for the lane markings. Short gaps at junctions are bridged.
ways, ONE = [], {"yes": 1, "1": 1, "true": 1, "-1": -1}
for e in load(RAW / "osm.json")["elements"]:
    t = e.get("tags", {})
    if e.get("type") == "way" and "geometry" in e and t.get("highway") in ("motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "primary_link", "secondary_link", "tertiary_link", "trunk_link"):
        g = detail.Placer.dense(np.array([xy(q) for q in e["geometry"]]), 3)
        ways.append(np.column_stack([g, np.gradient(g, axis=0), np.full(len(g), ONE.get(t.get("oneway"), 1 if t.get("junction") == "roundabout" else 0))]))
ways = np.vstack(ways)
dist, idx = cKDTree(ways[:, :2]).query(C, k=6)
flow = np.zeros(N, int)
for i in range(N):
    for d_, j in zip(dist[i], idx[i]):
        cos = ways[j, 2:4] @ T[i] / max(np.hypot(*ways[j, 2:4]), 1e-6)
        if d_ < 8 and abs(cos) > .85:
            flow[i] = int(ways[j, 4] * np.sign(cos))
            break
runs = [[a, b] for a, b in zip(np.flatnonzero(np.diff(flow, prepend=0) != 0), np.append(np.flatnonzero(np.diff(flow, prepend=0) != 0)[1:], N))]
runs, one_way = [(a, b, int(flow[a])) for a, b in runs if flow[a]], []
runs = [q for k, q in enumerate(runs) if not (0 < k < len(runs) - 1 and (q[1] - q[0]) * step < 70 and runs[k - 1][2] == runs[k + 1][2] == -q[2])]     # crossing a street
for a, b, way in runs:
    if one_way and one_way[-1][2] == way and (a - one_way[-1][1]) * step < 90:
        one_way[-1][1] = b
    else:
        one_way.append([a, b, way])
one_way = [[round(float(a * step) / 1000, 3), round(float(b * step) / 1000, 3), way] for a, b, way in one_way if (b - a) * step > 70]
print("one-way:", one_way)
scenery = dict(oneWay=one_way, cuts=placer.cuts(roads), grounds=grounds, towers=towers, signs=signs, canopies=canopies, surfaces=look.get("surfaces", []), lights=look.get("lights", []), billboards=look.get("billboards", []), landmarks=look.get("landmarks", []), fences=fences, cattle=cattle, bales=bales, props=placer.props)
(OUT / "scenery.json").write_text(json.dumps(scenery, **compact), encoding="utf8")
print(f"{CID}: {len(grounds)} courts, pools and greens, {len(towers)} towers, {len(signs)} signs ({sum(s['k'] == 1 for s in signs)} on poles, {sum(s['k'] == 2 for s in signs)} at parks), {len(canopies)} canopies, "
      f"{sum(b['s'] == 'shop' for b in buildings)} shops, roofs {({k: sum(b.get('r') == k for b in buildings) for k in 'ghcf'})}, trees by kind {np.bincount(trees[:, 3].astype(int), minlength=16).tolist()}, {len(fences)} fence runs, {len(cattle)} cattle, {len(bales)} bales")
