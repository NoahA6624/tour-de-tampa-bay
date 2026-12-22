import { N8AOPostPass } from "n8ao";
import { BloomEffect, EffectComposer, EffectPass, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect } from "postprocessing";
import * as THREE from "three";
import { Course, type CourseData } from "../sim/course";
import type { RiderState } from "../sim/ride";
import { buildBuildings, type Building } from "./buildings";
import { Cyclist } from "./cyclist";
import { buildFurniture } from "./furniture";
import { Grass } from "./grass";
import { buildTerrain, buildWater, Heights, type SideRoad } from "./ground";
import { kitById } from "./kits";
import { noiseTexture } from "./noise";
import { buildRoads, mouths } from "./road";
import { buildSky, HAZE, SUN } from "./sky";
import { buildTrees } from "./trees";

export type Quality = "low" | "medium" | "high";
const Q = {
  low: { lines: 720, shadow: 1024, range: 45, post: false, ao: false, view: 0.6 },
  medium: { lines: 900, shadow: 2048, range: 60, post: true, ao: false, view: 0.85 },
  high: { lines: 1080, shadow: 4096, range: 75, post: true, ao: true, view: 1.15 },
};
export const CAMERAS = ["Chase", "Close", "Side", "Front", "Helicopter", "First person"] as const;

export interface CourseFiles { course: Course; buildings: Building[]; roads: SideRoad[]; water: { boats: number[][]; piers: number[][] }; terrain: Int16Array; trees: Int16Array; aerial: THREE.Texture[]; veg: THREE.Texture }

export async function loadCourse(id: string, progress: (done: number, total: number) => void): Promise<CourseFiles> {
  const base = `courses/${id}/`; let done = 0, total = 6;
  const get = async (f: string) => { const r = await fetch(base + f); if (!r.ok) throw new Error(`Could not load ${f} (${r.status})`); return r; };
  const track = <T,>(p: Promise<T>) => p.then((v) => { progress(++done, total); return v; });
  const course = new Course((await (await get("course.json")).json()) as CourseData), [ax, az] = course.d.aerial; total += ax * az; progress(++done, total);
  const tex = async (f: string, srgb: boolean, flip: boolean) => { const t = await new THREE.TextureLoader().loadAsync(base + f); t.flipY = flip; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; return t; };
  const [buildings, roads, water, terrain, trees, veg, ...aerial] = await Promise.all([
    track(get("buildings.json").then((r) => r.json())), track(get("roads.json").then((r) => r.json())), track(get("water.json").then((r) => r.json())),
    track(get("terrain.bin").then(async (r) => new Int16Array(await r.arrayBuffer()))), track(get("trees.bin").then(async (r) => new Int16Array(await r.arrayBuffer()))), tex("veg.png", false, false),
    ...Array.from({ length: ax * az }, (_, i) => track(tex(`aerial_${i % ax}_${Math.floor(i / ax)}.jpg`, true, true))),
  ]);
  return { course, buildings, roads, water, terrain, trees, veg, aerial };
}

