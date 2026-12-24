import * as THREE from "three";
import { tube } from "./bikes3d";
import { HEAD } from "./furniture";
import { at, Shape } from "./instances";
import type { Kit } from "./kits";
import { fitLogo, sponsorArt } from "./logos";
import { BUS, TRUCK } from "./paddock";
import { paint } from "./patterns";
import { emblem } from "./rider";
import { contrast, teamInfo, type TitleSponsor, lines } from "./teams";

// Local axes: +z is the nose, +y up, -x the door side, where the riders sit. The origin is on the ground under the middle.
interface Body { w: number; y0: number; h: number; back: number; front: number; /** Corner radii in plan, and of the roof edge. */ rf: number; rb: number; top: number; /** How far the windscreen leans back, and how much the front bulges. */ rake: number; bow: number }
const COACH: Body = { w: BUS.wide / 2, y0: 0.3, h: 3.6, back: -BUS.long / 2, front: BUS.long / 2, rf: 0.34, rb: 0.16, top: 0.3, rake: 0.5, bow: 0.16 };
const L = TRUCK.long, CAB: Body = { w: 1.12, y0: 0.42, h: 2.95, back: L / 2 - 2.05, front: L / 2, rf: 0.24, rb: 0.06, top: 0.2, rake: 0.3, bow: 0.1 }, BOX: Body = { w: TRUCK.wide / 2, y0: 0.98, h: 3.6, back: -L / 2, front: L / 2 - 2.15, rf: 0.04, rb: 0.04, top: 0.05, rake: 0, bow: 0 };
export const BUS_AXLES = [3.72, -2.35, -3.7], TRUCK_AXLES = [2.5, -1.95], TYRE = 0.5, TRUCK_TYRE = 0.44;

/** Pieces of the paint sheet in metres: x, y, width, height. One square sheet holds everything a team has parked. */
const SHEET = 13.25, side = (b: Body) => b.front - b.back, tall = (b: Body) => b.h - b.top - b.y0 + (b.top * Math.PI) / 2;
type Box = [number, number, number, number];
const TH = tall(COACH), R3 = 2 * (TH + 0.05), R4 = R3 + TH + 0.05, face = (b: Body, x: number, y: number, w = 2 * b.w): Box => [x, y, w, tall(b)];
const PART = { right: [0, 0, side(COACH), TH] as Box, left: [0, TH + 0.05, side(COACH), TH] as Box, front: face(COACH, 0, R3), rear: face(COACH, 2.6, R3), cabR: face(CAB, 5.2, R3, side(CAB)), cabL: face(CAB, 7.3, R3, side(CAB)), cabF: face(CAB, 9.4, R3), plain: [11.8, R3, 0.8, 0.8] as Box, boxR: [0, R4, side(BOX), tall(BOX)] as Box, boxL: [5.1, R4, side(BOX), tall(BOX)] as Box, boxB: face(BOX, 10.2, R4) };

