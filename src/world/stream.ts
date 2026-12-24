import * as THREE from "three";
import { orderGround } from "./detail";

/** Everything within this many metres of the rider, in any direction, is loaded. It is dropped again a little further out. */
export const NEAR = 800, DROP = 950;

export interface Piece {
  x: number; z: number; /** Radius of the piece itself. */ r: number;
  make(): THREE.Object3D | null;
  /** Something the piece has to wait for, such as an aerial photo. */
  ready?(): boolean;
  /** Called with true once the piece is in the scene and false when it leaves. */
  shown?(on: boolean): void;
  /** The piece owns its materials and textures, so they are freed with it. */
  own?: boolean;
  /** Stays in sight when the rider changes course: the tunnel or bridge they are on. */
  link?: boolean;
  /** Reflected in the water. */
  mirror?: boolean;
}

/** Builds the parts of the course near the rider and frees them once they are behind, so memory use does not grow with the route. */
export class Stream {
  readonly group = new THREE.Group();
  private live = new Map<Piece, THREE.Object3D | null>(); private queue: Piece[] = []; private lastX = 1e9; private lastZ = 1e9; private left = 0; private debt = 0; /** After a jump there is a lot to load, and it goes before smoothness. */ private rush = false;
  constructor(readonly pieces: Piece[]) {}
  private gap = (p: Piece, x: number, z: number) => Math.hypot(p.x - x, p.z - z) - p.r;

  update(x: number, z: number, budgetMs = 3) {
    if (Math.hypot(x - this.lastX, z - this.lastZ) > 15) {
      if (Math.hypot(x - this.lastX, z - this.lastZ) > 100) this.rush = true; this.lastX = x; this.lastZ = z;
      for (const [p, o] of this.live) if (this.gap(p, x, z) > DROP) this.drop(p, o);
      this.queue = this.pieces.filter((p) => !this.live.has(p) && this.gap(p, x, z) < NEAR).sort((a, b) => this.gap(b, x, z) - this.gap(a, x, z));
    }
    // A big piece takes longer than its share, and the card then has it to take in too. The frames after it are left free to make up for that.
    const next = this.queue.at(-1); if (!next) this.rush = false;
    if (this.debt > 0 && budgetMs <= 3 && !this.rush && next && this.gap(next, x, z) > 300) { this.debt -= budgetMs; return; }
    const from = performance.now(), end = from + budgetMs, wait: Piece[] = [];
    while (this.queue.length && performance.now() < end) {
      const p = this.queue.pop()!; if (p.ready && !p.ready()) { wait.push(p); continue; }
      const o = p.make(); this.live.set(p, o); if (o) { orderGround(o); o.userData.link = p.link; o.traverse((q) => { q.updateMatrix(); q.matrixAutoUpdate = false; }); if (p.mirror) o.traverse((q) => q.layers.enable(1)); this.group.add(o); o.updateMatrixWorld(true); } p.shown?.(true);
    }
    this.queue.push(...wait.reverse()); this.left = this.queue.length; this.debt = Math.min(3 * budgetMs, performance.now() - from - budgetMs);
  }
  /** Frees everything, for when the rider has left for another place. */
  clear() { this.queue = []; for (const [p, o] of [...this.live]) this.drop(p, o); }
  private drop(p: Piece, o: THREE.Object3D | null) {
    this.live.delete(p); p.shown?.(false); if (!o) return; this.group.remove(o);
    o.traverse((q) => {
      const m = q as THREE.Mesh; if (!m.geometry) return; m.geometry.dispose(); if (!p.own && !q.userData.own) return;
      for (const t of [m.material].flat() as THREE.MeshStandardMaterial[]) { t.map?.dispose(); t.dispose(); }
    });
  }
  /** Pieces still to come. */
  get pending() { return this.left; }
  get loaded() { return this.live.size; }
}

/** Centre and radius of a set of outlines stored as flat arrays, x and z first in every `stride` numbers. */
export function bounds(lists: number[][], stride: number) {
  let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const p of lists) for (let i = 0; i < p.length; i += stride) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); c = Math.min(c, p[i + 1]); d = Math.max(d, p[i + 1]); }
  return { x: (a + b) / 2, z: (c + d) / 2, r: Math.hypot(b - a, d - c) / 2 };
}
