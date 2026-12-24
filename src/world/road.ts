import { square, type Steps } from "./steps";
import * as THREE from "three";
import { asGround } from "./detail";
import type { Course, Pose } from "../sim/course";
import type { SideRoad } from "./ground";
import { bounds, type Piece } from "./stream";
import { surfacePars, useSurfaces } from "./surfaces";

/** For each station and side: is there a side street here? Kerbs stop and barriers close it off. */
export const MOUTH = 1, OWN_ROAD = 2, MEDIAN = 3, /** Another course has the road here and everything along it. */ SHARED = 4;
export function* mouths(course: Course, roads: SideRoad[]): Steps<[Uint8Array, Uint8Array]> {
  const { d, n } = course, hw = d.roadHalfWidth, out: [Uint8Array, Uint8Array] = [new Uint8Array(n), new Uint8Array(n)];
  const cell = 16, grid = new Map<number, [number, number, number][]>();
  for (const r of roads) for (let i = 0; i < r.p.length; i += 3) { const k = square(Math.floor(r.p[i] / cell), Math.floor(r.p[i + 1] / cell)); (grid.get(k) ?? grid.set(k, []).get(k)!).push([r.p[i], r.p[i + 1], r.w]); }
  // The course itself can pass close by a second time: a crossing must stay open, a parallel carriageway gets a median.
  const own = new Map<number, number[]>(), ownCell = 24;
  for (let i = 0; i < n; i++) { const k = square(Math.floor(d.x[i] / ownCell), Math.floor(d.z[i] / ownCell)); (own.get(k) ?? own.set(k, []).get(k)!).push(i); }
  const other = (i: number, x: number, z: number, tx: number, tz: number) => {
    let found = 0; const a = Math.floor(x / ownCell), b = Math.floor(z / ownCell);
    for (let u = a - 1; u <= a + 1; u++) for (let v = b - 1; v <= b + 1; v++) for (const j of own.get(square(u, v)) ?? []) {
      const gap = Math.min(Math.abs(i - j), n - Math.abs(i - j)) * d.step; if (gap < 40 || Math.hypot(d.x[j] - x, d.z[j] - z) > hw + 3.2) continue;
      const k = (j + 1) % n, q = Math.hypot(d.x[k] - d.x[j], d.z[k] - d.z[j]) || 1, dot = (tx * (d.x[k] - d.x[j]) + tz * (d.z[k] - d.z[j])) / q; if (Math.abs(dot) < 0.85) return OWN_ROAD; found = MEDIAN;
    }
    return found;
  };
  yield;
  for (let i = 0; i < n; i++) {
    if (i % 200 === 0) yield; const p = course.pose(i * d.step);
    [-1, 1].forEach((side, s) => {
      const x = p.x - p.tz * side * (hw + 1.5), z = p.z + p.tx * side * (hw + 1.5), a = Math.floor(x / cell), b = Math.floor(z / cell);
      for (let u = a - 1; u <= a + 1; u++) for (let v = b - 1; v <= b + 1; v++)
        for (const q of grid.get(square(u, v)) ?? []) if (Math.hypot(q[0] - x, q[1] - z) < q[2] / 2 + 1.6) out[s][i] = MOUTH;
      out[s][i] = other(i, p.x - p.tz * side * (hw + 1), p.z + p.tx * side * (hw + 1), p.tx, p.tz) || out[s][i];
    });
  }
  return out;
}

