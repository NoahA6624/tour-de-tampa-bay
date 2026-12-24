import * as THREE from "three";

/**
 * The bones of one rider and bike, worked out once when the rider moves. Three.js would do so again for the mirror, the shadows and the picture.
 * They are measured from the rider's own place on the road, not from the middle of the map, so a pose stays good while the rider rolls on.
 */
export class Rig extends THREE.Skeleton {
  /** `rest` is where each bone sits in the shape it moves; a wheel or a pedal is drawn around its own axle, at zero. */
  constructor(bones: THREE.Bone[], private readonly rest: THREE.Vector3[]) { super(bones, rest.map((p) => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z))); this.settle(); }
  /** Takes over the pose the bones have now. */
  settle() {
    const M = this.boneMatrices as Float32Array;
    this.bones.forEach((b, i) => {
      const e = b.matrixWorld.compose(b.position, b.quaternion, b.scale).elements, p = this.rest[i], o = i * 16; for (let k = 0; k < 12; k++) M[o + k] = e[k];
      for (let k = 0; k < 3; k++) M[o + 12 + k] = e[12 + k] - e[k] * p.x - e[4 + k] * p.y - e[8 + k] * p.z; M[o + 15] = 1;
    });
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
  }
  update() {}
}

export interface Limb { shape: THREE.BufferGeometry; /** Number of the bone that moves it. */ bone: number; /** Where it sits before the bone moves it. */ at?: THREE.Matrix4; /** Mirrored, for the other foot. */ flip?: boolean }
/** Joins stiff parts into one shape that is drawn at once, each part moved by its own bone. A shape that already bends keeps its own bones. Points that no triangle uses are left out. */
export function fuse(parts: Limb[], names: string[]): THREE.BufferGeometry {
  const plan = parts.map((q) => { const n = q.shape.attributes.position.count, ix = q.shape.index, count = ix ? ix.count : n, to = new Int32Array(n).fill(-1), from: number[] = [], tri = new Uint32Array(count); for (let i = 0; i < count; i++) { const v = ix ? ix.getX(i) : i; if (to[v] < 0) { to[v] = from.length; from.push(v); } tri[i] = to[v]; } return { q, from, tri }; });
  const total = plan.reduce((n, p) => n + p.from.length, 0), out = new THREE.BufferGeometry(), v = new THREE.Vector3(), turn = new THREE.Matrix3();
  for (const name of names) {
    const size = parts[0].shape.attributes[name].itemSize, to = new Float32Array(total * size); let o = 0;
    for (const { q, from } of plan) {
      const a = q.shape.attributes[name] as THREE.BufferAttribute, moves = name === "position" || name === "normal"; if (q.at) turn.getNormalMatrix(q.at);
      for (const i of from) { if (moves) { v.fromBufferAttribute(a, i); if (q.flip) v.x = -v.x; if (q.at) { if (name === "position") v.applyMatrix4(q.at); else v.applyMatrix3(turn).normalize(); } v.toArray(to, o); } else for (let c = 0; c < size; c++) to[o + c] = a.getComponent(i, c); o += size; }
    }
    out.setAttribute(name, new THREE.BufferAttribute(to, size));
  }
  const si = new Uint8Array(total * 4), sw = new Uint8Array(total * 4), tris = plan.reduce((n, p) => n + p.tri.length, 0), index = total > 65535 ? new Uint32Array(tris) : new Uint16Array(tris); let base = 0, o = 0;
  for (const { q, from, tri } of plan) {
    const own = q.shape.attributes.skinIndex as THREE.BufferAttribute | undefined, w = q.shape.attributes.skinWeight as THREE.BufferAttribute | undefined;
    from.forEach((i, k) => { const at = (base + k) * 4; if (own && w) for (let c = 0; c < 4; c++) { si[at + c] = own.getComponent(i, c); sw[at + c] = Math.round(w.getComponent(i, c) * 255); } else { si[at] = q.bone; sw[at] = 255; } });
    // A mirrored part turns its triangles around, so they still face outwards.
    for (let i = 0; i < tri.length; i += 3) { index[o++] = base + tri[i]; index[o++] = base + tri[i + (q.flip ? 2 : 1)]; index[o++] = base + tri[i + (q.flip ? 1 : 2)]; } base += from.length;
  }
  out.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4)); out.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4, true)); out.setIndex(new THREE.BufferAttribute(index, 1)); return out;
}
/** Colors of the same parts in another paint. */
export function fuseColors(parts: Limb[], like: THREE.BufferGeometry) {
  const c = fuse(parts, ["color"]), out = new THREE.BufferGeometry(); for (const k in like.attributes) out.setAttribute(k, like.attributes[k]); out.setAttribute("color", c.attributes.color); out.setIndex(like.index); return out;
}
