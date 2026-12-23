import type { Course } from "./course";

/** What tools/build_network.py writes: streets that can be ridden, and how they join the course. */
export interface NetworkData {
  /** x, z and height of every junction. */
  nodes: [number, number, number][];
  /** Junctions on the course: station, then junction. */
  main: [number, number][];
  /** Station at which the course turns into another street, and its name. */
  streets: [number, string][];
  edges: { a: number; b: number; w: number; name: string; p: number[] }[];
  portals: { edge: number; to: string; kind: LinkKind; name: string; sign: string; mouth: number }[];
}
export type LinkKind = "tunnel" | "bridge";
export interface Portal { street: Street; to: string; kind: LinkKind; name: string; sign: string; /** Metres along the road where the tunnel opens or the bridge leaves the ground. */ mouth: number }

/** A stretch of road between two junctions, with a point every metre. */
export interface Street {
  id: number; a: number; b: number; hw: number; name: string; n: number;
  x: Float32Array; y: Float32Array; z: Float32Array;
  /** For a stretch of the course: the course distance at its first point. */
  from: number | null;
  portal?: Portal;
}
export interface Arm { street: Street; /** True when it leaves the junction from the street's first point. */ out: boolean; tx: number; tz: number }

/** Every road that can be ridden in one course's world. */
export class Network {
  readonly streets: Street[] = []; readonly arms: Arm[][]; readonly portals: Portal[] = [];
  /** The stretches of the course in riding order. */
  readonly loop: Street[] = [];
  constructor(readonly data: NetworkData, readonly course: Course) {
    const L = course.length, at = data.main.map(([i, node]) => ({ s: i * course.d.step, node })).sort((p, q) => p.s - q.s);
    this.arms = data.nodes.map(() => []);
    at.forEach((p, k) => {
      const q = at[(k + 1) % at.length], len = course.wrap(q.s - p.s) || L, n = Math.max(3, Math.round(len) + 1), x = new Float32Array(n), y = new Float32Array(n), z = new Float32Array(n);
      for (let i = 0; i < n; i++) { const c = course.pose(p.s + (i * len) / (n - 1)); x[i] = c.x; y[i] = c.y; z[i] = c.z; }
      this.loop.push(this.add({ id: this.streets.length, a: p.node, b: q.node, hw: course.d.roadHalfWidth, name: "", n, x, y, z, from: p.s }));
    });
    data.edges.forEach((e) => { const p = lay(e.p); this.add({ id: this.streets.length, a: e.a, b: e.b, hw: e.w / 2, name: e.name, ...p, from: null }); });
    for (const p of data.portals) { const street = this.streets[this.loop.length + p.edge]; this.portals.push((street.portal = { ...p, street })); }
  }
  private add(s: Street) {
    this.streets.push(s); const k = Math.min(s.n - 1, 9), dir = (i: number, j: number) => { const x = s.x[j] - s.x[i], z = s.z[j] - s.z[i], l = Math.hypot(x, z) || 1; return { tx: x / l, tz: z / l }; };
    this.arms[s.a].push({ street: s, out: true, ...dir(0, k) }); this.arms[s.b].push({ street: s, out: false, ...dir(s.n - 1, s.n - 1 - k) });
    return s;
  }
  /** Name of the street at a point on the course. */
  courseName(s: number) { const i = this.course.wrap(s) / this.course.d.step; let name = this.data.streets.at(-1)?.[1] ?? ""; for (const [from, n] of this.data.streets) if (from <= i) name = n; return name; }
  nameOf(street: Street, metre = 0) { return street.from === null ? street.name : this.courseName(street.from + metre); }

  /** The road to another course that an arm ends up on when there is nowhere else to turn off first. */
  leads(arm: Arm): Portal | null {
    for (let k = 0; k < 20; k++) { const s = arm.street; if (s.portal) return s.portal; const on = this.arms[arm.out ? s.b : s.a].filter((q) => q.street !== s || q.out === arm.out); if (on.length !== 1) return null; arm = on[0]; } return null;
  }
  /** For each junction, the arm that starts the shortest way to a portal or back to the course, and how far that is. */
  routeTo(goal: Portal | "course"): { best: (Arm | null)[]; far: Float64Array } {
    const far = new Float64Array(this.arms.length).fill(Infinity), best: (Arm | null)[] = this.arms.map(() => null), todo = new Set<number>();
    if (goal === "course") for (const s of this.loop) { far[s.a] = 0; todo.add(s.a); } else { const a = goal.street.a; far[a] = 0; best[a] = this.arms[a].find((q) => q.street === goal.street)!; todo.add(a); }
    while (todo.size) {
      let v = -1; for (const k of todo) if (v < 0 || far[k] < far[v]) v = k; todo.delete(v);
      for (const arm of this.arms[v]) { const s = arm.street; if (s.portal) continue; const w = arm.out ? s.b : s.a, d = far[v] + s.n; if (d < far[w] - 0.5) { far[w] = d; best[w] = this.arms[w].find((q) => q.street === s && q.out !== arm.out)!; todo.add(w); } }
    }
    return { best, far };
  }
}

/** Turns stored points a few metres apart into one a metre, with the corners between them rounded off. */
function lay(p: number[]) {
  const m = p.length / 3, c = [0]; for (let i = 1; i < m; i++) c.push(c[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2]));
  const L = c[m - 1], n = Math.max(3, Math.round(L) + 1), out = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0, k = 0; i < n; i++) { const s = (i * L) / (n - 1); while (k < m - 2 && c[k + 1] < s) k++; const f = (s - c[k]) / (c[k + 1] - c[k] || 1); for (let a = 0; a < 3; a++) out[a][i] = p[k * 3 + a] + (p[k * 3 + 3 + a] - p[k * 3 + a]) * Math.min(1, f); }
  const smooth = (v: Float32Array) => { for (let pass = 0; pass < 2; pass++) { const q = v.slice(); for (let i = 1; i < n - 1; i++) { const r = Math.min(3, i, n - 1 - i); let sum = 0; for (let j = -r; j <= r; j++) sum += q[i + j]; v[i] = sum / (2 * r + 1); } } return v; };
  return { n, x: smooth(out[0]), z: smooth(out[1]), y: smooth(out[2]) };
}
