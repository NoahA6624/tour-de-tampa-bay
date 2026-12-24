import * as THREE from "three";
import { along, type Loft, mm, type P2, type Section, type Tube } from "./loft";
import type { P3 } from "../sdf";
import { INK, ink, mix, type Ink, type Skin } from "./skin";
import { pitch } from "./wheels";

/** Cockpits, saddle, drivetrain, brakes and bottles. Measures are mm forward and up from the bottom bracket, like everywhere in a brand file. */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), MM = 0.001;
export const CRANK = 0.1725;
/** Straight round rod between two points in mm. */
export function rod(s: Skin, a: P3, b: P3, ra: number, rb: number, i: Ink, sides = 10, flat = 1) {
  const A = V(...mm(a[0], a[1], a[2])), y = V(...mm(b[0], b[1], b[2])).sub(A), L = y.length(); y.normalize(); const x = V(1, 0, 0).addScaledVector(y, -y.x); if (x.lengthSq() < 1e-6) x.set(0, 1, 0); x.normalize(); const z = x.clone().cross(y);
  s.add(new THREE.CylinderGeometry(rb * MM, ra * MM, L, sides, 1), i, new THREE.Matrix4().makeBasis(x.multiplyScalar(flat), y, z).setPosition(A.addScaledVector(y, L / 2)));
}
/** Block with softened looks: size and place in mm, `tip` leans it forward, in degrees. */
export function block(s: Skin, at: P3, size: P3, i: Ink, tip = 0) { s.add(new THREE.BoxGeometry(size[0] * MM, size[1] * MM, size[2] * MM), i, new THREE.Matrix4().makeRotationX((tip * Math.PI) / 180).setPosition(...mm(at[0], at[1], at[2]))); }

export type Maker = "shimano" | "sram" | "campagnolo";

/** Where the rider holds on and sits, in mm: left, up, forward. */
export interface Contacts { /** Top of the brake hoods, where the web of the thumb rests. */ hood?: P3; /** The hooks of the bars. */ drop?: P3; /** Middle of the arm pads; they point to the grips. */ pad?: P3; /** Where the hands close around the extensions. */ grip?: P3; /** Top of the saddle under the sit bones. */ saddle: P3 }

