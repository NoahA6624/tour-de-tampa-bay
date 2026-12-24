import { square } from "./steps";
import * as THREE from "three";
import { asGround } from "./detail";
import type { Course } from "../sim/course";
import type { Aerial } from "./aerial";
import type { Light } from "./sky";
import { HOLES, holeTest, type Holes } from "./holes";
import { waveNormals } from "./noise";
import { surfacePars, useSurfaces } from "./surfaces";
import type { Piece } from "./stream";

export interface SideRoad { w: number; c: string; p: number[] }

/** Finer ground laid into the rest, with photos of its own: where a second course joins the first. */
export interface Fine { /** Which pieces of ground it takes the place of: from column and row, to column and row. */ chunks: [number, number, number, number]; grid: [number, number]; photo: { base: string; grid: [number, number]; size: [number, number]; mid: [number, number] }; cm: Int16Array; veg: THREE.Texture }
/** The ground comes in pieces of about 400 m, each inside one aerial photo: how many there are, and the grid lines between them. */
function pieceGrid({ d }: Course) {
  const [nx, nz] = [0, 1].map((a) => d.aerial[a] * Math.max(1, Math.round(d.size[a] / d.aerial[a] / 400))), cut = (k: number, n: number, a: 0 | 1) => Math.round((k * (d.terrain[a] - 1)) / n);
  return { nx, nz, col: (k: number) => cut(k, nx, 0), row: (k: number) => cut(k, nz, 1) };
}

/** Height lookup on the same grid the terrain mesh uses. */
export class Heights {
  readonly w: number; readonly h: number; private box: [number, number, number, number] | null = null;
  constructor(readonly cm: Int16Array, readonly course: Course, readonly fine: Fine | null = null) {
    [this.w, this.h] = course.d.terrain; if (!fine) return; const g = pieceGrid(course), [i0, j0, i1, j1] = fine.chunks, x = (k: number) => (g.col(k) / (this.w - 1) - 0.5) * course.d.size[0], z = (k: number) => (g.row(k) / (this.h - 1) - 0.5) * course.d.size[1]; this.box = [x(i0), z(j0), x(i1), z(j1)];
  }
  /** Where the lines of the finer grid run between two spots, both ends included. */
  lines(from: number, to: number, axis: 0 | 1): number[] { const a = this.box![axis], n = this.fine!.grid[axis] - 1, step = (this.box![axis + 2] - a) / n, out = [from]; for (let k = Math.max(0, Math.ceil((from - a) / step)); k <= n && a + k * step < to; k++) if (a + k * step > from + 0.5 && a + k * step < to - 0.5) out.push(a + k * step); return [...out, to]; }
  at(x: number, z: number): number {
    const o = this.box; if (o && x >= o[0] && x <= o[2] && z >= o[1] && z <= o[3]) {
      const { cm, grid: [w, h] } = this.fine!, u = Math.min(w - 1.001, ((x - o[0]) / (o[2] - o[0])) * (w - 1)), v = Math.min(h - 1.001, ((z - o[1]) / (o[3] - o[1])) * (h - 1)), i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j, k = j * w + i;
      return ((cm[k] * (1 - p) + cm[k + 1] * p) * (1 - q) + (cm[k + w] * (1 - p) + cm[k + w + 1] * p) * q) / 100;
    }
    const [sx, sz] = this.course.d.size;
    const u = Math.min(this.w - 1.001, Math.max(0, (x / sx + 0.5) * (this.w - 1))), v = Math.min(this.h - 1.001, Math.max(0, (z / sz + 0.5) * (this.h - 1)));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, g = (p: number, q: number) => this.cm[q * this.w + p] / 100;
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
  }
}

