import * as THREE from "three";
import { ball, carve, cone, egg, sculpt, smin, type P3, type Sdf } from "./sdf";

export const BONES = ["pelvis", "waist", "chest", "neck", "thighL", "thighR", "shinL", "shinR", "upperL", "upperR", "foreL", "foreR"] as const;
export type BoneName = (typeof BONES)[number];
/** Two-point bones: where each starts, where it points. */
export type Joints = Record<BoneName, [THREE.Vector3, THREE.Vector3]>;
export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** The pose the body is sculpted in: halfway through everything a cyclist does, so no joint has to bend far. */
export function restJoints(): Joints {
  const s = (x: number): Partial<Joints> => { const L = x > 0 ? "L" : "R", hip = V(x * 0.088, 0.99, -0.16), knee = V(x * 0.15, 0.80, 0.235), ankle = V(x * 0.15, 0.40, 0.03), sh = V(x * 0.175, 1.285, 0.225), el = V(x * 0.255, 1.075, 0.40), wr = V(x * 0.255, 0.99, 0.62); return { [`thigh${L}`]: [hip, knee], [`shin${L}`]: [knee, ankle], [`upper${L}`]: [sh, el], [`fore${L}`]: [el, wr] }; };
  const p = V(0, 0.985, -0.185), w = V(0, 1.125, -0.055), c = V(0, 1.235, 0.09), n = V(0, 1.325, 0.245), h = V(0, 1.405, 0.33);
  return { pelvis: [p, w], waist: [w, c], chest: [c, n], neck: [n, h], ...s(1), ...s(-1) } as Joints;
}
const a3 = (v: THREE.Vector3): P3 => [v.x, v.y, v.z];
const mix = (a: THREE.Vector3, b: THREE.Vector3, t: number, dx = 0, dy = 0, dz = 0): P3 => [a.x + (b.x - a.x) * t + dx, a.y + (b.y - a.y) * t + dy, a.z + (b.z - a.z) * t + dz];

