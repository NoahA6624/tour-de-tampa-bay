"""Turn the MakeHuman base mesh (CC0) into a cyclist: posed on the bike, dressed, and ready to animate.

    python tools/build_rider.py            ->  public/models/rider_road.bin, rider_tt.bin, rider.json

The raw files go in data/raw/makehuman (see README). The body is posed with MakeHuman's own 163-bone skin weights and
then "delta mush" smoothing, which keeps muscle volume where joints bend far. The app only has to move it a little from
there, with 19 bones, so shoulders and hips never have to fold.
"""
import json, pathlib, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import sparse

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / "data/raw/makehuman", ROOT / "public/models"
OUT.mkdir(parents=True, exist_ok=True)
SCALE = .1030                                              # decimetres to metres, for a 1.80 m rider

# ---------------------------------------------------------------- mesh, body type, skeleton
base = np.array([l.split()[1:4] for l in open(RAW / "base.obj") if l.startswith("v ")], float)
quads, grp = [], ""
for l in open(RAW / "base.obj"):
    if l[0] == "g":
        grp = l.split()[1]
    elif l[0] == "f" and grp == "body":
        quads.append([int(t.split("/")[0]) - 1 for t in l.split()[1:]])


def target(name):
    d = np.zeros_like(base)
    for l in open(RAW / f"{name}.target"):
        if l[0] != "#" and l.strip():
            i, *xyz = l.split()
            d[int(i)] = [float(v) for v in xyz]
    return d


lean = (.30 * target("universal-male-young-averagemuscle-minweight") + .42 * target("universal-male-young-maxmuscle-minweight")
        + .13 * target("universal-male-young-averagemuscle-averageweight") + .15 * target("universal-male-young-maxmuscle-averageweight")
        + .5 * target("male-young-averagemuscle-minweight-idealproportions"))
faces3 = [target(f"{n}-male-young") for n in ("caucasian", "african", "asian")]
mean = base + lean + faces3[0]
skel = json.loads((RAW / "default.mhskel").read_text())
bones = skel["bones"]
joint = lambda name: mean[skel["joints"][name]].mean(0) * SCALE
HEAD = {b: joint(v["head"]) for b, v in bones.items()}
TAIL = {b: joint(v["tail"]) for b, v in bones.items()}
order, todo = [], list(bones)
while todo:
    for b in list(todo):
        if bones[b]["parent"] is None or bones[b]["parent"] in order:
            order.append(b)
            todo.remove(b)
BI = {b: i for i, b in enumerate(order)}
W = np.zeros((len(base), len(order)))
for b, ws in json.loads((RAW / "default_weights.mhw").read_text())["weights"].items():
    for i, w in ws:
        W[int(i), BI[b]] = w
W /= np.maximum(W.sum(1), 1e-9)[:, None]


def group(b):
    """The app's bone for each MakeHuman bone."""
    s = b[-1] if b.endswith((".L", ".R")) else ""
    n = b.split(".")[0]
    for keys, g in (((("root", "pelvis", "spine05"), "pelvis")), (("spine04", "spine03"), "waist"), (("spine02", "spine01", "breast"), "chest"),
                    (("neck",), "neck"), (("clavicle", "shoulder"), "clav"), (("upperarm",), "upper"), (("lowerarm",), "fore"),
                    (("wrist", "metacarpal", "finger"), "hand"), (("upperleg",), "thigh"), (("lowerleg",), "shin"), (("foot", "toe", "metatars"), "foot")):
        if n.startswith(keys):
            return g + (s if g not in ("pelvis", "waist", "chest", "neck") else "")
    return "head"


APP = ["pelvis", "waist", "chest", "neck", "head"] + [g + s for g in ("clav", "thigh", "shin", "foot", "upper", "fore", "hand") for s in "LR"]
GW = np.zeros((len(base), len(APP)))
for b in order:
    GW[:, APP.index(group(b))] += W[:, BI[b]]


# ---------------------------------------------------------------- posing
def unit(v):
    return np.asarray(v, float) / np.linalg.norm(v)


def rot(axis, deg):
    a, t = unit(axis), np.radians(deg)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K