const asphalt = /* glsl */ `
  bool brick = false, trail = false; for (int i = 0; i < SURFACES; i++) { brick = brick || vRoad.y > brickAt[i].x && vRoad.y < brickAt[i].y; trail = trail || vRoad.y > trailAt[i].x && vRoad.y < trailAt[i].y; }
  float far = length(vViewPosition), close = 1.-smoothstep(12.,55.,far);
  vec4 a1 = texture2D(noiseMap, vWorld.xz*1.7), a2 = texture2D(noiseMap, vWorld.xz*.19), a3 = texture2D(noiseMap, vWorld.xz*.021), a4 = texture2D(noiseMap, vWorld.xz*5.3);
  // Exposed stone: pale chips in darker binder, fading into an even grey further away.
  float aged = smoothstep(.45,.62,a3.r*.6+a2.b*.4)*(brick ? 0. : 1.); vec3 photo = mix(surf(0., vWorld.xz*.55), surf(1., vWorld.xz*.31), aged);
  // Water gathers in the low, worn patches first and along the kerbs.
  float pool = wet*smoothstep(.66-.22*wet, .80-.18*wet, a3.b*.45+a2.r*.40+.2*a2.b+.12*smoothstep(hw-1.6,hw,abs(vRoad.x))*step(.5,hw)), damp = wet*(1.-pool);
  float chip = smoothstep(.52,.70,a4.g), grain = mix(.5, (a4.g*.55+a1.g*.45)*.4+clamp(photo.x*.5,0.,1.)*.6, .35+.65*close);
  float tone = .78 + .26*a3.r + .14*a2.b;
  diffuseColor.rgb *= tone * (.66 + .62*grain) * (1.+.22*chip*close);
  float seam = 0.;
  if (brick) {                                          // red street brick laid across the road, worn and patched
    vec2 b = vec2(vRoad.x/.215, vRoad.y/.105); b.x += .5*mod(floor(b.y),2.); vec2 bi = floor(b), bf = fract(b), e = fwidth(b)+.001; float r1_ = fract(sin(dot(bi,vec2(12.99,78.23)))*43758.5), near_ = 1.-smoothstep(10.,38.,far);
    vec3 clay = mix(vec3(.25,.095,.06), vec3(.42,.19,.12), r1_)*(.8+.35*a2.r+.2*a3.b); float joint = max(1.-smoothstep(.03,.03+e.x+.02,min(bf.x,1.-bf.x)*1.), 1.-smoothstep(.06,.06+e.y+.02,min(bf.y,1.-bf.y)));
    diffuseColor.rgb = mix(mix(vec3(.31,.135,.088)*(.8+.35*a2.r+.2*a3.b), clay, near_), vec3(.15,.12,.10), joint*near_*.75);
  } else if (trail) {                                   // old pale surface: chips worn through, sand along the edges
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.33,.315,.29)*(.78+.2*a3.r+.22*a2.b)*(.82+.36*grain), .85);
    float edge = smoothstep(hw-1.5+1.1*a2.g, hw, abs(vRoad.x)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.44,.38,.27)*(.8+.4*a1.r), edge*.85);
  } else if (len > 0.) {
    float u = vRoad.x, s = vRoad.y, lane = abs(abs(u)-hw*.5);
    diffuseColor.rgb *= 1. - .10*exp(-pow((lane-.75)*2.6,2.))*(.6+.8*a2.r);                          // polished wheel tracks
    diffuseColor.rgb *= 1. - .13*exp(-pow(lane*2.2,2.))*smoothstep(.35,.7,a3.b);                      // oil down the lane centre
    // Repairs: rectangles of newer, darker asphalt with sealed edges, different on every stretch.
    float cell = floor(s/46.), h1 = fract(sin(cell*91.7)*4375.5), h2 = fract(h1*57.3), h3 = fract(h2*91.1);
    vec2 c = vec2((h1-.5)*hw*1.3, 46.*(.25+.5*h2)), half_ = vec2(.5+1.0*h3, 1.2+6.*h1*h1); vec2 q = abs(vec2(u,s-cell*46.)-c)-half_-.03*(a1.b-.5); float bx = max(q.x,q.y);
    if (h3 > .35) { float in_ = 1.-smoothstep(-.02,.02,bx); diffuseColor.rgb *= 1.-.13*in_; seam = max(seam, (1.-smoothstep(.006,.022,abs(bx)))*.55); }
    float jw = .05*(a2.r-.5)+.02*(a1.b-.5); seam = max(seam, (1.-smoothstep(.006,.02,abs(u-hw*.02-jw)))*smoothstep(.4,.6,a3.g+a3.b*.4)*.6);
    float cc = floor(s/19.), k1 = fract(sin(cc*37.3)*9371.7); seam = max(seam, (1.-smoothstep(.004,.018,abs(s-cc*19.-19.*k1-.35*sin(u*.9+k1*9.)-.22*(a2.b-.5)-.07*(a1.b-.5))))*step(.55,fract(k1*13.))*.75);
    vec2 mh = vec2(u-(h2-.5)*hw, mod(s,92.)-46.*h1-20.); float rr = length(mh); if (rr < .42) { float ring = smoothstep(.34,.325,rr); diffuseColor.rgb = mix(diffuseColor.rgb*.72, vec3(.085,.08,.075)*(.7+.6*step(.5,fract((mh.x+mh.y)*14.))*step(.5,fract((mh.x-mh.y)*14.))+.3), ring); }
    float gut = smoothstep(hw-.75,hw,abs(u)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.20,.165,.11), gut*smoothstep(.45,.75,a1.b*.5+a2.r*.6)*.55);     // sand and leaves by the kerb
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.045), seam*.62);
  diffuseColor.rgb *= mix(1., .55+.45*photo.x, close*.8); diffuseColor.rgb *= 1.-.42*damp-.55*pool;
  roadBump = ((a4.g-.5)*.0032 + (a1.g-.5)*.0022)*close - seam*.0015*close;
`;
/** Painted lines are drawn in the shader, so they stay sharp up close and never flicker against the tarmac. */
const lines = /* glsl */ `
  float u = vRoad.x, au = abs(u), fw = fwidth(u)+.002, wear = brick || trail ? 0. : smoothstep(.26,.50,a1.g*.35+a4.g*.25+a2.b*.55);
  #define STRIPE(c,w) (1.-smoothstep(w,w+fw,abs(c)))
  // One-way traffic: dashed white between the lanes, yellow along the left edge as the traffic sees it (z = 2, or -2 when the race runs against it). Elsewhere a double yellow.
  float on = min(abs(vRoad.z),1.), one = clamp(abs(vRoad.z)-1.,0.,1.), rim = STRIPE(au-(hw-.45),.06), left = step(u*sign(vRoad.z),0.)*one, m12 = mod(vRoad.y,12.19), fy = fwidth(vRoad.y)+.01, dash = smoothstep(0.,fy,m12)*(1.-smoothstep(3.05,3.05+fy,m12));
  float yel = max(max(STRIPE(u-.13,.055), STRIPE(u+.13,.055))*(1.-one), rim*left)*on, wht = max(rim*(1.-left), STRIPE(u,.06)*dash*one)*on;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62,.40,.06), yel*wear*.9);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.70), wht*wear*.9);
  float fs = len > 1e6 ? 9. : min(vRoad.y, len-vRoad.y);
  if (fs < 2.2) { vec2 sq = floor(vec2(u, vRoad.y < 50. ? vRoad.y : vRoad.y-len)/.55); diffuseColor.rgb = mix(vec3(.02), vec3(.82), mod(sq.x+sq.y,2.)); }
`;

