import { Course, type CourseData, type Pose } from "./course";
import type { Arm, Network, Portal, Street } from "./network";
import { cornerLimits } from "./physics";

export type Turn = "left" | "straight" | "right";
export interface Option { arm: Arm; turn: Turn; name: string; /** Where it leads, for a road to another course. */ to?: string; /** Stays on the course. */ course: boolean }
export interface Junction { /** Metres along the ride. */ s: number; options: Option[]; chosen: number }
/** Moves a point from one world to the next: a turn about the vertical axis, then a shift. */
export interface Shift { cos: number; sin: number; x: number; y: number; z: number }

const AHEAD = 420, KEEP = 160, UTURN = 2.4;
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The road under a free ride. It looks like a course to the rest of the game, but it is laid down a few hundred metres
 * ahead of the rider as they choose where to go, so distance only ever counts up.
 */
export class Roam extends Course {
  /** Distance of the first stored metre. */
  private base = 0; private X: number[] = []; private Y: number[] = []; private Z: number[] = []; private W: number[] = []; private line: number[] = []; private on: { street: Street; m: number; dir: 1 | -1 }[] = [];
  private curv = new Float32Array(0); private mid = new Float32Array(0); private lim = new Map<number, Float32Array>();
  /** Where the laid road ends: the last street, and which way along it. */
  private tip!: { street: Street; dir: 1 | -1 };
  next: Junction | null = null; goal: Portal | "course" | null = null; private routes = new Map<Portal | "course", (Arm | null)[]>();
  /** Rides past the end of a road to another course until the next world is ready. Zero at the end of the mapped part. */
  private overrun: { from: number } | null = null;
  constructor(public place: Course, public net: Network, start = 0) {
    super({ ...place.d, x: place.d.x.slice(0, 8), y: place.d.y.slice(0, 8), z: place.d.z.slice(0, 8) } as CourseData);
    const s = place.wrap(start); let street = net.loop.find((q) => { const d = place.wrap(s - q.from!); return d < q.n - 1; })!; street ??= net.loop[0]; const m = Math.min(street.n - 2, Math.round(place.wrap(s - street.from!)));
    this.base = -Math.min(m, 30); this.lay(street, 1, m + this.base, street.n - 1); this.tip = { street, dir: 1 }; this.extend(0); this.measure();
  }
  override get length() { return Infinity; }
  override wrap(s: number) { return s; }
  override delta(a: number, b: number) { return b - a; }
  private i(s: number) { return Math.max(1, Math.min(this.X.length - 3, s - this.base)); }

  override pose(s: number, out: Pose = {} as Pose): Pose {
    const f = this.i(s), i = Math.floor(f), t = f - i, { X, Y, Z } = this, L = (a: ArrayLike<number>) => a[i] + (a[i + 1] - a[i]) * t;
    out.x = L(X); out.y = L(Y); out.z = L(Z); out.curv = L(this.curv); out.line = L(this.line);
    const tx = (X[i + 1] - X[i - 1]) * (1 - t) + (X[i + 2] - X[i]) * t, tz = (Z[i + 1] - Z[i - 1]) * (1 - t) + (Z[i + 2] - Z[i]) * t, m = Math.hypot(tx, tz) || 1;
    out.tx = tx / m; out.tz = tz / m; out.grade = ((Y[i + 1] - Y[i - 1]) * (1 - t) + (Y[i + 2] - Y[i]) * t) / 2; return out;
  }
  override limit(s: number, grip: number) {
    let l = this.lim.get(grip); if (!l) this.lim.set(grip, (l = cornerLimits(this.curv, 1, false, grip))); const f = this.i(s), i = Math.floor(f); return l[i] + (l[i + 1] - l[i]) * (f - i);
  }
  override gain(s: number, lateral: number) { const f = this.i(s), i = Math.floor(f); return 1 / Math.max(0.5, 1 - (this.mid[i] + (this.mid[i + 1] - this.mid[i]) * (f - i)) * lateral); }
  override latLon(x: number, z: number) { return this.place.latLon(x, z); }