/** A vehicle body as one smooth skin: a rounded outline stacked from the skirt to the roof. `uv` names the piece of paint for each side: door side, front, other side, back. */
function shell(b: Body, uv: [Box, Box, Box, Box]): THREE.BufferGeometry {
  const { w, y0, h, top } = b, q = Math.PI / 4, N = 5, plan: { f: number; t: number; p(i: number, y: number): [number, number] }[] = [];
  const lean = (y: number) => b.rake * Math.max(0, (y - y0 - 0.85) / (h - y0 - 0.85)) ** 1.5;
  const corner = (sx: number, sz: number, a: number) => (i: number, y: number): [number, number] => { const r = Math.max(0.015, (sz > 0 ? b.rf : b.rb) - i * 0.5), W = w - i, x = sx * (W - r) + Math.cos(a) * r, z = sz > 0 ? b.front - i - lean(y) - r + Math.sin(a) * r - b.bow * (x / w) ** 2 : b.back + i + r + Math.sin(a) * r; return [x, z]; };
  // Going round from the back of the door side: door side, front, other side, back.
  const ends: [number, number, number][][] = [[[-1, -1, -3 * q], [-1, 1, 3 * q]], [[-1, 1, 3 * q], [1, 1, q]], [[1, 1, q], [1, -1, -q]], [[1, -1, -q], [-1, -1, -3 * q]]];
  ends.forEach(([A, B], f) => {
    const mid = [Math.PI, Math.PI / 2, 0, -Math.PI / 2][f], from = f === 0 ? -Math.PI : mid, list: ((i: number, y: number) => [number, number])[] = []; let a0 = A[2], a1 = f === 0 ? -Math.PI : mid; if (f === 3) a1 = -Math.PI / 2;
    for (let k = 0; k <= N; k++) list.push(corner(A[0], A[1], a0 + ((a1 - a0) * k) / N));
    const p = corner(A[0], A[1], from), r = corner(B[0], B[1], mid), M = f % 2 ? 9 : 16; for (let k = 1; k < M; k++) list.push((i, y) => { const c = p(i, y), d = r(i, y), t = k / M, x = c[0] + (d[0] - c[0]) * t; return [x, f === 1 ? b.front - i - lean(y) - b.bow * (x / w) ** 2 : c[1] + (d[1] - c[1]) * t]; });
    a0 = mid; a1 = B[2]; if (f === 3) { a0 = -Math.PI / 2; a1 = -3 * q; } for (let k = 0; k <= N; k++) list.push(corner(B[0], B[1], a0 + ((a1 - a0) * k) / N));
    let s = 0; const flat = list.map((g) => g(0, y0)), run = flat.map((c, k) => (s += k ? Math.hypot(c[0] - flat[k - 1][0], c[1] - flat[k - 1][1]) : 0)); list.forEach((g, k) => plan.push({ f, t: run[k] / s, p: g }));
  });
  const rows: [number, number, number][] = [[y0, 0.04, 0], [y0 + 0.05, 0.004, 0.05]], flat = h - top; for (let k = 1; k <= 14; k++) rows.push([y0 + 0.05 + ((flat - y0 - 0.05) * k) / 14, 0, 0.05 + ((flat - y0 - 0.05) * k) / 14]);
  for (let k = 1; k <= 6; k++) { const a = (k / 6) * Math.PI * 0.5; rows.push([flat + top * Math.sin(a), top * (1 - Math.cos(a)), flat - y0 + a * top]); }
  const pos: number[] = [], tex: number[] = [], idx: number[] = [], n = plan.length, all = tall(b);
  for (const [y, i, v] of rows) for (const c of plan) { const [x, z] = c.p(i, y), [X, Y, W, H] = uv[c.f]; pos.push(x, y, z); tex.push((X + 0.01 + c.t * (W - 0.02)) / SHEET, 1 - (Y + H * (1 - Math.min(0.997, Math.max(0.003, v / all)))) / SHEET); }
  for (let r = 0; r + 1 < rows.length; r++) for (let k = 0; k + 1 < n; k++) { if (plan[k].f !== plan[k + 1].f) continue; const a = r * n + k, u = a + n; idx.push(a, a + 1, u, a + 1, u + 1, u); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  // The four sides share their edges, so light must run round the corners without a seam.
  const nor = g.attributes.normal as THREE.BufferAttribute, same = new Map<string, number[]>(); for (let i = 0; i < nor.count; i++) { const k = [0, 1, 2].map((a) => Math.round(pos[i * 3 + a] * 2000)).join(); (same.get(k) ?? same.set(k, []).get(k)!).push(i); }
  for (const l of same.values()) if (l.length > 1) { const v = new THREE.Vector3(); for (const i of l) v.add(new THREE.Vector3().fromBufferAttribute(nor, i)); v.normalize(); for (const i of l) nor.setXYZ(i, v.x, v.y, v.z); }
  const P = Array.from(pos), Nn = Array.from(nor.array), base = (rows.length - 1) * n, c = P.length / 3, [px, py, pw, ph] = PART.plain; P.push(0, h + 0.03, (b.back + b.front) / 2); Nn.push(0, 1, 0); tex.push((px + pw / 2) / SHEET, 1 - (py + ph / 2) / SHEET);
  for (let k = 0; k < n; k++) { P.push(P[(base + k) * 3], P[(base + k) * 3 + 1], P[(base + k) * 3 + 2]); Nn.push(0, 1, 0); tex.push((px + pw / 2) / SHEET, 1 - (py + ph / 2) / SHEET); } for (let k = 0; k < n; k++) idx.push(c, c + 1 + k, c + 1 + ((k + 1) % n));
  const o = new THREE.BufferGeometry(); o.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); o.setAttribute("normal", new THREE.Float32BufferAttribute(Nn, 3)); o.setAttribute("uv", new THREE.Float32BufferAttribute(tex, 2)); o.setIndex(idx); return o;
}
function merge(parts: THREE.BufferGeometry[]) { const o = new THREE.BufferGeometry(), idx: number[] = []; let n = 0; for (const p of parts) { for (const i of p.index!.array) idx.push(i + n); n += p.attributes.position.count; } for (const [k, s] of [["position", 3], ["normal", 3], ["uv", 2]] as const) { const v = new Float32Array(n * s); let q = 0; for (const p of parts) { v.set(p.attributes[k].array as Float32Array, q); q += p.attributes[k].array.length; } o.setAttribute(k, new THREE.BufferAttribute(v, s)); } o.setIndex(idx); return o; }
export const busBody = () => shell(COACH, [PART.right, PART.front, PART.left, PART.rear]);
export const truckBody = () => merge([shell(CAB, [PART.cabR, PART.cabF, PART.cabL, PART.plain]), shell(BOX, [PART.boxR, PART.plain, PART.boxL, PART.boxB])]);

// ---- everything that is not painted in team colors

