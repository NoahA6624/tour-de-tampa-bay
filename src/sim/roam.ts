import { Course, type CourseData, type Pose } from "./course";
import { Loop, Route, runOf, TURN, type Arm, type Network, type Portal, type Street } from "./network";
import { cornerLimits, G } from "./physics";

export type Turn = "left" | "straight" | "right";
export interface Option { arm: Arm; turn: Turn; name: string; /** Where it leads, for a road to another place. */ to?: string; /** Stays on the course being followed. */ course: boolean; /** Another course that turns off this way. */ other?: Loop }
export interface Junction { /** Metres along the ride. */ s: number; options: Option[]; chosen: number }
type Spot = { street: Street; m: number; dir: 1 | -1 };
/** A junction with the road into it as it was before the corner was cut, so another way can still be taken. */
interface Laid extends Junction { street: Street; dir: 1 | -1; /** The way to take in order to turn round behind the junction, and what that was for. */ back: { k: number; goal: Goal } | null; tail: [number, number, number, number, number, Spot][] }
/** Moves a point from one world to the next: a turn about the vertical axis, then a shift. */
export interface Shift { cos: number; sin: number; x: number; y: number; z: number }

const AHEAD = 420, KEEP = 160, PIECE = 500, UTURN = 2.4, BEND = 24;
/** Speed for turning round in the road, m/s, whether or not riders slow down for other bends. */
const ROUND = 5.5;
/** Bends tighter than this, 1/m, are taken slower still than turning round. No course has one. */
const SHARP = 0.4;
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Where to ride: along a course, to another place, or nowhere in particular. */
export type Goal = Portal | Loop | null;

/**
 * The road under a free ride. It looks like a course to the rest of the game, but it is laid down a few hundred metres
 * ahead of the rider as they choose where to go, so distance only ever counts up.
 */
export class Roam extends Course {
  /** Distance of the first stored metre. */
  private base = 0; private X: number[] = []; private Y: number[] = []; private Z: number[] = []; private W: number[] = []; private line: number[] = []; private on: Spot[] = [];
  private curv = new Float32Array(0); private mid = new Float32Array(0); private lim = new Map<number, Float32Array>();
  /** Bends made by turning round, or as tight as that, and the speeds they allow. */
  private spin: Float32Array = new Float32Array(0); private slow: Float32Array | null = null;
  /** Where the laid road ends: the last street, how far along it, and which way. */
  private tip!: Spot;
  private laid: Laid[] = []; goal: Goal = null; private routes = new Map<Portal | Loop, Route>();
  /** The road runs on straight past the end of the map until the next world is ready. */
  private overrun = false;
  /** `loop` is the course that counts: its laps, sprints and finish line. `start` is a distance on it. */
  constructor(public net: Network, public loop: Loop, start = 0) {
    super({ ...loop.course.d, x: loop.course.d.x.slice(0, 8), y: loop.course.d.y.slice(0, 8), z: loop.course.d.z.slice(0, 8) } as CourseData);
    const at = (q: Street) => { const w = runOf(q, loop)!, m = loop.course.wrap((start - w.from) * Math.sign(w.rate)) / Math.abs(w.rate); return m; }, street = loop.streets.find((q) => at(q) < q.n - 1) ?? loop.streets[0], dir = Math.sign(runOf(street, loop)!.rate) as 1 | -1, m = Math.max(1, Math.min(street.n - 2, Math.round(at(street))));
    const back = Math.min(dir > 0 ? m : street.n - 1 - m, 30);
    this.base = -back; this.lay(street, dir, m - dir * back); this.extend(0); this.measure();
  }
  override get length() { return Infinity; }
  override wrap(s: number) { return s; }
  override delta(a: number, b: number) { return b - a; }
  private i(s: number) { return Math.max(1, Math.min(this.X.length - 3, s - this.base)); }

