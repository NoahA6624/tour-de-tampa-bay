import { keep } from "./steps";
import * as THREE from "three";
import type { Course } from "../sim/course";
import { rng } from "../sim/profiles";
import type { Heights } from "./ground";
import { spectator } from "./human";
import { simplify } from "./detail";
import { at, Scatter, Shape, type Spot, refresh } from "./instances";
import { MEDIAN, MOUTH } from "./road";
import type { Light } from "./signs";
import { drawBoard, sponsorsFor } from "./sponsors";
import { buildViaducts, type Viaduct } from "./viaduct";
import type { Piece } from "./stream";
import { fitFont } from "./fit";

const INK = "#062b33";
export const HEAD = "italic 900 'Arial Narrow', 'Helvetica Neue', Arial, sans-serif";

export function fit(g: CanvasRenderingContext2D, text: string, font: string, max: number, px: number) {
  const f = (s: number) => { const m = /^(italic )?(\d+) (.*)$/.exec(font)!; return `${m[1] ?? ""}${m[2]} ${s}px ${m[3]}`; };
  fitFont(g, [text], f, px, max, 10);
}
function boards(where?: string): THREE.CanvasTexture {
  const c = document.createElement("canvas"), W = 1024, H = 352; c.width = W; c.height = H * sponsorsFor(where).length;
  const g = c.getContext("2d")!;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  sponsorsFor(where).forEach((s, i) => drawBoard(g, s, 0, i * H, W, H, () => { t.needsUpdate = true; }));
  return t;
}
export function sign(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d")!; g.textAlign = "center"; g.textBaseline = "middle"; draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** Bay-wave stripe used on every piece of race branding. */
function wave(g: CanvasRenderingContext2D, w: number, h: number, y: number, col: string) {
  g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin((x / h) * 2.2) * h * 0.06); g.lineTo(w, h); g.fill();
}

/**
 * Where every barrier stands: along both edges wherever the zones ask for one. Where the course runs beside itself, the
 * two directions share a single row, marked `shared` so it can carry boards on both faces.
 */
export function barrierSpots(course: Course, zones: Zones): (Spot & { shared?: boolean })[] {
  const { d, n } = course, LEN = 2.5, ROWS = sponsorsFor(d.city).length, spots: (Spot & { shared?: boolean })[] = [], placed = new Map<string, { q: number; spot: Spot & { shared?: boolean } }[]>(), CELL = 5;
  for (const k of [0, 1] as const) {
    const side = k ? 1 : -1; let run = 0;
    // Walk along the edge itself, so each barrier starts exactly where the last one ended, in corners too.
    const edge = (q: number) => { const p = course.pose(q), o = side * (d.roadHalfWidth - 0.12); return [p.x - p.tz * o, p.y, p.z + p.tx * o]; };
    let from = edge(0);
    for (let q = 0.2; q < d.length; q += 0.2) {
      const to = edge(q), dx = to[0] - from[0], dz = to[2] - from[2]; if (dx * dx + dz * dz < LEN * LEN) continue;
      const x = (from[0] + to[0]) / 2, y = (from[1] + to[1]) / 2, z = (from[2] + to[2]) / 2, rot = Math.atan2(-dz, dx) + (k ? Math.PI : 0); from = to;
      if (!zones.barrier[k][Math.floor((q - LEN / 2) / d.step + n) % n]) continue;
      const a = Math.floor(x / CELL), b = Math.floor(z / CELL); let twin = false;
      for (let u = a - 1; u <= a + 1; u++) for (let v = b - 1; v <= b + 1; v++) for (const o of placed.get(`${u},${v}`) ?? []) {
        const along = Math.abs(o.q - q); if (Math.min(along, d.length - along) > 40 && Math.hypot(o.spot.x - x, o.spot.z - z) < 4.5 && Math.abs(Math.cos(o.spot.rot - rot)) > 0.85) { twin = true; o.spot.shared = true; }
      }
      if (twin) continue;
      const spot = { x, y, z, rot, sx: 1, sy: 1, seed: 0, frame: Math.floor(run++ / 4) % ROWS }, key = `${a},${b}`; spots.push(spot); (placed.get(key) ?? placed.set(key, []).get(key)!).push({ q, spot });
    }
  }
  return spots;
}
export interface Zones { barrier: [Uint8Array, Uint8Array]; crowd: [Float32Array, Float32Array] }

