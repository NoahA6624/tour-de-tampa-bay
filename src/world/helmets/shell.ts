import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { simplify } from "../detail";
import { carve, egg, sculpt, smin, type P3, type Sdf } from "../sdf";

/**
 * Helmets are drawn the way a designer would: an outline from the side, one from above, a lower edge and slots cut into the
 * surface. All sizes are in millimetres, with the eyes at height zero, z forwards and x to the rider's left.
 */
export type Line = readonly (readonly [number, number])[];
export interface Form {
  /** Upper outline from the side, front to back: [z, y]. Its ends are the tip and the tail. */ top: Line;
  /** Half the width from above, front to back: [z, x]. */ half: Line;
  /** Height at which it is widest; the sides go straight down from there. */ mid?: Line;
  /** 2 is a round cross-section, more is boxier. */ round?: number;
  /** How much of the width is lost 80 mm below the widest place. */ tuck?: number;
}
/** A slot along the surface, on both sides. Points are [z, degrees from the top], and `r` is half its width at each point. */
export interface Vent { at: Line; r: number | readonly number[]; /** Cuts straight through what lies outside the head. */ through?: boolean }
/** Lettering or a badge. `at` is its middle: [-z, y] on the side, [x, y] in front and behind, [x, z] on top. */
export interface Mark { on: "side" | "front" | "back" | "top"; at: readonly [number, number]; size: readonly [number, number]; /** Degrees; positive climbs to the front. */ tilt?: number }
export interface Shape {
  form: Form; /** Lower edge from the side: [z, y]. */ rim: Line;
  /** Underside of the back from the side, front to back: [z, y]. It closes the shell behind the head, from the nape up to the tail, in the paint of the shell. */ under?: Line;
  /** Anything added to the outline, and anything cut off. */ add?: Sdf; cut?: Sdf; vents?: readonly Vent[];
  /** Areas in the second and third color, and the visor: negative inside. */ a?: Sdf; b?: Sdf; visor?: Sdf;
  marks?: readonly Mark[];
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), rad = Math.PI / 180;
/** Much quicker than Math.hypot, which counts here: a shell takes hundreds of thousands of these. */
const far = (a: number, b: number, c = 0) => Math.sqrt(a * a + b * b + c * c);
/** Smooth curve through points that run from front to back, as a table over z. */
export function curve(line: Line, n = 300) {
  const a = line[0][0], b = line.at(-1)![0], v = new Float64Array(n + 1), P = (i: number) => line[clamp(i, 0, line.length - 1)], pts: [number, number][] = [];
  for (let i = 0; i < line.length - 1; i++) for (let k = 0; k < 40; k++) {
    const t = k / 40, [p, q, r, s] = [P(i - 1), P(i), P(i + 1), P(i + 2)], c = (j: 0 | 1) => 0.5 * (2 * q[j] + (r[j] - p[j]) * t + (2 * p[j] - 5 * q[j] + 4 * r[j] - s[j]) * t * t + (3 * q[j] - p[j] - 3 * r[j] + s[j]) * t ** 3);
    pts.push([c(0), c(1)]);
  }
  pts.push([b, line.at(-1)![1]]); let j = 0;
  for (let i = 0; i <= n; i++) { const z = a + ((b - a) * i) / n; while (j < pts.length - 2 && pts[j + 1][0] > z) j++; const [p, q] = [pts[j], pts[j + 1]], t = p[0] === q[0] ? 0 : clamp((p[0] - z) / (p[0] - q[0]), 0, 1); v[i] = p[1] + (q[1] - p[1]) * t; }
  const at = (z: number) => { const u = clamp(((z - a) / (b - a)) * n, 0, n - 1e-6), i = Math.floor(u); return v[i] + (v[i + 1] - v[i]) * (u - i); };
  return Object.assign(at, { front: a, back: b });
}

