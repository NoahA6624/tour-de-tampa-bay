import * as THREE from "three";
import { rng } from "../sim/profiles";
import { R, REAR, tube, wheelGeometry } from "./bikes3d";
import { BUS_AXLES, bodyPaint, busBody, busParts, livery, titles, TRUCK_AXLES, TRUCK_TYRE, truckBody, truckParts, TYRE } from "./bus3d";
import { buildPeople, type Person, type Stance } from "./crew";
import { bikePaint, bikeParts, stillBike } from "./cyclist";
import { SHADOW_LAYER, simplify } from "./detail";
import { HEAD } from "./furniture";
import { Heights, type SideRoad } from "./ground";
import { at, Shape } from "./instances";
import { kitById, type Kit } from "./kits";
import { fitLogo, isTall, sponsorArt } from "./logos";
import { BUS, clearance, park, TRUCK, type Bay, type Site } from "./paddock";
import { paint } from "./patterns";
import { emblem } from "./rider";
import { cutRoads } from "./road";
import { contrast, lines, teamBike, type TitleSponsor } from "./teams";
import type { CourseFiles } from "./world";

/** Where one rider warms up: position, and the way the bike points. */
export interface Stand { x: number; y: number; z: number; tx: number; tz: number }
export interface Place { bay: Bay; kit: string; stands: Stand[]; /** A point in the bay: along the bus to its nose, out from its side, and up. */ at(along: number, out: number, up: number, to?: THREE.Vector3): THREE.Vector3 }

/** Copies of shapes gathered into one mesh. They must be vertex colored. */
function gather(list: [THREE.BufferGeometry, THREE.Matrix4][]) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], v = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const [g, m] of list) { const o = pos.length / 3, P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color; nm.getNormalMatrix(m); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); pos.push(v.x, v.y, v.z); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z); col.push(C.getX(i), C.getY(i), C.getZ(i)); } const n = g.index ? g.index.count : P.count; for (let i = 0; i < n; i++) idx.push(o + (g.index ? g.index.getX(i) : i)); }
  const o = new THREE.BufferGeometry(); o.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); o.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); o.setIndex(idx); return o;
}

