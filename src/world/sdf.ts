import * as THREE from "three";

/**
 * Sculpting with distance functions: shapes are blended smoothly like clay, then turned into one continuous mesh.
 * That is what makes a shoulder flow into an arm, or a carbon frame look moulded, instead of parts stuck together.
 */
export type P3 = readonly [number, number, number];
export type Sdf = (x: number, y: number, z: number) => number;

/** Smooth union with blend radius `k`. */
export const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
/** Smooth subtraction of b from a. */
export const carve = (a: number, b: number, k: number) => -smin(-a, b, k);
/** Capsule whose radius runs from ra to rb; `flat` > 1 narrows it sideways (x). */
export const cone = (a: P3, b: P3, ra: number, rb: number, flat = 1): Sdf => {
  const ax = a[0] * flat, dx = b[0] * flat - ax, dy = b[1] - a[1], dz = b[2] - a[2], l2 = dx * dx + dy * dy + dz * dz || 1e-9;
  return (x, y, z) => { const px = x * flat - ax, py = y - a[1], pz = z - a[2], t = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / l2)); return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - ra - (rb - ra) * t; };
};
export const ball = (c: P3, r: number): Sdf => (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r;
export const egg = (c: P3, r: P3): Sdf => (x, y, z) => {
  const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k0 = Math.hypot(a, b, d), k1 = Math.hypot(a / r[0], b / r[1], d / r[2]);
  return k1 ? (k0 * (k0 - 1)) / k1 : -Math.min(...r);
};

/**
 * Surface nets, with a coarse pass that skips empty space, and vertices pulled exactly on to the surface.
 * `even` is for shapes that are the same on both sides of x = 0: only half is worked out. The box has to be symmetric too, with an even number of blocks of four cells across.
 */
export function sculpt(f: Sdf, min: P3, max: P3, h: number, even = false): THREE.BufferGeometry {
  const B = 4, n = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / h / B) * B + 1), [nx, ny, nz] = n, val = new Float32Array(nx * ny * nz).fill(1), at = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  const reach = h * B * (even ? 1.6 : 2.6), half = even ? (nx - 1) / 2 : nx - 1;
  for (let k = 0; k < nz - 1; k += B) for (let j = 0; j < ny - 1; j += B) for (let i = 0; i < half; i += B) {
    const c = f(min[0] + (i + B / 2) * h, min[1] + (j + B / 2) * h, min[2] + (k + B / 2) * h), skip = Math.abs(c) > reach;
    for (let c3 = k; c3 <= k + B; c3++) for (let b = j; b <= j + B; b++) for (let a = i; a <= i + B; a++) { const q = at(a, b, c3); if (val[q] !== 1) continue; if (!skip) val[q] = f(min[0] + a * h, min[1] + b * h, min[2] + c3 * h); else if (c < 0) val[q] = -0.9; }
  }
  if (even) for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < half; i++) val[at(nx - 1 - i, j, k)] = val[at(i, j, k)];
  // The edge of the box always counts as outside, so a neck or wrist that leaves it is capped.
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (!i || !j || !k || i === nx - 1 || j === ny - 1 || k === nz - 1) val[at(i, j, k)] = Math.max(val[at(i, j, k)], h * 0.1);
  const pos: number[] = [], idx: number[] = [], id = new Int32Array(val.length).fill(-1), twin: number[] = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    // Most cells are all inside or all outside.
    const o = at(i, j, k), up = nx * ny, inside = val[o] < 0; if (val[o + 1] < 0 === inside && val[o + nx] < 0 === inside && val[o + nx + 1] < 0 === inside && val[o + up] < 0 === inside && val[o + up + 1] < 0 === inside && val[o + up + nx] < 0 === inside && val[o + up + nx + 1] < 0 === inside) continue;
    let sx = 0, sy = 0, sz = 0, c = 0; const v = (a: number, b: number, d: number) => val[at(i + a, j + b, k + d)];
    for (let e = 0; e < 12; e++) {
      const ax = e >> 2, u = e & 1, w = (e >> 1) & 1, p = [0, 0, 0], q = [0, 0, 0]; p[(ax + 1) % 3] = q[(ax + 1) % 3] = u; p[(ax + 2) % 3] = q[(ax + 2) % 3] = w; q[ax] = 1;
      const A = v(p[0], p[1], p[2]), D = v(q[0], q[1], q[2]); if (A < 0 === D < 0) continue; p[ax] = A / (A - D); sx += p[0]; sy += p[1]; sz += p[2]; c++;
    }
    if (!c) continue; id[at(i, j, k)] = pos.length / 3; twin.push(even && i >= half ? id[at(nx - 2 - i, j, k)] : -1); pos.push(min[0] + (i + sx / c) * h, min[1] + (j + sy / c) * h, min[2] + (k + sz / c) * h);
  }
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const own = at(i, j, k), a = val[own] < 0; if (val[own + 1] < 0 === a && val[own + nx] < 0 === a && val[own + nx * ny] < 0 === a) continue;
    for (let ax = 0; ax < 3; ax++) {
      const o = [i, j, k]; if (!o[(ax + 1) % 3] || !o[(ax + 2) % 3]) continue; o[ax]++; if (val[at(o[0], o[1], o[2])] < 0 === a) continue;
      const u = [0, 0, 0], w = [0, 0, 0]; u[(ax + 1) % 3] = 1; w[(ax + 2) % 3] = 1;
      const g = (p: number, q: number) => id[at(i - u[0] * p - w[0] * q, j - u[1] * p - w[1] * q, k - u[2] * p - w[2] * q)], A = g(1, 1), D = g(0, 1), C = g(1, 0), E = g(0, 0); if (A < 0 || D < 0 || C < 0 || E < 0) continue;
      if (a) idx.push(A, D, C, C, D, E); else idx.push(A, C, D, D, C, E);
    }
  }
  const nor = new Float32Array(pos.length), e = h * 0.35;
  for (let pass = 0; pass < 3; pass++) for (let i = 0; i < pos.length; i += 3) {
    const t = twin[i / 3] * 3; if (t >= 0) { const v = pass < 2 ? pos : nor; v[i] = -v[t]; v[i + 1] = v[t + 1]; v[i + 2] = v[t + 2]; continue; }
    const x = pos[i], y = pos[i + 1], z = pos[i + 2]; const off = even && pass === 1 ? f(x, y, z) : h; if (Math.abs(off) < h * 0.25) { for (let c = 0; c < 3; c++) pos[i + c] -= nor[i + c] * off; continue; }
    let gx: number, gy: number, gz: number;
    // Four corners of a tetrahedron do for the slope as well as six points around, and faster.
    if (even) { const p = f(x + e, y - e, z - e), q = f(x - e, y - e, z + e), r = f(x - e, y + e, z - e), s = f(x + e, y + e, z + e); gx = (p - q - r + s) / 2; gy = (r + s - p - q) / 2; gz = (q + s - p - r) / 2; }
    else { gx = f(x + e, y, z) - f(x - e, y, z); gy = f(x, y + e, z) - f(x, y - e, z); gz = f(x, y, z + e) - f(x, y, z - e); }
    const l = Math.hypot(gx, gy, gz) || 1;
    if (pass < 2) { const d = Math.max(-h * 0.5, Math.min(h * 0.5, (f(x, y, z) * 2 * e) / l)); pos[i] -= (gx / l) * d; pos[i + 1] -= (gy / l) * d; pos[i + 2] -= (gz / l) * d; } if (even || pass === 2) { nor[i] = gx / l; nor[i + 1] = gy / l; nor[i + 2] = gz / l; }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