  /** The street at a point of the ride. */
  at(s: number) { return this.on[Math.floor(this.i(s))]; }
  /** Course distance at a point of the ride, or null when it is off the course. */
  station(s: number): number | null { const q = this.at(s); return q.street.from === null ? null : this.place.wrap(q.street.from + q.m + q.dir * ((s - this.base) % 1)); }
  name(s: number) { const q = this.at(s); return this.net.nameOf(q.street, q.m); }
  /** The stretch from a to b as course distance, when both are on the course and riding it forwards. */
  override trace(a: number, b: number): [number, number, number] | null {
    const p = this.at(a), q = this.at(b); if (p.street.from === null || q.street.from === null || q.dir < 0 || p.dir < 0) return null;
    const m = this.station(a)!, d = this.place.wrap(this.station(b)! - m); return d < 60 ? [m, m + d, this.place.length] : null;
  }

  /** Lays part of a street, one point a metre, from its metre `a` to `b` and including both. */
  private lay(street: Street, dir: 1 | -1, a: number, b: number) {
    const side = Math.min(street.hw - 0.9, Math.max(0.9, street.hw * 0.5));
    for (let i = Math.round(a); dir > 0 ? i <= b : i >= b; i += dir) this.push(street.x[i], street.y[i], street.z[i], street.hw, side, street, i, dir);
  }
  private push(x: number, y: number, z: number, w: number, line: number, street: Street, m: number, dir: 1 | -1) { this.X.push(x); this.Y.push(y); this.Z.push(z); this.W.push(w); this.line.push(line); this.on.push({ street, m, dir }); }
  private get end() { return this.base + this.X.length - 1; }
  private cut(s: number) { const n = Math.max(2, Math.floor(s - this.base) + 1); if (n < this.X.length) for (const a of [this.X, this.Y, this.Z, this.W, this.line, this.on]) a.length = n; }

  /** Where the road can go from the end of a street, in order from left to right. */
  private choices(street: Street, dir: 1 | -1): Option[] {
    const node = dir > 0 ? street.b : street.a, came = this.net.arms[node].find((q) => q.street === street && q.out === dir < 0)!, own = street.from !== null;
    const list = this.net.arms[node].filter((q) => q !== came).map((arm) => ({ arm, angle: wrapAngle(Math.atan2(arm.tz, arm.tx) - Math.atan2(-came.tz, -came.tx)) }));
    const open = list.filter((q) => Math.abs(q.angle) < 2.45), use = (open.length ? open : list).sort((p, q) => p.angle - q.angle);
    // The gentlest arm goes straight on; everything to either side of it is a turn.
    const flat = use.reduce((k, q, i) => (Math.abs(q.angle) < Math.abs(use[k].angle) ? i : k), 0), ahead = use.length > 0 && Math.abs(use[flat].angle) < 0.62;
    return use.map(({ arm, angle }, i) => ({ arm, turn: ahead && i === flat ? "straight" : (ahead ? i < flat : angle < 0) ? "left" : "right", name: arm.street.portal?.name ?? this.net.nameOf(arm.street, arm.out ? 25 : arm.street.n - 25), to: arm.street.portal?.sign, course: own && arm.street.from !== null }));
  }
  /** The way to go unless the rider says otherwise: towards the goal, else along the course, else straight on. */
  private usual(street: Street, dir: 1 | -1, list: Option[]) {
    const node = dir > 0 ? street.b : street.a;
    if (this.goal) { let r = this.routes.get(this.goal); if (!r) this.routes.set(this.goal, (r = this.net.routeTo(this.goal))); const want = r[node], k = list.findIndex((q) => q.arm === want); if (k >= 0) return k; }
    if (street.from !== null) { const k = list.findIndex((q) => q.arm.street.from !== null && q.arm.out === dir > 0 && Math.abs(this.place.delta(dir > 0 ? street.from! + street.n - 1 : street.from!, dir > 0 ? q.arm.street.from! : q.arm.street.from! + q.arm.street.n - 1)) < 4); if (k >= 0) return k; }
    const straight = list.findIndex((q) => q.turn === "straight"); if (straight >= 0 && !list[straight].to) return straight; const k = list.findIndex((q) => !q.to); return Math.max(0, k);
  }

