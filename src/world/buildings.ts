import * as THREE from "three";
import type { Course } from "../sim/course";
import { rng } from "../sim/profiles";
import { dress, type Home } from "./homes";
import { pitched, rectangles } from "./roofs";
import { bounds, type Piece } from "./stream";
import { surfacePars, useSurfaces } from "./surfaces";

export interface Building {
  h: number; y: number; s: "house" | "mid" | "tower" | "garage" | "glass" | "arena" | "shop" | "blank"; p: number[]; n?: string;
  /** Wall, roof and accent colors as hex digits; roofs come from the aerial photo. */ c?: string; k?: string; a?: string;
  /** Gable, hip, church or flat roof. */ r?: "g" | "h" | "c" | "f";
  /** Walls of a shop that face the course. */ f?: number[];
  /** Details noted on the street. */ e?: Home;
}

const WALLS: Record<Building["s"], number[]> = {
  house: [0xe9e4d6, 0xd9e2e2, 0xf1ead2, 0xc9d6c8, 0xe6cfb8, 0xb9c8d4, 0xf4f2ec, 0xd8c7a6],
  mid: [0xe8dfcd, 0xd9c6a8, 0xf0ebe0, 0xc9a98a, 0xd2d0c8, 0xe4d3c0, 0xb98a6a, 0xdedcd4],
  tower: [0xeae6dc, 0xd8dcdd, 0xe3d5bf, 0xf2f0ea, 0xc4cdd2, 0xdcc9ae],
  garage: [0xc9c5bb, 0xbdbab2],
  glass: [0xdfe5e8, 0xcfd8dc, 0xe8e6e0],
  arena: [0xeceff0],
  blank: [0xe8e4da],
  shop: [0xe8dfcb, 0xd9c4a2, 0xf1ece0, 0xc7a27e, 0xb9c4c6, 0xdcb99a],
};
const ROOFS = [0x6d5a4c, 0x7b7a78, 0x8e4f38, 0x5b5d60, 0x9b8a78, 0xa85f43];
const LANDMARK: [RegExp, number][] = [[/Vinoy Resort/, 0xe3a08c], [/Vinoy/, 0xe3a08c], [/Museum of Fine Arts/, 0xf3eee2], [/Salvador Dal/, 0xbfbdb7]];
const STYLE = { house: 0, mid: 1, tower: 2, garage: 3, glass: 4, arena: -1, shop: 6, blank: -1 }, FRONT = 5, ROOF = -2, FLATS = 1.25;