const RUBBER = "#18191a", ALLOY = "#b9bdc0", BLACK = "#131517", STEEL = "#7d8387";
function wheel(s: Shape, x: number, z: number, r: number, twin: boolean) {
  const o = x < 0 ? -1 : 1, V2 = (a: number, b: number) => new THREE.Vector2(a, b), turn = (dx: number) => new THREE.Matrix4().makeRotationZ((-Math.PI / 2) * o).setPosition(x + dx * o, r, z), w = 0.14;
  const tyre = [V2(r * 0.62, -w), V2(r * 0.9, -w), V2(r * 0.985, -w * 0.72), V2(r, -w * 0.4), V2(r, w * 0.4), V2(r * 0.985, w * 0.72), V2(r * 0.9, w), V2(r * 0.62, w)]; s.add(new THREE.LatheGeometry(tyre, 40), RUBBER, turn(0)); if (twin) s.add(new THREE.LatheGeometry(tyre, 24), RUBBER, turn(-0.32));
  for (const k of [0.45, -0.1]) s.add(new THREE.TorusGeometry(r * 0.999, 0.006, 4, 40).rotateX(Math.PI / 2), "#0d0e0f", turn(k * w));
  const deep = twin ? -0.09 : 0.05, rim = [V2(r * 0.655, w * 0.9), V2(r * 0.6, w * 0.95), V2(r * 0.55, w * 0.4 + (twin ? -0.05 : 0.02)), V2(r * 0.44, deep), V2(r * 0.27, deep + 0.012), V2(r * 0.23, deep + 0.05), V2(r * 0.2, deep + 0.1), V2(0.001, deep + 0.11)]; s.add(new THREE.LatheGeometry(rim, 40), ALLOY, turn(0));
  for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283, b = a + 0.314, c = Math.cos(a), d = Math.sin(a); s.add(new THREE.CylinderGeometry(0.016, 0.018, 0.035, 6), "#d5d8da", turn(0).multiply(at(c * r * 0.34, deep + 0.03, d * r * 0.34))); s.add(new THREE.CylinderGeometry(r * 0.065, r * 0.065, 0.006, 12), "#202325", turn(0).multiply(at(Math.cos(b) * r * 0.485, deep + 0.022, Math.sin(b) * r * 0.485))); }
}
/** The dark space around a wheel, and the lip of the arch. */
function arch(s: Shape, w: number, z: number, r: number) {
  const g = new THREE.CylinderGeometry(r + 0.115, r + 0.115, 0.62, 28, 1, true, 0, Math.PI), p = g.index!; for (let i = 0; i < p.count; i += 3) { const a = p.getX(i); p.setX(i, p.getX(i + 1)); p.setX(i + 1, a); } g.computeVertexNormals();
  for (const x of [-1, 1]) { s.add(g.clone().rotateZ(Math.PI / 2).rotateX(0), "#0c0d0e", at(x * (w - 0.32), r, z)); s.add(new THREE.BoxGeometry(0.02, r * 2 + 0.2, r * 2 + 0.24), "#0a0b0c", at(x * (w - 0.62), r + 0.05, z)); s.add(new THREE.TorusGeometry(r + 0.112, 0.016, 6, 30, Math.PI).rotateY(Math.PI / 2), "#1b1d1f", at(x * (w + 0.004), r, z)); }
}
export function busParts(): THREE.BufferGeometry {
  const s = new Shape(), { w, h, front, back } = COACH;
  for (const [i, z] of BUS_AXLES.entries()) { arch(s, w, z, TYRE); for (const x of [-1, 1]) wheel(s, x * (w - 0.15), z, TYRE, i === 1); }
  s.add(new THREE.BoxGeometry(2 * w - 0.5, 0.3, front - back - 0.7), "#101112", at(0, 0.44, -0.1));
  // Air conditioning, hatches and an aerial on the roof.
  s.add(new THREE.BoxGeometry(1.7, 0.2, 2.5), "#dfe1e0", at(0, h + 0.09, -1.6)); s.add(new THREE.BoxGeometry(1.5, 0.05, 2.3), "#c9cccb", at(0, h + 0.21, -1.6)); for (const z of [-2.3, -0.9]) { s.add(new THREE.CylinderGeometry(0.36, 0.36, 0.03, 20), "#1c1f21", at(0, h + 0.245, z)); s.add(new THREE.TorusGeometry(0.36, 0.02, 5, 20).rotateX(Math.PI / 2), "#a3a7a8", at(0, h + 0.255, z)); }
  for (const z of [1.6, -4.4]) s.add(new THREE.BoxGeometry(0.75, 0.08, 0.75), "#d3d6d5", at(0, h + 0.05, z)); s.add(new THREE.SphereGeometry(0.24, 16, 8, 0, 7, 0, 1.57), "#eceeed", at(0, h + 0.02, 3.4)); tube(s, [0.3, h, 4.1], [0.3, h + 0.6, 3.95], 0.006, 0.003, BLACK, 1, 5);
  // The awning, rolled up in its case along the door side.
  tube(s, [-w - 0.03, h - 0.27, -4.4], [-w - 0.03, h - 0.27, 2.3], 0.072, 0.072, "#e4e6e6", 1, 14); for (const z of [-4.4, 2.3]) s.add(new THREE.CylinderGeometry(0.085, 0.085, 0.09, 14), "#2a2d30", at(-w - 0.03, h - 0.27, z, Math.PI / 2)); for (const z of [-4.1, 2]) tube(s, [-w - 0.045, h - 0.33, z], [-w - 0.045, 1.72, z * 0.985], 0.018, 0.018, "#c6c9ca", 1, 6);
  // Mirrors reach forward from the top corners.
  for (const x of [-1, 1]) { const X = x * (w - 0.1), z = front - 0.42; tube(s, [X, h - 0.34, z - 0.12], [x * (w + 0.1), h - 0.36, z + 0.34], 0.032, 0.028, BLACK, 1, 8); tube(s, [x * (w + 0.1), h - 0.36, z + 0.34], [x * (w + 0.12), h - 0.62, z + 0.42], 0.028, 0.026, BLACK, 1, 8); s.add(new THREE.CapsuleGeometry(0.1, 0.42, 5, 12), BLACK, at(x * (w + 0.12), h - 0.9, z + 0.42, 0, 0, 0, 1.15, 1, 0.75)); s.add(new THREE.PlaneGeometry(0.17, 0.42), "#9fb2bd", at(x * (w + 0.12), h - 0.9, z + 0.342, 0, Math.PI)); }
  // Wipers, tow eye covers and tail pipe.
  for (const x of [-1, 1]) { tube(s, [x * 0.18, 1.18, front - 0.0], [x * 0.92, 1.36, front - 0.13], 0.012, 0.009, BLACK, 1, 5); tube(s, [x * 0.5, 1.25, front - 0.025], [x * 0.75, 1.9, front - 0.24], 0.008, 0.008, BLACK, 1, 5); }
  tube(s, [0.8, 0.36, back + 0.2], [0.8, 0.34, back - 0.05], 0.055, 0.055, STEEL, 1, 12);
  return s.build();
}
export function truckParts(): THREE.BufferGeometry {
  const s = new Shape(), r = TRUCK_TYRE; for (const [i, z] of TRUCK_AXLES.entries()) { if (!i) arch(s, CAB.w, z, r); for (const x of [-1, 1]) wheel(s, x * (i ? BOX.w - 0.14 : CAB.w - 0.13), z, r, !!i); }
  for (const x of [-0.42, 0.42]) s.add(new THREE.BoxGeometry(0.1, 0.24, L - 0.8), "#1a1c1e", at(x, 0.84, -0.2)); s.add(new THREE.BoxGeometry(1.7, 0.4, 1.8), "#141618", at(0, 0.66, L / 2 - 1.1));
  for (const x of [-1, 1]) {
    s.add(new THREE.BoxGeometry(0.42, 0.44, 1.05), "#2a2d30", at(x * 0.9, 0.7, 0.55)); s.add(new THREE.BoxGeometry(0.02, 0.05, 1.4), "#c4c8ca", at(x * 1.13, 0.62, -0.7)); s.add(new THREE.BoxGeometry(0.02, 0.05, 1.4), "#c4c8ca", at(x * 1.13, 0.84, -0.7));
    s.add(new THREE.BoxGeometry(0.5, 0.03, 1.15), "#17191b", at(x * 0.95, r * 2 + 0.06, TRUCK_AXLES[1])); s.add(new THREE.BoxGeometry(0.46, 0.5, 0.02), "#17191b", at(x * 0.95, 0.5, TRUCK_AXLES[1] - 0.62)); s.add(new THREE.BoxGeometry(0.34, 0.13, 0.05), "#8e1717", at(x * 0.85, 0.82, -L / 2 + 0.01));
    const X = x * (CAB.w - 0.05), z = L / 2 - 0.42; tube(s, [X, 2.42, z], [x * (CAB.w + 0.2), 2.42, z + 0.14], 0.02, 0.02, BLACK, 1, 6); tube(s, [X, 1.72, z], [x * (CAB.w + 0.2), 1.8, z + 0.14], 0.02, 0.02, BLACK, 1, 6); s.add(new THREE.CapsuleGeometry(0.1, 0.5, 5, 12), BLACK, at(x * (CAB.w + 0.2), 2.1, z + 0.14, 0, 0, 0, 1, 1, 0.6)); s.add(new THREE.PlaneGeometry(0.16, 0.5), "#9fb2bd", at(x * (CAB.w + 0.2), 2.1, z + 0.076, 0, Math.PI));
  }
  s.add(new THREE.BoxGeometry(2.3, 0.14, 0.1), "#c9cccd", at(0, 0.55, -L / 2 + 0.06)); s.add(new THREE.BoxGeometry(2.34, 0.05, 0.36), "#8d9396", at(0, 0.95, -L / 2 - 0.12)); s.add(new THREE.BoxGeometry(1.7, 0.42, 0.5), "#e2e4e3", at(0, 3.24, L / 2 - 1.98)); return s.build();
}