/** Drop bars. `at` is the middle of the bar where the stem holds it. */
export interface RoadBar {
  kind: "road"; at: P2; maker: Maker;
  /** Middle to middle at the hoods, reach and drop, and how much wider the drops are on each side, mm. */ width: number; reach?: number; drop?: number; flare?: number;
  /** Section of the tops. `d` is the chord, front to back. */ top?: Section; /** How far the tops lean back toward the rider before the bend, mm. */ sweep?: number;
  /** From the top of the head tube to the bar. Default: one slim tube. Give two mirrored tubes for a V. All in group "cockpit". */ stem: Tube[];
  ink?: Ink; tape?: Ink; /** Share of the bar left bare in the middle. */ bare?: number;
}
export function roadBar(b: RoadBar): { tubes: Tube[]; hood: P3; drop: P3 } {
  const [z, y] = b.at, X = b.width / 2, R = (b.reach ?? 78) + 24, D = b.drop ?? 126, F = b.flare ?? 14, top = b.top ?? { w: 24, d: 42, back: 2.4, nose: 0.4 }, paint = b.ink ?? INK.raw, tape = b.tape ?? INK.tape, sw = b.sweep ?? 0, round = { w: 31, d: 31 };
  const bar: Tube = { name: "bar", group: "cockpit", blend: 16, mirror: true, side: [0, 1, 0], ends: ["open", "round"], paint: [{ to: b.bare ?? 0.17, ink: paint }, { to: 1, ink: tape }], stops: along([[0, z, y], [X * 0.35, z, y], [X * 0.78, z - sw, y], [X * 0.97, z + 14 - sw, y], [X, z + 44, y - 1], [X + F * 0.1, z + R * 0.72, y - D * 0.045], [X + F * 0.3, z + R, y - D * 0.27], [X + F * 0.55, z + R * 0.98, y - D * 0.6], [X + F * 0.8, z + R * 0.66, y - D * 0.89], [X + F * 0.95, z + R * 0.26, y - D], [X + F, z - 26, y - D - 4]], [top, top, { ...top, w: Math.max(26, top.w), d: top.d * 0.86 }, { w: 29, d: 33 }, round, round, round, round, round, round, { w: 32, d: 32 }]) };
  // Hood and lever. SRAM's horn is tall and square, Shimano's leans in, Campagnolo's is slim and curls forward.
  const m = b.maker, tall = { shimano: 62, sram: 70, campagnolo: 72 }[m], fat = { shimano: 1, sram: 1.06, campagnolo: 0.92 }[m], toe = { shimano: -5, sram: -2, campagnolo: -3 }[m], q = (w: number, d: number): Section => ({ w: w * fat, d: d * fat, front: 2.4, back: 2.4 });
  const hood: Tube = { name: "hood", mirror: true, ends: ["round", "round"], detail: 0.8, paint: INK.hood, stops: along([[X, z + 38, y + 1], [X + toe * 0.2, z + 66, y + 7], [X + toe * 0.5, z + 94, y + 11], [X + toe * 0.8, z + 118, y + 20], [X + toe, z + 131, y + 40], [X + toe, z + 134 + (m === "campagnolo" ? 5 : 0), y + tall]], [q(31, 33), q(32, 36), q(31, 37), q(31, 37), q(29, 31), q(23, 25)]) };
  const blade = m === "shimano" ? INK.dark : m === "sram" ? INK.satin : INK.carbon;
  const lever: Tube = { name: "lever", mirror: true, ends: ["round", "round"], detail: 0.6, paint: blade, stops: along([[X + toe, z + 140, y + 34], [X + toe, z + 149, y + 8], [X + toe + 3, z + 151, y - 32], [X + toe + 7, z + 143, y - 66], [X + toe + 10, z + 128, y - 92]], [{ w: 15, d: 15 }, { w: 14, d: 12 }, { w: 14, d: 9 }, { w: 15, d: 8 }, { w: 12, d: 7 }]) };
  return { tubes: [...b.stem, bar, hood, lever], hood: [X, y + 14, z + 98], drop: [X + F * 0.8, y - D * 0.89, z + R * 0.66] };
}
/** One slim stem: it rises out of the head tube at `from`, with section `a`, and bends forward to the bar, with section `b`. */
export const stem = (from: P2, to: P2, a: Section, b: Section, paint: Ink = INK.raw, spread = 60): Tube => ({ name: "stem", group: "cockpit", blend: 20, ends: ["flat", "open"], paint, stops: along([from, [from[0] - 1, from[1] + (to[1] - from[1]) * 0.42], [from[0] + (to[0] - from[0]) * 0.3, from[1] + (to[1] - from[1]) * 0.84], [from[0] + (to[0] - from[0]) * 0.66, to[1] - 1], [to[0] - 14, to[1]], [to[0] + 4, to[1]]], [a, { ...a, d: a.d * 0.92 }, { ...b, d: (a.d + b.d) * 0.48 }, b, { ...b, w: (b.w + spread) / 2 }, { ...b, w: spread, d: b.d * 0.7 }]) });