/** Windows, frames, floor lines and ground-floor glazing drawn from wall coordinates in metres. */
const facade = /* glsl */ `
  float st = vWall.z, seed = vWall.w, H = vInfo.x, L = vInfo.y; vec2 w = vWall.xy;
  float glass = 0., lod = 1.-smoothstep(140., 700., length(vViewPosition));
  vec4 wn = texture2D(noiseMap, w*.13+seed), wf = texture2D(noiseMap, w*.9);
  diffuseColor.rgb *= .88+.14*wn.r+.08*wf.g; diffuseColor.rgb *= mix(.8,1.,smoothstep(0.,1.6,w.y));
  vec3 face = vec3(1.,0.,0.); float photo = 1.-smoothstep(30.,110.,length(vViewPosition));
  if (st > -1.5 && abs(w.x)+abs(w.y) > .001) { face = surf(4., w*.42); face.yz *= .8; diffuseColor.rgb *= mix(1., .6+.4*face.x, photo); }
  bool car = st > 2.5 && st < 3.5, wrapped = st > 3.5;                   // parking deck; curtain wall
  if (st < -4.5) {                                                       // drive: slabs of concrete, or pavers
    float near = 1.-smoothstep(25.,70.,length(vViewPosition)); vec2 g = seed > .5 ? vec2(w.x/.22+step(.5,fract(w.y/.22))*.5, w.y/.11) : vec2(w.x/max(L*.5,1.), w.y/2.9), e = abs(fract(g)-.5)*(seed > .5 ? vec2(.22,.11) : vec2(max(L*.5,1.),2.9));
    float id = fract(sin(dot(floor(g),vec2(12.98,78.2)))*43758.5), line = max(smoothstep(-.02,0.,e.x-(seed > .5 ? .105 : max(L*.5,1.)*.5-.012)), smoothstep(-.02,0.,e.y-(seed > .5 ? .05 : 1.438)));
    face = surf(7., w*.35); face.yz *= .4; diffuseColor.rgb *= mix(1., .55+.45*face.x, photo)*(1.-.3*wet);
    diffuseColor.rgb *= 1.12-near*.28*line; if (seed > .5) diffuseColor.rgb *= 1.+near*(id-.5)*.22;
  } else if (st < -3.5) {                                                // garage door: pressed panels, glazed along the top on some
    vec2 n = vec2(max(2.,floor(L/.62+.5)), 4.), g = vec2(w.x/L, w.y/H)*n, f = abs(fract(g)-.5), aa = fwidth(g)+.01; float in1 = (1.-smoothstep(.40-aa.x,.40+aa.x,f.x))*(1.-smoothstep(.34-aa.y,.34+aa.y,f.y)), top = step(3.,g.y)*step(.5,seed);
    diffuseColor.rgb *= 1.04-.10*in1-.22*(1.-smoothstep(0.,.03+aa.y,.5-f.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.05,.065,.075), in1*top); glass = in1*top*.8;
  } else if (st < -2.5) {                                                // window with white bars
    vec2 n = vec2(max(1.,floor(L/.62+.5)), max(2.,floor(H/.72+.5))), g = vec2(w.x/L, w.y/H)*n, f = .5-abs(fract(g)-.5), aa = fwidth(g)+.002; float bar = max(1.-smoothstep(.028,.028+aa.x,f.x), 1.-smoothstep(.028,.028+aa.y,f.y));
    vec3 blind = vec3(.46,.45,.42)*(.86+.14*step(.5,fract(w.y*11.))), room = mix(vec3(.035,.05,.06), blind, step(seed*.9+.1, w.y/H)*.7); glass = 1.-bar; diffuseColor.rgb = mix(vec3(.84,.83,.80), mix(room, vec3(.36,.43,.47), .42), glass);
  } else if (st < -1.5) {                                                       // roof: courses of shingles, or barrel tiles on the redder ones
    float tile = step(diffuseColor.g*1.35, diffuseColor.r), row = w.y/mix(.19,.34,tile), id = floor(row), near = 1.-smoothstep(18.,75.,length(vViewPosition));
    float edge = 1.-smoothstep(0.,.22,fract(row)), tab = fract(sin(dot(vec2(id, floor(w.x/.33+mod(id,2.)*.5)),vec2(12.98,78.2)))*43758.5);
    vec2 rp = tile > .5 ? w/4.2 : w/3.3; face = tile > .5 ? surf(6., rp) : surf(5., rp); photo = 1.-smoothstep(45.,140.,length(vViewPosition)); face.yz *= tile > .5 ? 1. : .8;
    diffuseColor.rgb *= mix(1.-near*.1*edge, .30+.70*clamp(face.x,0.,2.), photo)*(1.+near*.10*(tab-.5));
    diffuseColor.rgb *= .86+.28*wn.b;
  } else if (st > 4.5) {                                                 // shop: a glazed front, plain sides
    if (st < 5.5 && w.y > 0.) {
      float cols = max(1., floor(L/2.7)), bay = L/cols, f = fract(w.x/bay), aa = fwidth(w.x/bay)+.002, ay = fwidth(w.y)+.002, id = floor(w.x/bay), top = min(2.9, H*.62);
      bool door = mod(id+floor(seed*7.),4.) < .5; float lo = door ? .06 : .55;
      float in1 = smoothstep(.04-aa,.04+aa,f)*(1.-smoothstep(.96-aa,.96+aa,f)), in2 = smoothstep(lo-ay,lo+ay,w.y)*(1.-smoothstep(top-ay,top+ay,w.y));
      glass = in1*in2; if (door) glass *= 1.-(1.-smoothstep(.012,.012+aa,abs(f-.5)));
      float fr = smoothstep(lo-.12,lo-.1,w.y)*(1.-smoothstep(top+.1,top+.12,w.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.20,.21,.22), fr*(1.-glass)*.85);
      float rnd = fract(sin(id*41.3+seed*91.)*15731.7); vec3 room = mix(vec3(.05,.06,.07), vec3(.52,.45,.34), .25+.5*rnd)*mix(.55,1.,smoothstep(top,lo,w.y));
      room *= .75+.5*step(.5,fract(w.y*1.6+rnd))*step(.35,fract(w.x*1.1+rnd*3.));                  // shelves and people behind the glass
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(room, vec3(.34,.42,.46), .38), glass);
    } else diffuseColor.rgb *= 1.-.10*(1.-smoothstep(.0,.05,abs(fract(w.x/4.8)-.5)*4.8))*step(0.,w.y);
  } else if (st > -.5 && w.y > 0.) {
    float fl = st < .5 ? 2.9 : car ? 3. : 3.35, bay = st < .5 ? 3.4 : wrapped ? 1.55 : st > 1.5 ? 3.1+seed*1.4 : 2.7+seed*1.2;
    float cols = max(1., floor(L/bay)); bay = L/cols;
    vec2 cell = vec2(w.x/bay, w.y/fl), id = floor(cell), f = fract(cell);
    float shop = step(.5,st)*(car ? 0. : 1.)*step(w.y,fl)*max(step(6.5,H),step(.3,seed)), low = step(.5,st)*step(st,1.5)*step(H,7.6)*step(.3,seed); if (abs(st-1.25) < .1) shop = low = 0.;      // flats: homes on every floor
    vec2 lo = st < .5 ? vec2(.31,.32) : car ? vec2(.04,.36) : wrapped ? vec2(.03,.05+.17*step(.5,seed)) : vec2(.16-.10*step(.55,seed),.26-.18*step(.7,seed)), hi = st < .5 ? vec2(.69,.80) : car ? vec2(.96,.86) : wrapped ? vec2(.97,.97) : vec2(1.-lo.x,.84);
    if (shop > .5) { lo = vec2(.06,.08); hi = vec2(.94,.80); }
    float rowOk = step(id.y+1., floor(H/fl)+.02), keep = st < .5 ? step(.35, fract(sin(dot(id+seed*37.,vec2(12.98,78.2)))*43758.5)) : 1.;
    vec2 aa = fwidth(cell)+.002, in1 = smoothstep(lo-aa,lo+aa,f)*(1.-smoothstep(hi-aa,hi+aa,f));
    glass = in1.x*in1.y*rowOk*keep;
    vec2 fr = vec2(.035,.045)*(st<.5?1.6:1.), in2 = smoothstep(lo-fr-aa,lo-fr+aa,f)*(1.-smoothstep(hi+fr-aa,hi+fr+aa,f));
    float frame = max(0., in2.x*in2.y*rowOk*keep-glass);
    float rnd = fract(sin(dot(id+floor(seed*91.),vec2(41.3,289.1)))*15731.7);
    if (low > .5) { float band = smoothstep(2.95,3.0,w.y)*(1.-smoothstep(3.95,4.0,w.y)); vec3 sign = seed<.45?vec3(.42,.06,.05):seed<.6?vec3(.05,.16,.30):seed<.75?vec3(.05,.25,.17):seed<.88?vec3(.62,.36,.07):vec3(.16,.15,.15); diffuseColor.rgb = mix(diffuseColor.rgb, sign, band*.85); }
    float mull = 1.-smoothstep(.012,.012+aa.x,abs(f.x-.5)); glass *= 1.-mull*(car || wrapped ? 0. : 1.);
    if (car) { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.035), glass*lod+glass*.6*(1.-lod)); glass = 0.; }
    else {
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86,.85,.82)*(st>1.5?.8:1.), frame*.8);
      vec3 room = mix(vec3(.03,.05,.065), vec3(.34,.31,.26), step(.72,rnd)*.75);
      room *= mix(1.,.45,smoothstep(hi.y-.14,hi.y,f.y));                    // shadow under the lintel
      if (wrapped) room = mix(room, vec3(.10,.17,.21), .7);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(room, wrapped ? vec3(.22,.33,.40) : vec3(.36,.42,.45), .55), glass);
    }
    if (st > .5) diffuseColor.rgb *= 1.-.16*(1.-smoothstep(.0,.05+aa.y,f.y))*rowOk;       // floor line
  }
`;

