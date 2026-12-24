import * as THREE from "three";
import { DROP, NEAR } from "./stream";

/** Aerial photos, fetched as the rider gets near them. */
export class Aerial {
  private tiles: (THREE.Texture | "loading" | undefined)[]; private x = 0; private z = 0;
  /** The finer photos laid into these, which come and go with them. */
  also: { update: (x: number, z: number) => void; free: () => void } | null = null;
  constructor(readonly base: string, readonly grid: [number, number], readonly size: [number, number], readonly upload: (t: THREE.Texture) => void, readonly mid: [number, number] = [0, 0], /** Photos are fetched from this far away, which has to reach across the ground that waits for them. */ readonly reach = NEAR + 300) { this.tiles = new Array(grid[0] * grid[1]); }
  private gap(i: number) {
    const [ax, az] = this.grid, w = this.size[0] / ax, h = this.size[1] / az, cx = ((i % ax) + 0.5) * w - this.size[0] / 2 + this.mid[0], cz = (Math.floor(i / ax) + 0.5) * h - this.size[1] / 2 + this.mid[1];
    return Math.hypot(Math.max(0, Math.abs(this.x - cx) - w / 2), Math.max(0, Math.abs(this.z - cz) - h / 2));
  }
  get(i: number) { const t = this.tiles[i]; return t === "loading" ? undefined : t; }
  update(x: number, z: number) {
    this.x = x; this.z = z; this.also?.update(x, z);
    this.tiles.forEach((t, i) => { if (t && t !== "loading" && this.gap(i) > DROP + 700) { t.dispose(); (t.image as ImageBitmap).close(); this.tiles[i] = undefined; } });
    for (let i = 0; i < this.tiles.length; i++) if (!this.tiles[i] && this.gap(i) < this.reach) { this.tiles[i] = "loading"; this.load(i).catch(() => { setTimeout(() => { this.tiles[i] = undefined; }, 3000); }); }
  }
  private shut = false;
  free() { this.shut = true; this.also?.free(); for (const t of this.tiles) if (t && t !== "loading") { t.dispose(); (t.image as ImageBitmap).close(); } this.tiles = []; }
  private async load(i: number) {
    const r = await fetch(`${this.base}aerial_${i % this.grid[0]}_${Math.floor(i / this.grid[0])}.jpg`); if (!r.ok) throw new Error(String(r.status));
    const t = new THREE.Texture(await createImageBitmap(await r.blob(), { imageOrientation: "flipY" })); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true;
    if (this.shut) { (t.image as ImageBitmap).close(); return; }
    this.upload(t); this.tiles[i] = t;
  }
}