/** How many brick, or worn, stretches a course can have. The shader wants a fixed number; unused ones are empty. */
const SURFACES = 6;
const stretches = (list: [number, number][]) => { if (list.length > SURFACES) throw new Error(`more than ${SURFACES} stretches of one surface`); return Array.from({ length: SURFACES }, (_, i) => (list[i] ? new THREE.Vector2(list[i][0] * 1000, list[i][1] * 1000) : new THREE.Vector2(1, 0))); };

export function roadMaterial(noise: THREE.Texture, color: number, marked: { hw: number; len: number; brick: THREE.Vector2[]; trail: THREE.Vector2[] } | null): THREE.MeshStandardMaterial {
  const m = asGround(new THREE.MeshStandardMaterial({ color, roughness: 0.86, polygonOffset: true, polygonOffsetFactor: marked ? -4 : -2, polygonOffsetUnits: marked ? -4 : -2 }));
  m.onBeforeCompile = (s) => {
    useSurfaces(s); const none = stretches([]); s.uniforms.noiseMap = { value: noise }; s.uniforms.brickAt = { value: marked?.brick ?? none }; s.uniforms.trailAt = { value: marked?.trail ?? none }; s.uniforms.hw = { value: marked?.hw ?? 0 }; s.uniforms.len = { value: marked?.len ?? 0 };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 road; varying vec3 vRoad, vWorld;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRoad = road; vWorld = position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n#define SURFACES ${SURFACES}\n` + "varying vec3 vRoad, vWorld; uniform sampler2D noiseMap; uniform float hw, len; uniform vec2 brickAt[SURFACES], trailAt[SURFACES]; float roadBump;" + surfacePars).replace("#include <map_fragment>", asphalt + (marked ? lines : ""))
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(mix(roughness, .34, damp), .045, pool);")
      .replace("#include <normal_fragment_maps>", `if (rain > 0. && far < 26.) {
  vec2 rings = vec2(0.); for (int k = 0; k < 2; k++) { vec2 q = vWorld.xz*(k == 0 ? 3.1 : 4.7)+float(k)*7.3, id = floor(q), f = fract(q)-.5; float h = fract(sin(dot(id,vec2(127.1,311.7)))*43758.5), age = fract(clock*(1.1+.5*h)+h), d = length(f); rings += step(h,.25+.75*rain)*normalize(f+1e-4)*sin((d-age*.46)*46.)*exp(-abs(d-age*.46)*20.)*(1.-age)*step(d,.48); }
  normal = normalize(normal + mat3(viewMatrix)*vec3(rings.x,0.,rings.y)*.34*max(pool,damp*.35)*(1.-smoothstep(12.,26.,far))); }
{ normal = normalize(normal + mat3(viewMatrix)*vec3(photo.y,0.,photo.z)*(brick ? 0. : .55)*(1.-pool)*(1.-smoothstep(12.,60.,far))); vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition), r1=cross(sy,normal), r2=cross(normal,sx); float det=dot(sx,r1); normal=normalize(abs(det)*normal-sign(det)*(dFdx(roadBump)*r1+dFdy(roadBump)*r2)); }`);
  };
  m.customProgramCacheKey = () => (marked ? "road-m" : "road");
  return m;
}