def frame(d, n):
    d = unit(d)
    n = unit(n - d * np.dot(n, d))
    return np.column_stack([n, d, np.cross(n, d)])


def turn(d0, n0, d1, n1):
    return frame(d1, n1) @ frame(d0, n0).T


def part(R, t):
    """Fraction t of a rotation."""
    a = np.arccos(np.clip((np.trace(R) - 1) / 2, -1, 1))
    if a < 1e-6:
        return np.eye(3)
    ax = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]]) / (2 * np.sin(a))
    return rot(ax, np.degrees(a) * t)


def elbow(a, b, la, lb, pole):
    d = b - a
    L = min(np.linalg.norm(d), (la + lb) * .998)
    d = unit(d)
    c = (la * la + L * L - lb * lb) / (2 * L)
    p = unit(pole - d * np.dot(pole, d))
    return a + d * c + p * np.sqrt(max(0, la * la - c * c))


X = np.array([1., 0, 0])
POSES = {
    # Forward lean of each part from upright, in degrees: pelvis, lower spine to upper spine, neck, head.
    "road": dict(hip=(1.068, -.172), pelvis=40, spine=[48, 55, 60, 65, 71], neck=[55, 37, 22], head=9, clav=(4, 2),
                 wrist=(.214, .962, .520), pole=(.55, -1, -.25), f=(-.10, -.20, .97), n=(-.80, -.60, -.05), curl=[(34, 48, 26), (42, 54, 30), (50, 60, 34), (54, 62, 36)], thumb=(6, 12, 22)),
    "tt": dict(hip=(1.070, -.150), pelvis=50, spine=[58, 65, 70, 75, 81], neck=[64, 46, 31], head=14, clav=(9, 8),
               wrist=(.050, 1.018, .672), pole=(.18, -1, .10), f=(-.02, -.12, .99), n=(-.97, -.22, -.05), curl=[(52, 74, 40), (56, 78, 42), (60, 80, 44), (62, 80, 46)], thumb=(4, 14, 26)),
}