/** One plain shape that casts the shadows of everything in a group, so the detailed ones do not have to be drawn twice. */
function caster(list: THREE.Object3D[], cell: number) {
  const pos: number[] = [], idx: number[] = [], v = new THREE.Vector3(); for (const o of list) o.traverse((q) => { const m = q as THREE.Mesh; if (!m.isMesh) return; m.updateMatrix(); const P = m.geometry.attributes.position, I = m.geometry.index, n = pos.length / 3; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrix); pos.push(v.x, v.y, v.z); } for (let i = 0; i < (I ? I.count : P.count); i++) idx.push(n + (I ? I.getX(i) : i)); });
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const c = new THREE.Mesh(simplify(g, cell), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); c.layers.set(SHADOW_LAYER); c.castShadow = true;
  // The sun looks up shadows 5 cm off the surface, which would hide the shadow of a shoe. Lowering the shape by as much brings it back.
  c.position.y = -0.05; return c;
}
/** A stationary trainer: a folding stand that holds the rear axle, a roller with a flywheel under the tire, and a block for the front wheel. */
function trainer() {
  const s = new Shape(), dark = "#1c1f22", grey = "#6f767b", z = REAR; for (const x of [-1, 1]) {
    tube(s, [x * 0.085, R, z], [x * 0.2, 0.2, z - 0.02], 0.016, 0.018, grey); tube(s, [x * 0.2, 0.2, z - 0.02], [x * 0.33, 0.025, z + 0.24], 0.019, 0.016, dark); tube(s, [x * 0.2, 0.2, z - 0.02], [x * 0.33, 0.025, z - 0.36], 0.019, 0.016, dark);
    s.add(new THREE.CylinderGeometry(0.028, 0.028, 0.06, 14), "#c23b22", at(x * 0.11, R, z, 0, 0, Math.PI / 2)); for (const q of [0.24, -0.36]) s.add(new THREE.BoxGeometry(0.075, 0.03, 0.06), "#0f1011", at(x * 0.33, 0.015, z + q));
  }
  tube(s, [-0.33, 0.03, z - 0.36], [0.33, 0.03, z - 0.36], 0.016, 0.016, dark); tube(s, [-0.33, 0.03, z + 0.24], [0.33, 0.03, z + 0.24], 0.016, 0.016, dark); for (const x of [-0.07, 0.07]) tube(s, [x, 0.04, z - 0.36], [x, 0.1, z - 0.27], 0.012, 0.012, dark);
  s.add(new THREE.CylinderGeometry(0.03, 0.03, 0.17, 18), "#c4c9cc", at(0, 0.105, z - 0.268, 0, 0, Math.PI / 2)); s.add(new THREE.CylinderGeometry(0.088, 0.088, 0.045, 28), "#33383c", at(0.13, 0.115, z - 0.268, 0, 0, Math.PI / 2)); s.add(new THREE.TorusGeometry(0.07, 0.008, 6, 24).rotateY(Math.PI / 2), "#c23b22", at(0.153, 0.115, z - 0.268)); s.add(new THREE.CapsuleGeometry(0.065, 0.06, 6, 16), dark, at(-0.14, 0.115, z - 0.268, 0, 0, Math.PI / 2));
  // The block lifts the front wheel level with the rear one.
  for (const x of [-1, 1]) s.add(new THREE.BoxGeometry(0.05, 0.075, 0.34), "#24282b", at(x * 0.043, 0.037, 0.585)); for (const q of [-1, 1]) s.add(new THREE.BoxGeometry(0.15, 0.05, 0.07), "#24282b", at(0, 0.025, 0.585 + q * 0.19)); return s.build();
}
/** A steel crowd barrier. */
function barrier() {
  const s = new Shape(), c = "#aeb4b7", w = 1.1; for (const x of [-w, w]) { tube(s, [x, 0.06, 0], [x, 1.08, 0], 0.019, 0.019, c, 1, 8); tube(s, [x * 0.92, 0.02, -0.3], [x * 0.92, 0.02, 0.3], 0.017, 0.017, c, 1, 6); tube(s, [x * 0.92, 0.02, 0], [x * 0.92, 0.2, 0], 0.017, 0.017, c, 1, 6); }
  for (const y of [1.08, 0.2]) tube(s, [-w, y, 0], [w, y, 0], 0.019, 0.019, c, 1, 8); for (let i = 1; i < 16; i++) tube(s, [-w + (i * 2 * w) / 16, 0.2, 0], [-w + (i * 2 * w) / 16, 1.08, 0], 0.0075, 0.0075, c, 1, 5); return s.build();
}
/** Mats, cool boxes, chairs and tools around one bus. Local axes are the bus's: +z to the nose, -x out over the riders. */
function clutter(k: Kit, n: number, gap: number, mid: number) {
  const s = new Shape(), box = (w: number, h: number, l: number, c: string, x: number, y: number, z: number, ry = 0) => s.add(new THREE.BoxGeometry(w, h, l), c, at(x, y, z, 0, ry)), long = n * gap + 0.5;
  box(2.55, 0.014, long, "#1d2022", -1.85, 0.007, mid); for (const q of [-1, 1]) { box(2.55, 0.016, 0.07, k.accent, -1.85, 0.008, mid + q * (long / 2 - 0.06)); box(0.07, 0.016, long, k.accent, -1.85 + q * 1.24, 0.008, mid); }
  // Cool box with its lid ajar, bottles, a tool case, a track pump and two folding chairs.
  const cool = (x: number, z: number, ry: number, c: string) => { box(0.42, 0.34, 0.62, c, x, 0.19, z, ry); box(0.45, 0.07, 0.66, "#f1f3f2", x, 0.39, z, ry); box(0.03, 0.03, 0.4, "#d9dddd", x - 0.23, 0.3, z, ry); }; cool(-0.5, 5.35, 0.1, k.base); cool(-0.62, -5.45, -0.12, "#e6e9e8");
  for (let i = 0; i < 6; i++) { const x = -1.15 - (i % 3) * 0.1, z = 5.2 + Math.floor(i / 3) * 0.1; s.add(new THREE.CylinderGeometry(0.036, 0.036, 0.17, 12), i % 2 ? k.accent : "#f3f5f4", at(x, 0.1, z)); s.add(new THREE.CylinderGeometry(0.02, 0.034, 0.045, 10), "#202326", at(x, 0.205, z)); } box(0.38, 0.03, 0.28, "#2b2f32", -1.25, 0.015, 5.25);
  box(0.34, 0.22, 0.6, "#a3161b", -3.55, 0.12, -5.2, 0.5); box(0.35, 0.03, 0.61, "#c9cdce", -3.55, 0.17, -5.2, 0.5); box(0.03, 0.03, 0.22, "#22262a", -3.55, 0.27, -5.2, 0.5);
  s.add(new THREE.CylinderGeometry(0.024, 0.024, 0.6, 12), k.base, at(-0.55, 0.33, -4.85)); box(0.1, 0.02, 0.26, "#202326", -0.55, 0.02, -4.85); box(0.03, 0.03, 0.3, "#202326", -0.55, 0.68, -4.85);
  for (const [x, z, r] of [[-3.7, 5.55, 2.5], [-3.95, 4.75, 1.9]]) { const m = at(x, 0, z, 0, r), put = (a: [number, number, number], b: [number, number, number]) => { const A = new THREE.Vector3(...a).applyMatrix4(m), B = new THREE.Vector3(...b).applyMatrix4(m); tube(s, A.toArray(), B.toArray(), 0.011, 0.011, "#b9bec1", 1, 6); }; for (const q of [-0.24, 0.24]) { put([q, 0.01, 0.24], [q, 0.44, -0.22]); put([q, 0.01, -0.26], [q, 0.44, 0.22]); put([q, 0.44, -0.2], [q, 0.92, -0.32]); put([q, 0.62, -0.24], [q, 0.62, 0.2]); put([q, 0.62, 0.2], [q, 0.44, 0.22]); } s.add(new THREE.BoxGeometry(0.47, 0.012, 0.44), k.base, m.clone().multiply(at(0, 0.44, 0))); s.add(new THREE.BoxGeometry(0.47, 0.42, 0.012), k.base, m.clone().multiply(at(0, 0.72, -0.27, -0.25))); }
  // Stage notes taped up beside the door.
  for (const [z, y] of [[2.86, 1.56], [2.6, 1.55]]) { const p = (w: number, h: number, c: string, up: number, d: number) => s.add(new THREE.PlaneGeometry(w, h), c, at(-0.004 - d, y + up, z, 0, -Math.PI / 2)); p(0.21, 0.297, "#f6f7f4", 0, 0); p(0.15, 0.02, "#30363a", 0.11, 0.002); for (let i = 0; i < 8; i++) p(0.12 + (i % 3) * 0.02, 0.007, "#8f979b", 0.07 - i * 0.022, 0.002); }
  // Repair stand.
  tube(s, [-2.9, 0.02, -5.2], [-2.9, 1.02, -5.2], 0.022, 0.018, k.base, 1, 10); for (const a of [0.4, 2.5, 4.6]) tube(s, [-2.9, 0.2, -5.2], [-2.9 + Math.cos(a) * 0.45, 0.02, -5.2 + Math.sin(a) * 0.45], 0.014, 0.014, "#33383c", 1, 6); tube(s, [-2.9, 1.02, -5.2], [-2.9, 1.0, -4.93], 0.018, 0.022, "#33383c", 1, 8);
  // Flag pole.
  tube(s, [-4.1, 0, 5.9], [-4.1, 3.5, 5.9], 0.022, 0.012, "#e2e5e5", 1, 8); box(0.5, 0.03, 0.06, "#2b2f32", -4.1, 0.02, 5.9); box(0.06, 0.03, 0.5, "#2b2f32", -4.1, 0.02, 5.9);
  return s.build();
}
const canvas = (w: number, h: number, f: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement("canvas"); c.width = w; c.height = h; f(c.getContext("2d")!); return c; }, textured = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
/** Letters that fit a width. */
const word = (g: CanvasRenderingContext2D, t: string, x: number, y: number, w: number, px: number, col: string, rim?: string) => { do g.font = HEAD.replace("900 ", `900 ${px--}px `); while (g.measureText(t).width > w && px > 8); g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; if (rim) { g.strokeStyle = rim; g.lineWidth = px * 0.12; g.strokeText(t, x, y); } g.fillStyle = col; g.fillText(t, x, y); };

