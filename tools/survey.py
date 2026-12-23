"""What the map already has along a stretch of a course, as a starting point for a section file (docs/SECTIONS.md).

    python tools/survey.py north-loop 17.3 18.9 [metres from the road, default 60]
"""
import json
import math
import pathlib
import sys

import numpy as np

KINDS = "oak coco fan royal date pine mangrove leafy norfolk sabal palmetto dead mossy thicket queen crape".split()
cid, a, b = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
reach = float(sys.argv[4]) if len(sys.argv) > 4 else 60
D = pathlib.Path(__file__).resolve().parents[1] / "public/courses" / cid
c = json.loads((D / "course.json").read_text(encoding="utf8"))
X, Z, n = np.array(c["x"]), np.array(c["z"]), len(c["x"])
i0, i1 = int(a * 1000 / c["step"]), min(n - 1, int(b * 1000 / c["step"]))
R = np.arange(i0, i1)


def where(x, z):
    d = np.hypot(X[R] - x, Z[R] - z)
    i = R[int(d.argmin())]
    j = (i + 3) % n
    side = (X[j] - X[i]) * (z - Z[i]) - (Z[j] - Z[i]) * (x - X[i])
    return i * c["step"] / 1000, float(d.min()), "R" if side > 0 else "L"


print(f"{cid} km {a}-{b}. x is metres east and z metres SOUTH of {c['origin']['lat']},{c['origin']['lon']}; road half-width {c['roadHalfWidth']}")
print("\nRoad, every 100 m: km  x  z  heading")
for i in range(i0, i1, round(100 / c["step"])):
    j = (i + 5) % n
    print(f"  {i * c['step'] / 1000:.2f}  {X[i]:.0f}  {Z[i]:.0f}  {math.degrees(math.atan2(X[j] - X[i], -(Z[j] - Z[i]))) % 360:.0f}")
rows = []
for q in json.loads((D / "buildings.json").read_text(encoding="utf8")):
    p = np.array(q["p"]).reshape(-1, 2)
    m = p.mean(0)
    k, d, s = where(*m)
    if d < reach:
        w = np.ptp(p, 0)
        rows.append((k, f"  {k:.2f}{s} {d:3.0f} m  at [{m[0]:.1f},{m[1]:.1f}]  {w[0]:.0f}x{w[1]:.0f} m, {q['h']:.0f} high, {q['s']}, wall {q.get('c', '-')}, roof {q.get('k', '-')} {q.get('r', '')}{' ' + q['n'] if q.get('n') else ''}"))
print(f"\n{len(rows)} buildings within {reach:.0f} m: km+side, distance, centre, size")
print("\n".join(t for _, t in sorted(rows)))
t = np.fromfile(D / "trees.bin", np.int16).reshape(-1, 4)
u = c["treeUnit"]
box = (abs(t[:, 0] * u - X[R].mean()) < 1500) & (abs(t[:, 1] * u - Z[R].mean()) < 1500)
near = [KINDS[v[3]] for v in t[box] if where(v[0] * u, v[1] * u)[1] < 30]
print("\nTrees within 30 m:", {k: near.count(k) for k in KINDS if k in near})
sc = json.loads((D / "scenery.json").read_text(encoding="utf8"))
print("Signs:", [(s["t"], round(where(s["x"], s["z"])[0], 2)) for s in sc["signs"] if where(s["x"], s["z"])[1] < reach])
print("Fences:", [(f["k"], round(where(f["p"][0], f["p"][1])[0], 2)) for f in sc.get("fences", []) if where(f["p"][0], f["p"][1])[1] < reach])
