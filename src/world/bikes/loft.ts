import * as THREE from "three";
import { smin, type P3 } from "../sdf";
import { mix, type Ink, type Skin } from "./skin";

/**
 * Tubes drawn as smooth skins over a row of cross sections. Tubes of one group grow into each other with a fillet, as
 * moulded carbon does. Everything a brand file writes is in millimetres from the middle of the bottom bracket: forward
 * and up, as in a geometry chart, with the distance to the rider's left first where there is one.
 */
export const BB = 0.27;
const MM = 0.001, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** Forward and up from the bottom bracket, in mm. */
export type P2 = readonly [number, number];
/** From mm to the left, up and forward of the bottom bracket, to the metres of the model. */
export const mm = (left: number, up: number, forward: number): P3 => [left * MM, up * MM + BB, forward * MM];

/**
 * Cross section. `w` is the width from left to right and `d` the depth from front to back.
 * A round tube needs no more. An airfoil: { nose: 0.35, back: 6, taper: 0.5 } has its widest point near the front and a flat, cut-off tail.
 */
export interface Section {
  w: number; d: number;
  /** Where the tube is widest, as a share of the depth from the front. Default 0.5. */ nose?: number;
  /** Squareness of the front and of the back: 2 is round, 6 nearly square. */ front?: number; back?: number;
  /** Width of the tail as a share of the full width. */ taper?: number;
}
export interface Stop extends Section { at: P3; /** Direction from the back edge to the front edge. Worked out from the path when left out. */ face?: P3 }
export type End = "open" | "flat" | "round";
/** Paint along a tube: each band runs up to this share of the length. `fade` blends it into the next over that share, `slant` tilts the edge (mm). */
export interface Band { to: number; ink: Ink; fade?: number; slant?: number }
export type Paint = Ink | Band[] | ((q: { t: number; /** 0 front, 0.5 back. */ around: number; p: THREE.Vector3 }) => Ink);
export interface Tube {
  name: string; stops: Stop[]; paint: Paint;
  /** Tubes of a group are moulded together. A tube without one just touches the others. */ group?: string;
  /** Radius of the fillet to its neighbours, mm. */ blend?: number;
  /** Also on the other side of the bike. */ mirror?: boolean;
  /** Direction of the width at the start. Default: across the bike. For a tube that runs across the bike, such as a bar, give [0, 1, 0]: its front edge then looks forward. */ side?: P3;
  ends?: [End, End];
  /** Keeps the back edge this many mm away from a wheel's tyre: the cutout of an aero seat or down tube. */ clear?: { wheel: "front" | "rear"; gap: number };
  /** Points around and spacing along, as a share of the normal number. */ detail?: number;
}
/** Points on a side view, front edge and back edge, to a tube with those outlines. The easiest way to copy a photo. */
export function outline(front: P2[], back: P2[], sections: (Omit<Section, "d"> & { x?: number })[]): Stop[] {
  if (front.length !== back.length) throw new Error("outline: both edges need the same number of points");
  return front.map((f, i) => { const b = back[i], q = sections[Math.min(i, sections.length - 1)], d = Math.hypot(f[0] - b[0], f[1] - b[1]); return { ...q, d, at: [q.x ?? 0, (f[1] + b[1]) / 2, (f[0] + b[0]) / 2], face: [0, (f[1] - b[1]) / d, (f[0] - b[0]) / d] }; });
}
/** A tube along points in the middle of the bike, or beside it with `x`. */
export const along = (points: (P2 | P3)[], sections: Section[]): Stop[] => points.map((p, i) => ({ ...sections[Math.min(i, sections.length - 1)], at: p.length === 2 ? [0, p[1], p[0]] : [p[0], p[2], p[1]] }));

/** How fine each distance level is: points around, spacing along, spacing at joints (m), and how much bend or growth asks for another ring. */
const LEVEL = [{ around: 26, step: 0.034, joint: 0.0058, bend: 0.16, grow: 0.11 }, { around: 16, step: 0.055, joint: 0.016, bend: 0.3, grow: 0.22 }, { around: 10, step: 0.1, joint: 1, bend: 0.6, grow: 0.45 }];
const PTS = 48, FIELD = 24;

