import * as THREE from "three";
import type { Bike } from "../sim/bikes";
import type { RiderState } from "../sim/ride";
import { at, Shape } from "./instances";
import type { Kit } from "./kits";

// Local axes: +z forwards, +y up, +x to the rider's left. Metres.
const R = 0.335, REAR = -0.41, FRONT = 0.585, BB = 0.27, CRANK = 0.1725;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

/** Tube between two points; `flat` below 1 squeezes it sideways into an aero section. */
function tube(s: Shape, a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, color: string, flat = 1, sides = 10) {
  const y = b.clone().sub(a), L = y.length(); y.normalize();
  const x = V(1, 0, 0).addScaledVector(y, -y.x).normalize(), z = x.clone().cross(y);
  const m = new THREE.Matrix4().makeBasis(x.multiplyScalar(flat), y, z).setPosition(a.clone().add(b).multiplyScalar(0.5));
  s.add(new THREE.CylinderGeometry(rb, ra, L, sides, 1), color, m);
}

function frameGeometry(b: Bike): THREE.BufferGeometry {
  const s = new Shape(), tt = b.kind === "tt", aero = tt || b.kind === "aero", c = b.frame, k = "#141518";
  const d = b.kind === "climbing" ? 0.8 : aero ? 1.35 : 1.05, f = aero ? 0.42 : b.kind === "climbing" ? 0.85 : 0.6;
  const bb = V(0, BB, 0), seat = V(0, 0.79, -0.155), headT = V(0, tt ? 0.8 : 0.85, 0.40), headB = V(0, 0.70, 0.44);
  tube(s, bb, headB, 0.034 * d, 0.031 * d, c, f); tube(s, V(0, 0.775, -0.15), headT, 0.02 * d, 0.024 * d, c, f);
  tube(s, bb, seat, 0.026 * d, 0.021 * d, c, f); tube(s, headB, headT, 0.032, 0.026, c, 0.75);
  tube(s, seat, V(0, 0.955, -0.205), 0.019 * d, 0.017 * d, k, f);
  for (const x of [-1, 1]) {
    tube(s, V(x * 0.03, BB, -0.02), V(x * 0.062, R, REAR), 0.014, 0.009, c, 0.7, 6); tube(s, V(x * 0.022, 0.66, -0.12), V(x * 0.06, R, REAR), 0.011, 0.007, c, 0.6, 6);
    tube(s, V(x * 0.042, 0.71, 0.445), V(x * 0.052, R, FRONT), 0.021, 0.011, b.accent, 0.5, 8);
  }
  s.add(new THREE.BoxGeometry(0.1, 0.05, 0.06), b.accent, at(0, 0.70, 0.445));
  // saddle, bottles, group
  s.add(new THREE.SphereGeometry(1, 12, 8), "#17181a", at(0, 0.975, -0.215, 0.02, 0, 0, 0.066, 0.022, 0.115)); s.add(new THREE.SphereGeometry(1, 10, 6), "#17181a", at(0, 0.975, -0.12, 0, 0, 0, 0.026, 0.017, 0.09));
  if (!tt) tube(s, V(0, 0.42, 0.155), V(0, 0.55, 0.265), 0.036, 0.034, "#f2f4f4");
  tube(s, V(-0.052, R, REAR), V(-0.012, R, REAR), 0.052, 0.03, "#55595d", 1, 16); tube(s, V(-0.055, 0.2, REAR + 0.02), V(-0.05, 0.28, REAR + 0.015), 0.018, 0.018, k, 0.6, 6);
  tube(s, V(-0.045, BB + 0.098, 0), V(-0.045, R + 0.035, REAR), 0.004, 0.004, "#4a4d50", 1, 4); tube(s, V(-0.045, BB - 0.098, 0), V(-0.047, 0.2, REAR + 0.02), 0.004, 0.004, "#4a4d50", 1, 4);
  // cockpit
  tube(s, headT, V(0, tt ? 0.83 : 0.895, tt ? 0.46 : 0.495), 0.02, 0.016, k);
  if (tt) {
    s.add(new THREE.BoxGeometry(0.4, 0.014, 0.055), k, at(0, 0.83, 0.485));
    for (const x of [-1, 1]) {
      tube(s, V(x * 0.19, 0.83, 0.485), V(x * 0.19, 0.815, 0.60), 0.014, 0.012, k); tube(s, V(x * 0.055, 0.83, 0.47), V(x * 0.07, 0.945, 0.45), 0.016, 0.016, k);
      s.add(new THREE.BoxGeometry(0.085, 0.02, 0.12), "#222428", at(x * 0.075, 0.95, 0.43)); tube(s, V(x * 0.06, 0.945, 0.42), V(x * 0.045, 1.0, 0.74), 0.012, 0.012, k);
    }
  } else {
    s.add(new THREE.BoxGeometry(0.4, 0.016, 0.045), k, at(0, 0.9, 0.5));
    for (const x of [-1, 1]) {
      const X = x * 0.2, p = [V(X, 0.9, 0.5), V(X, 0.895, 0.575), V(X * 1.03, 0.85, 0.605), V(X * 1.06, 0.79, 0.575), V(X * 1.08, 0.768, 0.49)];
      for (let i = 0; i < 4; i++) tube(s, p[i], p[i + 1], 0.0145, 0.0145, k, 1, 7);
      s.add(new THREE.SphereGeometry(1, 8, 6), "#1c1d20", at(X, 0.925, 0.605, -0.5, 0, 0, 0.019, 0.045, 0.034)); tube(s, V(X, 0.9, 0.62), V(X * 1.02, 0.8, 0.635), 0.007, 0.005, "#6b6f73", 1, 5);
    }
  }
  return s.build();
}