def pose(P):
    R, pos = {}, {}
    # trunk
    lean_of = {"root": P["pelvis"], "spine05": P["spine"][0], "spine04": P["spine"][1], "spine03": P["spine"][2], "spine02": P["spine"][3], "spine01": P["spine"][4],
               "neck01": P["neck"][0], "neck02": P["neck"][1], "neck03": P["neck"][2], "head": P["head"]}
    hip0 = (HEAD["upperleg01.L"] + HEAD["upperleg01.R"]) / 2
    for b in order:
        par = bones[b]["parent"]
        R[b] = rot(X, lean_of[b]) if b in lean_of else np.eye(3) if par is None else R[par]
        s = 1 if b.endswith(".L") else -1
        if b.startswith("clavicle"):                       # shoulders roll forwards and up a little
            R[b] = rot(R[par] @ np.array([0, 1., 0]), -s * P["clav"][0]) @ rot(R[par] @ np.array([0, 0, 1.]), s * P["clav"][1]) @ R[par]
        if par is None:
            pos[b] = np.array([0, P["hip"][0], P["hip"][1]]) - R[b] @ (hip0 - HEAD[b])
        else:
            pos[b] = pos[par] + R[par] @ (HEAD[b] - HEAD[par])
    for s, S in ((1, "L"), (-1, "R")):
        m = np.array([s, 1, 1])
        # leg, half way round the pedal stroke
        h0, k0, a0 = HEAD[f"upperleg01.{S}"], HEAD[f"lowerleg01.{S}"], HEAD[f"foot.{S}"]
        hip, ankle = pos[f"upperleg01.{S}"], np.array([.128 * s, .415, .030])
        knee = elbow(hip, ankle, np.linalg.norm(k0 - h0), np.linalg.norm(a0 - k0), np.array([.06 * s, .3, 1]))
        n = np.cross(knee - hip, ankle - knee)
        Rt, Rs = turn(k0 - h0, X, knee - hip, n), turn(a0 - k0, X, ankle - knee, n)
        Rp = R[f"pelvis.{S}"]
        R[f"upperleg01.{S}"], R[f"upperleg02.{S}"] = part(Rt @ Rp.T, .62) @ Rp, Rt
        pos[f"upperleg02.{S}"] = hip + Rt @ (HEAD[f"upperleg02.{S}"] - h0)
        for b in ("lowerleg01", "lowerleg02"):
            R[f"{b}.{S}"], pos[f"{b}.{S}"] = Rs, knee + Rs @ (HEAD[f"{b}.{S}"] - k0)
        foot = rot(X, 14)
        for b in order:
            if group(b) == "foot" + S:
                R[b], pos[b] = foot, ankle + foot @ (HEAD[b] - a0)
        # arm
        s0, e0, w0 = HEAD[f"upperarm01.{S}"], HEAD[f"lowerarm01.{S}"], HEAD[f"wrist.{S}"]
        sh, wr = pos[f"upperarm01.{S}"], np.array(P["wrist"]) * m
        el = elbow(sh, wr, np.linalg.norm(e0 - s0), np.linalg.norm(w0 - e0), np.array(P["pole"]) * m)
        n0, n1 = np.cross(e0 - s0, w0 - e0), np.cross(el - sh, wr - el)
        Ru, Rf = turn(e0 - s0, n0, el - sh, n1), turn(w0 - e0, n0, wr - el, n1)
        Rc = R[f"shoulder01.{S}"]
        for b, q in (("upperarm01", part(Ru @ Rc.T, .7) @ Rc), ("upperarm02", Ru)):
            R[f"{b}.{S}"], pos[f"{b}.{S}"] = q, sh + Ru @ (HEAD[f"{b}.{S}"] - s0)
        across = HEAD[f"finger5-1.{S}"] - HEAD[f"finger2-1.{S}"]
        f0 = HEAD[f"finger3-1.{S}"] - w0
        p0 = np.cross(f0, across)
        if np.dot(p0, TAIL[f"finger1-3.{S}"] - w0) < 0:
            p0 = -p0
        Rh = turn(f0, p0, np.array(P["f"]) * m, np.array(P["n"]) * m)
        twist = Rh @ Rf.T
        # Only the part of the wrist turn that runs along the forearm is shared out along it.
        ax = unit(wr - el)
        q = np.array([twist[2, 1] - twist[1, 2], twist[0, 2] - twist[2, 0], twist[1, 0] - twist[0, 1]])
        ang = np.degrees(np.arctan2(np.dot(q, ax), 1 + np.trace(twist))) * 2 if abs(np.trace(twist) + 1) > 1e-6 else 0
        for b, t in (("lowerarm01", .25), ("lowerarm02", .68)):
            R[f"{b}.{S}"], pos[f"{b}.{S}"] = rot(ax, ang * t) @ Rf, el + Rf @ (HEAD[f"{b}.{S}"] - e0)
        palm, fwd = Rh @ unit(p0), Rh @ unit(f0)
        flex = np.cross(fwd, palm)
        for b in order:
            if group(b) != "hand" + S:
                continue
            if b.startswith(("wrist", "metacarpal")):
                R[b], pos[b] = Rh, wr + Rh @ (HEAD[b] - w0)
                continue
            par, fi, ji = bones[b]["parent"], int(b[6]), int(b[8])
            pos[b] = pos[par] + R[par] @ (HEAD[b] - HEAD[par])
            R[b] = (rot(flex, P["curl"][fi - 2][ji - 1]) if fi > 1 else rot(np.cross(R[par] @ unit(TAIL[b] - HEAD[b]), palm), P["thumb"][ji - 1])) @ R[par]
    return R, pos


# ---------------------------------------------------------------- deforming
Q = np.array(quads)
used = np.unique(Q)
e = np.vstack([Q[:, [k, (k + 1) % 4]] for k in range(4)])
A = sparse.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(base),) * 2)
A = ((A + A.T) > 0).astype(float).tocsr()
L_ = sparse.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A


def smooth(v, n, k=.5, mask=None):
    for _ in range(n):
        d = (L_ @ v - v) * k
        v = v + (d if mask is None else d * mask[:, None])
    return v