  override pose(s: number, out: Pose = {} as Pose): Pose {
    const f = this.i(s), i = Math.floor(f), t = f - i, { X, Y, Z } = this, L = (a: ArrayLike<number>) => a[i] + (a[i + 1] - a[i]) * t;
    out.x = L(X); out.y = L(Y); out.z = L(Z); out.curv = L(this.curv); out.line = L(this.line);
// Each heading counts the same however close together the points are, so a turn on the spot is as smooth as a bend.
    const ax = X[i + 1] - X[i - 1], az = Z[i + 1] - Z[i - 1], bx = X[i + 2] - X[i], bz = Z[i + 2] - Z[i], a = (1 - t) / (Math.hypot(ax, az) || 1), b = t / (Math.hypot(bx, bz) || 1), tx = ax * a + bx * b, tz = az * a + bz * b, m = Math.hypot(tx, tz) || 1;
    out.tx = tx / m; out.tz = tz / m; out.grade = ((Y[i + 1] - Y[i - 1]) * (1 - t) + (Y[i + 2] - Y[i]) * t) / 2; return out;
  }
  override limit(s: number, grip: number) {
    let l = this.lim.get(grip); if (!l) this.lim.set(grip, (l = cornerLimits(this.curv, 1, false, grip))); const f = this.i(s), i = Math.floor(f); return l[i] + (l[i + 1] - l[i]) * (f - i);
  }
  override turning(s: number) { this.slow ??= cornerLimits(this.spin, 1, false, (ROUND * ROUND) / UTURN / G); const f = this.i(s), i = Math.floor(f), l = this.slow; return l[i] + (l[i + 1] - l[i]) * (f - i); }
  override gain(s: number, lateral: number) { const f = this.i(s), i = Math.floor(f); return 1 / Math.max(0.5, 1 - (this.mid[i] + (this.mid[i + 1] - this.mid[i]) * (f - i)) * lateral); }
  override latLon(x: number, z: number) { return this.loop.course.latLon(x, z); }

  /** The street at a point of the ride. */
  at(s: number) { return this.on[Math.floor(this.i(s))]; }
  /** Distance on the course being followed, or null when it does not come along here. */
  station(s: number): number | null { return this.along(this.loop, s); }
  /** Distance on any of the courses at a point of the ride, or null off it. */
  along(loop: Loop, s: number): number | null { const q = this.at(s), w = runOf(q.street, loop); return w && loop.course.wrap(w.from + w.rate * (q.m + q.dir * ((s - this.base) % 1))); }
  /** 1 when the ride goes the way the course is ridden, -1 against it, 0 off the course. */
  way(s: number, loop = this.loop) { const q = this.at(s), w = runOf(q.street, loop); return w ? Math.sign(w.rate) * q.dir : 0; }
  name(s: number) { const q = this.at(s); return this.net.nameOf(q.street, q.m); }
  /** The stretch from a to b as course distance, when both are on the course and riding it forwards. */
  override trace(a: number, b: number): [number, number, number] | null {
    const { course } = this.loop, now = this.way(b) > 0 && this.way(a) > 0 && !this.changed; this.changed = false; if (!now) { this.reached = null; return null; }
    // Where two stretches meet, the course distance can step back a little. It only counts from the furthest point reached.
    const m = this.reached ?? this.station(a)!, d = course.delta(m, this.station(b)!); if (d < -20 || d > 60) { this.reached = null; return null; }
    const on = Math.max(0, d); this.reached = course.wrap(m + on); return [m, m + on, course.length];
  }
  /** Follows another course of this place: from now on its laps, sprints and finish line count. */
  count(loop: Loop) {
    if (loop === this.loop) return; this.loop = loop; this.changed = true; for (const j of this.laid) j.options = j.options.map((o) => ({ ...o, ...this.courses(j.street, o.arm) }));
    Object.assign(this.d, { ...loop.course.d, x: this.d.x, y: this.d.y, z: this.d.z, roadHalfWidth: this.d.roadHalfWidth });
  }
  private changed = false;
  private reached: number | null = null;
  override air(s: number) { const on = this.leaving(s) ?? this.arriving(s); return on?.portal.kind === "tunnel" ? Math.max(0, Math.min(1, 1 - (on.along - on.portal.mouth + 20) / 40)) : 1; }