/** Time trial bars: base bar with brake grips, a riser, arm rests and extensions. `base` is the middle of the base bar, `pad` the middle of the arm rests on their low side, `grip` the hands. */
export interface TTBar {
  kind: "tt"; base: P2; width?: number; /** Chord and thickness of the base bar. */ wing?: Section; /** The grips sit this much lower than the middle. */ fall?: number;
  /** Between base bar and arm rests: one blade, or two posts. Own tubes replace them. */ riser: "mono" | "pair" | Tube[]; pad: P3; grip: P3; /** Moulded trays that hold the forearms, or round tubes with separate pads. */ style: "tray" | "tube"; ink?: Ink; rest?: Ink; maker: Maker;
}
export function ttBar(b: TTBar): { tubes: Tube[]; pad: P3; grip: P3; more: (s: Skin, level: number) => void } {
  const [z, y] = b.base, X = (b.width ?? 390) / 2, i = b.ink ?? INK.raw, wing = b.wing ?? { w: 14, d: 52, nose: 0.35, back: 3 }, fall = b.fall ?? 8, [px, py, pz] = b.pad, [gx, gy, gz] = b.grip, tray = b.style === "tray";
  const tubes: Tube[] = [
    { name: "base", group: "cockpit", blend: 14, mirror: true, side: [0, 1, 0], ends: ["open", "flat"], paint: [{ to: 0.68, ink: i }, { to: 1, ink: INK.tape }], stops: along([[0, z, y], [X * 0.5, z, y - fall * 0.2], [X * 0.86, z + 6, y - fall * 0.5], [X * 0.985, z + 34, y - fall * 0.7], [X, z + 66, y - fall], [X + 2, z + 108, y - fall - 4]], [wing, { ...wing, d: wing.d * 0.85 }, { w: 20, d: 36 }, { w: 27, d: 28 }, { w: 30, d: 27 }, { w: 30, d: 26 }]) },
    { name: "brake", mirror: true, ends: ["round", "round"], detail: 0.6, paint: INK.satin, stops: along([[X + 2, z + 106, y - fall - 4], [X + 2, z + 128, y - fall - 14], [X + 3, z + 138, y - fall - 44], [X + 4, z + 126, y - fall - 70]], [{ w: 18, d: 20 }, { w: 14, d: 14 }, { w: 12, d: 8 }, { w: 11, d: 7 }]) },
    { name: "extension", group: "aero", blend: 12, mirror: true, ends: ["round", "round"], paint: [{ to: 0.62, ink: i }, { to: 1, ink: INK.tape }], stops: along([[px - ((tray ? 40 : -50) * (px - gx)) / (gz - pz), pz + (tray ? 40 : -50), py - (tray ? 10 : 22)], [(px * 2 + gx) / 3, pz + 90, py - (tray ? 4 : 16)], [(px + gx * 2) / 3, gz - 100, gy - 50], [gx + 1, gz - 40, gy - 30], [gx, gz, gy], [gx - 1, gz + 30, gy + 34], [gx - 2, gz + 40, gy + 52]], tray ? [{ w: 48, d: 12 }, { w: 48, d: 17 }, { w: 36, d: 24 }, { w: 29, d: 27 }, { w: 29, d: 29 }, { w: 28, d: 28 }, { w: 25, d: 25 }] : [{ w: 23, d: 23 }, { w: 23, d: 23 }, { w: 23, d: 23 }, { w: 27, d: 27 }, { w: 29, d: 29 }, { w: 28, d: 28 }, { w: 25, d: 25 }]) },
  ];
  if (b.riser === "mono") tubes.push({ name: "riser", group: "cockpit", blend: 16, paint: i, stops: along([[z - 8, y], [z - 14, y + (py - 20 - y) * 0.5], [z - 22, py - 14]], [{ w: 34, d: 74, nose: 0.4, back: 3 }, { w: 30, d: 66, nose: 0.4, back: 3 }, { w: 60, d: 84, nose: 0.4, back: 3 }]) }, { name: "bridge", group: "aero", blend: 12, side: [0, 1, 0], mirror: true, paint: i, stops: along([[0, z - 22, py - 16], [px, z - 22, py - 15]], [{ w: 14, d: 84, back: 3 }, { w: 11, d: 78, back: 3 }]) });
  else if (b.riser === "pair") tubes.push({ name: "riser", mirror: true, paint: i, stops: along([[px * 0.7, z, y], [px, pz + 10, py - 14]], [{ w: 24, d: 46, nose: 0.4 }, { w: 24, d: 46, nose: 0.4 }]) });
  else tubes.push(...b.riser);
  // Arm rests: bent plates that hold the forearms, padded on the inside.
  const more = (s: Skin, level: number) => { for (const x of [1, -1]) for (const top of [1, -1]) { const h = (u: number, v: number) => { const a = 2 * u - 1, b = 2 * v - 1, wide = 45 * (1 - (tray ? 0.3 : 0.12) * Math.max(0, b) ** 2) * (1 - 0.2 * Math.abs(b) ** 5), fat = (tray ? 6 : 8) * Math.sqrt(Math.max(0, 1 - a ** 6)) * Math.sqrt(Math.max(0, 1 - b ** 8)); return V(...mm(x * (px + a * wide - (b * (tray ? 100 : 55) * (px - gx)) / (gz - pz)), py + b * (tray ? 14 : 5) + a * a * (tray ? 26 : 22) * (1 - 0.35 * Math.max(0, b)) + top * fat, pz + b * (tray ? 100 : 55) * (1 - 0.08 * a ** 4))); }; s.sheet(level ? 4 : 12, level ? 3 : 10, h, top > 0 ? b.rest ?? INK.hood : i, () => V(0, top, 0)); } };
  return { tubes, pad: b.pad, grip: b.grip, more };
}

