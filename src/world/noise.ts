import * as THREE from "three";
import { rng } from "../sim/profiles";

/** Tiling value noise in a Float32Array, `cells` lattice cells across. */
function layer(size: number, cells: number, r: () => number): Float32Array {
  const g = Float32Array.from({ length: cells * cells }, r), out = new Float32Array(size * size);
  const s = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x / size) * cells, v = (y / size) * cells, i = Math.floor(u), j = Math.floor(v), a = s(u - i), b = s(v - j);
    const at = (p: number, q: number) => g[(q % cells) * cells + (p % cells)];
    out[y * size + x] = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  }
  return out;
}

/** R: large blotches, G: fine grain, B: medium, A: blades/streaks. One shared texture keeps every surface cheap. */
export function noiseTexture(): THREE.DataTexture {
  const N = 512, r = rng(11), px = new Uint8Array(N * N * 4);
  const L = [4, 8, 16, 32, 64, 128, 256].map((c) => layer(N, c, r));
  for (let i = 0; i < N * N; i++) {
    px[i * 4] = 255 * (0.5 * L[0][i] + 0.3 * L[1][i] + 0.2 * L[2][i]);
    px[i * 4 + 1] = 255 * (0.35 * r() + 0.35 * L[6][i] + 0.3 * L[5][i]);
    px[i * 4 + 2] = 255 * (0.3 * L[2][i] + 0.35 * L[3][i] + 0.35 * L[4][i]);
    const x = i % N, y = Math.floor(i / N);
    px[i * 4 + 3] = 255 * (0.6 * L[6][((y >> 2) % N) * N + x] + 0.4 * L[5][i]);
  }
  const t = new THREE.DataTexture(px, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** Tiling normal map for water, built from the same noise. */
export function waveNormals(): THREE.DataTexture {
  const N = 256, r = rng(5), h = new Float32Array(N * N), px = new Uint8Array(N * N * 4);
  [8, 16, 32, 64].forEach((c, k) => { const l = layer(N, c, r); for (let i = 0; i < h.length; i++) h[i] += l[i] / (k + 1.2); });
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const at = (a: number, b: number) => h[((b + N) % N) * N + ((a + N) % N)];
    const n = new THREE.Vector3((at(x - 1, y) - at(x + 1, y)) * 5, (at(x, y - 1) - at(x, y + 1)) * 5, 1).normalize();
    px.set([(n.x * 0.5 + 0.5) * 255, (n.y * 0.5 + 0.5) * 255, (n.z * 0.5 + 0.5) * 255, 255], (y * N + x) * 4);
  }
  const t = new THREE.DataTexture(px, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
