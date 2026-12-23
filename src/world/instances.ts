import * as THREE from "three";
import { COPY_SHADOW, SHADOW_LAYER } from "./detail";

export interface Spot { x: number; y: number; z: number; rot: number; sx: number; sy: number; color?: THREE.Color; seed: number; frame?: number }

/**
 * Draws many copies of something with a near model, an optional middle one, and a far one. Every few metres the visible set is rebuilt from what
 * is in range and in front of the camera, so thousands of trees and spectators cost only two draw calls per kind.
 */
export class Scatter {
  readonly near: THREE.InstancedMesh; readonly far: THREE.InstancedMesh | null; readonly mid: THREE.InstancedMesh | null; private casters: (THREE.InstancedMesh | null)[] = []; private dMid: number;
  private lastX = 1e9; private lastZ = 1e9; private lastA = 9;
  private grid = new Map<string, Spot[]>();
  constructor(readonly spots: Spot[], near: THREE.BufferGeometry, far: THREE.BufferGeometry | null, mat: THREE.Material, readonly dNear: number, readonly dFar: number, opts: { shadow?: boolean; /** Simpler shape that casts the shadow. */ caster?: THREE.BufferGeometry; /** Lighter model from this distance up to dNear. */ mid?: { shape: THREE.BufferGeometry; from: number }; maxNear: number; maxFar: number }) {
    const make = (g: THREE.BufferGeometry, n: number) => {
      const m = new THREE.InstancedMesh(g.clone(), mat, n); m.frustumCulled = false; m.count = 0; m.receiveShadow = true;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
      m.geometry.setAttribute("aInst", new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2));
      return m;
    };
    this.near = make(near, Math.min(spots.length, opts.maxNear) || 1); this.dMid = opts.mid?.from ?? dNear; this.mid = opts.mid ? make(opts.mid.shape, Math.min(spots.length, opts.maxNear) || 1) : null;
    for (const m of [this.near, this.mid]) {
      if (!m) continue;
      m.castShadow = !!opts.shadow && !opts.caster; if (!mat.alphaTest) m.customDepthMaterial = COPY_SHADOW;
      if (opts.caster) { const c = new THREE.InstancedMesh(opts.caster, mat, 1); this.casters.push(c); c.instanceMatrix = m.instanceMatrix; c.instanceColor = m.instanceColor; c.frustumCulled = false; c.castShadow = true; c.customDepthMaterial = COPY_SHADOW; c.layers.set(SHADOW_LAYER); }
    }
    this.far = far ? make(far, Math.min(spots.length, opts.maxFar) || 1) : null;
    for (const s of spots) { const k = `${Math.floor(s.x / 100)},${Math.floor(s.z / 100)}`; (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push(s); }
  }
  addTo(g: THREE.Object3D) { for (const m of [this.near, this.mid, ...this.casters, this.far]) if (m) g.add(m); }
  update(cam: THREE.Vector3, dirX: number, dirZ: number, scale = 1) {
    const ang = Math.atan2(dirZ, dirX);
    if (Math.hypot(cam.x - this.lastX, cam.z - this.lastZ) < 6 && Math.abs(ang - this.lastA) < 0.08) return;
    this.lastX = cam.x; this.lastZ = cam.z; this.lastA = ang;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3();
    const meshes = [this.near, this.mid, this.far], count = [0, 0, 0], found: Spot[][] = [[], [], []], m2 = (this.dMid * scale) ** 2, reach = (this.far ? this.dFar : this.dNear) * scale, R = Math.ceil(reach / 100), ci = Math.floor(cam.x / 100), cj = Math.floor(cam.z / 100), n2 = (this.dNear * scale) ** 2, r2 = reach * reach;
    for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) for (const t of this.grid.get(`${i},${j}`) ?? []) {
      const dx = t.x - cam.x, dz = t.z - cam.z, d2 = dx * dx + dz * dz, front = dx * dirX + dz * dirZ;
      if (d2 > r2 || (d2 > 2500 && front < Math.sqrt(d2) * 0.45)) continue;
      found[this.far && d2 >= n2 ? 2 : this.mid && d2 >= m2 ? 1 : 0].push(t);
    }
    for (let k = 0; k < 3; k++) {
      const mesh = meshes[k]; if (!mesh) continue; const room = mesh.instanceMatrix.count, list = found[k];
      // More than fit: leave out the farthest, which stand behind the others.
      if (list.length > room) { const away = (t: Spot) => (t.x - cam.x) ** 2 + (t.z - cam.z) ** 2; list.sort((a, b) => away(a) - away(b)); list.length = room; }
      const a = mesh.geometry.getAttribute("aInst"); for (const t of list) { const c = count[k]++;
      m.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(up, t.rot), s.set(t.sx, t.sy, t.sx)); mesh.setMatrixAt(c, m);
      if (t.color) t.color.toArray(mesh.instanceColor!.array, c * 3);
      a.setXY(c, t.seed, t.frame ?? 0); }
    }
    meshes.forEach((mesh, k) => {
      if (!mesh) return;
      mesh.count = count[k]; mesh.visible = count[k] > 0; const cast = k < 2 && this.casters[k]; if (cast) { cast.count = count[k]; cast.visible = mesh.visible; } if (!mesh.visible) return;
      for (const a of [mesh.instanceMatrix, mesh.instanceColor!, mesh.geometry.getAttribute("aInst") as THREE.InstancedBufferAttribute]) { a.clearUpdateRanges(); a.addUpdateRange(0, count[k] * a.itemSize); a.needsUpdate = true; }
    });
  }
}

/** Collects simple shapes into one vertex-coloured geometry. */
export class Shape {
  private parts: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, m?: THREE.Matrix4) {
    const x = g.index ? g.toNonIndexed() : g.clone(); if (m) x.applyMatrix4(m);
    const c = new THREE.Color(color), n = x.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    x.setAttribute("color", new THREE.BufferAttribute(a, 3)); this.parts.push(x); return this;
  }
  build() {
    const n = this.parts.reduce((a, p) => a + p.attributes.position.count, 0), g = new THREE.BufferGeometry();
    for (const [k, s] of [["position", 3], ["normal", 3], ["uv", 2], ["color", 3]] as const) {
      const out = new Float32Array(n * s); let o = 0;
      for (const p of this.parts) { const a = p.attributes[k]; if (a) out.set(a.array as Float32Array, o); o += p.attributes.position.count * s; }
      g.setAttribute(k, new THREE.BufferAttribute(out, s));
    }
    return g;
  }
}
export const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
