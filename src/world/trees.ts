import { keep } from "./steps";
import * as THREE from "three";
import { rng } from "../sim/profiles";
import type { Heights } from "./ground";
import { Scatter, type Spot } from "./instances";
import { bark } from "./surfaces";

/** Columns of the texture atlas. */
const COLS = 8, LEAF = 0, FROND = 1, FAN = 2, NEEDLE = 3, BROAD = 4, BARK = 5, MOSS = 6, PALM = 7;
const U = (col: number, f: number) => (col + 0.012 + f * 0.976) / COLS;

function atlas(): THREE.CanvasTexture {
  const S = 512, c = document.createElement("canvas"); c.width = S * COLS; c.height = S;
  const g = c.getContext("2d")!, r = rng(21);
  const leaf = (x: number, y: number, a: number, l: number, w: number, col: string) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = col; g.beginPath(); g.ellipse(l / 2, 0, l / 2, w / 2, 0, 0, 7); g.fill(); g.restore(); };
  const sprigs = Array.from({ length: 34 }, () => { const a = r() * 7, d = Math.sqrt(r()) * S * 0.36; return [Math.cos(a) * d, Math.sin(a) * d] as const; });
  for (let i = 0; i < 1900; i++) {
    const q = sprigs[i % sprigs.length], a = Math.atan2(q[1], q[0]) + (r() - 0.5), d = 1, t = i / 1900, ox = q[0] + (r() + r() - 1) * S * 0.085, oy = q[1] + (r() + r() - 1) * S * 0.085, v = 34 + t * 60 + r() * 34;
    leaf(S / 2 + ox * d, S / 2 + oy * d, a + (r() - 0.5) * 2.2, 13 + r() * 11, 5 + r() * 4.5, `rgb(${v * 0.72 | 0},${v * 1.02 | 0},${v * 0.36 | 0})`);
  }
  g.lineCap = "round";
  for (let i = 0; i < 74; i++) for (const s of [-1, 1]) {
    const t = i / 74, y = S * (0.985 - t * 0.95), len = S * 0.47 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.92)) * (0.92 + r() * 0.12), v = 70 + r() * 55;
    g.strokeStyle = `rgb(${v * 0.78 | 0},${v * 1.05 | 0},${v * 0.42 | 0})`; g.lineWidth = 5.2 - t * 2;
    g.beginPath(); g.moveTo(S * 1.5, y); g.quadraticCurveTo(S * 1.5 + s * len * 0.6, y - len * 0.42, S * 1.5 + s * len, y - len * 0.30); g.stroke();
  }
  g.strokeStyle = "rgb(140,138,80)"; g.lineWidth = 8; g.beginPath(); g.moveTo(S * 1.5, S); g.lineTo(S * 1.5, S * 0.04); g.stroke();
  // Fan leaf of a cabbage or Washington palm: stiff rays from the stalk at the bottom.
  for (let i = 0; i < 46; i++) { const a = -Math.PI / 2 + (i / 45 - 0.5) * 4.2, l = S * (0.44 + r() * 0.05), v = 78 + r() * 48, x = S * 2.5, y = S * 0.56; g.fillStyle = `rgb(${v * 0.8 | 0},${v * 1.04 | 0},${v * 0.5 | 0})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a - 0.05) * l * 0.62, y + Math.sin(a - 0.05) * l * 0.62); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.lineTo(x + Math.cos(a + 0.05) * l * 0.62, y + Math.sin(a + 0.05) * l * 0.62); g.fill(); }
  g.strokeStyle = "rgb(128,136,72)"; g.lineWidth = 11; g.beginPath(); g.moveTo(S * 2.5, S); g.lineTo(S * 2.5, S * 0.56); g.stroke();
  // Pine needles: tufts of fine strokes.
  for (let k = 0; k < 46; k++) { const x = S * (3.14 + r() * 0.72), y = S * (0.14 + r() * 0.72); for (let i = 0; i < 40; i++) { const a = r() * 6.28, l = 34 + r() * 40, v = 46 + r() * 62; g.strokeStyle = `rgb(${v * 0.7 | 0},${v | 0},${v * 0.48 | 0})`; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } }
  // Broad glossy leaves, for mangroves and laurels.
  for (let i = 0; i < 620; i++) { const a = r() * 7, d = Math.pow(r(), 0.6) * S * 0.41, v = 40 + (i / 620) * 72 + r() * 34; leaf(S * 4.5 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, r() * 7, 30 + r() * 20, 14 + r() * 8, `rgb(${v * 0.62 | 0},${v * 1.02 | 0},${v * 0.34 | 0})`); }
  g.fillStyle = "rgb(118,104,88)"; g.fillRect(S * BARK, 0, S, S);
  for (let i = 0; i < 1500; i++) { const v = 70 + r() * 85; g.fillStyle = `rgba(${v},${v * 0.9},${v * 0.78},.5)`; g.fillRect(S * BARK + r() * S, r() * S, 3 + r() * 5, 10 + r() * 60); }
  if (bark.oak) g.drawImage(bark.oak, S * BARK, 0, S, S);
  if (bark.palm) g.drawImage(bark.palm, S * PALM, 0, S, S); else g.drawImage(c, S * BARK, 0, S, S, S * PALM, 0, S, S);
  // Spanish moss: grey-green threads that thin out towards the tips.
  for (let i = 0; i < 420; i++) { const x = S * (MOSS + 0.1 + r() * 0.8), l = S * (0.3 + r() * 0.66) * (1 - Math.abs(x / S - MOSS - 0.5) * 0.9), v = 96 + r() * 62; g.strokeStyle = `rgb(${v * 0.93 | 0},${v | 0},${v * 0.8 | 0})`; g.lineWidth = 2 + r() * 3; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - 0.5) * 40, l * 0.35, x + (r() - 0.5) * 50, l * 0.7, x + (r() - 0.5) * 34, l); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapT = THREE.RepeatWrapping;
  return t;
}

class Mesh3 {
  p: number[] = []; n: number[] = []; u: number[] = []; i: number[] = []; s: number[] = []; c: number[] = [];
  /** Bark to use, and how often it repeats along a limb of unit length. */ bark = BARK; rep = 2;
  /** Tint of what is added next. */ tint: [number, number, number] = [1, 1, 1];
  v(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, sway: number) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u, v); this.s.push(sway); this.c.push(...this.tint); return this.p.length / 3 - 1; }
  q(a: number, b: number, c: number, d: number) { this.i.push(a, b, c, c, b, d); }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute("sway", new THREE.Float32BufferAttribute(this.s, 1)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g; }
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
function limb(m: Mesh3, a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, sides: number) {
  const d = b.clone().sub(a).normalize(), s = (Math.abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).cross(d).normalize(), t = d.clone().cross(s), L = a.distanceTo(b);
  const ring = [0, 1].map((k) => Array.from({ length: sides + 1 }, (_, i) => { const q = (i / sides) * Math.PI * 2, n = s.clone().multiplyScalar(Math.cos(q)).addScaledVector(t, Math.sin(q)); return m.v((k ? b : a).clone().addScaledVector(n, k ? rb : ra), n, U(m.bark, i / sides), k * L * m.rep, 0); }));
  for (let i = 0; i < sides; i++) m.q(ring[0][i], ring[0][i + 1], ring[1][i], ring[1][i + 1]);
}
/** Leaf cards spread over a squashed ball. Their normals point outwards, so the crown shades as a whole. */
function crown(m: Mesh3, r: () => number, c: THREE.Vector3, rx: number, ry: number, cards: number, size: number, col: number, low = 1.35) {
  for (let i = 0; i < cards; i++) {
    const a = i * 2.39996, y = 1 - ((i + 0.5) / cards) * low, rr = Math.sqrt(Math.max(0, 1 - y * y)), k = 0.72 + r() * 0.28;
    const o = V(c.x + Math.cos(a) * rr * k * rx, c.y + y * ry * k, c.z + Math.sin(a) * rr * k * rx), n = o.clone().sub(c).setY((o.y - c.y) * 1.8 + 0.12).normalize();
    const f = V(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.5).add(n).normalize(), x = V(0, 1, 0).cross(f).normalize(), z = f.clone().cross(x), w = size * (0.8 + r() * 0.5);
    const q = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([s, t]) => m.v(o.clone().addScaledVector(x, s * w).addScaledVector(z, t * w), n, U(col, s > 0 ? 1 : 0), t > 0 ? 0.98 : 0.02, 0.4 + rr * 0.6));
    m.q(q[0], q[1], q[2], q[3]);
  }
}
/** Live oak, unit crown radius: a thick short trunk, long low limbs, and a wide crown built from separate heads of leaves. */
function oak(cards: number, size: number, detail: boolean, moss = 0): THREE.BufferGeometry {
  const m = new Mesh3(), r = rng(4), arms = 7;
  limb(m, V(0, -0.1, 0), V(0.02, 0.42, 0), 0.105, 0.078, detail ? 9 : 4);
  if (detail) limb(m, V(0, -0.1, 0), V(0, 0.05, 0), 0.15, 0.1, 9);
  const heads: [number, number, number, number][] = [[0, 1.2, 0, 0.55]];
  for (let i = 0; i < arms; i++) {
    const a = i * (6.283 / arms) + (r() - 0.5) * 0.5, d = 0.52 + r() * 0.16, y = 0.82 + r() * 0.3, k = V(Math.cos(a) * d * 0.5, 0.62 + r() * 0.12, Math.sin(a) * d * 0.5), e = V(Math.cos(a) * d, y, Math.sin(a) * d);
    if (detail) { limb(m, V(0.02, 0.38, 0), k, 0.055, 0.036, 6); limb(m, k, e, 0.036, 0.012, 5); limb(m, k, V(Math.cos(a + 0.6) * d * 0.95, y + 0.12, Math.sin(a + 0.6) * d * 0.95), 0.022, 0.008, 4); }
    heads.push([e.x, y + 0.04, e.z, 0.38 + r() * 0.1]);
  }
  for (const [x, y, z, k] of heads) crown(m, r, V(x, y, z), k, k * 0.62, Math.round(cards / heads.length), size, LEAF, 1.55);
  for (let i = 0; i < moss; i++) {
    const a = i * 2.39996, d = 0.35 + 0.6 * Math.sqrt((i + 0.5) / moss), y = 0.98 - d * 0.22 + r() * 0.12, l = 0.26 + r() * 0.24, w = 0.09 + r() * 0.07, b = a + r() * 3, n = V(Math.cos(a) * 0.8, 0.5, Math.sin(a) * 0.8).normalize(), o = V(Math.cos(a) * d, y, Math.sin(a) * d), x = V(Math.cos(b), 0, Math.sin(b)).multiplyScalar(w);
    const q = [m.v(o.clone().sub(x).setY(y - l), n, U(MOSS, 0), 0.02, 0.8), m.v(o.clone().add(x).setY(y - l), n, U(MOSS, 1), 0.02, 0.8), m.v(o.clone().sub(x), n, U(MOSS, 0), 0.98, 0.3), m.v(o.clone().add(x), n, U(MOSS, 1), 0.98, 0.3)]; m.q(q[0], q[1], q[2], q[3]);
  }
  return m.build();
}
/** Laurel oak or ficus, unit crown radius: an upright, fuller head on a clear trunk. */
function leafy(cards: number, size: number, detail: boolean) {
  const m = new Mesh3(), r = rng(14); limb(m, V(0, -0.1, 0), V(0, 0.95, 0), 0.075, 0.05, detail ? 7 : 4);
  if (detail) for (let i = 0; i < 5; i++) { const a = i * 1.26 + r(); limb(m, V(0, 0.75, 0), V(Math.cos(a) * 0.5, 1.4 + r() * 0.4, Math.sin(a) * 0.5), 0.035, 0.012, 4); }
  crown(m, r, V(0, 1.45, 0), 0.92, 0.95, Math.round(cards * 0.75), size, LEAF, 1.7); crown(m, r, V(0.12, 1.75, 0.1), 0.62, 0.72, Math.round(cards * 0.25), size, LEAF, 1.2); return m.build();
}
/** Crape myrtle, unit crown radius: several smooth pale stems and pink heads of flower. */
function crape(detail: boolean) {
  const m = new Mesh3(), r = rng(23); m.tint = [1.5, 1.35, 1.2]; for (let i = 0; i < (detail ? 5 : 2); i++) { const a = i * 1.257; limb(m, V(Math.cos(a) * 0.06, -0.05, Math.sin(a) * 0.06), V(Math.cos(a) * 0.4, 1.05, Math.sin(a) * 0.4), 0.03, 0.012, detail ? 5 : 3); }
  m.tint = [1.1, 1.1, 0.95]; crown(m, r, V(0, 1.25, 0), 0.85, 0.62, detail ? 54 : 12, detail ? 0.26 : 0.5, LEAF, 1.6); m.tint = [3.4, 1.05, 2.9]; crown(m, r, V(0, 1.42, 0), 0.86, 0.6, detail ? 20 : 4, detail ? 0.15 : 0.3, LEAF, 1); return m.build();
}
/** Red mangrove, unit crown radius: dense glossy leaves almost to the water, standing on arched roots. */
function mangrove(cards: number, size: number, roots: number) {
  const m = new Mesh3(), r = rng(31);
  m.tint = [0.75, 0.62, 0.55]; for (let i = 0; i < roots; i++) { const a = i * 2.4, d = 0.35 + r() * 0.4, k = V(Math.cos(a) * d * 0.55, 0.36, Math.sin(a) * d * 0.55); limb(m, V(0, 0.62, 0), k, 0.024, 0.02, 4); limb(m, k, V(Math.cos(a) * d, -0.12, Math.sin(a) * d), 0.02, 0.014, 4); }
  for (let i = 0; i < roots; i++) { const a = i * 2.4 + 1.1, x = Math.cos(a) * (0.5 + r() * 0.35), z = Math.sin(a) * (0.5 + r() * 0.35); limb(m, V(x * 0.7, 0.55, z * 0.7), V(x, 0.2, z), 0.013, 0.012, 3); limb(m, V(x, 0.2, z), V(x * 1.12, -0.12, z * 1.12), 0.012, 0.008, 3); }
  m.tint = [1.12, 0.86, 0.95]; const lumps: [number, number, number, number][] = [[0, 0.95, 0, 0.66], [0.55, 0.68, 0.2, 0.46], [-0.45, 0.72, 0.42, 0.5], [-0.1, 0.66, -0.6, 0.46]]; for (const [x, y, z, k] of lumps) crown(m, r, V(x, y, z), k, k * 0.72, Math.round(cards / 4), size * 0.85, BROAD, 1.7); return m.build();
}
/** Undergrowth, unit radius: a heap of leaves from the ground up, as at the edge of a wood. */
function thicket(cards: number, size: number) {
  const m = new Mesh3(), r = rng(41), lumps: [number, number, number, number][] = [[0, 0.72, 0, 0.74], [0.5, 0.42, 0.25, 0.56], [-0.42, 0.5, 0.45, 0.6], [-0.15, 0.38, -0.58, 0.56]];
  m.tint = [1.12, 1.08, 0.9]; for (const [x, y, z, k] of lumps) crown(m, r, V(x, y, z), k, k * 0.95, Math.round(cards / 4), size, LEAF, 1.75); return m.build();
}
/** A piece of forest seen from far off, unit radius and height: several crowns grown together, leaves down to the ground at the rim, dark between the stems. */
function wood(cards: number, size: number, col = LEAF) {
  const m = new Mesh3(), r = rng(53), heads = 7;
  for (let i = 0; i < heads; i++) {
    const a = i * 1.047 + r() * 0.5, d = i ? 0.56 + r() * 0.12 : 0, k = i ? 0.42 + r() * 0.1 : 0.5, y = i ? 0.56 + r() * 0.16 : 0.74, v = 0.86 + r() * 0.3; m.tint = [v * 1.02, v, v * 0.95];
    crown(m, r, V(Math.cos(a) * d, y, Math.sin(a) * d), k, 0.26, Math.round((cards * 0.7) / heads), size, col, 1.6);
  }
  const low = Math.round(cards * 0.3); for (let i = 0; i < low; i++) {
    const a = (i / low) * 6.283 + r() * 0.3, d = 0.74 + r() * 0.2, c = V(Math.cos(a) * d, 0.16 + r() * 0.2, Math.sin(a) * d), n = V(Math.cos(a), 0.35, Math.sin(a)).normalize(), x = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(size * 1.15), y = V(0, size * 0.75, 0), v = 0.62 + r() * 0.24; m.tint = [v, v, v * 0.95];
    const q = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([s, t]) => m.v(c.clone().addScaledVector(x, s).addScaledVector(y, t), n, U(col, s > 0 ? 1 : 0), t > 0 ? 0.98 : 0.02, 0.3)); m.q(q[0], q[1], q[2], q[3]);
  }
  return m.build();
}
/** The same for slash pines: bare stems with tufts on top, over a low belt of bushes. */
function pinewood(tufts: number, size: number, stems: number) {
  const m = new Mesh3(), r = rng(59);
  for (let i = 0; i < stems; i++) {
    const a = i * 2.39996, d = 0.88 * Math.sqrt((i + 0.4) / stems), x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.82 + r() * 0.18, v = 0.85 + r() * 0.3; m.tint = [1.1, 0.82, 0.7]; limb(m, V(x, 0, z), V(x, h * 0.94, z), 0.022, 0.012, 3);
    m.tint = [v, v, v]; for (let k = 0; k < tufts; k++) { const t = k / tufts, b = k * 2.4 + i, l = 0.2 * (1 - t * 0.7); crown(m, r, V(x + Math.cos(b) * l, h * (0.6 + t * 0.38), z + Math.sin(b) * l), 0.13, 0.045, 2, size, NEEDLE, 1.8); }
  }
  for (let i = 0; i < 9; i++) { const a = i * 0.698 + r() * 0.3, c = V(Math.cos(a) * 0.8, 0.07, Math.sin(a) * 0.8), n = V(Math.cos(a), 0.5, Math.sin(a)).normalize(), x = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.34), y = V(0, 0.085, 0); m.tint = [0.8, 0.8, 0.7]; const q = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([s, t]) => m.v(c.clone().addScaledVector(x, s).addScaledVector(y, t), n, U(LEAF, s > 0 ? 1 : 0), t > 0 ? 0.98 : 0.02, 0.2)); m.q(q[0], q[1], q[2], q[3]); }
  return m.build();
}
/** Slash pine of unit height: a long bare trunk with open tufts towards the top. */
function pine(tufts: number, size: number, detail: boolean) {
  const m = new Mesh3(), r = rng(17); m.rep = 7; m.tint = [1.1, 0.82, 0.7]; limb(m, V(0, -0.03, 0), V(0.015, 0.94, 0), 0.016, 0.007, detail ? 7 : 4);
  for (let i = 0; i < tufts; i++) {
    const t = i / tufts, y = 0.55 + t * 0.42, a = i * 2.4, l = 0.2 * (1 - t * 0.75) * (0.7 + r() * 0.5), e = V(Math.cos(a) * l, y + 0.05, Math.sin(a) * l);
    if (detail) { m.tint = [1, 0.8, 0.7]; limb(m, V(0.01, y - 0.02, 0), e, 0.005, 0.002, 3); } m.tint = [1, 1, 1]; crown(m, r, e, 0.07, 0.045, detail ? 5 : 2, size, NEEDLE, 1.8);
  }
  return m.build();
}
/** Norfolk Island pine of unit height: level tiers, each smaller than the one below. */
function norfolk(tiers: number, arms: number) {
  const m = new Mesh3(); limb(m, V(0, -0.03, 0), V(0, 0.98, 0), 0.015, 0.003, 5);
  for (let k = 0; k < tiers; k++) { const t = k / tiers, y = 0.12 + t * 0.86, l = 0.21 * (1 - t) + 0.02; for (let i = 0; i < arms; i++) { const a = (i / arms) * 6.283 + k * 0.5, d = V(Math.cos(a), 0, Math.sin(a)), w = V(-d.z, 0, d.x).multiplyScalar(l * 0.42), n = V(d.x * 0.4, 0.9, d.z * 0.4), p = V(0, y, 0), e = d.clone().multiplyScalar(l).add(V(0, y + l * 0.12, 0)); const v = [m.v(p.clone().sub(w), n, U(NEEDLE, 0.15), 0.12, 0), m.v(p.clone().add(w), n, U(NEEDLE, 0.85), 0.12, 0), m.v(e.clone().sub(w), n, U(NEEDLE, 0.15), 0.88, 0.5), m.v(e.clone().add(w), n, U(NEEDLE, 0.85), 0.88, 0.5)]; m.q(v[0], v[1], v[2], v[3]); } }
  return m.build();
}
/** Fan-leaved palm of unit height. `ball` is the size of the head; a skirt of dead leaves hangs under it on Washington palms. */
function fanPalm(leaves: number, ball: number, thick: number, sides: number, skirt: number) {
  const m = new Mesh3(), r = rng(9), top = V(0.01, 1, 0); m.bark = PALM; m.rep = 7; m.tint = [1.05, 1, 0.95]; limb(m, V(0, -0.03, 0), V(0.006, 0.5, 0), thick * 1.15, thick, sides); limb(m, V(0.006, 0.5, 0), top, thick, thick * 0.9, sides);
  const leaf = (a: number, e: number, l: number, w: number) => { const d = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), s = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(w), b = top.clone().addScaledVector(d, l * 0.12), t = top.clone().addScaledVector(d, l).add(V(0, -l * 0.18, 0)), n = d.clone().setY(d.y + 0.5).normalize(), v = [m.v(b.clone().sub(s), n, U(FAN, 0), 0.02, 0.2), m.v(b.clone().add(s), n, U(FAN, 1), 0.02, 0.2), m.v(t.clone().sub(s), n, U(FAN, 0), 0.98, 0.8), m.v(t.clone().add(s), n, U(FAN, 1), 0.98, 0.8)]; m.q(v[0], v[1], v[2], v[3]); };
  m.tint = [1, 1, 1]; for (let i = 0; i < leaves; i++) { const k = i / leaves; leaf(i * 2.39996, 1.35 - k * 2.0 + r() * 0.15, ball * (0.85 + r() * 0.25), ball * 0.52); }
  m.tint = [1.3, 1, 0.8]; for (let i = 0; i < skirt; i++) leaf(i * 2.4 + r(), -1.05 - r() * 0.35, ball * (0.8 + r() * 0.5), ball * 0.34);
  return m.build();
}
/** Saw palmetto, unit radius: fans straight out of the ground. */
function palmetto(leaves: number) {
  const m = new Mesh3(), r = rng(5);
  for (let i = 0; i < leaves; i++) { const a = i * 2.4, o = V(Math.cos(a) * r() * 0.5, 0, Math.sin(a) * r() * 0.5), e = 0.45 + r() * 0.8, d = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), s = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.34), t = o.clone().addScaledVector(d, 0.9 + r() * 0.3), n = V(d.x * 0.5, 0.8, d.z * 0.5), v = [m.v(o.clone().sub(s), n, U(FAN, 0), 0.02, 0.1), m.v(o.clone().add(s), n, U(FAN, 1), 0.02, 0.1), m.v(t.clone().sub(s), n, U(FAN, 0), 0.98, 0.6), m.v(t.clone().add(s), n, U(FAN, 1), 0.98, 0.6)]; m.q(v[0], v[1], v[2], v[3]); }
  return m.build();
}
/** Bare grey snag of unit height, left standing by salt water. */
function snag(detail: boolean) {
  const m = new Mesh3(), r = rng(6); m.tint = [1.5, 1.5, 1.5]; limb(m, V(0, -0.03, 0), V(0.03, 0.95, 0.01), 0.022, 0.006, detail ? 6 : 3);
  for (let i = 0; i < (detail ? 11 : 6); i++) { const y = 0.35 + i * 0.05, a = i * 2.3, l = 0.3 * (1.1 - y) + 0.06, e = V(Math.cos(a) * l, y + l * 0.7, Math.sin(a) * l); limb(m, V(0.02 * y, y, 0), e, 0.009, 0.004, 3); if (detail) limb(m, e, e.clone().add(V(Math.cos(a + 0.8) * 0.08, 0.05 + r() * 0.06, Math.sin(a + 0.8) * 0.08)), 0.004, 0.002, 3); }
  return m.build();
}
/** Palm of unit height; `crown` is frond length relative to the height, `droop` how far they hang. */
function palm(fronds: number, crown: number, droop: number, thick: number, seg: number, skirt: boolean, shaft = 0, bend = 0.02, trunk: [number, number, number] = [1, 1, 1], wide = 0.34): THREE.BufferGeometry {
  const m = new Mesh3(), r = rng(8); m.bark = PALM; m.rep = 7; m.tint = trunk;
  for (let i = 0; i < (seg > 2 ? 4 : 1); i++) { const k = seg > 2 ? 4 : 1, p = (t: number) => V(bend * t * t, t, 0); limb(m, p(i / k).setY(i ? i / k : -0.03), p((i + 1) / k), thick * (1.15 - 0.35 * (i / k)), thick * (1.15 - 0.35 * ((i + 1) / k)), seg > 2 ? 8 : 4); }
  const top = V(bend, 1, 0); if (shaft) { m.tint = [0.62, 1.05, 0.42]; limb(m, V(bend, 1 - shaft, 0), V(bend, 1.01, 0), thick * 0.95, thick * 0.55, 6); } m.tint = [1, 1, 1];   // smooth green crownshaft
  const frond = (a: number, lift: number, len: number, dr: number, dead: boolean) => {
    const dir = V(Math.cos(a), 0, Math.sin(a)), side = V(-dir.z, 0, dir.x), W = len * (dead ? 0.2 : wide), row: number[][] = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, c = top.clone().addScaledVector(dir, len * t * (1 - 0.18 * t)).add(V(0, len * (lift * t - dr * t * t), 0)), n = V(dir.x * 0.45, 0.85, dir.z * 0.45).normalize(), v = 0.01 + t * 0.97;
      row.push([m.v(c.clone().addScaledVector(side, -W).add(V(0, -W * 0.38, 0)), n, U(FROND, 0), v, t), m.v(c, n, U(FROND, 0.5), v, t), m.v(c.clone().addScaledVector(side, W).add(V(0, -W * 0.38, 0)), n, U(FROND, 1), v, t)]);
      if (i) { const p = row[i - 1], q = row[i]; m.q(p[0], p[1], q[0], q[1]); m.q(p[1], p[2], q[1], q[2]); }
    }
  };
  for (let i = 0; i < fronds; i++) { const k = i / fronds; frond(i * 2.39996 + r() * 0.3, 1.15 - k * 1.35, crown * (0.85 + r() * 0.25), droop * (0.75 + k * 0.6), false); }
  if (skirt) for (let i = 0; i < 9; i++) frond(i * 0.7 + r(), -0.9, crown * 0.6, 0.55, true);
  return m.build();
}

/** Height range in metres of the kinds whose size does not come from the aerial photo. */
const HEIGHT: Record<number, [number, number]> = { 1: [6, 11], 2: [13, 21], 3: [11, 19], 4: [6.5, 10], 5: [13, 21], 8: [9, 20], 9: [4.5, 10], 11: [5, 11], 14: [7, 12] };
/** Clumps that stand for a whole group of crowns: height range in metres. Their radius is in the data. */
const CLUMP: Record<number, [number, number]> = { 16: [9.5, 14], 17: [14, 19], 18: [4.5, 7] };
export const KINDS = 19;
/** Added to the kind of trees that stand well back from the road: they cast no shadow and get their simple shape sooner. */
export const BACK = 32;

/** The shapes and the picture of leaves are the same on every course. */
const shape = keep<THREE.BufferGeometry>(); let leaves: THREE.CanvasTexture | null = null;

/** `shade`: how far off, before scaling the distances below, shadows still fall. */
export function* buildTrees(raw: Int16Array, hts: Heights, shade: number) {
  const map = (leaves ??= atlas()), time = { value: 0 }, kinds: Spot[][] = Array.from({ length: BACK + KINDS }, () => []);
  yield;
  for (let i = 0; i < raw.length; i += 4) {
    if (i % 2000 === 0) yield; const x = raw[i] * hts.course.d.treeUnit, z = raw[i + 1] * hts.course.d.treeUnit, size = raw[i + 2] / 10, tag = raw[i + 3], k = tag % BACK, r = rng(i + 1), y = hts.at(x, z) - 0.05;
    const v = 0.78 + r() * 0.44, w = r(), color = new THREE.Color(v * (0.88 + w * 0.3), v, v * (0.82 + r() * 0.2)), H = HEIGHT[k], G = CLUMP[k];
    const h = G ? G[0] + r() * (G[1] - G[0]) : H ? H[0] + r() * r() * 0.4 * (H[1] - H[0]) + r() * 0.6 * (H[1] - H[0]) : k === 7 ? size * (1.0 + r() * 0.45) : k === 10 ? 0.8 + r() * 0.7 : size * (0.9 + r() * 0.35);
    kinds[tag].push({ x, y, z, rot: r() * 6.28, sx: H ? h * (0.9 + r() * 0.2) : k === 10 ? h * 1.3 : size * (k === 7 ? 0.85 : 1), sy: h, color, seed: r() });
  }
  const mat = new THREE.MeshStandardMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: 0.72, alphaToCoverage: false });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float sway; attribute vec2 aInst; uniform float uTime;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat ph = uTime*1.7 + aInst.x*40.; transformed += sway*sway*vec3(sin(ph+position.y*3.), .5*sin(ph*1.3+position.x*5.), cos(ph*.8+position.z*4.))*.013;");
    // Keep the outward normal on both faces of a leaf card, and let some sun through the leaves.
    s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularColor *= .3; material.specularColorBlended *= .3; material.specularF90 *= .2;")   // leaves barely shine at a glancing angle
      .replace("#include <opaque_fragment>", `if (vMapUv.x < ${(BARK / COLS).toFixed(4)}) outgoingLight += diffuseColor.rgb*vec3(.20,.24,.06);
#include <opaque_fragment>`);
  };
  const g = new THREE.Group();
  const set = (k: number, near: () => THREE.BufferGeometry, far: () => THREE.BufferGeometry, dNear: number, dFar: number, maxNear: number, maxFar: number, shadow = true) => [k, k + BACK].filter((q) => kinds[q].length).map((q) => { const back = q >= BACK, s = new Scatter(kinds[q], shape(`near${k}`, near), shape(`far${k}`, far), mat, back ? dNear * 0.65 : dNear, back ? dFar * 0.65 : dFar, { shadow: shadow && !back, maxNear, maxFar }); if (s.far && s.dNear > shade) s.far.receiveShadow = false; s.mirrored = !back; return s; });
  const sets: Scatter[] = [];
  for (const some of [
    () => set(0, () => oak(208, 0.185, true), () => oak(32, 0.4, false), 85, 900, 420, 2600),
    () => set(1, () => palm(20, 0.36, 0.95, 0.022, 4, false, 0, 0.09), () => palm(9, 0.36, 0.95, 0.022, 2, false, 0, 0.09), 85, 800, 160, 900),
    () => set(2, () => fanPalm(34, 0.1, 0.0125, 8, 12), () => fanPalm(12, 0.105, 0.0125, 4, 4), 110, 1100, 140, 700),
    () => set(3, () => palm(17, 0.24, 0.75, 0.0165, 4, false, 0.12, 0, [1.45, 1.5, 1.6]), () => palm(9, 0.24, 0.75, 0.0165, 2, false, 0.12, 0, [1.45, 1.5, 1.6]), 100, 900, 140, 500),
    () => set(4, () => palm(40, 0.5, 0.8, 0.05, 4, true, 0, 0, [0.85, 0.75, 0.65]), () => palm(14, 0.52, 0.8, 0.05, 2, false, 0, 0, [0.85, 0.75, 0.65]), 90, 800, 120, 400),
    () => set(5, () => pine(26, 0.062, true), () => pine(16, 0.095, false), 80, 900, 160, 900),
    () => set(6, () => mangrove(150, 0.2, 9), () => mangrove(20, 0.52, 0), 60, 900, 260, 2000),
    () => set(7, () => leafy(100, 0.32, true), () => leafy(20, 0.58, false), 85, 900, 260, 1600),
    () => set(8, () => norfolk(15, 7), () => norfolk(9, 4), 80, 900, 80, 300),
    () => set(9, () => fanPalm(32, 0.24, 0.026, 7, 3), () => fanPalm(13, 0.25, 0.026, 4, 0), 80, 800, 260, 1500),
    () => set(10, () => palmetto(17), () => palmetto(7), 45, 260, 160, 400),
    () => set(12, () => oak(200, 0.185, true, 46), () => oak(32, 0.4, false, 9), 95, 900, 420, 2600),
    () => set(13, () => thicket(64, 0.36), () => thicket(12, 0.66), 50, 300, 520, 1800),
    () => set(14, () => palm(22, 0.33, 1.15, 0.016, 4, false, 0.07, 0.02, [1.35, 1.35, 1.35], 0.2), () => palm(12, 0.33, 1.15, 0.016, 2, false, 0.07, 0.02, [1.35, 1.35, 1.35], 0.22), 90, 800, 260, 1200),
    () => set(15, () => crape(true), () => crape(false), 60, 500, 120, 500),
    () => set(16, () => wood(96, 0.27), () => wood(34, 0.42), 130, 900, 300, 2400, false),
    () => set(17, () => pinewood(6, 0.13, 7), () => pinewood(4, 0.17, 5), 150, 900, 160, 700, false),
    () => set(18, () => wood(80, 0.27, BROAD), () => wood(28, 0.44, BROAD), 150, 900, 200, 1200, false),
    () => set(11, () => snag(true), () => snag(false), 90, 700, 60, 120),
  ]) { sets.push(...some()); yield; }
  sets.forEach((s) => s.addTo(g));
  return { group: g, /** What the water reflects: the woods behind are left out, as the ripples hide them. */ mirrored: sets.filter((s) => s.mirrored).flatMap((s) => s.meshes), tick(t: number, cam: THREE.Vector3, dx: number, dz: number, k: number) { time.value = t; for (const s of sets) s.update(cam, dx, dz, k); } };
}