  /** Lays road until there is enough ahead of `s`. Stops at the first real choice, so the rider can still change it. */
  private extend(s: number) {
    let guard = 0;
    while (this.end < s + AHEAD && guard++ < 60) {
      const { street, dir } = this.tip, node = dir > 0 ? street.b : street.a;
      if (this.overrun) { const a = this.X.length, dx = this.X[a - 1] - this.X[a - 3], dz = this.Z[a - 1] - this.Z[a - 3], l = Math.hypot(dx, dz); this.push(this.X[a - 1] + dx / l, this.Y[a - 1], this.Z[a - 1] + dz / l, this.W[a - 1], this.line[a - 1], street, street.n - 1, dir); guard--; continue; }
      const list = this.choices(street, dir);
      if (!list.length) { if (street.portal && dir > 0) this.overrun = { from: this.end }; else this.around(this.end - 6); continue; }
      const real = list.length > 1; if (real && this.next && this.next.s > s) { /* one open question at a time */ this.join(list[this.usual(street, dir, list)].arm, node); continue; }
      const chosen = this.usual(street, dir, list); if (real) this.next = { s: this.end, options: list, chosen }; this.join(list[chosen].arm, node);
    }
  }
  /** Carries the road through a junction and on to the end of the next street. */
  private join(arm: Arm, node: number) {
    const { street: a, dir } = this.tip, b = arm.street, back: 1 | -1 = arm.out ? 1 : -1, first = arm.out ? 0 : b.n - 1, n = this.X.length;
    const ax = this.X[n - 1] - this.X[Math.max(0, n - 7)], az = this.Z[n - 1] - this.Z[Math.max(0, n - 7)], angle = Math.abs(wrapAngle(Math.atan2(arm.tz, arm.tx) - Math.atan2(az, ax))), same = a.from !== null && b.from !== null && dir === back && angle < 0.5; void node;
    if (same) this.lay(b, back, first + back, back > 0 ? b.n - 1 : 0);
    else {
      // Leave one road and join the other on a curve that starts and ends a little way from the junction.
      const want = angle < 0.35 ? 6 : Math.min(17, 5 + Math.max(a.hw, b.hw) + 3), t0 = Math.floor(Math.max(2, Math.min(want, a.n * 0.42))), t1 = Math.floor(Math.max(2, Math.min(want, b.n * 0.42)));
      this.cut(this.end - t0); const k = this.X.length - 1, p = [this.X[k], this.Y[k], this.Z[k]], j = first + back * t1, q = [b.x[j], b.y[j], b.z[j]], u = [this.X[k] - this.X[k - 1], this.Z[k] - this.Z[k - 1]], v = [b.x[j + back] - b.x[j], b.z[j + back] - b.z[j]], U = Math.hypot(u[0], u[1]) || 1, V = Math.hypot(v[0], v[1]) || 1, D = Math.hypot(q[0] - p[0], q[2] - p[2]), h = Math.min((t0 + t1) * 0.3, (D * 4) / 3 / (1 + Math.cos(angle / 2)));
      const bez = (t: number, c: 0 | 2) => { const i = c ? 1 : 0, w = 1 - t; return w * w * w * p[c] + 3 * w * w * t * (p[c] + (u[i] / U) * h) + 3 * w * t * t * (q[c] - (v[i] / V) * h) + t * t * t * q[c]; };
      const N = 48, len = [0]; for (let i = 1; i <= N; i++) len.push(len[i - 1] + Math.hypot(bez(i / N, 0) - bez((i - 1) / N, 0), bez(i / N, 2) - bez((i - 1) / N, 2))); const total = len[N], m = Math.max(2, Math.round(total)), la = this.line[k], lb = Math.min(b.hw - 0.9, Math.max(0.9, b.hw * 0.5));
      for (let i = 1, g = 0; i < m; i++) { const s = (i * total) / m; while (g < N - 1 && len[g + 1] < s) g++; const t = (g + (s - len[g]) / (len[g + 1] - len[g] || 1)) / N, f = i / m, half = f < 0.5; this.push(bez(t, 0), p[1] + (q[1] - p[1]) * f * f * (3 - 2 * f), bez(t, 2), Math.min(a.hw, b.hw), la + (lb - la) * f, half ? a : b, half ? (dir > 0 ? a.n - 1 : 0) : first, half ? dir : back); }
      this.lay(b, back, j, back > 0 ? b.n - 1 : 0);
    }
    this.tip = { street: b, dir: back };
  }
  /** Turns the road round on itself at a point, back the way it came. */
  private around(s: number) {
    this.cut(s); const n = this.X.length - 1, { street, m, dir } = this.on[n], x = this.X[n], y = this.Y[n], z = this.Z[n], a = Math.atan2(z - this.Z[n - 2], x - this.X[n - 2]), steps = Math.round(Math.PI * UTURN);
    // The middle of the road hardly moves while the direction swings through half a circle, so a rider on the right comes round to the other side.
    const r = 0.35; let px = x, pz = z; for (let i = 1; i <= steps; i++) { const h = a - (Math.PI * (i - 0.5)) / steps; px += Math.cos(h) * r; pz += Math.sin(h) * r; this.push(px, y, pz, this.W[n], UTURN, street, m, i * 2 > steps ? (-dir as 1 | -1) : dir); }
    const back = -dir as 1 | -1, from = this.X.length; this.lay(street, back, m + back, back > 0 ? street.n - 1 : 0);
    // Ease the half metre the turn drifted sideways back onto the road.
    const dx = px - x, dz = pz - z; for (let i = from, k = 1; i < this.X.length && k < 24; i++, k++) { const f = 1 - k / 24, g = f * f * (3 - 2 * f); this.X[i] += dx * g; this.Z[i] += dz * g; }
    this.tip = { street, dir: back }; this.next = null; this.overrun = null;
  }

