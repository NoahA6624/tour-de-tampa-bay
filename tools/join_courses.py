"""Put the St. Pete Waterfront and the North Loop, which share streets, into one place for free rides.

    python tools/join_courses.py      ->  public/courses/st-pete/

The North Loop lends its frame, its photos and everything away from the waterfront. Around the waterfront course the
ground, houses, trees and signs are the waterfront's own, so it looks the way it does in its own race. The course files
of both stay as they are. Run it again after building or dressing either course, then tools/build_network.py st-pete.
"""
import json
from pathlib import Path

import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

HOME, GUEST, OUT = (Path("public/courses") / k for k in ("north-loop", "prologue", "st-pete"))
CHUNK = 400                                  # ground pieces are about this long, as in src/world/ground.ts
BOX = (-1500, 3200, -150, 6700)              # what has to have the waterfront's finer ground: x and z, from and to
CELL = 6
read = lambda d, f: json.loads((d / f"{f}.json").read_text(encoding="utf8"))
A, B = read(HOME, "course"), read(GUEST, "course")
SX, SZ = A["size"]
HW = A["roadHalfWidth"]
o, q = B["origin"], A["origin"]
KX, KZ = q["mx"] / o["mx"], q["my"] / o["my"]
DX, DZ = (o["lon"] - q["lon"]) * q["mx"], -(o["lat"] - q["lat"]) * q["my"]
move = lambda p: np.asarray(p, float) * [KX, KZ] + [DX, DZ]          # from the waterfront's frame to the North Loop's
unit = lambda v: v / max(float(np.hypot(*v)), 1e-9)

# ---------------------------------------------------------------- where the waterfront course has a road of its own
N, P = np.column_stack([A["x"], A["z"]]), move(np.column_stack([B["x"], B["z"]]))
YN, YP = np.array(A["y"]), np.array(B["y"])
n, m = len(N), len(P)
fine_n = np.vstack([N + (np.roll(N, -1, 0) - N) * t for t in np.arange(8) / 8]).reshape(8, n, 2).transpose(1, 0, 2).reshape(-1, 2)
tree_n = cKDTree(fine_n)
away = tree_n.query(P)[0] > 12
lab, count = ndimage.label(away)
own = []                                     # station it leaves at, station it is back at, and the same on the North Loop
paths = {}
for k in range(1, count + 1):
    i = np.nonzero(lab == k)[0]
    ends = []
    for at, step in ((i[0], -1), (i[-1], 1)):       # carry on straight until it meets the other road
        way = unit(P[at] - P[at - 4 * step])
        line = P[at] + way * np.arange(0, 60, .1)[:, None]
        far, near = tree_n.query(line)
        hit = int(np.argmax(far < .6))
        assert far[hit] < .6, f"no junction near {P[at]}"
        ends.append(int(round(near[hit] / 8)) % n)
    window = lambda at: np.arange(at - 15, at + 16)
    sa, sb = (int(w[np.argmin(np.hypot(*(P[w] - N[e]).T))]) for w, e in zip((window(i[0]), window(i[-1])), ends))
    body = np.vstack([N[ends[0]], P[i], N[ends[1]]])
    c = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(body, axis=0).T))])
    t = np.linspace(0, c[-1], sb - sa + 1)
    flat = np.column_stack([np.interp(t, c, body[:, a]) for a in (0, 1)])
    y = YP[sa:sb + 1].copy()
    ease = lambda s: (lambda u: u * u * (3 - 2 * u))(np.clip(1 - s / 40, 0, 1))
    y += (YN[ends[0]] - y[0]) * ease(t) + (YN[ends[1]] - y[-1]) * ease(c[-1] - t)
    own.append([sa, sb, *ends])
    paths[len(own) - 1] = np.column_stack([flat, y])
print("own roads (stations, and stations on the North Loop):", own)