export function buildingMaterial(noise: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  m.onBeforeCompile = (s) => {
    useSurfaces(s); s.uniforms.noiseMap = { value: noise };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 wall; attribute vec2 info; varying vec4 vWall; varying vec2 vInfo;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWall = wall; vInfo = info;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec4 vWall; varying vec2 vInfo; uniform sampler2D noiseMap;" + surfacePars)
      .replace("#include <map_fragment>", facade).replace("#include <normal_fragment_maps>", "{ vec3 nw = normalize(normal*mat3(viewMatrix)), tw = vec3(-nw.z,0.,nw.x); float tl = length(tw); if (tl > .05 && glass < .5) { tw /= tl; vec3 bw = cross(tw,nw); bw *= sign(bw.y+1e-4); normal = normalize(normal + mat3(viewMatrix)*(tw*face.y+bw*face.z)*photo); } }")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(roughness, .06, glass);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = glass*.72;");
  };
  return m;
}

export class Batch {
  pos: number[] = []; nor: number[] = []; col: number[] = []; wall: number[] = []; info: number[] = []; idx: number[] = [];
  vert(x: number, y: number, z: number, n: number[], c: THREE.Color, w: number[], i: number[]) { this.pos.push(x, y, z); this.nor.push(...n); this.col.push(c.r, c.g, c.b); this.wall.push(...w); this.info.push(...i); return this.pos.length / 3 - 1; }
  quad(a: number, b: number, c: number, d: number) { this.idx.push(a, b, c, c, b, d); }
  mesh(m: THREE.Material) {
    const g = new THREE.BufferGeometry();
    ([["position", this.pos, 3], ["normal", this.nor, 3], ["color", this.col, 3], ["wall", this.wall, 4], ["info", this.info, 2]] as const).forEach(([k, a, n]) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)));
    g.setIndex(this.idx);
    const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o;
  }
}
const PLAIN = [0, 0, -1, 0];

