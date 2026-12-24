import { cornerLimits } from "./physics";

export interface Segment { type: "sprint" | "kom"; name: string; atKm: number; lengthM: number; bonusSeconds?: number[] }
export interface CourseData {
  id: string; name: string; stage: string; closedLoop: boolean; step: number; length: number; roadHalfWidth: number;
  origin: { lon: number; lat: number; mx: number; my: number }; size: [number, number];
  segments: Segment[]; /** Kilometres at which a time trial is timed, besides the finish. */ timeChecks: number[]; x: number[]; z: number[]; y: number[]; line: number[]; curv: number[];
  terrain: [number, number]; aerial: [number, number];
  /** Metres per unit of the tree positions. */
  treeUnit: number;
  /** Raced against the clock on short laps. */
  criterium?: boolean; city?: string;
  /** Country lanes: grass right up to the asphalt, no kerbs or pavements. */
  rural?: boolean;
  /** First and last station of every bridge. */
  bridges?: [number, number][];
}
export interface Pose { x: number; y: number; z: number; tx: number; tz: number; grade: number; curv: number; line: number }

/** The closed centreline, addressed by distance in metres. */
export class Course {
  readonly n: number;
  /** Curvature of the road centre (1/m, positive to the right), used to convert distance on other lines. */
  private readonly centre: Float32Array;
  private readonly limitCache = new Map<number, Float32Array>();
  constructor(readonly d: CourseData) {
    const n = (this.n = d.x.length);
    this.centre = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = (i - 2 + n) % n, b = (i + 2) % n;
      const ux = d.x[i] - d.x[a], uz = d.z[i] - d.z[a], vx = d.x[b] - d.x[i], vz = d.z[b] - d.z[i];
      this.centre[i] = Math.asin(Math.max(-1, Math.min(1, (ux * vz - uz * vx) / (Math.hypot(ux, uz) * Math.hypot(vx, vz))))) / (2 * d.step);
    }
  }
  limits(grip: number): Float32Array {
    let l = this.limitCache.get(grip);
    if (!l) this.limitCache.set(grip, (l = cornerLimits(this.d.curv, this.d.step, this.d.closedLoop, grip)));
    return l;
  }
  get length() { return this.d.length; }
  wrap(s: number) { const L = this.d.length; return ((s % L) + L) % L; }

  /** Signed shortest distance from a to b along the loop. */
  delta(a: number, b: number) { const L = this.d.length; const w = this.wrap(b - a); return w > L / 2 ? w - L : w; }

  /** How much of the wind gets to a rider: none of it in a tunnel. */
  air(_s: number) { return 1; }
  /** The way from a to b as distances on the course, with the length of a lap. Null when part of it is off the course. */
  trace(a: number, b: number): [number, number, number] | null { return [a, b, this.length]; }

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
  private lerp(a: ArrayLike<number>, s: number) {
    const f = this.wrap(s) / this.d.step, i = Math.floor(f) % this.n;
    return a[i] + (a[(i + 1) % this.n] - a[i]) * (f - Math.floor(f));
  }
  /** Speed at which the road can be turned round on. Only open roads have such turns. */
  turning(_s: number): number { return Infinity; }
  limit(s: number, grip: number) { return this.lerp(this.limits(grip), s); }
  /** Course metres gained per metre ridden: more than 1 on the inside of a bend, less on the outside. */
  gain(s: number, lateral: number) { return 1 / Math.max(0.5, 1 - this.lerp(this.centre, s) * lateral); }
  latLon(x: number, z: number): [number, number] {
    const o = this.d.origin;
    return [o.lat - z / o.my, o.lon + x / o.mx];
  }
}