/** Points of a cross section, starting at the front, more of them where it curves. */
const known = new Map<string, number[]>();
/** The same section turns up again and again along a tube. The copy may be changed. */
function polygon(q: Section): number[] { const k = [q.w, q.d, q.nose, q.front, q.back, q.taper].map((v) => v!.toFixed(2)).join(); let p = known.get(k); if (!p) { if (known.size > 4000) known.clear(); p = trace(q); known.set(k, p); } return p.slice(); }
function trace(q: Section): number[] {
  const nose = q.nose ?? 0.5, a = nose * q.d, b = (1 - nose) * q.d, ef = 2 / (q.front ?? 2), eb = 2 / (q.back ?? 2), taper = q.taper ?? 1, fine: number[] = [], n = 96;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), e = c > 0 ? ef : eb, k = Math.abs(c) ** e, x = Math.sign(s) * Math.abs(s) ** e * q.w / 2;
    fine.push(c > 0 ? x : x * (1 - (1 - taper) * k ** 1.5), c > 0 ? a * k : -b * k);
  }
  const at = (i: number) => [fine[((i + n) % n) * 2], fine[((i + n) % n) * 2 + 1]], sum = [0]; let round = 0; const len: number[] = [], turn: number[] = [];
  for (let i = 0; i < n; i++) { const [x0, y0] = at(i - 1), [x1, y1] = at(i), [x2, y2] = at(i + 1), [x3, y3] = at(i + 2), l = Math.hypot(x2 - x1, y2 - y1), h = (ax: number, ay: number, bx: number, by: number) => Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)); len.push(l); turn.push((h(x1 - x0, y1 - y0, x2 - x1, y2 - y1) + h(x2 - x1, y2 - y1, x3 - x2, y3 - y2)) / 2); round += l; }
  const bends = turn.reduce((p, c) => p + c, 0) || 1; for (let i = 0; i < n; i++) sum.push(sum[i] + 0.5 * len[i] / round + 0.5 * turn[i] / bends);
  const out: number[] = []; let k = 0; for (let i = 0; i < PTS; i++) { const want = (i / PTS) * sum[n]; while (sum[k + 1] < want) k++; const f = (want - sum[k]) / (sum[k + 1] - sum[k] || 1), p = at(k), r = at(k + 1); out.push(p[0] + (r[0] - p[0]) * f, p[1] + (r[1] - p[1]) * f); }
  return out;
}
/** Smooth curve through values at uneven distances. `calm` never swings past the values given: right for widths, while paths want full curves. */
function spline(x: number[], y: number[], t: number, calm = false) {
  const n = x.length; if (n === 1) return y[0]; let i = 0; while (i < n - 2 && t > x[i + 1]) i++;
  const h = x[i + 1] - x[i] || 1e-9, s = Math.min(1, Math.max(0, (t - x[i]) / h)), steep = (k: number) => (y[k + 1] - y[k]) / (x[k + 1] - x[k] || 1), slope = (k: number) => (calm && (k <= 0 || k >= n - 1 || steep(k) * steep(k - 1) <= 0) ? 0 : calm ? (2 * steep(k) * steep(k - 1)) / (steep(k) + steep(k - 1)) : k <= 0 ? (y[1] - y[0]) / (x[1] - x[0] || 1) : k >= n - 1 ? (y[n - 1] - y[n - 2]) / (x[n - 1] - x[n - 2] || 1) : ((y[k + 1] - y[k]) / (x[k + 1] - x[k] || 1) * (x[k] - x[k - 1]) + (y[k] - y[k - 1]) / (x[k] - x[k - 1] || 1) * (x[k + 1] - x[k])) / (x[k + 1] - x[k - 1] || 1)), a = slope(i) * h, b = slope(i + 1) * h, d = y[i + 1] - y[i];
  return y[i] + s * (a + s * (3 * d - 2 * a - b + s * (a + b - 2 * d)));
}
const smooth = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a || 1e-9))); return k * k * (3 - 2 * k); };

