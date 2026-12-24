import * as THREE from "three";
import { BIKES, bikeById } from "../src/sim/bikes";
import { makeRider } from "../src/sim/ride";
import { bikeShape, BIKE_SPECS } from "../src/world/bikes";
import { BUDGET, palette } from "../src/world/bikes/build";
import { CRANK } from "../src/world/bikes/parts";
import { paintwork, repaint } from "../src/world/bikes/skin";
import { Cyclist } from "../src/world/cyclist";
import { SHADOW_LAYER } from "../src/world/detail";
import { kitById, TEAM_KITS } from "../src/world/kits";
import { noiseTexture } from "../src/world/noise";
import { loadRiders } from "../src/world/rider";
import { buildSky, lightFor, SUN } from "../src/world/sky";
import { contrast } from "../src/world/teams";
import type { Weather } from "../src/sim/weather";

/**
 * Bike viewer for modelling. Only for development: open /tools/bikes.html on the development server. It is not part of the game that gets built.
 * Address: ?id=tarmac-sl9&view=side&level=0&rider=0&team=stpete&plain=1. Drag to turn, wheel to zoom.
 */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Camera and the point it looks at, and the lens. The side view is taken from far away, like a catalogue photo. */
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3, number]> = {
  side: [V(-9, 0.62, 0.09), V(0, 0.49, 0.09), 9.6], left: [V(9, 0.62, 0.09), V(0, 0.49, 0.09), 9.6], front: [V(-0.35, 0.95, 5), V(0, 0.5, 0), 16], rear: [V(0.3, 0.95, -5), V(0, 0.5, 0), 16],
  quarter: [V(-2.6, 1.05, 2.9), V(0, 0.48, 0.1), 25], back: [V(-2.4, 1.05, -2.8), V(0, 0.48, 0.02), 25], top: [V(-0.6, 3.6, 0.1), V(0, 0.5, 0.1), 25],
  head: [V(-0.75, 0.95, 1.35), V(0, 0.77, 0.45), 30], fork: [V(-0.6, 0.6, 1.5), V(0, 0.5, 0.52), 28], seat: [V(-0.9, 0.85, -0.9), V(0, 0.72, -0.12), 34], drive: [V(-1.05, 0.42, -0.25), V(0, 0.3, -0.18), 34], cockpit: [V(-0.7, 1.4, 0.0), V(0, 0.93, 0.55), 32], stays: [V(-0.9, 0.9, -1.2), V(0, 0.48, -0.25), 30],
  bar: [V(-0.35, 0.95, 1.1), V(0, 0.88, 0.49), 22], barback: [V(-0.2, 1.2, 0.0), V(0, 0.88, 0.46), 22], crown: [V(-0.55, 0.75, 0.95), V(0, 0.68, 0.44), 26],
  wheel: [V(-1.5, 0.4, 0.75), V(0, 0.335, 0.585), 30], disc: [V(-2.2, 0.38, -0.5), V(0, 0.335, -0.405), 22], discleft: [V(2.2, 0.38, -0.5), V(0, 0.335, -0.405), 22], hands: [V(-1.1, 1.25, 1.2), V(0, 0.95, 0.5), 34], eyes: [V(0, 1.46, 0.15), V(0, 0.85, 0.9), 65],
};
const q = new URLSearchParams(location.search), get = (k: string, d: string) => q.get(k) ?? d, canvas = document.querySelector("canvas")!, bar = document.getElementById("bar")!; if (q.has("plain")) document.body.className = "plain";
const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); r.shadowMap.enabled = true; r.toneMapping = THREE.ACESFilmicToneMapping; r.setPixelRatio(devicePixelRatio);
const light = lightFor({ sunHeight: 46, sunFrom: Number(get("sun", "235")), clouds: 0.25, rain: 0, visibilityM: 30000, windFrom: 0 } as Weather), scene = new THREE.Scene(), sky = buildSky(r, light), cam = new THREE.PerspectiveCamera(25, 1, 0.05, 200), sun = new THREE.DirectionalLight(light.sun, light.power); r.toneMappingExposure = light.exposure;
scene.add(sky.background); scene.environment = sky.environment; scene.environmentIntensity = light.ambient;
sun.position.copy(SUN).multiplyScalar(6); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -1.4, right: 1.4, top: 1.6, bottom: -1.2, near: 1, far: 12 }); sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.004; scene.add(sun);
const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#8d8f8e", roughness: 0.95 })); floor.receiveShadow = true; scene.add(floor);