/** Seamless athletic body. Attributes say where each point sits along the leg, arm and torso, for painting clothes. */
export function bodyGeometry(): THREE.BufferGeometry {
  const J = restJoints(), sides = ["L", "R"] as const;
  const [pel, wai] = J.pelvis, che = J.chest[0], nek = J.chest[1], hd = J.neck[1], W = 0.70;
  const torso: Sdf[] = [cone(a3(pel), a3(wai), 0.103, 0.102, W), cone(a3(wai), a3(che), 0.102, 0.113, W), cone(a3(che), mix(che, nek, 0.72), 0.115, 0.088, W)];
  const glute = [1, -1].map((x) => ball([x * 0.066, 0.985, -0.218], 0.086)), pecs = [1, -1].map((x) => egg([x * 0.07, 1.172, 0.165], [0.08, 0.042, 0.075])), lat = [1, -1].map((x) => cone([x * 0.13, 1.27, 0.14], [x * 0.085, 1.13, -0.03], 0.052, 0.05));
  const blades = [1, -1].map((x) => cone([x * 0.075, 1.325, 0.13], [x * 0.10, 1.28, 0.06], 0.034, 0.03)), trap = [1, -1].map((x) => cone(mix(nek, hd, 0.15, x * 0.02), [x * 0.16, 1.305, 0.215], 0.042, 0.04)), neck = cone(mix(che, nek, 0.8), mix(nek, hd, 1.05), 0.06, 0.053);
  const legs = sides.map((s) => {
    const x = s === "L" ? 1 : -1, [h, k] = J[`thigh${s}`], a = J[`shin${s}`][1], up = V(0, 0.905, 0.42), back = V(0, -0.45, -0.89).multiplyScalar(-1);
    const thigh = cone(a3(h), a3(k), 0.081, 0.05), quad = cone(mix(h, k, 0.28, x * 0.012, up.y * 0.02, up.z * 0.02), mix(h, k, 0.72, x * 0.008, up.y * 0.014, up.z * 0.014), 0.066, 0.048), vast = cone(mix(h, k, 0.62, -x * 0.02, 0.006, 0), mix(h, k, 0.86, -x * 0.018, 0.0, 0), 0.04, 0.028), ham = cone(mix(h, k, 0.2, 0, -0.03, -0.012), mix(h, k, 0.75, 0, -0.018, -0.01), 0.055, 0.034);
    const cap = ball([k.x, k.y + 0.008, k.z + 0.012], 0.044), shin = cone(a3(k), a3(a), 0.043, 0.029), calf = cone(mix(k, a, 0.2, -x * 0.004, back.y * -0.012, -0.022), mix(k, a, 0.46, -x * 0.003, 0.012, -0.018), 0.043, 0.036), low = cone(mix(k, a, 0.5, 0, 0.006, -0.008), a3(a), 0.03, 0.026), mal = ball([a.x, a.y, a.z], 0.031);
    return (X: number, Y: number, Z: number) => { let d = smin(thigh(X, Y, Z), quad(X, Y, Z), 0.04); d = smin(d, vast(X, Y, Z), 0.03); d = smin(d, ham(X, Y, Z), 0.04); d = smin(d, cap(X, Y, Z), 0.03); d = smin(d, shin(X, Y, Z), 0.03); d = smin(d, calf(X, Y, Z), 0.03); d = smin(d, low(X, Y, Z), 0.02); return smin(d, mal(X, Y, Z), 0.015); };
  });
  const arms = sides.map((s) => {
    const x = s === "L" ? 1 : -1, [h, e] = J[`upper${s}`], w = J[`fore${s}`][1];
    const delt = egg([h.x - x * 0.002, h.y - 0.004, h.z + 0.006], [0.05, 0.053, 0.055]), up = cone(a3(h), a3(e), 0.042, 0.032), bi = cone(mix(h, e, 0.35, 0, 0.004, 0.012), mix(h, e, 0.68, 0, 0.004, 0.01), 0.036, 0.031), tri = cone(mix(h, e, 0.3, 0, -0.012, -0.012), mix(h, e, 0.65, 0, -0.008, -0.01), 0.036, 0.029), el = ball(a3(e), 0.033), fo = cone(a3(e), a3(w), 0.034, 0.023), mus = cone(mix(e, w, 0.15, x * 0.006, 0.004, 0), mix(e, w, 0.4, x * 0.003, 0.003, 0), 0.037, 0.031);
    return (X: number, Y: number, Z: number) => { let d = smin(delt(X, Y, Z), up(X, Y, Z), 0.035); d = smin(d, bi(X, Y, Z), 0.025); d = smin(d, tri(X, Y, Z), 0.025); d = smin(d, el(X, Y, Z), 0.02); d = smin(d, fo(X, Y, Z), 0.02); return smin(d, mus(X, Y, Z), 0.025); };
  });
  const f: Sdf = (x, y, z) => {
    let t = smin(smin(torso[0](x, y, z), torso[1](x, y, z), 0.05), torso[2](x, y, z), 0.05);
    for (const g of glute) t = smin(t, g(x, y, z), 0.05); for (const g of lat) t = smin(t, g(x, y, z), 0.05); for (const g of pecs) t = smin(t, g(x, y, z), 0.05); for (const g of blades) t = smin(t, g(x, y, z), 0.04); for (const g of trap) t = smin(t, g(x, y, z), 0.05); t = smin(t, neck(x, y, z), 0.035);
    const m = x > 0 ? 0 : 1;                               // each half only blends with its own limbs
    return smin(smin(t, legs[m](x, y, z), 0.045), arms[m](x, y, z), 0.045);
  };
  const g = sculpt(f, [-0.33, 0.355, -0.36], [0.33, 1.47, 0.68], 0.0125), p = g.attributes.position, n = p.count;
  const zone = new Float32Array(n * 3), wrap = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), q = V(0, 0, 0);
  const seg = (a: THREE.Vector3, b: THREE.Vector3) => { const d = b.clone().sub(a), t = q.clone().sub(a).dot(d) / d.lengthSq(), c = Math.max(0, Math.min(1, t)); return { t, d: q.distanceTo(a.clone().addScaledVector(d, c)) }; };
  const R: Record<string, number> = { pelvis: 0.125, waist: 0.12, chest: 0.13, neck: 0.055, thigh: 0.075, shin: 0.042, upper: 0.042, fore: 0.032 };
  for (let i = 0; i < n; i++) {
    q.fromBufferAttribute(p, i); const s = q.x > 0 ? "L" : "R";
    const own = BONES.map((b, k) => ({ b, k })).filter(({ b }) => !/[LR]$/.test(b) || b.endsWith(s)).map(({ b, k }) => { const r = seg(J[b][0], J[b][1]), base = b.replace(/[LR]$/, ""); return { k, base, t: r.t, u: r.d / R[base] }; });
    // Nearest bones share each point; the falloff decides how softly a joint creases.
    const best = own.map((o) => ({ ...o, w: Math.exp(-3.4 * o.u * o.u) + 1e-9 })).sort((a, b) => b.w - a.w).slice(0, 4), sum = best.reduce((a, b) => a + b.w, 0);
    best.forEach((b, j) => { si[i * 4 + j] = b.k; sw[i * 4 + j] = b.w / sum; });
    const get = (n_: string) => own.find((o) => o.base === n_)!, th = get("thigh"), sh = get("shin"), up = get("upper"), fo = get("fore"), leg = Math.min(th.u, sh.u) < Math.min(get("pelvis").u, get("waist").u, up.u, fo.u) || q.y < 0.83, arm = Math.min(up.u, fo.u) < Math.min(get("chest").u, get("waist").u, th.u, sh.u) && Math.abs(q.x) > 0.14;
    zone[i * 3] = leg ? (sh.u < th.u && sh.t > 0 ? 1 + sh.t : Math.min(1, th.t)) : 0; zone[i * 3 + 1] = arm ? (fo.u < up.u && fo.t > 0 ? 1 + fo.t : Math.max(0, Math.min(1, up.t))) : 0;
    // Height along the spine, 0 at the saddle to 1 at the collar, 1.3 up the neck.
    let acc = 0; const L = [pel.distanceTo(wai), wai.distanceTo(che), che.distanceTo(nek)], tot = L[0] + L[1] + L[2], tr = (["pelvis", "waist", "chest"] as const).map((b, k) => { const o = get(b), v = (acc + Math.max(k ? 0 : -0.4, Math.min(k === 2 ? 1.6 : 1, o.t)) * L[k]) / tot; acc += L[k]; return { v, w: Math.exp(-4 * o.u * o.u) }; }); zone[i * 3 + 2] = tr.reduce((a, b) => a + b.v * b.w, 0) / tr.reduce((a, b) => a + b.w, 1e-9);
    // Offset from the spine (sideways, outwards from the back) gives a wrap-around angle for the jersey print.
    const cen = zone[i * 3 + 2] < 0.36 ? seg(pel, wai) : zone[i * 3 + 2] < 0.7 ? seg(wai, che) : seg(che, nek); void cen; const axis = nek.clone().sub(pel).normalize(), back = V(0, axis.z, -axis.y).multiplyScalar(-1); if (back.y < 0) back.negate(); const mid = pel.clone().lerp(nek, Math.max(0, Math.min(1, zone[i * 3 + 2]))).add(V(0, 0.01, 0)), o = q.clone().sub(mid);
    wrap.set([o.x * W, o.dot(back), 0], i * 3);
  }
  g.setAttribute("zone", new THREE.BufferAttribute(zone, 3)); g.setAttribute("wrap", new THREE.BufferAttribute(wrap, 3)); g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
  return g;
}

