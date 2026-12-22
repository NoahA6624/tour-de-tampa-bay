"""Turn raw map data into the compact files the app loads.

    python tools/build_course.py prologue      ->  public/courses/prologue/

World frame: metres, x = east, z = south (three.js right-handed, y up), origin at the bbox centre.
"""
import json, math, pathlib, sys
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance
from scipy import ndimage
from scipy.spatial import cKDTree

ROOT = pathlib.Path(__file__).resolve().parent.parent
cfg = json.loads((ROOT / f"tools/courses/{sys.argv[1]}.json").read_text(encoding="utf8"))
RAW, OUT = ROOT / "data/raw" / cfg["id"], ROOT / "public/courses" / cfg["id"]
OUT.mkdir(parents=True, exist_ok=True)
LON0, LAT0, LON1, LAT1 = cfg["bbox"]
CLON, CLAT = (LON0 + LON1) / 2, (LAT0 + LAT1) / 2
phi = math.radians(CLAT)
MX = 111412.84 * math.cos(phi) - 93.5 * math.cos(3 * phi)          # metres per degree of longitude
MY = 111132.92 - 559.82 * math.cos(2 * phi) + 1.175 * math.cos(4 * phi)
SIZE_X, SIZE_Z = (LON1 - LON0) * MX, (LAT1 - LAT0) * MY
STEP = 2.0
rng = np.random.default_rng(7)


def to_xz(lon, lat):
    return (np.asarray(lon) - CLON) * MX, -(np.asarray(lat) - CLAT) * MY


def geom(e):
    g = e.get("geometry") or []
    return np.column_stack(to_xz([p["lon"] for p in g], [p["lat"] for p in g])) if g else np.zeros((0, 2))


def sample(grid, x, z, order=1):
    h, w = grid.shape
    return ndimage.map_coordinates(grid, [(np.asarray(z) / SIZE_Z + .5) * h - .5, (np.asarray(x) / SIZE_X + .5) * w - .5],
                                   order=order, mode="nearest")


# ---------------------------------------------------------------- rasters
nx, ny = cfg["aerialGrid"]
aerial = np.vstack([np.hstack([np.array(Image.open(RAW / f"naip_{i}_{j}.tif")) for i in range(nx)])
                    for j in reversed(range(ny))])
dem = np.array(Image.open(RAW / "dem.tif")).astype(np.float32)
elements = json.loads((RAW / "osm.json").read_text(encoding="utf8"))["elements"]
dem_water = ndimage.binary_opening(dem < 0.12, iterations=2)

# ---------------------------------------------------------------- centreline
route = json.loads((RAW / "route.json").read_text(encoding="utf8"))
route = route.get("route", route)
P = np.column_stack(to_xz([p["x"] for p in route["track_points"]], [p["y"] for p in route["track_points"]]))


def despike(p):
    """Drop duplicate points and the little out-and-back spikes the route planner leaves behind."""
    p = list(map(tuple, p))
    changed = True
    while changed:
        changed = False
        for i in range(len(p) - 1, -1, -1):
            a, b, c = np.array(p[i - 1]), np.array(p[i]), np.array(p[(i + 1) % len(p)])
            u, v = b - a, c - b
            lu, lv = np.hypot(*u), np.hypot(*v)
            if lu < 1.5 or lv < 1.5 or np.dot(u, v) / (lu * lv) < -0.5:
                p.pop(i)
                changed = True
                break
    return np.array(p)


P = despike(P)
closed = np.vstack([P, P[:1]])
seg = np.hypot(*np.diff(closed, axis=0).T)
cum = np.concatenate([[0], np.cumsum(seg)])


def resample(line, step):
    c = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(line, axis=0).T))])
    n = round(c[-1] / step)
    s = np.arange(n) * c[-1] / n
    return np.column_stack([np.interp(s, c, line[:, 0]), np.interp(s, c, line[:, 1])]), c[-1] / n


C, _ = resample(closed, STEP)
C = ndimage.gaussian_filter1d(C, 2.2, axis=0, mode="wrap")
C, step = resample(np.vstack([C, C[:1]]), STEP)
N = len(C)
T = np.roll(C, -1, 0) - np.roll(C, 1, 0)
T /= np.hypot(*T.T)[:, None]
NRM = np.column_stack([-T[:, 1], T[:, 0]])           # points to the rider's right
elev = ndimage.gaussian_filter1d(sample(dem, C[:, 0], C[:, 1]), 14, mode="wrap")
elev = np.maximum(elev, 0.6)