  /** Lays a street from its metre `a` on, one point a metre: a piece at a time, as some are many kilometres long. */
  private lay(street: Street, dir: 1 | -1, a: number) {
    const b = Math.max(0, Math.min(street.n - 1, Math.round(a) + dir * PIECE)); this.tip = { street, m: b, dir };
    for (let i = Math.round(a); dir > 0 ? i <= b : i >= b; i += dir) this.push(street.x[i], street.y[i], street.z[i], street.hw, this.lane(street, i, dir), street, i, dir);
  }
  private push(x: number, y: number, z: number, w: number, line: number, street: Street, m: number, dir: 1 | -1) { this.X.push(x); this.Y.push(y); this.Z.push(z); this.W.push(w); this.line.push(line); this.on.push({ street, m, dir }); }
  private get end() { return this.base + this.X.length - 1; }
  private cut(s: number) { const n = Math.max(2, Math.floor(s - this.base) + 1); if (n < this.X.length) for (const a of [this.X, this.Y, this.Z, this.W, this.line, this.on]) a.length = n; }

  /** Where the road can go from the end of a street, in order from left to right. */
  private choices(street: Street, dir: 1 | -1): Option[] {
    const use = this.net.ways(street, dir, this.goal instanceof Loop ? this.goal : null).sort((p, q) => p.angle - q.angle);
    // The gentlest arm goes straight on; everything to either side of it is a turn.
    const flat = use.reduce((k, q, i) => (Math.abs(q.angle) < Math.abs(use[k].angle) ? i : k), 0), ahead = use.length > 0 && Math.abs(use[flat].angle) < 0.62;
    return use.map(({ arm, angle }, i) => ({ arm, turn: ahead && i === flat ? "straight" : (ahead ? i < flat : angle < 0) ? "left" : "right", name: arm.street.portal?.name ?? this.net.nameOf(arm.street, arm.out ? 25 : arm.street.n - 25), to: this.net.leads(arm)?.sign, ...this.courses(street, arm) }));
  }
  /** Which courses go that way, seen from the one that counts. */
  private courses(from: Street, { street }: Arm) { const on = !!runOf(street, this.loop); return { course: on && !!runOf(from, this.loop), other: on ? undefined : street.on[0]?.loop }; }
  private route(goal: Portal | Loop) { let r = this.routes.get(goal); if (!r) this.routes.set(goal, (r = new Route(this.net, goal))); return r; }
  /** The way to go unless the rider says otherwise: towards the goal, else along the course, else straight on. `back`: and turn round there. */
  private usual(street: Street, dir: 1 | -1, list: Option[]): { k: number; back: boolean } {
    const { goal } = this, want = goal && !(goal instanceof Loop && runOf(street, goal)) ? this.route(goal).after(street, dir) : undefined; if (want) { const k = list.findIndex((q) => q.arm === want.arm); if (k >= 0) return { k, back: want.back }; }
    // Along the course to ride to, the one being followed, or else whatever course this is.
    const first = (q: Loop) => (q === goal ? 2 : q === this.loop ? 1 : 0);
    for (const { loop } of [...street.on].sort((a, b) => first(b.loop) - first(a.loop))) { const w = runOf(street, loop)!, far = w.from + (dir > 0 ? (street.n - 1) * w.rate : 0), k = list.findIndex(({ arm }) => { const v = runOf(arm.street, loop); return v && v.rate > 0 === arm.out === (w.rate > 0 === dir > 0) && Math.abs(loop.course.delta(far, arm.out ? v.from : v.from + (arm.street.n - 1) * v.rate)) < 8; }); if (k >= 0) return { k, back: false }; }
    const straight = list.findIndex((q) => q.turn === "straight"); if (straight >= 0 && !list[straight].to) return { k: straight, back: false }; const k = list.findIndex((q) => !q.to); return { k: Math.max(0, k), back: false };
  }

