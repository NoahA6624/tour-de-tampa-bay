import * as THREE from "three";
import type { Heights } from "./ground";
import { at, Scatter, Shape, type Spot } from "./instances";
import { bounds, type Piece } from "./stream";

/** `board`: dark planks, `white`: painted planks, `wire`: posts and strands, `wall`: a tall precast wall, `iron`: black
 * pickets, `vinyl`: solid white panels, `hedge`: clipped to the knee, `screen`: a hedge taller than a person, `guard`: a steel road rail. Points are x, z, y in threes. */
export type FenceKind = "board" | "white" | "wire" | "wall" | "iron" | "vinyl" | "hedge" | "screen" | "guard";
export interface Fence { k: FenceKind; p: number[]; /** Height and color, where they differ from the usual. */ h?: number; c?: string }
/** Cattle and round hay bales: x, z, heading. */
export interface Farm { fences?: Fence[]; cattle?: number[][]; bales?: number[][] }

const LOOK: Record<FenceKind, { color: number; rails: number[]; h: number }> = {
  board: { color: 0x3a3029, rails: [0.4, 0.8, 1.2], h: 1.32 }, white: { color: 0xe9e7e0, rails: [0.4, 0.8, 1.2], h: 1.32 },
  wire: { color: 0x75695a, rails: [0.35, 0.65, 0.95, 1.2], h: 1.3 }, wall: { color: 0xd2cfc6, rails: [], h: 2.3 },
  iron: { color: 0x191b1c, rails: [0.2, 1.35], h: 1.5 }, vinyl: { color: 0xf1f1ed, rails: [], h: 1.85 }, hedge: { color: 0x3f5f2e, rails: [], h: 0.95 }, screen: { color: 0x33522a, rails: [], h: 2.4 }, guard: { color: 0x9a9f9f, rails: [], h: 0.72 },
};
const CLUMP = new THREE.IcosahedronGeometry(1, 1);
/** Cuts a long fence into stretches short enough to build within one frame. Posts, shades and hedge clumps stay as they were. */
export function stretches(f: Fence): [number, number][] {
  const green = f.k === "hedge" || f.k === "screen", most = green ? 25 : f.k === "iron" ? 60 : 200, out: [number, number][] = []; let from = 0, L = 0;
  for (let i = 3; i < f.p.length; i += 3) { L += Math.hypot(f.p[i] - f.p[i - 3], f.p[i + 1] - f.p[i - 2]); if (L >= most || i + 3 >= f.p.length) { out.push([from, i]); from = i; L = 0; } }
  return out;
}
/** Builds a fence from one of its points to another. The last post of a stretch belongs to the next one. */
function fence(f: Fence, from: number, to: number): THREE.Object3D {
  const s = new Shape(), look = LOOK[f.k], { rails } = look, h = f.h ?? look.h, color = f.c ? new THREE.Color(`#${f.c}`) : new THREE.Color(look.color), p = f.p, green = f.k === "hedge" || f.k === "screen", c = new THREE.Color();
  for (let i = from; i <= to; i += 3) {
    if (i === to && to + 3 < p.length) break;
    const tone = 0.85 + ((i * 7919) % 17) / 56; c.set(color).multiplyScalar(tone);
    if (green) { /* a hedge has no posts */ } else if (f.k === "wall") s.add(new THREE.BoxGeometry(0.32, h + 0.55, 0.32), color, at(p[i], p[i + 2] + h / 2 - 0.2, p[i + 1]));
    else s.add(f.k === "wire" ? new THREE.CylinderGeometry(0.05, 0.06, h + 0.3, 5) : new THREE.BoxGeometry(0.12, h + 0.3, 0.12), c, at(p[i], p[i + 2] + h / 2 - 0.15, p[i + 1]));
    if (i === to) break;
    const dx = p[i + 3] - p[i], dz = p[i + 4] - p[i + 1], dy = p[i + 5] - p[i + 2], L = Math.hypot(dx, dz), m = at((p[i] + p[i + 3]) / 2, (p[i + 2] + p[i + 5]) / 2, (p[i + 1] + p[i + 4]) / 2, 0, -Math.atan2(dz, dx)).multiply(at(0, 0, 0, 0, 0, Math.atan2(dy, L)));
    if (f.k === "wall") s.add(new THREE.BoxGeometry(L, h + 0.4, 0.14), c, m.clone().multiply(at(0, h / 2 - 0.2, 0)));
    if (f.k === "vinyl") { s.add(new THREE.BoxGeometry(L, h - 0.1, 0.05), color, m.clone().multiply(at(0, h / 2, 0))); s.add(new THREE.BoxGeometry(L, 0.1, 0.09), 0xffffff, m.clone().multiply(at(0, h - 0.02, 0))); }
    if (f.k === "guard") for (const [y, d] of [[h - 0.08, 0.1], [h - 0.18, 0.05], [h - 0.28, 0.1]]) s.add(new THREE.BoxGeometry(L + 0.05, 0.11, 0.03), color, m.clone().multiply(at(0, y, d)));
    if (f.k === "iron") for (let u = -L / 2; u < L / 2; u += 0.16) s.add(new THREE.BoxGeometry(0.02, h, 0.02), color, m.clone().multiply(at(u, h / 2, 0)));
    if (green) for (let u = -L / 2 + 0.2, k = i; u < L / 2; u += 0.42, k++) {        // overlapping clumps, so the top and sides are never quite straight
      const v = (n: number) => ((Math.sin(k * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1, w = h > 1.4 ? 0.62 : 0.46; for (let y = w * 0.7; y < h; y += w * 1.05) for (const side of [-1, 1]) { const r = w * (0.82 + v(y + side) * 0.3); s.add(CLUMP, c.set(color).multiplyScalar((0.62 + (0.5 * y) / h) * (0.85 + v(y * 3 + side) * 0.3)), m.clone().multiply(at(u, Math.min(y, h - w * 0.75), side * w * 0.42, v(1) * 6, v(2) * 6, r, r, r))); }
    }
    for (const y of rails) s.add(f.k === "wire" ? new THREE.BoxGeometry(L, 0.018, 0.018) : f.k === "iron" ? new THREE.BoxGeometry(L, 0.04, 0.04) : new THREE.BoxGeometry(L, 0.14, 0.035), f.k === "wire" ? 0x8d8f8c : c, m.clone().multiply(at(0, f.k === "iron" ? y * (h / 1.5) : y, f.k === "wire" || f.k === "iron" ? 0 : 0.07)));
  }
  const mesh = new THREE.Mesh(s.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 })); mesh.castShadow = mesh.receiveShadow = true; return mesh;
}

/** A grazing cow facing +x. White parts take the color of the hide. */
function cow(detail: boolean): THREE.BufferGeometry {
  const s = new Shape(), n = detail ? 10 : 5, W = 0xffffff, dark = 0x2a221d, ball = (r: number) => new THREE.SphereGeometry(r, n, detail ? 8 : 4);
  s.add(new THREE.CapsuleGeometry(0.36, 0.95, detail ? 5 : 2, n).rotateZ(Math.PI / 2), W, at(0, 0.98, 0, 0, 0, 0, 1.05, 1.22, 1.08));
  s.add(ball(0.36), W, at(-0.62, 1.05, 0, 0, 0, 0, 0.95, 1.12, 1.1)).add(ball(0.34), W, at(0.55, 1.0, 0, 0, 0, 0, 0.95, 1.3, 1.0));
  s.add(new THREE.CylinderGeometry(0.17, 0.31, 0.78, n), W, at(0.93, 0.82, 0, 0, 0, -2.15));
  s.add(new THREE.CapsuleGeometry(0.155, 0.24, detail ? 4 : 2, n), W, at(1.27, 0.42, 0, 0, 0, 0.45, 1, 1, 0.85));
  for (const x of [-0.62, 0.52]) for (const z of [-0.23, 0.23]) { s.add(new THREE.CylinderGeometry(0.13, 0.075, 0.8, detail ? 7 : 4), W, at(x, 0.44, z)); if (detail) s.add(new THREE.CylinderGeometry(0.07, 0.075, 0.1, 7), dark, at(x, 0.05, z)); }
  if (detail) {
    s.add(ball(0.1), dark, at(1.33, 0.26, 0, 0, 0, 0, 1, 0.8, 1));
    for (const z of [-1, 1]) s.add(ball(0.09), W, at(1.16, 0.6, z * 0.2, 0, 0, 0, 0.5, 0.6, 1.3));
    s.add(new THREE.CylinderGeometry(0.025, 0.02, 0.75, 5), W, at(-0.93, 0.85, 0, 0, 0, -0.06)).add(ball(0.055), dark, at(-0.96, 0.45, 0, 0, 0, 0, 1, 1.8, 1));
  }
  return s.build();
}
function bale(sides: number): THREE.BufferGeometry {
  const s = new Shape(); s.add(new THREE.CylinderGeometry(0.78, 0.78, 1.5, sides).rotateX(Math.PI / 2), 0xffffff, at(0, 0.74, 0));
  for (const z of [-0.752, 0.752]) for (const r of [0.6, 0.38, 0.16]) s.add(new THREE.TorusGeometry(r, 0.03, 4, sides), 0xb8a888, at(0, 0.74, z)); return s.build();
}

export function buildFarm(farm: Farm, hts: Heights): { pieces: Piece[]; group: THREE.Group; tick(cam: THREE.Vector3, dx: number, dz: number, k: number): void } {
  const HIDE = [0x1c1917, 0x231d1a, 0x3b2217, 0x5a3220, 0x7a4c2e, 0xb9a288], group = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  const spot = (q: number[], i: number, size: number, color: THREE.Color): Spot => ({ x: q[0], y: hts.at(q[0], q[1]) - 0.03, z: q[1], rot: q[2], sx: size, sy: size, seed: (i * 0.618) % 1, color });
  const cattle = (farm.cattle ?? []).map((q, i) => spot(q, i, 0.86 + ((i * 37) % 11) / 45, new THREE.Color(HIDE[(i * 7 + (i >> 2)) % HIDE.length]))), bales = (farm.bales ?? []).map((q, i) => spot(q, i, 1, new THREE.Color(0xb39a5f).multiplyScalar(0.85 + ((i * 29) % 13) / 50)));
  const sets = [...(cattle.length ? [new Scatter(cattle, cow(true), cow(false), mat, 70, 600, { shadow: true, maxNear: 60, maxFar: 160 })] : []), ...(bales.length ? [new Scatter(bales, bale(18), bale(8), mat, 80, 700, { shadow: true, maxNear: 60, maxFar: 160 })] : [])];
  sets.forEach((s) => s.addTo(group));
  return { group, pieces: (farm.fences ?? []).flatMap((f) => stretches(f).map(([a, b]): Piece => ({ ...bounds([f.p.slice(a, b + 3)], 3), own: true, make: () => fence(f, a, b) }))), tick(cam, dx, dz, k) { for (const s of sets) s.update(cam, dx, dz, k); } };
}