function flat(b: Batch, pts: THREE.Vector2[], y: number, c: THREE.Color, up = 1) {
  const base = b.pos.length / 3; for (const p of pts) b.vert(p.x, y, p.y, [0, up, 0], c, PLAIN, [0, 0]);
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(pts, [])) {
    // Orientation differs by footprint, so check each triangle against the wanted normal.
    const A = pts[i], B = pts[j], C = pts[k], cw = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) > 0;
    if (cw === up < 0) b.idx.push(base + i, base + j, base + k); else b.idx.push(base + i, base + k, base + j);
  }
}
/** Outline pushed outwards by `o` metres (negative = inwards), mitred. */
function offset(p: THREE.Vector2[], o: number): THREE.Vector2[] {
  const n = p.length;
  return p.map((q, i) => {
    const a = p[(i - 1 + n) % n], c = p[(i + 1) % n], u = q.clone().sub(a).normalize(), v = c.clone().sub(q).normalize();
    const nx = u.y + v.y, ny = -u.x - v.x, k = Math.max(0.35, 1 + u.dot(v));
    return new THREE.Vector2(q.x + (nx * o) / k, q.y + (ny * o) / k);
  });
}
function walls(b: Batch, p: THREE.Vector2[], y0: number, y1: number, c: THREE.Color, st: number, seed: number, foot = 1.5, H = y1 - y0, open = false) {
  for (let i = 0; i < p.length - (open ? 1 : 0); i++) {
    const a = p[i], d = p[(i + 1) % p.length], L = a.distanceTo(d); if (L < 0.05) continue;
    const n = [(d.y - a.y) / L, 0, -(d.x - a.x) / L], s = L < 1.6 ? -1 : st, info = [H, L];
    const q = [[a, 0, y0 - foot, -foot], [d, L, y0 - foot, -foot], [a, 0, y1, H], [d, L, y1, H]] as const;
    const v = q.map(([t, u, y, h]) => b.vert(t.x, y, t.y, n, c, [u, h, s, seed], info));
    b.quad(v[0], v[2], v[1], v[3]);
  }
}

