import * as THREE from "three";
import type { Bike } from "../sim/bikes";
import { at, Shape } from "./instances";
import { carve, cone, egg, sculpt, smin, type P3, type Sdf } from "./sdf";

// Local axes: +z forwards, +y up, +x to the rider's left. Metres.
export const R = 0.335, REAR = -0.41, FRONT = 0.585, BB = 0.27, CRANK = 0.1725;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function tube(s: Shape, a: P3, b: P3, ra: number, rb: number, color: THREE.ColorRepresentation, flat = 1, sides = 10) {
  const A = V(...a), y = V(...b).sub(A), L = y.length(); y.normalize();
  const x = V(1, 0, 0).addScaledVector(y, -y.x).normalize(), z = x.clone().cross(y);
  s.add(new THREE.CylinderGeometry(rb, ra, L, sides, 1), color, new THREE.Matrix4().makeBasis(x.multiplyScalar(flat), y, z).setPosition(A.add(V(...b)).multiplyScalar(0.5)));
}
const ringX = (r: number, t: number, x: number, z: number, y: number, seg = 40) => ({ g: new THREE.TorusGeometry(r, t, 6, seg), m: new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(x, y, z) });

/** One moulded carbon shell: every tube blends into its neighbours, and each kind of bike has its own tube shapes. */
export function frameGeometry(b: Bike): THREE.BufferGeometry {
  const tt = b.kind === "tt", aero = b.kind === "aero" || tt, climb = b.kind === "climbing";
  // depth and slimness of the tube sections: airfoils on aero frames, nearly round on climbing ones
  const d = tt ? 1.5 : aero ? 1.28 : climb ? 0.92 : 1.08, f = tt ? 2.7 : aero ? 2.1 : climb ? 1.12 : 1.5, w = 1;
  const headT: P3 = [0, tt ? 0.795 : 0.842, 0.402], headB: P3 = [0, 0.708, 0.437], seat: P3 = [0, tt ? 0.79 : 0.775, -0.152], post: P3 = [0, 0.945, -0.205], drop = aero ? 0.62 : climb ? 0.70 : 0.66;
  const core: Sdf[] = [
    cone([0, BB + 0.012, 0.012], [0, 0.690, 0.425], 0.036 * d, 0.033 * d, f), cone([0, seat[1] - 0.012, -0.146], [0, headT[1] - 0.018, 0.392], 0.019 * d, 0.026 * d, f * 0.9),
    cone([0, BB, -0.004], seat, 0.028 * d, 0.023 * d, f), cone(headB, headT, 0.034 * (tt ? 1.25 : 1), 0.028 * (tt ? 1.3 : 1), tt ? 2 : 1.35),
    cone([-0.036, BB, 0], [0.036, BB, 0], 0.030, 0.030),
  ];
  const wheelCut: Sdf = (x, y, z) => Math.max(Math.hypot(y - R, z - REAR) - (R + 0.010), Math.abs(x) - 0.02), stay = (s: number): Sdf[] => [
    cone([s * 0.030, BB + 0.004, -0.03], [s * 0.060, R, REAR + 0.012], 0.0165, 0.0095, 0.95), cone([s * 0.013, drop, -0.112], [s * 0.056, R + 0.012, REAR], 0.0105, 0.007, 1.1), cone([s * 0.053, 0.64, 0.462], [s * 0.056, R, FRONT], 0.0235 * (aero ? 1.25 : 1), 0.0115, aero ? 2.3 : 1.7), cone([s * 0.012, 0.694, 0.442], [s * 0.050, 0.655, 0.457], 0.026, 0.022, 1.2),
  ]; void w;
  const L = stay(1), Rr = stay(-1), pst = cone([0, seat[1] - 0.02, -0.15], post, 0.017 * d, 0.0155 * d, f);
  const g = sculpt((x, y, z) => {
    let v = core[0](x, y, z); for (let i = 1; i < core.length; i++) v = smin(v, core[i](x, y, z), i === 4 ? 0.02 : 0.035);
    if (aero) v = carve(v, wheelCut(x, y, z), 0.006);
    const s = x > 0 ? L : Rr; v = smin(v, s[0](x, y, z), 0.018); v = smin(v, s[1](x, y, z), 0.016);
    const fork = smin(s[2](x, y, z), s[3](x, y, z), 0.025); v = Math.min(smin(v, fork, 0.004), pst(x, y, z)); return v;
  }, [-0.078, 0.225, -0.45], [0.078, 0.965, 0.625], 0.0072);
  const p = g.attributes.position, c = new Float32Array(p.count * 3), F = new THREE.Color(b.frame), A = new THREE.Color(b.accent), K = new THREE.Color(0x121316);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), fork = z > 0.43 && y < 0.70 - (z - 0.43) * 0.2 || (z > 0.47), postHere = pst(x, y, z) < 0.003 && y > seat[1] + 0.012, tip = z < -0.36 || y < BB + 0.004 && z < -0.05;
    (postHere ? K : fork ? (y < 0.52 ? A : F) : tip ? K : F).toArray(c, i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(c, 3)); return g;
}