export class World {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(58, 1, 0.12, 9000);
  view = 0; fps = 60;
  private sun = new THREE.DirectionalLight(0xffe9c9, 3.6); private composer: EffectComposer | null = null; private q; private ratio = 1;
  private riders = new Map<RiderState, Cyclist>(); private ticks: ((t: number, dx: number, dz: number) => void)[] = [];
  private t = 0; private slow = 0; private camLat = 0; private look = new THREE.Vector3(); private dir = new THREE.Vector3(); private snap = true; private grass: Grass | null = null; private mirror: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement, readonly files: CourseFiles, quality: Quality, race: boolean) {
    this.q = Q[quality];
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.q.post, powerPreference: "high-performance", stencil: false }));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    r.toneMapping = this.q.post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.85;
    const sky = buildSky(r), s = this.scene; s.add(sky.background); s.environment = sky.environment; s.environmentIntensity = 0.62; s.fog = new THREE.FogExp2(HAZE, 0.00022);
    const { course } = files, hts = new Heights(files.terrain, course), noise = noiseTexture(), gaps = mouths(course, files.roads), water = buildWater(course, hts, sky.map, SUN, HAZE), k = this.q.view;
    const trees = buildTrees(files.trees, hts), fur = buildFurniture(course, hts, gaps, race, files.water);
    const houses = buildBuildings(files.buildings, course, noise);
    s.add(buildTerrain(course, hts, files.aerial, files.veg, noise), water.mesh, buildRoads(course, files.roads, gaps, noise), houses, trees.group, fur.group);
    if (quality !== "low") { const g = new Grass(course, hts, gaps, files.veg); s.add(g.mesh); this.grass = g; }
    // Layer 1 is what the water mirrors.
    for (const g of [houses, trees.group, fur.group, this.sun]) g.traverse((o) => o.layers.enable(1));
    if (quality !== "low") this.mirror = () => water.reflect(r, s, this.camera);
    this.ticks.push((t) => water.tick(t), (t, dx, dz) => trees.tick(t, this.camera.position, dx, dz, k), (t, dx, dz) => fur.tick(t, this.camera.position, dx, dz, k));
    const l = this.sun; l.castShadow = true; l.shadow.mapSize.set(this.q.shadow, this.q.shadow); const c = l.shadow.camera, R = this.q.range; c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = 420; l.shadow.bias = -0.0004; l.shadow.normalBias = 0.05; s.add(l, l.target);
    if (this.q.post) {
      const p = (this.composer = new EffectComposer(r, { frameBufferType: THREE.HalfFloatType, multisampling: 0 })); p.addPass(new RenderPass(s, this.camera));
      if (this.q.ao) { const ao = new N8AOPostPass(s, this.camera, 1, 1); Object.assign(ao.configuration, { aoRadius: 1.6, distanceFalloff: 1, intensity: 2.2, halfRes: true, gammaCorrection: false }); ao.setQualityMode("Performance"); p.addPass(ao); }
      p.addPass(new EffectPass(this.camera, new BloomEffect({ intensity: 0.35, luminanceThreshold: 1.1, mipmapBlur: true, radius: 0.6 }), new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }), new SMAAEffect(), new VignetteEffect({ darkness: 0.35, offset: 0.3 })));
    }
    this.resize(); addEventListener("resize", this.resize);
  }
  private resize = () => {
    const w = innerWidth, h = innerHeight; // Render as many pixels as a 720, 900 or 1080-line screen has, whatever the window size; High is Full HD.
    this.renderer.setPixelRatio(Math.min(Math.max(1, devicePixelRatio), Math.sqrt((this.q.lines ** 2 * 16) / 9 / (w * h))) * this.ratio);
    if (this.composer) this.composer.setSize(w, h); else this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  };
  addRider(r: RiderState, kit: string) { const c = new Cyclist(r, kitById(kit), this.riders.size); this.riders.set(r, c); this.scene.add(c.group); }
  setView(i: number) { this.view = (i + CAMERAS.length) % CAMERAS.length; this.snap = true; }

  private placeCamera(r: RiderState, course: Course, dt: number) {
    const [back, side, up, ahead, lookUp, fov] = [[-5.2, 0.25, 2.05, 9, 0.9, 58], [-2.9, 0.75, 1.5, 6, 0.95, 60], [0.35, 3.9, 1.15, 0.2, 0.92, 46], [5.4, 0.9, 1.35, 0, 1.0, 46], [-24, 5, 15, 8, 0.5, 48], [0.25, 0, 1.58, 14, 0.7, 72]][this.view];
    this.camLat += (r.lateral - this.camLat) * (this.snap ? 1 : Math.min(1, dt * 2.5));
    const first = this.view === 5, lat = first ? r.lateral : this.camLat, max = course.d.roadHalfWidth - 0.4, u = this.view === 4 ? lat + side : Math.max(-max, Math.min(max, this.view === 2 && lat > 0 ? lat - side : lat + side));
    const a = course.pose(r.s + back), b = course.pose(r.s + ahead), cam = this.camera;
    cam.position.set(a.x - a.tz * u, Math.max(a.y, r.pose.y - 1) + up, a.z + a.tx * u);
    const v = this.view === 5 ? b.line * 0.5 + r.lateral * 0.5 : lat, target = new THREE.Vector3(b.x - b.tz * v, b.y + lookUp, b.z + b.tx * v);
    this.look.lerp(target, this.snap ? 1 : Math.min(1, dt * 14)); cam.lookAt(this.look); if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); } this.snap = false;
    const own = this.riders.get(r); if (own) own.group.visible = !first;
  }

  render(player: RiderState, course: Course, dt: number, wall: number) {
    this.t += dt;
    for (const [r, c] of this.riders) c.update(r, dt);
    this.placeCamera(player, course, dt); this.camera.getWorldDirection(this.dir);
    const h = Math.hypot(this.dir.x, this.dir.z) || 1, dx = this.dir.x / h, dz = this.dir.z / h; for (const f of this.ticks) f(this.t, dx, dz); this.grass?.tick(this.t, player.s);
    // Shadows follow the rider in whole texel steps, so their edges do not crawl.
    const R = this.q.range, tx = (2 * R) / this.q.shadow, cx = Math.round((player.x + dx * R * 0.6) / tx) * tx, cz = Math.round((player.z + dz * R * 0.6) / tx) * tx;
    this.sun.target.position.set(cx, player.pose.y, cz); this.sun.position.set(cx, player.pose.y, cz).addScaledVector(SUN, 200);
    this.renderer.info.reset(); this.mirror?.(); if (this.composer) this.composer.render(dt); else this.renderer.render(this.scene, this.camera);
    // Keep the ride smooth: drop resolution when the machine cannot hold about 30 fps.
    this.fps += (1 / Math.max(wall, 0.001) - this.fps) * 0.05; this.slow = this.fps < 29 ? this.slow + wall : 0;
    if (this.slow > 4 && this.ratio > 0.5) { this.ratio = Math.max(0.5, this.ratio * 0.85); this.slow = 0; this.resize(); }
  }
  get stats() { const i = this.renderer.info.render; return { fps: Math.round(this.fps), calls: i.calls, triangles: i.triangles, resolution: `${this.renderer.domElement.width}x${this.renderer.domElement.height}` }; }
}