  /** Bend of every laid metre, for the middle of the road and for the line the rider takes. */
  private measure() {
    const n = this.X.length, mid = new Float32Array(n), own = new Float32Array(n), { X, Z } = this;
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3), ux = X[i] - X[a], uz = Z[i] - Z[a], vx = X[b] - X[i], vz = Z[b] - Z[i], q = Math.hypot(ux, uz) * Math.hypot(vx, vz); mid[i] = q > 0.5 ? Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz) / Math.max(1, (b - a) / 2) : 0; }
    for (let i = 0; i < n; i++) if (this.on[i].dir !== this.on[Math.min(n - 1, i + 8)].dir || this.on[i].dir !== this.on[Math.max(0, i - 8)].dir) { own[i] = -1 / UTURN; mid[i] = 0; } else own[i] = mid[i] / Math.max(0.4, 1 - mid[i] * this.line[i]);
    const soft = new Float32Array(n); for (let i = 0; i < n; i++) { let sum = 0, k = 0; for (let j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3); j++) { sum += own[j]; k++; } soft[i] = sum / k; }
    this.mid = mid; this.curv = soft; this.lim.clear();
  }

  /** Call every step: lays more road and forgets what is far behind. `first` is the leading rider's distance, `last` the furthest back. */
  follow(s: number, first = s, last = s) {
    (this.d as { roadHalfWidth: number }).roadHalfWidth = this.W[Math.floor(this.i(s))];
    if (this.next && first > this.next.s - 20) this.next = null;                 // too late to change
    if (this.end < first + AHEAD - 60 || (!this.next && this.end < first + AHEAD)) { const was = this.X.length; this.extend(first); if (this.X.length !== was) this.measure(); }
    const spare = Math.floor(Math.min(s, last) - KEEP - this.base); if (spare > 600) { for (const a of [this.X, this.Y, this.Z, this.W, this.line, this.on]) a.splice(0, spare); this.base += spare; this.measure(); }
  }
  /** Takes another of the ways open at the next junction. */
  choose(k: number) {
    const j = this.next; if (!j || !j.options[k] || k === j.chosen) return; const arm = j.options[k].arm, came = this.on[Math.floor(this.i(j.s - 24))];
    this.cut(j.s - 24); this.tip = { street: came.street, dir: came.dir }; this.lay(came.street, came.dir, came.m + came.dir, came.dir > 0 ? came.street.n - 1 : 0); j.s = this.end; j.chosen = k; this.overrun = null; this.join(arm, 0); this.extend(j.s - AHEAD + 1); this.measure();
  }
  /** Heads for somewhere: every junction from here on takes the shortest way there. */
  head(goal: Portal | "course" | null) { this.goal = goal; const j = this.next; if (!j) return; const came = this.on[Math.floor(this.i(j.s - 24))]; this.choose(this.usual(came.street, came.dir, j.options)); }
  /** Turns round as soon as there is room to slow down. */
  turnBack(s: number, v: number, first = s) { const at = Math.max(s, first) + (v * v) / 6 + 7; this.around(at); this.extend(first); this.measure(); return at; }

  /** The road to another course the rider is on, with how far they are along it, if they are riding towards the other course. */
  leaving(s: number): { portal: Portal; along: number; past: number } | null {
    const q = this.at(s); if (!q.street.portal || q.dir < 0) return null; const past = this.overrun ? Math.max(0, s - this.overrun.from) : 0; return { portal: q.street.portal, along: past ? q.street.n - 1 + past : q.m, past };
  }
  /** Metres left to the mapped part of the road the rider is coming in on, or null. */
  arriving(s: number): { portal: Portal; along: number } | null { const q = this.at(s); return q.street.portal && q.dir < 0 ? { portal: q.street.portal, along: q.m + (this.incoming && s < this.incoming ? this.incoming - s : 0) } : null; }
  private incoming = 0;

  /**
   * Swaps the world under the rider. Both roads end in the same straight, so the old one is laid over the new one, facing
   * the other way, and the ride carries on out of it. Returns the move, so everything else that is drawn can follow.
   */
  cross(s: number, place: Course, net: Network, portal: Portal, module: number, least: number): Shift {
    const p = this.pose(s), q = portal.street, e = q.n - 1, hx = q.x[e] - q.x[e - 6], hz = q.z[e] - q.z[e - 6], h = Math.hypot(hx, hz), past = this.overrun ? s - this.overrun.from : 0;
    // Lamps and joints repeat every `module` metres; keep in step with them so nothing jumps.
    const v = least + ((((-past - least) % module) + module) % module), tx = q.x[e] + (hx / h) * v, tz = q.z[e] + (hz / h) * v, turn = Math.atan2(-hz, -hx) - Math.atan2(p.tz, p.tx), cos = Math.cos(turn), sin = Math.sin(turn);
    const m: Shift = { cos, sin, x: tx - (p.x * cos - p.z * sin), z: tz - (p.x * sin + p.z * cos), y: q.y[e] - p.y };
    for (let i = 0; i < this.X.length; i++) { const x = this.X[i], z = this.Z[i]; this.X[i] = x * cos - z * sin + m.x; this.Z[i] = x * sin + z * cos + m.z; this.Y[i] += m.y; this.on[i] = { street: q, m: e, dir: -1 }; }
    this.place = place; this.net = net; this.routes.clear(); this.next = null; this.overrun = null; this.goal = null; Object.assign(this.d, { ...place.d, x: this.d.x, y: this.d.y, z: this.d.z });
    const n = Math.floor(this.i(s)), left = v - (s - this.base - n); this.cut(this.base + n); for (let k = n; k + 1 < n + left; k++) { const u = left - (k + 1 - n); if (u < 0.5) break; this.push(q.x[e] + (hx / h) * u, q.y[e], q.z[e] + (hz / h) * u, q.hw, this.line[n], q, e, -1); }
    this.incoming = this.end + 1; this.tip = { street: q, dir: -1 }; this.lay(q, -1, e, 0); this.extend(s); this.measure(); return m;
  }
}