/** Distance to the outer surface, and a way to find points on it. */
export function outline(f: Form) {
  // The square of the width runs smoothly to nothing at the front, which gives a round nose.
  const T = curve(f.top), W2 = curve(f.half.map(([z, x]) => [z, x * x] as const)), W = (z: number) => Math.sqrt(Math.max(1, W2(z))), M = curve(f.mid ?? [[f.top[0][0], 40], [f.top.at(-1)![0], 40]]), n = f.round ?? 2.2, a = T.front, b = T.back, tuck = f.tuck ?? 0.1, e = (a - b) / 300;
  const blunt = Math.min(14, 0.45 * Math.min(W(b), T(b) - M(b) + 12));
  // Neighboring points mostly share their z, so the cross-section is only worked out when it changes.
  let last = NaN, m = 0, w = 0, h = 0, dw = 0, dh = 0;
  const d: Sdf = (x, y, z) => {
    if (z !== last) { const c = clamp(z, b + 0.1, a - 0.1); last = z; m = M(c); w = Math.max(1, W(c)); h = Math.max(1, T(c) - m); dw = (W(c + e) - W(c - e)) / (2 * e); dh = (T(c + e) - T(c - e)) / (2 * e); }
    const ax = Math.abs(x), dy = y - m; let q: number, s: number;
    if (dy > 0) { const r = (ax / w) ** n + (dy / h) ** n, k = r ** (1 / n), o = Math.sqrt(ax * ax + dy * dy) || 1e-6; q = k < 1e-6 ? -Math.min(w, h) : o * (1 - 1 / k); s = ((ax * ax * dw) / w + (dy * dy * dh) / h) / (o * Math.max(k, 1e-6)); }
    else { q = ax - w * (1 - tuck * Math.min(1.5, -dy / 80) ** 2); s = dw; }
    q /= Math.sqrt(1 + s * s); if (z > a) return far(Math.max(q, 0), z - a);
    const u = q + blunt, v = b - z + blunt; return Math.max(z - a, Math.min(Math.max(u, v), 0) - blunt + far(Math.max(u, 0), Math.max(v, 0)));
  };
  /** The point on the surface at z, so many degrees down from the top. */
  const on = (z: number, deg: number): P3 => { const m = M(z), w = W(z), h = T(z) - m; if (deg > 90) return [w, m - (deg - 90) * 1.2, z]; const s = Math.sin(deg * rad), c = Math.cos(deg * rad), k = 1 / ((s / w) ** n + (c / h) ** n) ** (1 / n); return [s * k, m + c * k, z]; };
  return { d, on };
}
/** How far a point lies below a line in the side view. */
function slope(l: Line) { const f = curve(l); return { front: f.front, d: (y: number, z: number) => { const c = clamp(z, f.back + 1, f.front - 1), k = (f(c + 1) - f(c - 1)) / 2; return (f(c) + k * (z - c) - y) / Math.sqrt(1 + k * k); } }; }
/** Slot along the surface: capsules strung on a curve, skipped when far away. */
function slot(v: Vent, on: (z: number, deg: number) => P3): Sdf {
  const p: [number, number, number, number][] = [], r = (i: number) => (typeof v.r === "number" ? v.r : v.r[i]);
  if (v.at.length === 1) p.push([...on(...(v.at[0] as [number, number])), r(0)]);
  for (let i = 0; i < v.at.length - 1; i++) for (let k = i ? 1 : 0; k <= 6; k++) { const t = k / 6, P = (j: number) => { const c = clamp(j, 0, v.at.length - 1); return [...v.at[c], r(c)]; }, [e, q, s, f] = [P(i - 1), P(i), P(i + 1), P(i + 2)], m = q.map((_, j) => 0.5 * (2 * q[j] + (s[j] - e[j]) * t + (2 * e[j] - 5 * q[j] + 4 * s[j] - f[j]) * t * t + (3 * q[j] - e[j] - 3 * s[j] + f[j]) * t ** 3)); p.push([...on(m[0], m[1]), Math.max(1, m[2])]); }
  const R = Math.max(...p.map((q) => q[3])) + 14, lo = [0, 1, 2].map((i) => Math.min(...p.map((q) => q[i])) - R), hi = [0, 1, 2].map((i) => Math.max(...p.map((q) => q[i])) + R);
  return (x, y, z) => {
    x = Math.abs(x); if (x < lo[0] || y < lo[1] || z < lo[2] || x > hi[0] || y > hi[1] || z > hi[2]) return 14; let d = 1e9;
    for (let i = 0; i < Math.max(1, p.length - 1); i++) { const a = p[i], b = p[i + 1] ?? a, dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = dx * dx + dy * dy + dz * dz || 1, t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / l, 0, 1); d = Math.min(d, far(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - a[3] - (b[3] - a[3]) * t); }
    return Math.min(d, 14);
  };
}

