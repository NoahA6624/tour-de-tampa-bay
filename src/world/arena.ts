import * as THREE from "three";
import { at, Shape } from "./instances";
import { fitLogo, inked, logo } from "./logos";
import { painted } from "./signs";

/** Benchmark International Arena: curved green glass to the north and south, the entrance on Thunder Alley with its yellow lightning bolt, and the white arched roof. Metres on the Tampa course. */
type P2 = [number, number];
type Height = number | ((t: number) => number);
/** The map's own plain blocks and boards inside this rectangle make way: west, north, east, south. */
export const ARENA: [number, number, number, number] = [-112, 5, 62, 163];
/** The bolt sculpture, and the arch riders see it through. */
export const BOLT: P2 = [-117, 34];
export const ARCH: P2 = [-131, 42];
const STONE = 0xd9cfc2, BAND = 0xbfb3a4, CREAM = 0xebe5d8, WHITE = 0xf4f4f1, NAVY = 0x00205b, STEEL = 0x8d979b, YELLOW = 0xf7c514;

export function arena(y: number, ground: (x: number, z: number) => number): THREE.Object3D {
  const s = new Shape(), group = new THREE.Group(), glass: number[] = [], pics: number[] = [], uv: number[] = [];
  const val = (h: Height, t: number) => (typeof h === "number" ? h : h(t));
  const mesh = (p: number[], map?: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); if (map) g.setAttribute("uv", new THREE.Float32BufferAttribute(map, 2)); g.computeVertexNormals(); return g; };
  const box = (x0: number, x1: number, h0: number, h1: number, z0: number, z1: number, color: number) => s.add(new THREE.BoxGeometry(x1 - x0, h1 - h0, z1 - z0), color, at((x0 + x1) / 2, y + (h0 + h1) / 2, (z0 + z1) / 2));

  /** Part of a circle through three points, with the direction it faces at each step. */
  const arc = (a: P2, m: P2, b: P2, n: number) => {
    const d = 2 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1])), q = (p: P2) => p[0] ** 2 + p[1] ** 2;
    const cx = (q(a) * (m[1] - b[1]) + q(m) * (b[1] - a[1]) + q(b) * (a[1] - m[1])) / d, cz = (q(a) * (b[0] - m[0]) + q(m) * (a[0] - b[0]) + q(b) * (m[0] - a[0])) / d, r = Math.hypot(a[0] - cx, a[1] - cz);
    const from = Math.atan2(a[1] - cz, a[0] - cx), mid = Math.atan2(m[1] - cz, m[0] - cx), near = (v: number) => { while (v - mid > Math.PI) v -= 2 * Math.PI; while (v - mid < -Math.PI) v += 2 * Math.PI; return v; }, u = near(from), w = near(Math.atan2(b[1] - cz, b[0] - cx));
    return Array.from({ length: n + 1 }, (_, i) => { const e = u + ((w - u) * i) / n; return { x: cx + Math.cos(e) * r, z: cz + Math.sin(e) * r, ox: Math.cos(e), oz: Math.sin(e), t: i / n }; });
  };
  type Arc = ReturnType<typeof arc>;
  /** A wall along an arc, `out` metres in front of it, facing outwards. `slope` leans its top that much further out. */
  const wall = (to: number[], c: Arc, h0: Height, h1: Height, out = 0, slope = 0, map?: { v0: number; v1: number; into: number[]; from?: number; to?: number; u0?: number }) => {
    const i0 = map?.from ?? 0, i1 = map?.to ?? c.length - 1;
    for (let i = i0; i < i1; i++) {
      let p = c[i], q = c[i + 1], e = (i - i0) / (i1 - i0), f = (i + 1 - i0) / (i1 - i0); if (-(q.z - p.z) * p.ox + (q.x - p.x) * p.oz < 0) [p, q, e, f] = [q, p, 1 - f, 1 - e];
      const v = (o: typeof p, h: Height, d: number) => [o.x + o.ox * d, y + val(h, o.t), o.z + o.oz * d], a = v(p, h0, out), b = v(q, h0, out), g = v(q, h1, out + slope), k = v(p, h1, out + slope);
      to.push(...a, ...b, ...g, ...a, ...g, ...k);
      if (map) { const m = map.u0 ?? 0, [l, r] = [m + (1 - m) * e, m + (1 - m) * f]; map.into.push(l, map.v0, r, map.v0, r, map.v1, l, map.v0, r, map.v1, l, map.v1); }
    }
  };
  /** A level or tilted strip between two distances from an arc. */
  const shelf = (c: Arc, d0: number, h0: Height, d1: number, h1: Height, color: number, up = true) => {
    const o: number[] = []; for (let i = 0; i < c.length - 1; i++) { const [p, q] = [c[i], c[i + 1]], v = (k: typeof p, d: number, h: Height) => [k.x + k.ox * d, y + val(h, k.t), k.z + k.oz * d], w = [v(p, d0, h0), v(q, d0, h0), v(q, d1, h1), v(p, d1, h1)], flip = (w[1][2] - w[0][2]) * (w[2][0] - w[0][0]) - (w[1][0] - w[0][0]) * (w[2][2] - w[0][2]) > 0 !== up; if (flip) w.reverse(); o.push(...w[0], ...w[1], ...w[2], ...w[0], ...w[2], ...w[3]); }
    s.add(mesh(o), color);
  };
  const solid = (c: Arc, h0: Height, h1: Height, out: number, color: number, slope = 0) => { const o: number[] = []; wall(o, c, h0, h1, out, slope); s.add(mesh(o), color); };
  /** Glazing bars: level ones at even heights, and an upright at every second step. */
  const bars = (c: Arc, h0: number, h1: Height, rows: number) => {
    for (let k = 0; k <= rows; k++) { const h = (t: number) => h0 + ((val(h1, t) - h0) * k) / rows; solid(c, (t) => h(t) - 0.09, (t) => h(t) + 0.09, 0.07, 0xc9d3d1); }
    for (let i = 0; i < c.length; i++) { const p = c[i], H = val(h1, p.t) - h0; s.add(new THREE.BoxGeometry(0.12, H, 0.12), 0xc9d3d1, at(p.x + p.ox * 0.03, y + h0 + H / 2, p.z + p.oz * 0.03, 0, Math.atan2(p.ox, p.oz))); }
  };

  // The hall: pale stone with darker courses, and the boxes on its corners.
  const block = (x0: number, x1: number, z0: number, z1: number, h: number, color = STONE) => { box(x0, x1, -4, h, z0, z1, color); for (let k = 3.6; k < h - 1; k += 3.6) box(x0 - 0.06, x1 + 0.06, k, k + 0.35, z0 - 0.06, z1 + 0.06, BAND); box(x0 - 0.15, x1 + 0.15, h - 0.7, h + 0.25, z0 - 0.15, z1 + 0.15, CREAM); };
  block(-94, 34, 28, 142, 25.2); block(-99, -82, 24.5, 47, 23.6); block(-99, -82, 122.5, 145.5, 23.6); block(16, 36, 24.5, 46, 21); block(16, 36, 124, 145.5, 21); block(34, 54, 76, 135, 20.6);
  // Loading doors on the east side.
  for (let z = 84; z < 130; z += 9) { box(54, 54.15, -0.5, 4.6, z, z + 6, 0x5f676b); box(54, 54.7, 4.9, 5.3, z - 0.6, z + 6.6, NAVY); }

  // The roof arches from west to east and hangs over the glass at both ends.
  const X0 = -91, X1 = 31, rise = (x: number) => 25.3 + 7.6 * (1 - ((x + 30) / 61) ** 2), N = 28, top: number[] = [], under: number[] = [];
  for (let i = 0; i < N; i++) {
    const a = X0 + ((X1 - X0) * i) / N, b = X0 + ((X1 - X0) * (i + 1)) / N, z0 = 22, z1 = 148, h = y + rise(a), k = y + rise(b);
    top.push(a, h, z1, b, k, z1, b, k, z0, a, h, z1, b, k, z0, a, h, z0);
    for (const [z, f] of [[z1, 1], [z0, -1]] as const) { const [p, q, hp, hq] = f > 0 ? [a, b, h, k] : [b, a, k, h]; top.push(p, hp - 1.3, z, q, hq - 1.3, z, q, hq, z, p, hp - 1.3, z, q, hq, z, p, hp, z); const w = z - f * 5; under.push(p, y + 24, w, q, y + 24, w, q, hq - 1.1, w, p, y + 24, w, q, hq - 1.1, w, p, hp - 1.1, w); }
  }
  s.add(mesh(top), WHITE); s.add(mesh(under), 0xdfe3e2);

  // North and south: a bow of green glass on a stone base, with a white rim that follows the roof.
  const bow = (t: number) => 21.6 + 3.2 * (1 - (2 * t - 1) ** 2), south = arc([-80, 142], [-30, 160], [18, 142], 36), north = arc([-80, 28], [-30, 10.5], [18, 28], 36);
  for (const c of [south, north]) {
    solid(c, -4, 4.2, 0.25, STONE); shelf(c, -0.2, 4.2, 0.25, 4.2, CREAM); wall(glass, c, 4.2, bow); bars(c, 4.2, bow, 7); shelf(c, -0.2, bow, 1.3, bow, 0xcfd4d2, false);
    solid(c, bow, (t) => bow(t) + 2.3, 1.3, WHITE); shelf(c, 1.3, (t) => bow(t) + 2.3, -20, (t) => bow(t) + 3.4, WHITE);
  }

  // The west front: doors behind blue steps, a cream canopy, glass above it, the name, and sun shades on the terrace.
  const west = arc([-96, 47], [-109, 85], [-96, 123], 30), stairs = arc([-105.5, 62], [-109, 85], [-105.5, 108], 14);
  solid(west, -4, -0.4, 0.04, STONE); wall(glass, west, -0.5, 8.4); bars(west, -0.4, 8.4, 2); solid(west, 8.4, 9.6, 5.5, CREAM); shelf(west, -0.3, 9.6, 5.5, 9.6, CREAM); shelf(west, -0.3, 8.4, 5.5, 8.4, 0xd8d2c5, false); wall(glass, west, 9.6, 16.8); bars(west, 9.6, 16.8, 3); solid(west, 16.8, 20.6, 0.5, CREAM); shelf(west, -14, 20.6, 0.5, 20.6, CREAM); shelf(west, -0.3, 16.8, 0.5, 16.8, 0xd8d2c5, false);
  for (let k = 0; k < 9; k++) { solid(stairs, k ? k * 0.42 - 0.6 : -4, (k + 1) * 0.42, 5.4 - k * 0.6, k % 2 ? 0x123f8c : 0x0d3478); shelf(stairs, 5.4 - k * 0.6, (k + 1) * 0.42, 4.6 - k * 0.6, (k + 1) * 0.42, 0x1b50a5); }
  for (let i = 1; i < west.length - 1; i += 4) { const p = west[i]; s.add(new THREE.CylinderGeometry(0.35, 0.35, 12.7, 10), 0xd8d2c5, at(p.x + p.ox * 4.6, y + 2.35, p.z + p.oz * 4.6)); }
  for (const [a, b] of [[2, 12], [18, 28]]) for (let i = a; i < b; i += 2) { const p = west[i], turn = Math.atan2(p.ox, p.oz); s.add(new THREE.BoxGeometry(5.6, 0.18, 7), 0x26313a, at(p.x - p.ox * 1.4, y + 25.2, p.z - p.oz * 1.4, 0, turn).multiply(new THREE.Matrix4().makeRotationX(-0.2))); for (const d of [-3.6, 0.2]) s.add(new THREE.BoxGeometry(0.22, 4.8, 0.22), STEEL, at(p.x + p.ox * d, y + 22.9, p.z + p.oz * d)); }

  // Everything lettered shares one picture. Real logos are only on this computer, so names stand in for them until one loads.
  const pic = document.createElement("canvas"); pic.width = 2048; pic.height = 2048; const g = pic.getContext("2d")!; g.textAlign = "center"; g.textBaseline = "middle";
  const say = (t: string, x: number, v: number, px: number, color: string, wide: number, face = "700") => { g.font = `${face} ${px}px Arial, sans-serif`; g.fillStyle = color; g.fillText(t, x, v, wide); };
  const fill = (color: string, x: number, v: number, w: number, h: number) => { g.fillStyle = color; g.fillRect(x, v, w, h); };
  fill("#ebe5d8", 0, 0, 2048, 150); say("BENCHMARK INTERNATIONAL ARENA", 1024, 78, 104, "#1a2430", 1900);
  fill("#f4f4f1", 0, 152, 2048, 110); say("BENCHMARK INTERNATIONAL ARENA", 1024, 208, 76, "#1a2430", 1240);
  fill("#c9ccca", 0, 264, 2048, 130); say("WELCOME TO THUNDER ALLEY", 1024, 331, 104, "#00205b", 1900);
  fill("#f4f4f1", 0, 396, 2048, 240); say("BENCHMARK", 1024, 470, 150, "#1a2430", 1500); say("INTERNATIONAL ARENA", 1024, 586, 84, "#1a2430", 1500);
  const posters = (mark?: HTMLImageElement | null) => {
    const badge = (x: number, v: number, w: number, h: number, color: string) => { if (mark) fitLogo(g, inked(mark, color), x, v, w, h); };
    // Blue banner on the corner by the bolt.
    fill("#00205b", 0, 640, 1000, 1000); fill("#ffffff", 0, 1360, 1000, 10); badge(500, 980, 860, 600, "#ffffff"); say("LIGHTNING", 500, mark ? 1480 : 1000, mark ? 150 : 170, "#ffffff", 900, "italic 900"); say("TAMPA BAY", 500, mark ? 1592 : 860, 60, "#aebbd4", 800);
    // The video screen on the other corner.
    const night = g.createLinearGradient(1024, 640, 2048, 1640); night.addColorStop(0, "#041a3f"); night.addColorStop(0.55, "#0b57b8"); night.addColorStop(1, "#6fc3ff"); g.fillStyle = night; g.fillRect(1024, 640, 1024, 1000); badge(1536, 940, 700, 500, "#ffffff"); say("BE THE", 1536, 1330, 130, "#ffffff", 900, "italic 900"); say("THUNDER", 1536, 1480, 190, "#ffffff", 940, "italic 900");
    // Badge over the doors, on the east wall and on the plaza.
    fill("#ffffff", 0, 1644, 600, 400); if (mark) badge(300, 1844, 560, 370, "#00205b"); else { say("TAMPA BAY", 300, 1770, 80, "#00205b", 520); say("LIGHTNING", 300, 1880, 104, "#00205b", 560, "italic 900"); }
    fill("#0d3478", 620, 1644, 1428, 400); badge(1334, 1780, 420, 240, "#ffffff"); say("WELCOME", 1334, mark ? 1968 : 1844, 120, "#ffffff", 1200);
  };
  posters();
  const map = new THREE.CanvasTexture(pic); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; void logo("Tampa Bay Lightning").then((mark) => { if (mark) { posters(mark); map.needsUpdate = true; } });
  const V = (px: number) => 1 - px / 2048;
  wall(pics, west, 16.95, 20.45, 0.56, 0, { v0: V(149), v1: V(1), into: uv, from: 4, to: 26 });
  for (const c of [south, north]) wall(pics, c, (t) => bow(t) + 0.15, (t) => bow(t) + 2.2, 1.36, 0, { v0: V(261), v1: V(153), into: uv, from: 5, to: 31 });
  /** A flat picture: its middle, the compass bearing it faces in degrees, its size and which part of the sheet it shows. */
  const board = (x: number, h: number, z: number, face: number, w: number, tall: number, u0: number, v0: number, u1: number, v1: number, base = y) => { const a = (face * Math.PI) / 180, [ox, oz] = [Math.sin(a), -Math.cos(a)], [rx, rz] = [-oz, ox], p = (e: number, f: number) => [x - (rx * e * w) / 2 * -1, base + h + (f * tall) / 2, z - (rz * e * w) / 2 * -1]; const q = [p(1, -1), p(-1, -1), p(-1, 1), p(1, 1)]; pics.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]); const [l, r, b, t] = [u0 / 2048, u1 / 2048, V(v1), V(v0)]; uv.push(l, b, r, b, r, t, l, b, r, t, l, t); };
  board(-99.2, 13.5, 35.8, 270, 17, 17, 0, 640, 1000, 1640); board(-99.2, 13.5, 134, 270, 17, 17, 1024, 640, 2048, 1640);
  board(54.25, 14, 105.5, 90, 24, 3.9, 0, 398, 2048, 634); board(54.25, 13.9, 124, 90, 8, 5.3, 0, 1644, 600, 2044); board(-114.8, 11.7, 85, 270, 6, 4, 0, 1644, 600, 2044);
  wall(pics, stairs, 0.4, 4, 5.55, -5, { v0: V(2042), v1: V(1646), into: uv, from: 3, to: 11, u0: 622 / 2048 });
  board(34.3, 13.2, 61, 90, 17, 17, 0, 640, 1000, 1640);
  // The name on the roof, read from the south.
  { const zz = [112, 58], n = 16; for (let i = 0; i < n; i++) { const a = -74 + (88 * i) / n, b = -74 + (88 * (i + 1)) / n, [e, f] = [i / n, (i + 1) / n], q = (x: number, z: number) => [x, y + rise(x) + 0.12, z]; pics.push(...q(a, zz[0] - 21), ...q(b, zz[0] - 21), ...q(b, zz[1] + 11), ...q(a, zz[0] - 21), ...q(b, zz[1] + 11), ...q(a, zz[1] + 11)); uv.push(e, V(634), f, V(634), f, V(398), e, V(634), f, V(398), e, V(398)); } }

  // Thunder Alley: the arch by the road, the player lifting the cup, and the bolt behind them.
  const turn = Math.atan2(0.93, -0.36), gy = ground(...ARCH), post = (l: number, h: number, w: number, tall: number, d: number, color: number) => s.add(new THREE.BoxGeometry(w, tall, d), color, at(ARCH[0], gy, ARCH[1], 0, turn).multiply(at(l, h, 0)));
  for (const l of [-6.6, 6.6]) { post(l, 2.4, 1.9, 5.6, 1.3, 0xc9ccca); post(l, 0.3, 2.3, 0.9, 1.7, 0x9fa4a4); } post(0, 5.85, 15.4, 1.9, 1.3, 0xc9ccca); post(0, 6.95, 15.9, 0.35, 1.7, 0xaeb3b2);
  for (const f of [1, -1]) board(ARCH[0] - Math.sin(turn) * 0.72 * f, 5.85, ARCH[1] - Math.cos(turn) * 0.72 * f, f > 0 ? 248.8 : 68.8, 13.6, 1.5, 0, 266, 2048, 392, gy);
  const BRONZE = 0x4b3a2c, px = ARCH[0] - 4.6 * 0.93, pz = ARCH[1] + 4.6 * 0.36, m0 = at(px, ground(px, pz), pz, 0, turn), limb = (a: number[], b: number[], r: number, r2 = r) => { const p = new THREE.Vector3(...(a as [number, number, number])), q = new THREE.Vector3(...(b as [number, number, number])), v = q.clone().sub(p); s.add(new THREE.CylinderGeometry(r2, r, v.length(), 8), BRONZE, m0.clone().multiply(new THREE.Matrix4().compose(p.add(q).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()), new THREE.Vector3(1, 1, 1)))); };
  s.add(new THREE.CylinderGeometry(1.1, 1.25, 1.1, 16), 0x5a5f60, m0.clone().multiply(at(0, 0.45, 0)));
  for (const k of [-1, 1]) { limb([k * 0.3, 1, 0], [k * 0.17, 2.1, 0], 0.16, 0.2); limb([k * 0.36, 2.95, 0], [k * 0.62, 3.5, 0], 0.15, 0.11); limb([k * 0.62, 3.5, 0], [k * 0.45, 4.1, 0], 0.11, 0.08); } limb([0, 2, 0], [0, 3.05, 0], 0.32, 0.42); s.add(new THREE.SphereGeometry(0.21, 10, 8), BRONZE, m0.clone().multiply(at(0, 3.42, 0)));
  limb([-0.85, 4.25, 0], [0.5, 4.25, 0], 0.27); limb([0.5, 4.25, 0], [0.72, 4.25, 0], 0.27, 0.14); limb([0.72, 4.25, 0], [1.05, 4.25, 0], 0.14, 0.32);
  // The bolt: three jagged legs that meet about eleven metres up, and a crown of broken forks.
  const by = ground(...BOLT), beam = (a: THREE.Vector3, b: THREE.Vector3, w: number) => { const v = b.clone().sub(a), l = v.length(); s.add(new THREE.BoxGeometry(w, l + w * 0.6, w), YELLOW, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()), new THREE.Vector3(1, 1, 1))); };
  /** A jagged line in the upright plane that points this way: distance from the middle and height, step by step. */
  const jag = (angle: number, line: P2[], w = 0.36) => { const v = line.map(([r, h]) => new THREE.Vector3(BOLT[0] + Math.cos(angle) * r, by + h, BOLT[1] + Math.sin(angle) * r)); for (let i = 1; i < v.length; i++) beam(v[i - 1], v[i], w); };
  const A = 2.0; jag(A, [[6.4, -0.3], [4.2, 3.1], [6.1, 3.3], [3.5, 6.7], [4.9, 7.1], [0.4, 11.6]]); jag(A + 2.15, [[6.6, -0.3], [4.6, 2.7], [6.0, 3.1], [3.2, 6.2], [4.4, 6.8], [1.9, 9.2], [2.5, 9.6], [0.3, 12]]); jag(A + 4.2, [[3.4, -0.3], [2.2, 5.2], [2.7, 5.5], [1.0, 10.4], [-0.4, 13.2]]);
  jag(A + 0.4, [[0.3, 10.4], [-0.7, 12.6], [0.5, 12.9], [-0.9, 15.6]], 0.3); jag(A + 2.5, [[0.2, 11], [1.3, 13.2], [0.3, 13.5], [1.7, 16.9]], 0.3); jag(A + 4.4, [[0, 11.4], [1.5, 13.9], [0.9, 14.1], [2.6, 15.7]], 0.28); jag(A + 1.4, [[0, 11.8], [0.35, 14.6], [-0.2, 14.8], [0.3, 18]], 0.28);
  for (const [a, r] of [[A, 6.4], [A + 2.15, 6.6], [A + 4.2, 3.4]]) s.add(new THREE.BoxGeometry(1.1, 0.3, 1.1), 0x8f9698, at(BOLT[0] + Math.cos(a) * r, by + 0.05, BOLT[1] + Math.sin(a) * r, 0, -a));
  for (const [dx, dz] of [[-9, 24], [-9, 34]] as P2[]) { const [x, z] = [BOLT[0] + dx + 6, BOLT[1] + dz + 4], h = ground(x, z); s.add(new THREE.CylinderGeometry(0.1, 0.13, 15, 8), 0xdfe3e4, at(x, h + 7.4, z)).add(new THREE.BoxGeometry(2.6, 1.6, 0.04), dz > 30 ? NAVY : 0xffffff, at(x + 1.35, h + 13.8, z)); }

  const body = new THREE.Mesh(s.build(), painted()); body.castShadow = body.receiveShadow = true; group.add(body);
  const panes = new THREE.Mesh(mesh(glass), new THREE.MeshStandardMaterial({ color: 0x3d7a74, roughness: 0.08, metalness: 0.6 })); panes.receiveShadow = true; group.add(panes);
  const words = new THREE.Mesh(mesh(pics, uv), new THREE.MeshStandardMaterial({ map, roughness: 0.6 })); words.receiveShadow = true; group.add(words); return group;
}
