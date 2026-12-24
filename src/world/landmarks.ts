import * as THREE from "three";
import type { Course } from "../sim/course";
import { ARCH, ARENA, arena, BOLT } from "./arena";
import type { Building } from "./buildings";
import type { Heights } from "./ground";
import { at, Shape } from "./instances";
import { grow, painted, slab } from "./signs";
import { SITE, stadium } from "./stadium";
import type { Piece } from "./stream";

/** Positions below are metres east and south of this point; a course with another origin shifts them. */
const HOME = { lon: -82.62, lat: 27.821, mx: 98523.98, my: 110816.55 };
type P2 = [number, number];
const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
const glass = () => std({ color: 0x4d7482, roughness: 0.06, metalness: 0.65, flatShading: true }), WHITE = 0xf2f0ea;

const mover = (course: Course) => { const o = course.d.origin; return ([x, z]: P2): THREE.Vector2 => new THREE.Vector2((x / HOME.mx + HOME.lon - o.lon) * o.mx, -((-z / HOME.my + HOME.lat) - o.lat) * o.my); };
/** The map's buildings without the plain blocks that a landmark takes the place of. */
export function makeRoom(names: string[], list: Building[], course: Course): Building[] {
  if (names.includes("lightning")) return list.filter(({ p }) => { let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } x /= p.length / 2; z /= p.length / 2; return x < ARENA[0] || z < ARENA[1] || x > ARENA[2] || z > ARENA[3]; });
  if (!names.includes("allang")) return list; const at2 = SITE.map(mover(course));
  return list.filter(({ p }) => { let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } const n = p.length / 2; return !at2.some((c) => Math.hypot(x / n - c.x, z / n - c.y) < 12); });
}

/** The trees without those inside the arena, or between the road and the bolt on its plaza. */
export function thin(names: string[], trees: Int16Array, course: Course): Int16Array {
  if (!names.includes("lightning")) return trees; const u = course.d.treeUnit, ax = 2 * ARCH[0] - BOLT[0], az = 2 * ARCH[1] - BOLT[1], vx = BOLT[0] - ax, vz = BOLT[1] - az, l = vx * vx + vz * vz, keep: number[] = [];
  for (let i = 0; i < trees.length; i += 4) { const x = trees[i] * u, z = trees[i + 1] * u, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l)); if (Math.hypot(x - ax - vx * t, z - az - vz * t) > 13 && !(x > -112 && x < 36 && z > 9 && z < 162)) keep.push(trees[i], trees[i + 1], trees[i + 2], trees[i + 3]); }
  return Int16Array.from(keep);
}