/** Room for the head: snug around the largest of the riders' skulls at every point. */
export const skull: Sdf = (x, y, z) => { const n = 2.2, a = Math.abs(x) / 80, b = Math.max(0, y - 27) / 98.5, c = Math.abs(z + 2) / 113, k = (a ** n + b ** n + c ** n) ** (1 / n), o = far(x, Math.max(0, y - 27), z + 2); return k < 1e-6 ? -78 : o * (1 - 1 / k); };
const ears = [1, -1].map((x) => egg([x * 68, -22, -8], [30, 52, 50]));

/** The outside of the shell, before slots and edges, and the finished shell. */
export function solid(s: Shape, trial: boolean) {
  const o = outline(s.form), rim = curve(s.rim), belly = s.under && slope(s.under), slots = (s.vents ?? []).map((v) => ({ through: !!v.through, d: slot(v, o.on) }));
  // The visor sits a little deeper than the shell around it.
  const outer: Sdf = (x, y, z) => { let d = o.d(x, y, z); if (s.add) d = smin(d, s.add(x, y, z), 10); if (belly && z < belly.front + 20) d = carve(d, -belly.d(y, z), 12); return s.visor ? d + 1.6 * clamp(0.5 - s.visor(x, y, z) / 7, 0, 1) : d; };
  // A time trial helmet covers face and ears, so below the forehead it is hollow.
  const room: Sdf = trial ? (x, y, z) => { const e = ears[x > 0 ? 0 : 1](x, y, z), h = Math.max(o.d(x, y, z) + 8, y - 24, -96 - z); return smin(smin(skull(x, y, z), e, 10), h, 8); } : skull;
  const edge: Sdf = (x, y, z) => { const e = y - rim(z); return s.cut ? Math.min(e, s.cut(x, y, z)) : e; };
  const shell: Sdf = (x, y, z) => { const out = outer(x, y, z), i = room(x, y, z); let d = carve(out, edge(x, y, z), 4); d = carve(d, i, 2); if (out > -26 && d < 20) for (const v of slots) { const q = v.d(x, y, z); if (q < 13) d = carve(d, v.through ? q : Math.max(q, 5 - i), 2.5); } return d; };
  const slotted = (x: number, y: number, z: number) => slots.reduce((d, v) => Math.min(d, v.d(x, y, z)), 14);
  return { outer, room, shell, rim, slotted };
}

/** What each point is, for the paint: depth below the skin, then how far outside the second color, third color and visor. */
const LIMIT = 40;
/** Deeper than this the paint ends. Around a slot it already ends on the rounded edge, which keeps the line clean. */
export const EDGE = 2.6;
export const DARK: readonly number[] = [99, LIMIT, LIMIT, LIMIT], LENS: readonly number[] = [0, LIMIT, LIMIT, -LIMIT];
const tag = (g: THREE.BufferGeometry, m: readonly number[]) => { const n = g.attributes.position.count, v = new Float32Array(n * 4); for (let i = 0; i < n; i++) v.set(m, i * 4); g.setAttribute("mark", new THREE.BufferAttribute(v, 4)); g.deleteAttribute("uv"); return g; };

