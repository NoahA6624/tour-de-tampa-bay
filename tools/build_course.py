"""Turn raw map data into the compact files the app loads.

    python tools/build_course.py prologue      ->  public/courses/prologue/  (then runs dress_course.py)

World frame: metres, x = east, z = south (three.js right-handed, y up), origin at the bbox centre.
"""
import json, math, pathlib, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance
from scipy import ndimage

from racing_line import racing_line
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
COLOUR_ONLY = cfg.get("aerialSource") == "cache"
if COLOUR_ONLY:                                            # about 2 m per pixel: enlarge so the tree filters keep their scale
    photo = Image.open(RAW / "aerial.png").convert("RGB")
    aerial = np.array(photo.resize((photo.width * 2, photo.height * 2), Image.BICUBIC))
else:
    nx, ny = cfg["aerialGrid"]
    tiles = {(i, j): np.array(Image.open(RAW / f"naip_{i}_{j}.tif")) for i in range(nx) for j in range(ny)}
    th_ = min(t_.shape[0] for t_ in tiles.values())        # the service can round a tile one row taller
    aerial = np.vstack([np.hstack([tiles[i, j][:th_] for i in range(nx)]) for j in reversed(range(ny))])
dem = np.array(Image.open(RAW / "dem.tif")).astype(np.float32)
_bad = ~(np.abs(dem) < 110)                               # NaN, infinite or absurd: no ground in Florida is above 106 m
if _bad.any():
    dem = dem[tuple(ndimage.distance_transform_edt(_bad, return_distances=False, return_indices=True))]
elements = json.loads((RAW / "osm.json").read_text(encoding="utf8"))["elements"]
dem_water = ndimage.binary_opening(dem < 0.12, iterations=2)

# ---------------------------------------------------------------- centreline
route = json.loads((RAW / "route.json").read_text(encoding="utf8"))
route = route.get("route", route)
P = np.column_stack(to_xz([p["x"] for p in route["track_points"]], [p["y"] for p in route["track_points"]]))
_dist = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))]) / 1000
for km0, km1 in cfg.get("cut", []):                        # planner artefacts nobody would race, in km along the original route
    P, _dist = P[(_dist <= km0) | (_dist >= km1)], _dist[(_dist <= km0) | (_dist >= km1)]


def despike(p):
    """Drop duplicate points and short out-and-back spikes left by the route planner, but keep real turnarounds."""
    p = [np.array(q) for q in p]
    i = 0
    while i < len(p) and len(p) > 3:
        n = len(p)
        a, b, c = p[i - 1], p[i], p[(i + 1) % n]
        u, v = b - a, c - b
        lu, lv = np.hypot(*u), np.hypot(*v)
        drop = lu < 1.5
        if not drop and lv > 0 and np.dot(u, v) / (lu * lv) < -.5:
            # How far does the way back retrace the way out? Real turnarounds do so for a long way.
            back, legs = 0.0, 0.0
            for k in range(1, 40):
                q, prev = p[(i + k) % n], p[(i + k - 1) % n]
                legs += np.hypot(*(q - prev))
                near = min(np.hypot(*(q - (p[i - m] + (p[i - m - 1] - p[i - m]) * t))) for m in range(0, 30) for t in (0, .25, .5, .75))
                if near > 14 or legs > 120:
                    break
                back = legs
            drop = back < 45 and legs <= 120
        if drop:
            p.pop(i)
            i = max(0, i - 2)
        else:
            i += 1
    return np.array(p)


P = despike(P)