# Racing line: minimise bending inside the usable road (outside - apex - outside), as riders do.
# Minimising length instead would hug the inside kerb and make every corner far too tight.
limit, off = cfg["roadHalfWidth"] - 1.2, np.zeros(N)
for k, rounds in ((8, 4000), (4, 6000), (2, 3000)):
    for _ in range(rounds):
        q = C + NRM * off[:, None]
        near, far = np.roll(q, k, 0) + np.roll(q, -k, 0), np.roll(q, 2 * k, 0) + np.roll(q, -2 * k, 0)
        off = np.clip(off + .5 * np.einsum("ij,ij->i", (4 * near - far) / 6 - q, NRM), -limit, limit)
off = ndimage.gaussian_filter1d(off, 2, mode="wrap")
q = C + NRM * off[:, None]
a, b, c = np.roll(q, 4, 0), q, np.roll(q, -4, 0)
la, lb, lc = np.hypot(*(b - a).T), np.hypot(*(c - b).T), np.hypot(*(c - a).T)
cross = (b - a)[:, 0] * (c - b)[:, 1] - (b - a)[:, 1] * (c - b)[:, 0]
curv = ndimage.gaussian_filter1d(2 * cross / np.maximum(la * lb * lc, 1e-6), 1.5, mode="wrap")

course = dict(id=cfg["id"], name=cfg["name"], stage=cfg["stage"], closedLoop=cfg["closedLoop"], step=step, length=step * N,
              roadHalfWidth=cfg["roadHalfWidth"], origin=dict(lon=CLON, lat=CLAT, mx=MX, my=MY), size=[SIZE_X, SIZE_Z],
              segments=cfg["segments"],
              x=np.round(C[:, 0], 2).tolist(), z=np.round(C[:, 1], 2).tolist(), y=np.round(elev, 3).tolist(),
              line=np.round(off, 2).tolist(), curv=np.round(curv, 5).tolist())
tree_c = cKDTree(C)

# ---------------------------------------------------------------- terrain: 6 m grid, centimetres, road corridor levelled
GW, GH = round(SIZE_X / 6) + 1, round(SIZE_Z / 6) + 1
gx, gz = np.meshgrid(np.linspace(-.5, .5, GW) * SIZE_X, np.linspace(-.5, .5, GH) * SIZE_Z)
ground = sample(ndimage.gaussian_filter(np.where(dem_water, -2.2, np.maximum(dem, .45)), .8), gx, gz)
d, i = tree_c.query(np.column_stack([gx.ravel(), gz.ravel()]))
d, i = d.reshape(gx.shape), i.reshape(gx.shape)
hw = cfg["roadHalfWidth"]
blend = np.clip((d - (hw + 7)) / 14, 0, 1)
land = ground > 0
ground = np.where(land | (d < hw + 7), (elev[i] - .12) * (1 - blend) + ground * blend, ground)
np.round(ground * 100).astype("<i2").tofile(OUT / "terrain.bin")
course["terrain"] = [GW, GH]

# ---------------------------------------------------------------- aerial tiles and vegetation mask
rgb = Image.fromarray(aerial[..., :3])
rgb = ImageEnhance.Color(ImageEnhance.Contrast(rgb).enhance(1.05)).enhance(1.25)
TX, TZ = 2, 3
tw, th = rgb.width // TX, rgb.height // TZ
for j in range(TZ):
    for i_ in range(TX):
        rgb.crop((i_ * tw, j * th, (i_ + 1) * tw, (j + 1) * th)).save(OUT / f"aerial_{i_}_{j}.jpg", quality=80)
course["aerial"] = [TX, TZ]
r, g, bl, nir = [aerial[..., n].astype(np.float32) for n in range(4)]
ndvi = (nir - r) / (nir + r + 1)
veg = np.clip((ndimage.gaussian_filter(ndvi, 1) - .05) / .15, 0, 1)
Image.fromarray((veg * 255).astype(np.uint8)).resize((1024, 1194), Image.BILINEAR).save(OUT / "veg.png")