/** The places people know the waterfront by, each modelled for itself. The first course gives the frame, and nothing stands on any of them. */
export function buildLandmarks(names: string[], list: Building[], courses: Course[], hts: Heights): Piece[] {
  const move = mover(courses[0]), poly = (p: P2[]) => p.map(move), out: Piece[] = [];
  const solid = (s: Shape) => { const m = new THREE.Mesh(s.build(), painted()); m.castShadow = m.receiveShadow = true; return m; };
  const add = (name: string, at2: P2, r: number, make: () => THREE.Object3D) => { if (!names.includes(name)) return; const c = move(at2); out.push({ x: c.x, z: c.y, r, own: true, mirror: true, make }); };
  const find = (re: RegExp) => list.find((b) => b.n && re.test(b.n)), outline = (b: Building) => { const v: THREE.Vector2[] = []; for (let i = 0; i < b.p.length; i += 2) v.push(new THREE.Vector2(b.p[i], b.p[i + 1])); return v; };
  const mid = (v: THREE.Vector2[]) => v.reduce((a, p) => a.add(p), new THREE.Vector2()).divideScalar(v.length);

  // ---- St. Pete Pier: the deck on its piles, the tilted lawn, and the five-level head with its wings of white mesh.
  add("pier", [-440, 5235], 250, () => {
    const s = new Shape(), Y = 2.0, deck = poly([[-595, 5266], [-581, 5265], [-408, 5264], [-292, 5268], [-211, 5263], [-203, 5247], [-223, 5234], [-282, 5194], [-338, 5244], [-396, 5244], [-487, 5224], [-485, 5235], [-525, 5226], [-528, 5215], [-569, 5206], [-569, 5216], [-609, 5207], [-607, 5197], [-684, 5180], [-672, 5197], [-662, 5201]]);
    slab(s, deck, Y - 0.7, Y, 0xb7b1a4, 0xcfc8ba);
    const inside = (x: number, z: number) => { let c = false; for (let i = 0, j = deck.length - 1; i < deck.length; j = i++) if (deck[i].y > z !== deck[j].y > z && x < ((deck[j].x - deck[i].x) * (z - deck[i].y)) / (deck[j].y - deck[i].y) + deck[i].x) c = !c; return c; }, a = move([-600, 5180]), b = move([-200, 5270]);
    for (let x = a.x; x < b.x; x += 9) for (let z = a.y; z < b.y; z += 7) if (inside(x, z)) s.add(new THREE.CylinderGeometry(0.42, 0.42, 7, 7), 0x8f8a7e, at(x, Y - 4, z));
    for (let i = 0; i < deck.length; i++) { const p = deck[i], q = deck[(i + 1) % deck.length], l = p.distanceTo(q), an = -Math.atan2(q.y - p.y, q.x - p.x); for (const h of [0.4, 0.75, 1.08]) s.add(new THREE.BoxGeometry(l, 0.045, 0.045), 0x8b9295, at((p.x + q.x) / 2, Y + h, (p.y + q.y) / 2, 0, an)); for (let k = 0; k < l; k += 2.6) s.add(new THREE.BoxGeometry(0.07, 1.1, 0.07), 0x8b9295, at(p.x + ((q.x - p.x) * k) / l, Y + 0.55, p.y + ((q.y - p.y) * k) / l)); }
    // Planted strips.
    for (const g of [[[-484, 5226], [-482, 5238], [-412, 5254], [-397, 5246]], [[-550, 5211], [-566, 5209], [-562, 5219], [-528, 5227]], [[-668, 5196], [-682, 5182], [-608, 5199], [-611, 5209]]] as P2[][]) { const v = poly(g), c = mid(v.map((p) => p.clone())); slab(s, v, Y, Y + 0.45, 0xa9a294, 0x4c6b34); for (let i = 0; i < 34; i++) { const p = v[i % v.length].clone().lerp(v[(i + 1) % v.length], (i * 0.37) % 1).lerp(c, 0.15 + ((i * 0.61) % 1) * 0.8), h = 0.6 + ((i * 0.73) % 1); s.add(new THREE.IcosahedronGeometry(h, 1), [0x55773a, 0x6d8a44, 0x486a3c][i % 3], at(p.x, Y + 0.4 + h * 0.4, p.y, 0, 0, 0, 1, 0.8, 1)); } }
    // The tilted lawn climbs towards its western end, with steps for seats along the high side.
    const lawn = poly([[-662, 5201], [-624, 5234], [-604, 5257], [-637, 5257]]), hi = [4.4, 1.6, 0.4, 3.4], tri: number[] = [], q = (i: number, up: boolean) => [lawn[i].x, up ? Y + hi[i] : Y - 0.5, lawn[i].y];
    tri.push(...q(0, true), ...q(2, true), ...q(1, true), ...q(0, true), ...q(3, true), ...q(2, true)); const top = new THREE.BufferGeometry(); top.setAttribute("position", new THREE.Float32BufferAttribute(tri, 3)); top.computeVertexNormals(); s.add(top, 0x68853f);
    const side: number[] = []; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; side.push(...q(i, false), ...q(i, true), ...q(j, true), ...q(i, false), ...q(j, true), ...q(j, false)); side.push(...q(i, false), ...q(j, true), ...q(i, true), ...q(i, false), ...q(j, false), ...q(j, true)); } const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(side, 3)); sg.computeVertexNormals(); s.add(sg, 0xd9d4c8);
    slab(s, poly([[-343, 5256], [-306, 5228], [-297, 5233], [-280, 5206], [-266, 5215], [-268, 5238]]), Y, Y + 0.3, 0xcfcabd, 0x68853f);
    // Pier head.
    const H = poly([[-263.2, 5248.8], [-256.2, 5220.5], [-230.3, 5233.6], [-241, 5258.3]]), hub = mid(H.map((p) => p.clone())), F = 4.3, group = new THREE.Group(), win = new Shape();
    for (let f = 0; f <= 4; f++) { const w = grow(H, f === 4 ? 5.5 : 2.2 + (f % 2) * 1.6); slab(s, w, Y + f * F - 0.35, Y + f * F, WHITE, 0xdedacf); if (f) for (let i = 0; i < w.length; i++) { const p = w[i], n = w[(i + 1) % w.length], l = p.distanceTo(n), an = -Math.atan2(n.y - p.y, n.x - p.x); for (const h of [0.5, 1.05]) s.add(new THREE.BoxGeometry(l, 0.05, 0.05), 0xb8bdbf, at((p.x + n.x) / 2, Y + f * F + h, (p.y + n.y) / 2, 0, an)); for (let k = 0; k < l; k += 1.7) s.add(new THREE.BoxGeometry(0.05, 1.05, 0.05), 0xb8bdbf, at(p.x + ((n.x - p.x) * k) / l, Y + f * F + 0.52, p.y + ((n.y - p.y) * k) / l)); } if (f < 4) slab(win, f === 0 ? grow(H, -6) : grow(H, -1.2), Y + f * F, Y + f * F + F - 0.35, 0xffffff); }
    for (const c of grow(H, 1.4)) s.add(new THREE.CylinderGeometry(0.32, 0.32, F * 4, 8), WHITE, at(c.x, Y + F * 2, c.y));
    // Sloping white wings on the two long sides and stairs zigzagging up the west face.
    for (const [i, t] of [[1, 7], [3, 7]] as const) { const p = grow(H, 3.4)[i], n = grow(H, 3.4)[(i + 1) % 4], d = new THREE.Vector2(n.y - p.y, -(n.x - p.x)).normalize().multiplyScalar(new THREE.Vector2(n.y - p.y, -(n.x - p.x)).dot(p.clone().sub(hub)) > 0 ? 1 : -1); for (let k = 0; k <= 16; k++) { const b0 = p.clone().lerp(n, k / 16), t0 = b0.clone().addScaledVector(d, t * (1 - k / 22)), y0 = Y + F * 1.0, y1 = Y + F * 4.5, l = Math.hypot(t0.x - b0.x, y1 - y0, t0.y - b0.y); const m = new THREE.Matrix4().compose(new THREE.Vector3((b0.x + t0.x) / 2, (y0 + y1) / 2, (b0.y + t0.y) / 2), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(t0.x - b0.x, y1 - y0, t0.y - b0.y).normalize()), new THREE.Vector3(1, 1, 1)); s.add(new THREE.BoxGeometry(0.09, l, 0.22), 0xffffff, m); } }
    const w0 = grow(H, 3)[3], w1 = grow(H, 3)[0]; for (let f = 0; f < 4; f++) for (let k = 0; k < 14; k++) { const p = w0.clone().lerp(w1, 0.15 + 0.7 * (f % 2 ? 1 - k / 14 : k / 14)).add(w0.clone().sub(hub).normalize().multiplyScalar(2.4)); s.add(new THREE.BoxGeometry(1.1, 0.12, 2.4), 0xe4e1d8, at(p.x, Y + f * F + (k * F) / 14 + 0.2, p.y, 0, -Math.atan2(w1.y - w0.y, w1.x - w0.x))); }
    // Rooftop bar: thatch and umbrellas.
    for (let i = 0; i < 9; i++) { const a2 = i * 2.4, r = 3 + (i % 3) * 3.6, x = hub.x + Math.cos(a2) * r, z = hub.y + Math.sin(a2) * r; s.add(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 5), 0x8a7355, at(x, Y + F * 4 + 1.3, z)).add(new THREE.ConeGeometry(1.9, 0.9, 9), i % 3 ? 0xb99a5e : 0x2f8f9c, at(x, Y + F * 4 + 2.8, z)); }
    s.add(new THREE.BoxGeometry(11, 0.35, 8), 0xf6f4ee, at(hub.x, Y + F * 4 + 3.7, hub.y, 0, 0.45)); group.add(solid(s), new THREE.Mesh(win.build(), glass())); return group;
  });

  // ---- Bending Arc: a net of blue and white knotted rope, hung over the lawn from five masts.
  add("arc", [-870, 5205], 70, () => {
    const g = new THREE.Group(), c = move([-870, 5205]), y0 = Math.max(hts.at(c.x, c.y), 0.8), s = new Shape(), LX = 58, LZ = 19, masts: P2[] = [[-60, -12], [-20, 23], [22, -23], [60, 14], [0, -25]];
    for (const [x, z] of masts) s.add(new THREE.CylinderGeometry(0.16, 0.34, 23, 9), 0xe8e8e4, at(c.x + x, y0 + 11.5, c.y + z)); g.add(solid(s));
    const NX = 90, NZ = 34, pos: number[] = [], col: number[] = [], v = (i: number, j: number) => { const u = (i / NX) * 2 - 1, w = (j / NZ) * 2 - 1, wide = LZ * (0.62 + 0.38 * Math.cos(u * 2.2)) + 4 * Math.sin(u * 5), arch = Math.abs(Math.sin((u + 1) * Math.PI * 1.5)); return [c.x + u * LX, y0 + 8.5 + 9.5 * arch * (1 - w * w * 0.75) + 2.2 * Math.cos(w * 5 + u * 3), c.y + w * wide + 5 * Math.sin(u * 2.4)]; }, tone = (i: number, j: number) => new THREE.Color().setHSL(0.56 + 0.05 * Math.sin(i * 0.12), 0.65, j % 9 < 3 ? 0.86 : 0.42 + 0.14 * Math.sin(i * 0.2 + j * 0.4));
    for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) for (const [a, b] of [[i + 1, j], [i, j + 1]]) { if (a > NX || b > NZ) continue; pos.push(...v(i, j), ...v(a, b)); col.push(...tone(i, j).toArray(), ...tone(a, b).toArray()); }
    for (const [x, z] of masts) { const i = Math.round(((x / LX + 1) / 2) * NX), e = v(Math.min(NX, Math.max(0, i)), z > 0 ? NZ : 0); pos.push(c.x + x, y0 + 22.6, c.y + z, ...e); col.push(1, 1, 1, 1, 1, 1); }
    const n = new THREE.BufferGeometry(); n.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); n.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.add(new THREE.LineSegments(n, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 })));
    const f: number[] = [], fc: number[] = [], fi: number[] = []; for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) { f.push(...v(i, j)); fc.push(...tone(i, j).toArray()); if (i < NX && j < NZ) { const k = i * (NZ + 1) + j; fi.push(k, k + 1, k + NZ + 1, k + NZ + 1, k + 1, k + NZ + 2); } }
    const cloth = new THREE.BufferGeometry(); cloth.setAttribute("position", new THREE.Float32BufferAttribute(f, 3)); cloth.setAttribute("color", new THREE.Float32BufferAttribute(fc, 3)); cloth.setIndex(fi); cloth.computeVertexNormals(); g.add(new THREE.Mesh(cloth, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }))); return g;
  });

  // ---- The Dalí: a concrete vault with a glass wave of triangles breaking out of it.
  const dali = find(/Salvador Dal/);
  if (dali) add("dali", [-1121, 6084], 40, () => {
    const g = new THREE.Group(), v = outline(dali), c = mid(v.map((p) => p.clone())), y = dali.y, s = new Shape(), E = new THREE.Vector2(14, -4);
    const blob = (x: number, z: number, sx: number, h: number, sz: number, base: number) => { const b = new THREE.IcosahedronGeometry(1, 3), p = b.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), t = p.getY(i), k = 1 + 0.14 * Math.sin(a * 2 + t * 3.2) + 0.07 * Math.sin(a * 3 - t * 2); p.setXYZ(i, p.getX(i) * k * sx, base + (t + 0.55) * h * 0.65, p.getZ(i) * k * sz); } b.computeVertexNormals(); for (const m of [glass(), std({ color: 0xdfe7e9, wireframe: true, roughness: 0.4 })]) { const o2 = new THREE.Mesh(b.clone(), m); o2.position.set(x, y, z); if (m.wireframe) o2.scale.setScalar(1.004); else o2.castShadow = true; g.add(o2); } };
    blob(c.x + E.x, c.y + E.y, 9, 21, 12, 0); blob(c.x + E.x * 0.45, c.y - 21, 8, 13, 7, 0);
    // Board-marked joints in the concrete, the doorway, and the melting bench in the garden.
    for (let i = 0; i < v.length; i++) { const p = v[i], q = v[(i + 1) % v.length], l = p.distanceTo(q), an = -Math.atan2(q.y - p.y, q.x - p.x); if (l < 6) continue; for (let h = 3; h < 17; h += 2.8) s.add(new THREE.BoxGeometry(l, 0.06, 0.08), 0x8f8c84, at((p.x + q.x) / 2, y + h, (p.y + q.y) / 2, 0, an)); }
    for (let i = 0; i < 26; i++) { const a = i * 0.55, r = 1 + i * 0.13; s.add(new THREE.BoxGeometry(0.22, 1 + i * 0.09, 0.7), 0xd8d3c6, at(c.x + 26 + Math.cos(a) * r, y + 0.5 + i * 0.05, c.y + 9 + Math.sin(a) * r, 0, -a)); } g.add(solid(s)); return g;
  });

  // ---- The Vinoy: the bell tower over the entrance, arcades along the porch and its iron finials.
  const vinoy = find(/Vinoy Resort/);
  if (vinoy) add("vinoy", [-986, 4734], 75, () => {
    const s = new Shape(), y = vinoy.y, c = move([-999, 4749]), PINK = 0xf3c9b6, TILE = 0x93503d, h = 23;
    s.add(new THREE.CylinderGeometry(5.2, 5.4, h + 9, 6), PINK, at(c.x, y + (h + 9) / 2, c.y)).add(new THREE.CylinderGeometry(6, 6, 0.7, 6), 0xf3e6d2, at(c.x, y + h + 3, c.y)).add(new THREE.CylinderGeometry(6, 5.7, 0.7, 6), 0xf3e6d2, at(c.x, y + h + 9, c.y)).add(new THREE.ConeGeometry(6.2, 4.6, 6), TILE, at(c.x, y + h + 11.6, c.y)).add(new THREE.CylinderGeometry(0.06, 0.1, 5, 5), 0x3a3f42, at(c.x, y + h + 16, c.y));
    for (let i = 0; i < 6; i++) { const a = (i + 0.5) * Math.PI / 3; s.add(new THREE.BoxGeometry(2, 3.4, 0.3), 0x31454d, at(c.x + Math.sin(a) * 4.55, y + h + 6, c.y + Math.cos(a) * 4.55, 0, a)).add(new THREE.CylinderGeometry(1, 1, 0.3, 12, 1, false, 0, Math.PI).rotateX(-Math.PI / 2).rotateZ(Math.PI / 2), 0x31454d, at(c.x + Math.sin(a) * 4.55, y + h + 7.7, c.y + Math.cos(a) * 4.55, 0, a)); }
    for (const p of outline(vinoy)) s.add(new THREE.CylinderGeometry(0.5, 0.7, 1.4, 6), 0xf3e6d2, at(p.x, y + h + 0.6, p.y)); return solid(s);
  });

  // ---- Museum of Fine Arts: a cream portico along the street.
  const mfa = find(/Museum of Fine Arts/);
  if (mfa) add("mfa", [-1174, 5174], 50, () => {
    const s = new Shape(), y = mfa.y, v = outline(mfa); let area = 0; v.forEach((p, i) => { const q = v[(i + 1) % v.length]; area += p.x * q.y - q.x * p.y; }); const sg = area > 0 ? 1 : -1;
    for (let i = 0; i < v.length; i++) { const p = v[i], q = v[(i + 1) % v.length], l = p.distanceTo(q); if (l < 13) continue; const ux = (q.x - p.x) / l, uz = (q.y - p.y) / l, nx = uz * sg, nz = -ux * sg, an = -Math.atan2(uz, ux), n = Math.round(l / 3.6); for (let k = 0; k <= n; k++) { const x = p.x + ux * l * (k / n) + nx * 2, z = p.y + uz * l * (k / n) + nz * 2; s.add(new THREE.CylinderGeometry(0.36, 0.44, 7, 10), 0xf7f1e2, at(x, y + 3.6, z)).add(new THREE.BoxGeometry(1.05, 0.3, 1.05), 0xf7f1e2, at(x, y + 7.2, z)).add(new THREE.BoxGeometry(1.05, 0.3, 1.05), 0xe9e2d1, at(x, y + 0.15, z)); } s.add(new THREE.BoxGeometry(l + 1, 0.9, 2.6), 0xf3ecdb, at((p.x + q.x) / 2 + nx * 1.1, y + 7.8, (p.y + q.y) / 2 + nz * 1.1, 0, an)); for (let k = 0.5; k < n; k++) s.add(new THREE.BoxGeometry(1.7, 3.6, 0.1), 0x3b4a4f, at(p.x + ux * l * (k / n) + nx * 0.06, y + 3, p.y + uz * l * (k / n) + nz * 0.06, 0, an)); }
    return solid(s);
  });

  // ---- Al Lang Stadium, between the two legs of the waterfront course.
  if (names.includes("lightning")) out.push({ x: -35, z: 85, r: 110, own: true, mirror: true, make: () => arena(Math.max(hts.at(-112, 85), hts.at(-30, 164), 1.6), (x, z) => hts.at(x, z)) });
  add("allang", [-1290, 5840], 95, () => { const c = move([-1290, 5840]), room = courses[0].d.roadHalfWidth + 6; return stadium(move, Math.max(hts.at(c.x, c.y), 1), (x, z) => hts.at(x, z), (x, z) => courses.some(({ d }) => d.x.some((q, k) => Math.hypot(q - x, d.z[k] - z) < room))); });

  // ---- Mahaffey Theater: the curved glass lobby facing the bay.
  add("mahaffey", [-1155, 5965], 30, () => { const g = new THREE.Group(), c = move([-1156, 5972]), y = Math.max(hts.at(c.x, c.y), 1), b = new THREE.CylinderGeometry(15, 15, 17, 22, 5), s = new Shape(), m = new THREE.Mesh(b, glass()); m.position.set(c.x, y + 8.5, c.y); m.castShadow = true; g.add(m); for (let i = 0; i < 22; i++) { const a = (i / 22) * 6.283; s.add(new THREE.BoxGeometry(0.22, 17.4, 0.22), WHITE, at(c.x + Math.sin(a) * 15.05, y + 8.7, c.y + Math.cos(a) * 15.05)); } s.add(new THREE.CylinderGeometry(16.6, 16.6, 0.8, 28), WHITE, at(c.x, y + 17.4, c.y)); g.add(solid(s)); return g; });

  // ---- Vinoy Golf Club on Snell Isle: its square tower with a tiled cap.
  const club = find(/Vinoy Golf Club/);
  if (club) add("golf", [-72, 2641], 30, () => { const s = new Shape(), c = move([-60, 2640]), y = club.y, C = 0xf0e2c4; s.add(new THREE.BoxGeometry(6, 18, 6), C, at(c.x, y + 9, c.y, 0, 0.75)).add(new THREE.BoxGeometry(6.8, 0.5, 6.8), 0xfaf3e0, at(c.x, y + 13.4, c.y, 0, 0.75)).add(new THREE.ConeGeometry(5.2, 3.2, 4), 0x93503d, at(c.x, y + 19.6, c.y, 0, 0.75 + Math.PI / 4)); for (let i = 0; i < 4; i++) { const a = 0.75 + (i * Math.PI) / 2; for (const u of [-1.2, 1.2]) s.add(new THREE.BoxGeometry(1.5, 2.8, 0.2), 0x33464c, at(c.x + Math.sin(a) * 3.02 + Math.cos(a) * u, y + 15.6, c.y + Math.cos(a) * 3.02 - Math.sin(a) * u, 0, a)); } return solid(s); });

  // ---- Light aircraft parked at Albert Whitted Airport.
  add("airport", [-820, 6150], 90, () => { const s = new Shape(); for (let i = 0; i < 9; i++) { const c = move([-900 + (i % 5) * 17, 6135 + Math.floor(i / 5) * 24]), y = Math.max(hts.at(c.x, c.y), 1), m = at(c.x, y, c.y, 0, 0.4 + (i % 3) * 0.12), k = [0xb8322a, 0x23599a, 0x2c7a55][i % 3]; const part = (g: THREE.BufferGeometry, col: number, x: number, h: number, z: number) => s.add(g, col, m.clone().multiply(at(x, h, z))); part(new THREE.CylinderGeometry(0.55, 0.28, 6.4, 8).rotateX(Math.PI / 2), WHITE, 0, 1.4, 0); part(new THREE.BoxGeometry(10.4, 0.14, 1.4), WHITE, 0, 2.15, 0.9); part(new THREE.BoxGeometry(3.2, 0.1, 0.8), WHITE, 0, 1.6, -3); part(new THREE.BoxGeometry(0.1, 1.5, 0.95), k, 0, 2.2, -3); part(new THREE.BoxGeometry(1.14, 0.25, 5), k, 0, 1.4, 0); part(new THREE.BoxGeometry(1, 0.55, 1.5), 0x33464c, 0, 1.9, 0.9); part(new THREE.BoxGeometry(0.12, 1.9, 0.05), 0x26292b, 0, 1.4, 3.3); for (const x of [-1, 1]) part(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 8).rotateZ(Math.PI / 2), 0x26292b, x, 0.25, 0.7); } return solid(s); });
  return out;
}