const detailFrag = /* glsl */ `
  float gd = distance(vWorld, cameraPosition), near = 1. - smoothstep(25., 150., gd);
  float grass = texture2D(veg, (vWorld.xz - mid) / size + .5).r;
  vec4 n1 = texture2D(noiseMap, vWorld.xz * .9), n2 = texture2D(noiseMap, vWorld.xz * .11), n3 = texture2D(noiseMap, vWorld.xz * .013);
  vec3 blur = textureLod(map, vMapUv, mix(4.5, 0., 1. - near)).rgb;
  grass = max(grass, smoothstep(-.012,.012,blur.g-blur.r*.97)*smoothstep(.0,.02,blur.g-blur.b)*.7);          // pale lawns the map of plants misses
  vec3 lawn = mix(vec3(.105,.155,.045), vec3(.20,.235,.085), n2.r*.6+n3.b*.4) * (.62+.55*n1.a+.3*n1.g);
  vec3 turf = mix(surf(2., vWorld.xz*.45), surf(2., vWorld.zx*.17+.3), .35), tint = surfColour(3., vWorld.xz*.55);
  lawn *= mix(vec3(1.), tint, .55*near) * (.45+.55*turf.x);
  vec3 slab = surf(7., vWorld.xz*.3); vec2 slope = mix(slab.yz*.35, turf.yz*.9, smoothstep(.25,.6,grass))*near;
  vec3 paved = (.55+.45*slab.x) * mix(blur, vec3(.36,.35,.33), .35) * (.84+.3*n1.g);
  diffuseColor.rgb = mix(diffuseColor.rgb * mix(1., .82+.36*n2.b, .6), mix(paved, mix(lawn, blur*1.1, .16), smoothstep(.25,.6,grass)), near);
  diffuseColor.rgb *= 1.-.28*wet;
`;

