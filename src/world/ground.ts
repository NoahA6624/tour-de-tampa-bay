import * as THREE from "three";
import type { Course } from "../sim/course";
import { waveNormals } from "./noise";

export interface SideRoad { w: number; c: string; p: number[] }

/** Height lookup on the same grid the terrain mesh uses. */
export class Heights {
  readonly w: number; readonly h: number;
  constructor(readonly cm: Int16Array, readonly course: Course) { [this.w, this.h] = course.d.terrain; }
  at(x: number, z: number): number {
    const [sx, sz] = this.course.d.size;
    const u = Math.min(this.w - 1.001, Math.max(0, (x / sx + 0.5) * (this.w - 1))), v = Math.min(this.h - 1.001, Math.max(0, (z / sz + 0.5) * (this.h - 1)));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, g = (p: number, q: number) => this.cm[q * this.w + p] / 100;
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
  }
}

const detailFrag = /* glsl */ `
  float gd = distance(vWorld, cameraPosition), near = 1. - smoothstep(25., 150., gd);
  float grass = texture2D(veg, vWorld.xz / size + .5).r;
  vec4 n1 = texture2D(noiseMap, vWorld.xz * .9), n2 = texture2D(noiseMap, vWorld.xz * .11), n3 = texture2D(noiseMap, vWorld.xz * .013);
  vec3 blur = textureLod(map, vMapUv, mix(4.5, 0., 1. - near)).rgb;
  vec3 lawn = mix(vec3(.105,.155,.045), vec3(.20,.235,.085), n2.r*.6+n3.b*.4) * (.62+.55*n1.a+.3*n1.g);
  vec3 paved = mix(blur, vec3(.36,.35,.33), .35) * (.84+.3*n1.g);
  diffuseColor.rgb = mix(diffuseColor.rgb * mix(1., .82+.36*n2.b, .6), mix(paved, mix(lawn, blur*1.1, .28), smoothstep(.25,.6,grass)), near);
`;

export function buildTerrain(course: Course, hts: Heights, aerial: THREE.Texture[], veg: THREE.Texture, noise: THREE.Texture): THREE.Group {
  const g = new THREE.Group(), [W, H] = course.d.terrain, [sx, sz] = course.d.size, [ax, az] = course.d.aerial;
  const mats = aerial.map((map) => {
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.95 });
    m.onBeforeCompile = (s) => {
      s.uniforms.veg = { value: veg }; s.uniforms.noiseMap = { value: noise }; s.uniforms.size = { value: new THREE.Vector2(sx, sz) };
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWorld;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWorld = position;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWorld; uniform sampler2D veg, noiseMap; uniform vec2 size;").replace("#include <map_fragment>", "#include <map_fragment>\n" + detailFrag);
    };
    m.customProgramCacheKey = () => "terrain";
    return m;
  });
  const SX = 6, SZ = 9;                                   // chunks, for view culling; each lies inside one aerial tile
  for (let cj = 0; cj < SZ; cj++) for (let ci = 0; ci < SX; ci++) {
    const i0 = Math.round((ci * (W - 1)) / SX), i1 = Math.round(((ci + 1) * (W - 1)) / SX), j0 = Math.round((cj * (H - 1)) / SZ), j1 = Math.round(((cj + 1) * (H - 1)) / SZ);
    const w = i1 - i0 + 1, h = j1 - j0 + 1, pos = new Float32Array(w * h * 3), uv = new Float32Array(w * h * 2), idx: number[] = [];
    const ti = Math.floor((ci * ax) / SX), tj = Math.floor((cj * az) / SZ);
    let any = false;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, u = (i + i0) / (W - 1), v = (j + j0) / (H - 1), y = hts.cm[(j + j0) * W + i + i0] / 100;
      pos.set([(u - 0.5) * sx, y, (v - 0.5) * sz], k * 3); uv.set([u * ax - ti, 1 - (v * az - tj)], k * 2);
      if (i && j) {
        const a = k - w - 1, b = k - w, c = k - 1, ys = [a, b, c].map((q) => pos[q * 3 + 1]);
        if (Math.max(y, ...ys) > -1.5) { idx.push(a, c, b, b, c, k); any = true; }   // open water needs no sea bed
      }
    }
    if (!any) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mats[tj * ax + ti]); mesh.receiveShadow = true; g.add(mesh);
  }
  // The mainland carries on beyond the mapped area.
  const far = new THREE.MeshStandardMaterial({ color: 0x4d5a3c, roughness: 1 });
  for (const [x, z, w, d] of [[-sx / 2 - 3000, 0, 6000, sz + 9000], [-sx / 4, sz / 2 + 2500, sx / 2, 5000], [-sx / 8, -sz / 2 - 2500, sx * 0.75, 5000]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 4, d), far); m.position.set(x, 0.4, z); g.add(m);
  }
  return g;
}

export function buildWater(): { mesh: THREE.Mesh; tick(t: number): void } {
  const n = waveNormals(); n.repeat.set(900, 900);
  const mat = new THREE.MeshStandardMaterial({ color: 0x0f3b45, roughness: 0.13, metalness: 0.0, normalMap: n, normalScale: new THREE.Vector2(0.42, 0.42), envMapIntensity: 1.25 });
  const time = { value: 0 };
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uTime;")
      // two layers sliding across each other, flattening with distance so the horizon does not shimmer
      .replace("#include <normal_fragment_maps>", `vec2 wuv = vNormalMapUv;
        vec3 wa = texture2D(normalMap, wuv + vec2(uTime*.021, uTime*.013)).xyz*2.-1., wb = texture2D(normalMap, wuv*.37 - vec2(uTime*.011, uTime*.017)).xyz*2.-1.;
        float calm = 1./(1.+length(vViewPosition)*.012);
        vec3 mapN = normalize(vec3((wa.xy+wb.xy)*normalScale*calm, 1.));
        normal = normalize(tbn * mapN);`);
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2), mat);
  mesh.position.y = 0; mesh.receiveShadow = false;
  return { mesh, tick: (t) => { time.value = t; } };
}
