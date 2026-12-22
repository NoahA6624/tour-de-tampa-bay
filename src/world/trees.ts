import * as THREE from "three";
import { rng } from "../sim/profiles";
import type { Heights } from "./ground";
import { Scatter, type Spot } from "./instances";

/** Texture atlas: left = oak leaf spray, middle = palm frond, right = bark. */
function atlas(): THREE.CanvasTexture {
  const S = 512, c = document.createElement("canvas"); c.width = S * 3; c.height = S;
  const g = c.getContext("2d")!, r = rng(21);
  const leaf = (x: number, y: number, a: number, l: number, w: number, col: string) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = col; g.beginPath(); g.ellipse(l / 2, 0, l / 2, w / 2, 0, 0, 7); g.fill(); g.restore(); };
  for (let i = 0; i < 2300; i++) {
    const a = r() * 7, d = Math.pow(r(), 0.6) * S * 0.43, t = i / 2300, v = 34 + t * 60 + r() * 34;
    leaf(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, r() * 7, 12 + r() * 11, 5 + r() * 4.5, `rgb(${v * 0.72 | 0},${v * 1.02 | 0},${v * 0.36 | 0})`);
  }
  g.lineCap = "round";
  for (let i = 0; i < 74; i++) for (const s of [-1, 1]) {
    const t = i / 74, y = S * (0.985 - t * 0.95), len = S * 0.47 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.92)) * (0.92 + r() * 0.12), v = 70 + r() * 55;
    g.strokeStyle = `rgb(${v * 0.78 | 0},${v * 1.05 | 0},${v * 0.42 | 0})`; g.lineWidth = 5.2 - t * 2;
    g.beginPath(); g.moveTo(S * 1.5, y); g.quadraticCurveTo(S * 1.5 + s * len * 0.6, y - len * 0.42, S * 1.5 + s * len, y - len * 0.30); g.stroke();
  }
  g.strokeStyle = "rgb(140,138,80)"; g.lineWidth = 8; g.beginPath(); g.moveTo(S * 1.5, S); g.lineTo(S * 1.5, S * 0.04); g.stroke();
  g.fillStyle = "rgb(118,104,88)"; g.fillRect(S * 2, 0, S, S);
  for (let i = 0; i < 1500; i++) { const v = 70 + r() * 85; g.fillStyle = `rgba(${v},${v * 0.9},${v * 0.78},.5)`; g.fillRect(S * 2 + r() * S, r() * S, 3 + r() * 5, 10 + r() * 60); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

class Mesh3 {
  p: number[] = []; n: number[] = []; u: number[] = []; i: number[] = []; s: number[] = [];
  v(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, sway: number) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u, v); this.s.push(sway); return this.p.length / 3 - 1; }
  q(a: number, b: number, c: number, d: number) { this.i.push(a, b, c, c, b, d); }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute("sway", new THREE.Float32BufferAttribute(this.s, 1)); g.setIndex(this.i); return g; }
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
function limb(m: Mesh3, a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, sides: number) {
  const d = b.clone().sub(a).normalize(), s = (Math.abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).cross(d).normalize(), t = d.clone().cross(s), L = a.distanceTo(b);
  const ring = [0, 1].map((k) => Array.from({ length: sides + 1 }, (_, i) => { const q = (i / sides) * Math.PI * 2, n = s.clone().multiplyScalar(Math.cos(q)).addScaledVector(t, Math.sin(q)); return m.v((k ? b : a).clone().addScaledVector(n, k ? rb : ra), n, 0.68 + 0.3 * (i / sides), Math.min(0.98, k * L * 0.14), 0); }));
  for (let i = 0; i < sides; i++) m.q(ring[0][i], ring[0][i + 1], ring[1][i], ring[1][i + 1]);
}
/** Live oak, unit crown radius: short trunk, wide spreading dome. Leaf normals point outwards, so the crown shades as a whole. */
function oak(cards: number, size: number, detail: boolean): THREE.BufferGeometry {
  const m = new Mesh3(), r = rng(4), c = V(0, 1.02, 0);
  limb(m, V(0, -0.1, 0), V(0.03, 0.55, 0), 0.085, 0.06, detail ? 8 : 4);
  if (detail) for (let i = 0; i < 6; i++) { const a = i * 1.05 + r(), e = V(Math.cos(a) * 0.62, 0.95 + r() * 0.3, Math.sin(a) * 0.62); limb(m, V(0.03, 0.5, 0), e, 0.045, 0.014, 5); }
  for (let i = 0; i < cards; i++) {
    const a = i * 2.39996, y = 1 - ((i + 0.5) / cards) * 1.35, rr = Math.sqrt(Math.max(0, 1 - y * y)), k = 0.72 + r() * 0.28;
    const o = V(Math.cos(a) * rr * k, c.y + y * 0.52 * k, Math.sin(a) * rr * k), n = o.clone().sub(c).setY((o.y - c.y) * 1.8 + 0.12).normalize();
    const f = V(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.5).add(n).normalize(), x = V(0, 1, 0).cross(f).normalize(), z = f.clone().cross(x), w = size * (0.8 + r() * 0.5);
    const q = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([s, t]) => m.v(o.clone().addScaledVector(x, s * w).addScaledVector(z, t * w), n, s > 0 ? 0.327 : 0.006, t > 0 ? 0.98 : 0.02, 0.4 + rr * 0.6));
    m.q(q[0], q[1], q[2], q[3]);
  }
  return m.build();
}
/** Palm of unit height; `crown` is frond length relative to the height, `droop` how far they hang. */
function palm(fronds: number, crown: number, droop: number, thick: number, seg: number, skirt: boolean): THREE.BufferGeometry {
  const m = new Mesh3(), r = rng(8), bend = 0.02;
  for (let i = 0; i < (seg > 2 ? 4 : 1); i++) { const k = seg > 2 ? 4 : 1, p = (t: number) => V(bend * t * t, t, 0); limb(m, p(i / k).setY(i ? i / k : -0.03), p((i + 1) / k), thick * (1.15 - 0.35 * (i / k)), thick * (1.15 - 0.35 * ((i + 1) / k)), seg > 2 ? 8 : 4); }
  const top = V(bend, 1, 0);
  const frond = (a: number, lift: number, len: number, dr: number, dead: boolean) => {
    const dir = V(Math.cos(a), 0, Math.sin(a)), side = V(-dir.z, 0, dir.x), W = len * (dead ? 0.2 : 0.34), row: number[][] = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, c = top.clone().addScaledVector(dir, len * t * (1 - 0.18 * t)).add(V(0, len * (lift * t - dr * t * t), 0)), n = V(dir.x * 0.45, 0.85, dir.z * 0.45).normalize(), v = 0.01 + t * 0.97;
      row.push([m.v(c.clone().addScaledVector(side, -W).add(V(0, -W * 0.38, 0)), n, 0.336, v, t), m.v(c, n, 0.5, v, t), m.v(c.clone().addScaledVector(side, W).add(V(0, -W * 0.38, 0)), n, 0.664, v, t)]);
      if (i) { const p = row[i - 1], q = row[i]; m.q(p[0], p[1], q[0], q[1]); m.q(p[1], p[2], q[1], q[2]); }
    }
  };
  for (let i = 0; i < fronds; i++) { const k = i / fronds; frond(i * 2.39996 + r() * 0.3, 1.15 - k * 1.35, crown * (0.85 + r() * 0.25), droop * (0.75 + k * 0.6), false); }
  if (skirt) for (let i = 0; i < 9; i++) frond(i * 0.7 + r(), -0.9, crown * 0.6, 0.55, true);
  return m.build();
}