/** Short-nosed race saddle. `at` is the middle of its top under the sit bones. */
export interface Saddle { at: P2; long?: number; wide?: number; ink?: Ink; /** Color of the hollow along the middle. */ groove?: Ink; rails?: Ink; tilt?: number }
export function saddle(q: Saddle): { tubes: Tube[]; more: (s: Skin, level: number) => void } {
  const [z, y] = q.at, W = (q.wide ?? 143) / 143, L = (q.long ?? 240) / 240, t = q.tilt ?? 0, cover = q.ink ?? INK.satin, groove = q.groove ?? ink("#0c0c0e", "matte"), P = (f: number, u: number): P2 => [z + f * L, y + u - f * Math.tan((t * Math.PI) / 180)], sec = (w: number, d: number, back = 2.6): Section => ({ w: w * W, d, back, front: 2, nose: 0.6 });
  return {
    tubes: [{ name: "saddle", detail: 1.25, ends: ["round", "round"], paint: ({ around, t: a }) => { const k = Math.abs(around - 0.5); return a > 0.2 && a < 0.93 ? mix(groove, cover, Math.min(1, Math.max(0, (k - 0.035) / 0.03))) : cover; }, stops: along([P(-62, -9), P(-38, -12), P(0, -14), P(38, -16), P(80, -17), P(122, -18), P(158, -20), P(178, -23)], [sec(112, 14), sec(143, 24), sec(136, 28), sec(98, 28), sec(58, 26), sec(42, 24), sec(38, 20), sec(30, 13)]) }],
    more: (s, level) => { const i = q.rails ?? INK.raw; for (const x of [22, -22]) { rod(s, [x, y - 26, z - 34], [x, y - 43, z + 2], 3.6, 3.6, i, level ? 4 : 8); rod(s, [x, y - 43, z + 2], [x, y - 43, z + 62], 3.6, 3.6, i, level ? 4 : 8); rod(s, [x, y - 43, z + 62], [x * 0.7, y - 28, z + 122], 3.6, 3.6, i, level ? 4 : 8); } },
  };
}
/** Clamp that joins the rails to the post. */
export function clamp(s: Skin, z: number, y: number, level: number, i: Ink = INK.dark) { block(s, [0, y, z], [50, 12, 40], i); if (!level) rod(s, [-26, y - 8, z], [26, y - 8, z], 5, 5, i, 10); }

