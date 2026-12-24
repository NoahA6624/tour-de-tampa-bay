import { square } from "./steps";
import * as THREE from "three";
import { COPY_SHADOW, ORDER, SHADOW_LAYER } from "./detail";

export interface Spot { x: number; y: number; z: number; rot: number; sx: number; sy: number; color?: THREE.Color; seed: number; frame?: number }

/** Side of the squares the copies are sorted into, in metres. */
const CELL = 50;

/**
 * Draws many copies of something with a near model, an optional middle one, and a far one. Every few metres the visible set is rebuilt from what
 * is in range and in front of the camera, so thousands of trees and spectators cost only two draw calls per kind.
 */
export class Scatter {
  readonly near: THREE.InstancedMesh; readonly far: THREE.InstancedMesh | null; readonly mid: THREE.InstancedMesh | null; private casters: (THREE.InstancedMesh | null)[] = []; private dMid: number;
  private lastX = 1e9; private lastZ = 1e9; private lastA = 9;
  private cells = new Map<number, number[]>(); private pose: Float32Array; private seen: { i: number; k: number; d: number }[] = [];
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
    if (this.far) this.far.renderOrder = ORDER.far;   // after what stands nearer and may hide it
    this.pose = new Float32Array(spots.length * 16); const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), z = new THREE.Vector3();
    spots.forEach((s, i) => { m.compose(p.set(s.x, s.y, s.z), q.setFromAxisAngle(up, s.rot), z.set(s.sx, s.sy, s.sx)).toArray(this.pose, i * 16); const k = square(Math.floor(s.x / CELL), Math.floor(s.z / CELL)); (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(i); });
  }
  mirrored = true;
  get meshes() { return [this.near, this.mid, ...this.casters, this.far].filter((m) => m !== null); }
  addTo(g: THREE.Object3D) { g.add(...this.meshes); }
  /** How badly the visible set needs renewing: 1 when the view has moved on a little, more when that starts to show. */
  stale(cam: THREE.Vector3, dirX: number, dirZ: number) { const a = Math.abs(Math.atan2(dirZ, dirX) - this.lastA), turn = Math.min(a, Math.abs(2 * Math.PI - a)); return Math.max(Math.hypot(cam.x - this.lastX, cam.z - this.lastZ) / 6, turn / 0.08); }
  update(cam: THREE.Vector3, dirX: number, dirZ: number, scale = 1) {
    const ang = Math.atan2(dirZ, dirX);
    this.lastX = cam.x; this.lastZ = cam.z; this.lastA = ang;
    const meshes = [this.near, this.mid, this.far], count = [0, 0, 0], m2 = (this.dMid * scale) ** 2, reach = (this.far ? this.dFar : this.dNear) * scale, R = Math.ceil(reach / CELL), ci = Math.floor(cam.x / CELL), cj = Math.floor(cam.z / CELL), n2 = (this.dNear * scale) ** 2, r2 = reach * reach;
    // Nearest first: what is close hides what is behind it before that gets shaded, and when more is in view than fits, the farthest is left out.
    const order: [number, number[]][] = [];
    for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) {
      const cell = this.cells.get(square(i, j)); if (!cell) continue; const dx = (i + 0.5) * CELL - cam.x, dz = (j + 0.5) * CELL - cam.z, d = Math.hypot(dx, dz);
      if (d < reach + CELL && (d < 50 + CELL || dx * dirX + dz * dirZ > d * 0.45 - CELL)) order.push([d, cell]);
    }
    order.sort((a, b) => a[0] - b[0]); let n = 0;
    for (const [, cell] of order) for (const i of cell) {
      const t = this.spots[i], dx = t.x - cam.x, dz = t.z - cam.z, d2 = dx * dx + dz * dz, front = dx * dirX + dz * dirZ;
      if (d2 > r2 || (d2 > 2500 && front < Math.sqrt(d2) * 0.45)) continue;
      const k = this.far && d2 >= n2 ? 2 : this.mid && d2 >= m2 ? 1 : 0; if (count[k] >= meshes[k]!.instanceMatrix.count) continue;
      count[k]++; if (n === this.seen.length) this.seen.push({ i: 0, k: 0, d: 0 }); const q = this.seen[n++]; q.i = i; q.k = k; q.d = d2;
    }
    this.seen.length = n; this.seen.sort((a, b) => a.d - b.d); count.fill(0);
    for (const { i, k } of this.seen) {
      const t = this.spots[i], mesh = meshes[k]!, c = count[k]++, to = mesh.instanceMatrix.array, from = i * 16; for (let e = 0; e < 16; e++) to[c * 16 + e] = this.pose[from + e];
      if (t.color) t.color.toArray(mesh.instanceColor!.array, c * 3);
      mesh.geometry.getAttribute("aInst").setXY(c, t.seed, t.frame ?? 0);
    }
    meshes.forEach((mesh, k) => {
      if (!mesh) return;
      mesh.count = count[k]; mesh.visible = count[k] > 0; const cast = k < 2 && this.casters[k]; if (cast) { cast.count = count[k]; cast.visible = mesh.visible; } if (!mesh.visible) return;
      for (const a of [mesh.instanceMatrix, mesh.instanceColor!, mesh.geometry.getAttribute("aInst") as THREE.InstancedBufferAttribute]) { a.clearUpdateRanges(); a.addUpdateRange(0, count[k] * a.itemSize); a.needsUpdate = true; }
    });
  }
}

