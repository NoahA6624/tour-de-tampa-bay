import { square, type Steps } from "./steps";
import * as THREE from "three";
import { courseInfo } from "../courses";
import { runOf, type Arm, type Loop, type Network, type Portal, type Street } from "../sim/network";
import { fit, sign } from "./furniture";
import type { Heights, SideRoad } from "./ground";
import type { Holes } from "./holes";
import { at, Shape } from "./instances";
import { geometry, roadMaterial, vergeMaterial } from "./road";
import type { Piece } from "./stream";
import { buildViaducts } from "./viaduct";

/** Lamps, joints and columns repeat every so many metres, counted from the end of the map, so two worlds can be swapped unseen. */
export const MODULE = { tunnel: 12, bridge: 40 };
/** How far tunnels and bridges carry on past the end of the map, for as long as the next place takes to load. */
export const BEYOND = 2600;
const WALK = 0.9, SPRING = 3, CROWN = 5.3, ROOF = CROWN + 0.6;

interface Frame { x: number; y: number; z: number; tx: number; tz: number }
function frame(q: Street, m: number): Frame {
  const e = q.n - 1, over = Math.max(0, m - e), i = Math.min(e, Math.max(0, Math.round(m))), a = Math.max(0, i - 2), b = Math.min(e, i + 2), tx = q.x[b] - q.x[a], tz = q.z[b] - q.z[a], l = Math.hypot(tx, tz) || 1;
  return { x: q.x[i] + (tx / l) * over, y: q.y[i], z: q.z[i] + (tz / l) * over, tx: tx / l, tz: tz / l };
}
/** A shape seen along the road, as [metres to the right, metres up], drawn out from one point to another. */
class Sweep {
  pos: number[] = []; at: number[] = []; col: number[] = []; idx: number[] = [];
  add(frames: Frame[], s: (i: number) => number, shape: (i: number) => [number, number, number?][], color?: (k: number) => [number, number, number]) {
    const base = this.pos.length / 3; let w = 0;
    frames.forEach((f, i) => { const line = shape(i); w = line.length; line.forEach(([u, y, part], k) => { this.pos.push(f.x - f.tz * u, f.y + y, f.z + f.tx * u); this.at.push(u, s(i), part ?? 0); this.col.push(...(color?.(k) ?? [0.5, 0.49, 0.46])); }); if (i) for (let k = 0; k + 1 < w; k++) { const a = base + (i - 1) * w + k, b = a + w; this.idx.push(a, a + 1, b, b, a + 1, b + 1); } });
    return this;
  }
  mesh(m: THREE.Material) { const o = new THREE.Mesh(geometry(this.pos, this.at, this.idx, this.col), m); o.receiveShadow = true; return o; }
}