/** Shop walls: glass and an awning towards the course, plain elsewhere. */
function front(b: Batch, bd: Building, pts: THREE.Vector2[], c: THREE.Color, seed: number, h: number) {
  const accent = new THREE.Color(`#${bd.a ?? "5b3b2a"}`), pale = accent.clone().lerp(new THREE.Color(0xffffff), 0.1);
  for (let i = 0; i < pts.length; i++) {
    const A = pts[i], B = pts[(i + 1) % pts.length], L = A.distanceTo(B), on = bd.f?.includes(i) ?? false; walls(b, [A, B], bd.y, bd.y + h, c, on ? FRONT : STYLE.shop, seed, 1.5, h, true);
    if (!on || L < 5) continue;
    const u = B.clone().sub(A).divideScalar(L), n = new THREE.Vector2(u.y, -u.x), y = bd.y + Math.min(3.0, h * 0.64), P = A.clone().addScaledVector(u, 0.3), Q = B.clone().addScaledVector(u, -0.3);
    if (seed < 0.6) {                                     // sloping canvas, striped on some
      const N = seed < 0.25 ? Math.max(2, Math.round(L / 0.7)) : 1, k = Math.hypot(1.25, 0.55);
      for (let q = 0; q < N; q++) {
        const p0 = P.clone().lerp(Q, q / N), p1 = P.clone().lerp(Q, (q + 1) / N), o0 = p0.clone().addScaledVector(n, 1.25), o1 = p1.clone().addScaledVector(n, 1.25), col = q % 2 ? new THREE.Color(0xf2efe6) : pale, nn = [(n.x * 0.55) / k, 1.25 / k, (n.y * 0.55) / k];
        for (const s of [1, -1]) { const v = [b.vert(p0.x, y + 0.45, p0.y, nn.map((t) => t * s), col, PLAIN, [0, 0]), b.vert(p1.x, y + 0.45, p1.y, nn.map((t) => t * s), col, PLAIN, [0, 0]), b.vert(o0.x, y - 0.1, o0.y, nn.map((t) => t * s), col, PLAIN, [0, 0]), b.vert(o1.x, y - 0.1, o1.y, nn.map((t) => t * s), col, PLAIN, [0, 0])]; if (s > 0) b.quad(v[0], v[1], v[2], v[3]); else b.quad(v[0], v[2], v[1], v[3]); }
        walls(b, [o0, o1], y - 0.32, y - 0.1, col, -1, 0, 0, 0.2, true);
      }
    } else {                                              // flat canopy on slim posts
      const ring = [P, Q, Q.clone().addScaledVector(n, 1.9), P.clone().addScaledVector(n, 1.9)], edge = [P, ring[3], ring[2], Q]; flat(b, ring, y + 0.3, pale); flat(b, ring, y, new THREE.Color(0xe9e6dd), -1); walls(b, edge.slice().reverse(), y, y + 0.3, accent, -1, 0, 0, 0.3, true);
      for (let q = 0, N = Math.max(1, Math.round(L / 5)); q <= N; q++) { const o = ring[3].clone().lerp(ring[2], q / N).addScaledVector(n, -0.15), r = 0.07; walls(b, [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, z]) => new THREE.Vector2(o.x + x, o.y + z)), bd.y, y, new THREE.Color(0xe4e1d8), -1, 0, 0.3); }
    }
  }
}
/** Bell tower with a spire at whichever end of the nave is nearer the course. */
function steeple(b: Batch, q: { x: number; z: number; ux: number; uz: number; l: number }, y0: number, h: number, c: THREE.Color, roof: THREE.Color, courses: Course[]) {
  const ends = [1, -1].map((s) => new THREE.Vector2(q.x + q.ux * s * (q.l - 1.8), q.z + q.uz * s * (q.l - 1.8))), far = (p: THREE.Vector2) => { let m = 1e9; for (const c of courses) for (let i = 0; i < c.n; i += 8) m = Math.min(m, Math.hypot(c.d.x[i] - p.x, c.d.z[i] - p.y)); return m; };
  const at = far(ends[0]) < far(ends[1]) ? ends[0] : ends[1], sq = (r: number) => [[-r, -r], [r, -r], [r, r], [-r, r]].map(([u, v]) => new THREE.Vector2(at.x + q.ux * u - q.uz * v, at.y + q.uz * u + q.ux * v)), base = sq(1.5), H = y0 + h + 2, tip = H + 5.5;
  walls(b, base, y0, H, c, -1, 0); const eave = sq(1.8);
  for (let i = 0; i < 4; i++) { const A = eave[i], B = eave[(i + 1) % 4], n = new THREE.Vector3(B.y - A.y, 1.2, -(B.x - A.x)).normalize().toArray(), v = [b.vert(A.x, H, A.y, n, roof, PLAIN, [0, 0]), b.vert(B.x, H, B.y, n, roof, PLAIN, [0, 0]), b.vert(at.x, tip, at.y, n, roof, PLAIN, [0, 0])]; b.idx.push(v[0], v[2], v[1]); }
}