/** Renews what is due, a few kinds per frame so that no frame has to do them all. What is long overdue, as after a change of camera, goes at once. */
export function refresh(sets: Scatter[], cam: THREE.Vector3, dx: number, dz: number, scale: number) {
  let left = 2; for (const [s, age] of sets.map((s) => [s, s.stale(cam, dx, dz)] as const).filter((q) => q[1] >= 1).sort((a, b) => b[1] - a[1])) { if (age < 2.5 && left-- <= 0) break; s.update(cam, dx, dz, scale); }
}

/** Collects simple shapes into one vertex-coloured geometry. */
export class Shape {
  private n = 0; private size = 256; private data = { position: new Float32Array(768), normal: new Float32Array(768), uv: new Float32Array(512), color: new Float32Array(768) };
  /** Copies a part in, moved by `m`. Written straight into one set of arrays, because a hedge has thousands of parts. */
  add(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, m?: THREE.Matrix4) {
    const { position: p, normal: q, uv } = g.attributes, ix = g.index, count = ix ? ix.count : p.count; tint.setRGB(1, 1, 1).set(color);
    if (this.n + count > this.size) { while (this.n + count > this.size) this.size *= 2; for (const k of ["position", "normal", "uv", "color"] as const) { const old = this.data[k]; (this.data[k] = new Float32Array(this.size * (k === "uv" ? 2 : 3))).set(old); } }
    const d = this.data, P = p.array, Q = q?.array, U = uv?.array, X = ix?.array, e = (m ?? STILL).elements, t = turn.getNormalMatrix(m ?? STILL).elements, r = tint.r, gr = tint.g, bl = tint.b;
    for (let i = 0, o = this.n * 3, w = this.n * 2; i < count; i++, o += 3, w += 2) {
      const j = X ? X[i] : i, k = j * 3, x = P[k], y = P[k + 1], z = P[k + 2];
      d.position[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; d.position[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; d.position[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      if (Q) { const a = Q[k], b = Q[k + 1], c = Q[k + 2], nx = t[0] * a + t[3] * b + t[6] * c, ny = t[1] * a + t[4] * b + t[7] * c, nz = t[2] * a + t[5] * b + t[8] * c, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; d.normal[o] = nx / l; d.normal[o + 1] = ny / l; d.normal[o + 2] = nz / l; }
      if (U) { d.uv[w] = U[j * 2]; d.uv[w + 1] = U[j * 2 + 1]; }
      d.color[o] = r; d.color[o + 1] = gr; d.color[o + 2] = bl;
    }
    this.n += count; return this;
  }
  build() {
    const g = new THREE.BufferGeometry(); for (const [k, s] of [["position", 3], ["normal", 3], ["uv", 2], ["color", 3]] as const) g.setAttribute(k, new THREE.BufferAttribute(this.data[k].slice(0, this.n * s), s));
    return g;
  }
}
const STILL = new THREE.Matrix4(), turn = new THREE.Matrix3(), tint = new THREE.Color();
export const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
