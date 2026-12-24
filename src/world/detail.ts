import * as THREE from "three";

/** Simple stand-ins that cast shadows for detailed models. Only the shadow camera sees this layer. */
export const SHADOW_LAYER = 2;

/** Shadow materials for riders and for repeated objects. Sharing one between both makes three.js set it up again at every switch. */
export const SKIN_SHADOW = new THREE.MeshDepthMaterial(), COPY_SHADOW = new THREE.MeshDepthMaterial();

/** Merges all points that share a cell of the given size, which removes every detail smaller than that. Points of different `kind` stay apart; `first` hears which old point each new one started from. */
export function simplify(g: THREE.BufferGeometry, cell: number, kind?: (i: number) => number, first?: (i: number) => void): THREE.BufferGeometry {
  const names = Object.keys(g.attributes), src = names.map((n) => g.attributes[n] as THREE.BufferAttribute), p = src[names.indexOf("position")];
  const cells = new Map<string, number>(), to = new Uint32Array(p.count), sums = src.map(() => [] as number[]), count: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) / cell)},${Math.round(p.getY(i) / cell)},${Math.round(p.getZ(i) / cell)}${kind ? `,${kind(i)}` : ""}`;
    let k = cells.get(key); if (k === undefined) { k = count.length; cells.set(key, k); count.push(0); first?.(i); sums.forEach((s, a) => { for (let c = 0; c < src[a].itemSize; c++) s.push(0); }); }
    to[i] = k; count[k]++; src.forEach((a, n) => { for (let c = 0; c < a.itemSize; c++) sums[n][k! * a.itemSize + c] += a.getComponent(i, c); });
  }
  const out = new THREE.BufferGeometry();
  names.forEach((name, n) => {
    const size = src[n].itemSize, v = new Float32Array(sums[n].length);
    for (let k = 0; k < count.length; k++) {
      const by = name === "normal" ? Math.hypot(sums[n][k * 3], sums[n][k * 3 + 1], sums[n][k * 3 + 2]) || 1 : count[k];
      for (let c = 0; c < size; c++) v[k * size + c] = sums[n][k * size + c] / by;
    }
    out.setAttribute(name, new THREE.BufferAttribute(v, size));
  });
  const idx: number[] = [], seen = new Set<string>(), n = g.index ? g.index.count : p.count, at = (i: number) => to[g.index ? g.index.getX(i) : i];
  for (let i = 0; i < n; i += 3) {
    const a = at(i), b = at(i + 1), c = at(i + 2); if (a === b || b === c || a === c) continue;
    const key = a < b && a < c ? `${a},${b},${c}` : b < c ? `${b},${c},${a}` : `${c},${a},${b}`; if (seen.has(key)) continue; seen.add(key); idx.push(a, b, c);
  }
  out.setIndex(idx); return out;
}

/** Joins geometries that have the same attributes into one, so they take a single draw. */
export function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g)), out = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "color"]) {
    const v = new Float32Array(flat.reduce((n, g) => n + g.attributes[name].array.length, 0)); let o = 0;
    for (const g of flat) { v.set(g.attributes[name].array as Float32Array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(v, 3));
  }
  return out;
}
