import * as THREE from "three";
import { INK, ink, type Art, type Ink, type Sheet, type Skin } from "./skin";

/** Radius of the tyre's tread, in metres. The whole game rolls on it. */
export const TYRE = 0.335;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), MM = 0.001;
/** Rim edge below the tyre, mm. */
const EDGE = 313;

/** Lettering or a sticker on the side of a rim. Its size is that of the art, bent around the wheel. */
export interface RimArt { art: Art; /** Middle of each copy, in degrees clockwise from the top as seen from its side. */ at: number[]; /** Height of its middle: 0 at the inner edge of the rim, 1 at the tyre. */ up?: number; side?: "left" | "right" }
export interface Wheel {
  maker: string; model: string;
  /** Rim depth and widest width outside, mm. */ depth: number; width: number;
  /** Half the rim's section from its inner edge (0) to the tyre (1): height, then width as a share of the widest. Default: a blunt modern U. */ rim?: [number, number][];
  /** Rim depth that changes around the wheel: waves of this many mm, so many times around. `sharp` 0 is a sine, 1 a sawtooth. */ wave?: { count: number; mm: number; sharp?: number };
  ink?: Ink | ((q: { /** Degrees from the top. */ turn: number; /** 0 inner edge, 1 tyre. */ up: number }) => Ink);
  spokes?: { count: number; /** Width seen from the side, and thickness, mm. */ blade?: [number, number]; ink?: Ink; /** Hub to rim: straight out, crossing, or crossing on the brake (front) or drive (rear) side only. */ lacing?: "radial" | "cross" | "mixed"; /** Spokes gathered in groups: how near to each other within a group, 0 even to 1 touching. */ paired?: { by: number; pull: number } };
  /** A wheel of a few broad blades instead of spokes: how many, and their width at the hub, middle and rim, and thickness, mm. */ blades?: { count: number; wide: [number, number, number]; thick: number; ink?: Ink; /** Degrees they lean back on their way out. */ sweep?: number };
  /** A full disc. `bulge` is the half thickness by radius, mm, for the left and right side. */ disc?: { left?: [number, number][]; right?: [number, number][]; ink?: Ink | ((q: { turn: number; up: number }) => Ink); /** Art for each whole face, 626 mm across. */ face?: { left: Art; right: Art } };
  hub?: { flange?: number; body?: number; ink?: Ink; cap?: Ink };
  tyre?: { wide?: number; wall?: Ink; tread?: Ink };
  art?: RimArt[];
  /** Valve, degrees from the top; null when it is behind a cover. */ valve?: number | null;
}
export interface Rotor { mm: number; look: "shimano" | "sram" | "campagnolo" }
export const wheelArt = (w: Wheel): Art[] => [...(w.art ?? []).map((a) => a.art), ...(w.disc?.face ? [w.disc.face.left, w.disc.face.right] : [])];

const BLUNT: [number, number][] = [[0, 0], [0.012, 0.3], [0.05, 0.56], [0.14, 0.76], [0.3, 0.92], [0.5, 1], [0.72, 1], [0.9, 0.95], [1, 0.9]];
const DISC: [number, number][] = [[22, 28], [34, 25], [60, 19.5], [120, 15.5], [220, 13], [EDGE, 12]];
const between = (p: [number, number][], x: number) => { if (x <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (x <= p[i][0]) { const [a, b] = [p[i - 1], p[i]]; return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1); } return p.at(-1)![1]; };