/** Ground near the rider at full detail, in pieces, over one coarse sheet that carries on to the horizon. */
export function buildTerrain(course: Course, hts: Heights, aerial: Aerial, overview: THREE.Texture, veg: THREE.Texture, noise: THREE.Texture, holes: Holes | null = null, sea: [number, number][] = [], near: Aerial | null = null): { far: THREE.Group; pieces: Piece[] } {
  const g = new THREE.Group(), [W, H] = course.d.terrain, [sx, sz] = course.d.size, [ax, az] = course.d.aerial, { fine } = hts;
  const mats = new Map<string, { map: THREE.Texture; mat: THREE.MeshStandardMaterial }>();
  const material = (tile: number, from = aerial, plants = veg, size = [sx, sz], mid = [0, 0]) => {
    const key = `${from.base}${tile}`, map = from.get(tile)!, old = mats.get(key); if (old?.map === map) return old.mat; old?.mat.dispose();
    const m = asGround(new THREE.MeshStandardMaterial({ map, roughness: 0.95 }));
    m.onBeforeCompile = (s) => {
      useSurfaces(s); s.uniforms.veg = { value: plants }; s.uniforms.noiseMap = { value: noise }; s.uniforms.size = { value: new THREE.Vector2(...size) }; s.uniforms.mid = { value: new THREE.Vector2(...mid) };
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWorld;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWorld = position;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWorld; uniform sampler2D veg, noiseMap; uniform vec2 size, mid;" + (holes ? `uniform vec4 holes[${HOLES.ground}];` : "") + surfacePars).replace("#include <normal_fragment_maps>", "normal = normalize(normal + mat3(viewMatrix)*vec3(slope.x, 0., slope.y));").replace("#include <map_fragment>", "#include <map_fragment>\n" + (holes ? holeTest("holes", HOLES.ground, 6.2, "vWorld.xz") : "") + detailFrag); if (holes) s.uniforms.holes = holes.ground;
    };
    m.customProgramCacheKey = () => (holes ? "terrain-open" : "terrain"); mats.set(key, { map, mat: m });
    return m;
  };
  /** Grid of heights from (i0,j0) to (i1,j1), taking every `st`-th point. */
  const sheet = (i0: number, i1: number, j0: number, j1: number, st: number, uvOf: (u: number, v: number) => [number, number]) => {
    const cols: number[] = [], rows: number[] = []; for (let i = i0; i < i1; i += st) cols.push(i); cols.push(i1); for (let j = j0; j < j1; j += st) rows.push(j); rows.push(j1);
    return mesh(cols.length, rows.length, (i, j) => { const u = cols[i] / (W - 1), v = rows[j] / (H - 1); return [(u - 0.5) * sx, hts.cm[rows[j] * W + cols[i]] / 100, (v - 0.5) * sz, ...uvOf(u, v)]; });
  };
  /** `at` gives a point of the grid: x, height, z and where it is on the photo. */
  const mesh = (w: number, h: number, at: (i: number, j: number) => [number, number, number, number, number]) => {
    const pos = new Float32Array(w * h * 3), uv = new Float32Array(w * h * 2), idx: number[] = [];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, [x, y, z, u, v] = at(i, j); pos.set([x, y, z], k * 3); uv.set([u, v], k * 2);
      if (i && j) {
        const a = k - w - 1, b = k - w, c = k - 1;
        if (Math.max(y, pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1]) > -1.5) idx.push(a, c, b, b, c, k);   // open water needs no sea bed
      }
    }
    if (!idx.length) return null;
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals(); return geo;
  };
  const { nx: SX, nz: SZ, col, row } = pieceGrid(course);
  const have = new Uint8Array(SX * SZ), mask = new THREE.DataTexture(have, SX, SZ, THREE.RedFormat); mask.unpackAlignment = 1; mask.needsUpdate = true;
  const pieces: Piece[] = [];
  /** A piece of the finer ground, cut where one of its photos ends and the next begins. */
  const closer = (i0: number, i1: number, j0: number, j1: number) => {
    const { photo: { grid, size, mid }, veg: plants } = fine!, span = (a: 0 | 1, from: number, to: number) => { const w = size[a] / grid[a], o = mid[a] - size[a] / 2, out: [number, number, number][] = []; for (let k = 0; k < grid[a]; k++) { const p = Math.max(from, o + k * w), q = Math.min(to, o + (k + 1) * w); if (q - p > 0.01) out.push([k, p, q]); } return out; }, X = (i: number) => (i / (W - 1) - 0.5) * sx, Z = (j: number) => (j / (H - 1) - 0.5) * sz;
    return span(1, Z(j0), Z(j1)).flatMap(([tj, z0, z1]) => span(0, X(i0), X(i1)).map(([ti, x0, x1]) => ({ tile: tj * grid[0] + ti, make: () => {
      const xs = hts.lines(x0, x1, 0), zs = hts.lines(z0, z1, 1), geo = mesh(xs.length, zs.length, (i, j) => [xs[i], hts.at(xs[i], zs[j]), zs[j], ((xs[i] - mid[0]) / size[0] + 0.5) * grid[0] - ti, 1 - (((zs[j] - mid[1]) / size[1] + 0.5) * grid[1] - tj)]); if (!geo) return null;
      const m = new THREE.Mesh(geo, material(tj * grid[0] + ti, near!, plants, size, mid)); m.receiveShadow = true; return m;
    } })));
  };
  for (let cj = 0; cj < SZ; cj++) for (let ci = 0; ci < SX; ci++) {
    const i0 = col(ci), i1 = col(ci + 1), j0 = row(cj), j1 = row(cj + 1), ti = Math.floor((ci * ax) / SX), tj = Math.floor((cj * az) / SZ), tile = tj * ax + ti;
    const c = fine?.chunks, parts = c && near && ci >= c[0] && ci < c[2] && cj >= c[1] && cj < c[3] ? closer(i0, i1, j0, j1) : null;
    pieces.push({
      x: ((ci + 0.5) / SX - 0.5) * sx, z: ((cj + 0.5) / SZ - 0.5) * sz, r: Math.hypot(sx / SX, sz / SZ) / 2, ready: () => (parts ? parts.every((q) => near!.get(q.tile)) : !!aerial.get(tile)),
      make: () => { if (parts) { const o = new THREE.Group(); for (const q of parts) { const m = q.make(); if (m) o.add(m); } return o; } const geo = sheet(i0, i1, j0, j1, 1, (u, v) => [u * ax - ti, 1 - (v * az - tj)]); if (!geo) return null; const m = new THREE.Mesh(geo, material(tile)); m.receiveShadow = true; return m; },
      shown: (on) => { have[cj * SX + ci] = on ? 255 : 0; mask.needsUpdate = true; },
    });
  }
  const coarse = sheet(0, W - 1, 0, H - 1, 6, (u, v) => [u, 1 - v]);
  if (coarse) {
    coarse.addEventListener("dispose", () => mask.dispose());
    const m = asGround(new THREE.MeshStandardMaterial({ map: overview, roughness: 0.95 }));
    // The coarse sheet steps aside wherever the detailed ground is loaded.
    m.onBeforeCompile = (s) => { s.uniforms.mask = { value: mask }; if (holes) s.uniforms.holes = holes.ground; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWorld;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWorld = position;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWorld; uniform sampler2D mask;" + (holes ? `uniform vec4 holes[${HOLES.ground}];` : "")).replace("#include <map_fragment>", (holes ? holeTest("holes", HOLES.ground, 6.2, "vWorld.xz") : "") + "{ vec2 q=vec2(vMapUv.x,1.-vMapUv.y), e=vec2(.0012,.0006); if (min(texture2D(mask,q+e).r,texture2D(mask,q-e).r)>.5) discard; }\n#include <map_fragment>"); };
    m.customProgramCacheKey = () => (holes ? "coarse-open" : "coarse");
    g.add(new THREE.Mesh(coarse, m));
  }
  // The mainland carries on beyond the mapped area.
  const far = asGround(new THREE.MeshStandardMaterial({ color: 0x4d5a3c, roughness: 1 }));
  for (const [x, z, w, d] of [[-sx / 2 - 3000, 0, 6000, sz + 9000], [-sx / 4, sz / 2 + 2500, sx / 2, 5000], [-sx / 8, -sz / 2 - 2500, sx * 0.75, 5000]]) {
    if (sea.some(([a, b]) => Math.abs(a - x) < w / 2 && Math.abs(b - z) < d / 2)) continue;      // a bridge crosses the water here
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 4, d), far); m.position.set(x, 0.4, z); g.add(m);
  }
  return { far: g, pieces };
}

