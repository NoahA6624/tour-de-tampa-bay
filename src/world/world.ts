import { N8AOPostPass } from "n8ao";
import { BloomEffect, EffectComposer, EffectPass, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect } from "postprocessing";
import * as THREE from "three";
import type { Bike } from "../sim/bikes";
import { Course, type CourseData } from "../sim/course";
import type { RiderState } from "../sim/ride";
import { Aerial } from "./aerial";
import { buildBuildings, type Building } from "./buildings";
import { Cyclist } from "./cyclist";
import { SHADOW_LAYER } from "./detail";
import { buildFurniture } from "./furniture";
import { Grass } from "./grass";
import { buildTerrain, buildWater, Heights, type SideRoad } from "./ground";
import { kitById } from "./kits";
import { loadRiders } from "./rider";
import { noiseTexture } from "./noise";
import { buildRoads, cutRoads, mouths } from "./road";
import type { Weather } from "../sim/weather";
import { Rain } from "./rain";
import { aimGlow, buildSky, glowingFog, HAZE, lightFor, SUN } from "./sky";
import { clock, loadSurfaces, rain, wet } from "./surfaces";
import { NEAR, Stream } from "./stream";
import { buildFarm } from "./farm";
import { buildLandmarks } from "./landmarks";
import { buildScenery, type Scenery } from "./signs";
import { TeamArea } from "./teamarea";
import { buildTrees } from "./trees";

export type Quality = "low" | "medium" | "high";
const Q = {
  low: { lines: 720, shadow: 1024, range: 45, post: false, ao: false, view: 0.6 },
  medium: { lines: 900, shadow: 2048, range: 60, post: true, ao: false, view: 0.85 },
  high: { lines: 1080, shadow: 4096, range: 75, post: true, ao: true, view: 1.15 },
};
export const CAMERAS = ["Chase", "Close", "Side", "Front", "Helicopter", "First person"] as const;

export interface CourseFiles { scenery: Scenery; course: Course; buildings: Building[]; roads: SideRoad[]; water: { boats: number[][]; piers: number[][] }; terrain: Int16Array; trees: Int16Array; base: string; overview: THREE.Texture; veg: THREE.Texture }

export async function loadCourse(id: string, progress: (done: number, total: number) => void): Promise<CourseFiles> {
  const base = `courses/${id}/`; let done = 0, total = 10;
  const get = async (f: string) => { const r = await fetch(base + f); if (!r.ok) throw new Error(`Could not load ${f} (${r.status})`); return r; };
  /** Optional file: without it the course only has fewer trees. A dev server answers with a web page when it is missing. */
  const extra = async (f: string) => { const r = await fetch(base + f); if (r.ok && !r.headers.get("content-type")?.includes("html")) return new Int16Array(await r.arrayBuffer()); console.warn(`${base + f} is missing; run tools/tree_cover.py`); return new Int16Array(0); };
  const track = <T,>(p: Promise<T>) => p.then((v) => { progress(++done, total); return v; });
  const riders = Promise.all([track(loadRiders()), loadSurfaces()]);
  const course = new Course((await (await get("course.json")).json()) as CourseData); progress(++done, total);
  const tex = async (f: string, srgb: boolean, flip: boolean) => { const t = await new THREE.TextureLoader().loadAsync(base + f); t.flipY = flip; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; return t; };
  const [scenery, buildings, roads, water, terrain, noted, cover, veg, overview] = await Promise.all([
    track(get("scenery.json").then((r) => r.json() as Promise<Scenery>)), track(get("buildings.json").then((r) => r.json())), track(get("roads.json").then((r) => r.json())), track(get("water.json").then((r) => r.json())),
    track(get("terrain.bin").then(async (r) => new Int16Array(await r.arrayBuffer()))), track(get("trees.bin").then(async (r) => new Int16Array(await r.arrayBuffer()))), track(extra("cover.bin")), tex("veg.png", false, false), track(tex("overview.jpg", true, true)),
  ]);
  await riders;
  // Trees worked out from the map and the street come first; the woods filled in from the infrared photo follow.
  const trees = new Int16Array(noted.length + cover.length); trees.set(noted); trees.set(cover, noted.length);
  return { course, scenery, buildings, roads, water, terrain, trees, veg, overview, base };
}