def split_carriageways(p, shift):
    """Where the route uses one road in both directions, ride each way on its own side, as on a dual carriageway."""
    q, st = resample(np.vstack([p, p[:1]]), 4.0)
    n = len(q)
    t = np.roll(q, -3, 0) - np.roll(q, 3, 0)
    t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
    tree, mask = cKDTree(q), np.zeros(n)
    for i, near in enumerate(tree.query_ball_point(q, 13)):
        for j in near:
            if min(abs(i - j), n - abs(i - j)) > 6 and np.dot(t[i], t[j]) < -.8:
                mask[i] = 1
                break
    mask = ndimage.binary_closing(np.r_[mask, mask, mask] > 0, iterations=8)[n:2 * n]
    lab, cnt = ndimage.label(mask)
    for k in range(1, cnt + 1):                            # ignore brushes shorter than 60 m
        if (lab == k).sum() * st < 60:
            mask[lab == k] = False
    # Measure from the middle of the two tracks, so roads already drawn as separate carriageways are not pushed further.
    off = np.zeros(n)
    for i in np.nonzero(mask)[0]:
        nr = np.array([-t[i, 1], t[i, 0]])
        opp = [np.dot(q[j] - q[i], nr) for j in tree.query_ball_point(q[i], 26) if np.dot(t[i], t[j]) < -.8]
        gap = -np.median(opp) if opp else 0                # how far right of the other direction we already are
        off[i] = max(0, shift - max(gap, 0)) / 2 if gap >= 0 else (shift - gap) / 2
    off = ndimage.gaussian_filter1d(off, 4, mode="wrap")
    print(f"shared road split into two carriageways: {mask.sum() * st / 1000:.1f} km")
    q = q + np.column_stack([-t[:, 1], t[:, 0]]) * off[:, None]
    # Ease kinks where a turning loop joins its approach: nothing tighter than about 8 m on the centre line.
    q, _ = resample(np.vstack([q, q[:1]]), 2.0)
    for _ in range(400):
        a, c = np.roll(q, 2, 0), np.roll(q, -2, 0)
        turn = np.abs((q - a)[:, 0] * (c - q)[:, 1] - (q - a)[:, 1] * (c - q)[:, 0])
        k = 2 * turn / np.maximum(np.hypot(*(q - a).T) * np.hypot(*(c - q).T) * np.hypot(*(c - a).T), 1e-6)
        back = np.einsum("ij,ij->i", q - a, c - q) < 0
        tight = ndimage.binary_dilation((k > 1 / 8) | back, iterations=4)
        if not ((k > 1 / 8) | back).any():
            break
        q[tight] = (q * .5 + (np.roll(q, 1, 0) + np.roll(q, -1, 0)) * .25)[tight]
    return q


def resample(line, step):
    c = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(line, axis=0).T))])
    n = round(c[-1] / step)
    s = np.arange(n) * c[-1] / n
    return np.column_stack([np.interp(s, c, line[:, 0]), np.interp(s, c, line[:, 1])]), c[-1] / n


if cfg.get("terrainCell"):                                 # courses with out-and-back roads
    P = split_carriageways(P, 2 * cfg["roadHalfWidth"] + 1.6)
closed = np.vstack([P, P[:1]])
seg = np.hypot(*np.diff(closed, axis=0).T)
cum = np.concatenate([[0], np.cumsum(seg)])


C, _ = resample(closed, STEP)
C = ndimage.gaussian_filter1d(C, 2.2, axis=0, mode="wrap")
C, step = resample(np.vstack([C, C[:1]]), STEP)
N = len(C)
T = np.roll(C, -1, 0) - np.roll(C, 1, 0)
T /= np.hypot(*T.T)[:, None]
NRM = np.column_stack([-T[:, 1], T[:, 0]])           # points to the rider's right
raw_y = sample(dem, C[:, 0], C[:, 1])
# The elevation data has bridges removed, so the road there dives to the water. Rebuild each deck as a gentle arch.
bridge = np.zeros(N, bool)
for e in elements:
    t = e.get("tags", {})
    if t.get("bridge") and t.get("highway") in ("trunk", "primary", "secondary", "tertiary", "residential", "unclassified"):
        g = geom(e)
        dd = [np.hypot(*(C - q_).T) for q_ in np.vstack([g[:1], g.mean(0)[None], g[-1:]])]
        for i in np.nonzero(np.min(dd, 0) < 9)[0]:
            if min(abs(np.dot(T[i], (g[-1] - g[0]) / max(np.hypot(*(g[-1] - g[0])), 1e-6))), 1) > .8:
                bridge[i] = True
