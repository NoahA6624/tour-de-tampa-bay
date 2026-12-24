import * as THREE from "three";
import { ball, carve, cone, egg, sculpt, smin, type Sdf } from "./sdf";

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Road shoe, sole at y = 0, toe forwards. */
export function shoeGeometry(): THREE.BufferGeometry {
  const heel = egg([0, 0.040, -0.085], [0.034, 0.044, 0.042]), mid = cone([0, 0.036, -0.07], [0, 0.034, 0.06], 0.035, 0.037, 1.05), toe = egg([-0.003, 0.028, 0.10], [0.041, 0.029, 0.055]), tongue = cone([0, 0.062, -0.045], [0, 0.048, 0.03], 0.031, 0.029), hole = cone([0, 0.085, -0.062], [0, 0.14, -0.075], 0.026, 0.032), dial = [0.02, 0.062].map((z) => cone([-0.006, 0.071 - z * 0.24, z], [-0.006, 0.079 - z * 0.24, z + 0.002], 0.0085, 0.0085));
  return sculpt((x, y, z) => { let d = smin(heel(x, y, z), mid(x, y, z), 0.03); d = smin(d, toe(x, y, z), 0.035); d = smin(d, tongue(x, y, z), 0.025); d = carve(d, hole(x, y, z), 0.006); for (const k of dial) d = smin(d, k(x, y, z), 0.003); return carve(d, y - 0.002, 0.006); }, [-0.052, -0.006, -0.135], [0.052, 0.092, 0.162], 0.0058);
}
/** Standing spectator, one blended mesh. uv.x = 2 tags arms so the shader can wave them, uv.y = 3 and up tells it whom to paint; colours mark the clothes. */
export function spectator(kind: number): THREE.BufferGeometry {
  const f = kind === 1, hip = f ? 0.105 : 0.098, sh = f ? 0.165 : 0.195, belly = kind === 2 ? 0.018 : 0;
  const torso: Sdf[] = [cone([0, 0.93, -0.005], [0, 1.12, 0], f ? 0.112 : 0.106, f ? 0.088 : 0.1, 0.72), cone([0, 1.12, 0], [0, 1.33, -0.005], f ? 0.088 : 0.1, 0.108, 0.72), cone([-sh + 0.03, 1.40, -0.01], [sh - 0.03, 1.40, -0.01], 0.056, 0.056), egg([0, 1.10, 0.03 + belly], [0.11 + belly, 0.13, 0.09 + belly * 0.7])];
  if (f) torso.push(...[1, -1].map((x) => ball([x * 0.065, 1.285, 0.062], 0.062)));
  const head: Sdf[] = [egg([0, 1.665, -0.005], [0.076, 0.105, 0.094]), egg([0, 1.605, 0.028], [0.055, 0.065, 0.055]), ball([0, 1.618, 0.095], 0.012), cone([0, 1.42, -0.01], [0, 1.58, 0], 0.056, 0.05)];
  if (f) head.push(cone([0, 1.70, -0.07], [0, 1.45, -0.085], 0.06, 0.045)); if (kind === 0) head.push(egg([0, 1.715, 0.085], [0.07, 0.01, 0.085]));
  const legs = [1, -1].map((x) => [cone([x * hip * 0.9, 0.9, 0], [x * 0.1, 0.5, 0.012], 0.088, 0.056), cone([x * 0.1, 0.5, 0.0], [x * 0.105, 0.1, -0.015], 0.053, 0.034), egg([x * 0.1, 0.36, -0.016], [0.05, 0.12, 0.052]), egg([x * 0.112, 0.045, 0.045], [0.044, 0.045, 0.125])]), short = [1, -1].map((x) => cone([x * hip * 0.85, 0.9, 0], [x * 0.105, 0.55, 0.006], 0.105, 0.085));
  const out = f ? 0.05 : 0.012;   // hands clear of the hips, or a raised arm would drag them along
  const arms = [1, -1].map((x) => [cone([x * sh, 1.395, -0.01], [x * (sh + 0.06 + out * 0.6), 1.12, -0.015], 0.05, 0.037), cone([x * (sh + 0.06 + out * 0.6), 1.12, -0.015], [x * (sh + 0.075 + out), 0.87, 0.07], 0.036, 0.026), egg([x * (sh + 0.078 + out), 0.80, 0.09], [0.022, 0.05, 0.036])]);
  const S: Sdf = (x, y, z) => { const i = x > 0 ? 0 : 1; let d = torso[0](x, y, z); for (let k = 1; k < torso.length; k++) d = smin(d, torso[k](x, y, z), 0.05); let h = head[0](x, y, z); for (let k = 1; k < head.length; k++) h = smin(h, head[k](x, y, z), 0.025); d = smin(d, h, 0.03); let l = 1; for (const q of legs[i]) l = smin(l, q(x, y, z), 0.03); d = smin(smin(d, short[i](x, y, z), 0.03), l, 0.02); let a = 1; for (const q of arms[i]) a = smin(a, q(x, y, z), 0.025); return smin(d, a, y > 1.2 ? 0.03 : 0.004); };
  const g = sculpt(S, [-0.36, -0.02, -0.2], [0.36, 1.82, 0.24], 0.027), p = g.attributes.position, c = new Float32Array(p.count * 3), uv = new Float32Array(p.count * 2), pants = new THREE.Color([0x2f3b52, 0x8a8f96, 0x5a4b3c][kind]), hair = new THREE.Color([0x1c5d6b, 0x4a2f1c, 0x7a7672][kind]), skin = new THREE.Color(0xc08a68), shades = new THREE.Color(0x15171a);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), s = x > 0 ? 0 : 1, a = Math.min(...arms[s].map((q) => q(x, y, z))) < Math.min(...torso.map((q) => q(x, y, z)), short[s](x, y, z)) - 0.004; uv[i * 2] = a ? 2 : 0; uv[i * 2 + 1] = 3 + kind;
    const col = a ? (y > 1.2 ? null : skin) : y > 1.47 ? (kind !== 1 && z > 0.055 && y > 1.648 && y < 1.688 ? shades : y > 1.70 || (z < 0.02 && y > 1.60) || (z < -0.03 && y > 1.54) || (f && z < -0.03) || (kind === 0 && y > 1.695) ? hair : skin) : y > 0.96 ? null : y > 0.52 ? pants : y < 0.1 ? new THREE.Color(0xe2e2e0) : skin;
    if (col) col.toArray(c, i * 3); else c.set([1, 1, 1], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(c, 3)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); return g;
}