/** Detailed buildings in 250 m tiles, plus plain blocks for anything tall, which stand in while a tile is too far away to load. */
/** Flats have homes on the ground floor too. Their own style keeps the shader from drawing shop windows and sign bands. */
function flatsWalls(b: Batch, pts: THREE.Vector2[], y0: number, h: number, base: THREE.Color, c: THREE.Color, seed: number) {
  if (h < 4) { walls(b, pts, y0, y0 + h, base, FLATS, seed); return; } walls(b, pts, y0, y0 + 3.35, base, FLATS, seed); walls(b, pts, y0 + 3.35, y0 + h, c, FLATS, seed, 0);
}
/** Stacked balconies: slab, then a railing. */
function balconies(b: Batch, pts: THREE.Vector2[], y0: number, h: number, step: number, c: THREE.Color, white: THREE.Color, rail: THREE.Color, skip: (i: number) => boolean, bay = 0) {
  const o = offset(pts, 1.25), floors = Math.floor(h / step + 0.05);
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length, L = pts[i].distanceTo(pts[j]); if (L < 7 || skip(i)) continue; const n2 = new THREE.Vector2((pts[j].y - pts[i].y) / L, -(pts[j].x - pts[i].x) / L), O = o[i] && n2.multiplyScalar(1.3), n = bay ? Math.max(1, Math.round(L / bay)) : 1;
    for (let k = 0; k < n; k++) {
      const m0 = bay ? (k + 0.5) / n - 2 / L : 1.2 / L, m1 = bay ? (k + 0.5) / n + 2 / L : 1 - 1.2 / L, A = pts[i].clone().lerp(pts[j], m0), B = pts[i].clone().lerp(pts[j], m1), ring = [A, B, B.clone().add(O), A.clone().add(O)], edge = [A, ring[3], ring[2], B];
      for (let f = 1; f < floors; f++) { const y = y0 + f * step; flat(b, ring, y + 0.02, white); flat(b, ring, y - 0.2, c, -1); walls(b, edge, y - 0.2, y + 0.02, white, -1, 0, 0, 0.2, true); walls(b, edge, y + 0.02, y + 1.02, rail, -1, 0, 0, 1, true); }
    }
  }
}