bridge |= raw_y < .15
bridge = ndimage.binary_closing(np.r_[bridge, bridge, bridge], iterations=12)[N:2 * N]
decks = []
lab, cnt = ndimage.label(bridge)
for k in range(1, cnt + 1):
    i = np.nonzero(lab == k)[0]
    if len(i) * step < 12:
        continue
    a, b = max(0, i[0] - 22), min(N - 1, i[-1] + 22)      # 45 m ramps either side
    span = np.arange(a, b + 1)
    u = (span - a) / max(1, b - a)
    rise = 1.0 + min(2.6, len(i) * step / 55)
    raw_y[span] = raw_y[a] + (raw_y[b] - raw_y[a]) * u + rise * np.sin(np.pi * u) ** 1.3
    decks.append([int(i[0]), int(i[-1])])
    print(f"bridge at km {i[0] * step / 1000:.2f}, {len(i) * step:.0f} m long, {raw_y[span].max():.1f} m high")
for km0, km1 in cfg.get("regrade", []):                    # where the survey blends buildings on both sides into the street
    a, b = int(km0 * 1000 / step), int(km1 * 1000 / step)
    raw_y[a:b + 1] = np.linspace(raw_y[a], raw_y[b], b - a + 1)
elev = ndimage.gaussian_filter1d(raw_y, 14, mode="wrap")
elev = np.maximum(elev, 0.6)

off, curv = racing_line(C[:, 0], C[:, 1], cfg["roadHalfWidth"])

course = dict(id=cfg["id"], name=cfg["name"], stage=cfg["stage"], closedLoop=cfg["closedLoop"], step=step, length=step * N,
              roadHalfWidth=cfg["roadHalfWidth"], origin=dict(lon=CLON, lat=CLAT, mx=MX, my=MY), size=[SIZE_X, SIZE_Z],
              criterium=cfg.get("criterium", False), rural=cfg.get("rural", False), city=cfg.get("city", "St. Petersburg"), segments=cfg["segments"], timeChecks=cfg.get("timeChecks", []), bridges=decks,
              x=np.round(C[:, 0], 2).tolist(), z=np.round(C[:, 1], 2).tolist(), y=np.round(elev, 3).tolist(),
              line=np.round(off, 2).tolist(), curv=np.round(curv, 5).tolist())
tree_c = cKDTree(C)

# ---------------------------------------------------------------- terrain: 6 m grid, centimetres, road corridor levelled
CELL = cfg.get("terrainCell", 6)
GW, GH = round(SIZE_X / CELL) + 1, round(SIZE_Z / CELL) + 1
gx, gz = np.meshgrid(np.linspace(-.5, .5, GW) * SIZE_X, np.linspace(-.5, .5, GH) * SIZE_Z)
ground = sample(ndimage.gaussian_filter(np.where(dem_water, -2.2, np.maximum(dem, .45)), .8), gx, gz)
d, i = tree_c.query(np.column_stack([gx.ravel(), gz.ravel()]))
d, i = d.reshape(gx.shape), i.reshape(gx.shape)
hw = cfg["roadHalfWidth"]
blend = np.clip((d - (hw + 7)) / 14, 0, 1)
land = ground > 0
on_deck = np.zeros(N, bool)
for a_, b_ in decks:
    on_deck[a_:b_ + 1] = True
wide = 7 + max(0, CELL - 6)
blend = np.clip((d - (hw + wide)) / 14, 0, 1)
ground = np.where((land | (d < hw + wide)) & ~(on_deck[i] & ~land), (elev[i] - .12) * (1 - blend) + ground * blend, ground)
np.round(ground * 100).astype("<i2").tofile(OUT / "terrain.bin")
course["terrain"] = [GW, GH]

# ---------------------------------------------------------------- aerial tiles and vegetation mask
rgb = photo.resize((3072, round(3072 * photo.height / photo.width)), Image.BICUBIC) if COLOUR_ONLY else Image.fromarray(aerial[..., :3])
rgb = ImageEnhance.Color(ImageEnhance.Contrast(rgb).enhance(1.05)).enhance(1.25)
TX, TZ = cfg.get("aerialOut", [2, 3])
tw, th = rgb.width // TX, rgb.height // TZ
for j in range(TZ):
    for i_ in range(TX):
        rgb.crop((i_ * tw, j * th, (i_ + 1) * tw, (j + 1) * th)).save(OUT / f"aerial_{i_}_{j}.jpg", quality=80)