/** Everything bolted on: saddle, bars, brakes, drivetrain, bottles, computer. */
export function partsGeometry(b: Bike): THREE.BufferGeometry {
  const s = new Shape(), tt = b.kind === "tt", k = "#15161a", metal = "#6d7278", tape = "#1d1e22";
  const nose = cone([0, 0.982, -0.20], [0, 0.979, -0.062], 0.026, 0.017), rear = egg([0, 0.984, -0.262], [0.070, 0.019, 0.056]), cut = cone([0, 1.004, -0.27], [0, 1.0, -0.10], 0.010, 0.007);
  s.add(sculpt((x, y, z) => carve(carve(smin(nose(x, y, z), rear(x, y, z), 0.05), y - 0.966, 0.006), cut(x, y, z), 0.008), [-0.082, 0.945, -0.335], [0.082, 1.02, -0.03], 0.0072), "#17181b");
  for (const x of [-1, 1]) tube(s, [x * 0.021, 0.958, -0.265], [x * 0.021, 0.958, -0.135], 0.0035, 0.0035, metal, 1, 6);
  s.add(new THREE.BoxGeometry(0.046, 0.018, 0.034), k, at(0, 0.952, -0.206));
  // bottles in cages
  const bottle = (y0: number, z0: number, y1: number, z1: number, col: string) => { const m = (t: number): P3 => [0, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t]; tube(s, m(0), m(0.72), 0.0365, 0.0365, col, 1, 18); tube(s, m(0.72), m(0.83), 0.0365, 0.026, col, 1, 18); tube(s, m(0.83), m(0.93), 0.027, 0.025, k, 1, 14); tube(s, m(0.93), m(1.02), 0.011, 0.009, "#e8e8e8", 1, 10); for (const t of [0.12, 0.42]) tube(s, m(t), m(t + 0.035), 0.0385, 0.0385, k, 1, 18); };
  bottle(0.415, 0.080, 0.548, 0.205, "#eef2f2"); if (!tt) bottle(0.400, 0.022, 0.585, -0.032, "#0a7f8c");
  // brakes: rotors (drilled look from two rings) and callipers
  for (const [z, x] of [[REAR, 0.048], [FRONT, 0.046]]) { for (const r of [0.080, 0.070, 0.060]) { const q = ringX(r, r === 0.070 ? 0.0035 : 0.0045, x, z, R, 36); q.g.scale(1, 1, 0.25); s.add(q.g, "#a9aeb3", q.m); } for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; tube(s, [x, R + Math.cos(a) * 0.02, z + Math.sin(a) * 0.02], [x, R + Math.cos(a + 0.35) * 0.06, z + Math.sin(a + 0.35) * 0.06], 0.004, 0.003, k, 0.5, 5); } }
  s.add(new THREE.BoxGeometry(0.026, 0.032, 0.06), k, at(0.05, R + 0.045, REAR + 0.078, 0.5)); s.add(new THREE.BoxGeometry(0.026, 0.07, 0.03), k, at(0.052, R + 0.075, FRONT - 0.045, -0.3));
  // cassette, derailleur, chain
  for (let i = 0; i < 9; i++) { const r = 0.021 + i * 0.0034; s.add(new THREE.CylinderGeometry(r, r, 0.0017, 26), i % 2 ? "#84898e" : "#9da2a7", at(-0.052 + i * 0.0036, R, REAR, 0, 0, Math.PI / 2)); }
  const jock = (y: number, z: number) => { s.add(new THREE.CylinderGeometry(0.0235, 0.0235, 0.005, 14), k, at(-0.047, y, z, 0, 0, Math.PI / 2)); s.add(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 10), metal, at(-0.047, y, z, 0, 0, Math.PI / 2)); }; jock(R - 0.078, REAR + 0.018); jock(R - 0.142, REAR + 0.052);
  tube(s, [-0.054, R - 0.066, REAR + 0.012], [-0.054, R - 0.150, REAR + 0.056], 0.015, 0.013, k, 0.3, 8); tube(s, [-0.066, R - 0.012, REAR + 0.004], [-0.060, R - 0.076, REAR + 0.014], 0.017, 0.015, "#202227", 0.8, 8);
  const chain = (a: P3, c: P3) => tube(s, a, c, 0.0048, 0.0048, "#8b8f93", 0.65, 5); chain([-0.045, BB + 0.099, 0.0], [-0.044, R + 0.036, REAR]); chain([-0.045, BB - 0.098, -0.01], [-0.047, R - 0.163, REAR + 0.056]); chain([-0.047, R - 0.122, REAR + 0.036], [-0.047, R - 0.092, REAR + 0.036]); s.add(new THREE.BoxGeometry(0.018, 0.012, 0.075), k, at(-0.047, BB + 0.112, -0.03, -0.1));
  if (tt) {
    s.add(new THREE.CapsuleGeometry(0.017, 0.38, 6, 14).scale(1, 1, 1.6), k, at(0, 0.822, 0.500, 0, 0, Math.PI / 2, 0.55, 1, 1)); tube(s, [0, 0.80, 0.41], [0, 0.822, 0.49], 0.030, 0.024, k, 0.8, 12);
    for (const x of [-1, 1]) {
      tube(s, [x * 0.195, 0.822, 0.500], [x * 0.198, 0.812, 0.600], 0.0155, 0.0135, tape, 1, 10); tube(s, [x * 0.198, 0.812, 0.605], [x * 0.198, 0.775, 0.655], 0.006, 0.005, metal, 1.6, 6);
      tube(s, [x * 0.045, 0.825, 0.480], [x * 0.062, 0.940, 0.465], 0.017, 0.017, k, 0.6, 10); const pad = egg([x * 0.078, 0.962, 0.440], [0.052, 0.018, 0.070]), arm = cone([x * 0.078, 0.985, 0.38], [x * 0.066, 1.01, 0.56], 0.036, 0.03);
      s.add(sculpt((X, y, z) => carve(pad(X, y, z), arm(X, y, z), 0.006), [x * 0.078 - 0.06, 0.935, 0.36], [x * 0.078 + 0.06, 0.99, 0.52], 0.009), "#26282c");
      tube(s, [x * 0.066, 0.944, 0.42], [x * 0.044, 0.985, 0.70], 0.0125, 0.0125, k, 1, 10); tube(s, [x * 0.044, 0.985, 0.70], [x * 0.040, 1.035, 0.765], 0.0135, 0.0115, tape, 1, 10);
    }
    s.add(new THREE.BoxGeometry(0.052, 0.012, 0.082), "#0b0c0e", at(0, 0.992, 0.60, -0.15));
  } else {
    const flat = b.kind === "aero" || b.kind === "all-round";
    tube(s, [0, 0.862, 0.398], [0, 0.893, 0.500], 0.027, 0.021, k, 0.85, 14); tube(s, [0, 0.842, 0.402], [0, 0.866, 0.394], 0.026, 0.023, k, 1, 14);
    s.add(new THREE.CapsuleGeometry(0.0145, 0.35, 6, 14), k, at(0, 0.896, 0.502, 0, 0, Math.PI / 2, flat ? 0.62 : 1, 1, flat ? 1.75 : 1));
    for (const x of [-1, 1]) {
      const X = x * 0.198, pts = [V(X * 0.92, 0.896, 0.502), V(X, 0.896, 0.530), V(X * 1.01, 0.892, 0.572), V(X * 1.03, 0.868, 0.603), V(X * 1.05, 0.826, 0.604), V(X * 1.07, 0.787, 0.578), V(X * 1.08, 0.768, 0.535), V(X * 1.09, 0.763, 0.478)];
      s.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.0150, 9), tape); s.add(new THREE.SphereGeometry(0.0155, 8, 6), k, at(X * 1.09, 0.763, 0.478));
      const body = cone([X, 0.905, 0.560], [X, 0.914, 0.622], 0.0165, 0.0175), horn = egg([X, 0.938, 0.634], [0.0165, 0.032, 0.021]);
      s.add(sculpt((a, y, z) => smin(body(a, y, z), horn(a, y, z), 0.022), [X - 0.025, 0.875, 0.53], [X + 0.025, 0.98, 0.665], 0.0062), "#1f2024");
      s.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(X, 0.912, 0.643), V(X * 1.01, 0.870, 0.654), V(X * 1.03, 0.822, 0.645), V(X * 1.05, 0.795, 0.622)]), 12, 0.0062, 6).scale(1, 1, 1), "#3b3f44");
    }
    tube(s, [0, 0.902, 0.505], [0, 0.910, 0.560], 0.008, 0.008, k, 1.6, 8); s.add(new THREE.BoxGeometry(0.052, 0.014, 0.084), "#0b0c0e", at(0, 0.919, 0.582, -0.12)); s.add(new THREE.PlaneGeometry(0.044, 0.068), "#9fc6c4", at(0, 0.927, 0.582, -Math.PI / 2 - 0.12));
  }
  return s.build();
}

