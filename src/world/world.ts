import { ease, type Made, type Steps } from "./steps";
import { N8AOPostPass } from "n8ao";
import { BloomEffect, EffectComposer, EffectPass, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect } from "postprocessing";
import * as THREE from "three";
import type { Bike } from "../sim/bikes";
import { Course, type CourseData } from "../sim/course";
import type { Loop, Network } from "../sim/network";
import type { RiderState } from "../sim/ride";
import { Roam, type Shift } from "../sim/roam";
import { coursesIn } from "../courses";
import { Aerial } from "./aerial";
import { buildBuildings, type Building } from "./buildings";
import { Cyclist } from "./cyclist";
import { orderGround, SHADOW_LAYER } from "./detail";
import { buildFurniture } from "./furniture";
import { Grass } from "./grass";
import { buildTerrain, buildWater, Heights, type Fine, type SideRoad } from "./ground";
import { kitById } from "./kits";
import { loadRiders } from "./rider";
import { noiseTexture } from "./noise";
import { buildRoads, cutRoads, mouths, SHARED } from "./road";
import type { Weather } from "../sim/weather";
import { Rain } from "./rain";
import { aimGlow, buildSky, glowingFog, HAZE, lightFor, SUN } from "./sky";
import { clock, loadSurfaces, rain, wet } from "./surfaces";
import { NEAR, Stream } from "./stream";
import { buildFarm } from "./farm";
import { buildLandmarks, makeRoom, thin } from "./landmarks";
import { buildScenery, type Scenery } from "./signs";
import { TeamArea } from "./teamarea";
import { buildTrees } from "./trees";
import { noHoles } from "./holes";
import { Pace } from "./pace";
import { buildLinks, junctions, keepClear, openings, spareRoads } from "./links";

export type Quality = "low" | "medium" | "high";
const Q = {
  low: { lines: 720, shadow: 1024, range: 45, post: false, ao: false, view: 0.6 },
  medium: { lines: 900, shadow: 2048, range: 60, post: true, ao: false, view: 0.85 },
  high: { lines: 1080, shadow: 4096, range: 75, post: true, ao: true, view: 1.15 },
};
export const CAMERAS = ["Chase", "Close", "Side", "Front", "Helicopter", "First person"] as const;

/** What a second course brings to the place it shares with the first. */
type Second = Pick<Scenery, "surfaces" | "lights">;
/** `course` is the first of `courses`: it lends the place its frame. */
export interface CourseFiles { scenery: Scenery; course: Course; courses: Course[]; second: Second | null; fine: Fine | null; buildings: Building[]; roads: SideRoad[]; water: { boats: number[][]; piers: number[][] }; terrain: Int16Array; trees: Int16Array; base: string; overview: THREE.Texture; veg: THREE.Texture }

