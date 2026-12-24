import * as THREE from "three";

/**
 * Paint and lettering. Every point of a bike carries an ink: a color and a finish. Colors named by their part in the
 * design ("frame", "accent") change with the team; the shape is shared. Lettering is drawn on one small picture per bike.
 */
export type Color = "frame" | "accent" | "ink" | "shade" | `#${string}`;
/** gloss: painted and lacquered. matte and satin: no lacquer. metallic: fine flakes under lacquer. pearl: coarser ones. carbon: bare and lacquered, raw: bare and matte. */
export type Finish = "gloss" | "satin" | "matte" | "metallic" | "pearl" | "carbon" | "raw" | "rubber" | "metal" | "polished" | "anodized";
/** Roughness, metalness, lacquer, and flakes (above 0) or weave (below 0). */
const FINISH: Record<Finish, [number, number, number, number]> = {
  gloss: [0.42, 0, 1, 0], satin: [0.42, 0.02, 0.15, 0], matte: [0.62, 0, 0, 0], metallic: [0.38, 0.45, 1, 0.5], pearl: [0.36, 0.25, 1, 0.9], carbon: [0.40, 0.12, 0.9, -1], raw: [0.55, 0.1, 0.05, -1],
  rubber: [0.88, 0, 0, 0], metal: [0.36, 0.85, 0, 0], polished: [0.2, 0.95, 0, 0], anodized: [0.38, 0.6, 0.1, 0],
};
export interface Flat { c: Color; f: Finish }
export interface Mixed { a: Flat; b: Flat; k: number }
export type Ink = Flat | Mixed;
export const ink = (c: Color, f: Finish = "gloss"): Flat => ({ c, f });
export const mix = (a: Ink, b: Ink, k: number): Ink => (k <= 0 || !("c" in a) || !("c" in b) ? a : k >= 1 ? b : { a, b, k });
/** Inks that hardly change from bike to bike. */
export const INK = { carbon: ink("#17181b", "carbon"), raw: ink("#1a1b1e", "raw"), black: ink("#121316", "gloss"), matte: ink("#17181b", "matte"), satin: ink("#1b1c20", "satin"), tape: ink("#1b1c1f", "rubber"), hood: ink("#1d1e21", "rubber"), tread: ink("#1b1b1c", "rubber"), tan: ink("#b98a4c", "rubber"), steel: ink("#b4b9bd", "metal"), alloy: ink("#83888d", "metal"), dark: ink("#3a3d42", "anodized"), chain: ink("#9a9da0", "metal"), rotor: ink("#b9bdc0", "polished") } as const;

export interface Palette { frame: string; accent: string }
const luma = (c: THREE.Color) => c.r * 0.3 + c.g * 0.6 + c.b * 0.1;
/** Colors by name. "ink" is what lettering on the frame color needs to be read, "shade" a deeper frame color. */
export function named(p: Palette): (c: Color) => THREE.Color {
  const frame = new THREE.Color(p.frame), accent = new THREE.Color(p.accent), text = luma(frame) > 0.22 ? new THREE.Color("#141519") : new THREE.Color("#f1f2f2"), shade = frame.clone().multiplyScalar(0.45);
  return (c) => (c === "frame" ? frame : c === "accent" ? accent : c === "ink" ? text : c === "shade" ? shade : new THREE.Color(c));
}
/** A color as CSS, for drawing lettering. */
export const css = (p: Palette, c: Color) => (c.startsWith("#") ? c : `#${named(p)(c).getHexString()}`);