/** `seg` is the number of steps around the rim. */
export function wheelGeometry(b: Bike, rear: boolean, seg = 72): THREE.BufferGeometry {
  const s = new Shape(), turn = new THREE.Matrix4().makeRotationZ(Math.PI / 2), v2 = (x: number, y: number) => new THREE.Vector2(x, y);
  // Tyre with a proper round tread, tan-free black casing, slight shoulder where it meets the rim.
  const ty = Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * Math.PI * 1.36 - Math.PI * 0.68; return v2(R - 0.0145 + Math.cos(a) * 0.0145, Math.sin(a) * 0.0145); });
  s.add(new THREE.LatheGeometry(seg < 72 ? ty.filter((_, i) => i % 5 === 0) : ty, seg), "#1a1a1b", turn);
  const deep = b.rimDepthMm / 1000, disc = b.kind === "tt" && rear, out = R - 0.0225, inn = disc ? 0.034 : out - deep;
  const prof = (t: number) => disc ? 0.010 + 0.004 * Math.sin(Math.PI * t) : 0.0035 + 0.0118 * Math.sqrt(Math.sin(Math.PI * (0.06 + t * 0.62)));
  const half = Array.from({ length: 9 }, (_, i) => v2(inn + (out - inn) * (i / 8), prof(i / 8)));
  const side = seg < 72 ? half.filter((_, i) => i % 4 === 0) : half;
  s.add(new THREE.LatheGeometry([...side, ...side.slice().reverse().map((p) => v2(p.x, -p.y))], seg), "#1f2124", turn);
  if (!disc) for (let i = 0; i < 21; i++) { const a = (i / 21) * Math.PI * 2, x = i % 3 ? (rear ? -0.022 : 0.024) : (rear ? 0.028 : -0.028), t = a + (i % 3 === 1 ? 0.55 : i % 3 === 2 ? -0.55 : 0); tube(s, [x, Math.cos(t) * 0.019, Math.sin(t) * 0.019], [0, Math.cos(a) * (inn + 0.003), Math.sin(a) * (inn + 0.003)], 0.0011, 0.0011, "#4b4f54", 1, 3); }
  tube(s, [-0.044, 0, 0], [-0.018, 0, 0], 0.012, 0.016, k0, 1, 16); tube(s, [-0.018, 0, 0], [0.026, 0, 0], 0.016, 0.019, k0, 1, 16); tube(s, [0.026, 0, 0], [0.044, 0, 0], 0.019, 0.011, k0, 1, 16);
  return s.build();
}
const k0 = "#1c1d21";

