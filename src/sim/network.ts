import type { Course } from "./course";

/** What tools/build_network.py writes: streets that can be ridden, and how they join the course. */
export interface NetworkData {
  /** x, z and height of every junction. */
  nodes: [number, number, number][];
  /** The courses, most often one. The first gives the place its frame. */
  loops: LoopData[];
  edges: { a: number; b: number; w: number; name: string; p: number[] }[];
  portals: { edge: number; to: string; kind: LinkKind; name: string; sign: string; mouth: number; follow: string }[];
}
export interface LoopData {
  id: string;
  /** Junctions on the course: station, then junction. */
  main: [number, number][];
  /** For a second course: from which station to which it has a road of its own. The rest it shares with the first. */
  own: [number, number][];
  /** Station at which the course turns into another street, and its name. */
  streets: [number, string][];
}
export type LinkKind = "tunnel" | "bridge";
export interface Portal { street: Street; to: string; kind: LinkKind; name: string; sign: string; /** Metres along the road where the tunnel opens or the bridge leaves the ground. */ mouth: number; /** The course that riders coming in this way are put on. */ follow: string }

/** A stretch of road between two junctions, with a point every metre. */
export interface Street {
  id: number; a: number; b: number; hw: number; name: string; n: number;
  x: Float32Array; y: Float32Array; z: Float32Array;
  /** On a course: the best line within the right-hand lane, metres to the right as the rider sees it, for riding along the points and against them. */
  line?: [(m: number) => number, (m: number) => number];
  /** The courses that run along it. None for a street or a road to another place. */
  on: Run[];
  portal?: Portal;
}
/** A course on a street: its distance at the first point, and how far it gets with every metre. That is below zero where it runs the other way. */
export interface Run { loop: Loop; from: number; rate: number }
export interface Arm { street: Street; /** True when it leaves the junction from the street's first point. */ out: boolean; tx: number; tz: number }

/** A course as part of the open roads. */
export class Loop {
  /** Its stretches in riding order. */
  readonly streets: Street[] = [];
  constructor(readonly course: Course, readonly data: LoopData) {}
  get id() { return this.data.id; }
  /** Name of the street at a point on the course. */
  name(s: number) { const i = this.course.wrap(s) / this.course.d.step; let name = this.data.streets.at(-1)?.[1] ?? ""; for (const [from, n] of this.data.streets) if (from <= i) name = n; return name; }
  /** Whether a station is on a road of its own, rather than one shared with the first course. */
  alone(i: number) { return !this.data.own.length || this.data.own.some(([a, b]) => i >= a && i < b); }
}
/** How this course runs along a street, or null when it does not. */
export const runOf = (street: Street, loop: Loop) => street.on.find((q) => q.loop === loop) ?? null;

/** Every road that can be ridden in one place. */
export class Network {
  readonly streets: Street[] = []; readonly arms: Arm[][]; readonly portals: Portal[] = []; readonly loops: Loop[];
  /** `courses`: the ones the data names, in the same order. */
  constructor(readonly data: NetworkData, courses: Course[]) {
    this.arms = data.nodes.map(() => []); this.loops = data.loops.map((q, k) => new Loop(courses[k], q));
    for (const loop of this.loops) this.lap(loop);
    const first = this.streets.length; data.edges.forEach((e) => { const p = lay(e.p); this.add({ id: this.streets.length, a: e.a, b: e.b, hw: e.w / 2, name: e.name, ...p, on: [] }); });
    for (const p of data.portals) { const street = this.streets[first + p.edge]; this.portals.push((street.portal = { ...p, street })); }
  }
  /** Cuts a course into the stretches between its junctions. A stretch that another course has already is used for both. */
  private lap(loop: Loop) {
    const { course } = loop, at = loop.data.main.map(([i, node]) => ({ i, s: i * course.d.step, node })).sort((p, q) => p.s - q.s);
    at.forEach((p, k) => {
      const q = at[(k + 1) % at.length], len = course.wrap(q.s - p.s) || course.length;
      if (!loop.alone(p.i)) {
        const m = course.pose(p.s + len / 2), away = (s: Street) => Math.hypot(s.x[s.n >> 1] - m.x, s.z[s.n >> 1] - m.z), same = this.streets.filter((s) => (s.a === p.node && s.b === q.node) || (s.a === q.node && s.b === p.node)).sort((a, b) => away(a) - away(b))[0], back = same.a !== p.node, rate = len / (same.n - 1);
        same.on.push({ loop, from: back ? p.s + len : p.s, rate: back ? -rate : rate }); loop.streets.push(same); return;
      }
      const n = Math.max(3, Math.round(len) + 1), x = new Float32Array(n), y = new Float32Array(n), z = new Float32Array(n);
      for (let i = 0; i < n; i++) { const c = course.pose(p.s + (i * len) / (n - 1)); x[i] = c.x; y[i] = c.y; z[i] = c.z; }
      loop.streets.push(this.add({ id: this.streets.length, a: p.node, b: q.node, hw: course.d.roadHalfWidth, name: "", n, x, y, z, line: [inLane(x, z, course.d.roadHalfWidth, 1), inLane(x, z, course.d.roadHalfWidth, -1)], on: [{ loop, from: p.s, rate: len / (n - 1) }] }));
    });
  }
  private add(s: Street) {
    this.streets.push(s); const k = Math.min(s.n - 1, 9), dir = (i: number, j: number) => { const x = s.x[j] - s.x[i], z = s.z[j] - s.z[i], l = Math.hypot(x, z) || 1; return { tx: x / l, tz: z / l }; };
    this.arms[s.a].push({ street: s, out: true, ...dir(0, k) }); this.arms[s.b].push({ street: s, out: false, ...dir(s.n - 1, s.n - 1 - k) });
    return s;
  }
  nameOf(street: Street, metre = 0) { const q = street.on[0]; return q ? q.loop.name(q.from + metre * q.rate) : street.name; }

