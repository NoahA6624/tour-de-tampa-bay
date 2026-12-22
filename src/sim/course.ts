import { cornerLimits } from "./physics";

export interface Segment { type: "sprint" | "kom"; name: string; atKm: number; lengthM: number }
export interface CourseData {
  id: string; name: string; stage: string; closedLoop: boolean; step: number; length: number; roadHalfWidth: number;
  origin: { lon: number; lat: number; mx: number; my: number }; size: [number, number];
  segments: Segment[]; x: number[]; z: number[]; y: number[]; line: number[]; curv: number[];
  terrain: [number, number]; aerial: [number, number];
}
export interface Pose { x: number; y: number; z: number; tx: number; tz: number; grade: number; curv: number; line: number }

/** The closed centreline, addressed by distance in metres. */
export class Course {
  readonly n: number;
  readonly limits: Float32Array;
  constructor(readonly d: CourseData) {
    this.n = d.x.length;
    this.limits = cornerLimits(d.curv, d.step, d.closedLoop);
  }
  get length() { return this.d.length; }
  wrap(s: number) { const L = this.d.length; return ((s % L) + L) % L; }

  /** Signed shortest distance from a to b along the loop. */
  delta(a: number, b: number) { const L = this.d.length; const w = this.wrap(b - a); return w > L / 2 ? w - L : w; }

  pose(s: number, out: Pose = {} as Pose): Pose {
    const { d, n } = this;
    const f = this.wrap(s) / d.step;
    const i = Math.floor(f) % n, j = (i + 1) % n, h = (i - 1 + n) % n, k = (i + 2) % n, t = f - Math.floor(f);
    const L = (a: number[]) => a[i] + (a[j] - a[i]) * t;
    out.x = L(d.x); out.y = L(d.y); out.z = L(d.z); out.curv = L(d.curv); out.line = L(d.line);
    // Central differences blended between stations keep the heading continuous.
    let tx = (d.x[j] - d.x[h]) * (1 - t) + (d.x[k] - d.x[i]) * t, tz = (d.z[j] - d.z[h]) * (1 - t) + (d.z[k] - d.z[i]) * t;
    const m = Math.hypot(tx, tz) || 1;
    out.tx = tx / m; out.tz = tz / m;
    out.grade = (((d.y[j] - d.y[h]) * (1 - t) + (d.y[k] - d.y[i]) * t)) / (2 * d.step);
    return out;
  }
  limit(s: number) {
    const f = this.wrap(s) / this.d.step, i = Math.floor(f) % this.n;
    return this.limits[i] + (this.limits[(i + 1) % this.n] - this.limits[i]) * (f - Math.floor(f));
  }
  latLon(x: number, z: number): [number, number] {
    const o = this.d.origin;
    return [o.lat - z / o.my, o.lon + x / o.mx];
  }
}