let waves: THREE.DataTexture | null = null;
/**
 * The bay. Ripples at three scales tilt a mirror that shows the real skyline (from a second, upside-down camera) and
 * the painted sky; looking down you see into green, shallow water near the sea walls.
 */
export function* buildWater(course: Course, hts: Heights, sky: THREE.Texture, sun: THREE.Vector3, haze: THREE.Color, holes: Holes | null = null) {
  const [W, H] = course.d.terrain, [sx, sz] = course.d.size; let m = new Float32Array(hts.cm.length); for (let i = 0; i < m.length; i++) m[i] = hts.cm[i] > 0 ? 1 : 0; yield;
  for (let pass = 0; pass < 2; pass++) for (const [st, len, lines, jump] of [[1, W, H, W], [W, H, W, 1]]) { const o = new Float32Array(m.length), R = 5; for (let l = 0; l < lines; l++) { if (l % 64 === 0) yield; let sum = 0; const g = (i: number) => m[l * jump + Math.max(0, Math.min(len - 1, i)) * st]; for (let i = -R; i <= R; i++) sum += g(i); for (let i = 0; i < len; i++) { o[l * jump + i * st] = sum / (2 * R + 1); sum += g(i + R + 1) - g(i - R); } } m = o; }
  const px8 = new Uint8Array(m.length); for (let i = 0; i < m.length; i++) px8[i] = m[i] * 255; const shore = new THREE.DataTexture(px8, W, H, THREE.RedFormat); shore.unpackAlignment = 1; shore.minFilter = shore.magFilter = THREE.LinearFilter; shore.needsUpdate = true; yield;
  const target = new THREE.WebGLRenderTarget(960, 540, { type: THREE.HalfFloatType }), cam = new THREE.PerspectiveCamera(), vp = new THREE.Matrix4(); cam.layers.set(1);
  const uniforms = { waves: { value: (waves ??= waveNormals()) }, sky: { value: sky }, shore: { value: shore }, mirror: { value: target.texture }, useMirror: { value: 0 }, vp: { value: vp }, t: { value: 0 }, sun: { value: sun }, haze: { value: haze }, glint: { value: new THREE.Color(1, 0.86, 0.66) }, fog: { value: 0.00022 }, size: { value: new THREE.Vector2(sx, sz) }, ...(holes ? { holes: holes.water } : {}) };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: "varying vec3 w; varying vec4 q; uniform mat4 vp; void main(){ w=(modelMatrix*vec4(position,1.)).xyz; q=vp*vec4(w,1.); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }", fragmentShader: /* glsl */ `
    varying vec3 w; varying vec4 q; uniform sampler2D waves,sky,shore,mirror; uniform float t,useMirror,fog; uniform vec3 sun,haze,glint; uniform vec2 size; ${holes ? `uniform vec4 holes[${HOLES.water}];` : ""}
    vec2 W(vec2 p){ return texture2D(waves,p).xy*2.-1.; }
    vec3 S(vec3 d){ return textureLod(sky, vec2(atan(d.z,d.x)*.15915494+.5, asin(clamp(d.y,.004,1.))*.31830989+.5),0.).rgb; }
    void main(){
      ${holes ? holeTest("holes", HOLES.water, 5.8, "w.xz") : ""}vec3 e=cameraPosition-w; float dist=length(e); vec3 v=e/dist; vec2 p=w.xz;
      // wind sea, chop and fine ripples travelling at their own speeds; gusts leave smoother and rougher patches
      vec2 big=W(p*.021+t*vec2(.010,.006))+W(p*.034-t*vec2(.007,.011)), mid=W(p*.11+t*vec2(-.021,.017))+W(p*.17+t*vec2(.026,.012)), fine=W(p*.61+t*vec2(.06,-.045))+W(p*.93-t*vec2(.05,.07));
      float gust=.55+.75*smoothstep(-.25,.35,W(p*.0031+t*.0012).x), near=1./(1.+dist*.018), mdl=1./(1.+dist*.0045);
      vec2 s=(big*.055*mix(.5,1.,mdl)+mid*.075*mdl+fine*.085*near)*gust; vec3 n=normalize(vec3(s.x,1.,s.y));
      float nv=max(dot(n,v),.02), F=.02+.98*pow(1.-nv,5.); F=mix(F,min(F,.62),.6);
      vec3 r=reflect(-v,n); r.y=abs(r.y); vec3 rs=S(r);
      vec2 uv=q.xy/q.w+s*vec2(.9,1.6)*(.35+.65*near); vec4 mi=vec4(0.); if(useMirror>.5&&uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.) mi=(texture2D(mirror,uv)*2.+texture2D(mirror,uv+vec2(0.,.012))+texture2D(mirror,uv-vec2(0.,.012)))*.25;
      vec3 refl=rs*(1.-mi.a)+mi.rgb;
      float sh=smoothstep(.02,.62,texture2D(shore,p/size+.5).r), lit=.75+.5*s.x*3.;
      vec3 body=mix(vec3(.010,.062,.074),vec3(.050,.128,.098),sh)*lit; body+=vec3(.012,.05,.045)*max(0.,s.x+s.y)*2.;       // light through the wave backs
      vec3 c=mix(body,refl,F);
      float g=max(dot(r,sun),0.); c+=glint*(pow(g,900.)*22.+pow(g,120.)*.55)*(1.-mi.a);
      float cap=smoothstep(.78,.98,texture2D(waves,p*.047+t*.006).x*.6+texture2D(waves,p*.29-t*.02).y*.5)*gust; c=mix(c,vec3(.75,.8,.8),cap*.16*mdl);
      c=mix(haze,c,exp(-dist*dist*fog*fog)); gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(24000, 24000).rotateX(-Math.PI / 2), mat), up = new THREE.Vector3(), look = new THREE.Vector3(), clear = new THREE.Color(); let odd = false;
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  // Where the water is, in squares of 100 m: far inland there is nothing to mirror, so that view is not drawn at all.
  const wet = new Set<number>(); for (let j = 0; j < H; j += 2) { if (j % 64 === 0) yield; const b = Math.floor(((j / (H - 1) - 0.5) * sz) / 100); for (let i = 0; i < W; i += 2) if (hts.cm[j * W + i] < 0) wet.add(square(Math.floor(((i / (W - 1) - 0.5) * sx) / 100), b)); }
  let px = 1e9, pz = 1e9; const pools: number[] = [];   // middles of the wet squares within 1.2 km
  /** Whether any water is in front of the camera. Looking inland, the mirror is not drawn either. */
  const inView = (x: number, z: number, dx: number, dz: number, half: number) => {
    if (!wet.size) return false; const a = Math.floor(x / 100), b = Math.floor(z / 100);
    if (Math.hypot(x - px, z - pz) >= 50) { px = x; pz = z; pools.length = 0; for (let i = a - 12; i <= a + 12; i++) for (let j = b - 12; j <= b + 12; j++) if (wet.has(square(i, j))) pools.push((i + 0.5) * 100, (j + 0.5) * 100); }
    const h = Math.hypot(dx, dz); if (h < 0.5) return pools.length > 0;   // looking steeply up or down
    for (let i = 0; i < pools.length; i += 2) { const u = pools[i] - x, v = pools[i + 1] - z, d = Math.hypot(u, v); if (d < 150 || Math.acos(Math.max(-1, Math.min(1, (u * dx + v * dz) / d / h))) < half + Math.asin(75 / d)) return true; } return false;
  };
  return {
    mesh, mist(f: number) { uniforms.fog.value = f; }, free() { target.dispose(); shore.dispose(); mesh.geometry.dispose(); mat.dispose(); }, light(map: THREE.Texture, l: Light) { uniforms.sky.value = map; uniforms.fog.value = l.fog; uniforms.glint.value.copy(l.sun).multiplyScalar((l.power / 4.4) * (1 - l.gloom)); }, tick: (t: number) => { uniforms.t.value = t; },
    /** Draws the upside-down view on every second frame; ripples hide the difference. */
    reflect(r: THREE.WebGLRenderer, scene: THREE.Scene, c: THREE.PerspectiveCamera) {
      c.getWorldDirection(look); if (!inView(c.position.x, c.position.z, look.x, look.z, Math.atan(Math.tan((c.fov * Math.PI) / 360) * Math.hypot(1, c.aspect)))) { uniforms.useMirror.value = 0; return; }
      odd = !odd; if (!odd && uniforms.useMirror.value) return; uniforms.useMirror.value = 1;
      cam.fov = c.fov; cam.aspect = c.aspect; cam.near = 1; cam.far = 3500; cam.updateProjectionMatrix(); c.getWorldDirection(look); cam.position.copy(c.position).setY(-c.position.y); up.set(0, 1, 0).applyQuaternion(c.quaternion); cam.up.set(up.x, -up.y, up.z); look.y *= -1; cam.lookAt(look.add(cam.position)); cam.updateMatrixWorld();
      vp.multiplyMatrices(bias, cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      const old = r.getRenderTarget(), a = r.getClearAlpha(), sh = r.shadowMap.autoUpdate, env = r.toneMapping; r.getClearColor(clear); r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(target); r.setClearColor(0, 0); r.clear(); r.render(scene, cam); r.setRenderTarget(old); r.setClearColor(clear, a); r.shadowMap.autoUpdate = sh; r.toneMapping = env;
    },
  };
}