# ---------------------------------------------------------------- buildings
AW, AH = aerial.shape[1], aerial.shape[0]
blocked = Image.new("1", (AW // 2, AH // 2))
draw = ImageDraw.Draw(blocked)


def px(p):
    return [((x / SIZE_X + .5) * AW / 2, (z / SIZE_Z + .5) * AH / 2) for x, z in p]


def number(v):
    try:
        return float(str(v).split()[0].replace("m", ""))
    except (ValueError, IndexError):
        return None


for e in elements:                                          # nothing grows on pitches, stadiums or pools
    if e["type"] == "way" and e.get("tags", {}).get("leisure") in ("pitch", "stadium", "swimming_pool", "marina", "track"):
        if len(e["geometry"]) > 3:
            draw.polygon(px(geom(e)), fill=1)

buildings = []
for e in elements:
    t = e.get("tags", {})
    if "building" not in t:
        continue
    rings = [geom(e)] if e["type"] == "way" else [geom(m) for m in e["members"] if m.get("role") == "outer"]
    for p in rings:
        if len(p) < 4 or np.hypot(*(p[0] - p[-1])) > .5:
            continue
        p = p[:-1]
        draw.polygon(px(p), fill=1)
        area = np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]) / 2
        if area < 0:
            p = p[::-1]
        area = abs(area)
        lv = number(t.get("building:levels"))
        h = number(t.get("height")) or (lv * 3.3 if lv else 4.5 if area < 300 else 7)
        dist = tree_c.query(p)[0].min()
        if area < 18 or dist < hw - .5 or (dist > 260 and h < 9) or (dist > 900 and h < 22):
            continue
        base = float(np.percentile(sample(ground, p[:, 0], p[:, 1]), 20))
        kind = t["building"]
        style = ("house" if kind in ("house", "detached", "residential", "garage", "shed", "duplex") or (h < 10 and area < 330)
                 else "garage" if kind in ("parking", "garages") or "arking" in t.get("name", "")
                 else "tower" if h > 24 else "mid")
        b_ = dict(h=round(h, 1), y=round(base, 2), s=style, p=np.round(p, 1).ravel().tolist())
        if t.get("name"):
            b_["n"] = t["name"]
        buildings.append(b_)
(OUT / "buildings.json").write_text(json.dumps(buildings, separators=(",", ":"), ensure_ascii=False), encoding="utf8")

# ---------------------------------------------------------------- side streets
WIDTH = dict(motorway=11, trunk=11, primary=13, secondary=11, tertiary=10, residential=7.5, unclassified=8.5, service=4.5,
             living_street=6, motorway_link=6, primary_link=6, secondary_link=6)
roads = []
for e in elements:
    t = e.get("tags", {})
    w = WIDTH.get(t.get("highway"))
    if not w or t.get("tunnel") or t.get("bridge") or t.get("area") == "yes" or t.get("name") == "The St. Pete Pier":
        continue
    p = geom(e)
    if len(p) < 2:
        continue
    c = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    if c[-1] < 6:
        continue
    s = np.linspace(0, c[-1], max(2, int(c[-1] / 6) + 1))
    p = np.column_stack([np.interp(s, c, p[:, 0]), np.interp(s, c, p[:, 1])])
    dist = tree_c.query(p)[0]
    # Cut at the course edge (leaving a small overlap underneath it) and beyond useful viewing range.
    keep = (dist > hw - 2.0) & (dist < 280)
    # A road that hugs the course is the course itself, or its twin carriageway: drop those stretches.
    hug = ndimage.uniform_filter1d((dist < hw + 3).astype(float), 5) > .75
    keep &= ~hug
    run = []
    for ok, pt in list(zip(keep, p)) + [(False, None)]:
        if ok:
            run.append(pt)
        else:
            if len(run) > 1:
                q_ = np.array(run)
                y = sample(ground, q_[:, 0], q_[:, 1])
                if y.min() > .2:
                    roads.append(dict(w=w, c=t["highway"], p=np.round(np.column_stack([q_, y]), 2).ravel().tolist()))
            run = []
(OUT / "roads.json").write_text(json.dumps(roads, separators=(",", ":")), encoding="utf8")

# ---------------------------------------------------------------- trees from the near-infrared band
lum = (r + g + bl) / 3
rough = np.sqrt(np.maximum(ndimage.uniform_filter(lum ** 2, 7) - ndimage.uniform_filter(lum, 7) ** 2, 0))
canopy = (ndvi > .12) & (lum < 105) & (rough > 9)          # tree crowns are dark and mottled, turf is smooth
canopy = ndimage.binary_opening(canopy[::2, ::2])
canopy &= ~np.array(blocked)[:canopy.shape[0], :canopy.shape[1]]
m = SIZE_X / canopy.shape[1]
dt = ndimage.gaussian_filter(ndimage.distance_transform_edt(canopy), .7)
peak = (dt == ndimage.maximum_filter(dt, 5)) & (dt > .9)
iy, ix = np.nonzero(peak)
tx, tz = (ix / canopy.shape[1] - .5) * SIZE_X, (iy / canopy.shape[0] - .5) * SIZE_Z
rad = dt[iy, ix] * m
trees = [(x, z, max(2.2, min(rr * 1.25, 7)), 1 if rr < 2.3 and rng.random() < .55 else 0) for x, z, rr in zip(tx, tz, rad)]
osm_t = [to_xz(e["lon"], e["lat"]) for e in elements if e["type"] == "node" and e.get("tags", {}).get("natural") == "tree"]
trees += [(float(x), float(z), 4.0, 0) for x, z in osm_t]
trees = np.array(trees)
dist = tree_c.query(trees[:, :2])[0]
y = sample(ground, trees[:, 0], trees[:, 1])
keep = (y > .35) & (dist > hw + 2.2) & ((dist < 330) | ((dist < 700) & (rng.random(len(trees)) < .5)))
trees = trees[keep]
# Avenue planting seen along the real streets: tall palms on the waterfront, live oaks through Old Northeast.
avenue = []
isb = np.array(blocked)
for km0, km1, kind, gap in cfg.get("avenues", []):
    for s in np.arange(km0 * 1000, km1 * 1000, gap):
        n = int(s / step) % N
        for side in (-1, 1):
            o = hw + 4.6 + rng.uniform(-.4, .8)
            x, z = C[n] + NRM[n] * side * o + T[n] * rng.uniform(-2, 2)
            u, v = int((x / SIZE_X + .5) * AW / 2), int((z / SIZE_Z + .5) * AH / 2)
            if isb[v, u] or sample(ground, [x], [z])[0] < .35 or tree_c.query([x, z])[0] < hw + 3.2:
                continue
            avenue.append((x, z, rng.uniform(2.4, 3.0) if kind else rng.uniform(4, 5.5), 2 if kind else 0))