export class World {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(58, 1, 0.12, 9000);
  view = 0; fps = 60;
  /** Set while a course is being previewed: a camera over the middle of the road, turned by the viewer. */
  fly: { height: number; yaw: number; pitch: number } | null = null;
  /** Takes over the camera, for the warm-up. */
  film: ((cam: THREE.PerspectiveCamera, dt: number) => void) | null = null;
  private sun = new THREE.DirectionalLight(0xffe9c9, 3.6); private composer: EffectComposer | null = null; private q; private ratio = 1;
  private riders = new Map<RiderState, Cyclist>(); private ticks: ((t: number, dx: number, dz: number) => void)[] = [];
  private t = 0; private slow = 0; private camLat = 0; private heading = 0; private look = new THREE.Vector3(); private dir = new THREE.Vector3(); private snap = true; private noise: THREE.Texture; private grass: Grass | null = null; private mirror: (() => void) | null = null;
  readonly stream: Stream; private aerial: Aerial; private rain = new Rain(); private water!: ReturnType<typeof buildWater>; private sky!: ReturnType<typeof buildSky>;

  constructor(canvas: HTMLCanvasElement, readonly files: CourseFiles, quality: Quality, race: boolean, weather: Weather) {
    this.q = Q[quality];
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.q.post, powerPreference: "high-performance", stencil: false }));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    r.toneMapping = this.q.post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.85;
    const light = lightFor(weather), sky = buildSky(r, light), s = this.scene; glowingFog(); s.fog = new THREE.FogExp2(HAZE, light.fog);
    const { course } = files, hts = new Heights(files.terrain, course), roads = cutRoads(files.roads, files.scenery.cuts), noise = (this.noise = noiseTexture()), gaps = mouths(course, roads), water = buildWater(course, hts, sky.map, SUN, HAZE), k = this.q.view;
    this.water = water; this.sky = sky; s.add(sky.background, this.rain.mesh); this.setLight(light, weather);
    const trees = buildTrees(files.trees, hts, this.q.range * 1.6 / this.q.view), fur = buildFurniture(course, hts, gaps, race, files.water, files.scenery.lights), farm = buildFarm(files.scenery, hts);
    const houses = buildBuildings(files.buildings, course, noise);
    this.aerial = new Aerial(files.base, course.d.aerial, course.d.size, (t) => r.initTexture(t));
    const land = buildTerrain(course, hts, this.aerial, files.overview, files.veg, noise);
    this.stream = new Stream([...land.pieces, ...buildRoads(course, roads, gaps, noise, files.scenery.surfaces, files.scenery.oneWay), ...houses.pieces, ...fur.pieces, ...farm.pieces, ...buildScenery(files.scenery, course, hts), ...buildLandmarks(files.scenery.landmarks, files.buildings, course, hts)]);
    s.add(land.far, water.mesh, houses.skyline, this.stream.group, trees.group, fur.group, farm.group);
    if (quality !== "low") { const g = new Grass(course, hts, gaps, files.veg); s.add(g.mesh); this.grass = g; }
    // Layer 1 is what the water mirrors.
    for (const g of [houses.skyline, ...trees.mirrored, fur.group, this.sun]) g.traverse((o) => o.layers.enable(1));
    if (quality !== "low") this.mirror = () => water.reflect(r, s, this.camera);
    this.ticks.push((t) => water.tick(t), (t, dx, dz) => trees.tick(t, this.camera.position, dx, dz, k), (t, dx, dz) => fur.tick(t, this.camera.position, dx, dz, k), (_t, dx, dz) => farm.tick(this.camera.position, dx, dz, k));
    const l = this.sun; l.castShadow = true; l.shadow.mapSize.set(this.q.shadow, this.q.shadow); const c = l.shadow.camera, R = this.q.range; c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = 420; l.shadow.bias = -0.0004; l.shadow.normalBias = 0.05; s.add(l, l.target); l.shadow.camera.layers.enable(SHADOW_LAYER);
    if (this.q.post) {
      const p = (this.composer = new EffectComposer(r, { frameBufferType: THREE.HalfFloatType, multisampling: 0 })); p.addPass(new RenderPass(s, this.camera));
      if (this.q.ao) { const ao = new N8AOPostPass(s, this.camera, 1, 1); Object.assign(ao.configuration, { aoRadius: 1.6, distanceFalloff: 1, intensity: 2.2, halfRes: true, gammaCorrection: false, transparencyAware: true }); ao.setQualityMode("Performance"); p.addPass(ao); }
      p.addPass(new EffectPass(this.camera, new BloomEffect({ intensity: 0.35, luminanceThreshold: 1.1, mipmapBlur: true, radius: 0.6 }), new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }), new SMAAEffect(), new VignetteEffect({ darkness: 0.35, offset: 0.3 })));
    }
    this.resize(); addEventListener("resize", this.resize);
    // Hand the graphics memory back at once when the page goes away; browsers can otherwise hold on to it for a while.
    addEventListener("pagehide", (e) => { if (!e.persisted) r.forceContextLoss(); });
  }
  /** Sky, sun, haze, rain and wet roads for new weather. */
  setWeather(w: Weather) { const l = lightFor(w), old = this.sky; this.sky = buildSky(this.renderer, l); this.scene.remove(old.background); this.scene.add(this.sky.background); this.setLight(l, w); old.free(); }
  private setLight(l: ReturnType<typeof lightFor>, w: Weather) {
    const s = this.scene, a = (w.windFrom * Math.PI) / 180; s.environment = this.sky.environment; s.environmentIntensity = l.ambient; (s.fog as THREE.FogExp2).color.copy(HAZE); (s.fog as THREE.FogExp2).density = l.fog; this.sun.color.copy(l.sun); this.sun.intensity = l.power; this.renderer.toneMappingExposure = l.exposure;
    this.water.light(this.sky.map, l); aimGlow(l); wet.value = w.wet; rain.value = w.rain; this.rain.set(w.rain, -Math.sin(a) * w.windMs * 0.5, Math.cos(a) * w.windMs * 0.5, HAZE);
  }
  private resize = () => {
    const w = innerWidth, h = innerHeight; // Render as many pixels as a 720, 900 or 1080-line screen has, whatever the window size; High is Full HD.
    this.renderer.setPixelRatio(Math.min(Math.max(1, devicePixelRatio), Math.sqrt((this.q.lines ** 2 * 16) / 9 / (w * h))) * this.ratio);
    if (this.composer) this.composer.setSize(w, h); else this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  };
  /** Loads everything around the start line before the ride begins. */
  async prepare(x: number, z: number, progress: (part: number) => void) {
    let most = 1; const until = performance.now() + 20000;
    do { this.aerial.update(x, z); this.stream.update(x, z, 12); most = Math.max(most, this.stream.pending); progress(1 - this.stream.pending / most); await new Promise((r) => setTimeout(r)); } while (this.stream.pending && performance.now() < until);
  }
  /** `look` is the bike as it is painted, when that is not the rider's own. */
  addRider(r: RiderState, kit: string, look?: Bike) { const c = new Cyclist(r, kitById(kit), this.riders.size, this.noise, look); this.riders.set(r, c); this.scene.add(c.group); return c; }
  removeRider(r: RiderState) { this.riders.get(r)?.dispose(); this.riders.delete(r); this.snap = true; }
  /** Buses and trucks near the start of a race. The first team is the player's. */
  parkTeams(kits: string[], size: number) { const a = new TeamArea(this.files, kits, size, this.noise); this.scene.add(a.group); this.ticks.push((t) => a.tick(t, this.camera.position, this.q.view)); return a; }
  setView(i: number) { this.view = (i + CAMERAS.length) % CAMERAS.length; this.snap = true; }

  private placeCamera(r: RiderState, course: Course, dt: number) {
    if (this.film) return this.film(this.camera, dt);
    if (this.fly) {
      const f = this.fly, high = f.height > 10, a = course.pose(r.s), b = course.pose(r.s + 14), cam = this.camera, yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z)); let turn = yaw - this.heading; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      this.heading += turn * (this.snap ? 1 : Math.min(1, dt * 5)); this.snap = false; cam.position.set(a.x, a.y + f.height, a.z); cam.rotation.set(Math.max(-1.5, f.pitch - (high ? 0.45 : 0.03)), this.heading + f.yaw, 0, "YXZ"); if (cam.fov !== 62) { cam.fov = 62; cam.updateProjectionMatrix(); } return;
    }
    const [back, side, up, ahead, lookUp, fov] = [[-5.2, 0.25, 2.05, 9, 0.9, 58], [-2.9, 0.75, 1.5, 6, 0.95, 60], [0.35, 3.9, 1.15, 0.2, 0.92, 46], [5.4, 0.9, 1.35, 0, 1.0, 46], [-24, 5, 15, 8, 0.5, 48], [0, 0, 1.5, 11, 0.2, 74]][this.view];
    this.camLat += (r.lateral - this.camLat) * (this.snap ? 1 : Math.min(1, dt * 2.5));
    const first = this.view === 5, lat = first ? r.lateral : this.camLat, max = course.d.roadHalfWidth - 0.4, u = this.view === 4 ? lat + side : Math.max(-max, Math.min(max, this.view === 2 && lat > 0 ? lat - side : lat + side));
    const a = course.pose(r.s + back), b = course.pose(r.s + ahead), cam = this.camera;
    cam.position.set(a.x - a.tz * u, Math.max(a.y, r.pose.y - 1) + up, a.z + a.tx * u);
    if (first && this.riders.get(r)) {
      // Sit just behind the rider's own shoulders, so forearms, hands and bars fill the bottom of the picture. The view leans half as much as the bike.
      const c = this.riders.get(r)!, e = new THREE.Vector3(b.x - b.tz * (b.line * 0.35 + r.lateral * 0.65), b.y + 0.2, b.z + b.tx * (b.line * 0.35 + r.lateral * 0.65)), side = Math.sin(c.cornerLean) * 0.5; c.view(cam.position);
      this.look.lerp(e, this.snap ? 1 : Math.min(1, dt * 10)); cam.up.set(-r.pose.tz * -side, 1, r.pose.tx * -side); cam.lookAt(this.look); cam.up.set(0, 1, 0); cam.rotateX(r.bike.kind === "tt" ? -0.2 : -0.27); if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); } this.snap = false; c.firstPerson = true; return;
    }
    const v = this.view === 5 ? b.line * 0.5 + r.lateral * 0.5 : lat, target = new THREE.Vector3(b.x - b.tz * v, b.y + lookUp, b.z + b.tx * v);
    this.look.lerp(target, this.snap ? 1 : Math.min(1, dt * 14)); cam.lookAt(this.look); if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); } this.snap = false;
    const own = this.riders.get(r); if (own) own.firstPerson = first;
  }

  render(player: RiderState, course: Course, dt: number, wall: number) {
    this.t += dt;
    // Riders out of range stay in the race; they just are not drawn.
    for (const [r, c] of this.riders) { const away = Math.hypot(r.x - this.camera.position.x, r.z - this.camera.position.z), far = r === player ? Math.min(away, 50) : away; const near = far < NEAR && !r.gone; c.group.visible = near; if (near) c.update(r, dt, far); }
    this.aerial.update(player.x, player.z); this.stream.update(player.x, player.z);
    this.placeCamera(player, course, dt); this.camera.getWorldDirection(this.dir);
    const h = Math.hypot(this.dir.x, this.dir.z) || 1, dx = this.dir.x / h, dz = this.dir.z / h; for (const f of this.ticks) f(this.t, dx, dz); this.grass?.tick(this.t, player.s);
    // Shadows follow the rider in whole texel steps, so their edges do not crawl.
    const R = this.q.range, tx = (2 * R) / this.q.shadow, cx = Math.round((player.x + dx * R * 0.6) / tx) * tx, cz = Math.round((player.z + dz * R * 0.6) / tx) * tx;
    this.sun.target.position.set(cx, player.pose.y, cz); this.sun.position.set(cx, player.pose.y, cz).addScaledVector(SUN, 200);
    clock.value = this.t % 600; this.rain.tick(this.t);
    this.renderer.info.reset(); this.mirror?.(); if (this.composer) this.composer.render(dt); else this.renderer.render(this.scene, this.camera);
    // Keep the ride smooth: drop resolution when the machine cannot hold about 30 fps.
    this.fps += (1 / Math.max(wall, 0.001) - this.fps) * 0.05; this.slow = this.fps < 29 ? this.slow + wall : 0;
    if (this.slow > 4 && this.ratio > 0.5) { this.ratio = Math.max(0.5, this.ratio * 0.85); this.slow = 0; this.resize(); }
  }
  get stats() { const i = this.renderer.info.render; return { fps: Math.round(this.fps), calls: i.calls, triangles: i.triangles, resolution: `${this.renderer.domElement.width}x${this.renderer.domElement.height}` }; }
}
