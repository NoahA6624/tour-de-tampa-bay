import * as THREE from "three";
import { at, Shape } from "./instances";
import { fitLogo, inked, logo } from "./logos";
import { lights, painted } from "./signs";

/** Al Lang Stadium: the white roof with its painted slogan that sweeps round the corner of the old ballpark, its gold and grey seats, the ribs behind it, the bleachers across the field and the outfield wall. */
type P2 = [number, number];
/** Back of the main stand from its western end round to the eastern one, and the front row opposite each point. */
const BACK: P2[] = [[-1359, 5800], [-1346, 5787], [-1332, 5774], [-1320, 5765], [-1308, 5757.5], [-1295, 5754.5], [-1283, 5756.5], [-1271, 5761.5], [-1258, 5771], [-1246, 5782], [-1234, 5793]];
const FRONT: P2[] = [[-1337, 5819], [-1327, 5808], [-1318, 5798], [-1311, 5791], [-1304, 5786.5], [-1295.5, 5784.5], [-1287, 5786.5], [-1280, 5790], [-1271, 5797], [-1262, 5805.5], [-1253, 5814]];
/** The outfield wall, from the western street round to the corner by the bay. */
const WALL: P2[] = [[-1339, 5822], [-1353, 5846], [-1364, 5868], [-1357, 5892], [-1336, 5911], [-1302, 5921], [-1268, 5917], [-1243, 5904], [-1227, 5886], [-1222.5, 5868]];
const BLEACHER: P2[] = [[-1331, 5859], [-1282, 5903], [-1291.5, 5913], [-1340.5, 5869]];
/** Where the map's own plain blocks would stand. */
export const SITE: P2[] = [[-1296, 5778], [-1309, 5888]];
const GREEN = 0x0f6b3a, GOLD = 0xf3bf2c, SEAT = 0x8d9490, STONE = 0xbdb8ac, WHITE = 0xf6f5f0;