/** Head in its own space: origin between the ears, +z out of the nose. Vertex colours are multiplied by the skin tone. */
export function headGeometry(h = 0.0042): THREE.BufferGeometry {
  const parts = {
    skull: egg([0, 0.036, -0.014], [0.0745, 0.088, 0.094]), face: egg([0, -0.026, 0.030], [0.057, 0.082, 0.058]), jaw: egg([0, -0.068, 0.036], [0.047, 0.036, 0.046]), chin: ball([0, -0.092, 0.066], 0.0155),
    brow: cone([-0.032, 0.017, 0.079], [0.032, 0.017, 0.079], 0.0105, 0.0105), bridge: cone([0, 0.012, 0.086], [0, -0.030, 0.1035], 0.0075, 0.0085), tip: ball([0, -0.033, 0.1055], 0.0092), neck: cone([0, -0.05, -0.020], [0, -0.115, -0.045], 0.053, 0.050),
    up: cone([-0.017, -0.0595, 0.084], [0.017, -0.0595, 0.084], 0.0048, 0.0048), low: cone([-0.013, -0.0685, 0.0825], [0.013, -0.0685, 0.0825], 0.0058, 0.0058), gap: cone([-0.021, -0.0638, 0.0915], [0.021, -0.0638, 0.0915], 0.0016, 0.0016), stern: [1, -1].map((x) => cone([x * 0.062, -0.03, -0.01], [x * 0.03, -0.12, -0.01], 0.012, 0.012)),
    cheek: [1, -1].map((x) => egg([x * 0.041, -0.02, 0.058], [0.018, 0.014, 0.018])), socket: [1, -1].map((x) => egg([x * 0.0305, -0.0005, 0.0935], [0.0155, 0.0085, 0.013])), wing: [1, -1].map((x) => ball([x * 0.0095, -0.0355, 0.0965], 0.0072)), hollow: [1, -1].map((x) => egg([x * 0.062, -0.052, 0.055], [0.016, 0.022, 0.026])),
    ear: [1, -1].map((x) => egg([x * 0.0755, -0.008, -0.012], [0.0065, 0.030, 0.018])), bowl: [1, -1].map((x) => egg([x * 0.083, -0.006, -0.008], [0.006, 0.018, 0.010])), lid: [1, -1].map((x) => cone([x * 0.018, 0.0060, 0.0838], [x * 0.043, 0.0042, 0.0770], 0.0052, 0.0046)),
  };
  const f: Sdf = (x, y, z) => {
    const i = x > 0 ? 0 : 1; let d = smin(parts.skull(x, y, z), parts.face(x, y, z), 0.04); d = smin(d, parts.jaw(x, y, z), 0.03); d = smin(d, parts.chin(x, y, z), 0.022); d = smin(d, parts.neck(x, y, z), 0.022); d = smin(d, parts.stern[i](x, y, z), 0.018); d = smin(d, parts.cheek[i](x, y, z), 0.022); d = carve(d, parts.hollow[i](x, y, z), 0.022);
    d = smin(d, parts.brow(x, y, z), 0.016); d = carve(d, parts.socket[i](x, y, z), 0.012); d = smin(d, parts.lid[i](x, y, z), 0.005); d = smin(d, parts.bridge(x, y, z), 0.012); d = smin(d, parts.tip(x, y, z), 0.009); d = smin(d, parts.wing[i](x, y, z), 0.006); d = smin(d, parts.up(x, y, z), 0.007); d = smin(d, parts.low(x, y, z), 0.007); d = carve(d, parts.gap(x, y, z), 0.004);
    return smin(d, carve(parts.ear[i](x, y, z), parts.bowl[i](x, y, z), 0.006), 0.008);
  };
  const g = sculpt(f, [-0.092, -0.185, -0.122], [0.092, 0.13, 0.122], h), p = g.attributes.position, c = new Float32Array(p.count * 3), ss = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i); let r = 1, gr = 1, b = 1; const tint = (k: number, R: number, G: number, B: number) => { r += (r * R - r) * k; gr += (gr * G - gr) * k; b += (b * B - b) * k; };
    tint(Math.max(0, 1 - Math.min(parts.up(x, y, z), parts.low(x, y, z)) / 0.0025) * (z > 0.07 ? 1 : 0) * 0.75, 0.86, 0.52, 0.52);                                        // lips
    tint(ss(0.022, 0.0, Math.hypot(x - 0.042, y + 0.022, z - 0.066)) * 0.4 + ss(0.016, 0, Math.hypot(x, y + 0.034, z - 0.11)) * 0.35, 1.06, 0.78, 0.76);                   // flushed cheeks and nose
    tint(ss(0.0055, 0.002, Math.hypot((y - 0.0205 + (x - 0.03) * (x - 0.03) * 7) * 1.0, Math.max(0, Math.abs(x - 0.0305) - 0.0125))) * (z > 0.05 ? 0.85 : 0), 0.24, 0.2, 0.18);   // eyebrows
    tint(ss(-0.04, -0.06, y) * ss(0.0, 0.03, z) * ss(-0.115, -0.095, y) * 0.22, 0.72, 0.74, 0.8);                                                                    // stubble
    tint(ss(-0.005, 0.012, y + (z - 0.02) * -0.55) * ss(0.055, 0.035, z) * (x < 0.071 ? 1 : 0) + ss(0.0, -0.03, z + 0.03) * ss(-0.075, -0.055, y), 0.2, 0.16, 0.14);                     // hair
    c.set([Math.min(1.1, r), gr, b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(c, 3)); return g;
}

