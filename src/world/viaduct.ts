import * as THREE from "three";
import type { Heights } from "./ground";
import { bounds, type Piece } from "./stream";

/** An elevated road: width, then x, z and height of the deck in turn, and the points that stand on a column. */
export interface Viaduct { w: number; p: number[]; posts: number[] }

/** Concrete decks with girders, parapets and hammerhead columns. */
export function buildViaducts(list: Viaduct[], hts: Heights): Piece[] {
  const concrete = new THREE.MeshStandardMaterial({ color: 0xb9b5ab, roughness: 0.92 }), asphalt = new THREE.MeshStandardMaterial({ color: 0x54565a, roughness: 0.95 });
  return list.map((v) => ({ ...bounds([v.p], 3), mirror: true, make: () => {
    const n = v.p.length / 3, at = (i: number) => new THREE.Vector3(v.p[i * 3], v.p[i * 3 + 2], v.p[i * 3 + 1]), h = v.w / 2, g = new THREE.Group();
    // Cross-section from one edge of the top round the outside and underneath, in metres from the centre line and the road surface.
    const shape = [[-h + 0.3, 0], [-h + 0.3, 0.95], [-h, 0.95], [-h, -0.35], [-h + 1.2, -0.6], [-h * 0.55, -1.7], [h * 0.55, -1.7], [h - 1.2, -0.6], [h, -0.35], [h, 0.95], [h - 0.3, 0.95], [h - 0.3, 0]];
    const side = Array.from({ length: n }, (_, i) => { const t = at(Math.min(n - 1, i + 1)).sub(at(Math.max(0, i - 1))).setY(0).normalize(); return new THREE.Vector3(-t.z, 0, t.x); });
    const strip = (line: number[][], m: THREE.Material) => {
      const pos: number[] = [], idx: number[] = [];
      for (let k = 0; k + 1 < line.length; k++) { const o = pos.length / 3; for (let i = 0; i < n; i++) { const c = at(i); for (const [u, y] of [line[k], line[k + 1]]) pos.push(c.x + side[i].x * u, c.y + y, c.z + side[i].z * u); if (i) { const a = o + i * 2; idx.push(a - 2, a - 1, a, a, a - 1, a + 1); } } }
      const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); q.setIndex(idx); q.computeVertexNormals(); const o = new THREE.Mesh(q, m); o.castShadow = o.receiveShadow = true; g.add(o);
    };
    strip(shape, concrete); strip([[h - 0.3, 0], [-h + 0.3, 0]], asphalt);
    for (const i of v.posts) {
      const c = at(i), foot = hts.at(c.x, c.z) - 0.3, top = c.y - 1.7, a = Math.atan2(side[i].x, side[i].z) - Math.PI / 2, wide = Math.min(v.w * 0.62, 8);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, top - foot - 0.9, 18), concrete), cap = new THREE.Mesh(new THREE.BoxGeometry(wide, 1, 1.7), concrete);
      col.position.set(c.x, (top - 0.9 + foot) / 2, c.z); cap.position.set(c.x, top - 0.45, c.z); cap.rotation.y = a; for (const o of [col, cap]) { o.castShadow = o.receiveShadow = true; g.add(o); }
    }
    return g;
  } }));
}