/** Where fences and people go: finish, sprint, climb and corners are packed, side streets are closed off, the rest is relaxed. */
export function planZones(course: Course, gaps: [Uint8Array, Uint8Array], race: boolean, open = false): Zones {
  const { n, d } = course, st = d.step, barrier: Zones["barrier"] = [new Uint8Array(n), new Uint8Array(n)], crowd: Zones["crowd"] = [new Float32Array(n), new Float32Array(n)];
  const add = (from: number, to: number, fence: boolean, density: number, side = 0) => { for (let s = from; s <= to; s += st) { const i = Math.floor(course.wrap(s) / st); for (const k of [0, 1]) if (!side || k === (side > 0 ? 1 : 0)) { if (fence) barrier[k][i] = 1; crowd[k][i] = Math.max(crowd[k][i], density); } } };
  // On an open road there are only a few people out walking.
  if (open) { add(0, d.length, false, d.rural ? 0.001 : 0.012); for (const k of [0, 1] as const) for (let i = 0; i < n; i++) if (gaps[k][i] || (d.bridges ?? []).some(([a, b]) => i >= a && i <= b)) crowd[k][i] = 0; return { barrier, crowd }; }
  add(0, d.length, false, 0.035);
  // A downtown circuit is fenced all the way round.
  if (d.criterium) add(0, d.length, true, 0.45);
  add(-420, 160, true, 1.1); add(-120, 40, true, 2);
  for (const km of race ? d.timeChecks : d.segments.map((s) => s.atKm)) add(km * 1000 - 170, km * 1000 + 40, true, 0.8);
  // People line the whole of a climb, thickest near the top.
  if (!race) for (const s of d.segments) if (s.type === "kom") { add(s.atKm * 1000 - s.lengthM, s.atKm * 1000, false, d.rural ? 0.16 : 0.035); add(s.atKm * 1000 - 330, s.atKm * 1000 + 40, false, 0.9); }
  for (let i = 0; i < n; i++) if (Math.abs(d.curv[i]) > 0.025) add(i * st - 45, i * st + 40, true, 0.55);
  for (const k of [0, 1] as const) for (let i = 0; i < n; i++) { const g = gaps[k][i]; if (g === MOUTH && d.rural) continue; if (g === MOUTH) { barrier[k][i] = 1; crowd[k][i] = Math.max(crowd[k][i], 0.3); } else if (g) { barrier[k][i] = g === MEDIAN && k === 0 ? 1 : 0; crowd[k][i] = 0; } }
  // Nobody stands on the water beside a bridge; the railing does the fencing there.
  for (const [a, b] of d.bridges ?? []) for (let i = a; i <= b; i++) for (const k of [0, 1] as const) { crowd[k][i] = 0; barrier[k][i] = 0; }
  return { barrier, crowd };
}

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);