/** Wheel positions a tube can keep clear of, set by the bike being built. */
export interface Axles { front: number; rear: number; radius: number }

/** A tube with its surface worked out. */
export class Loft {
  /** The other half of a mirrored tube that starts in the middle of the bike, such as a bar. Both are one piece, without a joint. */ twin: Loft | null = null;
  readonly n: number; readonly length: number; readonly box = new THREE.Box3(); readonly blend: number; readonly cuts: { t: number; slant: number }[] = [];
  private c: THREE.Vector3[] = []; private u: THREE.Vector3[] = []; /** Direction of the front edge along the tube. */ readonly front: THREE.Vector3[] = []; private w: THREE.Vector3[] = []; private poly: number[][] = []; private flat: Float64Array[] = []; private slabs: Float64Array; private reach: number[] = []; readonly tangent: THREE.Vector3[] = [];
  constructor(readonly spec: Tube, axles: Axles, flip = false) {
    const f = flip ? -1 : 1, S = spec.stops, P = S.map((s) => V(...mm(s.at[0] * f, s.at[1], s.at[2]))), x = [0]; for (let i = 1; i < P.length; i++) x.push(x[i - 1] + P[i].distanceTo(P[i - 1])); this.length = x.at(-1)!; this.blend = (spec.blend ?? 14) * MM;
    const n = (this.n = Math.max(12, Math.min(300, Math.ceil(this.length / 0.0055)))), at = (g: (i: number) => number, t: number) => spline(x, P.map((_, i) => g(i)), t), [e0, e1] = spec.ends ?? ["open", "open"];
    const side = V(...(spec.side ?? [1, 0, 0])); side.x *= spec.side && flip ? -1 : 1; let last = side.clone();
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * this.length, c = V(at((k) => P[k].x, t), at((k) => P[k].y, t), at((k) => P[k].z, t)), h = this.length / n * 0.5, a = Math.max(0, t - h), b = Math.min(this.length, t + h), T = V(at((k) => P[k].x, b) - at((k) => P[k].x, a), at((k) => P[k].y, b) - at((k) => P[k].y, a), at((k) => P[k].z, b) - at((k) => P[k].z, a)).normalize();
      const u = last.clone().addScaledVector(T, -last.dot(T)).normalize(); let v = u.clone().cross(T); if (!i && spec.side && v.z < -0.3) { u.negate(); v.negate(); } if (S.every((s) => s.face)) { v = V(0, at((k) => S[k].face![1], t), at((k) => S[k].face![2], t)); u.copy(side); v.addScaledVector(u, -v.dot(u)).normalize(); } else last = u.clone();
      const w = v.clone().cross(u).normalize(); if (w.dot(T) < 0) w.negate();
      const num = (k: "w" | "d" | "nose" | "front" | "back" | "taper", d: number) => spline(x, S.map((s) => s[k] ?? d), t, true), q = polygon({ w: num("w", 0), d: num("d", 0), nose: num("nose", 0.5), front: num("front", 2), back: num("back", 2), taper: num("taper", 1) }), r = Math.min(num("w", 0), num("d", 0)) * MM * 0.5, near = Math.min(e0 === "round" ? t / r : 1, e1 === "round" ? (this.length - t) / r : 1), k = near < 1 ? Math.max(0.04, Math.sqrt(1 - (1 - near) ** 2)) : 1;
      for (let j = 0; j < q.length; j++) q[j] *= MM * k;
      if (spec.clear) { const R = axles.radius + spec.clear.gap * MM, az = spec.clear.wheel === "rear" ? axles.rear : axles.front; const away = spec.clear.wheel === "rear" ? 1 : -1; for (let j = 0; j < PTS; j++) { if (q[j * 2 + 1] * away > 0) continue; const y = c.y + v.y * q[j * 2 + 1] - axles.radius, z = c.z + v.z * q[j * 2 + 1] - az, B = y * v.y + z * v.z, C = y * y + z * z - R * R; if (C < 0) q[j * 2 + 1] += -B + away * Math.sqrt(B * B - C); } }
      this.c.push(c); this.u.push(u); this.front.push(v); this.w.push(w); this.tangent.push(T); this.poly.push(q); const thin = new Float64Array(FIELD * 2); for (let j = 0; j < FIELD; j++) { thin[j * 2] = q[j * 2 * PTS / FIELD]; thin[j * 2 + 1] = q[j * 2 * PTS / FIELD + 1]; } this.flat.push(thin); let far = 0; for (let j = 0; j < FIELD; j++) far = Math.max(far, Math.hypot(thin[j * 2], thin[j * 2 + 1])); this.reach.push(far);
      for (let j = 0; j < PTS; j += 2) this.box.expandByPoint(this.point(t / this.length, j / PTS));
    }
    this.slabs = new Float64Array(this.c.length * 4); this.c.forEach((c, i) => { const w = this.w[i]; this.slabs.set([w.x, w.y, w.z, w.dot(c)], i * 4); });
    if (Array.isArray(spec.paint)) for (const b of spec.paint.slice(0, -1)) if (!b.fade) this.cuts.push({ t: b.to, slant: (b.slant ?? 0) * MM / this.length });
  }
  /** Point on the surface: share of the length, share of the way around from the front. */
  point(t: number, around: number, to = V()) {
    const x = Math.min(1, Math.max(0, t)) * this.n, i = Math.min(this.n - 1, Math.floor(x)), f = i >= this.c.length - 1 ? 0 : x - i, j = i + (f ? 1 : 0), k = ((around % 1) + 1) % 1 * PTS, a = Math.floor(k) % PTS, b = (a + 1) % PTS, g = k - Math.floor(k), P = this.poly;
    const at = (q: number[], o: number) => q[a * 2 + o] + (q[b * 2 + o] - q[a * 2 + o]) * g, x0 = at(P[i], 0), y0 = at(P[i], 1); to.copy(this.c[i]).addScaledVector(this.u[i], x0).addScaledVector(this.front[i], y0); if (!f) return to;
    const r = this.c[j].clone().addScaledVector(this.u[j], at(P[j], 0)).addScaledVector(this.front[j], at(P[j], 1)); return to.lerp(r, f);
  }
  normal(t: number, around: number, to = V()) {
    const e = 0.4 / this.n, a = this.point(t, around + 0.006), b = this.point(t, around - 0.006), c = this.point(Math.min(1, t + e), around), d = this.point(Math.max(0, t - e), around); to.copy(a.sub(b)).cross(c.sub(d)); const i = Math.round(Math.min(1, Math.max(0, t)) * this.n);
    if (to.lengthSq() < 1e-18) return to.copy(this.w[i]).multiplyScalar(t < 0.5 ? -1 : 1); to.normalize(); return to.dot(this.point(t, around).sub(this.c[i])) < 0 ? to.negate() : to;
  }
  /** Distance around the tube, m. */
  around(t: number) { const q = this.poly[Math.round(t * this.n)]; let l = 0; for (let j = 0; j < PTS; j++) { const k = (j + 1) % PTS; l += Math.hypot(q[k * 2] - q[j * 2], q[k * 2 + 1] - q[j * 2 + 1]); } return l; }
  /** Which way around the surface lies at this height of the section: from -0.5 at the back edge to 0.5 at the front, on the left or the right side. */
  aroundAt(t: number, high: number, left: boolean) {
    const q = this.poly[Math.round(Math.min(1, Math.max(0, t)) * this.n)]; let lo = 1e9, hi = -1e9; for (let j = 0; j < PTS; j++) { lo = Math.min(lo, q[j * 2 + 1]); hi = Math.max(hi, q[j * 2 + 1]); }
    const want = lo + (hi - lo) * (high + 0.5), i = Math.round(t * this.n), pos = this.u[Math.min(this.n, i)].x > 0 === left; let best = 0.25, off = 1e9;
    for (let j = 0; j <= PTS / 2; j++) { const a = pos ? j : (PTS - j) % PTS, b = pos ? j + 1 : (PTS - j - 1 + PTS) % PTS, y0 = q[a * 2 + 1], y1 = q[(b % PTS) * 2 + 1]; if ((y0 - want) * (y1 - want) <= 0) { const f = (want - y0) / (y1 - y0 || 1); return ((pos ? j + f : PTS - j - f) / PTS + 1) % 1; } if (Math.abs(y0 - want) < off) { off = Math.abs(y0 - want); best = a / PTS; } }
    return best;
  }
  /** Roughly how far a point is from the surface; negative inside. */
  dist(p: THREE.Vector3) {
    const B = this.box, m = 0.03; if (p.x < B.min.x - m || p.x > B.max.x + m || p.y < B.min.y - m || p.y > B.max.y + m || p.z < B.min.z - m || p.z > B.max.z + m) return 1;
    const W = this.slabs, g = (i: number) => W[i * 4] * p.x + W[i * 4 + 1] * p.y + W[i * 4 + 2] * p.z - W[i * 4 + 3]; let best = 1, before = g(0);
    if (before < 0) best = Math.min(best, this.across(p, 0, 0, -before));
    // Finds the slice the point lies in: in strides first, then one by one.
    for (let i = 0; i < this.n; i += 4) { const end = Math.min(this.n, i + 4), next = g(end); if (before >= 0 && next < 0) { let a = before; for (let j = i; j < end; j++) { const b = g(j + 1); if (a >= 0 && b < 0) { const d = this.across(p, j, a / (a - b), 0); if (d < best) best = d; } a = b; } } before = next; }
    return before >= 0 ? Math.min(best, this.across(p, this.n, 0, before)) : best;
  }
  private across(p: THREE.Vector3, i: number, f: number, past: number) {
    const j = Math.min(this.n, i + 1), ca = this.c[i], cb = this.c[j], ua = this.u[i], ub = this.u[j], va = this.front[i], vb = this.front[j], x = p.x - ca.x - (cb.x - ca.x) * f, y = p.y - ca.y - (cb.y - ca.y) * f, z = p.z - ca.z - (cb.z - ca.z) * f, L = (a: number, b: number) => a + (b - a) * f;
    const px = x * L(ua.x, ub.x) + y * L(ua.y, ub.y) + z * L(ua.z, ub.z), py = x * L(va.x, vb.x) + y * L(va.y, vb.y) + z * L(va.z, vb.z), A = this.flat[i], C = this.flat[j]; const wide = Math.max(this.reach[i], this.reach[j]), apart = Math.hypot(px, py) - wide; if (apart > 0.03) return apart; let d = 1e9, inside = false, x0 = L(A[FIELD * 2 - 2], C[FIELD * 2 - 2]), y0 = L(A[FIELD * 2 - 1], C[FIELD * 2 - 1]);
    for (let k = 0; k < FIELD; k++) { const x1 = L(A[k * 2], C[k * 2]), y1 = L(A[k * 2 + 1], C[k * 2 + 1]), ex = x1 - x0, ey = y1 - y0, wx = px - x0, wy = py - y0, h = Math.min(1, Math.max(0, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1e-12))), dx = wx - ex * h, dy = wy - ey * h; d = Math.min(d, dx * dx + dy * dy); if (y0 > py !== y1 > py && px < ((x1 - x0) * (py - y0)) / (y1 - y0) + x0) inside = !inside; x0 = x1; y0 = y1; }
    d = Math.sqrt(d) * (inside ? -1 : 1); return past ? (d > 0 ? Math.hypot(d, past) : past) : d;
  }
  ink(t: number, around: number, p: THREE.Vector3): Ink {
    const q = this.spec.paint; if (typeof q === "function") return q({ t, around, p }); if (!Array.isArray(q)) return q;
    for (let i = 0; i < q.length; i++) { const b = q[i], next = q[i + 1]; if (!next || t < b.to - (b.fade ?? 0) / 2) return b.ink; if (b.fade && t < b.to + b.fade / 2) return mix(b.ink, next.ink, smooth(b.to - b.fade / 2, b.to + b.fade / 2, t)); if (t < b.to) return b.ink; }
    return q.at(-1)!.ink;
  }
  /** Shares of the length that need a ring of points at this distance level. */
  rings(level: number, others: Loft[]): { t: number; slant: number; edge?: number }[] {
    const Q = LEVEL[level], n = this.n, out = [0], size = (i: number) => { const q = this.poly[i]; let a = 0, b = 0; for (let j = 0; j < PTS; j++) { a = Math.max(a, Math.abs(q[j * 2])); b += Math.abs(q[j * 2 + 1]); } return [a, b / PTS]; }, dt = this.length / n, k = this.spec.detail ?? 1, probe = V(); let from = 0;
    const near = others.map((o) => o.box.clone().expandByScalar(0.03)), close = Array.from({ length: n + 1 }, (_, i) => { if (Q.joint >= 1) return false; for (const [k, o] of others.entries()) if (near[k].distanceToPoint(this.c[i]) < 0.06) for (let a = 0; a < 6; a++) { const d = o.dist(this.point(i / n, a / 6, probe)); if (Math.abs(d) < Math.min(this.blend, o.blend) + 0.004) return true; } return false; });
    for (let i = 1; i < n; i++) { const run = (i - from) * dt, [w0, d0] = size(from), [w1, d1] = size(i), bend = this.tangent[from].angleTo(this.tangent[i]) + this.front[from].angleTo(this.front[i]) * 0.5; if (run >= Q.step / k || bend > Q.bend || Math.abs(w1 - w0) > Q.grow * Math.max(w0, 0.004) || Math.abs(d1 - d0) > Q.grow * Math.max(d0, 0.003) || (close[i] && run >= Q.joint)) { out.push(i / n); from = i; } }
    out.push(1); const rows: { t: number; slant: number; edge?: number }[] = out.map((t) => ({ t, slant: 0 }));
    for (const c of this.cuts) { const room = Math.abs(c.slant) / 2 + 0.002; for (let i = rows.length - 1; i >= 0; i--) if (rows[i].edge === undefined && Math.abs(rows[i].t - c.t) < room && rows[i].t > 0 && rows[i].t < 1) rows.splice(i, 1); rows.push({ ...c, edge: -1 }, { ...c, edge: 1 }); }
    return rows.sort((a, b) => a.t - b.t || (a.edge ?? 0) - (b.edge ?? 0));
  }
}