/** A wheel around its own axle, turning part and all: tyre, rim, spokes, hub and brake rotor; with `cassette` the sprockets too. */
export function buildWheel(s: Skin, w: Wheel, o: { rear: boolean; level: number; sheet: Sheet; rotor: Rotor | null; cassette: number[] | null }) {
  const L = o.level, seg = [72, 40, 30][L], tau = Math.PI * 2, wide = (w.tyre?.wide ?? 29) * MM, r = wide / 2, tread = w.tyre?.tread ?? INK.tread, wall = w.tyre?.wall ?? tread, half = w.width / 2, edge = EDGE * MM, round = (a: number, rad: number, x: number) => V(x, Math.cos(a) * rad, Math.sin(a) * rad);
  // Tyre: tread and side walls, each with a clean edge between them.
  const c = TYRE - r, low = Math.PI * 0.82, tyre = (from: number, to: number, n: number, i: Ink) => s.turn(Array.from({ length: n + 1 }, (_, k) => { const a = from + ((to - from) * k) / n; return [Math.sin(a) * r, c + Math.cos(a) * r * (Math.abs(a) > 1.5 ? 1.06 : 1)] as [number, number]; }), seg, i), n = [5, 2, 1][L], split = 1.08;
  if (wall === tread) tyre(-low, low, n * 3, tread); else { tyre(-low, -split, n, wall); tyre(-split, split, n + 1, tread); tyre(split, low, n, wall); }
  const deep = (turn: number) => { if (!w.wave) return w.depth; const t = turn * w.wave.count, f = t - Math.floor(t), k = w.wave.sharp ?? 0, sine = 0.5 + 0.5 * Math.cos(f * tau), saw = 1 - f; return w.depth - w.wave.mm * (1 - (sine * (1 - k) + saw * k)); };
  if (w.disc) {
    const at = w.disc.ink ?? w.ink ?? INK.raw, n = [14, 6, 3][L];
    for (const left of [true, false]) {
      const p = (left ? w.disc.left : w.disc.right) ?? DISC, face = w.disc.face?.[left ? "left" : "right"], sgn = left ? 1 : -1, r0 = p[0][0], rad = (v: number) => r0 + (EDGE - r0) * v ** 1.4;
      s.sheet(seg, n, (u, v) => round(u * tau, rad(v) * MM, sgn * between(p, rad(v)) * MM), typeof at === "function" ? (u, v) => at({ turn: u * 360, up: v }) : at, () => V(sgn, 0, 0), face ? (u, v) => o.sheet.uv(face.key, 0.5 + (Math.sin(u * tau) * rad(v) * -sgn) / (EDGE * 2), 0.5 + (Math.cos(u * tau) * rad(v)) / (EDGE * 2)) : undefined);
      s.turn([[0, edge], [sgn * between(p, EDGE) * MM, edge]], seg, typeof at === "function" ? at({ turn: 0, up: 1 }) : at);
    }
  } else {
    const prof = w.rim ?? BLUNT, at = w.ink ?? INK.raw, side = (turn: number, up: number, sgn: number) => round(turn * tau, (EDGE - deep(turn) * (1 - up)) * MM, sgn * between(prof, up) * half * MM), ups = L === 0 ? prof.map((q) => q[0]) : L === 1 ? [0, 0.05, 0.3, 0.75, 1] : [0, 0.2, 1], vs = [...ups.slice(1).reverse().map((u) => -u), ...ups], round_ = w.wave ? Math.max(seg, w.wave.count * [10, 4, 2][L]) : seg;
    s.sheet(round_, 0, (u, v) => side(u, Math.abs(v * 2 - 1), v < 0.5 ? -1 : 1), typeof at === "function" ? (u, v) => at({ turn: u * 360, up: Math.abs(v * 2 - 1) }) : at, (p) => { const q = Math.hypot(p.y, p.z), m = q - (EDGE - w.depth * 0.45) * MM; return V(p.x * 3, (p.y / q) * m, (p.z / q) * m); }, undefined, undefined, vs.map((v) => (v + 1) / 2));
    for (const a of w.art ?? []) if (L < 2 || a.art.w >= 90) for (const left of [true, false]) { if (a.side && (a.side === "left") !== left) continue; const sgn = left ? 1 : -1; for (const deg of a.at) {
      // Letters stand with their tops to the tyre and read from left to right on both sides.
      const mid = a.up ?? 0.55, rm = EDGE - w.depth * (1 - mid), arc = a.art.w / rm / tau, tall = a.art.h / w.depth, lift = [0.45, 0.9, 2][L] * MM; s.sheet(Math.max(L > 1 ? 2 : 3, Math.ceil(arc * seg * 1.2)), [9, 2, 1][L], (u, v) => { const p = side((-sgn * deg) / 360 + (u - 0.5) * arc * -sgn, mid + (v - 0.5) * tall, sgn); p.x += sgn * lift; return p; }, (u, v) => (typeof at === "function" ? at({ turn: ((-sgn * deg + (u - 0.5) * arc * 360 * -sgn) % 360 + 360) % 360, up: mid + (v - 0.5) * tall }) : at), () => V(sgn, 0, 0), (u, v) => o.sheet.uv(a.art.key, u, v));
    } }
    if (w.blades) { const b = w.blades, n = [12, 5, 3][L], round2 = [16, 8, 6][L]; for (let k = 0; k < b.count; k++) { const a0 = (k / b.count) * tau, r0 = 20, r1 = EDGE - w.depth + 6; s.sheet(n, round2, (u, v) => { const rad = r0 + (r1 - r0) * u, q = v * tau, f = u < 0.45 ? b.wide[0] + (b.wide[1] - b.wide[0]) * Math.sin((u / 0.45) * Math.PI / 2) : b.wide[1] + (b.wide[2] - b.wide[1]) * ((u - 0.45) / 0.55) ** 3, e = Math.sign(Math.cos(q)) * Math.abs(Math.cos(q)) ** 0.9, t = (e * f) / 2, th = Math.sin(q) * (b.thick / 2) * (1 + 0.5 * (1 - u)), a = a0 + ((b.sweep ?? 0) * Math.PI * u) / 180; return V(th * MM, (Math.cos(a) * rad - Math.sin(a) * t) * MM, (Math.sin(a) * rad + Math.cos(a) * t) * MM); }, b.ink ?? (typeof at === "function" ? at({ turn: 0, up: 0 }) : at), (p) => { const rad = Math.hypot(p.y, p.z), a = a0 + ((b.sweep ?? 0) * Math.PI * ((rad / MM - r0) / (r1 - r0))) / 180; return V(p.x * 6, p.y - Math.cos(a) * rad, p.z - Math.sin(a) * rad); }); } }
    else {
      const q = w.spokes ?? { count: 21 }, [bw, bt] = q.blade ?? [2.6, 1], fl = (w.hub?.flange ?? 21) - 1, lace = q.lacing ?? "mixed", n = q.count, fat = [1, 1.25, 1.7][L];
      for (let k = 0; k < n; k++) {
        const left = k % 2 === 0, driven = o.rear ? !left : left, cross = lace === "cross" || (lace === "mixed" && driven), g = q.paired, slot = g ? Math.floor(k / g.by) : k, a = g ? ((slot + 0.5 + (((k % g.by) - (g.by - 1) / 2) / g.by) * (1 - g.pull)) * g.by / n) * tau : (k / n) * tau, h = a + (cross ? ((Math.floor(k / 2) % 2 ? 1 : -1) * 1.15) : 0), x = (left ? (o.rear ? 34 : 24) : o.rear ? -20 : -34) * MM, A = round(h, fl * MM, x), B = round(a, (EDGE - deep(a / tau) + 1) * MM, 0);
        const d = B.clone().sub(A), l = d.length(); d.normalize(); const t = V(0, -Math.sin(a), Math.cos(a)), side = V(1, 0, 0).addScaledVector(d, -d.x).normalize(), pts = L ? [[-1, -0.6], [1, -0.6], [0, 1]] : [[-1, 0], [0, -1], [1, 0], [0, 1]], base = s.count, i = q.ink ?? INK.black;
        for (const e of [0, 1]) for (const [p1, p2] of pts) { const nn = t.clone().multiplyScalar(p1 * 0.35).addScaledVector(side, p2 || 0.01).normalize(); s.vertex(A.clone().addScaledVector(d, e * l).addScaledVector(t, (p1 * bw * fat * MM) / 2).addScaledVector(side, (p2 * bt * fat * MM) / 2), nn, i); }
        const m = pts.length; for (let e = 0; e < m; e++) { const f = (e + 1) % m; s.face(base + e, base + f, base + m + e); s.face(base + f, base + m + f, base + m + e); }
      }
    }
    if (w.valve !== null && L === 0) { const a = ((w.valve ?? 12) / 360) * tau, r0 = (EDGE - w.depth - 12) * MM; s.add(new THREE.CylinderGeometry(0.0026, 0.0026, 0.022, 8).applyMatrix4(new THREE.Matrix4().makeRotationX(a).setPosition(round(a, r0 + 0.006, 0))), INK.steel); }
  }
  // Hub, as a turned part. Everything outside the dropouts belongs to the frame.
  const f = (w.hub?.flange ?? 21), b = w.hub?.body ?? 11, hi = w.hub?.ink ?? INK.black, cap = w.hub?.cap ?? INK.dark, hs = [24, 10, 6][L], X = o.rear ? [-66, -26, -23, -17, 30, 36, 39, 66] : [-48, -38, -36, -31, 21, 27, 30, 48];
  if (!w.disc) s.turn(L < 2 ? ([[X[0], b * 0.8], [X[1], b * 0.9], [X[1], f], [X[2], f], [X[3], b], [(X[3] + X[4]) / 2, b * 0.9], [X[4], b], [X[5], f], [X[6], f], [X[6], b * 0.9], [X[7], b * 0.8]] as [number, number][]).map(([x, y]) => [x * MM, y * MM]) : [[X[0] * MM, b * MM], [X[7] * MM, b * MM]], hs, hi);
  if (L < 2) for (const e of [X[0], X[7]]) s.turn([[(e + Math.sign(e) * 3) * MM, 0], [(e + Math.sign(e) * 3) * MM, 8 * MM], [(e + Math.sign(e) * 3) * MM, 8 * MM], [(e - Math.sign(e) * 8) * MM, 9 * MM]], hs, cap);
  if (o.rotor && L < 2) buildRotor(s, o.rotor, (o.rear ? 54 : 41) * MM, L);
  if (o.cassette) buildCassette(s, o.cassette, L);
}