/** Collects points and triangles, each point with its ink and its place on the lettering picture. */
export class Skin {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private inks: Ink[] = []; private idx: number[] = [];
  get count() { return this.inks.length; }
  get triangles() { return this.idx.length / 3; }
  vertex(p: THREE.Vector3, n: THREE.Vector3, i: Ink, u = -1, v = -1) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v); this.inks.push(i); return this.inks.length - 1; }
  /** A triangle. It is turned to face the way its points do. */
  face(a: number, b: number, c: number) {
    const P = this.pos, N = this.nor, e = (i: number, j: number, k: number) => P[j * 3 + k] - P[i * 3 + k], x = e(a, b, 1) * e(a, c, 2) - e(a, b, 2) * e(a, c, 1), y = e(a, b, 2) * e(a, c, 0) - e(a, b, 0) * e(a, c, 2), z = e(a, b, 0) * e(a, c, 1) - e(a, b, 1) * e(a, c, 0); if (x * x + y * y + z * z < 1e-20) return;
    const way = x * (N[a * 3] + N[b * 3] + N[c * 3]) + y * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + z * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]); if (way < 0) this.idx.push(a, c, b); else this.idx.push(a, b, c);
  }
  /** A mirror image, on the other side of the bike, of everything from this point and this triangle on. */
  mirror(from: number, triangle: number) {
    const by = this.count - from, tris = this.idx.length; for (let i = from, n = this.count; i < n; i++) { const k = i * 3; this.pos.push(-this.pos[k], this.pos[k + 1], this.pos[k + 2]); this.nor.push(-this.nor[k], this.nor[k + 1], this.nor[k + 2]); this.uv.push(this.uv[i * 2], this.uv[i * 2 + 1]); this.inks.push(this.inks[i]); }
    for (let i = triangle * 3; i < tris; i += 3) this.idx.push(this.idx[i] + by, this.idx[i + 2] + by, this.idx[i + 1] + by);
  }
  /** A simple shape from three.js. */
  add(g: THREE.BufferGeometry, i: Ink, m?: THREE.Matrix4) {
    const x = m ? g.clone().applyMatrix4(m) : g, P = x.attributes.position, N = x.attributes.normal, base = this.count, p = new THREE.Vector3(), n = new THREE.Vector3(); for (let k = 0; k < P.count; k++) this.vertex(p.fromBufferAttribute(P, k), n.fromBufferAttribute(N, k), i);
    const q = x.index; for (let k = 0; k < (q ? q.count : P.count); k += 3) this.face(base + (q ? q.getX(k) : k), base + (q ? q.getX(k + 1) : k + 1), base + (q ? q.getX(k + 2) : k + 2)); return this;
  }
  /** A surface over a grid. `at` gives the point for both shares, 0 to 1; the surface faces away from `from`, or along `out`. */
  sheet(nu: number, nv: number, at: (u: number, v: number) => THREE.Vector3, i: Ink | ((u: number, v: number) => Ink), facing: (p: THREE.Vector3) => THREE.Vector3, uv?: (u: number, v: number) => [number, number], us?: number[], vs?: number[]) {
    const base = this.count, e = 1e-3, n = new THREE.Vector3(), f = new THREE.Vector3(), U = us ?? Array.from({ length: nu + 1 }, (_, k) => k / nu), W = vs ?? Array.from({ length: nv + 1 }, (_, k) => k / nv);
    for (const u of U) for (const v of W) { const p = at(u, v), a = at(Math.min(1, u + e), v).sub(at(Math.max(0, u - e), v)), b = at(u, Math.min(1, v + e)).sub(at(u, Math.max(0, v - e))); n.copy(a).cross(b); f.copy(facing(p)); if (n.lengthSq() < 1e-22) n.copy(f); n.normalize(); if (n.dot(f) < 0) n.negate(); const q = uv?.(u, v); this.vertex(p, n, typeof i === "function" ? i(u, v) : i, q?.[0], q?.[1]); }
    const w = W.length; for (let a = 0; a < U.length - 1; a++) for (let b = 0; b < w - 1; b++) { const k = base + a * w + b; this.face(k, k + w, k + 1); this.face(k + 1, k + w, k + w + 1); }
  }
  /** Profile turned around the wheel axle (x). Points are [x, radius]; a point given twice makes a sharp edge. */
  turn(points: [number, number][], seg: number, i: Ink | ((k: number) => Ink), centre = new THREE.Vector3()) {
    const runs: [number, number, number][][] = [[]]; points.forEach((p, k) => { const r = runs.at(-1)!, l = r.at(-1); if (l && l[0] === p[0] && l[1] === p[1]) { runs.push([[...p, k]]); return; } r.push([...p, k]); });
    for (const r of runs) { if (r.length < 2) continue; const base = this.count, n = new THREE.Vector3(), p = new THREE.Vector3(); r.forEach(([x, rad, k], j) => { const a = r[Math.max(0, j - 1)], b = r[Math.min(r.length - 1, j + 1)], tx = b[0] - a[0], tr = b[1] - a[1], l = Math.hypot(tx, tr) || 1; for (let q = 0; q <= seg; q++) { const t = (q / seg) * Math.PI * 2; this.vertex(p.set(centre.x + x, centre.y + rad * Math.cos(t), centre.z + rad * Math.sin(t)), n.set(-tr / l, (tx / l) * Math.cos(t), (tx / l) * Math.sin(t)), typeof i === "function" ? i(k) : i); } });
      const w = seg + 1; for (let j = 0; j < r.length - 1; j++) for (let q = 0; q < seg; q++) { const a = base + j * w + q; this.face(a, a + 1, a + w); this.face(a + 1, a + w + 1, a + w); } }
  }
  /** Everything so far, moved. */
  move(m: THREE.Matrix4) { const p = new THREE.Vector3(), r = new THREE.Matrix3().getNormalMatrix(m); for (let i = 0; i < this.pos.length; i += 3) { p.fromArray(this.pos, i).applyMatrix4(m).toArray(this.pos, i); p.fromArray(this.nor, i).applyMatrix3(r).normalize().toArray(this.nor, i); } return this; }
  /** The finished shape. `userData.inks` keeps what is needed to paint it in other colors. */
  build(p: Palette): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), F = new Float32Array(this.count * 4); this.inks.forEach((i, k) => { const a = FINISH["c" in i ? i.f : i.a.f], b = "c" in i ? a : FINISH[i.b.f], m = "c" in i ? 0 : i.k; for (let j = 0; j < 4; j++) F[k * 4 + j] = a[j] + (b[j] - a[j]) * m; });
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute("finish", new THREE.BufferAttribute(F, 4)); g.setIndex(this.idx); g.setAttribute("color", colors(this.inks, p)); g.userData.inks = this.inks; return g;
  }
}
function colors(inks: Ink[], p: Palette) {
  const at = named(p), known = new Map<string, THREE.Color>(), of = (c: Color) => known.get(c) ?? known.set(c, at(c)).get(c)!, v = new Float32Array(inks.length * 3), m = new THREE.Color(); inks.forEach((i, k) => ("c" in i ? of(i.c) : m.copy(of(i.a.c)).lerp(of(i.b.c), i.k)).toArray(v, k * 3)); return new THREE.BufferAttribute(v, 3);
}
/** The same shape in other colors. Only the colors are new; the rest is shared. */
export function repaint(g: THREE.BufferGeometry, p: Palette) { const o = new THREE.BufferGeometry(); for (const k in g.attributes) if (k !== "color") o.setAttribute(k, g.attributes[k]); o.setIndex(g.index); o.setAttribute("color", colors(g.userData.inks as Ink[], p)); o.userData = g.userData; return o; }