export function stadium(move: (p: P2) => THREE.Vector2, y: number, ground: (x: number, z: number) => number, onRoad: (x: number, z: number) => boolean): THREE.Object3D {
  const s = new Shape(), group = new THREE.Group(), N = 48, curve = (p: P2[]) => new THREE.SplineCurve(p.map(move)).getPoints(N), back = curve(BACK), front = curve(FRONT);
  /** A point of the stand: how far round it (0 to N), how far back from the front row (0 to 1) and how high. */
  const spot = (i: number, u: number, h: number): [number, number, number] => { const a = front[i], b = back[i]; return [a.x + (b.x - a.x) * u, y + h, a.y + (b.y - a.y) * u]; };
  const quad = (out: number[], a: number[], b: number[], c: number[], d: number[]) => out.push(...a, ...b, ...c, ...a, ...c, ...d);
  const mesh = (p: number[], uv?: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); if (uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g; };
  type At = (i: number) => [number, number];
  /** A band round the stand between two lines, each given as depth and height. */
  const band = (a: At, b: At, color: THREE.ColorRepresentation, both = false, from = 0, to = N) => { const p: number[] = []; for (let i = from; i < to; i++) { const q = [spot(i, ...a(i)), spot(i + 1, ...a(i + 1)), spot(i + 1, ...b(i + 1)), spot(i, ...b(i))] as const; quad(p, q[0], q[1], q[2], q[3]); if (both) quad(p, q[3], q[2], q[1], q[0]); } s.add(mesh(p), color); };
  const flat = (u: number, h: number): At => () => [u, h];

  // Seats: gold below the walkway, grey above it, with a gold stripe where the aisles run.
  const rows = (u0: number, u1: number, h0: number, h1: number, n: number, color: (k: number) => number) => { for (let k = 0; k < n; k++) { const a = u0 + ((u1 - u0) * k) / n, b = u0 + ((u1 - u0) * (k + 1)) / n, h = h0 + ((h1 - h0) * k) / n, t = h0 + ((h1 - h0) * (k + 1)) / n; band(flat(a, h), flat(a, t), color(k), true); band(flat(a, t), flat(b, t), k % 2 ? color(k) : new THREE.Color(color(k)).multiplyScalar(0.86).getHex(), true); } };
  band(flat(0, -0.5), flat(0, 1.5), GREEN, true); rows(0.03, 0.4, 1.3, 4.6, 8, () => GOLD); band(flat(0.4, 4.6), flat(0.47, 4.6), STONE, true); band(flat(0.47, 4.6), flat(0.47, 5.9), GREEN); rows(0.47, 0.82, 5.9, 10.4, 9, (k) => (k > 6 ? GREEN : SEAT));
  for (let i = 4; i < N; i += 5) for (const [u0, u1, h0, h1] of [[0.03, 0.4, 1.3, 4.6], [0.47, 0.82, 5.9, 10.4]]) { const a = spot(i, u0, h0 + 0.5), b = spot(i, u1, h1 + 0.5), l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), m = new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.35, (a[2] + b[2]) / 2), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()), new THREE.Vector3(1, 1, 1)); s.add(new THREE.BoxGeometry(l, 0.12, 1.1), 0xd8d4c8, m); }
  // Press box under the middle of the roof.
  band(flat(0.8, 10.2), flat(0.8, 11.2), WHITE, false, 12, 36); band(flat(0.8, 11.2), flat(0.8, 12.6), 0x26343a, false, 12, 36); band(flat(0.8, 12.6), flat(0.8, 13.4), WHITE, false, 12, 36);
  // The roof leans out over the seats and rises towards both ends. Its top is folded, a ridge over each rib.
  const lift = (i: number) => 3.6 * Math.abs((i / N) * 2 - 1) ** 1.6, inner: At = (i) => [0.47, 17.4 + lift(i)], root: At = (i) => [0.86, 13.2 + lift(i) * 0.35], fold = (i: number) => (i % 3 === 0 ? 1.15 : 0);
  band((i) => root(i), (i) => inner(i), WHITE); band((i) => [inner(i)[0], inner(i)[1] + 0.75], (i) => [0.8, 15 + lift(i) * 0.55 + fold(i)], 0xe9e7df); band((i) => [0.8, 15 + lift(i) * 0.55 + fold(i)], (i) => [1.05, 12.7 + fold(i) * 0.6], 0xdedbd1); band((i) => inner(i), (i) => [inner(i)[0], inner(i)[1] + 0.75], 0xffffff);
  band(flat(1.05, 12.7), flat(1.05, 11.6), WHITE); band(flat(1.05, 11.6), (i) => root(i), 0xcfccc2);
  // Street side: raking concrete ribs, open walkways behind them, and a gold banner under a green one.
  for (let i = 0; i <= N; i += 3) for (const [u0, h0, u1, h1, w, d] of [[1.03, 0, 1.03, 12.4, 0.75, 1.3], [0.62, 5.6, 1.0, 11.4, 0.6, 0.9], [0.5, 0, 0.5, 5.4, 0.7, 0.9]]) { const a = spot(i, u0, h0 - 0.4), b = spot(i, u1, h1), v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = v.length(), n = back[i].clone().sub(front[i]); s.add(new THREE.BoxGeometry(d, l, w), STONE, new THREE.Matrix4().makeTranslation((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2).multiply(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()))).multiply(new THREE.Matrix4().makeRotationY(-Math.atan2(n.y, n.x)))); }
  for (const h of [4.1, 8.3]) { band(flat(1.02, h), flat(1.02, h + 0.55), 0xcbc6ba, true); band(flat(0.6, h), flat(1.02, h), 0x9c988e, true); band(flat(1.01, h + 1.35), flat(1.01, h + 1.45), GREEN, true); } band(flat(0.78, 0), flat(0.78, 8.3), 0x5c6361); band(flat(0.84, 8.3), flat(0.84, 11.7), 0x6d7471);
  // Closed ends.
  for (const i of [0, N]) { const p: number[] = [], w = [[0, -0.5], [0, 1.5], [0.4, 5], [0.47, 6.2], [0.82, 10.8], [0.86, 13.2 + lift(i) * 0.35], [1.03, 12.4], [1.03, -0.5]].map(([u, h]) => spot(i, u, h)); for (let k = 1; k < w.length - 1; k++) { p.push(...w[0], ...w[k], ...w[k + 1]); p.push(...w[0], ...w[k + 1], ...w[k]); } s.add(mesh(p), STONE); }
  // People in the seats.
  const SHIRT = [GREEN, GOLD, 0xffffff, 0x1f7a4d, 0xe6e2d4, 0xd9482b, 0x2b5fa8]; let q = 5; const r = () => (q = (q * 48271) % 2147483647) / 2147483647, body = new THREE.BoxGeometry(0.45, 0.75, 0.4), head = new THREE.BoxGeometry(0.22, 0.24, 0.22);
  const person = (x: number, h: number, z: number) => { s.add(body, SHIRT[Math.floor(r() * SHIRT.length)], at(x, h + 0.4, z, 0, r() * 3)); s.add(head, [0xc58c66, 0x8a5a3c, 0xe0b08c, 0x5e3d28][Math.floor(r() * 4)], at(x, h + 0.9, z)); };
  for (let k = 0; k < 300; k++) { const low = r() < 0.6, row = Math.floor(r() * (low ? 8 : 7)) + 0.5, i = Math.floor(r() * N), [u, h] = low ? [0.03 + (0.37 * row) / 8, 1.3 + (3.3 * (row + 0.5)) / 8] : [0.47 + (0.35 * row) / 9, 5.9 + (4.5 * (row + 0.5)) / 9], a = spot(i, u, h), b = spot(i + 1, u, h), t = r(); person(a[0] + (b[0] - a[0]) * t, a[1], a[2] + (b[2] - a[2]) * t); }

  // Bleachers across the field.
  const [a, b, , d] = BLEACHER.map(move), way = b.clone().sub(a), deep = d.clone().sub(a), L = way.length(), D = deep.length(), turn = -Math.atan2(way.y, way.x), on = (l: number, w: number, h: number) => { const c = a.clone().addScaledVector(way, l / L).addScaledVector(deep, w / D); return at(c.x, y + h, c.y, 0, turn); };
  for (let k = 0; k < 10; k++) s.add(new THREE.BoxGeometry(L, 0.3, D / 10), k < 3 ? GOLD : k % 2 ? 0x17804a : GREEN, on(L / 2, (D * (k + 0.5)) / 10, 0.9 + k * 0.48)).add(new THREE.BoxGeometry(L, 0.9 + k * 0.48, 0.06), 0x4a5552, on(L / 2, (D * k) / 10 + 0.03, (0.9 + k * 0.48) / 2));
  for (let l = 6; l < L; l += 11) s.add(new THREE.BoxGeometry(1.2, 0.1, D * 1.08), 0xd8d4c8, on(l, D / 2, 3.3).multiply(new THREE.Matrix4().makeRotationX(Math.atan2(4.8, D) * (deep.x * way.y - deep.y * way.x > 0 ? 1 : -1))));
  for (let k = 0; k < 90; k++) { const m = on(r() * L, 0, 0), row = Math.floor(r() * 9), v = deep.clone().multiplyScalar((row + 0.5) / 10); person(m.elements[12] + v.x, y + 1.05 + row * 0.48, m.elements[14] + v.y); }

  // The pitch: mown stripes, white lines and goals, running the length of the bleachers.
  const O = move([-1282, 5850]), U = move([-1207.5, 5916.7]).sub(O).normalize(), V = new THREE.Vector2(U.y, -U.x), P = 94, W2 = 62, face = -Math.atan2(U.y, U.x); let top = y; for (let l = -P / 2; l <= P / 2; l += 6) for (let w = -W2 / 2; w <= W2 / 2; w += 6) top = Math.max(top, ground(O.x + U.x * l + V.x * w, O.y + U.y * l + V.y * w));
  const tile = (l: number, w: number, len: number, wide: number, h: number, color: number) => s.add(new THREE.BoxGeometry(len, 0.04, wide), color, at(O.x + U.x * l + V.x * w, top + h, O.y + U.y * l + V.y * w, 0, face)), line = (l: number, w: number, len: number, wide: number) => tile(l, w, len, wide, 0.12, 0xf4f6f0);
  for (let k = 0; k < 16; k++) tile(-P / 2 + (P * (k + 0.5)) / 16, 0, P / 16, W2 + 3, 0.09, k % 2 ? 0x4c8038 : 0x5b9143);
  for (const e of [-1, 1]) { line(0, (e * W2) / 2, P, 0.14); line((e * P) / 2, 0, 0.14, W2); for (const [d2, w] of [[16.5, 40.3], [5.5, 18.3]]) { line(e * (P / 2 - d2), 0, 0.14, w); for (const t of [-1, 1]) line(e * (P / 2 - d2 / 2), (t * w) / 2, d2, 0.14); } for (const t of [-1, 1]) s.add(new THREE.BoxGeometry(0.12, 2.44, 0.12), 0xffffff, at(O.x + (U.x * e * P) / 2 + V.x * t * 3.66, top + 1.3, O.y + (U.y * e * P) / 2 + V.y * t * 3.66, 0, face)); s.add(new THREE.BoxGeometry(0.12, 0.12, 7.44), 0xffffff, at(O.x + (U.x * e * P) / 2, top + 2.5, O.y + (U.y * e * P) / 2, 0, face)); }
  line(0, 0, 0.14, W2); for (let k = 0; k < 40; k++) { const t = (k / 40) * Math.PI * 2; s.add(new THREE.BoxGeometry(1.5, 0.04, 0.14), 0xf4f6f0, at(O.x + Math.cos(t) * 9.15, top + 0.12, O.y + Math.sin(t) * 9.15, 0, Math.PI / 2 - t)); }

  // Outfield wall with flags along it.
  const wall = new THREE.SplineCurve(WALL.map(move)).getPoints(60); wall.slice(1).forEach((p, i) => { const o = wall[i], l = p.distanceTo(o); if (onRoad((p.x + o.x) / 2, (p.y + o.y) / 2)) return; const m = at((p.x + o.x) / 2, y, (p.y + o.y) / 2, 0, -Math.atan2(p.y - o.y, p.x - o.x)); s.add(new THREE.BoxGeometry(l + 0.1, 2.9, 0.18), i % 6 < 3 ? GREEN : 0x0c5a31, m.clone().multiply(at(0, 1.35, 0))).add(new THREE.BoxGeometry(l + 0.1, 0.2, 0.24), GOLD, m.clone().multiply(at(0, 2.85, 0))); if (i % 5 === 2) { s.add(new THREE.CylinderGeometry(0.06, 0.08, 8, 6), 0xd9dcdc, m.clone().multiply(at(0, 4, 0))).add(new THREE.BoxGeometry(1.7, 1.05, 0.03), i % 2 ? GOLD : GREEN, m.clone().multiply(at(0.88, 7.4, 0))); } });
  const c = move([-1290, 5840]); for (const p of [[-1372, 5805], [-1242, 5762], [-1222, 5908], [-1346, 5926]] as P2[]) { const m = move(p); if (!onRoad(m.x, m.y)) lights(s, m.x, y, m.y, 36, Math.atan2(c.x - m.x, c.y - m.y)); }
  const solid = new THREE.Mesh(s.build(), painted()); solid.castShadow = solid.receiveShadow = true; group.add(solid);

  // Lettering: green on the white of the roof, white on the street banner and over the bleachers. One picture holds it all.
  const pic = document.createElement("canvas"); pic.width = 4096; pic.height = 1024; const g = pic.getContext("2d")!; g.scale(2, 2); g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#f6f5f0"; g.fillRect(0, 0, 2048, 170);
  const say = (t: string, x: number, v: number, px: number, col: string, wide: number) => { g.font = `italic 900 ${px}px "Arial Black", Arial, sans-serif`; g.fillStyle = col; g.fillText(t, x, v, wide); };
  say("ROWDIES", 330, 88, 118, "#0f6b3a", 520); say("WE STAND FOR SOCCER", 1024, 88, 92, "#0f6b3a", 840); say("ROWDIES", 1718, 88, 118, "#0f6b3a", 520);
  g.fillStyle = "#f3bf2c"; g.fillRect(0, 171, 2048, 170); g.fillStyle = "#0f6b3a"; g.fillRect(0, 171, 2048, 18); g.fillRect(0, 323, 2048, 18); for (const x of [512, 1536]) say("AL LANG STADIUM", x, 260, 118, "#0b5630", 940);
  g.fillStyle = "#0c5a31"; g.fillRect(0, 342, 2048, 170); say("AL LANG STADIUM", 640, 430, 124, "#ffffff", 1100); say("ST. PETE", 1660, 430, 124, "#f3bf2c", 640);
  const map = new THREE.CanvasTexture(pic); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const p: number[] = [], uv: number[] = [];
  // The real club crest takes the place of the lettering where this computer has it.
  void logo("Tampa Bay Rowdies").then((crest) => { if (!crest) return; g.fillStyle = "#f6f5f0"; g.fillRect(40, 0, 560, 170); g.fillRect(1448, 0, 560, 170); const green = inked(crest, "#0f6b3a"); fitLogo(g, green, 330, 85, 400, 160); fitLogo(g, green, 1718, 85, 400, 160); g.fillStyle = "#0c5a31"; g.fillRect(1300, 344, 748, 168); fitLogo(g, inked(crest, "#ffffff"), 1660, 428, 520, 156); map.needsUpdate = true; });
  /** One strip of the picture laid between two lines round the stand, read from the side it faces. */
  const print = (lo: At, hi: At, v0: number, v1: number, from: number, to: number, flip: boolean) => { for (let i = from; i < to; i++) { let e = (i - from) / (to - from), f = (i + 1 - from) / (to - from); if (flip) [e, f] = [1 - e, 1 - f]; const w = [spot(i, ...lo(i)), spot(i + 1, ...lo(i + 1)), spot(i + 1, ...hi(i + 1)), spot(i, ...hi(i))] as const; quad(p, w[0], w[1], w[2], w[3]); uv.push(e, v0, f, v0, f, v1, e, v0, f, v1, e, v1); } };
  const across = (t: number, shift: number): At => (i) => { const [u, h] = root(i), [v, k] = inner(i); return [u + (v - u) * t - 0.004, h + (k - h) * t - shift]; };
  print(across(0.12, 0.06), across(0.92, 0.06), 1 - 170 / 512, 1, 3, N - 3, false); print(flat(1.055, 8.9), flat(1.055, 11.5), 1 - 340 / 512, 1 - 172 / 512, 0, N, true);
  // The name on both closed ends too, where the course comes past.
  for (const [i, k] of [[0, 1], [N, N - 1]]) { const m = spot(i, 0.5, 0), n = spot(k, 0.5, 0), out = new THREE.Vector2(m[0] - n[0], m[2] - n[2]).normalize().multiplyScalar(0.55), near = spot(i, 0.42, 0), far = spot(i, 1, 0), [l, r2] = (far[0] - near[0]) * out.y - (far[2] - near[2]) * out.x > 0 ? [near, far] : [far, near], w = [[l, 2.5], [r2, 2.5], [r2, 4.9], [l, 4.9]].map(([q2, h]) => [(q2 as number[])[0] + out.x, y + (h as number), (q2 as number[])[2] + out.y]); quad(p, w[0], w[1], w[2], w[3]); uv.push(0.02, 0.01, 0.6, 0.01, 0.6, 0.325, 0.02, 0.01, 0.6, 0.325, 0.02, 0.325); }
  // The board behind the bleachers reads the right way from the street and from the field.
  for (const [w, l0, l1] of [[D + 0.3, 0, L], [D + 0.1, L, 0]]) { const a0 = on(l0, w, 0).elements, a1 = on(l1, w, 0).elements; quad(p, [a1[12], y + 3.7, a1[14]], [a0[12], y + 3.7, a0[14]], [a0[12], y + 7.3, a0[14]], [a1[12], y + 7.3, a1[14]]); uv.push(1, 0, 0, 0, 0, 0.33, 1, 0, 0, 0.33, 1, 0.33); }
  const words = new THREE.Mesh(mesh(p, uv), new THREE.MeshStandardMaterial({ map, roughness: 0.75, side: THREE.DoubleSide })); words.receiveShadow = true; group.add(words); return group;
}