// ---- paint

const std = (g: CanvasRenderingContext2D, m: number, [x, y, , h]: Box) => { g.setTransform(m, 0, 0, m, x * m, (y + h) * m); };
/** Letters as large as fit in a box w wide and h high, with (x, y) at the middle. Measures are metres, up is negative. */
function letters(g: CanvasRenderingContext2D, t: string, x: number, y: number, w: number, h: number, col: string, rim?: string, font = HEAD, align: CanvasTextAlign = "center") {
  // Canvas fonts below a pixel are not drawn, so letters are set a hundred times too large and scaled down.
  g.save(); g.translate(x, y); g.scale(0.01, 0.01); let px = h * 139; const f = (p: number) => (g.font = font.replace(/(\d+) /, `$1 ${p.toFixed(1)}px `)); f(px); const long = g.measureText(t).width; if (long > w * 100) { const k = (w * 100) / long; if (k > 0.72) g.scale(k, 1); else { px *= k / 0.72; f(px); g.scale(0.72, 1); } }
  g.textAlign = align; g.textBaseline = "alphabetic"; g.lineJoin = "round"; if (rim) { g.strokeStyle = rim; g.lineWidth = px * 0.1; g.strokeText(t, 0, px * 0.36); } g.fillStyle = col; g.fillText(t, 0, px * 0.36); g.restore();
}
const rounded = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
const line = (g: CanvasRenderingContext2D, w: number, c: string, ...p: number[]) => { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
/** A tinted window: darker at the top, with the seats and curtains behind it only just visible. */
function pane(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 0.07) { g.save(); g.beginPath(); g.roundRect(x, y, w, h, r); g.clip(); const v = g.createLinearGradient(0, y, 0, y + h); v.addColorStop(0, "#0b0f12"); v.addColorStop(0.75, "#1a2226"); v.addColorStop(1, "#222b30"); g.fillStyle = v; g.fillRect(x, y, w, h); g.fillStyle = "rgba(60,72,78,.35)"; for (let q = x + 0.25; q < x + w - 0.3; q += 0.82) { g.beginPath(); g.roundRect(q, y + h - 0.34, 0.42, 0.5, 0.1); g.fill(); } g.restore(); g.strokeStyle = "#07090a"; g.lineWidth = 0.022; g.beginPath(); g.roundRect(x, y, w, h, r); g.stroke(); }

/** Where glass and lamps are, the same on every bus: white is glass. */
let glass: THREE.CanvasTexture | null = null;
function glassMap() {
  if (glass) return glass; const c = document.createElement("canvas"); c.width = c.height = 1024; const g = c.getContext("2d")!, m = 1024 / SHEET; g.fillRect(0, 0, 1024, 1024); g.fillStyle = "#fff";
  const box = (p: Box, list: number[][]) => { std(g, m, p); for (const [x, y, w, h, r = 0.07] of list) { g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); } };
  for (const p of [PART.right, PART.left]) { box(p, p === PART.right ? WINDOWS : WINDOWS.map(([x, y, w, h]) => [side(COACH) - x - w, y, w, h])); } box(PART.right, DOOR); box(PART.front, SCREEN); box(PART.rear, [[0.45, -2.72, 1.65, 0.62]]); box(PART.cabF, CABGLASS); box(PART.cabR, [[0.72, -2.12, 0.98, 0.78]]); box(PART.cabL, [[side(CAB) - 1.7, -2.12, 0.98, 0.78]]);
  glass = new THREE.CanvasTexture(c); glass.anisotropy = 4; return glass;
}
const LB = side(COACH), WINDOWS = [[LB - 1.62, -2.78, 1.36, 1.2, 0.1], [LB - 4.12, -2.78, 1.42, 1.02]], DOOR = [[LB - 2.56, -2.7, 0.8, 1.35], [LB - 2.56, -1.2, 0.8, 0.98]], SCREEN = [[0.1, -2.86, 2.35, 1.88, 0.16], [0.12, -0.66, 0.5, 0.2, 0.08], [1.93, -0.66, 0.5, 0.2, 0.08]], CABGLASS = [[0.1, -2.16, 2.04, 0.96, 0.1], [0.1, -0.5, 0.42, 0.22, 0.05], [1.72, -0.5, 0.42, 0.22, 0.05]];