/** Ventilated road helmet. */
export function roadHelmet(): THREE.BufferGeometry {
  const out = egg([0, 0.050, -0.018], [0.094, 0.098, 0.136]), inn = egg([0, 0.040, -0.016], [0.081, 0.086, 0.119]), tail = cone([0, 0.055, -0.10], [0, 0.030, -0.145], 0.05, 0.032);
  const slots: Sdf[] = []; for (const x of [0, 0.029, 0.057]) for (const s of x ? [1, -1] : [1]) { slots.push(cone([s * x, 0.150 - x * 0.55, 0.045], [s * x * 1.12, 0.080 - x * 0.35, 0.135], 0.0088, 0.0095)); slots.push(cone([s * x * 1.05, 0.142 - x * 0.62, -0.055], [s * x * 1.05, 0.158 - x * 0.62, 0.012], 0.0082, 0.0086)); if (x < 0.05) slots.push(cone([s * (x + 0.012), 0.118 - x * 0.4, -0.112], [s * (x + 0.012), 0.05, -0.18], 0.0085, 0.0095)); }
  for (const s of [1, -1]) for (const z of [0.045, -0.02, -0.08]) slots.push(cone([s * 0.112, 0.062, z], [s * 0.088, 0.088, z - 0.035], 0.0085, 0.0075));
  return sculpt((x, y, z) => { let d = carve(smin(out(x, y, z), tail(x, y, z), 0.03), inn(x, y, z), 0.004); d = carve(d, y - 0.022 - 0.16 * Math.max(0, z) - 0.05 * Math.max(0, -z - 0.05) , 0.008) ; for (const s of slots) d = carve(d, s(x, y, z), 0.007); return d; }, [-0.104, 0.0, -0.19], [0.104, 0.162, 0.135], 0.0042);
}
/** Aero helmet: smooth bowl over the ears, short truncated tail, wide visor painted in by the shader. */
export function ttHelmet(): THREE.BufferGeometry {
  const bowl = egg([0, 0.038, 0.0], [0.099, 0.108, 0.134]), tail = cone([0, 0.052, -0.05], [0, 0.030, -0.215], 0.088, 0.040), cheek = [1, -1].map((x) => egg([x * 0.071, -0.022, -0.002], [0.025, 0.060, 0.078])), inn = egg([0, 0.006, 0.012], [0.080, 0.118, 0.106]), vents = [1, -1].map((x) => cone([x * 0.020, 0.118, 0.112], [x * 0.024, 0.145, 0.055], 0.0055, 0.0065));
  return sculpt((x, y, z) => { let d = smin(bowl(x, y, z), tail(x, y, z), 0.06); d = smin(d, cheek[x > 0 ? 0 : 1](x, y, z), 0.035); d = carve(d, y + 0.034 + 0.030 * Math.max(0, 1 - Math.abs(z) / 0.09), 0.010); d = carve(d, z + 0.222, 0.008); d = carve(d, inn(x, y, z), 0.004); for (const v of vents) d = carve(d, v(x, y, z), 0.005); return d; }, [-0.112, -0.095, -0.24], [0.112, 0.155, 0.142], 0.0046);
}
/** Road shoe, sole at y = 0, toe forwards. */
export function shoeGeometry(): THREE.BufferGeometry {
  const heel = egg([0, 0.040, -0.085], [0.034, 0.044, 0.042]), mid = cone([0, 0.036, -0.07], [0, 0.034, 0.06], 0.035, 0.037, 1.05), toe = egg([-0.003, 0.028, 0.10], [0.041, 0.029, 0.055]), tongue = cone([0, 0.062, -0.045], [0, 0.048, 0.03], 0.031, 0.029), hole = cone([0, 0.085, -0.062], [0, 0.14, -0.075], 0.026, 0.032), dial = [0.02, 0.062].map((z) => cone([-0.006, 0.071 - z * 0.24, z], [-0.006, 0.079 - z * 0.24, z + 0.002], 0.0085, 0.0085));
  return sculpt((x, y, z) => { let d = smin(heel(x, y, z), mid(x, y, z), 0.03); d = smin(d, toe(x, y, z), 0.035); d = smin(d, tongue(x, y, z), 0.025); d = carve(d, hole(x, y, z), 0.006); for (const k of dial) d = smin(d, k(x, y, z), 0.003); return carve(d, y - 0.002, 0.006); }, [-0.052, -0.006, -0.135], [0.052, 0.092, 0.162], 0.0058);
}
/** Gloved hand curled round a hood or extension; the grip runs along +z through the origin. */
export function handGeometry(): THREE.BufferGeometry {
  const palm = egg([0, 0.020, -0.012], [0.040, 0.0155, 0.046]), wrist = cone([0, 0.022, -0.055], [0, 0.024, -0.085], 0.025, 0.024, 0.85), f: Sdf[] = [];
  for (let i = 0; i < 4; i++) { const z = 0.030 - i * 0.0185, l = [0.95, 1, 0.97, 0.85][i]; f.push(cone([0.022, 0.022, z], [0.040 * l, 0.006, z + 0.004], 0.0098, 0.0092), cone([0.040 * l, 0.006, z + 0.004], [0.030, -0.018 * l, z + 0.005], 0.009, 0.0082), cone([0.030, -0.018 * l, z + 0.005], [0.010, -0.024 * l, z + 0.004], 0.0082, 0.0074)); }
  f.push(cone([-0.026, 0.016, -0.018], [-0.036, 0.004, 0.016], 0.0125, 0.0105), cone([-0.036, 0.004, 0.016], [-0.022, -0.014, 0.036], 0.0102, 0.0088));
  return sculpt((x, y, z) => { let d = smin(palm(x, y, z), wrist(x, y, z), 0.02), m = 1; for (const q of f) m = Math.min(m, q(x, y, z)); return smin(d, m, 0.009); }, [-0.056, -0.042, -0.118], [0.058, 0.055, 0.062], 0.0052);
}