/** Staff shirt: plain team color with the name and emblem on the chest and the title large on the back. The lowest strip is the shorts. */
const SPACES = [[256, 0.74, 250, 62], [768, 0.72, 280, 84]];   // for a title sponsor: middle, width and height on chest and back
/** A logo in a box, with the name beside it when it is too tall to read alone. */
const sign = (g: CanvasRenderingContext2D, i: HTMLCanvasElement, q: TitleSponsor, x: number, y: number, w: number, h: number) => { const mark = isTall(i) ? Math.min(w * 0.36, (h * i.width) / i.height) : 0; fitLogo(g, i, mark ? x + (mark - w) / 2 : x, y, mark || w, h); if (mark) { const t = lines(q.name); t.forEach((l, n) => word(g, l, x + mark / 2 + 2, y + (n - (t.length - 1) / 2) * h * 0.5, w - mark - 6, t.length > 1 ? h * 0.48 : h * 0.8, q.colors[1])); } };
/** Height of the second sponsor on the back, just above the hem. */
const LOW = 0.31;
const shirts = new Map<string, THREE.CanvasTexture>();
function shirt(id: string, shorts: string) {
  const key = `${id}/${shorts}`, made = shirts.get(key); if (made) return made; const team = !id.startsWith("#"), k = team ? kitById(id) : null, { big, small, sponsor, second } = k ? titles(k) : { big: "", small: "", sponsor: undefined, second: undefined };
  const c = canvas(k ? 1024 : 64, k ? 512 : 64, (g) => {
    const W = g.canvas.width, H = g.canvas.height, Y = (v: number) => (1 - v) * H; g.fillStyle = k ? k.base : id; g.fillRect(0, 0, W, H); if (!k) { const n = parseInt(id.slice(1), 16) % 5; if (n < 2) { g.fillStyle = n ? "rgba(255,255,255,.75)" : "rgba(10,20,40,.5)"; for (let y = 6; y < 58; y += 12) g.fillRect(0, y, W, 5); } }
    else { g.fillStyle = k.accent; for (const x of [0, 512, 1024]) { g.fillRect(x - 46, 0, 92, H * 0.9); g.fillStyle = k.trim ?? k.accent; g.fillRect(x - 52, 0, 6, H * 0.9); g.fillRect(x + 46, 0, 6, H * 0.9); g.fillStyle = k.accent; } if (sponsor) { for (const [x, y, w, h] of SPACES) { g.fillStyle = sponsor.colors[0]; g.fillRect(x - w / 2, Y(y) - h / 2, w, h); word(g, big, x, Y(y), w - 20, h * 0.8, sponsor.colors[1]); } } else { word(g, k.short, 256, Y(0.74), 250, 52, k.text, k.edge); word(g, big, 768, Y(0.74), 290, 74, k.text, k.edge); } word(g, sponsor ? k.short : small || k.short, 768, Y(0.6), 250, 34, contrast(k.id, k.base)); }
    if (second) { g.fillStyle = second.colors[0]; g.fillRect(768 - 105, Y(LOW) - 22, 210, 44); word(g, second.name.toUpperCase(), 768, Y(LOW), 196, 34, second.colors[1]); }
    g.fillStyle = shorts; g.fillRect(0, Y(0.075), W, H);
  }), t = textured(c); shirts.set(key, t);
  if (k) void emblem(k).then((i) => { if (i) { const g = c.getContext("2d")!; g.drawImage(i, 256 - 46, 512 * 0.36, 92, 112); g.drawImage(i, 768 - 40, 512 * 0.445, 80, 98); t.needsUpdate = true; } });
  if (sponsor?.logo) void sponsorArt(sponsor.logo).then((i) => { if (i) { const g = c.getContext("2d")!; for (const [x, y, w, h] of SPACES) { g.fillStyle = sponsor.colors[0]; g.fillRect(x - w / 2, (1 - y) * 512 - h / 2, w, h); sign(g, i, sponsor, x, (1 - y) * 512, w - 14, h - 8); } t.needsUpdate = true; } });
  if (second?.logo) void sponsorArt(second.logo).then((i) => { if (i) { const g = c.getContext("2d")!; g.fillStyle = second.colors[0]; g.fillRect(768 - 105, (1 - LOW) * 512 - 22, 210, 44); sign(g, i, second, 768, (1 - LOW) * 512, 198, 40); t.needsUpdate = true; } }); return t;
}
/** A tall flag in the team's pattern. */
function flag(k: Kit) {
  const g = new THREE.PlaneGeometry(0.78, 2.5, 10, 24), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) { const u = uv.getX(i), v = uv.getY(i), w = 0.78 * Math.min(1, 0.55 + 1.6 * (1 - v)) * (v > 0.93 ? Math.sqrt(1 - ((v - 0.93) / 0.075) ** 2 * 0.8) : 1); p.setXYZ(i, Math.sin(v * 5 + u * 4) * 0.05 * u, 0.92 + v * 2.5, u * w); } g.computeVertexNormals();
  const c = canvas(256, 768, (q) => { q.fillStyle = k.base; q.fillRect(0, 0, 256, 768); const pr = canvas(1024, 512, (z) => { z.fillStyle = k.base; z.fillRect(0, 0, 1024, 512); paint(z, k); }); q.drawImage(pr, 256, 0, 256, 512, 0, 0, 256, 768); q.save(); q.translate(128, 470); q.rotate(-Math.PI / 2); q.fillStyle = k.base; q.fillRect(-290, -60, 580, 120); word(q, titles(k).big, 0, 0, 540, 104, k.text, k.edge); q.restore(); }), t = textured(c); void emblem(k).then((i) => { if (i) { c.getContext("2d")!.drawImage(i, 28, 34, 200, 156); t.needsUpdate = true; } });
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.8 }));
}