function buildRotor(s: Skin, r: Rotor, x: number, level: number) {
  const R = (r.mm / 2) * MM, arms = r.look === "sram" ? 8 : r.look === "shimano" ? 5 : 6, seg = level ? 24 : 80, dark = ink("#565b60", "metal");
  // Both faces of the braking band, dark where it is drilled.
  for (const d of [1, -1]) s.sheet(seg, 2, (u, v) => { const a = u * Math.PI * 2, wave = level || r.look === "shimano" ? 0 : Math.sin(a * arms * 2) * 0.0012, q = R - 0.0135 * v + wave * v; return V(x + d * 0.0009, Math.cos(a) * q, Math.sin(a) * q); }, level ? INK.rotor : (u, v) => (Math.abs(v - 0.5) < 0.2 && Math.round(u * seg) % 4 === 0 ? dark : INK.rotor), () => V(d, 0, 0));
  const spider = r.look === "shimano" ? INK.black : r.look === "sram" ? INK.steel : INK.dark, lean = r.look === "sram" ? 0.7 : r.look === "campagnolo" ? 0.45 : 0.25, fat = r.look === "shimano" ? 0.018 : 0.007;
  for (let k = 0; k < arms; k++) { const a = (k / arms) * Math.PI * 2; for (const d of [1, -1]) s.sheet(level ? 1 : 4, 1, (u, v) => { const q = 0.018 + (R - 0.012 - 0.018) * u, t = a + lean * u, w = fat * (1 - 0.35 * Math.sin(u * Math.PI)) * (v - 0.5); return V(x + d * 0.0012, Math.cos(t) * q - Math.sin(t) * w, Math.sin(t) * q + Math.cos(t) * w); }, spider, () => V(d, 0, 0)); }
  s.turn([[x - 0.003, 0.021], [x + 0.003, 0.021], [x + 0.003, 0.021], [x + 0.003, 0.012]], level ? 10 : 20, INK.black);
}
/** Teeth of a sprocket or ring as radii: tips and gaps by turns. */
export const pitch = (teeth: number) => 0.0127 / 2 / Math.sin(Math.PI / teeth);
function buildCassette(s: Skin, teeth: number[], level: number) {
  const n = teeth.length, x = (k: number) => (-60 + (k * 36) / (n - 1)) * MM;
  if (level) { s.turn(teeth.flatMap((t, k) => (level > 1 && k % 4 ? [] : [[x(k), pitch(t)]] as [number, number][])).concat([[x(n - 1) + 0.002, 0.02]]), level > 1 ? 8 : 18, INK.chain); return; }
  const cogs = [INK.steel, ink("#8d9297", "metal")];
  teeth.forEach((t, k) => { const r = pitch(t), seg = t * 2, inner = k ? pitch(teeth[k - 1]) - 0.004 : 0.012, i = cogs[k % 2], rim = (u: number) => r + (Math.round(u * seg) % 2 ? 0.0013 : -0.0014);
    s.sheet(seg, 1, (u, v) => { const a = u * Math.PI * 2, q = v ? rim(u) : inner; return V(x(k) - 0.0009, Math.cos(a) * q, Math.sin(a) * q); }, i, () => V(-1, 0, 0)); if (k === n - 1) s.sheet(seg, 1, (u, v) => { const a = u * Math.PI * 2, q = v ? rim(u) : 0.03; return V(x(k) + 0.0009, Math.cos(a) * q, Math.sin(a) * q); }, i, () => V(1, 0, 0));
    s.sheet(seg, 1, (u, v) => { const a = u * Math.PI * 2, q = rim(u); return V(x(k) + (v - 0.5) * 0.0018, Math.cos(a) * q, Math.sin(a) * q); }, i, (p) => V(0, p.y, p.z)); });
  s.turn([[-0.0635, 0], [-0.0635, 0.012], [-0.0635, 0.012], [-0.058, 0.016]], 20, INK.dark);
}