export function buildBuildings(list: Building[], courses: Course[], noise: THREE.Texture): { skyline: THREE.Group; pieces: Piece[] } {
  const g = new THREE.Group(), pieces: Piece[] = [], mat = buildingMaterial(noise), tiles = new Map<string, [Building, number][]>(), white = new THREE.Color(0xf1efe8), rail = new THREE.Color(0xdfe3e4);
  const near = (x: number, z: number) => { let m = 1e9; for (const c of courses) for (let i = 0; i < c.n; i += 10) m = Math.min(m, Math.hypot(c.d.x[i] - x, c.d.z[i] - z)); return m; };
  const outline = (bd: Building) => { const pts: THREE.Vector2[] = []; for (let i = 0; i < bd.p.length; i += 2) pts.push(new THREE.Vector2(bd.p[i], bd.p[i + 1])); return pts; };
  const hex = (s: string) => new THREE.Color(`#${s}`);
  // No two neighbours are quite the same color: each wall is nudged in hue and lightness.
  const paint = (bd: Building, r: () => number) => { const pal = WALLS[bd.s], mark = bd.n && LANDMARK.find(([re]) => re.test(bd.n!)), c = new THREE.Color(mark ? mark[1] : pal[Math.floor(r() * pal.length)]), seed = r(); if (bd.c) c.copy(hex(bd.c)); else if (!mark) c.offsetHSL((r() - 0.5) * 0.05, (r() - 0.35) * 0.16, (r() - 0.6) * 0.1); return { mark, c, seed }; };
  list.forEach((bd, id) => { const key = `${Math.floor(bd.p[0] / 250)},${Math.floor(bd.p[1] / 250)}`; (tiles.get(key) ?? tiles.set(key, []).get(key)!).push([bd, id]); });
  const detail = (tile: [Building, number][]) => { const b = new Batch(); tile.forEach(([bd, id]) => {
    const r = rng(id * 7 + 3), pts = outline(bd), { mark, c, seed } = paint(bd, r), st = STYLE[bd.s], y0 = bd.y;
    const slope = bd.r === "g" || bd.r === "h" || bd.r === "c";
    if (slope) {
      const e = bd.e, church = bd.r === "c", roof = bd.k ? hex(bd.k) : new THREE.Color(ROOFS[Math.floor(r() * ROOFS.length)]), h = e && e.q !== "flats" ? (e.q === "town" || e.floors === 2 ? 5.75 : 2.95) : bd.s === "house" ? Math.max(2.9, Math.min(bd.h * 0.72, 6.5)) : bd.h;
      if (bd.s === "shop") front(b, bd, pts, c, seed, h); else if (e?.q === "flats") flatsWalls(b, pts, y0, h, e.b ? hex(e.b) : c, c, seed); else if (e) pts.forEach((A, i) => { const B = pts[(i + 1) % pts.length], L = A.distanceTo(B) || 1, street = ((B.y - A.y) * e.d[0] - (B.x - A.x) * e.d[1]) / L > 0.75; walls(b, [A, B], y0, y0 + h, c, street ? -1 : STYLE.house, seed, 1.5, h, true); });
      else walls(b, pts, y0, y0 + h, c, church ? 0 : st, seed);
      if (e) { dress(b, e, pts, y0, h, c, roof, seed); if (e.rl) balconies(b, pts, y0, h, 3.35, c, white, hex(e.rl), () => false, 11); }
      if (e?.q === "town") { const [ux, uz] = [e.d[1], -e.d[0]], a = pts.map((p) => p.x * ux + p.y * uz), v = pts.map((p) => p.x * e.d[0] + p.y * e.d[1]), am = (Math.min(...a) + Math.max(...a)) / 2, vm = (Math.min(...v) + Math.max(...v)) / 2; pitched(b, { x: am * ux + vm * e.d[0], z: am * uz + vm * e.d[1], ux, uz, l: (Math.max(...a) - Math.min(...a)) / 2, w: (Math.max(...v) - Math.min(...v)) / 2 }, y0 + h, "g", 0.42, roof, c, white, ROOF, seed, 0.02); flat(b, pts, y0 + h - 0.05, white, -1); return; }
      const parts = rectangles(pts); let top = 0;
      for (const q of parts) top = Math.max(top, pitched(b, q, y0 + h, bd.r === "h" ? "h" : "g", church ? 0.95 : bd.r === "g" ? 0.5 : 0.4, roof, c, white, ROOF, seed));
      flat(b, offset(pts, 0.4), y0 + h - 0.05, white, -1);
      if (church) steeple(b, parts[0], y0, Math.max(top - y0, h) + 1, c, roof, courses);
      return;
    }
    if (bd.s === "house" || bd.s === "shop") {
      const h = bd.s === "shop" ? bd.h : Math.max(3.05, Math.min(bd.h * 0.8, 6.8)), roof = bd.k ? hex(bd.k) : new THREE.Color(0xb9b6ae), cap = bd.a ? hex(bd.a) : white;
      if (bd.s === "shop") front(b, bd, pts, c, seed, h); else walls(b, pts, y0, y0 + h, c, st, seed);
      const inner = offset(pts, -0.3), out = offset(pts, 0.1), P = 0.55;
      walls(b, out, y0 + h - 0.35, y0 + h + P, cap, -1, seed, 0); walls(b, inner.slice().reverse(), y0 + h - 0.3, y0 + h + P, c, -1, seed, 0);
      for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length, y = y0 + h + P, v = [out[i], out[j], inner[i], inner[j]].map((q) => b.vert(q.x, y, q.y, [0, 1, 0], cap, PLAIN, [0, 0])); b.quad(v[0], v[2], v[1], v[3]); }
      flat(b, pts, y0 + h, roof);
      return;
    }
    const dist = near(pts[0].x, pts[0].y), roof = bd.k ? hex(bd.k) : new THREE.Color(0xb9b6ae).multiplyScalar(0.8 + r() * 0.3);
    // An arena is a glazed concourse with a plain white bowl above it.
    if (bd.s === "arena") { walls(b, pts, y0, y0 + 13, c, STYLE.glass, 0.2); walls(b, offset(pts, 0.8), y0 + 13, y0 + bd.h, c, -1, seed, 0); flat(b, offset(pts, 0.8), y0 + 13, c, -1); flat(b, offset(pts, 0.8), y0 + bd.h, white); return; }
    if (bd.e?.q === "flats") flatsWalls(b, pts, y0, bd.h, bd.e.b ? hex(bd.e.b) : c, c, seed); else walls(b, pts, y0, y0 + bd.h, c, st, seed);
    if (dist < 500 && pts.length < 40) {                   // parapet with a visible inner edge and rooftop plant
      const inner = offset(pts, -0.35), P = 0.9;
      walls(b, pts, y0 + bd.h, y0 + bd.h + P, c, -1, seed, 0); walls(b, inner.slice().reverse(), y0 + bd.h, y0 + bd.h + P, c, -1, seed, 0);
      for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length, y = y0 + bd.h + P, v = [pts[i], pts[j], inner[i], inner[j]].map((q) => b.vert(q.x, y, q.y, [0, 1, 0], white, PLAIN, [0, 0])); b.quad(v[0], v[2], v[1], v[3]); }
    }
    flat(b, pts, y0 + bd.h, roof);
    // Real balconies on the taller residential blocks near the course: slab, then a pale railing.
    if (bd.e?.rl) balconies(b, pts, y0, bd.h, 3.35, c, white, hex(bd.e.rl), () => false, 11);
    else if (bd.h > 15 && dist < 420 && pts.length < 30 && (seed < 0.72 || bd.s === "tower") && !mark && bd.s !== "garage" && bd.s !== "glass") {
      balconies(b, pts, y0, bd.h, 3.35, c, white, rail, (i) => (Math.floor(seed * 1000) + i) % 3 === 0);
    }
  }); return b.mesh(mat); };
  // Far away only the tall buildings show, as plain blocks. They are one mesh, and a tile's share of it is blanked out while its buildings are there in detail.
  const plain = new Batch(); let stand: THREE.Mesh | null = null, all = new Uint32Array(0);
  for (const tile of tiles.values()) {
    const from = plain.idx.length;
    for (const [bd, id] of tile) { if (bd.h <= 12) continue; const pts = outline(bd), { c, seed } = paint(bd, rng(id * 7 + 3)); walls(plain, pts, bd.y, bd.y + bd.h, c, bd.e?.q === "flats" ? FLATS : STYLE[bd.s], seed); flat(plain, pts, bd.y + bd.h, white); }
    const size = plain.idx.length - from, shown = (on: boolean) => { if (!stand || !size) return; const index = stand.geometry.index!; if (on) index.array.fill(0, from, from + size); else index.array.set(all.subarray(from, from + size), from); index.addUpdateRange(from, size); index.needsUpdate = true; };
    pieces.push({ ...bounds(tile.map(([bd]) => bd.p), 2), mirror: true, make: () => detail(tile), shown });
  }
  if (plain.idx.length) { all = Uint32Array.from(plain.idx); stand = plain.mesh(mat); stand.castShadow = false; stand.frustumCulled = false; g.add(stand); }
  return { skyline: g, pieces };
}