  /** The road to another place that an arm ends up on when there is nowhere else to turn off first. */
  leads(arm: Arm): Portal | null {
    for (let k = 0; k < 20; k++) { const s = arm.street; if (s.portal) return s.portal; const on = this.arms[arm.out ? s.b : s.a].filter((q) => q.street !== s || q.out === arm.out); if (on.length !== 1) return null; arm = on[0]; } return null;
  }
  /**
   * The ways open to a rider who comes to the end of a street, and how far each turns off. A hairpin is only for joining the
   * course they are riding to, `join`, the right way round, or for when there is no other way.
   */
  ways(street: Street, dir: 1 | -1, join: Loop | null): { arm: Arm; angle: number }[] {
    const arms = this.arms[dir > 0 ? street.b : street.a], came = arms.find((q) => q.street === street && q.out === dir < 0)!, joins = ({ street: q, out }: Arm) => { const w = join && !runOf(street, join) && runOf(q, join); return !!w && w.rate > 0 === out; };
    const list = arms.filter((q) => q !== came).map((arm) => { const a = Math.atan2(arm.tz, arm.tx) - Math.atan2(-came.tz, -came.tx); return { arm, angle: Math.atan2(Math.sin(a), Math.cos(a)) }; }), open = list.filter((q) => Math.abs(q.angle) < (joins(q.arm) ? 2.9 : 2.45));
    return open.length ? open : list;
  }
}

/** Turning round counts as this many metres, so that it is only done where it saves a good deal. Streets shorter than `ROOM` are too short for it. */
export const TURN = 200; const ROOM = 60;
/**
 * The shortest way to a portal, or onto a course in the direction it is ridden. Nobody can turn sharply back at a junction,
 * so what is left to ride depends on the direction as well as the place.
 */
export class Route {
  /** By street and direction: metres to go from the end of it, and the way to take there. `back`: turn round once on it. */
  private readonly far: number[]; private readonly next: { arm: Arm; back: boolean }[] = [];
  constructor(net: Network, private readonly goal: Portal | Loop) {
    const join = goal instanceof Loop ? goal : null, ends = net.streets.flatMap((q) => ([1, -1] as const).map((dir) => net.ways(q, dir, join))); this.far = ends.map(() => Infinity);
    for (let more = true; more; ) {
      more = false; ends.forEach((ways, k) => { for (const { arm } of ways) for (const back of [false, true]) {
        const { street: q, out } = arm, dir = out ? 1 : -1; if (back && (q.portal || q.n < ROOM)) continue;
        const d = back ? TURN + this.left(q, -dir as 1 | -1, 0) : this.left(q, dir, q.n); if (d < this.far[k] - 0.5) { this.far[k] = d; this.next[k] = { arm, back }; more = true; }
      } });
    }
  }
  /** Whether riding along a street this way is what was asked for. */
  there(street: Street, dir: 1 | -1) { return this.goal instanceof Loop ? Math.sign(runOf(street, this.goal)?.rate ?? 0) === dir : street === this.goal.street && dir > 0; }
  /** Metres still to ride for somebody `rest` metres from the end of a street. */
  left(street: Street, dir: 1 | -1, rest: number) { return this.there(street, dir) ? 0 : rest + this.far[street.id * 2 + (dir > 0 ? 0 : 1)]; }
  /** What to do at the end of a street, or undefined when the goal cannot be reached from there. */
  after(street: Street, dir: 1 | -1) { return this.next[street.id * 2 + (dir > 0 ? 0 : 1)]; }
}