  /** Lays road until there is enough ahead of `s`. Stops at the first real choice, so the rider can still change it. */
  private extend(s: number) {
    let guard = 0;
    while (this.end < s + AHEAD && guard++ < 60) {
      const { street, m, dir } = this.tip; if (m !== (dir > 0 ? street.n - 1 : 0)) { this.lay(street, dir, m + dir); continue; }
      if (this.overrun) { this.straight(street, this.beyond(this.end, street) + 1, this.end + 200, 1); continue; }
      const list = this.choices(street, dir);
      if (!list.length) { if (street.portal && dir > 0) this.overrun = true; else this.around(this.end - 6); continue; }
      const { k: chosen, back } = this.usual(street, dir, list), n = this.X.length;
      // Also where only one way is open now: another goal can open a second.
      if (this.net.arms[dir > 0 ? street.b : street.a].length > 2) this.laid.push({ s: this.end, options: list, chosen, back: back ? { k: chosen, goal: this.goal } : null, street, dir, tail: Array.from({ length: Math.min(BEND, n) }, (_, k) => { const i = n - Math.min(BEND, n) + k; return [this.X[i], this.Y[i], this.Z[i], this.W[i], this.line[i], this.on[i]]; }) });
      const at = this.end; this.join(list[chosen].arm); if (back) this.around(this.room(at));
    }
  }
  /** Carries the road through a junction and on to the end of the next street. */
  private join(arm: Arm) {
    const { street: a, dir } = this.tip, b = arm.street, back: 1 | -1 = arm.out ? 1 : -1, first = arm.out ? 0 : b.n - 1, n = this.X.length;
    const ax = this.X[n - 1] - this.X[Math.max(0, n - 7)], az = this.Z[n - 1] - this.Z[Math.max(0, n - 7)], angle = Math.abs(wrapAngle(Math.atan2(arm.tz, arm.tx) - Math.atan2(az, ax))), same = !!a.line && !!b.line && a.on[0].loop === b.on[0].loop && dir === back && angle < 0.5;
    if (same) this.lay(b, back, first + back);
    else {
      // Leave one road and join the other on a curve that starts and ends a little way from the junction.
      const want = angle < 0.35 ? 6 : Math.min(17, 5 + Math.max(a.hw, b.hw) + 3), t0 = Math.floor(Math.max(2, Math.min(want, a.n * 0.42))), t1 = Math.floor(Math.max(2, Math.min(want, b.n * 0.42)));
      this.cut(this.end - t0); const k = this.X.length - 1, p = [this.X[k], this.Y[k], this.Z[k]], j = first + back * t1, q = [b.x[j], b.y[j], b.z[j]], u = [this.X[k] - this.X[k - 1], this.Z[k] - this.Z[k - 1]], v = [b.x[j + back] - b.x[j], b.z[j + back] - b.z[j]], U = Math.hypot(u[0], u[1]) || 1, V = Math.hypot(v[0], v[1]) || 1, D = Math.hypot(q[0] - p[0], q[2] - p[2]), h = Math.min((t0 + t1) * 0.3, (D * 4) / 3 / (1 + Math.cos(angle / 2)));
      const bez = (t: number, c: 0 | 2) => { const i = c ? 1 : 0, w = 1 - t; return w * w * w * p[c] + 3 * w * w * t * (p[c] + (u[i] / U) * h) + 3 * w * t * t * (q[c] - (v[i] / V) * h) + t * t * t * q[c]; };
      const N = 48, len = [0]; for (let i = 1; i <= N; i++) len.push(len[i - 1] + Math.hypot(bez(i / N, 0) - bez((i - 1) / N, 0), bez(i / N, 2) - bez((i - 1) / N, 2))); const total = len[N], m = Math.max(2, Math.round(total)), la = this.line[k], lb = this.lane(b, j, back);
      for (let i = 1, g = 0; i < m; i++) { const s = (i * total) / m; while (g < N - 1 && len[g + 1] < s) g++; const t = (g + (s - len[g]) / (len[g + 1] - len[g] || 1)) / N, f = i / m, half = f < 0.5; this.push(bez(t, 0), p[1] + (q[1] - p[1]) * f * f * (3 - 2 * f), bez(t, 2), Math.min(a.hw, b.hw), la + (lb - la) * f, half ? a : b, half ? (dir > 0 ? a.n - 1 : 0) : first, half ? dir : back); }
      this.lay(b, back, j);
    }
  }
  /** Metres past the end of the map on a road to another place. */
  private beyond(s: number, q: Street) { const e = q.n - 1, k = this.X.length - 1, p = s >= this.end ? { x: this.X[k], z: this.Z[k] } : this.pose(s), hx = q.x[e] - q.x[e - 6], hz = q.z[e] - q.z[e - 6]; return Math.max(0, ((p.x - q.x[e]) * hx + (p.z - q.z[e]) * hz) / Math.hypot(hx, hz)); }
  /** Lays the straight past the end of the map, from `far` metres beyond it outwards, or back in to the end. */
  private straight(q: Street, far: number, until: number, dir: 1 | -1) {
    const e = q.n - 1, hx = q.x[e] - q.x[e - 6], hz = q.z[e] - q.z[e - 6], h = Math.hypot(hx, hz), line = this.lane(q, e, dir);
    for (let u = far; dir > 0 ? this.end < until : u > 0.5; u += dir) this.push(q.x[e] + (hx / h) * u, q.y[e], q.z[e] + (hz / h) * u, q.hw, line, q, e, dir);
  }
  /** Where to ride in the right-hand lane, metres from the middle. */
  private lane(q: Street, m: number, dir: 1 | -1) { return q.line ? q.line[dir > 0 ? 0 : 1](m) : Math.min(q.hw - 0.9, Math.max(0.9, q.hw * 0.5)); }
  /** Turns the road round on itself at a point, back the way it came. */
  private around(s: number) {
    this.cut(s); const n = this.X.length - 1, { street, m, dir } = this.on[n], x = this.X[n], y = this.Y[n], z = this.Z[n], a = Math.atan2(z - this.Z[n - 2], x - this.X[n - 2]), steps = Math.round(Math.PI * UTURN), far = street.portal ? this.beyond(this.end, street) : 0, back = -dir as 1 | -1;
    // The middle of the road stays put while the direction swings through half a circle, so a rider on the right comes round to the other side.
    for (let i = 1, px = x, pz = z; i <= steps; i++) { const h = a - (Math.PI * (i - 0.5)) / steps; px += Math.cos(h) * 0.02; pz += Math.sin(h) * 0.02; this.push(px, y, pz, this.W[n], UTURN, street, m, i * 2 > steps ? back : dir); }
    this.tip = { street, m: back > 0 ? street.n - 1 : 0, dir: back }; this.overrun = false; this.laid = this.laid.filter((j) => j.s < s);
    if (far > 0.5) { if (back > 0) { this.overrun = true; return; } this.straight(street, far - 1, 0, -1); this.lay(street, -1, street.n - 1); return; }
    this.lay(street, back, m + back);
  }