/** The inside of a tunnel: asphalt, tiled walls and warm lamps. It is lit here, not by the sun. */
function tunnelMaterial(noise: THREE.Texture, hw: number, mouth: number) {
  const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false });
  m.onBeforeCompile = (s) => {
    s.uniforms.noiseMap = { value: noise }; s.uniforms.hw = { value: hw }; s.uniforms.mouth = { value: mouth };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 road; varying vec3 vRoad, vWorld; varying float vUp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRoad = road; vWorld = position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vRoad, vWorld; uniform sampler2D noiseMap; uniform float hw, mouth;").replace("#include <map_fragment>", `
  float s = vRoad.y, au = abs(vRoad.x), h = vRoad.z, gone = distance(vWorld, cameraPosition), lamp = abs(mod(s, 12.) - 6.), soft = 1.-smoothstep(20., 90., gone);
  vec2 np = h > .2 ? vec2(s, h) : vec2(s, au); vec4 n1 = texture2D(noiseMap, np*.9), n2 = texture2D(noiseMap, np*.11), n3 = texture2D(noiseMap, np*4.1); vec3 c;
  float fw = fwidth(au)+.004;
  if (h < .02) {                                       // road, with a double yellow line and white edges
    c = vec3(.075)*(.75+.35*n2.r+.35*n3.g*soft); c = mix(c, vec3(.55,.36,.05), (1.-smoothstep(.05,.05+fw,abs(au-.13)))*.9); c = mix(c, vec3(.6), (1.-smoothstep(.06,.06+fw,abs(au-hw+.35)))*.9);
  } else if (h < .2) c = vec3(.27,.265,.25)*(.8+.4*n1.r);
  else if (h < 2.7) {                                  // tiles, grubby near the ground, with a teal band
    vec2 t = vec2(s/.6, h/.3), e = fwidth(t)+.002, f = abs(fract(t)-.5); float joint = max(smoothstep(.5-.02-e.x,.5-.02,f.x), smoothstep(.5-.03-e.y,.5-.03,f.y))*soft;
    c = mix(vec3(.62,.63,.60), vec3(.03,.28,.31), step(2.1,h)*step(h,2.4))*(.86+.2*n2.r); c *= 1.-.35*joint; c *= mix(.6+.3*n1.r, 1., smoothstep(.2,1.3,h));
  } else c = vec3(.36,.355,.335)*(.75+.35*n2.b+.2*n1.g);
  // Each lamp throws a pool of light; the gaps between are never dark.
  float pool = exp(-lamp*lamp*.075); vec3 light = vec3(1.,.80,.55)*(.30+1.05*pool*(h > 2.7 ? .7 : 1.)) + vec3(.10,.11,.13);
  float in_ = s - mouth; light += vec3(1.15,1.2,1.25)*exp(-max(in_,0.)/7.);            // daylight reaches in a little way
  c *= light*1.25;
  if (h > 4.7 && lamp < .75 && au < 1.15 && au > .55) c = vec3(3.6,2.9,2.);
  diffuseColor.rgb = c;`);
  };
  m.customProgramCacheKey = () => "tunnel"; return m;
}
const GRASS: [number, number, number] = [0.14, 0.185, 0.065], WALL: [number, number, number] = [0.5, 0.49, 0.46];
const range = (a: number, b: number, step: number) => { const out: number[] = []; for (let m = a; m < b - 0.01; m += step) out.push(m); out.push(b); return out; };

function tunnel(p: Portal, hts: Heights, noise: THREE.Texture, g: { ground: THREE.Vector4[]; water: THREE.Vector4[] }): Piece[] {
  const q = p.street, hw = q.hw, e = q.n - 1, W = hw + WALK, pieces: Piece[] = [], land = (m: number) => { const f = frame(q, m); return hts.at(f.x, f.z); }, deep = (m: number) => land(m) - frame(q, m).y;
  let begin = 8; while (begin < p.mouth && deep(begin) < -0.12) begin++;
  let under = p.mouth; while (under < e && deep(under) < ROOF + 0.35) under++;
  const strip = (list: THREE.Vector4[], a: number, b: number, n: number) => { for (let k = 0; k < n; k++) { const f = frame(q, a + ((b - a) * k) / n), h = frame(q, a + ((b - a) * (k + 1)) / n); list.push(new THREE.Vector4(f.x, f.z, h.x, h.z)); } };
  strip(g.ground, begin, under, 5); strip(g.water, begin, p.mouth + 85, 6);
  const inside = tunnelMaterial(noise, hw, p.mouth - e), verge = vergeMaterial(), top = roadMaterial(noise, 0xa3a19c, { hw, len: 1e7, brick: Array.from({ length: 6 }, () => new THREE.Vector2(1, 0)), trail: Array.from({ length: 6 }, () => new THREE.Vector2(1, 0)) });
  const add = (a: number, b: number, make: () => THREE.Object3D) => { const f = frame(q, (a + b) / 2); pieces.push({ x: f.x, z: f.z, r: (b - a) / 2 + 12, link: true, make }); };
  // The road down to the mouth, between walls that hold back the ground.
  add(0, p.mouth, () => {
    const o = new THREE.Group(), road = new Sweep(), v = new Sweep(), ms = range(2, p.mouth + 0.5, 2), fs = ms.map((m) => frame(q, m)); road.add(fs, (i) => ms[i] + 500, () => [-hw, -hw / 2, 0, hw / 2, hw].map((u) => [u, 0.03 * (1 - (u / hw) ** 2) + 0.02, ms.length ? 1 : 0])); for (let i = 0; i < road.at.length; i += 3) road.at[i + 2] = road.at[i + 1] - 500 < 15 ? 0 : 1;
    o.add(road.mesh(top));
    const cut = range(begin, p.mouth, 2), cf = cut.map((m) => frame(q, m)), rise = cut.map((m, i) => Math.max(0.35, land(m) - cf[i].y + 0.25 + 0.65 * Math.min(1, (m - begin) / 14)));
    for (const k of [-1, 1]) { const flip = (l: [number, number][]) => (k > 0 ? l : l.reverse()).map(([u, y]) => [u * k, y] as [number, number]); v.add(cf, () => 0, (i) => flip([[hw, 0], [hw, 0.15], [W, 0.15], [W, rise[i]], [W + 0.32, rise[i]], [W + 0.32, rise[i] - 0.7]]), () => WALL); v.add(cf, () => 0, (i) => { const y = land(cut[i]) - cf[i].y; return flip([[W + 0.3, y + 0.12], [W + 1.6, y + 0.1], [W + 3.2, y - 0.5]]); }, () => GRASS); v.add(range(15, begin, 2).map((m) => frame(q, m)), () => 0, () => flip([[hw, 0], [hw + 0.02, 0.13], [hw + 0.26, 0.14], [hw + 0.28, 0.08], [hw + 2.4, -0.15]]), (n) => ((k > 0 ? n : 4 - n) > 2 ? GRASS : WALL)); }
    // The mouth: a wall with an arched opening, and the name of where it goes.
    const f = frame(q, p.mouth), hi = ROOF + 1.1, ang = Math.atan2(f.tx, f.tz), wide = W + 7.5, s = new THREE.Shape([new THREE.Vector2(-wide, -1), new THREE.Vector2(-wide, hi - 2.6), new THREE.Vector2(-W - 2, hi), new THREE.Vector2(W + 2, hi), new THREE.Vector2(wide, hi - 2.6), new THREE.Vector2(wide, -1)]); s.holes.push(new THREE.Path([...arch(W).map(([u, y]) => new THREE.Vector2(u, y)), new THREE.Vector2(W, -0.9), new THREE.Vector2(-W, -0.9)]));
    const face = new THREE.ExtrudeGeometry(s, { depth: 0.7, bevelEnabled: false }), wall = new THREE.Mesh(new Shape().add(face, 0xb7b1a3).build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })); wall.position.set(f.x, f.y, f.z); wall.rotation.y = ang; wall.castShadow = wall.receiveShadow = true; o.add(wall);
    const name = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 0.86), new THREE.MeshStandardMaterial({ map: board(p.sign.toUpperCase(), 1480, 172), roughness: 0.6 })); name.userData.own = true; name.position.set(0, CROWN + 0.95, -0.02); name.rotation.y = Math.PI; wall.add(name);
    const walls = v.mesh(verge); walls.castShadow = true; o.add(walls); return o;
  });
  // A grass bank over the roof until it is deep enough for the ground to close over it.
  add(p.mouth, under + 12, () => {
    const v = new Sweep(), ms = range(p.mouth + 0.6, under + 10, 3), fs = ms.map((m) => frame(q, m)), u = (i: number) => { const up = Math.max(-0.4, ROOF + 0.35 - deep(ms[i])), low = -frame(q, ms[i]).y + land(ms[i]) - 0.5, wide = W + 1 + Math.max(0, up) * 1.9; return { hi: low + 0.5 + up, low, wide, sh: W + 0.4 }; };
    v.add(fs, () => 0, (i) => { const { hi, low, wide, sh } = u(i); return [[-wide - 1.2, low], [-wide, low + 0.55], [-sh, hi], [0, hi + 0.25], [sh, hi], [wide, low + 0.55], [wide + 1.2, low]]; }, () => GRASS); const m = v.mesh(verge); m.castShadow = true; return m;
  });
  // The tunnel itself, on past the end of the map.
  const shell = arch(W); for (const [a, b] of chunks(p.mouth, e + BEYOND, 120)) add(a, b, () => {
    const v = new Sweep(), ms = range(a, b, a < e ? 2 : 6), fs = ms.map((m) => frame(q, m)); v.add(fs, (i) => ms[i] - e, () => [[-hw, 0.15, 0.1], ...[-hw, -hw / 2, 0, hw / 2, hw].map((x) => [x, 0, 0] as [number, number, number]), [hw, 0.15, 0.1], [W, 0.15, 0.1]]); v.add(fs, (i) => ms[i] - e, () => shell.map(([x, y]) => [x, y, Math.max(0.21, y)])); v.add(fs, (i) => ms[i] - e, () => [[-W, 0.15, 0.1], [-hw, 0.15, 0.1]]); const m = v.mesh(inside); m.receiveShadow = false; m.castShadow = true; return m;
  });
  return pieces;
}
/** The curve of the walls and roof, from the left foot over the top to the right one. */
function arch(W: number): [number, number][] { const out: [number, number][] = [[-W, 0.15], [-W, 2.7], [-W, SPRING]]; for (let k = 1; k < 14; k++) { const a = Math.PI * (1 - k / 14); out.push([Math.cos(a) * W, SPRING + Math.sin(a) * (CROWN - SPRING)]); } return [...out, [W, SPRING], [W, 2.7], [W, 0.15]]; }
const chunks = (a: number, b: number, size: number) => { const out: [number, number][] = []; for (let m = a; m < b; m += size) out.push([m, Math.min(b, m + size)]); return out; };
/** `under` is a second, smaller line. */
const board = (text: string, w: number, h: number, arrow = "", under = "") => sign(w, h, (c) => { c.fillStyle = "#0b5d3b"; c.fillRect(0, 0, w, h); c.strokeStyle = "#f2f4f0"; c.lineWidth = h * 0.035; c.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h - h * 0.1); c.fillStyle = "#f2f4f0"; const room = arrow ? h * 0.95 : 0; fit(c, text, "700 'Helvetica Neue', Arial, sans-serif", w - room - h * 0.5, h * (under ? 0.42 : 0.62)); const mid = (w + (arrow === "left" ? room : arrow ? -room : 0)) / 2; c.fillText(text, mid, h * (under ? 0.35 : 0.53)); if (under) { fit(c, under, "500 'Helvetica Neue', Arial, sans-serif", w - room - h * 0.5, h * 0.27); c.fillText(under, mid, h * 0.72); } if (arrow) { c.translate(arrow === "left" ? h * 0.62 : w - h * 0.62, h / 2); c.rotate(arrow === "left" ? -Math.PI / 2 : arrow === "right" ? Math.PI / 2 : 0); const a = h * 0.3; c.beginPath(); c.moveTo(0, -a); c.lineTo(a * 0.75, -a * 0.1); c.lineTo(a * 0.25, -a * 0.1); c.lineTo(a * 0.25, a); c.lineTo(-a * 0.25, a); c.lineTo(-a * 0.25, -a * 0.1); c.lineTo(-a * 0.75, -a * 0.1); c.closePath(); c.fill(); } });

function bridge(p: Portal, hts: Heights, noise: THREE.Texture): Piece[] {
  const q = p.street, hw = q.hw, e = q.n - 1, pieces: Piece[] = [], from = p.mouth - 14, verge = vergeMaterial(), none = () => Array.from({ length: 6 }, () => new THREE.Vector2(1, 0)), top = roadMaterial(noise, 0xa3a19c, { hw, len: 1e7, brick: none(), trail: none() });
  const add = (a: number, b: number, make: () => THREE.Object3D) => { const f = frame(q, (a + b) / 2); pieces.push({ x: f.x, z: f.z, r: (b - a) / 2 + 12, mirror: true, link: true, make }); };
  for (const [a, b] of chunks(2, e + BEYOND, 160)) add(a, b, () => {
    const o = new THREE.Group(), road = new Sweep(), ms = range(a, b, a < e ? 2 : 10), fs = ms.map((m) => frame(q, m));
    // Out on the water the surface repeats, the same in both directions, so that the change of world does not show.
    const s = (m: number) => (m < e - 260 ? m + 500 : 20 - Math.abs((((m - e) % 40) + 60) % 40 - 20) + 5e5), far = (m: number) => m > e - 262; road.add(fs, (i) => s(ms[i]), (i) => [-hw, -hw / 2, 0, hw / 2, hw].map((u) => [far(ms[i]) ? Math.abs(u) * (u === 0 ? 0 : 1) : u, 0.03 * (1 - (u / hw) ** 2) + 0.02, ms[i] < 16 ? 0 : 1]));
    for (let i = 0; i < ms.length; i++) if (far(ms[i])) [-hw, -hw / 2, 0, hw / 2, hw].forEach((u, k) => { const f = fs[i], n = i * 5 + k; road.pos[n * 3] = f.x - f.tz * u; road.pos[n * 3 + 2] = f.z + f.tx * u; });
    o.add(road.mesh(top));
    const v = new Sweep(), land = range(Math.max(15, a), Math.min(b, from), 2); if (land.length > 1 && land[1] > land[0]) for (const k of [-1, 1]) { const line = [[hw, 0], [hw + 0.02, 0.13], [hw + 0.26, 0.14], [hw + 0.28, 0.08], [hw + 2.6, -0.2]].map(([u, y]) => [u * k, y] as [number, number]); if (k < 0) line.reverse(); v.add(land.map((m) => frame(q, m)), () => 0, () => line, (n) => ((k > 0 ? n : 4 - n) > 2 ? GRASS : WALL)); } if (v.idx.length) o.add(v.mesh(verge)); return o;
  });
  const lamp = new Shape().add(new THREE.CylinderGeometry(0.08, 0.13, 8.4, 8), 0x9ea4a6, at(0, 4.2, 0)).add(new THREE.BoxGeometry(2.2, 0.09, 0.09), 0x9ea4a6, at(-1.05, 8.4, 0)).add(new THREE.BoxGeometry(0.8, 0.12, 0.32), 0xc6c9c8, at(-2.1, 8.42, 0)).build(), steel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.3 });
  // Columns and lamps stand every 40 m, counted from the end of the map.
  const first = from + ((((e - 20 - from) % 40) + 40) % 40), list = chunks(from, e + BEYOND, 200).map(([a, b]) => { const ms = range(a, b, a < e ? 10 : 20), posts: number[] = []; for (let m = first; m <= e + BEYOND; m += 40) if (m >= a && m < b) { ms.push(m); } ms.sort((x, y) => x - y); const own = ms.filter((m, i) => !i || m - ms[i - 1] > 0.5); own.forEach((m, i) => { const f = frame(q, m); if (Math.abs((((m - first) % 40) + 40) % 40) < 0.01 && f.y - Math.max(hts.at(f.x, f.z), -2) > 3) posts.push(i); }); return { w: hw * 2 + 1.6, p: own.flatMap((m) => { const f = frame(q, m); return [f.x, f.z, f.y]; }), posts }; });
  pieces.push(...buildViaducts(list, hts).map((q) => ({ ...q, link: true })));
  // On both sides, so that they are still there when the bridge is seen from the other course.
  for (const [a, b] of chunks(first, e + BEYOND, 200)) add(a, b, () => { const n = Math.floor((b - a - 0.01) / 40) + 1, o = new THREE.InstancedMesh(lamp.clone(), steel, n * 2); for (let i = 0; i < n * 2; i++) { const f = frame(q, a + (i >> 1) * 40), k = i % 2 ? -1 : 1, u = (hw + 0.65) * k; o.setMatrixAt(i, at(f.x - f.tz * u, f.y + 0.9, f.z + f.tx * u, 0, Math.atan2(f.tx, f.tz) + (k > 0 ? 0 : Math.PI), 0)); } o.castShadow = true; o.frustumCulled = false; return o; });
  return pieces;
}

/** Everything that turns a closed course into open roads: streets to ride, rounded corners, signs, tunnels and bridges. */
export function buildLinks(net: Network, hts: Heights, noise: THREE.Texture, open: Holes): Piece[] {
  const pieces: Piece[] = [], g = { ground: [] as THREE.Vector4[], water: [] as THREE.Vector4[] }, none = () => Array.from({ length: 6 }, () => new THREE.Vector2(1, 0));
  for (const p of net.portals) pieces.push(...(p.kind === "tunnel" ? tunnel(p, hts, noise, g) : bridge(p, hts, noise)));
  g.ground.forEach((v, k) => open.ground.value[k].copy(v)); g.water.forEach((v, k) => open.water.value[k].copy(v));
  // Streets, in squares of 300 m.
  const plain = roadMaterial(noise, 0x9a9791, null), verge = vergeMaterial(), marked = new Map<number, THREE.Material>(), tiles = new Map<string, Street[]>(), key = (x: number, z: number) => `${Math.floor(x / 300)},${Math.floor(z / 300)}`;
  const lined = (hw: number) => marked.get(hw) ?? marked.set(hw, roadMaterial(noise, 0xa3a19c, { hw, len: 1e7, brick: none(), trail: none() })).get(hw)!;
  for (const s of net.streets) if (!s.on.length && !s.portal) { const k = key(s.x[s.n >> 1], s.z[s.n >> 1]); (tiles.get(k) ?? tiles.set(k, []).get(k)!).push(s); }
  for (const list of tiles.values()) {
    let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const s of list) for (let i = 0; i < s.n; i += 8) { a = Math.min(a, s.x[i]); b = Math.max(b, s.x[i]); c = Math.min(c, s.z[i]); d = Math.max(d, s.z[i]); }
    pieces.push({ x: (a + b) / 2, z: (c + d) / 2, r: Math.hypot(b - a, d - c) / 2, make: () => {
      const o = new THREE.Group(), kinds = new Map<number, Sweep>(), v = new Sweep();
      for (const s of list) {
        const wide = s.hw >= 4.5 ? s.hw : 0, road = kinds.get(wide) ?? kinds.set(wide, new Sweep()).get(wide)!, ms = range(0, s.n - 1, 3), hw = s.hw, us = wide ? [-hw, -hw / 2, 0, hw / 2, hw] : [-hw, 0, hw];
        road.add(ms.map((m) => frame(s, m)), (i) => ms[i] + 100, (i) => us.map((u) => [u, 0.05 + 0.025 * (1 - (u / hw) ** 2), wide && ms[i] > 15 && ms[i] < s.n - 16 ? 1 : 0]));
        const trim = 15, km = range(trim, s.n - 1 - trim, 3).filter((m) => m >= trim); if (s.n > trim * 2 + 6) for (const k of [-1, 1]) { const line = [[hw, 0.02], [hw + 0.02, 0.15], [hw + 0.22, 0.15], [hw + 0.24, 0.09], [hw + 1.5, 0.06], [hw + 1.9, -0.25]].map(([u, y]) => [u * k, y] as [number, number]); if (k < 0) line.reverse(); v.add(km.map((m) => frame(s, m)), () => 0, () => line, (n) => ((k > 0 ? n : 5 - n) > 2 ? GRASS : WALL)); }
      }
      for (const [hw, road] of kinds) o.add(road.mesh(hw ? lined(hw) : plain)); if (v.idx.length) o.add(v.mesh(verge)); return o;
    } });
  }
  // Rounded corners where roads meet.
  const corners = new Map<string, number[]>(); net.arms.forEach((arms, n) => { if (arms.length > 2 || arms.some((a) => !a.street.on.length)) { const [x, z] = net.data.nodes[n], k = key(x, z); (corners.get(k) ?? corners.set(k, []).get(k)!).push(n); } });
  for (const [k, list] of corners) { const [i, j] = k.split(",").map(Number); pieces.push({ x: (i + 0.5) * 300, z: (j + 0.5) * 300, r: 230, make: () => { const pos: number[] = [], road: number[] = [], idx: number[] = []; for (const n of list) corner(net.arms[n], net.data.nodes[n], pos, road, idx); if (!idx.length) return null; const m = new THREE.Mesh(geometry(pos, road, idx), plain); m.receiveShadow = true; return m; } }); }
  // Green signs before the turn, facing the traffic.
  const steel = new THREE.MeshStandardMaterial({ color: 0x9ea4a6, roughness: 0.5, metalness: 0.5 });
  const post = (node: number, way: Arm, text: string, under = "", skip = (_: Street) => false) => { for (const arm of net.arms[node]) {
    const s = arm.street; if (s === way.street || s.n < 50 || skip(s)) continue; const f = frame(s, arm.out ? 34 : s.n - 35), dir = arm.out ? -1 : 1, tx = f.tx * dir, tz = f.tz * dir, angle = (a: Arm) => Math.atan2(tx * a.tz - tz * a.tx, tx * a.tx + tz * a.tz), turn = angle(way), /** The gentlest way is ahead, as in the turn chooser. */ first = net.arms[node].every((a) => a === arm || Math.abs(angle(a)) >= Math.abs(turn)), arrow = first && Math.abs(turn) < 0.62 ? "ahead" : turn < 0 ? "left" : "right", key = `${node},${s.id},${arm.out}`, up = posted.get(key) ?? 0, h = under ? 1.02 : 0.72; posted.set(key, up + h + 0.06);
    pieces.push({ x: f.x, z: f.z, r: 5, own: true, make: () => { const o = new THREE.Group(), w = Math.max(1.3 + text.length * 0.17, 1.3 + under.length * 0.11), top = 2.14 + up + h, frame = new Shape().add(new THREE.BoxGeometry(w, h, 0.04), 0xffffff, at(0, top - h / 2, 0)); for (const x of [-w * 0.32, w * 0.32]) frame.add(new THREE.CylinderGeometry(0.03, 0.03, top, 6), 0xffffff, at(x, top / 2, 0.05));
      const back = new THREE.Mesh(frame.build(), steel), face = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateY(Math.PI), new THREE.MeshStandardMaterial({ map: board(text, Math.round(w * 300), h * 300, arrow, under), roughness: 0.5 })); back.castShadow = true; face.receiveShadow = true; face.position.set(0, top - h / 2, -0.025); o.add(back, face); const u = s.hw + 1.1 + w / 2; o.position.set(f.x - tz * u, Math.max(f.y, hts.at(f.x, f.z)), f.z + tx * u); o.rotation.y = Math.atan2(tx, tz); return o; } });
  } }, posted = new Map<string, number>();
  for (const p of net.portals) post(p.street.a, net.arms[p.street.a].find((a) => a.street === p.street)!, p.sign);
  // Where two courses part, each way out says whose it is, unless the road there belongs to that course alone.
  if (net.loops.length > 1) net.arms.forEach((arms, node) => { for (const way of arms) { const { on, n } = way.street; if (on.length === 1) post(node, way, net.nameOf(way.street, way.out ? 25 : n - 25), courseInfo(on[0].loop.id)?.title, (s) => !s.on.length || (s.on.length === 1 && s.on[0].loop === on[0].loop)); } });
  return pieces;
}
/** Fills the pointed corners between neighbouring roads with a curve a car could follow. */
function corner(arms: Arm[], [x, z, y]: [number, number, number], pos: number[], road: number[], idx: number[]) {
  const list = arms.map((a) => ({ a, t: Math.atan2(a.tz, a.tx) })).sort((p, q) => p.t - q.t); if (list.length < 2) return;
  list.forEach((p, i) => {
    const q = list[(i + 1) % list.length]; let open = q.t - p.t; if (open <= 0) open += Math.PI * 2; if (open > 2.6 || open < 0.35) return;
    const h1 = p.a.street.hw, h2 = q.a.street.hw, R = 6, half = open / 2, T = Math.min(14, R / Math.tan(half)), r = T * Math.tan(half), [ax, az, bx, bz] = [p.a.tx, p.a.tz, q.a.tx, q.a.tz], sin = Math.sin(open), a = (h2 + h1 * Math.cos(open)) / sin, cx = x + ax * a - az * h1, cz = z + az * a + ax * h1;
    const mx = Math.cos(p.t + half), mz = Math.sin(p.t + half), D = r / Math.sin(half), ox = cx + mx * D, oz = cz + mz * D, base = pos.length / 3, put = (u: number, v: number) => { pos.push(u, y + 0.045, v); road.push(u - x, v - z, 0); };
    put(cx - mx * 1.5, cz - mz * 1.5); const N = 8, s0 = Math.atan2(cz + az * T - oz, cx + ax * T - ox), s1 = Math.atan2(cz + bz * T - oz, cx + bx * T - ox); let turn = s1 - s0; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); for (let k = 0; k <= N; k++) { const s = s0 + (turn * k) / N; put(ox + Math.cos(s) * r, oz + Math.sin(s) * r); if (k) idx.push(base, ...(turn < 0 ? [base + k, base + k + 1] : [base + k + 1, base + k])); }
  });
}

/** The map's streets without those that are drawn as rideable ones. */
export function* spareRoads(roads: SideRoad[], net: Network): Steps<SideRoad[]> {
  const cell = 8, seen = new Set<number>(), near = (x: number, z: number) => square(Math.floor(x / cell), Math.floor(z / cell)), clear = keepClear(net), cut: SideRoad[] = [];
  for (const s of net.streets) if (!s.on.length) { for (let i = 0; i < s.n; i += 2) for (const [a, b] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) seen.add(near(s.x[i] + a, s.z[i] + b)); yield; }
  for (const r of roads) {
    let p: number[] = []; const end = () => { if (p.length > 3) cut.push({ ...r, p }); p = []; };
    for (let i = 0; i < r.p.length; i += 3) if (clear(r.p[i], r.p[i + 1], r.w / 2)) end(); else p.push(r.p[i], r.p[i + 1], r.p[i + 2]); end(); yield;
  }
  return cut.filter((r) => { let on = 0; const n = r.p.length / 3; for (let i = 0; i < n; i++) if (seen.has(near(r.p[i * 3], r.p[i * 3 + 1]))) on++; return on < n * 0.85; });
}
/** Says whether a spot is on the asphalt around a junction, where no grass should grow. */
export function junctions(net: Network): (x: number, z: number) => boolean {
  const list = net.data.nodes.flatMap(([x, z], n) => (net.arms[n].length > 2 ? [{ x, z, arms: net.arms[n].map((a) => ({ hw: a.street.hw + 0.4, p: range(0, Math.min(60, a.street.n - 1), 2).map((m) => frame(a.street, a.out ? m : a.street.n - 1 - m)) })) }] : []));
  return (x, z) => list.some((q) => { const far = Math.hypot(q.x - x, q.z - z); return far < 16 || (far < 62 && q.arms.some(({ hw, p }) => p.some((f) => Math.hypot(f.x - x, f.z - z) < hw))); });
}
/** The other roads that can be ridden as openings in the kerb of a course, wide enough for the rounded corners. */
export const openings = (net: Network, loop: Loop): SideRoad[] => net.streets.filter((s) => !runOf(s, loop)).map((s) => ({ w: s.hw * 2 + 9, c: "", p: Array.from({ length: Math.ceil(s.n / 3) }, (_, i) => [s.x[i * 3], s.z[i * 3], s.y[i * 3]]).flat() }));
/** Says whether a spot is on, or too close to, a road to another place: nothing may grow or stand there. With `all` the street that joins one to its course counts too. */
export function keepClear(net: Network, all = false): (x: number, z: number, more?: number) => boolean {
  const cell = 24, grid = new Map<number, [number, number, number][]>(); for (const p of net.portals) { const q = p.street; for (let m = 6; m < q.n; m += 3) { const wide = p.kind === "bridge" ? q.hw + 2.5 : q.hw + (m > p.mouth - 10 && m < p.mouth + 90 ? 11 : 3); if (p.kind === "tunnel" && m > p.mouth + 95) break; const k = square(Math.floor(q.x[m] / cell), Math.floor(q.z[m] / cell)); (grid.get(k) ?? grid.set(k, []).get(k)!).push([q.x[m], q.z[m], wide]); } }
  if (all) for (const q of net.streets) if (!q.on.length && !q.portal) for (let m = 0; m < q.n; m += 2) { const k = square(Math.floor(q.x[m] / cell), Math.floor(q.z[m] / cell)); (grid.get(k) ?? grid.set(k, []).get(k)!).push([q.x[m], q.z[m], q.hw + 0.5]); }
  return (x, z, more = 0) => { if (!grid.size) return false; const a = Math.floor(x / cell), b = Math.floor(z / cell); for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) for (const [u, v, w] of grid.get(square(i, j)) ?? []) if (Math.hypot(u - x, v - z) < w + more) return true; return false; };
}