function wheelGeometry(b: Bike, rear: boolean): THREE.BufferGeometry {
  const s = new Shape(), side = V(0, 0, 0); void side;
  const spin = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  s.add(new THREE.TorusGeometry(R - 0.014, 0.014, 8, 44), "#1b1b1c", spin);
  const deep = b.rimDepthMm / 1000, disc = b.kind === "tt" && rear, inner = disc ? 0.03 : R - 0.026 - deep;
  // Rim or disc: a shallow lens turned around the axle.
  const prof = [new THREE.Vector2(inner, 0.004), new THREE.Vector2((inner + R - 0.026) / 2, 0.013), new THREE.Vector2(R - 0.022, 0.012), new THREE.Vector2(R - 0.022, -0.012), new THREE.Vector2((inner + R - 0.026) / 2, -0.013), new THREE.Vector2(inner, -0.004)];
  s.add(new THREE.LatheGeometry(prof, 44), "#26282b", new THREE.Matrix4().makeRotationZ(Math.PI / 2));
  if (!disc) for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2, x = i % 2 ? 0.026 : -0.026; tube(s, V(x, Math.cos(a) * 0.02, Math.sin(a) * 0.02), V(0, Math.cos(a) * (inner + 0.004), Math.sin(a) * (inner + 0.004)), 0.0013, 0.0013, "#7c8084", 1, 3); }
  // A white valve-side mark makes the rotation visible.
  s.add(new THREE.BoxGeometry(0.027, 0.03, 0.09), b.accent, at(0, R - 0.05, 0));
  tube(s, V(-0.04, 0, 0), V(0.04, 0, 0), 0.017, 0.017, "#1e2023");
  return s.build();
}
function crankGeometry(): THREE.BufferGeometry {
  const s = new Shape();
  s.add(new THREE.CylinderGeometry(0.1, 0.1, 0.006, 32), "#4d5155", at(-0.045, 0, 0, 0, 0, Math.PI / 2)); s.add(new THREE.CylinderGeometry(0.066, 0.066, 0.012, 24), "#17181a", at(-0.045, 0, 0, 0, 0, Math.PI / 2));
  for (const x of [-1, 1]) { tube(s, V(x * 0.066, 0, 0), V(x * 0.072, -x * CRANK, 0), 0.016, 0.012, "#1a1b1e", 0.55); s.add(new THREE.BoxGeometry(0.06, 0.012, 0.055), "#202225", at(x * 0.105, -x * CRANK, 0)); }
  return s.build();
}

/** Limb of unit length along +y with a muscle profile (radius at each station). */
const limbGeo = (r: number[], seg = 12) => { const g = new THREE.LatheGeometry(r.map((v, i) => new THREE.Vector2(v, i / (r.length - 1))), seg); g.computeVertexNormals(); return g; };