/** A piece of lettering or graphics: its size on the bike in mm, and how to draw it. The canvas starts out clear; what stays clear shows the paint below. */
export interface Art { key: string; w: number; h: number; draw(g: CanvasRenderingContext2D, w: number, h: number, css: (c: Color) => string): void }
/** Where every piece of art of a bike sits on its picture. */
export class Sheet {
  readonly spots = new Map<string, [number, number, number, number]>(); private list: Art[];
  constructor(arts: Art[], readonly size: number, most = 2.4) {
    this.list = [...new Map(arts.map((a) => [a.key, a])).values()].sort((a, b) => b.h - a.h); const size_ = size, pad = 3;
    for (let k = most; k > 0.05; k *= 0.94) { let x = pad, y = pad, row = 0, fits = true; this.spots.clear(); for (const a of this.list) { const w = Math.ceil(a.w * k), h = Math.ceil(a.h * k); if (w + 2 * pad > size_) { fits = false; break; } if (x + w + pad > size_) { x = pad; y += row + pad; row = 0; } if (y + h + pad > size_) { fits = false; break; } this.spots.set(a.key, [x, y, w, h]); x += w + pad; row = Math.max(row, h); } if (fits) break; }
  }
  /** Place on the picture for shares across and up a piece of art. */
  uv(key: string, u: number, v: number): [number, number] { const [x, y, w, h] = this.spots.get(key)!, s = this.size; return [(x + 0.5 + u * (w - 1)) / s, 1 - (y + 0.5 + (1 - v) * (h - 1)) / s]; }
  picture(p: Palette, size = this.size): THREE.CanvasTexture {
    const c = document.createElement("canvas"), k = size / this.size; c.width = c.height = size; const g = c.getContext("2d")!, at = (q: Color) => css(p, q);
    for (const a of this.list) { const [x, y, w, h] = this.spots.get(a.key)!; g.save(); g.scale(k, k); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); g.scale(w / a.w, h / a.h); a.draw(g, a.w, a.h, at); g.restore(); }
    // Kept premultiplied and undecoded, so the edges of letters stay clean; the shader undoes both.
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true; t.anisotropy = 8; return t;
  }
}
let blank: THREE.DataTexture | null = null;
/** The one material of everything on a bike: finish by point, lettering from the picture. */
export function paintwork(map?: THREE.Texture): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.05 });
  if (!map && !blank) { blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true; } const sheet = { value: map ?? blank! };
  m.onBeforeCompile = (s) => {
    s.uniforms.sheet = sheet;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 finish; varying vec4 vFin; varying vec2 vSheet; varying vec3 vRest;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvFin=finish; vSheet=uv; vRest=position;")
      // Every point of a bike hangs on one bone, so there is nothing to blend.
      .replace("#include <skinbase_vertex>", "#ifdef USE_SKINNING\nmat4 joint=getBoneMatrix(skinIndex.x);\n#endif").replace("#include <skinnormal_vertex>", "#ifdef USE_SKINNING\nobjectNormal=mat3(joint)*objectNormal;\n#endif").replace("#include <skinning_vertex>", "#ifdef USE_SKINNING\ntransformed=(joint*vec4(transformed,1.)).xyz;\n#endif");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D sheet; varying vec4 vFin; varying vec2 vSheet; varying vec3 vRest; float inkA;").replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
      vec4 word=texture2D(sheet,max(vSheet,0.)); inkA=vSheet.x>=0.?word.a:0.;
      float fine=length(fwidth(vRest));
      if(vFin.w>.01&&fine<.0022){ vec3 q=fract(floor(vRest/.0008)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); diffuseColor.rgb*=1.+(fract((q.x+q.y)*q.z)-.45)*vFin.w*1.1*(1.-smoothstep(.0009,.0022,fine)); }
      if(vFin.w<-.01&&fine<.0025){ vec2 q=vec2(vRest.y+vRest.z,vRest.y-vRest.z+vRest.x*.7)/.0021; float w=step(.5,fract((floor(q.x)+floor(q.y))*.5+.01)); diffuseColor.rgb*=1.+(mix(.0,.55,w)-.12)*-vFin.w*(1.-smoothstep(.0008,.0025,fine)); }
      if(inkA>.004) diffuseColor.rgb=mix(diffuseColor.rgb,sRGBTransferEOTF(vec4(word.rgb/word.a,1.)).rgb,inkA);`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(vFin.x,.30,inkA*.8);").replace("#include <metalnessmap_fragment>", "float metalnessFactor=vFin.y*(1.-inkA);").replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.clearcoat*=vFin.z;");
  };
  m.customProgramCacheKey = () => "bikepaint"; return m;
}

/** Text that fills its box, in the game's own fonts. `slant` in degrees leans it, `narrow` squeezes it, `gap` spreads the letters. */
export function text(key: string, word: string, w: number, h: number, color: Color = "ink", o: { font?: string; slant?: number; gap?: number; edge?: Color; edgeWidth?: number; hollow?: boolean } = {}): Art {
  return { key, w, h, draw(g, W, H, css) {
    const font = o.font ?? "900 100px Arial"; g.font = font; const sk = Math.tan(((o.slant ?? 0) * Math.PI) / 180), gap = o.gap ?? 0; const letters = [...word], ms = letters.map((c) => g.measureText(c)), wide = ms.reduce((a, m) => a + m.width + gap, -gap), up = Math.max(...ms.map((m) => m.actualBoundingBoxAscent)), down = Math.max(...ms.map((m) => m.actualBoundingBoxDescent)), tall = up + down, edge = o.hollow || o.edge ? (o.edgeWidth ?? 6) : 0;
    g.save(); g.transform((W - 1) / (wide + tall * sk + edge * 2), 0, 0, (H - 1) / (tall + edge * 2), 0.5, 0.5); g.translate(edge + down * sk, edge + up); g.transform(1, 0, -sk, 1, 0, 0); g.lineJoin = "round"; let x = 0; letters.forEach((c, i) => { if (edge) { g.strokeStyle = css(o.edge ?? color); g.lineWidth = edge * (o.hollow ? 1 : 2); g.strokeText(c, x, 0); } if (!o.hollow) { g.fillStyle = css(color); g.fillText(c, x, 0); } x += ms[i].width + gap; }); g.restore();
  } };
}
