import * as THREE from "three";
import type { Course } from "../sim/course";
import { rng } from "../sim/profiles";
import type { Heights } from "./ground";
import { SHARED } from "./road";

const CELL = 2, AHEAD = 34, BEHIND = 5, CELLS = AHEAD + BEHIND + 1, PER = 260;

/**
 * Blades of grass on the verges near the rider. Cells of 2 m of road are recycled from behind to ahead,
 * so moving along only ever fills a few hundred new tufts at a time.
 */
export class Grass {
  readonly mesh: THREE.Mesh; private pos: THREE.InstancedBufferAttribute; private info: THREE.InstancedBufferAttribute; private owner = new Int32Array(CELLS).fill(-1); /** Cells without any grass, on a road that another course draws. */ private bare = new Uint8Array(CELLS); private time = { value: 0 }; private veg: Uint8ClampedArray; private vw: number; private vh: number;
  /** `plants` is the picture of where grass grows, and the ground it covers. `taken` says whether a spot is on another road. */
  constructor(readonly course: Course, readonly hts: Heights, readonly gaps: [Uint8Array, Uint8Array], private readonly plants: { veg: THREE.Texture; size: [number, number]; mid: [number, number] }, private readonly taken: (x: number, z: number) => boolean) {
    const img = plants.veg.image as HTMLImageElement, c = document.createElement("canvas"); this.vw = c.width = img.width; this.vh = c.height = img.height; const x = c.getContext("2d", { willReadFrequently: true })!; x.drawImage(img, 0, 0); this.veg = x.getImageData(0, 0, this.vw, this.vh).data;
    const g = new THREE.InstancedBufferGeometry(), p: number[] = [], h: number[] = [], r = rng(3);
    for (let i = 0; i < 7; i++) { const a = i * 0.9 + r(), ox = (r() - 0.5) * 0.13, oz = (r() - 0.5) * 0.13, w = 0.0045 + r() * 0.003, H = 0.6 + r() * 0.5, lx = Math.cos(a) * 0.035, lz = Math.sin(a) * 0.035, sx = -Math.sin(a) * w, sz = Math.cos(a) * w; const v = [[ox - sx, 0, oz - sz], [ox + sx, 0, oz + sz], [ox + lx * 0.4 - sx * 0.7, H * 0.6, oz + lz * 0.4 - sz * 0.7], [ox + lx * 0.4 + sx * 0.7, H * 0.6, oz + lz * 0.4 + sz * 0.7], [ox + lx * 1.5, H, oz + lz * 1.5]]; for (const [q, s, t] of [[0, 1, 2], [2, 1, 3], [2, 3, 4]]) for (const k of [q, s, t]) { p.push(...v[k]); h.push(v[k][1]); } }
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute("ht", new THREE.Float32BufferAttribute(h, 1));
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(CELLS * PER * 4), 4); this.info = new THREE.InstancedBufferAttribute(new Float32Array(CELLS * PER * 2), 2); this.pos.setUsage(THREE.DynamicDrawUsage); this.info.setUsage(THREE.DynamicDrawUsage); g.setAttribute("iPos", this.pos); g.setAttribute("iInfo", this.info); g.instanceCount = CELLS * PER;
    const m = new THREE.MeshStandardMaterial({ roughness: 0.75, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.time;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float ht; attribute vec4 iPos; attribute vec2 iInfo; uniform float uTime; varying vec2 vG;")
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal=normalize(vec3(sin(iPos.w)*.35,1.,cos(iPos.w)*.35));")
        .replace("#include <begin_vertex>", "float gd=distance(iPos.xyz,cameraPosition), sc=iInfo.x*(1.-smoothstep(42.,66.,gd)), cs=cos(iPos.w), sn=sin(iPos.w); vec3 b=position; b.xz=mat2(cs,sn,-sn,cs)*b.xz*(1.+gd*.035); vec3 transformed=iPos.xyz+vec3(b.x,b.y*sc,b.z); transformed.x+=ht*ht*sc*.22*sin(uTime*2.1+iPos.x*.7+iPos.z*.9); vG=vec2(ht,iInfo.y);");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vG;").replace("#include <map_fragment>", "diffuseColor.rgb=mix(vec3(.085,.135,.035),mix(vec3(.19,.27,.07),vec3(.34,.33,.13),vG.y*vG.y),vG.x);").replace("#include <normal_fragment_begin>", "vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;");
    };
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
  }
  private onBridge(k: number) { return (this.course.d.bridges ?? []).some(([a, b]) => k >= a - 4 && k <= b + 4); }
  private fill(cell: number, slot: number) {
    const { course: c, hts } = this, P = this.pos.array as Float32Array, I = this.info.array as Float32Array, hw = c.d.roadHalfWidth, r = rng(cell * 131 + 7), st = c.n;
    this.bare[slot] = this.gaps[0][Math.floor(c.wrap(cell * CELL) / c.d.step) % st] === SHARED && this.gaps[0][Math.floor(c.wrap((cell + 1) * CELL) / c.d.step) % st] === SHARED ? 1 : 0;
    for (let i = 0; i < PER; i++) {
      const o = (slot * PER + i), side = i % 2 ? 1 : -1, s = (cell + r()) * CELL, verge = i < PER * 0.62, u = side * (hw + (verge ? 0.36 + r() * (c.d.rural ? 3.6 : 1.8) : 4.1 + r() * r() * 9)), k = Math.floor(c.wrap(s) / c.d.step) % st, p = c.pose(s), x = p.x - p.tz * u, z = p.z + p.tx * u;
      let size = 0.075 + r() * 0.055, y = p.y + 0.075;
      if (verge) { if (this.onBridge(k) || this.gaps[side > 0 ? 1 : 0][k] || this.gaps[side > 0 ? 1 : 0][(k + 1) % st]) size = 0; }
      else { y = hts.at(x, z) - 0.01; const a = Math.floor(((x - this.plants.mid[0]) / this.plants.size[0] + 0.5) * this.vw), b = Math.floor(((z - this.plants.mid[1]) / this.plants.size[1] + 0.5) * this.vh); if (y < 0.3 || (this.veg[(b * this.vw + a) * 4] ?? 0) < 140) size = 0; else size *= 1.15; }
      if (this.gaps[0][k] === SHARED || (size && this.taken(x, z))) size = 0;
      P.set([x, y, z, r() * 6.28], o * 4); I.set([size, r()], o * 2);
    }
    this.pos.addUpdateRange(slot * PER * 4, PER * 4); this.info.addUpdateRange(slot * PER * 2, PER * 2); this.pos.needsUpdate = this.info.needsUpdate = true;
  }
  tick(t: number, s: number | null) {
    this.mesh.visible = s !== null; if (s === null) return;
    this.time.value = t; const total = Math.floor(this.course.length / CELL), now = Math.floor(this.course.wrap(s) / CELL);
    this.pos.clearUpdateRanges(); this.info.clearUpdateRanges();
    for (let i = -BEHIND; i <= AHEAD; i++) { const a = Math.floor(s / CELL) + i, slot = ((a % CELLS) + CELLS) % CELLS, cell = (((now + i) % total) + total) % total; if (this.owner[slot] !== cell) { this.owner[slot] = cell; this.fill(cell, slot); } }
    this.mesh.visible = this.bare.includes(0);
  }
}