const prints = new Map<string, HTMLCanvasElement>();
function print(k: Kit) { const c = prints.get(k.id) ?? document.createElement("canvas"); if (!prints.has(k.id)) { c.width = 1024; c.height = 512; const g = c.getContext("2d")!; g.fillStyle = k.base; g.fillRect(0, 0, 1024, 512); paint(g, k); prints.set(k.id, c); } return c; }
/** What is written large on everything the team owns: its sponsor, or its town. */
export function titles(k: Kit) { const s = teamInfo(k.id)?.sponsor, rest = k.name.toUpperCase().replace(k.short, "").replace(/^[\s.]+/, ""); return s ? { big: s.name.toUpperCase(), small: k.name.toUpperCase(), sponsor: s, second: teamInfo(k.id)?.second } : { big: k.short, small: rest, sponsor: undefined, second: undefined }; }

/** Paints one team's bus and truck. The picture is finished a moment later, when the emblem and any logo have loaded. */
export function livery(k: Kit, size: number): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = size; const g = c.getContext("2d")!, m = size / SHEET, t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  const { big, small, sponsor, second } = titles(k), brand = (teamInfo(k.id)?.bike ?? "").toUpperCase(), ink = contrast(k.id, k.base), trim = k.trim ?? k.accent, seam = "rgba(0,0,0,.42)", shine = "rgba(255,255,255,.13)";
  const gap = (x0: number, y0: number, x1: number, y1: number) => { line(g, 0.014, seam, x0, y0, x1, y1); line(g, 0.006, shine, x0 + 0.012, y0 + 0.012, x1 + 0.012, y1 + 0.012); };
  g.fillStyle = k.base; g.fillRect(0, 0, size, size);
  /** Title, second line and bike brand, or the sponsor's logo in the place of the title. */
  const words = (x: number, y: number, w: number, h: number, art: HTMLCanvasElement | null) => {
    const board = (q: TitleSponsor, i: HTMLCanvasElement | null, a: number, l: number) => { rounded(g, a - l / 2, y - h * 0.62, l, h * 0.8, 0.08, q.colors[0]); if (i) fitLogo(g, i, a, y - h * 0.22, l * 0.9, h * 0.66); else { const t = lines(q.name); t.forEach((s, n) => letters(g, s, a, y - h * 0.22 + (n - (t.length - 1) / 2) * h * 0.3, l * 0.9, h * (t.length > 1 ? 0.3 : 0.58), q.colors[1])); } };
    if (sponsor) { const l = second ? w * 0.63 : w; board(sponsor, art, x - (w - l) / 2, l); if (second) board(second, art2, x + w * 0.325, w * 0.35); }
    else letters(g, big, x, y - h * 0.2, w, h * 0.78, k.text, k.edge); letters(g, small, x, y + h * 0.37, w * 0.94, h * 0.235, ink);
  };
  const paintSide = (p: Box, door: boolean, crest: HTMLCanvasElement | null, art: HTMLCanvasElement | null) => {
    // `X` runs from the tail to the nose on both sides, so everything but the lettering is mirrored.
    const X = (v: number) => (door ? v : LB - v), R = (v: number, w: number) => (door ? v : LB - v - w); std(g, m, p); g.save(); g.beginPath(); g.rect(0, -TH, LB, TH); g.clip(); g.fillStyle = k.base; g.fillRect(0, -TH, LB, TH);
    // The jersey's pattern covers the tail and ends in a slash.
    const slash = (a: number, w: number, col: string | null) => { g.beginPath(); g.moveTo(X(a), 0); g.lineTo(X(a + 1.15), -TH); g.lineTo(X(a + 1.15 - w), -TH); g.lineTo(X(a - w), 0); g.closePath(); if (col) { g.fillStyle = col; g.fill(); } };
    g.save(); g.beginPath(); g.moveTo(X(0), 0); g.lineTo(X(2.55), 0); g.lineTo(X(3.7), -TH); g.lineTo(X(0), -TH); g.clip(); g.drawImage(print(k), 0, 0, 1024, 512, R(0, 6.6), -TH, 6.6, TH); g.restore();
    slash(2.72, 0.17, trim); slash(3.0, 0.14, k.accent);
    // Skirt: a band of the shorts' color with a pinstripe.
    const skirt = g.createLinearGradient(0, -0.42, 0, 0); skirt.addColorStop(0, k.shorts); skirt.addColorStop(1, "#0c0d0e"); g.fillStyle = skirt; g.fillRect(0, -0.36, LB, 0.4); g.fillStyle = trim; g.fillRect(0, -0.4, LB, 0.04);
    if (crest) g.drawImage(crest, X(1.62) - 0.98, -2.42 - 0.12, 1.96, 1.96);
    for (const [x, y, w, h, r] of WINDOWS) pane(g, R(x, w), y, w, h, r); g.fillStyle = "#0b0e10"; g.fillRect(R(LB - 4.12, 1.42), -2.8, 1.42, 0.03);
    // Panels and lockers, with their handles.
    for (const x of [1.15, 3.2, 4.75, 6.3, 7.8]) gap(X(x), -1.12, X(x), -0.06); gap(X(0.2), -1.12, X(8.9), -1.12); for (const x of [3.98, 5.52, 7.05]) rounded(g, X(x) - 0.07, -1.05, 0.14, 0.045, 0.02, "#1b1e20"); gap(X(0.2), -2.98, X(LB - 0.4), -2.98); for (const x of [3.2, 6.35]) gap(X(x), -2.98, X(x), -1.12);
    for (let i = 0; i < 7; i++) rounded(g, R(0.28, 0.72), -1.0 + i * 0.075, 0.72, 0.035, 0.015, "rgba(8,9,10,.8)");
    for (const x of [0.5, 3.1, 5.6, 8.1, LB - 0.55]) { rounded(g, X(x) - 0.06, -0.47, 0.12, 0.05, 0.015, "#e08a1a"); }
    if (door) { rounded(g, LB - 2.68, -2.86, 1.02, 2.82, 0.09, "#101315"); for (const [x, y, w, h] of DOOR) pane(g, x, y, w, h, 0.05); rounded(g, LB - 2.63, -1.72, 0.025, 0.85, 0.01, "#c9cdcf"); letters(g, "TEAM ONLY", LB - 2.16, -1.27, 0.6, 0.05, "#d8dcdd", undefined, "700 Arial"); }
    else { gap(X(LB - 2.9), -1.3, X(LB - 1.75), -1.3); }
    words(X(5.82), -1.98, 4.2, 1.62, art); g.restore();
  };
  let art2: HTMLCanvasElement | null = null;
  const all = (crest: HTMLCanvasElement | null, art: HTMLCanvasElement | null) => {
    paintSide(PART.right, true, crest, art); paintSide(PART.left, false, crest, art);
    // Nose: windscreen, name over it, emblem and lamps.
    std(g, m, PART.front); const W = 2 * COACH.w; g.fillStyle = k.base; g.fillRect(0, -TH, W, TH); g.fillStyle = k.shorts; g.fillRect(0, -0.3, W, 0.3); g.fillStyle = trim; g.fillRect(0, -0.335, W, 0.035);
    rounded(g, 0.06, -3.24, W - 0.12, 2.3, 0.2, "#0d1012"); pane(g, SCREEN[0][0], SCREEN[0][1], SCREEN[0][2], SCREEN[0][3], 0.16); g.fillStyle = "#0b0d0e"; g.fillRect(0.2, -1.2, W - 0.4, 0.2); rounded(g, 1.55, -1.45, 0.42, 0.42, 0.21, "#0f1214"); letters(g, k.short, W / 2, -3.02, 1.6, 0.2, "#ffd98a");
    if (crest) g.drawImage(crest, W / 2 - 0.29, -0.93, 0.58, 0.58); for (const [x, y, w, h] of SCREEN.slice(1)) { rounded(g, x - 0.03, y - 0.03, w + 0.06, h + 0.06, 0.1, "#0e1112"); rounded(g, x, y, w, h, 0.08, "#9fb0b8"); for (const q of [0.13, 0.36]) { rounded(g, x + q - 0.075, y + 0.025, 0.15, 0.15, 0.075, "#f2f6f7"); } } letters(g, "FL 26-TTB", W / 2, -0.17, 0.4, 0.075, "#e9ecec", undefined, "700 Arial");
    // Tail: window, lamps, grille and name.
    std(g, m, PART.rear); g.drawImage(print(k), 256, 0, 512, 512, 0, -TH, W, TH); g.fillStyle = k.shorts; g.fillRect(0, -0.62, W, 0.62); pane(g, 0.45, -2.72, 1.65, 0.62); rounded(g, 0.3, -1.95, W - 0.6, 0.62, 0.06, k.base); letters(g, big, W / 2, -1.64, W - 0.8, 0.4, k.text, k.edge); for (let i = 0; i < 6; i++) rounded(g, 0.55, -1.2 + i * 0.09, W - 1.1, 0.045, 0.02, "rgba(6,7,8,.85)");
    for (const x of [0.12, W - 0.27]) { rounded(g, x, -1.3, 0.15, 0.62, 0.05, "#260607"); rounded(g, x + 0.015, -1.28, 0.12, 0.3, 0.04, "#c41a1e"); rounded(g, x + 0.015, -0.96, 0.12, 0.12, 0.03, "#e8901c"); rounded(g, x + 0.015, -0.82, 0.12, 0.12, 0.03, "#e6e9ea"); }
    // The truck: cab doors and front, then the box.
    for (const [p, s] of [[PART.cabR, 1], [PART.cabL, -1]] as const) { std(g, m, p); const l = side(CAB), X = (v: number) => (s > 0 ? v : l - v), R = (v: number, w: number) => (s > 0 ? v : l - v - w); g.fillStyle = k.base; g.fillRect(0, -tall(CAB), l, tall(CAB)); g.fillStyle = k.shorts; g.fillRect(0, -0.3, l, 0.3); pane(g, R(0.72, 0.98), -2.12, 0.98, 0.78); gap(X(0.62), -2.3, X(0.62), -0.2); gap(X(1.82), -2.0, X(1.82), -0.9); gap(X(0.62), -2.3, X(1.62), -2.3); rounded(g, R(0.72, 0.16), -1.22, 0.16, 0.05, 0.02, "#17191b"); letters(g, k.short, X(1.2), -0.95, 0.95, 0.2, k.text, k.edge); }
    std(g, m, PART.cabF); const F = 2 * CAB.w; g.fillStyle = k.base; g.fillRect(0, -tall(CAB), F, tall(CAB)); rounded(g, 0.06, -2.2, F - 0.12, 1.06, 0.12, "#0d1012"); pane(g, CABGLASS[0][0], CABGLASS[0][1], CABGLASS[0][2], CABGLASS[0][3], 0.1); letters(g, k.short, F / 2, -0.95, 1.5, 0.22, k.text, k.edge); for (let i = 0; i < 3; i++) rounded(g, 0.35, -0.76 + i * 0.075, F - 0.7, 0.04, 0.02, "#101214"); g.fillStyle = "#17191b"; g.fillRect(0, -0.54, F, 0.54); for (const [x, y, w, h] of CABGLASS.slice(1)) { rounded(g, x, y, w, h, 0.05, "#aab9c0"); rounded(g, x + 0.06, y + 0.03, 0.16, 0.16, 0.08, "#f2f6f7"); }
    for (const p of [PART.boxR, PART.boxL]) { std(g, m, p); const l = side(BOX), h = tall(BOX), s = p === PART.boxR, X = (v: number) => (s ? v : l - v); g.save(); g.beginPath(); g.rect(0, -h, l, h); g.clip(); g.fillStyle = k.base; g.fillRect(0, -h, l, h); g.beginPath(); g.moveTo(X(0), 0); g.lineTo(X(1.0), 0); g.lineTo(X(1.95), -h); g.lineTo(X(0), -h); g.closePath(); g.save(); g.clip(); g.drawImage(print(k), 0, 0, 1024, 512, s ? 0 : l - 5.2, -h, 5.2, h); g.restore(); for (const [a, c] of [[1.0, trim], [1.2, k.accent]] as const) { g.fillStyle = c; g.beginPath(); g.moveTo(X(a), 0); g.lineTo(X(a + 0.95), -h); g.lineTo(X(a + 1.05), -h); g.lineTo(X(a + 0.1), 0); g.fill(); }
      if (crest) g.drawImage(crest, X(0.82) - 0.62, -2.08, 1.24, 1.24); words(X(3.4), -1.42, 2.7, 1.3, art); letters(g, brand, X(3.3), -0.32, 2.4, 0.26, ink, undefined, "900 Arial"); g.fillStyle = "#c3c7c9"; g.fillRect(0, -0.06, l, 0.06); g.fillRect(0, -h, l, 0.05); g.restore(); }
    std(g, m, PART.boxB); const B = 2 * BOX.w, H = tall(BOX); g.fillStyle = k.base; g.fillRect(0, -H, B, H); if (crest) g.drawImage(crest, B / 2 - 0.65, -2.2, 1.3, 1.3); letters(g, big, B / 2, -0.55, B - 0.5, 0.3, k.text, k.edge); gap(B / 2, -H, B / 2, 0); for (const x of [0.55, B - 0.55]) line(g, 0.03, "#c9cdcf", x, -H + 0.1, x, -0.08); line(g, 0.09, "#c3c7c9", 0, -0.02, B, -0.02, B, -H + 0.02, 0, -H + 0.02, 0, -0.02);
    // Bike brand, large along the lockers below the title.
    for (const [p, door] of [[PART.right, true], [PART.left, false]] as const) { std(g, m, p); letters(g, brand, door ? 6.82 : LB - 6.82, -0.73, 4.7, 0.46, ink, undefined, "900 Arial"); }
    t.needsUpdate = true;
  };
  all(null, null); void Promise.all([emblem(k), sponsor?.logo ? sponsorArt(sponsor.logo) : null, second?.logo ? sponsorArt(second.logo) : null]).then(([crest, art, other]) => { art2 = other; if (crest || art || other) all(crest, art); }); return t;
}

/** Gloss paint and tinted glass. Wheel arches are cut out of the skin per pixel. */
export function bodyPaint(map: THREE.Texture, axles: number[], r: number, w: number) {
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04 }), u = { glassMap: { value: glassMap() }, axles: { value: new THREE.Vector3(axles[0], axles[1], axles[2] ?? -99) }, arch: { value: new THREE.Vector3(r, r + 0.11, w) } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRest;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest=position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vRest; uniform sampler2D glassMap; uniform vec3 axles, arch; float pane;")
      .replace("#include <map_fragment>", "if(abs(vRest.x)>arch.z-.14){ vec3 q=abs(axles-vRest.z); float d=length(vec2(min(q.x,min(q.y,q.z)),max(0.,vRest.y-arch.x))); if(d<arch.y) discard; }\n#include <map_fragment>\npane=smoothstep(.4,.6,texture2D(glassMap,vMapUv).r);")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(roughness,.05,pane);").replace("#include <metalnessmap_fragment>", "float metalnessFactor=0.; diffuseColor.rgb*=1.-.12*pane;");
  };
  m.customProgramCacheKey = () => "coach"; return m;
}