/** Standing spectator, one blended mesh. uv.x = 2 tags arms so the shader can wave them; colours mark the clothes. */
export function spectator(kind: number): THREE.BufferGeometry {
  const f = kind === 1, hip = f ? 0.105 : 0.098, sh = f ? 0.165 : 0.195, belly = kind === 2 ? 0.018 : 0;
  const torso: Sdf[] = [cone([0, 0.93, -0.005], [0, 1.12, 0], f ? 0.112 : 0.106, f ? 0.088 : 0.1, 0.72), cone([0, 1.12, 0], [0, 1.33, -0.005], f ? 0.088 : 0.1, 0.108, 0.72), cone([-sh + 0.03, 1.40, -0.01], [sh - 0.03, 1.40, -0.01], 0.056, 0.056), egg([0, 1.10, 0.03 + belly], [0.11 + belly, 0.13, 0.09 + belly * 0.7])];
  if (f) torso.push(...[1, -1].map((x) => ball([x * 0.065, 1.285, 0.062], 0.062)));
  const head: Sdf[] = [egg([0, 1.665, -0.005], [0.076, 0.105, 0.094]), egg([0, 1.605, 0.028], [0.055, 0.065, 0.055]), ball([0, 1.618, 0.095], 0.012), cone([0, 1.42, -0.01], [0, 1.58, 0], 0.056, 0.05)];
  if (f) head.push(cone([0, 1.70, -0.07], [0, 1.45, -0.085], 0.06, 0.045)); if (kind === 0) head.push(egg([0, 1.715, 0.085], [0.07, 0.01, 0.085]));
  const legs = [1, -1].map((x) => [cone([x * hip * 0.9, 0.9, 0], [x * 0.1, 0.5, 0.012], 0.088, 0.056), cone([x * 0.1, 0.5, 0.0], [x * 0.105, 0.1, -0.015], 0.053, 0.034), egg([x * 0.1, 0.36, -0.016], [0.05, 0.12, 0.052]), egg([x * 0.112, 0.045, 0.045], [0.044, 0.045, 0.125])]), short = [1, -1].map((x) => cone([x * hip * 0.85, 0.9, 0], [x * 0.105, 0.55, 0.006], 0.105, 0.085));
  const arms = [1, -1].map((x) => [cone([x * sh, 1.395, -0.01], [x * (sh + 0.06), 1.12, -0.015], 0.05, 0.037), cone([x * (sh + 0.06), 1.12, -0.015], [x * (sh + 0.075), 0.87, 0.07], 0.036, 0.026), egg([x * (sh + 0.078), 0.80, 0.09], [0.022, 0.05, 0.036])]);
  const S: Sdf = (x, y, z) => { const i = x > 0 ? 0 : 1; let d = torso[0](x, y, z); for (let k = 1; k < torso.length; k++) d = smin(d, torso[k](x, y, z), 0.05); let h = head[0](x, y, z); for (let k = 1; k < head.length; k++) h = smin(h, head[k](x, y, z), 0.025); d = smin(d, h, 0.03); let l = 1; for (const q of legs[i]) l = smin(l, q(x, y, z), 0.03); d = smin(smin(d, short[i](x, y, z), 0.03), l, 0.02); let a = 1; for (const q of arms[i]) a = smin(a, q(x, y, z), 0.025); return smin(d, a, 0.03); };
  const g = sculpt(S, [-0.36, -0.02, -0.2], [0.36, 1.82, 0.24], 0.027), p = g.attributes.position, c = new Float32Array(p.count * 3), uv = new Float32Array(p.count * 2), pants = new THREE.Color([0x2f3b52, 0x8a8f96, 0x5a4b3c][kind]), hair = new THREE.Color([0x1c5d6b, 0x4a2f1c, 0x7a7672][kind]), skin = new THREE.Color(0xc08a68), shades = new THREE.Color(0x15171a);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), s = x > 0 ? 0 : 1, a = Math.min(...arms[s].map((q) => q(x, y, z))) < Math.min(...torso.map((q) => q(x, y, z)), short[s](x, y, z)) - 0.004; uv[i * 2] = a ? 2 : 0;
    const col = a ? (y > 1.2 ? null : skin) : y > 1.47 ? (kind !== 1 && z > 0.055 && y > 1.648 && y < 1.688 ? shades : y > 1.70 || (z < 0.02 && y > 1.60) || (z < -0.03 && y > 1.54) || (f && z < -0.03) || (kind === 0 && y > 1.695) ? hair : skin) : y > 0.96 ? null : y > 0.52 ? pants : y < 0.1 ? new THREE.Color(0xe2e2e0) : skin;
    if (col) col.toArray(c, i * 3); else c.set([1, 1, 1], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(c, 3)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); return g;
}