/** Riders and surfaces are the same on every course. */
let common: Promise<unknown> | null = null;
/** `id` is a course, or a place where courses share streets. That one takes the ground cover and the photos of its courses. */
export async function loadCourse(id: string, progress: (done: number, total: number) => void): Promise<CourseFiles> {
  const base = `courses/${id}/`, [home, guest] = coursesIn(id), own = `courses/${home}/`; let done = 0, total = guest ? 12 : 10;
  const get = async (f: string, from = base) => { const r = await fetch(from + f); if (!r.ok) throw new Error(`Could not load ${f} (${r.status})`); return r; };
  /** Optional file: without it the course only has fewer trees. A dev server answers with a web page when it is missing. */
  const extra = async (f: string) => { const r = await fetch(base + f); if (r.ok && !r.headers.get("content-type")?.includes("html")) return new Int16Array(await r.arrayBuffer()); console.warn(`${base + f} is missing; run tools/tree_cover.py`); return new Int16Array(0); };
  const track = <T,>(p: Promise<T>) => p.then((v) => { progress(++done, total); return v; });
  type Joined = Second & { course: CourseData; fine: Omit<Fine, "cm" | "veg"> };
  const tex = async (f: string, srgb: boolean, flip: boolean, from = own) => { const t = await new THREE.TextureLoader().loadAsync(from + f); t.flipY = flip; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; return t; };
  const joined = guest ? Promise.all([track(get("joined.json").then((r) => r.json() as Promise<Joined>)), track(get("fine.bin").then(async (r) => new Int16Array(await r.arrayBuffer()))), tex("veg.png", false, false, `courses/${guest}/`)]) : null;
  const riders = track((common ??= Promise.all([loadRiders(), loadSurfaces()])));
  const course = new Course((await (await get("course.json", own)).json()) as CourseData); progress(++done, total);
  const [scenery, buildings, roads, water, terrain, noted, cover, veg, overview] = await Promise.all([
    track(get("scenery.json").then((r) => r.json() as Promise<Scenery>)), track(get("buildings.json").then((r) => r.json())), track(get("roads.json").then((r) => r.json())), track(get("water.json").then((r) => r.json())),
    track(get("terrain.bin").then(async (r) => new Int16Array(await r.arrayBuffer()))), track(get("trees.bin").then(async (r) => new Int16Array(await r.arrayBuffer()))), track(extra("cover.bin")), tex("veg.png", false, false), track(tex("overview.jpg", true, true)),
  ]);
  await riders; const more = await joined, second = more && more[0], fine = more && { ...more[0].fine, cm: more[1], veg: more[2] };
  // Trees worked out from the map and the street come first; the woods filled in from the infrared photo follow.
  const trees = new Int16Array(noted.length + cover.length); trees.set(noted); trees.set(cover, noted.length);
  return { course, scenery, buildings, roads, water, terrain, trees, veg, overview, base: own, courses: second ? [course, new Course(second.course)] : [course], second, fine };
}