export function crankGeometry(): THREE.BufferGeometry {
  const s = new Shape(), teeth = (r: number, n: number, x: number, col: string) => { const q = new THREE.Shape(); for (let i = 0; i <= n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2, d = r + (i % 2 ? 0.0032 : -0.001); if (i) q.lineTo(Math.cos(a) * d, Math.sin(a) * d); else q.moveTo(Math.cos(a) * d, Math.sin(a) * d); } const h = new THREE.Path(); h.absarc(0, 0, r - 0.017, 0, Math.PI * 2, true); q.holes.push(h); s.add(new THREE.ExtrudeGeometry(q, { depth: 0.003, bevelEnabled: false, curveSegments: 32 }), col, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(x, 0, 0)); };
  teeth(0.105, 54, -0.049, "#2a2c30"); teeth(0.079, 40, -0.041, "#3a3d42");
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.5; tube(s, [-0.052, 0, 0], [-0.049, Math.cos(a) * 0.092, Math.sin(a) * 0.092], 0.021, 0.013, "#1b1c20", 0.4, 8); }
  tube(s, [-0.06, 0, 0], [0.06, 0, 0], 0.0145, 0.0145, metal2, 1, 14);
  for (const x of [-1, 1]) { tube(s, [x * 0.060, 0, 0], [x * 0.071, -x * CRANK, 0], 0.0185, 0.0125, "#1b1c20", 0.62, 12); s.add(new THREE.SphereGeometry(0.0185, 12, 8), "#1b1c20", at(x * 0.060, 0, 0, 0, 0, 0, 0.62, 1, 1)); s.add(new THREE.SphereGeometry(0.0125, 10, 6), "#1b1c20", at(x * 0.071, -x * CRANK, 0, 0, 0, 0, 0.62, 1, 1)); }
  return s.build();
}
const metal2 = "#50545a";
export function pedalGeometry(): THREE.BufferGeometry { const s = new Shape(); s.add(new THREE.BoxGeometry(0.058, 0.011, 0.060), "#26282c").add(new THREE.CylinderGeometry(0.0065, 0.0065, 0.09, 8), metal2, at(0, 0, 0, 0, 0, Math.PI / 2)); return s.build(); }

/** Brand and model lettering for the down tube. Plain type, not the makers' logos. */
export function decal(b: Bike): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 128; const g = c.getContext("2d")!; g.fillStyle = b.accent; g.textAlign = "center"; g.textBaseline = "middle"; let px = 104; do g.font = `italic 900 ${px--}px Arial`; while (g.measureText(b.brand.toUpperCase()).width > 980); g.fillText(b.brand.toUpperCase(), 512, 66);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