function jerseyTexture(k: Kit): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 512; const g = c.getContext("2d")!;
  g.fillStyle = k.base; g.fillRect(0, 0, 512, 512);
  if (k.dots) { g.fillStyle = k.accent; for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) { g.beginPath(); g.arc(x * 51.2 + (y % 2) * 25.6 + 12, y * 51.2 + 25, 15, 0, 7); g.fill(); } }
  else { g.fillStyle = k.accent; g.fillRect(0, 300, 512, 26); g.fillStyle = k.shorts; g.globalAlpha = 0.85; g.fillRect(0, 470, 512, 42); g.globalAlpha = 1; }
  g.fillStyle = k.text; g.textAlign = "center"; g.textBaseline = "middle";
  // Lathe seam is at the chest, so u = 0.5 is the back; repeat the name around the body.
  for (const x of [0, 128, 256, 384, 512]) { g.save(); g.translate(x, 215); if (k.dots) { g.fillStyle = "#fff"; g.fillRect(-54, -26, 108, 52); g.fillStyle = k.text; } let px = 40; do g.font = `900 italic ${px--}px Arial`; while (g.measureText(k.short).width > 112); g.fillText(k.short, 0, 0); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const cache = new Map<string, THREE.BufferGeometry>();
const once = (k: string, f: () => THREE.BufferGeometry) => cache.get(k) ?? cache.set(k, f()).get(k)!;
const paint = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.1, clearcoat: 0.7, clearcoatRoughness: 0.15 });
const SKIN = ["#c98f6b", "#8d5a3c", "#e0ac86", "#6b432e", "#d49e78"];

export class Cyclist {
  readonly group = new THREE.Group();
  private front: THREE.Mesh; private rear: THREE.Mesh; private crank: THREE.Mesh;
  private limbs: Record<string, THREE.Mesh> = {};
  private torso: THREE.Mesh; private hips: THREE.Mesh; private head = new THREE.Group();
  private angle = Math.random() * 6; private lean = 0; private low = 0; private stand = 0; private roll = 0;
  private readonly tt: boolean; private readonly k: number;

