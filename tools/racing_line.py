"""Racing line: the path between the kerbs whose tightest point is as wide as possible.

    python tools/racing_line.py prologue      ->  rewrites "line" and "curv" in public/courses/prologue/course.json

Riders use the whole road: outside, inside, outside. On that line a slight bend is nearly straight, a right angle costs
some speed and a hairpin costs the most, so the angle of a corner decides how much it slows you.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy import ndimage
from scipy.linalg import cho_solve_banded, cholesky_banded

KERB = 1.2       # metres kept clear on each side
PEAK = 3         # power of the curvature being minimised; 2 is least bending, higher flattens the peak of each bend


def curvature(q):
    a, b, c = np.roll(q, 2, 0), q, np.roll(q, -2, 0)
    la, lb, lc = np.hypot(*(b - a).T), np.hypot(*(c - b).T), np.hypot(*(c - a).T)
    cross = (b - a)[:, 0] * (c - b)[:, 1] - (b - a)[:, 1] * (c - b)[:, 0]
    return 2 * cross / np.maximum(la * lb * lc, 1e-6)


def bounded_fit(lo, mid, hi, b, low, high, rounds=250):
    """Least squares |A d + b| within limits, where row i of A is lo, mid, hi at i-2, i, i+2 (ADMM on a banded matrix)."""
    n = len(b)
    P = np.zeros((5, n))                                   # upper bands of A'A, widest first
    P[4] = mid**2
    P[4, 2:] += hi[:-2] ** 2
    P[4, :-2] += lo[2:] ** 2
    P[2, 2:] = mid[:-2] * hi[:-2] + lo[2:] * mid[2:]
    P[0, 4:] = lo[2:-2] * hi[2:-2]
    g = mid * b
    g[2:] += hi[:-2] * b[:-2]
    g[:-2] += lo[2:] * b[2:]
    rho = 3e-3 * np.median(P[4])
    P[4] += rho
    F = (cholesky_banded(P), False)
    z = u = np.zeros(n)
    for _ in range(rounds):
        d = cho_solve_banded(F, rho * (z - u) - g)
        z = np.clip(d + u, low, high)
        u = u + d - z
    return z


def racing_line(x, z, half_width, rounds=80, peak=PEAK):
    """Offsets from the centre (positive to the right) and the curvature of the line, at every station of a loop."""
    C = np.column_stack([x, z]).astype(float)
    C = ndimage.gaussian_filter1d(C, 1.2, axis=0, mode="wrap")
    limit = half_width - KERB
    T = np.roll(C, -1, 0) - np.roll(C, 1, 0)
    T /= np.hypot(*T.T)[:, None]
    N = np.column_stack([-T[:, 1], T[:, 0]])
    off = np.zeros(len(C))
    for r in range(rounds):
        q = C + N * off[:, None]
        k = curvature(q)
        h2 = (np.hypot(*(np.roll(q, -2, 0) - np.roll(q, 2, 0)).T) / 2) ** 2
        # How curvature responds to moving the line sideways: its second difference, plus the change of radius.
        p = min(peak, 2 + r * .15)
        w = np.maximum(ndimage.gaussian_filter1d(np.maximum(np.abs(k), .004), 2, mode="wrap") / .06, 1e-3) ** ((p - 2) / 2)
        move = 1.5 * .97**r                                # largest sideways step in one round
        off = np.clip(off + 1 / (p - 1) * bounded_fit(w / h2, w * (k**2 - 2 / h2), w / h2, w * k, np.maximum(-limit - off, -move), np.minimum(limit - off, move)), -limit, limit)
        off = np.clip(ndimage.gaussian_filter1d(off, .8, mode="wrap"), -limit, limit)
    return off, ndimage.gaussian_filter1d(curvature(C + N * off[:, None]), 1.5, mode="wrap")


if __name__ == "__main__":
    path = Path(__file__).parent.parent / "public" / "courses" / sys.argv[1] / "course.json"
    course = json.loads(path.read_text(encoding="utf8"))
    off, k = racing_line(course["x"], course["z"], course["roadHalfWidth"])
    course["line"], course["curv"] = np.round(off, 2).tolist(), np.round(k, 5).tolist()
    path.write_text(json.dumps(course, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