export function buildTrees(raw: Int16Array, hts: Heights) {
  const map = atlas(), time = { value: 0 }, kinds: Spot[][] = [[], [], []];
  for (let i = 0; i < raw.length; i += 4) {
    const x = raw[i] * hts.course.d.treeUnit, z = raw[i + 1] * hts.course.d.treeUnit, size = raw[i + 2] / 10, k = raw[i + 3], r = rng(i + 1), y = hts.at(x, z) - 0.05;
    const v = 0.8 + r() * 0.4, color = new THREE.Color(v * (0.92 + r() * 0.2), v, v * (0.85 + r() * 0.15));
    const h = k === 0 ? size * (0.95 + r() * 0.3) : k === 1 ? 6 + r() * 4 : 13 + r() * 6.5;
    kinds[k].push({ x, y, z, rot: r() * 6.28, sx: k === 0 ? size : h, sy: h, color, seed: r() });
  }
  const mat = new THREE.MeshStandardMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.72, alphaToCoverage: false });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float sway; attribute vec2 aInst; uniform float uTime;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat ph = uTime*1.7 + aInst.x*40.; transformed += sway*sway*vec3(sin(ph+position.y*3.), .5*sin(ph*1.3+position.x*5.), cos(ph*.8+position.z*4.))*.013;");
    // Keep the outward normal on both faces of a leaf card, and let some sun through the leaves.
    s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;")
      .replace("#include <opaque_fragment>", "if (vMapUv.x < .665) outgoingLight += diffuseColor.rgb*vec3(.20,.24,.06);\n#include <opaque_fragment>");
  };
  const g = new THREE.Group();
  const sets = [
    new Scatter(kinds[0], oak(120, 0.30, true), oak(20, 0.56, false), mat, 85, 900, { shadow: true, maxNear: 420, maxFar: 3200 }),
    new Scatter(kinds[1], palm(20, 0.36, 0.95, 0.022, 4, false), palm(9, 0.36, 0.95, 0.022, 2, false), mat, 85, 800, { shadow: true, maxNear: 260, maxFar: 1600 }),
    new Scatter(kinds[2], palm(24, 0.155, 0.9, 0.0125, 4, true), palm(10, 0.165, 0.9, 0.0125, 2, false), mat, 110, 1100, { shadow: true, maxNear: 140, maxFar: 500 }),
  ];
  sets.forEach((s) => s.addTo(g));
  return { group: g, tick(t: number, cam: THREE.Vector3, dx: number, dz: number, k: number) { time.value = t; for (const s of sets) s.update(cam, dx, dz, k); } };
}