  constructor(r: RiderState, kit: Kit, index: number) {
    this.group.rotation.order = "YXZ";
    const b = r.bike; this.tt = b.kind === "tt";
    const add = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D = this.group) => { const o = new THREE.Mesh(g, m); o.castShadow = true; o.receiveShadow = true; p.add(o); return o; };
    add(once("f" + b.id, () => frameGeometry(b)), paint);
    this.front = add(once("w" + b.id, () => wheelGeometry(b, false)), paint); this.front.position.set(0, R, FRONT);
    this.rear = add(once("r" + b.id, () => wheelGeometry(b, true)), paint); this.rear.position.set(0, R, REAR);
    this.crank = add(once("crank", crankGeometry), paint); this.crank.position.set(0, BB, 0);
    // Build follows height and weight: a heavier rider of the same height is broader.
    this.k = Math.min(1.09, Math.max(0.9, r.heightM / 1.8));
    const w = Math.min(1.25, Math.max(0.86, Math.sqrt(r.massKg / r.heightM / (72 / 1.8))));
    const cloth = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.62 });
    const skin = new THREE.MeshStandardMaterial({ color: SKIN[index % SKIN.length], roughness: 0.55 }), shorts = cloth(kit.shorts), jersey = new THREE.MeshStandardMaterial({ map: jerseyTexture(kit), roughness: 0.6 }), sleeve = cloth(kit.base), sock = cloth("#f3f3f1"), shoe = new THREE.MeshPhysicalMaterial({ color: "#f5f5f5", roughness: 0.3, clearcoat: 0.6 });
    const long = this.tt || !!r.ttKit;
    for (const s of ["L", "R"]) {
      this.limbs["thigh" + s] = add(once("thigh", () => limbGeo([0.05, 0.088, 0.092, 0.084, 0.07, 0.058, 0.05].map((x) => x * 0.97))), shorts);
      this.limbs["knee" + s] = add(once("knee", () => limbGeo([0.0, 0.05, 0.0545, 0.052, 0.049, 0.0])), skin);
      this.limbs["shin" + s] = add(once("shin", () => limbGeo([0.045, 0.053, 0.058, 0.055, 0.044, 0.035, 0.03])), skin);
      this.limbs["sock" + s] = add(once("sock", () => limbGeo([0.0385, 0.034, 0.034])), sock);
      this.limbs["shoe" + s] = add(once("shoe", () => { const g = new THREE.SphereGeometry(1, 14, 8); g.scale(0.043, 0.037, 0.135); return g; }), shoe);
      this.limbs["upper" + s] = add(once("upper", () => limbGeo([0.05, 0.056, 0.05, 0.044, 0.038])), sleeve);
      this.limbs["fore" + s] = add(once("fore", () => limbGeo([0.036, 0.04, 0.036, 0.029, 0.024])), long ? sleeve : skin);
      this.limbs["hand" + s] = add(once("hand", () => { const g = new THREE.SphereGeometry(1, 10, 8); g.scale(0.034, 0.03, 0.05); return g; }), cloth("#1c1e21"));
      this.limbs["shoulder" + s] = add(once("shoulder", () => new THREE.SphereGeometry(0.066, 12, 10)), sleeve);
    }
    for (const [n, m] of Object.entries(this.limbs)) if (/thigh|upper|shoulder/.test(n)) m.userData.w = w;
    this.torso = add(once("torso", () => { const g = limbGeo([0.1, 0.135, 0.13, 0.136, 0.152, 0.158, 0.135, 0.085, 0.05], 20); g.scale(1.12, 1, 0.8); return g; }), jersey); this.torso.userData.w = w;
    this.hips = add(once("hips", () => { const g = new THREE.SphereGeometry(1, 16, 12); g.scale(0.155, 0.115, 0.135); return g; }), shorts); this.hips.scale.x = w;
    // head
    const face = add(once("face", () => { const g = new THREE.SphereGeometry(0.095, 16, 12); g.scale(0.84, 1.15, 1); return g; }), skin, this.head); void face;
    const shell = new THREE.MeshPhysicalMaterial({ color: this.tt || r.ttKit ? kit.base : "#f4f4f2", roughness: 0.25, clearcoat: 0.8 });
    if (this.tt || r.ttKit) {
      const h = add(once("tthelm", () => { const g = new THREE.SphereGeometry(1, 24, 16, 0, 7, 0, 1.75), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), t = Math.max(0, -z); p.setXYZ(i, p.getX(i) * 0.112 * (1 - 0.35 * t), p.getY(i) * 0.125 * (1 - 0.3 * t) + 0.02, z * (z < 0 ? 0.25 : 0.128)); } g.computeVertexNormals(); return g; }), shell, this.head); h.rotation.x = -0.12;
      const visor = add(once("visor", () => new THREE.SphereGeometry(0.119, 20, 10, Math.PI * 0.18, Math.PI * 0.64, 1.15, 0.62)), new THREE.MeshPhysicalMaterial({ color: "#1b2c3a", roughness: 0.08, metalness: 0.6 }), this.head); visor.scale.set(0.96, 1, 1.1);
    } else {
      const h = add(once("helm", () => { const s = new Shape(); s.add(new THREE.SphereGeometry(1, 24, 12, 0, 7, 0, 1.6), "#ffffff", at(0, 0.02, -0.012, -0.1, 0, 0, 0.107, 0.118, 0.142)); for (const x of [-0.06, -0.022, 0.022, 0.06]) s.add(new THREE.SphereGeometry(1, 8, 8), "#24272b", at(x, 0.085 - Math.abs(x) * 0.42, 0.012, 0.12, 0, 0, 0.0105, 0.045, 0.088)); return s.build(); }), new THREE.MeshPhysicalMaterial({ color: kit.dots || kit.id === "leader" ? kit.base : "#f4f4f2", vertexColors: true, roughness: 0.3, clearcoat: 0.7 }), this.head); void h;
      const gl = add(once("glasses", () => new THREE.SphereGeometry(0.101, 16, 5, Math.PI * 0.2, Math.PI * 0.6, 1.36, 0.34)), new THREE.MeshPhysicalMaterial({ color: "#20323d", roughness: 0.08, metalness: 0.7 }), this.head); gl.scale.set(0.9, 1.1, 1.03);
    }
    this.group.add(this.head);
    this.pose(0, r, 0, 0);
  }

  private limb(name: string, a: THREE.Vector3, b: THREE.Vector3) {
    const m = this.limbs[name] ?? this.torso, d = b.clone().sub(a), L = d.length(), w = (m.userData.w as number) ?? 1;
    m.position.copy(a); m.quaternion.setFromUnitVectors(UP, d.divideScalar(L || 1)); m.scale.set(w, L, w);
  }
  /** Middle joint of a two-part limb, bending towards `pole`. */
  private joint(a: THREE.Vector3, b: THREE.Vector3, la: number, lb: number, pole: THREE.Vector3) {
    const d = b.clone().sub(a), L = Math.min(d.length(), (la + lb) * 0.999); d.normalize();
    const c = (la * la + L * L - lb * lb) / (2 * L), h = Math.sqrt(Math.max(0, la * la - c * c)), p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    return a.clone().addScaledVector(d, c).addScaledVector(p, h);
  }

  update(r: RiderState, dt: number) {
    const lean = Math.atan((r.v * r.v * r.pose.curv) / 9.81);
    this.lean += (lean - this.lean) * Math.min(1, dt * 5);
    this.low += (r.tuck - this.low) * Math.min(1, dt * 3);
    // Out of the saddle for sprints and hard, slow climbing.
    const up = !this.tt && !r.ttKit && r.cadence > 0 && (r.power > r.ftp * 1.9 || (r.grade > 0.05 && r.power > r.ftp * 1.15)) ? 1 : 0;
    this.stand += (up - this.stand) * Math.min(1, dt * 2.5);
    this.roll += (r.v * dt) / R; this.angle += (r.cadence / 60) * Math.PI * 2 * dt;
    const g = this.group, sway = Math.sin(this.angle) * 0.1 * this.stand;
    g.position.set(r.x, r.pose.y + 0.03, r.z);
    g.rotation.set(-Math.atan(r.grade), Math.atan2(r.pose.tx, r.pose.tz) - ((r.lateralGoal - r.lateral) * 0.03) / (1 + r.v * 0.05), this.lean + sway);
    this.pose(this.angle, r, this.low, this.stand);
  }

  private pose(q: number, r: RiderState, low: number, stand: number) {
    const k = this.k, tt = this.tt, bob = Math.sin(q * 2) * (0.004 + 0.02 * stand);
    this.front.rotation.x = this.rear.rotation.x = this.roll; this.crank.rotation.x = q;
    const hip = V(0, 1.03 + 0.09 * stand + bob, -0.165 + 0.16 * stand), freeCoast = r.cadence > 0 ? 0 : 1; void freeCoast;
    const a = THREE.MathUtils.degToRad(tt ? 11 : r.ttKit ? 15 : 41 - 20 * low + 4 * stand), T = 0.5 * k;
    const sh = hip.clone().add(V(0, Math.sin(a) * T, Math.cos(a) * T));
    this.hips.position.copy(hip); this.hips.rotation.x = -a * 0.5;
    // The torso lathe is flattened front to back; turn it so its flat axis follows the spine.
    const spine = sh.clone().add(V(0, 0.012, 0.03)); this.limb("torso", hip.clone().add(V(0, 0.0, -0.045)), spine);
    this.torso.quaternion.setFromAxisAngle(V(1, 0, 0), Math.PI / 2 - a);
    const nod = tt || r.ttKit ? 0.05 : 0.1; this.head.position.copy(sh).add(V(0, 0.125 + 0.07 * Math.sin(a), 0.115 + 0.04 * Math.cos(a))); this.head.rotation.x = nod + 0.1 * low;
    for (const [n, x] of [["L", 1], ["R", -1]] as const) {
      const t = q + (x > 0 ? 0 : Math.PI);                    // crank geometry: left pedal starts at the bottom
      const pedal = V(x * 0.107, BB - Math.cos(t) * CRANK, -Math.sin(t) * CRANK), tip = 0.32 + 0.22 * Math.cos(t + 1.2);
      const ankle = pedal.clone().add(V(0, 0.105 + 0.03 * tip, -0.105)), H = hip.clone().add(V(x * 0.085, 0.005 + 0.02 * stand, 0.0));
      const knee = this.joint(H, ankle, 0.445 * k, 0.45 * k, V(x * 0.06, 0.35, 1));
      this.limb("thigh" + n, H, knee); this.limb("shin" + n, knee, ankle);
      const kd = knee.clone().sub(H).normalize(); this.limb("knee" + n, knee.clone().addScaledVector(kd, -0.075), knee.clone().addScaledVector(kd, 0.05));
      this.limb("sock" + n, ankle.clone().lerp(knee, 0.32), ankle.clone().add(V(0, -0.02, 0.01)));
      const shoe = this.limbs["shoe" + n]; shoe.position.copy(pedal).add(V(0, 0.045, -0.02)); shoe.rotation.x = tip * 0.9;
      const S = sh.clone().add(V(x * 0.165, -0.012, 0));
      // Hoods upright, hoods with flat forearms when low, extensions on a TT bike.
      const hand = tt ? V(x * 0.045, 1.02, 0.72) : V(x * 0.2, 0.95, 0.60);
      const elbow = this.joint(S, hand, 0.29 * k, tt ? 0.31 : 0.3, tt ? V(x * -0.35, -1, 0.1) : V(x * (0.35 + 0.2 * low), -1, -0.25));
      this.limb("upper" + n, S, elbow); this.limb("fore" + n, elbow, hand);
      this.limbs["shoulder" + n].position.copy(S); this.limbs["hand" + n].position.copy(hand).add(V(0, 0.005, 0.02));
    }
  }
}