  /** Bend of every laid metre, for the middle of the road and for the line the rider takes. */
  private measure() {
    const n = this.X.length, mid = new Float32Array(n), own = new Float32Array(n), spin = new Float32Array(n), { X, Z, line } = this, U = new Float32Array(n), V = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), x = X[b] - X[a], z = Z[b] - Z[a], l = Math.hypot(x, z) || 1; U[i] = X[i] - (z / l) * line[i]; V[i] = Z[i] + (x / l) * line[i]; }
    const turn = (x: ArrayLike<number>, z: ArrayLike<number>, i: number) => { const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3), ux = x[i] - x[a], uz = z[i] - z[a], vx = x[b] - x[i], vz = z[b] - z[i], p = Math.hypot(ux, uz), q = Math.hypot(vx, vz); return p * q > 0.5 ? { a: Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz), far: (p + q) / 2, steps: Math.max(1, (b - a) / 2) } : { a: 0, far: 1, steps: 1 }; };
    for (let i = 0; i < n; i++) {
      // Turning on the spot: the same street the other way. Two streets that meet can also run in opposite directions, on a straight road.
      const q = this.on[i]; if ([this.on[Math.min(n - 1, i + 8)], this.on[Math.max(0, i - 8)]].some((o) => o.street === q.street && o.dir !== q.dir)) { own[i] = spin[i] = -1 / UTURN; continue; }
      const m = turn(X, Z, i), o = turn(U, V, i); mid[i] = m.a / m.steps; own[i] = o.a / o.far;
    }
    const soft = new Float32Array(n); for (let i = 0; i < n; i++) { let sum = 0, k = 0; for (let j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3); j++) { sum += own[j]; k++; } soft[i] = sum / k; if (!spin[i] && Math.abs(soft[i]) > SHARP) spin[i] = soft[i] * 2; }
    this.mid = mid; this.curv = soft; this.spin = spin; this.slow = null; this.lim.clear();
  }

  /** Call every step: lays more road and forgets what is far behind. `first` is the leading rider's distance, `last` the furthest back. */
  follow(s: number, first = s, last = s) {
    (this.d as { roadHalfWidth: number }).roadHalfWidth = this.W[Math.floor(this.i(s))];
    // Off the course that counts, another takes over: the one the rider heads for as soon as they are on it, or without one whichever is here.
    const { street } = this.at(s), to = this.goal instanceof Loop ? this.goal : street.on[0]?.loop; if (to && !runOf(street, this.loop) && runOf(street, to)) this.count(to);
    while (this.laid.length && first > this.laid[0].s - BEND) this.laid.shift();                 // too late to change
    if (this.end < first + AHEAD - 60) { const was = this.X.length; this.extend(first); if (this.X.length !== was) this.measure(); }
    const spare = Math.floor(Math.min(s, last) - KEEP - this.base); if (spare > 600) { for (const a of [this.X, this.Y, this.Z, this.W, this.line, this.on]) a.splice(0, spare); this.base += spare; this.measure(); }
  }
  /** The next junction where there is still time to choose. */
  get next(): Junction | null { return this.laid[0] ?? null; }
  /** Takes another of the ways open at the next junction. */
  choose(k: number) { const j = this.laid[0]; if (j?.options[k] && k !== j.chosen) this.take(j, k); }
  private take(j: Laid, k: number) {
    this.cut(j.s - j.tail.length); for (const [x, y, z, w, line, { street, m, dir }] of j.tail) this.push(x, y, z, w, line, street, m, dir);
    this.laid.length = this.laid.indexOf(j) + 1; j.chosen = k; this.overrun = false; this.tip = { street: j.street, m: j.dir > 0 ? j.street.n - 1 : 0, dir: j.dir }; this.join(j.options[k].arm); if (this.reverses(j)) this.around(this.room(j.s)); this.extend(j.s); this.measure();
  }
  /** Whether the road turns round just behind a junction, because the way to go is too sharp a turn. */
  reverses(j: Junction) { const { back } = j as Laid; return !!back && back.k === j.chosen && back.goal === this.goal; }
  /** Heads for somewhere: every junction from here on takes the shortest way there. */
  head(goal: Goal) { this.goal = goal; if (goal instanceof Loop) this.count(goal); const j = this.laid[0]; if (j) { j.options = this.choices(j.street, j.dir); const { k, back } = this.usual(j.street, j.dir, j.options); j.back = back ? { k, goal } : null; this.take(j, k); } }
  /** Where to turn round when the goal is much nearer the other way, or null when it is not. */
  behind(s: number, v = 0, first = s): number | null {
    const { goal } = this; if (!goal) return null; const r = this.route(goal), j = this.laid[0], { tip } = this, until = j ? j.s : this.end;
    // The road is fixed as far as the next junction where there is still a choice.
    for (let i = s; i < until; i++) { const q = this.at(i); if (r.there(q.street, q.dir)) return null; }
    // Somebody who rides the course against its direction by then is left to do so, unless they turn round here.
    const e = j ?? tip, rest = j ? 0 : tip.dir > 0 ? tip.street.n - 1 - tip.m : tip.m, on = goal instanceof Loop && runOf(e.street, goal) ? Infinity : until - s + r.left(e.street, e.dir, rest);
    // A little further on can be much better: behind the next junction instead of just before it.
    let best = Infinity, spot = 0; for (let at = this.room(s, v, first); ; ) {
      const { street: q, m, dir } = this.at(at), back = at - s + r.left(q, -dir as 1 | -1, dir > 0 ? m : q.n - 1 - m); if (back < best) { best = back; spot = at; }
      let i = at; while (i < until && this.at(i).street === q) i++; if (i >= until) break; at = this.room(i);
    }
    return best + TURN < on ? spot : null;
  }
  /** The first point where the riders have room to slow down and turn round, clear of junctions. */
  private room(s: number, v = 0, first = s) {
    let at = Math.ceil(Math.max(s, first) + (v * v) / 6 + 7); const plain = (i: number) => { const p = this.on[i], q = this.on[i + 1]; return p && q && p.street === q.street && (q.m - p.m === p.dir || !!p.street.portal); };
    while (at < this.end - 8 && ![-3, -2, -1, 0, 1, 2, 3].every((k) => plain(at - this.base + k))) at++; return at;
  }
  /** Turns round as soon as there is room to slow down, or at a given spot. */
  turnBack(s: number, v: number, first = s, at = this.room(s, v, first)) { this.around(at); this.extend(first); this.measure(); return at; }

  /** The road to another place the rider is on, with how far they are along it, if they are riding towards that place. */
  leaving(s: number): { portal: Portal; along: number; past: number } | null {
    const q = this.at(s); if (!q.street.portal || q.dir < 0) return null; const past = this.beyond(s, q.street); return { portal: q.street.portal, along: q.m + past, past };
  }
  /** Metres left of the road from another place that the rider is coming in on, or null. */
  arriving(s: number): { portal: Portal; along: number } | null { const q = this.at(s); return q.street.portal && q.dir < 0 ? { portal: q.street.portal, along: q.m + this.beyond(s, q.street) } : null; }

  /**
   * Swaps the world under the rider. Both roads end in the same straight, so the old one is laid over the new one, facing
   * the other way, and the ride carries on out of it. Returns the move, so everything else that is drawn can follow.
   */
  cross(s: number, net: Network, portal: Portal, module: number, least: number): Shift {
    const p = this.pose(s), q = portal.street, e = q.n - 1, hx = q.x[e] - q.x[e - 6], hz = q.z[e] - q.z[e - 6], h = Math.hypot(hx, hz), past = this.beyond(s, this.at(s).street);
    // Lamps and joints repeat every `module` metres; keep in step with them so nothing jumps.
    const v = least + ((((-past - least) % module) + module) % module), tx = q.x[e] + (hx / h) * v, tz = q.z[e] + (hz / h) * v, turn = Math.atan2(-hz, -hx) - Math.atan2(p.tz, p.tx), cos = Math.cos(turn), sin = Math.sin(turn);
    const m: Shift = { cos, sin, x: tx - (p.x * cos - p.z * sin), z: tz - (p.x * sin + p.z * cos), y: q.y[e] - p.y };
    for (let i = 0; i < this.X.length; i++) { const x = this.X[i], z = this.Z[i]; this.X[i] = x * cos - z * sin + m.x; this.Z[i] = x * sin + z * cos + m.z; this.Y[i] += m.y; this.on[i] = { street: q, m: e, dir: -1 }; }
    this.net = net; this.count(net.loops.find((q) => q.id === portal.follow) ?? net.loops[0]); this.routes.clear(); this.laid = []; this.overrun = false; this.goal = null;
    const n = Math.floor(this.i(s)); this.cut(this.base + n); this.straight(q, v + (s - this.base - n) - 1, 0, -1); this.lay(q, -1, e); this.extend(s); this.measure(); return m;
  }
}