course["aerial"] = [TX, TZ]
rgb.resize((896, round(896 * rgb.height / rgb.width)), Image.LANCZOS).save(OUT / "overview.jpg", quality=82)
r, g, bl = [aerial[..., n].astype(np.float32) for n in range(3)]
if COLOUR_ONLY:
    # No infrared: use greenness instead, scaled so .12 is again the edge of vegetation. Against real infrared on two
    # tiles of this course, about 75 % of what it marks is vegetation and it finds 57-74 % of what there is.
    ndvi = .12 + ((2 * g - r - bl) / (r + g + bl + 3) - .045) * 3
    ndvi[(r + g + bl) / 3 > 175] = 0
else:
    nir = aerial[..., 3].astype(np.float32)
    ndvi = (nir - r) / (nir + r + 1)
veg = np.clip((ndimage.gaussian_filter(ndvi, 1) - .05) / .15, 0, 1)
Image.fromarray((veg * 255).astype(np.uint8)).resize((1024, round(1024 * SIZE_Z / SIZE_X)), Image.BILINEAR).save(OUT / "veg.png")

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

buildings, canopies = [], []
for e in elements:
    t = e.get("tags", {})
    if t.get("building") == "roof" and e["type"] == "way":     # canopies would become solid blocks: they are drawn on columns
        p = geom(e)
        if len(p) > 3 and hw + 4 < tree_c.query(p)[0].min() < 260:
            canopies.append(dict(p=np.round(p[:-1], 1).ravel().tolist(), n=t.get("name", ""), t=t.get("amenity", "")))
        continue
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
        h = number(t.get("height"))
        if h and 8 < h < 45 and h % 1:
            # The bulk-imported heights here read about 7 m too tall: a one-storey Burger King is tagged 11.8 m.
            h = max(3.8, h - 7)
        h = h or (lv * 3.3 if lv else 4.5 if area < 300 else 5.5)
        if lv:
            h = min(max(h, lv * 2.9), lv * 4 + 3)
        h = cfg.get("heights", {}).get(t.get("name"), h)       # looked up where the map has none
        dist = tree_c.query(p)[0].min()
        if area < 18 or dist < hw + (1.5 if cfg.get("terrainCell") else -.5) or (dist > 260 and h < 9) or (dist > 900 and h < 22):
            continue
        base = float(np.percentile(sample(ground, p[:, 0], p[:, 1]), 20))
        if base < .1 and h < 20:                           # boat sheds and docks out over the water
            continue
        kind = t["building"]
        style = ("house" if kind in ("house", "detached", "residential", "garage", "shed", "duplex") or (h < 10 and area < 330)
                 else "garage" if kind in ("parking", "garages") or "arking" in t.get("name", "")
                 else "tower" if h > 24 else "mid")
        style = cfg.get("styles", {}).get(t.get("name"), style)
        b_ = dict(h=round(h, 1), y=round(base, 2), s=style, p=np.round(p, 1).ravel().tolist())
        if t.get("name"):
            b_["n"] = t["name"]
        # What it is and what its roof looks like, for dress_course.py.
        b_["t"] = next((t[k_] for k_ in ("shop", "amenity", "tourism", "building") if t.get(k_, "yes") != "yes"), "")
        if t.get("roof:shape"):
            b_["rs"] = t["roof:shape"]
        if lv:
            b_["lv"] = lv
        buildings.append(b_)
# Towers that stand on a lower building and are not drawn separately on the map: centre, half sizes, angle, height.
for name, x, z, w_, d_, deg, h in cfg.get("towers", []):
    a = np.linspace(0, 2 * np.pi, 16, endpoint=False)
    u, v, c_, s_ = np.cos(a) * w_, np.sin(a) * d_, math.cos(math.radians(deg)), math.sin(math.radians(deg))
    p = np.column_stack([x + u * c_ - v * s_, z + u * s_ + v * c_])
    buildings.append(dict(h=h, y=round(float(sample(ground, [x], [z])[0]), 2), s="tower", p=np.round(p, 1).ravel().tolist(), n=name))
(RAW / "built.json").write_text(json.dumps(dict(buildings=buildings, canopies=canopies), separators=(",", ":"), ensure_ascii=False), encoding="utf8")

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
canopy = (ndvi > .12) & (lum < (120 if COLOUR_ONLY else 105)) & (rough > (6 if COLOUR_ONLY else 9))          # tree crowns are dark and mottled, turf is smooth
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
# 16-bit positions: decimetres reach 3.2 km from the centre, so larger courses use a coarser unit.
unit = .1 if max(SIZE_X, SIZE_Z) < 6500 else .25
packed = np.round(trees * [1 / unit, 1 / unit, 10, 1])
assert np.abs(packed).max() < 32767, "tree positions do not fit"
packed.astype("<i2").tofile(RAW / "trees.bin")
course["treeUnit"] = unit