type Tick = (t: number, dx: number, dz: number) => void;
/** The surroundings of a course, or of courses that share streets. The rider, the sky and the weather stay when it is swapped for the next. */
export interface Place { files: CourseFiles; group: THREE.Group; stream: Stream; aerial: Aerial; water: Made<typeof buildWater>; /** One for each course. */ grass: Grass[]; ticks: Tick[]; bare: THREE.Object3D[] }
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export class World {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(58, 1, 0.12, 9000);
  view = 0; private pace = new Pace();
  /** Set while a course is being previewed: a camera over the middle of the road, turned by the viewer. */
  fly: { height: number; yaw: number; pitch: number } | null = null;
  /** Takes over the camera, for the warm-up. */
  film: ((cam: THREE.PerspectiveCamera, dt: number) => void) | null = null;
  private sun = new THREE.DirectionalLight(0xffe9c9, 3.6); private composer: EffectComposer | null = null; private q;
  private riders = new Map<RiderState, Cyclist>();
  private t = 0; private camLat = 0; private heading = 0; private swing = 0; private facing = 0; private look = new THREE.Vector3(); private dir = new THREE.Vector3(); private snap = true; private noise = noiseTexture(); private place!: Place; private light!: ReturnType<typeof lightFor>; private reveal: THREE.Object3D[] = []; private left: Place[] = [];
  private rain = new Rain(); private sky!: ReturnType<typeof buildSky>;

  constructor(canvas: HTMLCanvasElement, readonly quality: Quality, readonly race: boolean, readonly weather: Weather) {
    this.q = Q[quality];
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.q.post, powerPreference: "high-performance", stencil: false }));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false; r.debug.checkShaderErrors = import.meta.env.DEV;   // asking for errors waits for each shader in turn
    r.toneMapping = this.q.post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.85;
    const light = lightFor(weather), sky = buildSky(r, light), s = this.scene; glowingFog(); s.fog = new THREE.FogExp2(HAZE, light.fog);
    this.sky = sky; s.add(sky.background, this.rain.mesh); this.setLight(light, weather);
    const l = this.sun; l.castShadow = true; l.shadow.mapSize.set(this.q.shadow, this.q.shadow); const c = l.shadow.camera, R = this.q.range; c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = 420; l.shadow.bias = -0.0004; l.shadow.normalBias = 0.05; s.add(l, l.target); l.layers.enable(1); s.matrixWorldAutoUpdate = false; l.shadow.camera.layers.enable(SHADOW_LAYER);
    if (this.q.post) {
      const p = (this.composer = new EffectComposer(r, { frameBufferType: THREE.HalfFloatType, multisampling: 0 })); p.addPass(new RenderPass(s, this.camera));
      if (this.q.ao) { const ao = new N8AOPostPass(s, this.camera, 1, 1); Object.assign(ao.configuration, { aoRadius: 1.6, distanceFalloff: 1, intensity: 2.2, halfRes: true, gammaCorrection: false, /* Only thin wires and rain are see-through here. Looking for them would draw the scene twice more. */ transparencyAware: false }); ao.setQualityMode("Performance"); Object.assign(ao, { autoDetectTransparency: false }); p.addPass(ao); }
      p.addPass(new EffectPass(this.camera, new BloomEffect({ intensity: 0.35, luminanceThreshold: 1.1, mipmapBlur: true, radius: 0.6 }), new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }), new SMAAEffect(), new VignetteEffect({ darkness: 0.35, offset: 0.3 })));
    }
    this.resize(); addEventListener("resize", this.resize);
    // Hand the graphics memory back at once when the page goes away; browsers can otherwise hold on to it for a while.
    addEventListener("pagehide", (e) => { if (!e.persisted) r.forceContextLoss(); });
  }
  /**
   * Builds the surroundings of a course. With a network the roads are open: no barriers or banners, and
   * ways out to other places. Where courses share streets, each brings the stretches it has to itself. It pauses between steps, so a ride can carry on meanwhile.
   */
  async build(files: CourseFiles, net: Network | null, pause: () => Promise<void> = async () => {}): Promise<Place> {
    const { course, scenery } = files, r = this.renderer, hts = new Heights(files.terrain, course, files.fine), k = this.q.view, group = new THREE.Group(), holes = net && noHoles(), noise = this.noise;
    let roads = cutRoads(files.roads, scenery.cuts), { trees: raw, buildings, water: sea } = files, sc = scenery; buildings = makeRoom(sc.landmarks, buildings, course); await pause(); /** The courses to draw, with the side streets and other roads that open into each. */ const rings = (net?.loops ?? [null]).map((loop) => ({ course: loop?.course ?? course, loop, joins: loop ? [...roads, ...openings(net!, loop)] : roads }));
    if (net) {
      await pause(); const clear = keepClear(net); await pause(); const free = keepClear(net, true); await pause(); roads = await ease(spareRoads(roads, net), pause); const u = course.d.treeUnit, keep: number[] = []; for (let i = 0; i < raw.length; i += 4) { if (i % 16000 === 0) await pause(); if (!free(raw[i] * u, raw[i + 1] * u)) keep.push(raw[i], raw[i + 1], raw[i + 2], raw[i + 3]); } raw = Int16Array.from(keep); await pause();
      const touches = (p: number[], n: number) => { for (let i = 0; i < p.length; i += n) if (clear(p[i], p[i + 1], 1)) return true; return false; }, over = (p: number[]) => { const xs = p.filter((_, i) => i % 2 === 0), zs = p.filter((_, i) => i % 2 === 1), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...zs), d = Math.max(...zs); for (const { street: q, mouth } of net.portals) for (let m = 6; m < Math.min(q.n, mouth + 95); m += 3) { const x = q.x[m], z = q.z[m]; if (x < a || x > b || z < c || z > d) continue; let on = false; for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) if (zs[i] > z !== zs[j] > z && x < ((xs[j] - xs[i]) * (z - zs[i])) / (zs[j] - zs[i]) + xs[i]) on = !on; if (on) return true; } return touches(p, 2); };
      buildings = buildings.filter((b) => !touches(b.p, 2)); await pause(); sea = { ...sea, boats: sea.boats.filter((b) => !clear(b[0], b[1], b[2] / 2 + 2)) }; sc = { ...sc, grounds: sc.grounds?.filter((q) => !over(q.p)), signs: sc.signs?.filter((q) => !free(q.x, q.z)), fences: sc.fences?.filter((q) => !touches(q.p, 3)), props: sc.props?.filter((q) => !free(q.x, q.z)) }; await pause();
    }
    const gaps: [Uint8Array, Uint8Array][] = []; for (const { course: c, loop, joins } of rings) { const g = await ease(mouths(c, joins), pause); if (loop) for (let i = 0; i < c.n; i++) if (!loop.alone(i)) g[0][i] = g[1][i] = SHARED; gaps.push(g); await pause(); }
    const water = await ease(buildWater(course, hts, this.sky.map, SUN, HAZE, holes), pause); water.light(this.sky.map, this.light); await pause();
    const trees = await ease(buildTrees(thin(sc.landmarks, raw, course), hts, this.q.range * 1.6 / k), pause); await pause();
    const furs: Made<typeof buildFurniture>[] = []; for (const [i, { course: c }] of rings.entries()) { furs.push(await ease(buildFurniture(c, hts, gaps[i], this.race, i ? { boats: [], piers: [] } : sea, i ? files.second!.lights : sc.lights, !!net), pause)); await pause(); }
    const farm = buildFarm(sc, hts); await pause(); const houses = buildBuildings(buildings, rings.map((q) => q.course), noise); await pause();
    const aerial = new Aerial(files.base, course.d.aerial, course.d.size, (t) => r.initTexture(t)), { fine } = files, near = fine && new Aerial(fine.photo.base, fine.photo.grid, fine.photo.size, (t) => r.initTexture(t), fine.photo.mid, /* A piece of the finer ground can lie across two photos. */ NEAR + 600), ends = net?.portals.filter((p) => p.kind === "bridge").map((p) => { const q = p.street, e = q.n - 1; return [q.x[e] + (q.x[e] - q.x[e - 6]) * 30, q.z[e] + (q.z[e] - q.z[e - 6]) * 30] as [number, number]; }) ?? [];
    if (fine && near) aerial.also = { update: (x, z) => near.update(x, z), free: () => { near.free(); fine.veg.dispose(); } };
    const links = net && holes ? buildLinks(net, hts, noise, holes) : []; await pause(); const land = buildTerrain(course, hts, aerial, files.overview, files.veg, noise, holes, ends, near); await pause();
    const stream = new Stream([...land.pieces, ...links, ...rings.flatMap(({ course: c }, i) => buildRoads(c, i ? [] : roads, gaps[i], noise, i ? files.second!.surfaces : sc.surfaces, i ? [] : sc.oneWay, !!net)), ...houses.pieces, ...furs.flatMap((f) => f.pieces), ...farm.pieces, ...buildScenery(sc, course, hts), ...buildLandmarks(sc.landmarks, buildings, rings.map((q) => q.course), hts)]); await pause();
    orderGround(land.far); group.add(land.far, water.mesh, houses.skyline, stream.group, trees.group, ...furs.map((f) => f.group), farm.group); const grass: Grass[] = [];
    if (this.quality !== "low") { const taken = net ? junctions(net) : () => false; for (const [i, { course: c }] of rings.entries()) { const g = new Grass(c, hts, gaps[i], i ? { veg: fine!.veg, ...fine!.photo } : { veg: files.veg, size: course.d.size, mid: [0, 0] }, taken); grass.push(g); group.add(g.mesh); } }
    // Layer 1 is what the water mirrors.
    for (const g of [houses.skyline, ...trees.mirrored, ...furs.map((f) => f.group)]) g.traverse((o) => o.layers.enable(1));
    group.updateMatrixWorld(true); group.matrixWorldAutoUpdate = false;
    const cam = this.camera.position, ticks: Tick[] = [(t) => water.tick(t), (t, dx, dz) => trees.tick(t, cam, dx, dz, k), ...furs.map((f): Tick => (t, dx, dz) => f.tick(t, cam, dx, dz, k)), (_t, dx, dz) => farm.tick(cam, dx, dz, k)];
    return { files, group, stream, aerial, water, grass, ticks, bare: [land.far, houses.skyline, trees.group, ...furs.map((f) => f.group), farm.group] };
  }
  get files() { return this.place.files; }
  /** Puts the rider in a course's surroundings. With a shift the camera moves along, so the change does not show. */
  enter(place: Place, shift?: Shift) {
    for (const o of this.reveal) o.visible = true; this.reveal = []; const old = this.place; this.place = place; this.scene.add(place.group); this.setLight(this.light, this.weather);
    if (!old || !shift) return; const { cos, sin } = shift, move = (v: THREE.Vector3) => v.set(v.x * cos - v.z * sin + shift.x, v.y + shift.y, v.x * sin + v.z * cos + shift.z), a = Math.atan2(sin, cos); move(this.camera.position); move(this.look); this.heading -= a;
    // Nobody can see out here, so what is new goes to the graphics card a little at a time.
    this.scene.remove(old.group); if (document.hidden) { this.retire(old); return; }
    this.reveal = [...place.bare, ...place.stream.group.children.filter((o) => !o.userData.link)]; for (const o of this.reveal) o.visible = false;
    this.left.push(old);
  }
  /** Frees a course that was loaded but not needed after all. */
  discard(p: Place) { this.retire(p); }
  private retire(p: Place) {
    p.stream.clear(); p.aerial.free(); p.water.free(); p.files.overview.dispose(); p.files.veg.dispose();
    p.group.traverse((o) => { const m = o as THREE.InstancedMesh; if (!m.geometry) return; m.geometry.dispose(); if (m.isInstancedMesh) m.dispose(); for (const q of [m.material].flat() as THREE.MeshStandardMaterial[]) { q.map?.dispose(); q.dispose(); } });
  }
  /** Loads what surrounds a point of a course the rider has not reached yet. True when all of it is there. */
  ready(p: Place, x: number, z: number) { p.aerial.update(x, z); p.stream.update(x, z, document.hidden ? 50 : 2.5); return !p.stream.pending; }

  /** Sky, sun, haze, rain and wet roads for new weather. */
  setWeather(w: Weather) { const l = lightFor(w), old = this.sky; (this as { weather: Weather }).weather = w; this.sky = buildSky(this.renderer, l); this.scene.remove(old.background); this.scene.add(this.sky.background); this.setLight(l, w); old.free(); }
  private setLight(l: ReturnType<typeof lightFor>, w: Weather) {
    this.light = l;     const s = this.scene, a = (w.windFrom * Math.PI) / 180; s.environment = this.sky.environment; s.environmentIntensity = l.ambient; (s.fog as THREE.FogExp2).color.copy(HAZE); (s.fog as THREE.FogExp2).density = l.fog; this.sun.color.copy(l.sun); this.sun.intensity = l.power; this.renderer.toneMappingExposure = l.exposure;
    this.place?.water.light(this.sky.map, l); aimGlow(l); wet.value = w.wet; rain.value = w.rain; this.rain.set(w.rain, -Math.sin(a) * w.windMs * 0.5, Math.cos(a) * w.windMs * 0.5, HAZE);
  }
  private resize = () => {
    const w = innerWidth, h = innerHeight; // Render as many pixels as a 720, 900 or 1080-line screen has, whatever the window size; High is Full HD.
    this.renderer.setPixelRatio(Math.min(Math.max(1, devicePixelRatio), Math.sqrt((this.q.lines ** 2 * 16) / 9 / (w * h))) * this.pace.ratio);
    if (this.composer) this.composer.setSize(w, h); else this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  };
  /** Loads everything around the start line before the ride begins. */
  async prepare(x: number, z: number, progress: (part: number) => void) {
    let most = 1; const until = performance.now() + 20000;
    const { aerial, stream } = this.place; do { aerial.update(x, z); stream.update(x, z, 40); most = Math.max(most, stream.pending); progress(1 - stream.pending / most); await new Promise((r) => setTimeout(r)); } while (stream.pending && performance.now() < until);
  }
  /** `look` is the bike as it is painted, when that is not the rider's own. `team` is whose helmet it is, when the jersey is a leader's. In a time trial everyone wears the aero suit and helmet, whatever the bike. */
  addRider(r: RiderState, kit: string, look?: Bike, index = this.riders.size, team = kit, trial = false, own = false) { const c = new Cyclist(r, kitById(kit), index, this.noise, look, team, trial, own); this.riders.set(r, c); this.scene.add(c.group); return c; }
  /** Has the graphics card prepare every material in sight at once, not one by one while the first picture is drawn. */
  async compile() {
    const r = this.renderer, old = r.getRenderTarget(); this.settle(); r.setRenderTarget(this.composer?.inputBuffer ?? null); const done = r.compileAsync(this.scene, this.camera); r.setRenderTarget(old);
    await Promise.race([done, new Promise((q) => setTimeout(q, 15000))]);
  }
  removeRider(r: RiderState) { this.riders.get(r)?.dispose(); this.riders.delete(r); this.snap = true; }
  /** Buses and trucks near the start of a race. The first team is the player's. */
  *parkTeams(kits: string[], size: number): Steps<TeamArea> { const a = new TeamArea(); yield* a.fill(this.files, kits, size, this.noise); this.scene.add(a.group); this.place.ticks.push((t) => a.tick(t, this.camera.position, this.q.view)); return a; }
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
    cam.position.set(a.x - a.tz * u, Math.max(a.y, r.pose.y - 1) + (this.roofed ? Math.min(up, 3.1) : up), a.z + a.tx * u);
    // Turning round, the road behind is no guide: swing the camera about the rider instead.
    const turning = course instanceof Roam && course.at(r.s + back).dir !== course.at(r.s + ahead).dir ? 1 : 0; this.swing += (turning - this.swing) * (this.snap ? 1 : Math.min(1, dt * 2.5)); let bend = Math.atan2(r.pose.tz, r.pose.tx) - this.facing; bend = Math.atan2(Math.sin(bend), Math.cos(bend)); this.facing += bend * (this.snap || this.swing < 0.02 ? 1 : Math.min(1, dt * 2.2));
    if (this.swing > 0.02) { const c = Math.cos(this.facing), q = Math.sin(this.facing), w = smooth(0, 1, this.swing), far = Math.max(-9, back); cam.position.lerp(new THREE.Vector3(r.x + c * far - q * side, r.pose.y + Math.min(up, 6), r.z + q * far + c * side), w); }
    if (first && this.riders.get(r)) {
      // Sit just behind the rider's own shoulders, so forearms, hands and bars fill the bottom of the picture. The view leans half as much as the bike.
      const c = this.riders.get(r)!, e = new THREE.Vector3(b.x - b.tz * (b.line * 0.35 + r.lateral * 0.65), b.y + 0.2, b.z + b.tx * (b.line * 0.35 + r.lateral * 0.65)), side = Math.sin(c.cornerLean) * 0.5; c.view(cam.position);
      this.look.lerp(e, this.snap ? 1 : Math.min(1, dt * 10)); cam.up.set(-r.pose.tz * -side, 1, r.pose.tx * -side); cam.lookAt(this.look); cam.up.set(0, 1, 0); cam.rotateX(r.bike.kind === "tt" ? -0.2 : -0.27); if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); } this.snap = false; c.firstPerson = true; return;
    }
    const v = this.view === 5 ? b.line * 0.5 + r.lateral * 0.5 : lat, target = new THREE.Vector3(b.x - b.tz * v, b.y + lookUp, b.z + b.tx * v);
    this.look.lerp(target, this.snap ? 1 : Math.min(1, dt * 14)); cam.lookAt(this.look); if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); } this.snap = false;
    const own = this.riders.get(r); if (own) own.firstPerson = first;
  }

  /** Where the grass grows along a course: it is laid out for riding forwards. Near a junction it is there before the rider turns onto the course, and a little after they leave it. */
  private verge(way: Roam, loop: Loop, s: number) {
    for (const k of [0, 8, 16, 24, 32, 40, 48, 56, -8, -16, -24, -32]) { const m = way.along(loop, s + k); if (m !== null) return way.way(s + k, loop) > 0 ? m - k : m + k - 58; } return null;
  }
  /** Dims the daylight in a tunnel, and brings in sea mist around the middle of a bridge. */
  private passage(way: Roam | null, s: number) {
    const on = way && (way.leaving(s) ?? way.arriving(s)), e = on ? on.portal.street.n - 1 : 0, tunnel = on?.portal.kind === "tunnel", deep = tunnel ? on!.along - on!.portal.mouth : -1, mist = on && !tunnel ? smooth(e - 620, e - 260, on.along) : 0;
    this.roofed = deep > -4; this.rain.mesh.visible = this.weather.rain > 0 && deep <= 0; this.place.water.mesh.visible = deep < 75; this.scene.environmentIntensity = this.light.ambient * (1 - 0.5 * smooth(5, 60, deep)); const fog = this.light.fog + mist * mist * 0.0085; (this.scene.fog as THREE.FogExp2).density = fog; this.place.water.mist(fog);
    for (let k = 0; k < 2 && this.reveal.length; k++) this.reveal.pop()!.visible = true;
    if (!this.reveal.length && this.left.length) this.retire(this.left.pop()!);   // only now, so that the shaders both courses use are not built again
  }
  private roofed = false;

  render(player: RiderState, course: Course, dt: number, wall: number) {
    this.t += dt;
    // Riders out of range stay in the race; they just are not drawn.
    for (const [r, c] of this.riders) { const away = Math.hypot(r.x - this.camera.position.x, r.z - this.camera.position.z), far = r === player ? Math.min(away, 50) : away; const near = far < NEAR && !r.gone; c.group.visible = near; if (near) c.update(r, dt, far); }
    const { aerial, stream, grass, water } = this.place, way = course instanceof Roam ? course : null; aerial.update(player.x, player.z); stream.update(player.x, player.z);
    this.passage(way, player.s); this.placeCamera(player, course, dt); this.camera.getWorldDirection(this.dir);
    const h = Math.hypot(this.dir.x, this.dir.z) || 1, dx = this.dir.x / h, dz = this.dir.z / h; for (const f of this.place.ticks) f(this.t, dx, dz); grass.forEach((g, i) => g.tick(this.t, way ? this.verge(way, way.net.loops[i], player.s) : player.s));
    // Shadows follow the rider in whole texel steps, so their edges do not crawl.
    const R = this.q.range, tx = (2 * R) / this.q.shadow, cx = Math.round((player.x + dx * R * 0.6) / tx) * tx, cz = Math.round((player.z + dz * R * 0.6) / tx) * tx;
    this.sun.target.position.set(cx, player.pose.y, cz); this.sun.position.set(cx, player.pose.y, cz).addScaledVector(SUN, 200);
    clock.value = this.t % 600; this.rain.tick(this.t);
    this.settle(); this.renderer.info.reset(); if (this.quality !== "low" && water.mesh.visible) water.reflect(this.renderer, this.scene, this.camera); if (this.composer) this.composer.render(dt); else this.renderer.render(this.scene, this.camera);
    if (this.pace.tick(wall)) this.resize();
  }
  /** Works out where everything is, once per frame. Three.js would do so for each of the views drawn: mirror, shadows and picture. What never moves is left alone. */
  private settle() { for (const o of this.scene.children) if (o.visible && o.matrixWorldAutoUpdate) o.updateMatrixWorld(); }
  get stats() { const i = this.renderer.info.render; return { fps: Math.round(this.pace.fps), calls: i.calls, triangles: i.triangles, resolution: `${this.renderer.domElement.width}x${this.renderer.domElement.height}` }; }
}