const FAN_TONES = /* glsl */ `
vec3 hairTone(float t) { return t < .28 ? vec3(.012,.009,.007) : t < .52 ? vec3(.045,.022,.011) : t < .7 ? vec3(.11,.055,.025) : t < .84 ? vec3(.36,.22,.09) : vec3(.3,.29,.27); }
vec3 clothTone(float t) { return t < .2 ? vec3(.02,.05,.13) : t < .4 ? vec3(.62,.62,.6) : t < .55 ? vec3(.5,.03,.03) : t < .7 ? vec3(.02,.2,.22) : t < .85 ? vec3(.03,.03,.035) : vec3(.75,.42,.03); }`;
/** Paints hair, faces and shirts onto the near spectators, each a little different. It costs no extra shapes. Heights are metres above the ground. */
const FAN_PAINT = /* glsl */ `
if (vWho.y > 2.5) {
  vec3 p = vBody; float kind = floor(vWho.y - 2.5), seed = vWho.z, h1 = fract(seed*13.7), h2 = fract(seed*29.3), h3 = fract(seed*53.1), far = smoothstep(9., 26., length(vViewPosition)); bool arm = vWho.x > 1.; vec3 skin = vec3(.527,.254,.138)*(.42+1.*fract(seed*7.3)), c = diffuseColor.rgb;
  if (!arm && (p.y > 1.5 || (kind > .5 && kind < 1.5 && p.z < -.03 && p.y > 1.47))) {
    bool cap = kind < .5, lady = kind > .5 && kind < 1.5; float age = kind > 1.5 ? .25 : 0., front = smoothstep(-.03, .06, p.z), line = mix(1.575, 1.722 + .006*sin(p.x*70.), front); c = skin;
    vec3 hair = hairTone(fract(h2 + age)), strands = hair*(.72 + .5*(.5+.5*sin(atan(p.x, p.z+.02)*70. + 3.*sin(p.y*55.)))*(1.-far));
    float on = max(smoothstep(-.004, .004, p.y - line), lady ? 1.-smoothstep(-.022, -.012, p.z) : 0.); c = mix(c, strands, on);
    if (cap) { float edge = smoothstep(1.694, 1.699, p.y); vec3 cloth = clothTone(h1); cloth *= .86 + .14*smoothstep(.0, .004, abs(p.x)); c = mix(c, p.z > .095 ? cloth*.8 : cloth, edge); }
    if (p.z > .03 && p.y < 1.70) {
      vec2 q = vec2(abs(p.x), p.y); float soft = .0012 + .004*far;
      c *= 1. - .3*(1.-smoothstep(.004, .02, length((q-vec2(.031,1.667))*vec2(.7,1.2))));                              // eye sockets
      c = mix(c, c*vec3(1.12,.86,.84), .6*(1.-smoothstep(.008, .026, length(q-vec2(.043,1.63)))));                       // cheeks
      if (!lady && h3 > .62) c = mix(c, hair, .55*(1.-smoothstep(1.606, 1.622, p.y + .25*max(0., .03-q.x))));                 // beard
      float brow = 1.-smoothstep(.0022, .0022+soft, abs(p.y - 1.6885 + .12*abs(q.x-.03))); c = mix(c, hair*.8, brow*step(.014,q.x)*step(q.x,.047)*.85);
      vec2 e = (q-vec2(.031,1.668))/vec2(.0125,.0058); float eye = 1.-smoothstep(.85, 1.15, length(e)); c = mix(c, vec3(.62,.6,.57), eye); c = mix(c, vec3(.03,.018,.012), eye*(1.-smoothstep(.0042, .0042+soft, length(q-vec2(.031,1.6685))))); c = mix(c, c*.25, (1.-smoothstep(.0, .0025, abs(p.y-1.6735)))*step(.018,q.x)*step(q.x,.045));
      float grin = seed > .45 ? .0052 : .0018, my = p.y - 1.597 - 4.5*q.x*q.x; c = mix(c, skin*vec3(.95,.5,.48), 1.-smoothstep(grin+.003, grin+.0055, abs(my) + max(0., q.x-.021))); c = mix(c, seed > .45 ? vec3(.68,.66,.62) : skin*.25, 1.-smoothstep(grin*.7, grin*.7+soft, abs(my) + max(0., q.x-.019)));
      c *= 1. - .45*(1.-smoothstep(.002, .005, length(q-vec2(.0075,1.6115))));                                          // nostrils
      if (h2 > .5) { float lens = 1.-smoothstep(.9, 1.05, length((q-vec2(.031,1.667))/vec2(.0245,.0145))), bar = step(abs(p.y-1.674), .0028); c = mix(c, vec3(.012,.013,.016)*(1.+3.*smoothstep(1.66,1.68,p.y)), max(lens, bar)); }
    } else if (h2 > .5 && p.z > -.03 && abs(p.y-1.674) < .003 && p.y < line) c = vec3(.012);
  } else if (arm ? p.y > 1.2 : p.y > .96) {
    vec3 with = clothTone(h3); float pick = fract(h1*7.); if (distance(with, c) < .25) with = vec3(.7) - .6*step(.35, dot(c, vec3(.33)));
    if (pick < .2) c = mix(c, with, smoothstep(.45, .55, fract(p.y*11.))); else if (pick < .36) c = mix(c, with, smoothstep(1.275, 1.28, p.y)); else if (pick < .5) c = mix(c, with, step(abs(p.y-1.2), .035)*(arm ? 0. : 1.));
    else if (pick < .72 && !arm && p.z > .02) { vec2 q = vec2(p.x, p.y-1.285); float mark = step(length(q), .052) - step(length(q), .04) + step(abs(q.y+q.x*.4), .008)*step(length(q), .04) + step(abs(q.y+.075), .009)*step(abs(q.x), .06); c = mix(c, with, clamp(mark, 0., 1.)); }
    if (arm) c = mix(c, c*.72, step(p.y, 1.216)); else { float neck = length(p.xz - vec2(0., .01)); c = mix(c, c*.7, step(1.445, p.y)*step(neck, .085)); if (p.y > 1.462 && neck < .07) c = skin; }
    c *= 1. - .16*(1.-far)*(.5+.5*sin(p.y*46. + p.x*31. + 2.*sin(p.x*23.+seed*40.)))*(1.-smoothstep(1.05, 1.34, p.y));
  } else if (!arm && p.y > .52 && p.y <= .96) { c = mix(c, clothTone(fract(h1*3.3))*.8+.02, step(.4, h3)); c *= 1. - .25*step(abs(p.z), .004)*(1.-far); c *= .9 + .1*sin(p.y*60.+p.x*40.); }
  else if (!arm && p.y < .16 && p.y > .1) c = mix(c, vec3(.7), step(.5, h1));
  diffuseColor.rgb = c;
}`;

function person(detail: boolean): THREE.BufferGeometry {
  // White parts take the shirt colour from the instance; everything else is baked darker or skin.
  const s = new Shape(), sg = detail ? 8 : 5, cyl = (a: number, b: number, h: number) => new THREE.CylinderGeometry(a, b, h, sg, 1);
  // Arms are tagged through their texture coordinates so the shader can swing them from the shoulder.
  const arm = (a: number, b: number, h: number) => { const q = cyl(a, b, h), u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, 2); return q; };
  s.add(cyl(0.17, 0.2, 0.56), 0xffffff, at(0, 1.15, 0, 0, 0, 0, 1.15, 1, 0.72));
  s.add(cyl(0.2, 0.15, 0.32), 0x2b3140, at(0, 0.76, 0, 0, 0, 0, 1, 1, 0.8));
  s.add(new THREE.SphereGeometry(0.115, sg, detail ? 8 : 4), 0xc08a68, at(0, 1.61, 0, 0, 0, 0, 1, 1.15, 1));
  if (detail) {
    s.add(new THREE.SphereGeometry(0.122, 8, 5, 0, 7, 0, 1.6), 0x2a1d15, at(0, 1.64, -0.01));
    for (const k of [-1, 1]) {
      s.add(cyl(0.065, 0.05, 0.66), 0xc08a68, at(k * 0.09, 0.33, 0)); s.add(new THREE.BoxGeometry(0.09, 0.07, 0.24), 0xd8d8d8, at(k * 0.09, 0.035, 0.05));
      s.add(arm(0.058, 0.044, 0.32), 0xffffff, at(k * 0.215, 1.28, 0.02, -0.2, 0, k * 0.15)); s.add(arm(0.04, 0.032, 0.3), 0xc08a68, at(k * 0.24, 1.0, 0.11, -0.5, 0, 0)); s.add(arm(0.036, 0.03, 0.09), 0xc08a68, at(k * 0.24, 0.84, 0.2, -0.5, 0, 0));
    }
  } else for (const k of [-1, 1]) s.add(cyl(0.06, 0.05, 0.66), 0xb08060, at(k * 0.09, 0.33, 0));
  return s.build();
}

