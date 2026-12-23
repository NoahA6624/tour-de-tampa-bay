import * as THREE from "three";
import type { Batch } from "./buildings";

/** A rectangle on the ground: centre, direction of its long side, and half its length and width. */
export interface Rect { x: number; z: number; ux: number; uz: number; l: number; w: number }

/** Splits a footprint into up to four overlapping rectangles, so an L-shaped house gets two crossing roofs like a real one. */
export function rectangles(pts: THREE.Vector2[]): Rect[] {
  let ux = 1, uz = 0, best = 0;
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], L = p.distanceTo(q); if (L > best) { best = L; ux = (q.x - p.x) / L; uz = (q.y - p.y) / L; } });
  const loc = pts.map((p) => [p.x * ux + p.y * uz, -p.x * uz + p.y * ux]);
  const make = (a: number, b: number, c: number, d: number): Rect => { const u = (a + b) / 2, v = (c + d) / 2, x = u * ux - v * uz, z = u * uz + v * ux, A = (b - a) / 2, B = (d - c) / 2; return A >= B ? { x, z, ux, uz, l: A, w: B } : { x, z, ux: -uz, uz: ux, l: B, w: A }; };
  const lines = (k: number) => { const s = loc.map((p) => p[k]).sort((a, b) => a - b), o: number[] = []; for (const v of s) if (!o.length || v - o[o.length - 1] > 0.6) o.push(v); return o; };
  const X = lines(0), Z = lines(1), whole = make(X[0], X[X.length - 1], Z[0], Z[Z.length - 1]); if (X.length > 14 || Z.length > 14 || X.length < 2 || Z.length < 2) return [whole];
  const inside = (x: number, z: number) => { let c = false; for (let i = 0, j = loc.length - 1; i < loc.length; j = i++) if (loc[i][1] > z !== loc[j][1] > z && x < ((loc[j][0] - loc[i][0]) * (z - loc[i][1])) / (loc[j][1] - loc[i][1]) + loc[i][0]) c = !c; return c; };
  const nx = X.length - 1, nz = Z.length - 1, full = new Uint8Array(nx * nz), done = new Uint8Array(nx * nz); let total = 0;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) if (inside((X[i] + X[i + 1]) / 2, (Z[j] + Z[j + 1]) / 2)) { full[i * nz + j] = 1; total += (X[i + 1] - X[i]) * (Z[j + 1] - Z[j]); }
  const out: Rect[] = []; let covered = 0;
  while (out.length < 4 && covered < total * 0.93) {
    let top = 0, pick: number[] | null = null;
    for (let i0 = 0; i0 < nx; i0++) for (let j0 = 0; j0 < nz; j0++) {
      let jm = nz;
      for (let i1 = i0; i1 < nx && full[i1 * nz + j0]; i1++) {
        let j1 = j0; while (j1 < jm && full[i1 * nz + j1]) j1++; jm = j1; if (jm === j0) break;
        let gain = 0; for (let i = i0; i <= i1; i++) for (let j = j0; j < jm; j++) if (!done[i * nz + j]) gain += (X[i + 1] - X[i]) * (Z[j + 1] - Z[j]);
        const s = gain + 0.15 * (X[i1 + 1] - X[i0]) * (Z[jm] - Z[j0]); if (gain > 3 && s > top) { top = s; pick = [i0, i1 + 1, j0, jm]; }
      }
    }
    if (!pick) break;
    for (let i = pick[0]; i < pick[1]; i++) for (let j = pick[2]; j < pick[3]; j++) if (!done[i * nz + j]) { done[i * nz + j] = 1; covered += (X[i + 1] - X[i]) * (Z[j + 1] - Z[j]); }
    const q = make(X[pick[0]], X[pick[1]], Z[pick[2]], Z[pick[3]]); if (q.w > 1) out.push(q);
  }
  return out.length ? out : [whole];
}

/** A gable or hip roof over one rectangle. Returns the height of the ridge. */
export function pitched(b: Batch, q: Rect, y: number, kind: "g" | "h", slope: number, roof: THREE.Color, wall: THREE.Color, trim: THREE.Color, style: number, seed: number, end = 0.5): number {
  const E = 0.5, l = q.l + end, w = q.w + E, rise = Math.min(w * slope, 5.5), eave = y - 0.12, k = kind === "h" ? Math.max(0, l - w) : l, vx = -q.uz, vz = q.ux, top = eave + rise;
  const P = (a: number, c: number, h: number) => [q.x + q.ux * a + vx * c, h, q.z + q.uz * a + vz * c];
  const face = (v: number[][], col: THREE.Color, st: number) => {
    const [A, B, C] = v, u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], t = [C[0] - A[0], C[1] - A[1], C[2] - A[2]]; let n = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]]; const L = Math.hypot(...n) || 1; n = n.map((e) => e / L);
    const out = (n[0] * ((A[0] + B[0]) / 2 - q.x) + n[2] * ((A[2] + B[2]) / 2 - q.z)) + n[1] * 2 > 0; if (!out) n = n.map((e) => -e);
    const len = Math.hypot(B[0] - A[0], B[2] - A[2]) || 1, i = v.map((p) => { const s = ((p[0] - A[0]) * (B[0] - A[0]) + (p[2] - A[2]) * (B[2] - A[2])) / len; return b.vert(p[0], p[1], p[2], n, col, [s, ((p[1] - eave) / Math.max(rise, 0.1)) * Math.hypot(w, rise), st, seed], [0, 0]); });
    for (let j = 1; j + 1 < i.length; j++) if (out) b.idx.push(i[0], i[j], i[j + 1]); else b.idx.push(i[0], i[j + 1], i[j]);
  };
  for (const s of [1, -1]) face([P(-l, s * w, eave), P(l, s * w, eave), P(k, 0, top), P(-k, 0, top)], roof, style);
  for (const s of [1, -1]) {
    if (kind === "h") face([P(s * l, -w, eave), P(s * l, w, eave), P(s * k, 0, top)], roof, style);
    else {
      face([P(s * (l - end), -q.w, y - 0.1), P(s * (l - end), q.w, y - 0.1), P(s * (l - end), 0, top - 0.16)], wall, -1);
      for (const c of [1, -1]) face([P(s * l, c * w, eave - 0.2), P(s * l, 0, top - 0.2), P(s * l, 0, top), P(s * l, c * w, eave)], trim, -1);   // barge boards
    }
  }
  for (const s of [1, -1]) face([P(-l, s * w, eave - 0.2), P(l, s * w, eave - 0.2), P(l, s * w, eave), P(-l, s * w, eave)], trim, -1);
  return top;
}