export function geometry(pos: number[], road: number[], idx: number[], color?: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("road", new THREE.Float32BufferAttribute(road, 3));
  if (color) g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** The map's streets without the stretches a newer building stands on. */
export function cutRoads(roads: SideRoad[], cuts: [number, number, number][] = []): SideRoad[] {
  const at = new Map<number, [number, number][]>();
  for (const [n, a, b] of cuts) at.set(n, [...(at.get(n) ?? []), [a, b]]);
  return roads.flatMap((r, n) => {
    const holes = at.get(n);
    if (!holes) return [r];
    const parts: SideRoad[] = [];
    let from = 0;
    for (const [a, b] of [...holes.sort((x, y) => x[0] - y[0]), [r.p.length / 3, 0]] as [number, number][]) {
      if (a - from > 1) parts.push({ ...r, p: r.p.slice(from * 3, a * 3) });
      from = b + 1;
    }
    return parts;
  });
}

/** Kerb, grass and pavement, coloured by vertex. */
export function vergeMaterial() {
  const kerb = asGround(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  kerb.onBeforeCompile = (s) => {
    useSurfaces(s);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWorld;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWorld = position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWorld;" + surfacePars)
      .replace("#include <color_fragment>", `#include <color_fragment>
  float near = 1.-smoothstep(30.,110.,distance(vWorld,cameraPosition)), green = smoothstep(1.05,1.2,vColor.g/max(vColor.r,.01));
  vec3 turf = surf(2., vWorld.xz*.45), slab = surf(7., vWorld.xz*.4), tint = surfColour(3., vWorld.xz*.55);
  diffuseColor.rgb *= mix(vec3(1.), mix(vec3(.5+.5*slab.x), mix(vec3(1.),tint,.55)*(.5+.6*turf.x), green), near); diffuseColor.rgb *= 1.-.3*wet;`)
      .replace("#include <normal_fragment_maps>", "normal = normalize(normal + mat3(viewMatrix)*vec3(1.,0.,1.)*mix(slab.yyz*.3, turf.yyz*.9, green)*near);");
  };
  return kerb;
}

/** `open` leaves out the chequered finish line. */
export function buildRoads(course: Course, roads: SideRoad[], gaps: [Uint8Array, Uint8Array], noise: THREE.Texture, surfaces: [number, number, "brick" | "trail"][] = [], oneWay: [number, number, 1 | -1][] = [], open = false): Piece[] {
  const flow = (m: number) => { const q = oneWay.find(([a, b]) => m >= a * 1000 && m <= b * 1000); return q ? 2 * q[2] : 1; };
  const pieces: Piece[] = [], { d, n } = course, hw = d.roadHalfWidth;
  const CH = 100;                                         // stations per chunk (200 m)
  const part = (kind: string) => stretches(surfaces.filter((q) => q[2] === kind).map((q) => [q[0], q[1]])), trail = part("trail");
  const top = roadMaterial(noise, 0xa3a19c, { hw, len: open ? 1e7 : d.length, brick: part("brick"), trail });
  const kerb = vergeMaterial();
  const shared = (i: number) => gaps[0][((i % n) + n) % n] === SHARED, mixed = gaps[0].includes(SHARED), /** Near the end of a road of its own the course slips under the other one, without lines. */ under = (i: number) => { if (mixed) for (let k = -7; k <= 7; k++) if (shared(i + k)) return true; return false; };
  for (let c = 0; c < n; c += CH) { if (mixed && Array.from({ length: CH + 1 }, (_, i) => c + i).every(shared)) continue; const mid = Math.min(n - 1, c + CH / 2); pieces.push({ x: d.x[mid], z: d.z[mid], r: (CH / 2) * d.step, make: () => {
    const g = new THREE.Group(), poses: Pose[] = []; for (let i = c; i <= Math.min(n, c + CH); i++) poses[i] = course.pose(i * d.step);
    const e = Math.min(n, c + CH), pos: number[] = [], rd: number[] = [], idx: number[] = [];
    const kp: number[] = [], kr: number[] = [], kc: number[] = [], ki: number[] = [];
    for (let i = c; i <= e; i++) {
      const p = poses[i], k = i % n, low = under(i), cross = low || (gaps[0][k] && gaps[1][k]) ? 0 : flow(i * d.step);
      for (const u of [-hw, -hw / 2, 0, hw / 2, hw]) {
        pos.push(p.x - p.tz * u, p.y + 0.03 * (1 - (u / hw) ** 2) - (low ? 0.015 : 0), p.z + p.tx * u); rd.push(u, i * d.step, cross);
      }
      if (i > c && !shared(i - 1)) { const a = ((i - c - 1) * 5), b = a + 5; for (let q = 0; q < 4; q++) idx.push(a + q, a + q + 1, b + q, b + q, a + q + 1, b + q + 1); }
    }
    const m = new THREE.Mesh(geometry(pos, rd, idx), top); m.receiveShadow = true; g.add(m);
    // Kerb, verge and pavement, broken wherever a street joins.
    [-1, 1].forEach((side, s) => {
      const prof: [number, number, number][] = [[0, 0, 0.55], [0.02, 0.13, 0.6], [0.26, 0.14, 0.6], [0.28, 0.09, 0.0], [2.2, 0.08, 0.0], [2.22, 0.1, 0.52], [3.9, 0.1, 0.52], [3.95, -0.1, 0.4]];
      // A park road has no kerb or pavement, only sand and then dry grass.
      const grass: [number, number, number][] = [[0, 0, -1], [0.25, 0.02, -3], [1.2, 0.04, -3], [3, 0, -3], [4.6, -0.12, -3], [4.6, -0.12, -3], [4.6, -0.12, -3], [4.6, -0.12, -3]];
      const wild: [number, number, number][] = [[0, 0, -1], [0.5, 0.01, -1], [0.9, 0.03, -2], [2.6, 0.03, -2], [4.4, -0.12, -2], [4.4, -0.12, -2], [4.4, -0.12, -2], [4.4, -0.12, -2]];
      for (let i = c; i < e; i++) {
        if (gaps[s][i % n] || gaps[s][(i + 1) % n]) continue;
        const base = kp.length / 3;
        const rough = trail.some((q) => i * d.step > q.x && i * d.step < q.y);
        for (const p of [poses[i], poses[i + 1]]) for (const [o, y, grey] of rough ? wild : d.rural ? grass : prof) {
          const u = side * (hw + o); kp.push(p.x - p.tz * u, p.y + y, p.z + p.tx * u); kr.push(u, 0, 0);
          const t = 0.92 + 0.16 * ((i * 7919) % 13) / 13; if (grey === -1) kc.push(0.44 * t, 0.38 * t, 0.27 * t); else if (grey === -3) kc.push(0.17 * t, 0.2 * t, 0.075 * t); else if (grey === -2) kc.push(0.33 * t, 0.30 * t, 0.15 * t); else if (grey) kc.push(grey * t, grey * 0.985 * t, grey * 0.94 * t); else kc.push(0.13 * t, 0.17 * t, 0.06 * t);
        }
        for (let q = 0; q < prof.length - 1; q++) { const a = base + q, b = a + prof.length; if (side > 0) ki.push(a, a + 1, b, b, a + 1, b + 1); else ki.push(a, b, a + 1, a + 1, b, b + 1); }
      }
    });
    // Bridges: solid parapets, a deck edge you can see from the bank, and piers down to the water.
    for (const [b0, b1] of d.bridges ?? []) for (let i = Math.max(c, b0 - 4); i < Math.min(e, b1 + 4); i++) for (const side of [-1, 1]) {
      if (gaps[side > 0 ? 1 : 0][i % n] > 1) continue;
      const prof = [[3.95, 0.1], [3.95, 1.02], [4.0, 1.08], [4.25, 1.08], [4.3, 1.0], [4.3, -1.1], [0, -1.15]], base = kp.length / 3;
      for (const p of [poses[i], poses[i + 1]]) for (const [o, y] of prof) { const u = side * (hw + o) * (o ? 1 : 0); kp.push(p.x - p.tz * u, p.y + y, p.z + p.tx * u); kr.push(u, 0, 0); const g = y > 0.9 ? 0.6 : y < 0 ? 0.3 : 0.5; kc.push(g, g * 0.985, g * 0.94); }
      for (let q = 0; q < prof.length - 1; q++) { const a = base + q, b = a + prof.length; if (side > 0) ki.push(a, a + 1, b, b, a + 1, b + 1); else ki.push(a, b, a + 1, a + 1, b, b + 1); }
      if ((i - b0) % 9 === 0 && side > 0) { const p = poses[i], w = hw + 3.4, k = kp.length / 3; for (const s of [-1, 1]) for (const [u, y] of [[-w, -1.1], [w, -1.1], [-w, -7], [w, -7]]) { kp.push(p.x - p.tz * u + p.tx * s * 0.45, p.y + y, p.z + p.tx * u + p.tz * s * 0.45); kr.push(0, 0, 0); kc.push(0.42, 0.41, 0.38); } ki.push(k, k + 1, k + 2, k + 2, k + 1, k + 3, k + 4, k + 6, k + 5, k + 5, k + 6, k + 7, k, k + 2, k + 4, k + 4, k + 2, k + 6, k + 1, k + 5, k + 3, k + 3, k + 5, k + 7); }
    }
    if (ki.length) { const k = new THREE.Mesh(geometry(kp, kr, ki, kc), kerb); k.receiveShadow = true; g.add(k); }
    return g;
  } }); }
  // Side streets, grouped into 300 m tiles.
  const side = roadMaterial(noise, 0x9a9791, null), tiles = new Map<string, SideRoad[]>();
  for (const r of roads) { const key = `${Math.floor(r.p[0] / 300)},${Math.floor(r.p[1] / 300)}`; (tiles.get(key) ?? tiles.set(key, []).get(key)!).push(r); }
  const strip = (list: SideRoad[]) => { const t: { p: number[]; r: number[]; i: number[] } = { p: [], r: [], i: [] };
  for (const r of list) {
    const m = r.p.length / 3, lift = 0.05 + (r.w > 9 ? 0.012 : 0);
    for (let i = 0; i < m; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(m - 1, i + 1) * 3, tx = r.p[b] - r.p[a], tz = r.p[b + 1] - r.p[a + 1], l = Math.hypot(tx, tz) || 1, o = i * 3, base = t.p.length / 3;
      for (const u of [-r.w / 2, r.w / 2]) { t.p.push(r.p[o] - (tz / l) * u, r.p[o + 2] + lift, r.p[o + 1] + (tx / l) * u); t.r.push(u, 0, 0); }
      if (i) t.i.push(base - 2, base - 1, base, base, base - 1, base + 1);
    }
  }
    const o = new THREE.Mesh(geometry(t.p, t.r, t.i), side); o.receiveShadow = true; return o; };
  for (const list of tiles.values()) pieces.push({ ...bounds(list.map((r) => r.p), 3), make: () => strip(list) });
  return pieces;
}