export interface Bottle { from: P2; to: P2; ink?: Ink; cap?: Ink; cage?: Ink; /** Flat aero bottle: width and depth. */ aero?: [number, number]; /** The frame has a cradle of its own for it, so it stays exactly where it was drawn. */ cradle?: boolean; /** Which way the tube is that carries it, forward and up. Set by `seated`. */ toward?: P2 }
/** Room between a bottle and its tube for the back of the cage, mm. */
export const CAGE = 5;
/** Moves a bottle against the tube it belongs to, and turns it along that tube. A brand file only has to say roughly where it goes. */
export function seated(q: Bottle, tubes: Loft[]): Bottle {
  const [z0, y0] = q.from, [z1, y1] = q.to, l = Math.hypot(z1 - z0, y1 - y0), half = (q.aero?.[1] ?? 73) / 2 + CAGE, at = (t: number): P2 => [z0 + (z1 - z0) * t, y0 + (y1 - y0) * t], p = V(0, 0, 0), from = (l: Loft) => [0.1, 0.35, 0.6].reduce((n, t) => { const [z, y] = at(t); return n + l.dist(p.set(...mm(0, y, z))); }, 0);
  const tube = [...tubes].sort((a, b) => from(a) - from(b))[0];
  /** Where a line through the middle of the bottle along `n` enters and leaves the tube, mm. Below zero: the bottle was drawn inside it. */
  const cut = (t: number, n: P2) => { const [z, y] = at(t), hit = (s: number) => tube.dist(p.set(...mm(0, y + n[1] * s, z + n[0] * s))) < 0; let s = -110; while (s < 130 && !hit(s)) s++; if (s >= 130) return null; let e = s; while (e < 240 && hit(e)) e++; return [s, e]; };
  for (const k of [1, -1]) {
    const n: P2 = [(k * (y1 - y0)) / l, (-k * (z1 - z0)) / l], low = cut(0.08, n), high = cut(0.55, n); if (!low || !high || low[0] + low[1] + high[0] + high[1] < 0) continue; const a = low[0], b = high[0];
    // Straight through both ends of the cage, then out again as far as a curved tube needs.
    const move = (t: number) => a + ((b - a) * (t - 0.08)) / 0.47 - half; let out = 0; for (let t = 0; t <= 1; t += 0.1) { const g = cut(t, n); if (g) out = Math.max(out, move(t) - (g[0] - half)); }
    const put = (t: number): P2 => { const [z, y] = at(t), m = move(t) - out; return [z + n[0] * m, y + n[1] * m]; }, A = put(0), B = put(1), L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    return { ...q, from: A, to: [A[0] + ((B[0] - A[0]) * l) / L, A[1] + ((B[1] - A[1]) * l) / L], toward: [(k * (B[1] - A[1])) / L, (-k * (B[0] - A[0])) / L] };
  }
  return q;
}
/** Shortest way between the middles of two bottles, mm. */
export const between = (a: Bottle, b: Bottle) => { const at = (q: Bottle, t: number): P2 => [q.from[0] + (q.to[0] - q.from[0]) * t, q.from[1] + (q.to[1] - q.from[1]) * t]; let d = 1e9; for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) { const p = at(a, i / 20), q = at(b, j / 20); d = Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1])); } return d; };
/** Smallest space between the skin of a bottle and the frame, mm. Below zero they are in each other. */
export const clear = (q: Bottle, frame: Loft[]) => {
  const [z0, y0] = q.from, l = Math.hypot(q.to[0] - z0, q.to[1] - y0), z = (q.to[0] - z0) / l, y = (q.to[1] - y0) / l, w = (q.aero?.[0] ?? 73) / 2, r = (q.aero?.[1] ?? 73) / 2, p = V(0, 0, 0); let d = 1e9;
  for (let t = 0.02; t < 0.75; t += 0.08) for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, o = Math.cos(a) * r; p.set(...mm(Math.sin(a) * w, y0 + y * l * t - z * o, z0 + z * l * t + y * o)); for (const f of frame) d = Math.min(d, f.dist(p) / MM); } return d;
};
/** Puts all bottles of a bike on their tubes, `carriers`. Each slides up its tube until it is clear of the rest of the frame, and the first, on the down tube, also of the second. */
export function racked(list: Bottle[], frame: Loft[], carriers: string[]): Bottle[] {
  const tubes = frame.filter((l) => carriers.includes(l.spec.name)), up = (q: Bottle, free: (q: Bottle) => boolean) => {
    for (let k = 0; k < 25 && !free(q); k++) { const { from: [a, b], to: [c, d] } = q, l = Math.hypot(c - a, d - b), z = ((c - a) / l) * 4, y = ((d - b) / l) * 4; q = seated({ ...q, from: [a + z, b + y], to: [c + z, d + y] }, tubes); } return q;
  };
  const out = list.map((q) => q.cradle ? q : up(seated(q, tubes), (p) => clear(p, frame) > 1)); if (out.length < 2) return out;
  const room = out.reduce((n, q) => n + (q.aero?.[1] ?? 73) / 2, 4); out[0] = up(out[0], (p) => between(p, out[1]) >= room && clear(p, frame) > 1); return out;
}
export function bottle(q: Bottle): Tube[] {
  const a = q.aero, w = a?.[0] ?? 73, d = a?.[1] ?? 73, B = (k: number): Section => ({ w: w * k, d: d * k, ...(a ? { back: 3 } : {}) }), [z0, y0] = q.from, [z1, y1] = q.to, P = (t: number): P2 => [z0 + (z1 - z0) * t, y0 + (y1 - y0) * t], body = q.ink ?? ink("#eef1f1", "satin"), cap = q.cap ?? INK.matte, cage = q.cage ?? INK.raw;
  return [
    { name: "bottle", detail: 0.8, ends: ["flat", "round"], paint: [{ to: 0.735, ink: body }, { to: 0.9, ink: cap }, { to: 1, ink: body }], stops: along([P(0), P(0.03), P(0.34), P(0.4), P(0.46), P(0.68), P(0.74), P(0.8), P(0.88), P(0.905), P(1)], [B(0.93), B(1), B(1), B(0.93), B(1), B(1), B(0.88), B(0.8), B(0.7), B(0.32), B(0.28)]) },
    ...[[0.08, 0.13], [0.42, 0.5]].map(([p, r]): Tube => ({ name: "cage", detail: 0.7, ends: ["flat", "flat"], paint: cage, stops: along([P(p), P(r)], [B(1.06), B(1.06)]) })),
    ...(q.toward ? [{ name: "cage", detail: 0.7, ends: ["flat", "flat"], paint: cage, stops: along([0.02, 0.58].map((t): P2 => { const [z, y] = P(t), k = (d + CAGE) / 2; return [z + q.toward![0] * k, y + q.toward![1] * k]; }), [{ w: 24, d: CAGE + 5 }]) } satisfies Tube] : []),
  ];
}