/** The shell in metres. What nobody can see, the padding deep inside, is left out unless `whole`. */
export function sculptShell(s: Shape, trial: boolean, whole = false): THREE.BufferGeometry {
  const { outer, room, shell, rim, slotted } = solid(s, trial), h = trial ? 4.1 : 3.7, tall = Math.max(...s.form.top.map((p) => p[1])) + 6, wide = Math.max(...s.form.half.map((p) => p[1])) + 8, low = Math.min(...s.rim.map((p) => p[1])) - 6;
  const x = Math.ceil(wide / h / 4) * 4 * h, g = sculpt(shell, [-x, low, s.form.top.at(-1)![0] - 6], [x, tall, s.form.top[0][0] + 6], h, true), p = g.attributes.position, v = new Float32Array(p.count * 4), hid = new Uint8Array(p.count), L = (f: Sdf | undefined, x: number, y: number, z: number) => (f ? clamp(f(x, y, z), -LIMIT, LIMIT) : LIMIT);
  for (let i = 0; i < p.count; i++) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], deep = -outer(x, y, z), gap = slotted(x, y, z), lip = EDGE + 1.7 - gap; v.set([clamp(deep < 8 && gap < 3 ? lip : Math.max(deep, lip), -LIMIT, LIMIT), L(s.a, x, y, z), L(s.b, x, y, z), L(s.visor, x, y, z)], i * 4); hid[i] = !whole && y > (trial ? 45 : rim(z) + 26) && Math.abs(room(x, y, z)) < 1.6 ? 1 : 0; }
  g.setAttribute("mark", new THREE.BufferAttribute(v, 4));
  if (!whole) { const q = g.index!, keep: number[] = []; for (let i = 0; i < q.count; i += 3) { const [a, b, c] = [q.getX(i), q.getX(i + 1), q.getX(i + 2)]; if (!(hid[a] && hid[b] && hid[c])) keep.push(a, b, c); } g.setIndex(keep); }
  return g.scale(0.001, 0.001, 0.001);
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), tube = (p: THREE.Vector3[], n: number, r: number) => tag(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), n, r, 5), DARK);
/** Straps, and the cradle with its dial at the back of the head. */
export function straps(trial: boolean) {
  const out: THREE.BufferGeometry[] = [];
  for (const x of [1, -1]) for (const z of trial ? [0.012] : [0.040, -0.050]) out.push(tube([...(trial ? [V(x * 0.090, -0.028, z)] : [V(x * 0.082, 0.032, z)]), V(x * 0.081, -0.052, 0.004 + z * 0.12), V(x * 0.056, -0.104, 0.022), V(x * 0.024, -0.128, 0.040), V(0, -0.133, 0.044)], 14, 0.0034));
  if (!trial) { out.push(tube([V(0.080, 0.022, -0.045), V(0.064, 0.006, -0.088), V(0, -0.002, -0.1095), V(-0.064, 0.006, -0.088), V(-0.080, 0.022, -0.045)], 18, 0.0042)); const dial = tag(new THREE.CylinderGeometry(0.0125, 0.0125, 0.011, 14), DARK); out.push(dial.rotateX(Math.PI / 2).translate(0, -0.002, -0.114)); }
  return mergeGeometries(out);
}
/** One wraparound lens with its two arms. */
export function glasses() {
  const g = new THREE.PlaneGeometry(2, 1, 32, 8), p = g.attributes.position, arms = [1, -1].map((x) => tag(new THREE.TubeGeometry(new THREE.LineCurve3(V(x * 0.0735, 0.008, 0.066), V(x * 0.084, 0.007, -0.010)), 1, 0.0028, 5), [0, LIMIT, LIMIT, LIMIT]));
  for (let i = 0; i < p.count; i++) { const u = p.getX(i), v = p.getY(i) * 2, q = u * 1.12, h = 0.0215 * Math.sqrt(1 - 0.62 * u ** 4) * (v < 0 ? 1 - 0.42 * Math.exp(-((u / 0.16) ** 2)) : 1); p.setXYZ(i, Math.sin(q) * 0.081, 0.004 + v * h, 0.0345 + Math.cos(q) * 0.0745 - v * v * 0.0025); }
  g.computeVertexNormals(); return mergeGeometries([tag(g, LENS), ...arms]);
}
/** Shell and the rest in one piece, so a helmet is a single draw at every distance. The last one is for its shadow. */
export function levels(shell: THREE.BufferGeometry, rest: THREE.BufferGeometry, eyes: THREE.BufferGeometry | null, trial: boolean) {
  const extra = eyes ? [rest, eyes] : [rest], small = (c: number) => mergeGeometries([simplify(shell, c), ...extra.map((g) => simplify(g, c * 0.8))]);
  const rough = simplify(shell, trial ? 0.0147 : 0.013); return [mergeGeometries([shell, ...extra]), small(trial ? 0.0059 : 0.005), rough, simplify(rough, trial ? 0.034 : 0.03)];
}