await loadRiders(); const noise = noiseTexture(); let model = new THREE.Group();
const state = { id: get("id", "tarmac-sl9"), view: get("view", "side"), level: get("level", "0"), rider: get("rider", "0"), team: get("team", "") };
function show() {
  scene.remove(model); model = new THREE.Group(); const t0 = performance.now(), b = bikeById(state.id), made = bikeShape(b.id), ms = performance.now() - t0, level = Number(state.level), frame = state.team && kitById(state.team).base, look = frame ? { ...b, id: `${b.id}/${state.team}`, shape: b.id, frame, accent: contrast(state.team, frame) } : b;
  if (state.rider !== "0") {
    // rider: 1 sitting, 2 low, 3 standing, 4 in the drops.
    const me = makeRider(0, "", { massKg: 72, heightM: 1.8 }, b.id), c = new Cyclist(me, kitById(state.team || "stpete"), 1, noise, look, undefined, undefined, true), o = c as unknown as Record<string, number> & { pose(a: number, dt: number): void }; Object.assign(o, { low: state.rider === "2" ? 1 : 0, stand: state.rider === "3" ? 1 : 0, drops: state.rider === "4" ? 1 : 0 }); o.pose(Number(get("angle", "1.9")), 0);
    const bits = (c as unknown as { bits: { mesh: THREE.Mesh; levels: (THREE.BufferGeometry | null)[] }[] }).bits; for (const p of bits) { const g = p.levels[level]; p.mesh.visible = !!g; if (g) p.mesh.geometry = g; } c.firstPerson = state.view === "eyes"; model = c.group as THREE.Group; model.scale.setScalar(1); sun.shadow.camera.layers.enable(SHADOW_LAYER);
  } else {
    const P = palette(look), coat = paintwork(made.sheet.picture(P, 2048)), put = (g: THREE.BufferGeometry, x: number, y: number, z: number) => { const m = new THREE.Mesh(repaint(g, P), coat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; model.add(m); return m; }, a = 1.9;
    put(made.bike[level], 0, 0, 0); put(made.front[level], 0, 0.335, made.axles.front); put(made.rear[level], 0, 0.335, made.axles.rear); put(made.crank[level], 0, 0.27, 0).rotation.x = a; if (level < 2) for (const s of [1, -1]) put(made.pedal[level], s * 0.11, 0.27 - s * Math.cos(a) * CRANK, -s * Math.sin(a) * CRANK);
  }
  scene.add(model); aim();
  const n = (g: THREE.BufferGeometry) => g.index!.count / 3, over = (k: "bike" | "front" | "rear" | "crank", most: number) => (made.raw[k][level] > most ? ` (made ${made.raw[k][level]}, cut to fit ${most})` : ""), text = `bike ${n(made.bike[level])}${over("bike", BUDGET.bike[level])} · wheels ${n(made.front[level])}${over("front", BUDGET.wheel[level])} + ${n(made.rear[level])}${over("rear", BUDGET.wheel[level])} · crank ${n(made.crank[level])}${over("crank", BUDGET.crank[level])} triangles · built in ${ms.toFixed(0)} ms${BIKE_SPECS[b.id].chart.source === "starter" ? " · STARTER" : ""}`;
  document.getElementById("note")!.textContent = text; Object.assign(window, { ready: true, note: text });
}
let at = V(0, 0, 0), orbit = new THREE.Spherical();
function aim() { const [p, t, fov] = VIEWS[state.view] ?? VIEWS.side; at = t.clone(); orbit.setFromVector3(p.clone().sub(t)); cam.fov = fov; draw(); }
function draw() { const w = innerWidth, h = innerHeight; r.setSize(w, h); cam.aspect = w / h; cam.position.setFromSpherical(orbit).add(at); cam.lookAt(at); cam.updateProjectionMatrix(); r.render(scene, cam); }
const pick = (k: keyof typeof state, options: [string, string][]) => { const s = document.createElement("select"); for (const [v, t] of options) s.add(new Option(t, v, false, v === state[k])); s.onchange = () => { state[k] = s.value; for (const [a, b] of Object.entries(state)) q.set(a, b); history.replaceState(null, "", `${location.pathname}?${q}`); if (k === "view") aim(); else show(); }; bar.append(s); };
pick("id", BIKES.map((b) => [b.id, `${b.brand} ${b.model}`])); pick("view", Object.keys(VIEWS).map((v) => [v, v])); pick("level", [["0", "Close"], ["1", "Middle"], ["2", "Far"]]); pick("rider", [["0", "No rider"], ["1", "Rider"], ["2", "Rider, low"], ["3", "Rider, standing"], ["4", "Rider, in the drops"]]); pick("team", [["", "Catalogue colors"], ...TEAM_KITS.map((k): [string, string] => [k.id, k.name])]);
const note = document.createElement("span"); note.id = "note"; bar.append(note);
let drag: [number, number] | null = null; canvas.onpointerdown = (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); }; canvas.onpointerup = () => (drag = null);
canvas.onpointermove = (e) => { if (!drag) return; orbit.theta -= (e.clientX - drag[0]) * 0.006; orbit.phi = Math.min(1.7, Math.max(0.05, orbit.phi - (e.clientY - drag[1]) * 0.006)); drag = [e.clientX, e.clientY]; draw(); }; canvas.addEventListener("wheel", (e) => { e.preventDefault(); orbit.radius *= Math.exp(e.deltaY * 0.001); draw(); }, { passive: false }); addEventListener("resize", draw);
Object.assign(window, { set: (o: Partial<typeof state>) => { Object.assign(state, o); show(); } }); show();
export {};