avenue = np.array(avenue).reshape(-1, 4)
# Thin natural trees that would overlap the avenue ones.
if len(avenue):
    trees = trees[cKDTree(avenue[:, :2]).query(trees[:, :2])[0] > 4]
trees = np.vstack([trees, avenue])
np.round(trees * [10, 10, 10, 1]).astype("<i2").tofile(OUT / "trees.bin")

# ---------------------------------------------------------------- waterfront: moored boats and piers
dw = np.array(Image.fromarray(dem_water).resize((AW, AH), Image.NEAREST))
lab, cnt = ndimage.label(ndimage.binary_closing(dw & (lum > 135)))
boats, m1 = [], SIZE_X / AW
for k_, sl in enumerate(ndimage.find_objects(lab), 1):
    if max(sl[0].stop - sl[0].start, sl[1].stop - sl[1].start) > 60:
        continue
    yy, xx = np.nonzero(lab[sl] == k_)
    if not 14 < len(xx) * m1 * m1 < 170:
        continue
    x, z = (xx + sl[1].start) * m1, (yy + sl[0].start) * m1
    w_, v_ = np.linalg.eigh(np.cov(x, z))
    length, beam = 4 * math.sqrt(max(w_[1], .01)), 4 * math.sqrt(max(w_[0], .01))
    if length < 5 or length / max(beam, .5) < 1.7:
        continue
    bx, bz = x.mean() - SIZE_X / 2, z.mean() - SIZE_Z / 2
    if tree_c.query([bx, bz])[0] < 900:
        boats.append([round(bx, 1), round(bz, 1), round(min(length, 18), 1), round(math.atan2(v_[1, 1], v_[0, 1]), 2)])
piers = [np.round(geom(e), 1).ravel().tolist() for e in elements
         if e["type"] == "way" and e.get("tags", {}).get("man_made") == "pier" and tree_c.query(geom(e))[0].min() < 700
         and np.hypot(*(geom(e)[0] - geom(e)[-1])) > 2]
(OUT / "water.json").write_text(json.dumps(dict(boats=boats, piers=piers), separators=(",", ":")), encoding="utf8")
print(f"boats {len(boats)}, piers {len(piers)}")

(OUT / "course.json").write_text(json.dumps(course, separators=(",", ":"), ensure_ascii=False), encoding="utf8")
rmin = 1 / np.abs(curv).max()
print(f"{cfg['name']}: {step * N:.0f} m, elevation {elev.min():.1f}-{elev.max():.1f} m, tightest racing-line radius {rmin:.1f} m")
print(f"buildings {len(buildings)}, side streets {len(roads)}, trees {len(trees)} (avenue {len(avenue)}), terrain {GW}x{GH}")

# ---------------------------------------------------------------- overview picture for checking by eye
prev = rgb.resize((AW // 2, AH // 2))
dr = ImageDraw.Draw(prev)
for b_ in buildings:
    dr.polygon(px(np.array(b_["p"]).reshape(-1, 2)), outline=(255, 160, 0))
for t_ in trees:
    u, v = px([t_[:2]])[0]
    dr.ellipse((u - 1, v - 1, u + 1, v + 1), fill=[(0, 255, 0), (255, 255, 0), (255, 0, 255)][int(t_[3])])
for rd in roads:
    dr.line(px(np.array(rd["p"]).reshape(-1, 3)[:, :2]), fill=(120, 160, 255))
dr.line(px(q) + px(q[:1]), fill=(255, 0, 0), width=2)
prev.save(RAW / "preview.png")