def normals(v):
    n = np.zeros_like(v)
    f = np.cross(v[Q[:, 2]] - v[Q[:, 0]], v[Q[:, 3]] - v[Q[:, 1]])
    for k in range(4):
        np.add.at(n, Q[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]


FIRST = np.zeros(len(base), int)                           # one neighbour per vertex, for a tangent
FIRST[e[:, 0]] = e[:, 1]


def frames(v):
    n = normals(v)
    t = v[FIRST] - v
    t -= n * np.einsum("ij,ij->i", t, n)[:, None]
    t /= np.maximum(np.linalg.norm(t, axis=1), 1e-12)[:, None]
    return np.stack([t, n, np.cross(t, n)], 2)


def skin(v, R, pos):
    out = np.zeros_like(v)
    for b in order:
        w = W[:, BI[b]]
        i = w > 0
        out[i] += w[i, None] * ((v[i] - HEAD[b]) @ R[b].T + pos[b])
    return out


def deform(v, R, pos):
    s0 = smooth(v, 14)
    delta = np.einsum("nji,nj->ni", frames(s0), v - s0)
    s1 = smooth(skin(v, R, pos), 14)
    mush = s1 + np.einsum("nij,nj->ni", frames(s1), delta)
    # Fingers and face barely fold, so they keep their exact shape.
    rigid = np.clip(GW[:, APP.index("head")] * 1.4 - .3, 0, 1) + np.clip((GW[:, APP.index("handL")] + GW[:, APP.index("handR")]) * 1.5 - .4, 0, 1)
    return mush + (skin(v, R, pos) - mush) * np.clip(rigid, 0, 1)[:, None]


# ---------------------------------------------------------------- where the clothes go, measured on the standing figure
G = lambda n: GW[:, APP.index(n)]
stand = mean * SCALE
zone = np.zeros((len(base), 3))
for S in "LR":
    for col, parts, a, b, c in ((0, ("thigh", "shin", "foot"), "upperleg01", "lowerleg01", "foot"), (1, ("upper", "fore", "hand"), "upperarm01", "lowerarm01", "wrist")):
        m = sum(G(p + S) for p in parts) > .5
        a, b, c = (HEAD[f"{n}.{S}"] for n in (a, b, c))
        t1 = (stand - a) @ (b - a) / np.dot(b - a, b - a)
        t2 = (stand - b) @ (c - b) / np.dot(c - b, c - b)
        t = np.where((t1 < 1) & (t2 < .12), np.clip(t1, .01, 1), 1 + np.clip(t2, 0, 1.5))
        zone[m, col] = t[m]
y0, y1 = HEAD["root"][1] - .02, HEAD["neck01"][1] - .035
limb = zone[:, :2].max(1) > 0
zone[:, 2] = (stand[:, 1] - y0) / (y1 - y0) + np.clip(stand[:, 2] - .02, 0, .1) * .5
wrap = np.column_stack([stand[:, 0], -(stand[:, 2] - .012)])
c_head = np.array([0, HEAD["head"][1] + .070, HEAD["head"][2] + .010])
face = stand - c_head
face[G("head") < .5] = [0, 0, -9]
cloth = np.zeros(len(base))
cloth[used] = 1
cloth[G("head") > .02] = 0
cloth[(zone[:, 2] > 1.06) & ~limb] = 0
cloth[zone[:, 0] > .72] = 0
sleeve = {"road": .84, "tt": 1.94}


def dress(v, kind):
    c = cloth.copy()
    c[zone[:, 1] > sleeve[kind]] = 0
    sock = ((zone[:, 0] > 1.72)).astype(float)
    # Lycra spans the small hollows and sits a couple of millimetres off the skin.
    v = smooth(v, 7, .55, smooth(c[:, None], 2)[:, 0] * (zone[:, 0] < .72))
    lift = smooth(np.maximum(c * .0032, sock * .0022)[:, None], 1)[:, 0]
    return v + normals(v) * lift[:, None]


# ---------------------------------------------------------------- eyes, fitted the way MakeHuman fits its accessories
def eyes(mesh):
    lines = (RAW / "high-poly.mhclo").read_text().splitlines()
    sc = {l.split()[0][0]: abs(mesh[int(l.split()[1])] - mesh[int(l.split()[2])])["xyz".index(l[0])] / float(l.split()[3]) for l in lines if l[1:7] == "_scale"}
    s = np.array([sc["x"], sc["y"], sc["z"]])
    out = []
    for l in lines[lines.index("verts 0") + 1:]:
        t = l.split()
        if len(t) == 9:
            i, w, o = [int(q) for q in t[:3]], np.array(t[3:6], float), np.array(t[6:], float)
            out.append(w @ mesh[i] + o * s)
        elif len(t) == 1 and t[0].isdigit():
            out.append(mesh[int(t[0])])
        elif out:
            break
    obj = open(RAW / "high-poly.obj").read().splitlines()
    vt = np.array([l.split()[1:3] for l in obj if l.startswith("vt ")], float)
    f = [[tuple(int(q) - 1 for q in c.split("/")[:2]) for c in l.split()[1:]] for l in obj if l.startswith("f ")]
    # The clear lens over each eye is a see-through patch in the corner of the picture. Without it the iris shows.
    f = [q for q in f if not all(vt[c[1]][0] > .86 and vt[c[1]][1] < .15 for c in q)]
    return np.array(out), vt, f


# ---------------------------------------------------------------- export
foot_w = G("footL") + G("footR")
keep = ~(foot_w[Q] > .80).all(1)                           # feet are inside the shoes
hidden = keep & True
F = Q[hidden]
ids, inv = np.unique(F, return_inverse=True)
F = inv.reshape(-1, 4)
tri = np.vstack([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])
# A lighter version for riders further away: points closer together than 24 mm on the standing figure are merged.
cell = np.floor(stand[ids] / np.where(G("head")[ids] > .5, .019, .026)[:, None]).astype(int)
_, lab = np.unique(np.column_stack([cell, GW[ids].argmax(1)]), axis=0, return_inverse=True)
lab = lab.ravel()
centre = np.column_stack([np.bincount(lab, stand[ids][:, k]) / np.bincount(lab) for k in range(3)])
near = np.lexsort((np.linalg.norm(stand[ids] - centre[lab], axis=1), lab))
rep = near[np.unique(lab[near], return_index=True)[1]]
far = rep[lab][tri]
far = far[(far[:, 0] != far[:, 1]) & (far[:, 1] != far[:, 2]) & (far[:, 0] != far[:, 2])]
print("far triangles", len(far))
gw = GW[ids]
top = np.argsort(-gw, 1)[:, :4]
tw = np.take_along_axis(gw, top, 1)
tw = np.round(tw / tw.sum(1, keepdims=True) * 255).astype(int)
tw[:, 0] += 255 - tw.sum(1)
meta = dict(scale=1e-4, vertices=len(ids), triangles=len(tri), farTriangles=len(far), bones=APP, faces=3, poses={},
            source="MakeHuman base mesh and targets, CC0 1.0, www.makehumancommunity.org")
previews = []
for kind, P in POSES.items():
    R, pos = pose(P)
    variants, eye_v = [], []
    for k in range(3):
        # The targets also change how tall the body is. Only the shape of the head is wanted, so keep it where it was.
        shift = faces3[k] - faces3[0]
        shift = shift - shift[:13380][G("head")[:13380] > .9].mean(axis=0) * [0, 1, 1]
        extra = shift * np.clip(G("head") * 1.3 + G("neck") * .3 - .1, 0, 1)[:, None]
        helpers = np.arange(len(base)) >= 13380            # eye helpers follow the face
        extra[helpers] = shift[helpers]
        body = (mean + extra) * SCALE
        variants.append(dress(deform(body, R, pos), kind))
        ev, vt, ef = eyes(mean + extra)
        eye_v.append((ev * SCALE - HEAD["head"]) @ R["head"].T + pos["head"])
    i16 = lambda a, s: np.round(np.asarray(a) / s).clip(-32767, 32767).astype("<i2").tobytes()
    corners = sorted({c for q in ef for c in q})
    ci = {c: i for i, c in enumerate(corners)}
    et = np.array([[ci[q[a]] for a in t] for q in ef for t in ((0, 1, 2), (0, 2, 3)) if len(q) > t[2]])
    blob = b"".join([*(i16(v[ids], 1e-4) for v in variants), i16(zone[ids], 1e-4), i16(wrap[ids], 1e-4), i16(np.where(face[ids] < -1, -3, face[ids]), 1e-4), tri.astype("<u2").tobytes(), far.astype("<u2").tobytes(),
                     *(i16(v[[c[0] for c in corners]], 1e-4) for v in eye_v), i16(vt[[c[1] for c in corners]], 1e-4), et.astype("<u2").tobytes(), top.astype("u1").tobytes(), tw.astype("u1").tobytes()])
    (OUT / f"rider_{kind}.bin").write_bytes(blob)
    J = {}
    first = dict(pelvis="root", waist="spine04", chest="spine02", neck="neck01", head="head", clav="clavicle", thigh="upperleg01", shin="lowerleg01", foot="foot", upper="upperarm01", fore="lowerarm01", hand="wrist")
    for g in APP:
        s = g[-1] if g[-1] in "LR" else ""
        J[g] = np.round(pos[first[g[:-1] if s else g] + ("." + s if s else "")], 5).tolist()
    ec = [v.reshape(-1, 3) for v in eye_v][0]
    J["eyes"] = np.round(ec.mean(0), 5).tolist()
    J["crown"] = np.round(pos["head"] + R["head"] @ (c_head - HEAD["head"]), 5).tolist()
    meta["poses"][kind] = dict(joints=J, headPitch=P["head"])
    meta["eyeVertices"], meta["eyeTriangles"] = len(corners), len(et)
    previews.append((variants[0], eye_v[0], ef))
    hv = variants[0][G("head") > .9]
    print(kind, "vertices", len(ids), "triangles", len(tri), "bytes", len(blob), "| shoulder", J["upperL"], "elbow", J["foreL"], "knee", J["shinL"], "lowest seat point", round(variants[0][(G("pelvis") > .5)][:, 1].min(), 3))
fh = stand[G("head") > .9] - c_head
for n in ("eye.L", "oris04.L", "oris03.L", "oris01", "oris05", "jaw", "levator02.L", "oculi02.L", "oculi01.L", "special01", "orbicularis03.L", "orbicularis04.L", "temporalis01.L"):
    if n in HEAD:
        print("  ", n, (HEAD[n] - c_head).round(3), (TAIL[n] - c_head).round(3))
print("head size from its centre: min", fh.min(0).round(3), "max", fh.max(0).round(3))
Image.open(RAW / "brown_eye.png").convert("RGB").resize((256, 256), Image.LANCZOS).save(OUT / "eye.jpg", quality=88)
(OUT / "rider.json").write_text(json.dumps(meta, separators=(",", ":")))

# ---------------------------------------------------------------- picture for checking by eye
if len(sys.argv) > 1:
    S = 620
    sheet = Image.new("RGB", (S * 4, S * 2), (120, 128, 136))
    for r, (v, ev, ef) in enumerate(previews):
        n = normals(v)
        for c, (yaw, cen, zoom) in enumerate(((90, (0, .95, .18), 560), (0, (0, .95, .2), 560), (150, (0, 1.05, .1), 620), (35, tuple(ev.mean(0)), 1700))):
            a = np.radians(yaw)
            M = np.array([[np.cos(a), 0, -np.sin(a)], [0, 1, 0], [np.sin(a), 0, np.cos(a)]])
            p, nn, pe = (v - cen) @ M.T, n @ M.T, (ev - cen) @ M.T
            im = Image.new("RGB", (S, S), (120, 128, 136))
            d = ImageDraw.Draw(im)
            polys = [(p[q, 2].mean(), p[q, :2], nn[q].mean(0), (cloth[q].mean() > .5 and zone[q, 1].mean() < 1.9)) for q in Q[hidden]] + [(pe[[c_[0] for c_ in q], 2].mean(), pe[[c_[0] for c_ in q], :2], np.array([0, 0, 1.]), 2) for q in ef]
            for z, xy, m, cl in sorted(polys, key=lambda t: t[0]):
                if m[2] < -.15:
                    continue
                l = .35 + .65 * max(0, m @ unit([.45, .75, .55]))
                col = np.array([(214, 165, 140), (40, 120, 135), (240, 240, 240)][int(cl)]) * l
                d.polygon([(S / 2 + x * zoom, S / 2 - y * zoom) for x, y in xy], fill=tuple(int(q) for q in col))
            sheet.paste(im, (c * S, r * S))
    sheet.save(sys.argv[1])