/** The tubes of a bike, ready to be covered with triangles in any level of detail. */
export class Frame {
  readonly lofts: Loft[] = [];
  constructor(tubes: Tube[], readonly axles: Axles) { for (const t of tubes) { this.lofts.push(new Loft(t, axles)); if (!t.mirror) continue; const a = this.lofts.at(-1)!, b = new Loft(t, axles, true); this.lofts.push(b); if (Math.abs(t.stops[0].at[0]) < 0.01) { a.twin = b; b.twin = a; } } }
  find(name: string) { const l = this.lofts.filter((q) => q.spec.name === name); if (!l.length) throw new Error(`no tube called ${name}`); return l; }
  private even(group?: string) { return this.lofts.every((l) => l.spec.group !== group || !group || l.spec.mirror || l.spec.stops.every((q) => !q.at[0])); }
  private kin(l: Loft) { return l.spec.group ? this.lofts.filter((o) => o !== l && o !== l.twin && o.spec.group === l.spec.group && o.box.clone().expandByScalar(0.03).intersectsBox(l.box)) : []; }
  /** Moves a point of a tube on to the skin it shares with its neighbours, and finds the direction the skin faces there. */
  private settle(l: Loft, near: Loft[], p: THREE.Vector3, n: THREE.Vector3) {
    const F = (x: number, y: number, z: number) => { q.set(x, y, z); let d = whole(l); for (const o of near) if (!o.twin || o.box.max.x > -o.box.min.x || !near.includes(o.twin)) d = smin(d, whole(o), Math.min(l.blend, o.blend) || 1e-4); return d; }, q = V(), e = 0.0007, whole = (o: Loft) => (o.twin ? Math.min(o.dist(q), o.twin.dist(q)) : o.dist(q));
    for (let k = 0; k < 4; k++) { const { x, y, z } = p;
      if (k < 3) { const h = F(x, y, z); n.set(F(x + e, y, z) - h, F(x, y + e, z) - h, F(x, y, z + e) - h); const g = n.length() / e; if (g < 1e-6) return; n.normalize(); if (Math.abs(h) > 1e-5) { p.addScaledVector(n, -Math.max(-0.006, Math.min(0.006, h / Math.max(0.4, g)))); continue; } }
      n.set(F(x + e, y, z) - F(x - e, y, z), F(x, y + e, z) - F(x, y - e, z), F(x, y, z + e) - F(x, y, z - e)); n.normalize(); return; }
  }
  /** Point of a tube's finished skin. */
  skin(l: Loft, t: number, around: number, kin = this.kin(l)) {
    const p = l.point(t, around), n = l.normal(t, around), d = kin.map((o) => o.dist(p)), near = kin.filter((o, i) => d[i] < Math.min(l.blend, o.blend) + 0.002), depth = Math.min(1, ...d);
    if (near.length && depth > -0.012) this.settle(l, near, p, n); return { p, n, depth };
  }
  cover(s: Skin, level: number) {
    const N = LEVEL[level].around; let last: [Loft, number, number] | null = null;
    for (const l of this.lofts) {
      // The other side of a pair is a mirror image, unless something it joins is lopsided.
      if (last && last[0].spec === l.spec && typeof l.spec.paint !== "function" && this.even(l.spec.group)) { s.mirror(last[1], last[2]); last = null; continue; }
      last = [l, s.count, s.triangles];
      const kin = this.kin(l), sides = Math.max(level ? 5 : 8, Math.round((N * (l.spec.detail ?? 1)) / 2) * 2), rows = l.rings(level, kin), base = s.count, inside: boolean[] = [];
      for (const r of rows) for (let i = 0; i < sides; i++) {
        const a = i / sides, t = Math.min(1, Math.max(0, r.t + r.slant * -Math.cos(a * Math.PI * 2) / 2)), { p, n, depth } = this.skin(l, t, a, kin); inside.push(depth < -0.0015);
        s.vertex(p, n, l.ink(r.edge ? r.t + r.edge * 1e-4 : r.t, a, p));
      }
      for (let k = 0; k < rows.length - 1; k++) { if (rows[k].edge === -1 && rows[k + 1].edge === 1) continue; for (let i = 0; i < sides; i++) { const a = k * sides + i, b = k * sides + ((i + 1) % sides), c = a + sides, d = b + sides; if (!(inside[a] && inside[b] && inside[c])) s.face(base + a, base + b, base + c); if (!(inside[b] && inside[d] && inside[c])) s.face(base + b, base + d, base + c); } }
      for (const [e, t] of [[0, 0], [1, 1]] as const) { const end = l.spec.ends?.[e] ?? "open"; if (end === "open") continue; const n = l.tangent[t ? l.n : 0].clone().multiplyScalar(t ? 1 : -1), first = s.count, c = V(), ring: THREE.Vector3[] = []; for (let i = 0; i < sides; i++) { const p = l.point(t, i / sides); ring.push(p); c.add(p); } c.multiplyScalar(1 / sides); const ink = l.ink(t, 0, c); s.vertex(c, n, ink); for (const p of ring) s.vertex(p, n, ink); for (let i = 0; i < sides; i++) s.face(first, first + 1 + i, first + 1 + ((i + 1) % sides)); }
    }
  }
}