# On shared streets the waterfront course takes the North Loop's line, so there is only one road there.
W, WY = P.copy(), YP.copy()
start = int(cKDTree(N).query(P[0])[1])
known = sorted([(0, start)] + [(s, e) for a, b, na, nb in own for s, e in ((a, na), (b, nb))])
known.append((m, start))
for (s0, e0), (s1, e1) in zip(known, known[1:]):
    mine = next((k for k, w in enumerate(own) if w[0] == s0), None)
    if mine is not None:
        W[s0:s1 + 1], WY[s0:s1 + 1] = paths[mine][:, :2], paths[mine][:, 2]
        continue
    gap = (e1 - e0 + n // 2) % n - n // 2
    u = (e0 + gap * np.arange(s1 - s0) / (s1 - s0)) % n
    j, f = u.astype(int), (u % 1)[:, None]
    W[s0:s1] = N[j] * (1 - f) + N[(j + 1) % n] * f
    WY[s0:s1] = YN[j] * (1 - f[:, 0]) + YN[(j + 1) % n] * f[:, 0]
print(f"the shared streets move by {np.hypot(*(W - P).T).max():.1f} m at most")

# ---------------------------------------------------------------- which of the two a spot takes after
tree_w = cKDTree(W)
alone = tree_w.query(N)[0] > 6                                       # the North Loop where the waterfront does not go
tree_a = cKDTree(N[alone])
nx, nz = (g * max(1, round(s / g / CHUNK)) for g, s in zip(A["aerial"], (SX, SZ)))
GW, GH = A["terrain"]
edge = lambda k, parts, cells, size: (round(k * (cells - 1) / parts + 1e-9) / (cells - 1) - .5) * size
cols = [k for k in range(nx) if edge(k + 1, nx, GW, SX) > BOX[0] and edge(k, nx, GW, SX) < BOX[2]]
rows = [k for k in range(nz) if edge(k + 1, nz, GH, SZ) > BOX[1] and edge(k, nz, GH, SZ) < BOX[3]]
chunks = [cols[0], rows[0], cols[-1] + 1, rows[-1] + 1]
X0, X1 = edge(chunks[0], nx, GW, SX), edge(chunks[2], nx, GW, SX)
Z0, Z1 = edge(chunks[1], nz, GH, SZ), edge(chunks[3], nz, GH, SZ)
print(f"finer ground from {X0:.0f}, {Z0:.0f} to {X1:.0f}, {Z1:.0f}")


def share(p):
    """1 where a spot takes after the waterfront, 0 where it takes after the North Loop, with a soft change between."""
    p = np.asarray(p, float).reshape(-1, 2)
    v = np.clip((tree_a.query(p)[0] - tree_w.query(p)[0]) / 40 + .5, 0, 1)
    inner = np.minimum.reduce([p[:, 0] - X0, X1 - p[:, 0], p[:, 1] - Z0, np.full(len(p), 1e9) if Z1 > SZ / 2 - 1 else Z1 - p[:, 1]])
    return np.minimum(v, np.clip(inner / 60, 0, 1))


guest = lambda p: share(p) > .5

# ---------------------------------------------------------------- ground
sheet = lambda d, c: np.fromfile(d / "terrain.bin", "<i2").reshape(c["terrain"][::-1]) / 100
ga, gb = sheet(HOME, A), sheet(GUEST, B)


def pick(g, p, size, mid=(0, 0)):
    u = [((p[:, a] - mid[a]) / size[a] + .5) * (g.shape[1 - a] - 1) for a in (0, 1)]
    return ndimage.map_coordinates(g, [u[1], u[0]], order=1, mode="nearest")


mid, size_b = [DX, DZ], [B["size"][0] * KX, B["size"][1] * KZ]
from_a, from_b = lambda p: pick(ga, p, (SX, SZ)), lambda p: pick(gb, p, size_b, mid)
roads_xz = np.vstack([N] + [paths[k][:, :2] for k in paths])
roads_y = np.concatenate([YN] + [paths[k][:, 2] for k in paths])
tree_r = cKDTree(roads_xz)


def ground(p, wide):
    """Both surveys, blended, with the land beside every road level with it."""
    w = share(p)
    g = from_a(p) * (1 - w) + from_b(p) * w
    d, i = tree_r.query(p)
    keep = np.clip((d - HW - wide) / 14, 0, 1)
    dry = (g > 0) | (d < HW + wide)
    return np.where((w > 0) & dry, (roads_y[i] - .12) * (1 - keep) + g * keep, g)


fw, fh = round((X1 - X0) / CELL) + 1, round((Z1 - Z0) / CELL) + 1
fx, fz = np.meshgrid(np.linspace(X0, X1, fw), np.linspace(Z0, Z1, fh))
fine = np.round(ground(np.column_stack([fx.ravel(), fz.ravel()]), 7).reshape(fh, fw) * 100).astype("<i2")
gx, gz = np.meshgrid(np.linspace(-.5, .5, GW) * SX, np.linspace(-.5, .5, GH) * SZ)
near = (gx >= X0) & (gx <= X1) & (gz >= Z0) & (gz <= Z1)
base = ga.copy()
base[near] = ground(np.column_stack([gx[near], gz[near]]), 10)
fine_m, base = fine / 100, np.round(base * 100).astype("<i2")


def height(p):
    p = np.asarray(p, float).reshape(-1, 2)
    inside = (p[:, 0] >= X0) & (p[:, 0] <= X1) & (p[:, 1] >= Z0) & (p[:, 1] <= Z1)
    return np.where(inside, pick(fine_m, p, (X1 - X0, Z1 - Z0), ((X0 + X1) / 2, (Z0 + Z1) / 2)), pick(base / 100, p, (SX, SZ)))


# ---------------------------------------------------------------- everything that stands on it
def flat(p, stride=2):
    """The spots of an outline stored as one long list."""
    return np.asarray(p, float).reshape(-1, stride)[:, :2]


def put(p, stride=2, decimals=2):
    q_ = np.asarray(p, float).reshape(-1, stride).copy()
    q_[:, :2] = move(q_[:, :2])
    return np.round(q_, decimals).ravel().tolist()


clear = lambda p, room: cKDTree(roads_xz).query(np.asarray(p, float).reshape(-1, 2))[0].min() > room
dropped = {}


def join(name, ours, theirs, where, shift, lift=None, room=None):
    """What is near the North Loop from its own list and what is near the waterfront from the other, set down on the joined ground."""
    out = []
    for from_guest, items in ((False, ours), (True, theirs)):
        for it in items:
            it = shift(it) if from_guest else it
            at = where(it)
            c = at.mean(0)
            if guest(c)[0] != from_guest:
                continue
            if room is not None and share(c)[0] > 0 and not clear(at, room):
                dropped[name] = dropped.get(name, 0) + 1
                continue
            if lift and share(c)[0] > 0:
                it = lift(it, (from_b if from_guest else from_a))
            out.append(it)
    print(f"{name}: {len(out)} ({len(ours)} and {len(theirs)} before)")
    return out


def raise_y(it, old):
    c = [[it["x"], it["z"]]] if "x" in it else [flat(it["p"]).mean(0)]
    return {**it, "y": round(it["y"] + float(height(c)[0] - old(np.asarray(c, float))[0]), 2)}


def raise_p(it, old):
    q_ = np.asarray(it["p"], float).reshape(-1, 3).copy()
    q_[:, 2] += height(q_[:, :2]) - old(q_[:, :2])
    return {**it, "p": np.round(q_, 2).ravel().tolist()}


def spot(it):
    x, z = move([[it["x"], it["z"]]])[0]
    return {**it, "x": round(float(x), 2), "z": round(float(z), 2)}


outline = lambda it: {**it, "p": put(it["p"], decimals=1)}
line3 = lambda it: {**it, "p": put(it["p"], 3)}
point = lambda it: np.array([[it["x"], it["z"]]])
houses = join("buildings", read(HOME, "buildings"), read(GUEST, "buildings"), lambda b: flat(b["p"]), outline, raise_y, HW - .6)
sa, sb = read(HOME, "scenery"), read(GUEST, "scenery")
plain = lambda it: [*move([it[:2]])[0].round(2).tolist(), *it[2:]]
first = lambda it: np.array([it[:2]], float)


def lot(g):
    """A surface, and the triangles of a car park, which are stored as x, height and z."""
    g = outline(g)
    if g.get("m"):
        t = np.asarray(g["m"], float).reshape(-1, 3)[:, [0, 2, 1]]
        g["m"] = np.asarray(put(t, 3)).reshape(-1, 3)[:, [0, 2, 1]].ravel().tolist()
    return g


def raise_lot(g, old):
    g = raise_y(g, old)
    if g.get("m"):
        t = np.asarray(g["m"], float).reshape(-1, 3).copy()
        t[:, 1] += height(t[:, [0, 2]]) - old(t[:, [0, 2]])
        g["m"] = np.round(t, 2).ravel().tolist()
    return g


scenery = dict(
    oneWay=sa.get("oneWay", []), cuts=[], surfaces=sa["surfaces"], lights=sa["lights"], billboards=sa["billboards"], landmarks=sa["landmarks"], cattle=[], bales=[],
    grounds=join("grounds", sa["grounds"], sb["grounds"], lambda g: flat(g["p"]), lot, raise_lot),
    towers=join("towers", sa["towers"], sb["towers"], first, plain),
    signs=join("signs", sa["signs"], sb["signs"], point, spot, raise_y, HW + .3),
    canopies=join("canopies", sa["canopies"], sb["canopies"], lambda c: flat(c["p"]), outline, raise_y, HW),
    fences=join("fences", sa["fences"], sb["fences"], lambda f: flat(f["p"], 3), line3, raise_p, HW + .3),
    props=join("props", sa.get("props", []), sb.get("props", []), point, spot, raise_y, HW + .3))
sea_a, sea_b = read(HOME, "water"), read(GUEST, "water")
water = dict(boats=join("boats", sea_a["boats"], sea_b["boats"], first, plain), piers=join("piers", sea_a["piers"], sea_b["piers"], flat, put), viaducts=sea_a["viaducts"])

# Side streets change over point by point, with one point more so that no gap is left between the two.
streets = []
dist = lambda p: tree_r.query(p)[0]
for from_guest, d, cuts in ((False, HOME, sa.get("cuts", [])), (True, GUEST, sb.get("cuts", []))):
    lost = {}
    for r_, a, b in cuts:
        lost.setdefault(r_, set()).update(range(a, b + 1))
    for k, r in enumerate(read(d, "roads")):
        p = np.asarray(r["p"], float).reshape(-1, 3).copy()
        if from_guest:
            p[:, :2] = move(p[:, :2])
        ok = guest(p[:, :2]) == from_guest
        ok |= np.r_[ok[1:], False]
        ok[list(lost.get(k, []))] = False
        if share(p[:, :2]).max() > 0:                                # what one course took for a side street can be the other course
            far = dist(p[:, :2])
            ok &= (far > HW - 2) & ~(ndimage.uniform_filter1d((far < HW + 3).astype(float), 5) > .75)
            p[:, 2] += height(p[:, :2]) - (from_b if from_guest else from_a)(p[:, :2])
        lab, count = ndimage.label(ok)
        for j in range(1, count + 1):
            i = np.nonzero(lab == j)[0]
            if len(i) > 1:
                streets.append(dict(w=r["w"], c=r["c"], p=np.round(p[i], 2).ravel().tolist()))
print("side streets:", len(streets))

OUT.mkdir(exist_ok=True)
ua, ub = A["treeUnit"], B["treeUnit"]
for f in ("trees", "cover"):
    a, b = (np.fromfile(d / f"{f}.bin", "<i2").reshape(-1, 4).astype(float) for d in (HOME, GUEST))
    a[:, :2] *= ua
    b[:, :2] = move(b[:, :2] * ub)
    t = np.vstack([a[~guest(a[:, :2])], b[guest(b[:, :2])]])
    t = t[(share(t[:, :2]) == 0) | (dist(t[:, :2]) > HW + 1.9)]
    np.round(t / [ua, ua, 1, 1]).astype("<i2").tofile(OUT / f"{f}.bin")
    print(f"{f}: {len(t)} ({len(a)} and {len(b)} before)")
print("left out because they stand in a road:", dropped)

course = {**B, "origin": q, "size": A["size"], "terrain": A["terrain"], "aerial": A["aerial"], "treeUnit": ua,
          "x": np.round(W[:, 0], 2).tolist(), "z": np.round(W[:, 1], 2).tolist(), "y": np.round(WY, 3).tolist()}
photo = dict(base="courses/prologue/", grid=B["aerial"], size=np.round(size_b, 2).tolist(), mid=np.round(mid, 2).tolist())
joined = dict(course=course, surfaces=sb["surfaces"], lights=sb["lights"], own=own, fine=dict(chunks=chunks, grid=[fw, fh], photo=photo))
for name, v in dict(joined=joined, buildings=houses, scenery=scenery, roads=streets, water=water).items():
    (OUT / f"{name}.json").write_text(json.dumps(v, separators=(",", ":"), ensure_ascii=False), encoding="utf8")
base.tofile(OUT / "terrain.bin")
fine.tofile(OUT / "fine.bin")