/**
 * The middle of the lane on a straight. Into a bend wide, close to the inside in the middle and wide again, without
 * crossing the middle of the road: the gentlest curve there is room for. `dir` is -1 for riding against the points. Each
 * bend is worked out when somebody first gets near it.
 */
function inLane(x: Float32Array, z: Float32Array, hw: number, dir: 1 | -1): (m: number) => number {
  const GAP = 2, ROOM = 25, n = x.length, out = new Float32Array(n).fill(hw / 2), low = 0.4, high = hw - 0.9, N = Math.floor((n - 1) / GAP) + 1, at = (k: number) => Math.min(n - 1, k * GAP), bends: [number, number][] = [], near = new Uint16Array(N);
  const turns = (k: number) => { const a = at(Math.max(0, k - 2)), b = at(k), c = at(Math.min(N - 1, k + 2)), ux = x[b] - x[a], uz = z[b] - z[a], vx = x[c] - x[b], vz = z[c] - z[b]; return Math.abs(ux * vz - uz * vx) > 0.12 * Math.hypot(ux, uz) * Math.hypot(vx, vz); };
  for (let k = 0; k < N; k++) if (turns(k)) { let end = k; for (let j = k; j < Math.min(N, end + ROOM * 2); j++) if (turns(j)) end = j; const from = Math.max(0, k - ROOM), to = Math.min(N - 1, end + ROOM); bends.push([from, to]); near.fill(bends.length, from, to + 1); k = end; }
  const solve = ([from, to]: [number, number]) => {
    const m = to + 1 - from, px = new Float64Array(m), pz = new Float64Array(m), nx = new Float64Array(m), nz = new Float64Array(m), o = new Float64Array(m).fill(hw / 2);
    for (let j = 0; j < m; j++) { const i = at(from + j), a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), tx = (x[b] - x[a]) * dir, tz = (z[b] - z[a]) * dir, l = Math.hypot(tx, tz) || 1; nx[j] = -tz / l; nz[j] = tx / l; px[j] = x[i] + nx[j] * o[j]; pz[j] = z[i] + nz[j] * o[j]; }
    for (let pass = 0; pass < 250; pass++) for (let j = 2; j < m - 2; j++) {
      const bent = nx[j] * (px[j - 2] + px[j + 2] - 4 * (px[j - 1] + px[j + 1]) + 6 * px[j]) + nz[j] * (pz[j - 2] + pz[j + 2] - 4 * (pz[j - 1] + pz[j + 1]) + 6 * pz[j]), want = Math.max(low, Math.min(high, o[j] - bent * 0.28)), d = want - o[j]; o[j] = want; px[j] += nx[j] * d; pz[j] += nz[j] * d;
    }
    for (let i = at(from); i <= at(to); i++) { const f = i / GAP - from, j = Math.min(m - 2, Math.floor(f)); out[i] = o[j] + (o[j + 1] - o[j]) * (f - j); }
  };
  return (m) => { const k = near[Math.min(N - 1, Math.floor(m / GAP))]; if (k) { solve(bends[k - 1]); near.fill(0, bends[k - 1][0], bends[k - 1][1] + 1); } return out[m]; };
}

/** Turns stored points a few metres apart into one a metre, with the corners between them rounded off. */
function lay(p: number[]) {
  const m = p.length / 3, c = [0]; for (let i = 1; i < m; i++) c.push(c[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2]));
  const L = c[m - 1], n = Math.max(3, Math.round(L) + 1), out = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0, k = 0; i < n; i++) { const s = (i * L) / (n - 1); while (k < m - 2 && c[k + 1] < s) k++; const f = (s - c[k]) / (c[k + 1] - c[k] || 1); for (let a = 0; a < 3; a++) out[a][i] = p[k * 3 + a] + (p[k * 3 + 3 + a] - p[k * 3 + a]) * Math.min(1, f); }
  const smooth = (v: Float32Array) => { for (let pass = 0; pass < 2; pass++) { const q = v.slice(); for (let i = 1; i < n - 1; i++) { const r = Math.min(3, i, n - 1 - i); let sum = 0; for (let j = -r; j <= r; j++) sum += q[i + j]; v[i] = sum / (2 * r + 1); } } return v; };
  return { n, x: smooth(out[0]), z: smooth(out[1]), y: smooth(out[2]) };
}