# ---------------------------------------------------------------- waterfront: moored boats and piers
dw = np.array(Image.fromarray(dem_water).resize((AW, AH), Image.NEAREST))
lab, cnt = ndimage.label(ndimage.binary_closing(dw & (lum > 135)))
boats, m1 = [], SIZE_X / AW
# Pale sand, sea walls and docks along the shore look like hulls from above: keep only boats that float clear of land.
afloat = ndimage.distance_transform_edt(ground < -.4) * SIZE_X / (GW - 1)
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
    length = min(length, 18)
    if length / 2 + 14 < tree_c.query([bx, bz])[0] < 900 and sample(afloat, [bx], [bz])[0] > beam / 2 + 1 \
            and sample(ground, [bx], [bz])[0] < -.1:
        boats.append([round(bx, 1), round(bz, 1), round(min(length, 18), 1), round(math.atan2(v_[1, 1], v_[0, 1]), 2)])
piers = [np.round(geom(e), 1).ravel().tolist() for e in elements
         if e["type"] == "way" and e.get("tags", {}).get("man_made") == "pier" and hw + 3 < tree_c.query(geom(e))[0].min() < 700
         and np.hypot(*(geom(e)[0] - geom(e)[-1])) > 2]
# ---------------------------------------------------------------- elevated highways beside the course
DECK, RAMP, VIEW = 8.5, 110, 420
spans = [(e, geom(e)) for e in elements if e["type"] == "way" and e.get("tags", {}).get("bridge")
         and e["tags"].get("highway") in ("motorway", "motorway_link")]
ends = [tuple(np.round(p_[k_], 1)) for _, p_ in spans for k_ in (0, -1)]
street = cKDTree(np.vstack([np.array(rd["p"]).reshape(-1, 3)[:, :2] for rd in roads] + [C]))
viaducts = []
for e, p in spans:
    c = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    s = np.linspace(0, c[-1], max(2, round(c[-1] / 8) + 1))
    q_ = np.column_stack([np.interp(s, c, p[:, 0]), np.interp(s, c, p[:, 1])])
    near = tree_c.query(q_)[0]
    if near.min() > VIEW:
        continue
    # An end that meets no other bridge comes down to the ground.
    up = np.ones(len(s))
    for end, away in ((0, s), (-1, c[-1] - s)):
        if ends.count(tuple(np.round(p[end], 1))) < 2:
            up = np.minimum(up, np.clip(away / min(RAMP, c[-1] * .8), 0, 1))
    floor = np.maximum(sample(ground, q_[:, 0], q_[:, 1]), .5)
    y = floor + .2 + (DECK - .2) * up * up * (3 - 2 * up)
    if (y - floor)[near < hw + 7].min(initial=99) < 5:
        print(f"skipped a ramp of {e['tags'].get('name', 'the interchange')} that would block the course")
        continue
    lanes = number(e["tags"].get("lanes")) or 1
    # Columns every 24 m or so, but never in a street.
    posts = [int(k_) for k_ in range(1, len(s) - 1, 3) if y[k_] - floor[k_] > 3 and near[k_] > hw + 3.5 and street.query(q_[k_])[0] > 5]
    viaducts.append(dict(w=round(lanes * 3.6 + 2.4, 1), p=np.round(np.column_stack([q_, y]), 2).ravel().tolist(), posts=posts))
print(f"elevated spans {len(viaducts)}")
(OUT / "water.json").write_text(json.dumps(dict(boats=boats, piers=piers, viaducts=viaducts), separators=(",", ":")), encoding="utf8")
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
ride_ = C + NRM * off[:, None]
dr.line(px(ride_) + px(ride_[:1]), fill=(255, 0, 0), width=2)
prev.save(RAW / "preview.png")
# Shops, signs, roofs and planting are a separate step, so they can change without touching the road.
subprocess.run([sys.executable, str(ROOT / "tools/dress_course.py"), cfg["id"]], check=True)
