import * as THREE from "three";

/** Simple stand-ins that cast shadows for detailed models. Only the shadow camera sees this layer. */
export const SHADOW_LAYER = 2;

/** Shadow materials for riders and for repeated objects. Sharing one between both makes three.js set it up again at every switch. */
export const SKIN_SHADOW = new THREE.MeshDepthMaterial(), COPY_SHADOW = new THREE.MeshDepthMaterial();

/** Merges all points that share a cell of the given size, which removes every detail smaller than that. Points of different `kind` stay apart; `first` hears which old point each new one started from. */
export function simplify(g: THREE.BufferGeometry, cell: number, kind?: (i: number) => number, first?: (i: number) => void): THREE.BufferGeometry {
  const names = Object.keys(g.attributes), src = names.map((n) => g.attributes[n] as THREE.BufferAttribute), p = src[names.indexOf("position")], N = p.count, to = new Uint32Array(N);
  // A table of the cells seen so far. Loading builds hundreds of shapes this way, and looking cells up by text took seconds.
  let bits = 4; while (1 << bits < N * 2) bits++; const mask = (1 << bits) - 1, table = new Int32Array(mask + 1).fill(-1), cx = new Float64Array(N), cy = new Float64Array(N), cz = new Float64Array(N), ck = new Float64Array(N), count = new Uint32Array(N); let made = 0;
  for (let i = 0; i < N; i++) {
    const x = Math.round(p.getX(i) / cell), y = Math.round(p.getY(i) / cell), z = Math.round(p.getZ(i) / cell), q = kind ? kind(i) : 0;
    let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(q * 1024, 2654435761); h = (h ^ (h >>> 15)) & mask; let k = table[h];
    while (k >= 0 && (cx[k] !== x || cy[k] !== y || cz[k] !== z || ck[k] !== q)) { h = (h + 1) & mask; k = table[h]; }
    if (k < 0) { k = made++; table[h] = k; cx[k] = x; cy[k] = y; cz[k] = z; ck[k] = q; first?.(i); }
    to[i] = k; count[k]++;
  }
  const out = new THREE.BufferGeometry();
  names.forEach((name, n) => {
    const a = src[n], size = a.itemSize, sum = new Float64Array(made * size), v = new Float32Array(made * size); for (let i = 0; i < N; i++) for (let c = 0, o = to[i] * size; c < size; c++) sum[o + c] += a.getComponent(i, c);
    for (let k = 0; k < made; k++) { const by = name === "normal" ? Math.hypot(sum[k * 3], sum[k * 3 + 1], sum[k * 3 + 2]) || 1 : count[k]; for (let c = 0; c < size; c++) v[k * size + c] = sum[k * size + c] / by; }
    out.setAttribute(name, new THREE.BufferAttribute(v, size));
  });
  // Triangles that lost their area go, and so do doubles, whichever corner they start from.
  const ix = g.index, n = ix ? ix.count : N, idx = new Uint32Array(n), next = new Int32Array(n / 3 + 1), head = new Int32Array(made).fill(-1); let t = 0;
  for (let i = 0; i < n; i += 3) {
    let a = to[ix ? ix.getX(i) : i], b = to[ix ? ix.getX(i + 1) : i + 1], c = to[ix ? ix.getX(i + 2) : i + 2]; if (a === b || b === c || a === c) continue;
    const A = a, B = b, C = c; if (!(a < b && a < c)) { if (b < c) [a, b, c] = [B, C, A]; else [a, b, c] = [C, A, B]; }
    let e = head[a]; while (e >= 0 && !same(idx, e * 3, a, b, c)) e = next[e]; if (e >= 0) continue;
    next[t / 3] = head[a]; head[a] = t / 3; idx[t++] = A; idx[t++] = B; idx[t++] = C;
  }
  out.setIndex(new THREE.BufferAttribute(made > 65535 ? idx.slice(0, t) : Uint16Array.from(idx.subarray(0, t)), 1)); return out;
}
/** Whether the triangle at `o` is a, b, c, starting from any corner. */
const same = (d: Uint32Array, o: number, a: number, b: number, c: number) => (d[o] === a && d[o + 1] === b && d[o + 2] === c) || (d[o] === b && d[o + 1] === c && d[o + 2] === a) || (d[o] === c && d[o + 1] === a && d[o + 2] === b);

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