/** Head unit on its mount in front of the bar. */
export function computer(s: Skin, z: number, y: number, level: number) { block(s, [0, y, z], [51, 14, 84], INK.matte, 8); if (level < 2) { const g = new THREE.PlaneGeometry(0.043, 0.066); s.add(g, ink("#9fc6c4", "satin"), new THREE.Matrix4().makeRotationX(-Math.PI / 2 + 0.14).setPosition(...mm(0, y + 7.8, z))); rod(s, [0, y - 14, z - 84], [0, y - 7, z - 20], 8, 8, INK.matte, 6, 1.5); } }

export interface Drivetrain { maker: Maker; /** Teeth of the chainrings, biggest first. One for a time trial bike. */ rings: number[]; /** Smallest sprocket first. */ cassette: number[]; /** Closed aero ring. */ solid?: boolean; crank?: Ink; rotor?: [number, number] }
export const CASSETTE = { shimano: [11, 12, 13, 14, 15, 16, 17, 19, 21, 24, 27, 30], sram: [10, 11, 12, 13, 14, 15, 16, 17, 19, 21, 24, 28, 33], campagnolo: [10, 11, 12, 13, 14, 15, 16, 17, 19, 21, 23, 26, 29] } satisfies Record<Maker, number[]>;
const LINE = -45;
/** Cranks and rings around the axle of the bottom bracket; they turn as one. */
export function crankset(d: Drivetrain): { tubes: Tube[]; more: (s: Skin, level: number) => void } {
  const m = d.maker, arm = d.crank ?? (m === "shimano" ? ink("#2b2d31", "anodized") : m === "sram" ? INK.carbon : INK.carbon), C = CRANK / MM, wide = { shimano: [36, 31, 25], sram: [29, 26, 24], campagnolo: [32, 28, 24] }[m];
  const lever = (x: number, w: number[]): Tube => ({ name: "arm", ends: ["round", "round"], side: [0, 0, 1], paint: arm, stops: along([[x * 62, 0, x * 14], [x * 63, 0, 0], [x * 67, 0, -x * C * 0.45], [x * 72, 0, -x * C], [x * 72, 0, -x * (C + 13)]].map(([a, , c]) => [a, 0, c] as P3), [{ w: w[0], d: 15 }, { w: w[0] + 2, d: 17 }, { w: w[1], d: 14 }, { w: w[2], d: 12 }, { w: w[2], d: 11 }]) });
  return { tubes: [lever(1, wide), lever(-1, wide)], more: (s, level) => {
    d.rings.forEach((t, k) => {
      const r = pitch(t), x = (LINE - 3 + k * 7.5) * MM, seg = level ? (level > 1 ? 16 : 30) : t * 2, tip = (u: number) => (level ? r : r + (Math.round(u * seg) % 2 ? 0.0016 : -0.0016)), band = m === "sram" ? (k ? 0.017 : r - pitch(d.rings[1] ?? d.rings[0] - 14) + 0.001) : level ? 0.013 : 0.0115, inner = d.solid ? 0.016 : r - band, face = m === "shimano" ? ink("#26282c", "anodized") : m === "sram" ? ink(k ? "#8f9499" : "#a5aaae", "metal") : ink("#2a2b2f", "anodized"), skin = d.solid ? INK.carbon : face;
      const P = (u: number, q: number, off: number) => { const a = u * Math.PI * 2; return V(x + off, Math.cos(a) * q, Math.sin(a) * q); };
      for (const o of [-1, 1]) s.sheet(seg, d.solid && !level ? 5 : 1, (u, v) => { const teeth = d.solid && !level ? Math.min(1, v / 0.8) * (r - 0.006 - inner) + inner + (v > 0.81 ? tip(u) - (r - 0.006) : 0) : v ? tip(u) : inner; return P(u, teeth, o * (d.solid ? 0.0035 * Math.sqrt(Math.max(0.05, 1 - Math.min(1, v / 0.85) ** 3)) : 0.0016)); }, d.solid ? (_, v) => (v > 0.81 && !level ? INK.steel : skin) : skin, () => V(o, 0, 0));
      if (!level) s.sheet(seg, 1, (u, v) => P(u, tip(u), (v - 0.5) * 0.0032), d.solid ? INK.steel : face, (p) => V(0, p.y, p.z)); if (!d.solid && level < 2) s.sheet(level ? 16 : 40, 1, (u, v) => P(u, inner, (v - 0.5) * 0.0032), face, (p) => V(0, -p.y, -p.z));
    });
    if (!d.solid && level < 2) { const r = m === "sram" ? pitch(d.rings[1] ?? 40) - 0.012 : pitch(d.rings[0]) - 0.007, n = m === "sram" ? 8 : 4, off = m === "sram" ? 0.2 : 0.62, i = m === "sram" ? INK.steel : arm; for (let k = 0; k < n; k++) { const a = off + (k / n) * Math.PI * 2, w0 = m === "sram" ? 0.016 : 0.034, w1 = m === "sram" ? 0.014 : 0.017; for (const o of [-1, 1]) s.sheet(level ? 1 : 4, 1, (u, v) => { const q = 0.012 + (r - 0.012) * u, w = (w0 + (w1 - w0) * u ** 0.6) * (v - 0.5); return V((LINE - (m === "sram" ? 5 : 9 - 4 * u)) * MM + o * 0.0022, Math.cos(a) * q - Math.sin(a) * w, Math.sin(a) * q + Math.cos(a) * w); }, i, () => V(o, 0, 0)); } }
    const hub = level > 1 ? 6 : level ? 10 : 24; s.turn([[-0.071, 0], [-0.071, 0.009], [-0.071, 0.009], [-0.069, 0.016], [-0.056, 0.019], [-0.042, 0.021], [-0.0415, 0.0145], [0.0415, 0.0145], [0.0415, 0.0145], [0.056, 0.017], [0.069, 0.016], [0.071, 0.009], [0.071, 0.009], [0.071, 0]], hub, INK.dark);
  } };
}
/** Chain, rear and front derailleur. `axle` is the middle of the rear wheel. */
export function gears(d: Drivetrain, axle: P2): { tubes: Tube[]; more: (s: Skin, level: number) => void } {
  const [z, y] = axle, m = d.maker, big = pitch(d.rings[0]) / MM, cog = pitch(d.cassette[Math.floor(d.cassette.length * 0.45)]) / MM, low = pitch(d.cassette.at(-1)!) / MM, g1: P2 = [z + 12, y - low - 22], g2: P2 = [z + 50, y - low - 88], J = 24, tilt = Math.asin((big - cog) / Math.hypot(z, y)), rise = Math.atan2(-y, -z), up = rise + tilt + Math.PI / 2, P: P2[] = [];
  const arc = (c: P2, r: number, a: number, b: number, n: number) => { for (let i = 0; i <= n; i++) { const t = a + ((b - a) * i) / n; P.push([c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r]); } };
  /* The lower run leaves the chainring where a straight line touches both it and the lower jockey wheel. */ const to = Math.atan2(g2[1], g2[0]), low0 = (to > 0 ? to - 2 * Math.PI : to) + Math.acos((big - J) / Math.hypot(...g2)); arc([0, 0], big, low0, up, 15); arc([z, y], cog, up, Math.PI + 0.3, 5); arc(g1, J, Math.PI / 2 - 0.9, -Math.PI * 0.42, 4); arc(g2, J, Math.PI * 0.78, low0 + 2 * Math.PI, 4);
  const chain: Tube = { name: "chain", detail: 0.45, side: [1, 0, 0], ends: ["open", "open"], paint: INK.chain, stops: along(P.concat([P[0]]).map(([a, b]) => [LINE - 2, a, b] as P3), [{ w: 6, d: 8, front: 5, back: 5 }]) }, body = m === "shimano" ? ink("#25272b", "satin") : m === "sram" ? ink("#1c1d20", "satin") : INK.carbon, bright = m === "sram" ? INK.steel : m === "shimano" ? INK.dark : INK.alloy;
  const cage: Tube = { name: "cage", ends: ["round", "round"], detail: 0.7, paint: m === "sram" ? INK.raw : INK.carbon, stops: along([[-58, g1[0] - 4, g1[1] + 8], [-58, (g1[0] + g2[0]) / 2 - 6, (g1[1] + g2[1]) / 2], [-58, g2[0] + 4, g2[1] - 8]], [{ w: 4, d: 36 }, { w: 4, d: 24 }, { w: 4, d: 34 }]) }, arm: Tube = { name: "mech", ends: ["round", "round"], detail: 0.8, paint: body, stops: along([[-72, z - 2, y - 16], [-82, z - 14, y - 34], [-76, z - 8, y - low - 12], [-64, g1[0], g1[1] + 2]], m === "sram" ? [{ w: 18, d: 24, front: 4, back: 4 }, { w: 26, d: 42, front: 5, back: 5 }, { w: 28, d: 38, front: 5, back: 5 }, { w: 14, d: 26 }] : [{ w: 16, d: 24 }, { w: 24, d: 32, front: 3, back: 3 }, { w: 26, d: 34, front: 3, back: 3 }, { w: 14, d: 26 }]) };
  return { tubes: [chain, cage, arm], more: (s, level) => {
    const T = (c: P2, r: number, i: Ink, x: number, w: number) => s.turn([[(x - w) * MM, 0], [(x - w) * MM, r * MM], [(x - w) * MM, r * MM], [(x + w) * MM, r * MM], [(x + w) * MM, r * MM], [(x + w) * MM, 0]], level > 1 ? 6 : level ? 10 : 20, i, V(...mm(0, c[1], c[0]))); T(g1, J - 3, INK.matte, -47, 2.2); T(g2, J - 3, INK.matte, -47, 2.2); if (level < 2) { T(g1, 7, bright, -61, 2); T(g2, 7, bright, -61, 2); T([z, y - 18], 9, bright, -80, 6); }
    if (m === "sram") block(s, [-84, y - 40, z - 34], [22, 40, 20], INK.black, 12);
    if (d.rings.length > 1) { block(s, [-48, big + 4, -26], [15, 11, 78], bright, 12); block(s, [-40, big + 22, -34], [30, 34, 30], body, 8); }
  } };
}
/** Brake caliper: a rounded body with its hose stub. `lean` in degrees. */
export function caliper(s: Skin, at: P3, lean: number, m: Maker, level: number) { const i = m === "sram" ? ink("#2a2c30", "anodized") : m === "shimano" ? ink("#1c1d21", "gloss") : INK.black; block(s, at, [26, 25, 56], i, lean); if (!level) { block(s, [at[0] + 5, at[1] + 2, at[2]], [28, 17, 38], m === "campagnolo" ? INK.alloy : INK.dark, lean); } }
export const pedal = (s: Skin, level: number) => { s.add(new THREE.BoxGeometry(0.058, 0.011, 0.06), INK.matte); if (level < 2) s.add(new THREE.CylinderGeometry(0.0055, 0.0055, 0.074, 8), INK.steel, new THREE.Matrix4().makeRotationZ(Math.PI / 2)); };