const crowd = keep<THREE.BufferGeometry>();
export function* buildFurniture(course: Course, hts: Heights, gaps: [Uint8Array, Uint8Array], race: boolean, water: { boats: number[][]; piers: number[][]; viaducts?: Viaduct[] }, lights: [number, number, Light][] = [], open = false) {
  const g = new THREE.Group(), { d, n } = course, hw = d.roadHalfWidth, city = (d.city ?? "St. Petersburg").toUpperCase(), zones = planZones(course, gaps, race, open), time = { value: 0 }, r = rng(77), ROWS = sponsorsFor(d.city).length;
  const STEEL = std({ color: 0xb9bec2, metalness: 0.75, roughness: 0.38 }), steel = STEEL, DARK = std({ color: 0x23272b, metalness: 0.5, roughness: 0.5 });

  yield;
  // ---- barriers with sponsor boards
  const spots = barrierSpots(course, zones), signs: Spot[] = [...spots, ...spots.filter((s) => s.shared).map((s) => ({ ...s, rot: s.rot + Math.PI }))], fans: Spot[] = [], LEN = 2.5;
  const shirts = [0xd94f3d, 0xf2c230, 0x1b7fa6, 0xf2f2f2, 0x2a2f45, 0x0a9396, 0xe98a2b, 0x7fb069, 0xe56b8a, 0x5a5f69, 0xffffff];
  for (const k of [0, 1] as const) {
    const side = k ? 1 : -1;
    for (let s = 0; s < d.length; s += LEN) {
      const i = Math.floor(s / d.step) % n; if (i % 100 === 0) yield;
      const want = zones.crowd[k][i] * LEN; let count = Math.floor(want) + (r() < want % 1 ? 1 : 0);
      while (count-- > 0) {
        const q = course.pose(s + r() * LEN), u = side * (hw + 0.55 + (zones.crowd[k][i] > 0.5 ? r() * 1.9 : 0.8 + r() * 1.6)), x = q.x - q.tz * u, z = q.z + q.tx * u;
        fans.push({ x, y: Math.max(hts.at(x, z), q.y) + 0.06, z, rot: Math.atan2(q.tz * side, -q.tx * side) + (r() - 0.5) * 0.9, sx: 0.92 + r() * 0.14, sy: 0.88 + r() * 0.2, seed: r(), color: new THREE.Color(shirts[Math.floor(r() * shirts.length)]).multiplyScalar(0.75 + r() * 0.3) });
      }
    }
  }
  const frame = new Shape(); frame.add(new THREE.BoxGeometry(LEN * 0.98, 0.045, 0.045), 0xffffff, at(0, 1.08, 0)).add(new THREE.BoxGeometry(LEN * 0.98, 0.04, 0.04), 0xffffff, at(0, 0.16, 0));
  for (const x of [-1.2, 1.2]) frame.add(new THREE.BoxGeometry(0.045, 1.08, 0.045), 0xffffff, at(x, 0.54, 0)).add(new THREE.BoxGeometry(0.05, 0.03, 0.62), 0xffffff, at(x, 0.02, -0.18));
  for (let x = -1.05; x < 1.1; x += 0.15) frame.add(new THREE.BoxGeometry(0.014, 0.9, 0.014), 0xffffff, at(x, 0.6, -0.015));
  const farFrame = new Shape().add(new THREE.BoxGeometry(LEN * 0.98, 0.05, 0.05), 0xffffff, at(0, 1.08, 0)).build();
  const board = new THREE.PlaneGeometry(2.38, 0.82).translate(0, 0.6, 0.026);
  const boardMat = std({ map: open ? null : boards(d.city), roughness: 0.55, side: THREE.DoubleSide });   // open roads have no boards to draw
  if (!open) boardMat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aInst;").replace("#include <uv_vertex>", `#include <uv_vertex>\nvMapUv.y = (vMapUv.y + float(${ROWS - 1}) - aInst.y) / float(${ROWS});`); };
  const fences = [new Scatter(spots, frame.build(), farFrame, steel, 45, 260, { shadow: true, maxNear: 160, maxFar: 420 }), new Scatter(signs, board, null, boardMat, 420, 420, { maxNear: 900, maxFar: 0 })];

  yield;
  // ---- spectators
  const fanMat = std({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, shadowSide: THREE.BackSide });   // the armpit of a raised arm shows its inside
  fanMat.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aInst; uniform float uTime; varying vec3 vBody; varying vec3 vWho;")
      // Only shirts take the instance colour (white parts); keen fans bounce and wave.
      .replace("#include <color_vertex>", "vColor = vec4(1.); vColor.rgb = color.rgb; if (min(color.r, min(color.g, color.b)) > .95) vColor.rgb = instanceColor.rgb; else if (color.r > .3 && color.b < color.r*.6) vColor.rgb *= .42 + 1.*fract(aInst.x*7.3);")
      .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nfloat keen = step(.45, aInst.x), ph = uTime*(6.+aInst.x*4.)+aInst.x*50., up = uv.x > 1.5 ? keen*step(.62, aInst.x) : 0., bend = smoothstep(.0, .17, 1.41 - position.y), swing = up*bend*(2.5+.35*sin(ph*1.7+sign(position.x))); objectNormal.yz = vec2(objectNormal.y*cos(swing) + objectNormal.z*sin(swing), objectNormal.z*cos(swing) - objectNormal.y*sin(swing));")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBody = position; vWho = vec3(uv, aInst.x); transformed.y += keen*max(0., sin(ph))*.09; if (uv.x > 1.5) { float yy = position.y - 1.395, zz = position.z; float a = swing; transformed.x -= up*bend*sign(position.x)*.035; transformed.y += up*(1.-bend)*.02; transformed.y = mix(transformed.y, transformed.y - yy + yy*cos(a) + zz*sin(a), up); transformed.z = mix(zz, zz*cos(a) - yy*sin(a), up); } transformed.x += .03*sin(uTime*1.3+aInst.x*30.)*position.y;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vBody; varying vec3 vWho;" + FAN_TONES).replace("#include <color_fragment>", "#include <color_fragment>\n" + FAN_PAINT);
  };
  const crowds: Scatter[] = []; for (const v of [0, 1, 2]) { yield; const body = crowd(`body${v}`, () => spectator(v)); yield; const caster = crowd(`caster${v}`, () => simplify(body, 0.06)); yield; const mid = crowd(`mid${v}`, () => simplify(body, 0.045)); yield; crowds.push(new Scatter(fans.filter((f) => Math.floor(f.seed * 97) % 3 === v), body, person(false), fanMat, 34, 260, { shadow: true, caster, mid: { shape: mid, from: 12 }, maxNear: 90, maxFar: 420 })); }

  yield;
  // ---- gantries
  const truss = (x: number, y0: number, y1: number, z: number, s: Shape) => { for (const a of [-0.2, 0.2]) for (const b of [-0.2, 0.2]) s.add(new THREE.BoxGeometry(0.06, y1 - y0, 0.06), 0xffffff, at(x + a, (y0 + y1) / 2, z + b)); for (let y = y0 + 0.3; y < y1; y += 0.5) s.add(new THREE.BoxGeometry(0.44, 0.035, 0.44), 0xffffff, at(x, y, z)); };
  const pieces: Piece[] = [], piece = (s: number, make: () => THREE.Object3D) => { if (open) return; const p = course.pose(s); pieces.push({ x: p.x, z: p.z, r: 10, own: true, mirror: true, make }); };
  const gantry = (s: number, art: () => [THREE.Texture, THREE.Texture, THREE.Texture], h = 1.7) => piece(s, () => {
    const p = course.pose(s), [tex, back, pillar] = art(), steel = STEEL.clone(), dark = DARK.clone(), o = new THREE.Group(), sh = new Shape(), W = hw * 2 + 1.6; truss(-W / 2, 0, 6.6, 0, sh); truss(W / 2, 0, 6.6, 0, sh); sh.add(new THREE.BoxGeometry(W, 0.4, 0.4), 0xffffff, at(0, 6.7, 0));
    const f = new THREE.Mesh(sh.build(), steel); f.castShadow = true; o.add(f);
    const box = new THREE.Mesh(new THREE.BoxGeometry(W + 0.2, h, 0.5), [dark, dark, dark, dark, std({ map: back, roughness: 0.6 }), std({ map: tex, roughness: 0.6 })]); box.position.y = 5.6; box.castShadow = true; o.add(box);
    for (const x of [-W / 2, W / 2]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.75, 4.6, 0.6), std({ map: pillar, roughness: 0.6 })); c.position.set(x, 2.3, 0); c.castShadow = true; o.add(c); }
    o.position.set(p.x, p.y, p.z); o.rotation.y = Math.atan2(p.tx, p.tz); return o;
  });
  /** A line painted across the road. */
  const paint = (s: number, depth: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) => piece(s, () => {
    const p = course.pose(s), m = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2 - 0.3, depth).rotateX(-Math.PI / 2), std({ map: sign(2048, Math.round((2048 * depth) / (hw * 2)), draw), roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.receiveShadow = true;
    m.position.set(p.x, p.y + 0.035, p.z); m.rotation.y = Math.atan2(p.tx, p.tz) + Math.PI; return m;
  });
  paint(0, 3, (c, w, h) => { c.fillStyle = "#f4f4f0"; c.fillRect(0, 0, w, h); c.fillStyle = "#14171a"; const q = w / 32; for (let y = 0; y < 2; y++) for (let x = 0; x < 32; x++) if ((x + y) % 2) { c.fillRect(x * q, y * q, q, q); c.fillRect(x * q, h - (y + 1) * q, q, q); } c.fillStyle = "#0a7f8c"; fit(c, "TOUR OF TAMPA BAY", HEAD, w * 0.7, 230); c.fillText("TOUR OF TAMPA BAY", w / 2, h / 2 + 8); });
  const line = (km: number, col: string) => paint(km * 1000, 0.5, (c, w, h) => { c.fillStyle = col; c.fillRect(0, 0, w, h); });
  const onRoad = d.segments.filter((s) => s.atKm > 0); // a sprint on the finish line needs no arch of its own
  if (race) for (const km of d.timeChecks) line(km, "#f4c430"); else for (const s of onRoad) line(s.atKm, s.type === "sprint" ? "#1f9d55" : "#f4f4f0");
  const head = (text: string, sub: string, bg: string, fg: string, acc: string, dots?: string) => sign(2048, 272, (c, w, h) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h); if (dots) { c.fillStyle = dots; for (let y = 0; y < 5; y++) for (let x = 0; x < 40; x++) { c.beginPath(); c.arc(x * 56 + (y % 2) * 28, y * 62 + 10, 17, 0, 7); c.fill(); } c.fillStyle = bg; c.fillRect(w * 0.16, 28, w * 0.68, h - 56); }
    if (!dots) wave(c, w, h, h * 0.86, acc); c.fillStyle = fg; fit(c, text, HEAD, w * 0.66, 178); c.fillText(text, w / 2, h * 0.43); c.font = "700 42px Arial"; c.fillText(sub, w / 2, h * 0.8 - (dots ? 4 : 10));
  });
  const post = (bg: string, fg: string, t: string) => sign(128, 784, (c, w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.translate(w / 2, h / 2); c.rotate(-Math.PI / 2); c.fillStyle = fg; fit(c, t, HEAD, h * 0.86, 92); c.fillText(t, 0, 0); });
  gantry(0.3, () => [head("FINISH", `TOUR OF TAMPA BAY  ·  ${city}`, "#f4c430", INK, "#0a7f8c"), head("TOUR OF TAMPA BAY", `THANK YOU, ${city === "ST. PETERSBURG" ? "ST. PETE" : city}`, "#0a7f8c", "#ffffff", "#f4c430"), post("#0a7f8c", "#ffffff", "TOUR OF TAMPA BAY")], 2);
  if (!race) for (const s of onRoad) {
    const green = s.type === "sprint";
    gantry(s.atKm * 1000, () => [green ? head("SPRINT", s.name.toUpperCase(), "#1f9d55", "#ffffff", "#ffffff") : head("KOM", s.name.toUpperCase(), "#ffffff", "#c81d25", "#c81d25", "#c81d25"), head("TOUR OF TAMPA BAY", s.name.toUpperCase(), "#0a7f8c", "#ffffff", "#f4c430"), post(green ? "#1f9d55" : "#ffffff", green ? "#ffffff" : "#c81d25", green ? "SPRINT" : "MOUNTAIN")]);
  }
  // A time trial has clocks where a road race has sprints.
  else d.timeChecks.forEach((km, i) => gantry(km * 1000, () => [head(`TIME CHECK ${i + 1}`, "TOUR OF TAMPA BAY", INK, "#f4c430", "#0a7f8c"), head("TOUR OF TAMPA BAY", city, "#0a7f8c", "#ffffff", "#f4c430"), post(INK, "#f4c430", `TIME CHECK ${i + 1}`)]));
  // The red kite at one kilometre to go.
  if (!d.criterium) gantry(d.length - 1000, () => [head("1 KM", "TO GO", "#c8102e", "#ffffff", "#ffffff"), head("1 KM", "TO GO", "#c8102e", "#ffffff", "#ffffff"), post("#c8102e", "#ffffff", "FLAMME ROUGE")]);
  // Distance-to-go boards on both sides.
  const marks: [number, string][] = []; for (let k = 2; k * 1000 < d.length; k++) marks.push([k * 1000, `${k}`]); for (const m of [500, 300, 200, 150, 100, 50]) marks.push([m, `${m}`]);
  for (const [left, label] of marks) piece(d.length - left, () => {
    const g = new THREE.Group(), steel = STEEL.clone(), m = left >= 1000, p = course.pose(d.length - left), tex = sign(256, 320, (c, w, h) => { c.fillStyle = m ? "#ffffff" : "#f4c430"; c.fillRect(0, 0, w, h); c.fillStyle = INK; fit(c, label, HEAD, w * 0.84, 190); c.fillText(label, w / 2, h * 0.42); c.font = "800 46px Arial"; c.fillText(m ? "KM TO GO" : "METRES", w / 2, h * 0.76); c.fillStyle = "#0a7f8c"; c.fillRect(0, h - 26, w, 26); });
    for (const side of [-1, 1]) { const u = side * (hw + 0.35), b = new THREE.Mesh(new THREE.BoxGeometry(1, 1.25, 0.06), [steel, steel, steel, steel, steel, std({ map: tex, roughness: 0.6 })]); b.position.set(p.x - p.tz * u, p.y + 2.0, p.z + p.tx * u); b.rotation.y = Math.atan2(p.tx, p.tz); const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6), steel); leg.position.y = -1.35; b.add(leg); b.castShadow = true; g.add(b); }
    return g;
  });

  yield;
  // ---- lamp posts with event flags
  const lamp = new Shape(); lamp.add(new THREE.CylinderGeometry(0.055, 0.1, 6.4, 8), 0x20262a, at(0, 3.2, 0)).add(new THREE.CylinderGeometry(0.16, 0.2, 0.5, 8), 0x20262a, at(0, 0.25, 0)).add(new THREE.SphereGeometry(0.22, 10, 8), 0xf4efe0, at(0, 6.6, 0)).add(new THREE.BoxGeometry(0.85, 0.03, 0.03), 0x20262a, at(0.42, 5.65, 0)).add(new THREE.BoxGeometry(0.85, 0.03, 0.03), 0x20262a, at(0.42, 3.75, 0));
  const kindAt = (s: number) => lights.find(([a, b]) => s >= a * 1000 && s < b * 1000)?.[2] ?? "globe", posts: Record<Light, Spot[]> = { globe: [], mast: [], wood: [], wild: [] }, GAP = { globe: 34, mast: 46, wood: 44, wild: 50 };
  for (const side of [-1, 1]) for (let s = 20, k = kindAt(s); s < d.length; s += GAP[k], k = kindAt(s)) {
    if (k === "wild" || (k === "wood" && side < 0)) continue; const i = Math.floor(s / d.step) % n; if (gaps[side > 0 ? 1 : 0][i]) continue;
    const p = course.pose(s), u = side * (hw + (k === "wood" ? 4.5 : 2.0)), spot = { x: p.x - p.tz * u, y: p.y + 0.05, z: p.z + p.tx * u, rot: Math.atan2(-p.tz, p.tx) + Math.PI / 2 + (side > 0 ? 0 : Math.PI), sx: 1, sy: 1, seed: r(), frame: posts[k].length % 3 }; if (k === "wood") spot.y = Math.max(hts.at(spot.x, spot.z), p.y - 0.4); posts[k].push(spot);
  }
  const mast = new Shape(); mast.add(new THREE.CylinderGeometry(0.09, 0.16, 9.4, 8), 0x9ea4a6, at(0, 4.7, 0)).add(new THREE.CylinderGeometry(0.2, 0.22, 0.4, 8), 0x8b9193, at(0, 0.2, 0)).add(new THREE.BoxGeometry(2.6, 0.09, 0.09), 0x9ea4a6, at(1.3, 9.45, 0, 0, 0, 0.07)).add(new THREE.BoxGeometry(0.85, 0.13, 0.34), 0xc6c9c8, at(2.7, 9.52, 0)).add(new THREE.BoxGeometry(0.85, 0.03, 0.03), 0x9ea4a6, at(0.42, 5.65, 0)).add(new THREE.BoxGeometry(0.85, 0.03, 0.03), 0x9ea4a6, at(0.42, 3.75, 0));
  const pine = new Shape(); pine.add(new THREE.CylinderGeometry(0.12, 0.19, 11.5, 8), 0x7b6a56, at(0, 5.75, 0)).add(new THREE.BoxGeometry(0.12, 0.14, 2.5), 0x7b6a56, at(0, 10.7, 0)).add(new THREE.CylinderGeometry(0.24, 0.24, 0.85, 9), 0xa7acad, at(0.34, 9.2, 0)).add(new THREE.BoxGeometry(2.1, 0.07, 0.07), 0x9ea4a6, at(1.05, 7.9, 0, 0, 0, 0.12)).add(new THREE.BoxGeometry(0.62, 0.13, 0.28), 0xc6c9c8, at(2.2, 8.02, 0)); for (const z of [-1.1, 0, 1.1]) pine.add(new THREE.CylinderGeometry(0.05, 0.06, 0.2, 6), 0xd9dcdb, at(0, 10.88, z));
  // Three sagging wires from each wooden pole to the next.
  for (let a = 0; a < posts.wood.length - 1; a += 6) { const run = posts.wood.slice(a, a + 7), c = run[Math.floor(run.length / 2)]; pieces.push({ x: c.x, z: c.z, r: 130, own: true, make: () => {
    const v: number[] = []; for (let i = 0; i + 1 < run.length; i++) { const p = run[i], q = run[i + 1], L = Math.hypot(q.x - p.x, q.z - p.z); if (L > 105) continue; for (const o of [-1.1, 0, 1.1]) for (let k = 0; k < 8; k++) for (const t of [k / 8, (k + 1) / 8]) v.push(p.x + (q.x - p.x) * t + Math.sin(p.rot) * o, p.y + (q.y - p.y) * t + 10.95 - 4 * t * (1 - t) * L * 0.018, p.z + (q.z - p.z) * t + Math.cos(p.rot) * o); }
    const w = new THREE.BufferGeometry(); w.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); return new THREE.LineSegments(w, new THREE.LineBasicMaterial({ color: 0x2b2e30, transparent: true, opacity: 0.75 })); } }); }
  // Without an event on there are no flags, nor arms to hang them from.
  const bare = (k: number) => (k ? new Shape().add(new THREE.CylinderGeometry(0.09, 0.16, 9.4, 8), 0x9ea4a6, at(0, 4.7, 0)).add(new THREE.CylinderGeometry(0.2, 0.22, 0.4, 8), 0x8b9193, at(0, 0.2, 0)).add(new THREE.BoxGeometry(2.6, 0.09, 0.09), 0x9ea4a6, at(1.3, 9.45, 0, 0, 0, 0.07)).add(new THREE.BoxGeometry(0.85, 0.13, 0.34), 0xc6c9c8, at(2.7, 9.52, 0)) : new Shape().add(new THREE.CylinderGeometry(0.055, 0.1, 6.4, 8), 0x20262a, at(0, 3.2, 0)).add(new THREE.CylinderGeometry(0.16, 0.2, 0.5, 8), 0x20262a, at(0, 0.25, 0)).add(new THREE.SphereGeometry(0.22, 10, 8), 0xf4efe0, at(0, 6.6, 0)));
  const poles = [...posts.globe, ...posts.mast];
  const flag = sign(3 * 160, 384, (c, w, h) => { [["#0a7f8c", "#ffffff"], ["#f4c430", INK], ["#ef6f51", "#ffffff"]].forEach(([b, f], i) => { c.save(); c.beginPath(); c.rect(i * 160, 0, 160, h); c.clip(); c.fillStyle = b; c.fillRect(i * 160, 0, 160, h); c.translate(i * 160 + 80, h / 2); c.rotate(-Math.PI / 2); c.fillStyle = f; fit(c, "TOUR OF", HEAD, 330, 62); c.fillText("TOUR OF", 0, -36); fit(c, "TAMPA BAY", HEAD, 340, 66); c.fillText("TAMPA BAY", 0, 30); c.restore(); }); void w; });
  const flagMat = std({ map: flag, roughness: 0.8 });
  flagMat.onBeforeCompile = (s) => { s.uniforms.uTime = time; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aInst; uniform float uTime;").replace("#include <uv_vertex>", "#include <uv_vertex>\nvMapUv.x = (vMapUv.x + aInst.y)/3.;").replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed.z += sin(uTime*3.+position.y*2.5+aInst.x*20.)*.06*position.x;"); };
  const lampMat = std({ vertexColors: true, roughness: 0.6, metalness: 0.3 }), lamps = [new Scatter(posts.globe, (open ? bare(0) : lamp).build(), null, lampMat, 300, 300, { shadow: true, maxNear: 90, maxFar: 0 }), new Scatter(posts.mast, (open ? bare(1) : mast).build(), null, lampMat, 420, 420, { shadow: true, maxNear: 90, maxFar: 0 }), new Scatter(posts.wood, pine.build(), null, lampMat, 450, 450, { shadow: true, maxNear: 60, maxFar: 0 }), new Scatter(open ? [] : poles, new Shape().add(new THREE.PlaneGeometry(0.78, 1.85, 3, 6), 0xffffff, at(0.46, 4.7, 0)).add(new THREE.PlaneGeometry(0.78, 1.85, 3, 6), 0xffffff, at(0.46, 4.7, 0, 0, Math.PI)).build(), null, flagMat, 300, 300, { shadow: true, maxNear: 90, maxFar: 0 })];

  yield;
  // ---- elevated highways
  pieces.push(...buildViaducts(water.viaducts ?? [], hts));

  yield;
  // ---- marina
  const boat = new Shape(), hull = new THREE.CylinderGeometry(0.5, 0.36, 0.17, 12, 1).scale(1, 1, 0.32); boat.add(hull, 0xf5f5f2, at(0, 0.05, 0)).add(new THREE.BoxGeometry(0.34, 0.09, 0.17), 0xe9e9e4, at(-0.05, 0.17, 0)).add(new THREE.BoxGeometry(0.3, 0.035, 0.175), 0x26323a, at(-0.05, 0.185, 0)).add(new THREE.CylinderGeometry(0.006, 0.008, 1.25, 5), 0xd9dcdd, at(0.06, 0.75, 0)).add(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 6), 0x2c4a7a, at(-0.14, 0.3, 0, 0, 0, Math.PI / 2));
  const fleet = new Scatter(water.boats.map(([x, z, len, a]) => ({ x, y: 0.02, z, rot: -a, sx: len, sy: len, seed: r() })), boat.build(), null, std({ vertexColors: true, roughness: 0.4 }), 900, 900, { shadow: true, maxNear: 260, maxFar: 0 });
  const planks: number[] = [], pi: number[] = [];
  for (const p of water.piers) for (let i = 0; i + 3 < p.length; i += 2) { const [x, z, X, Z] = p.slice(i, i + 4), l = Math.hypot(X - x, Z - z); if (l < 0.3) continue; const a = (-(Z - z) / l) * 0.9, b = ((X - x) / l) * 0.9, k = planks.length / 3, y = 0.75; planks.push(x - a, y, z - b, x + a, y, z + b, X - a, y, Z - b, X + a, y, Z + b); pi.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
  if (pi.length) { const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(planks, 3)); q.setIndex(pi); q.computeVertexNormals(); g.add(new THREE.Mesh(q, std({ color: 0xa79a86, roughness: 0.9, side: THREE.DoubleSide }))); }

  const all = [...fences, ...crowds, ...lamps, fleet]; all.forEach((s) => s.addTo(g));
  return { group: g, pieces, tick(t: number, cam: THREE.Vector3, dx: number, dz: number, k: number) { time.value = t; refresh(all, cam, dx, dz, k); } };
}