/** Height of what people stand on: side streets are drawn a little above the ground. */
function floor(roads: SideRoad[], hts: Heights, x: number, z: number) {
  let up = 0.012; for (const { p, w } of roads) for (let i = 3; i < p.length; i += 3) { const a = p[i] - p[i - 3], b = p[i + 1] - p[i - 2], l = a * a + b * b || 1, t = Math.min(1, Math.max(0, ((x - p[i - 3]) * a + (z - p[i - 2]) * b) / l)); if (Math.hypot(p[i - 3] + a * t - x, p[i - 2] + b * t - z) < w / 2) up = Math.max(up, 0.055 + (w > 9 ? 0.012 : 0)); }
  return hts.at(x, z) + up;
}
const PLAIN = ["#e9ecec", "#3f6f8f", "#c8553d", "#6f8f5a", "#e2c36b", "#39424a", "#8a5f86", "#4aa3a0"], SHORTS = ["#33475c", "#6f7b84", "#8b7a5e", "#2a2d31", "#4d6076"];
const site = (f: CourseFiles, hts: Heights): Site => ({ course: f.course, buildings: f.buildings, roads: cutRoads(f.roads, f.scenery.cuts), trees: f.trees, scenery: f.scenery, height: (x, z) => hts.at(x, z) });

/** Buses, trucks, staff and people watching, for the teams of a race. The first team is the player's and stands nearest the start. `size` is the number of riders in each team. */
export class TeamArea {
  readonly group = new THREE.Group(); readonly places: Place[] = []; private parts: { o: THREE.Object3D; x: number; z: number; from: number; far: number }[] = []; private time = { value: 0 };
  constructor(files: CourseFiles, kits: string[], size: number, noise: THREE.Texture) {
    const hts = new Heights(files.terrain, files.course), where = site(files, hts), free = clearance(where), bays = park(where, kits.length), r = rng(77), pick = <T,>(l: readonly T[]) => l[Math.floor(r() * l.length)], gap = Math.min(1.36, 7.6 / size), mid = -0.95;
    const vehicles = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.15 }), stuff = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), steel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.5 });
    const bodyB = busBody(), bodyT = truckBody(), hardB = simplify(busParts(), 0.0015), hardT = simplify(truckParts(), 0.0015), fence = simplify(barrier(), 0.002), stand = simplify(trainer(), 0.002), taken: [number, number][] = [];
    const cast = (o: THREE.Mesh) => { o.receiveShadow = true; return o; };
    bays.forEach((bay, i) => {
      const k = kitById(kits[i]), g = new THREE.Group(), near = new THREE.Group(), w = BUS.wide / 2, tail = bay.truck ? ((bay.truck[0] - bay.x) * bay.ux + (bay.truck[1] - bay.z) * bay.uz) - TRUCK.long / 2 : -BUS.long / 2, P = (a: number, b: number) => [bay.x + bay.ux * a + bay.nx * b, bay.z + bay.uz * a + bay.nz * b] as const, H = (a: number, b: number) => floor(where.roads, hts, ...P(a, b));
      // One flat plane under everything the team has here, tilted with the ground.
      const nose = BUS.long / 2, rise = (H(nose, 0) - H(tail, 0)) / (nose - tail), side = (H(0, 4) - H(0, -2.4)) / 6.4, Zl = new THREE.Vector3(bay.ux, rise, bay.uz).normalize(), Xl = new THREE.Vector3(-bay.nx, -side, -bay.nz), Yl = Zl.clone().cross(Xl).normalize(); Xl.copy(Yl).cross(Zl).normalize();
      const y = Math.max((H(nose, 0) + H(tail, 0)) / 2 - rise * ((nose + tail) / 2), H(0, 2), H(0, -1)) + 0.004; g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(Xl, Yl, Zl)); g.position.set(bay.x, y, bay.z); g.updateMatrixWorld(true);
      const place: Place = { bay, kit: k.id, stands: [], at: (a, b, up, to = new THREE.Vector3()) => to.set(-b, up, a).applyMatrix4(g.matrixWorld) }; this.places.push(place);
      const map = livery(k, i ? 1536 : 4096), put = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, z: number, to: THREE.Group = g) => { const o = cast(new THREE.Mesh(geo, mat)); o.castShadow = to === g; o.position.set(x, 0, z); to.add(o); return o; };
      put(bodyB, bodyPaint(map, BUS_AXLES, TYRE, w), w, 0); put(hardB, vehicles, w, 0).castShadow = false;
      if (bay.truck) { const z = tail + TRUCK.long / 2, x = TRUCK.wide / 2; put(bodyT, bodyPaint(map, TRUCK_AXLES, TRUCK_TYRE, 1.12), x, z); put(hardT, vehicles, x, z).castShadow = false; }
      put(simplify(clutter(k, size, gap, mid), 0.001), stuff, 0, 0, near); const f = cast(flag(k)); f.position.set(-4.1, 0, 5.9); near.add(f);
      // Riders face away from the bus. The team's best places are in the middle.
      const stands = Array.from({ length: size }, (_, n) => mid + (n - (size - 1) / 2) * gap); near.add(cast(new THREE.Mesh(gather(stands.map((z) => [stand, at(-1.75, 0.014, z, 0, -Math.PI / 2)])), stuff)));
      for (const n of stands.map((_, q) => q).sort((a, b) => Math.abs(a - (size - 1) / 2) - Math.abs(b - (size - 1) / 2))) { const v = place.at(stands[n], 1.75, 0.014); place.stands.push({ x: v.x, y: v.y, z: v.z, tx: bay.nx, tz: bay.nz }); }
      // Spare bikes and wheels lean on the bus; one more bike hangs in the repair stand.
      const a = teamBike(k.id, "climber")!, b = teamBike(k.id, "sprinter")!, A = stillBike(a), B = stillBike(b), spots: [typeof A, THREE.Matrix4][] = [[A, at(-0.42, 0.015, -5.0, 0, 0, -0.2)], [B, at(-2.9, 0.42, -5.05, 0, 0.35, 0)]]; if (bay.truck) spots.push([B, at(-0.44, 0.015, tail + 3.2, 0, 0, -0.21)], [A, at(-0.86, 0.015, tail + 3.5, 0, 0.05, -0.21)]);
      const rest: [THREE.BufferGeometry, THREE.Matrix4][] = spots.map(([q, m]) => [q.rest, m]), wheel = (rear: boolean, x: number, z: number, lean: number) => rest.push([wheelGeometry(rear ? b : a, rear, 40), at(x, 0, z, 0, 0, lean).multiply(at(0, R, 0))]); wheel(false, -0.17, 5.0, -0.2); wheel(true, -0.3, 4.72, -0.24); wheel(false, -0.17, -3.72 - 2.1, -0.2); if (bay.truck) { wheel(true, -0.2, tail + 5.1, -0.23); wheel(false, -0.32, tail + 5.4, -0.25); wheel(true, -0.45, tail + 5.2, -0.27); }
      near.add(cast(new THREE.Mesh(gather(spots.map(([q, m]) => [q.frame, m])), bikePaint())), cast(new THREE.Mesh(gather(rest), bikeParts())));
      // Barriers in front, then whoever stopped to look.
      const people: Person[] = [], bars: [THREE.BufferGeometry, THREE.Matrix4][] = [], world = new THREE.Vector3(), add = (along: number, out: number, turn: number, stance: Stance, team: boolean) => { place.at(along, out, 0, world); people.push({ x: world.x, y: Math.abs(along - mid) < (size * gap + 0.5) / 2 && out < 3.15 ? world.y + 0.014 : floor(where.roads, hts, world.x, world.z), z: world.z, rot: Math.atan2(-bay.nx, -bay.nz) + turn, stance, shirt: team ? k.id : pick(PLAIN), shorts: team ? pick(["#5c7894", "#2c2f33", k.shorts]) : pick(SHORTS), look: Math.floor(r() * 6), cap: team ? (r() < 0.7 ? k.base : null) : r() < 0.4 ? pick(PLAIN) : null, tall: 0.93 + r() * 0.12, seed: r() }); };
      for (let q = -5.2; q < 4.4; q += 2.26) { const [x, z] = P(q, 4.35); if (free(x, z, bay.ux, bay.uz, bay.nx, bay.nz, 2.2, 0.3)) bars.push([fence, at(-4.35, 0.0, q, 0, Math.PI / 2)]); } if (bars.length) near.add(cast(new THREE.Mesh(gather(bars), steel)));
      add(-4.35, 3.0, Math.PI / 2 + 0.3, "easy", true); add(4.9, 1.75, Math.PI - 0.5, "hips", true); add(3.35, 2.6, Math.PI / 2 + 0.9, "folded", true); if (bay.truck) add(tail + 2.1, 1.2, -1.1, "carry", true); if (size < 7) add(mid + (size * gap) / 2 + 0.62, 0.62, Math.PI, "folded", true);
      for (let q = 0, n = i ? 6 : 11; q < n; q++) { const along = -5.4 + (q + r() * 0.7) * (10.4 / n), out = 4.85 + r() * 0.55 + (r() < 0.3 ? 0.55 : 0), [x, z] = P(along, out); if (!free(x, z, bay.ux, bay.uz, bay.nx, bay.nz, 0.6, 0.6) || taken.some(([a, b]) => Math.hypot(a - x, b - z) < 0.52) || bays.some((o) => o !== bay && inBay(o, x, z))) continue; taken.push([x, z]); add(along, out, (r() - 0.5) * 0.7, pick(["phone", "phone", "easy", "folded", "hips", "easy"]), false); }
      const { full, light } = buildPeople(people, noise, this.time, shirt), rough = new THREE.Group(), plain: [THREE.BufferGeometry, THREE.Matrix4][] = []; for (const o of near.children as THREE.Mesh[]) { o.updateMatrix(); if (o === f) rough.add(f.clone()); else plain.push([simplify(o.geometry, 0.03), o.matrix]); } rough.add(cast(new THREE.Mesh(gather(plain), stuff)));
      const shadeA = caster(near.children, 0.035), shadeB = caster(full.children, 0.028); for (const o of [near, rough, shadeA]) { o.position.copy(g.position); o.quaternion.copy(g.quaternion); }
      this.group.add(g, near, rough, full, light, shadeA, shadeB); const show = (o: THREE.Object3D, from: number, far: number) => this.parts.push({ o, x: bay.x + bay.nx * 2, z: bay.z + bay.nz * 2, from, far }); show(g, 0, 900); show(near, 0, 15); show(rough, 15, 170); show(full, 0, 13); show(light, 13, 190); show(shadeA, 0, 80); show(shadeB, 0, 80);
    });
    this.group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; }); this.group.updateMatrixWorld(true);
  }
  tick(t: number, cam: THREE.Vector3, k: number) { this.time.value = t; for (const p of this.parts) { const d = Math.hypot(p.x - cam.x, p.z - cam.z) / k; p.o.visible = d >= p.from && d < p.far; } }
}
/** Whether a point is in another team's place. */
const inBay = (b: Bay, x: number, z: number) => { const a = (x - b.x) * b.ux + (z - b.z) * b.uz, o = (x - b.x) * b.nx + (z - b.z) * b.nz; return Math.abs(a) < BUS.long / 2 + 0.6 && o > -3 && o < 4.9; };
