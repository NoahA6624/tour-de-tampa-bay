import * as THREE from "three";
import { EDGE, type Mark, type Shape } from "./shell";

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
/** Colors and finish of one helmet. `art` fills the shape's marks in the same order; three fit, and the first gets the most pixels. */
export interface Coat { shell: string; a?: string; b?: string; /** The third color is a foil that changes with the angle. */ foil?: boolean; matte?: boolean; visor?: string; art: readonly Draw[] }

/** A word stretched to fill its box. `lean` slants it, `air` spaces the letters. */
export function word(t: string, color: string, o: { font?: string; lean?: number; air?: number; rim?: string } = {}): Draw {
  return (g, w, h) => {
    g.save(); g.font = `${o.font ?? "900"} 200px Arial`; (g as { letterSpacing?: string }).letterSpacing = `${o.air ?? 0}px`; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.lineJoin = "round";
    const m = g.measureText(t), tall = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent, wide = m.actualBoundingBoxRight + m.actualBoundingBoxLeft - (o.air ?? 0), lean = o.lean ?? 0, pad = 0.05, sx = (w * (1 - 2 * pad)) / (wide + Math.abs(lean) * tall), sy = (h * (1 - 2 * pad)) / tall;
    g.translate(w * pad, h * (1 - pad)); g.scale(sx, sy); g.transform(1, 0, -lean, 1, 0, 0); g.translate(m.actualBoundingBoxLeft + (lean < 0 ? -lean * tall : 0), -m.actualBoundingBoxDescent); if (o.rim) { g.strokeStyle = o.rim; g.lineWidth = 26; g.strokeText(t, 0, 0); } g.fillStyle = color; g.fillText(t, 0, 0); g.restore();
  };
}
/** A name in a rounded plate. */
export const plate = (t: string, color: string, back: string): Draw => (g, w, h) => {
  g.fillStyle = color; g.beginPath(); g.roundRect(w * 0.02, h * 0.04, w * 0.96, h * 0.92, h * 0.42); g.fill(); g.fillStyle = back; g.beginPath(); g.roundRect(w * 0.045, h * 0.13, w * 0.91, h * 0.74, h * 0.34); g.fill();
  g.save(); g.translate(w * 0.1, h * 0.22); word(t, color)(g, w * 0.8, h * 0.56); g.restore();
};

const AXES = { side: 0, front: 1, back: 2, top: 3 } as const, WIDE = 1024, TALL = 512;
/** Each mark's own part of the picture: x, y, width and height as shares. */
const SPOTS = [[0, 0.5, 1, 0.5], [0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5]] as const;
export function sheet(coat: Coat) {
  const c = document.createElement("canvas"); c.width = WIDE; c.height = TALL; const g = c.getContext("2d")!;
  coat.art.slice(0, 3).forEach((draw, i) => { const [x, y, w, h] = SPOTS[i]; g.save(); g.translate(x * WIDE + 6, (1 - y - h) * TALL + 6); draw(g, w * WIDE - 12, h * TALL - 12); g.restore(); });
  const t = new THREE.CanvasTexture(c); t.premultiplyAlpha = true; t.anisotropy = 8; return t;
}

/**
 * One material for shell, padding, straps, visor and glasses. The edges between them are worked out per pixel from the
 * distances stored in the shape, so they stay sharp however close the camera comes. `art` is the lettering from `sheet`.
 */
export function helmetMaterial(s: Shape, coat: Coat, art: THREE.Texture, lens: string, trial: boolean) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: coat.matte ? 0.52 : 0.2, clearcoat: coat.matte ? 0.12 : 1, clearcoatRoughness: coat.matte ? 0.45 : 0.05, side: trial ? THREE.FrontSide : THREE.DoubleSide }), C = (v: string) => ({ value: new THREE.Color(v) }), marks: readonly Mark[] = (s.marks ?? []).slice(0, 3), k = Math.PI / 180;
  const u = {
    cShell: C(coat.shell), cA: C(coat.a ?? coat.shell), cB: C(coat.b ?? coat.shell), cLens: C(trial ? coat.visor ?? lens : lens), foil: { value: coat.foil ? 1 : 0 }, art: { value: art }, mSpot: { value: SPOTS.map((q) => new THREE.Vector4(...q)) },
    mBox: { value: [0, 1, 2].map((i) => (marks[i] ? new THREE.Vector4(...marks[i].at, ...marks[i].size).multiplyScalar(0.001) : new THREE.Vector4(0, 0, 1, 1))) }, mHow: { value: [0, 1, 2].map((i) => (marks[i] ? new THREE.Vector2(AXES[marks[i].on], (marks[i].tilt ?? 0) * k) : new THREE.Vector2(-1, 0))) },
  };
  m.onBeforeCompile = (g) => {
    Object.assign(g.uniforms, u);
    g.vertexShader = g.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 mark; varying vec4 vMark; varying vec3 vRest, vOut;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvMark=mark; vRest=position; vOut=normal;");
    g.fragmentShader = g.fragmentShader.replace("#include <common>", /* glsl */ `#include <common>
      varying vec4 vMark; varying vec3 vRest, vOut; uniform vec3 cShell,cA,cB,cLens; uniform float foil; uniform sampler2D art; uniform vec4 mBox[3], mSpot[3]; uniform vec2 mHow[3]; float isDark, isLens, isFoil;
      float within(float d){ float e=fwidth(d)*.7+.03; return 1.-smoothstep(-e,e,d); }`)

      .replace("#include <map_fragment>", /* glsl */ `
        vec3 n=normalize(vOut); float strap=step(60.,vMark.x); isDark=max(strap,1.-within(vMark.x-${EDGE})); isLens=within(vMark.w); isFoil=within(vMark.z)*foil;
        vec3 c=mix(mix(cShell,cA,within(vMark.y)),cB,within(vMark.z)); float seen=dot(normalize(vNormal),normalize(vViewPosition));
        c=mix(c,mix(cB,.55+.45*cos(6.2832*(seen*1.6+vRest.z*7.+vRest.y*5.+vec3(0.,.33,.67))),.62),isFoil);
        for(int i=0;i<3;i++){ float on=mHow[i].x; if(on<-.5) continue; float side=vRest.x>0.?1.:-1.;
          vec2 q=on<.5?vec2(-side*vRest.z,vRest.y):on<1.5?vRest.xy:on<2.5?vec2(-vRest.x,vRest.y):vec2(-vRest.x,vRest.z), at=mBox[i].xy; if(on<.5) at.x*=side;
          float t=on<.5?-side*mHow[i].y:mHow[i].y, face=on<.5?side*n.x:on<1.5?n.z:on<2.5?-n.z:n.y; q-=at; q=vec2(cos(t)*q.x+sin(t)*q.y,cos(t)*q.y-sin(t)*q.x)/mBox[i].zw+.5;
          vec4 d=texture2D(art,mSpot[i].xy+clamp(q,.004,.996)*mSpot[i].zw); if(all(greaterThan(q,vec2(0.)))&&all(lessThan(q,vec2(1.)))) c=mix(c,pow(d.rgb/max(d.a,.01),vec3(2.2)),d.a*smoothstep(.2,.36,face)); }
        // Deep in the slots the padding shows as slightly lighter bars.
        float pad=smoothstep(.35,.65,abs(fract(atan(vRest.x,vRest.y+.03)*3.2)-.5)*2.)*smoothstep(8.,13.,vMark.x); c=mix(c,mix(mix(vec3(.010),vec3(.045,.047,.052),pad),vec3(.016,.017,.019),strap),isDark);
        c=mix(c,vec3(.012),(1.-smoothstep(.5,1.4,abs(vMark.w)))*(1.-isDark)); isLens*=1.-isDark; c=mix(c,cLens*2.1+.012,isLens); diffuseColor.rgb=c;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(mix(mix(roughness,.16,isFoil),.92,isDark),.04,isLens);").replace("#include <metalnessmap_fragment>", "float metalnessFactor=max(isLens*.86,isFoil*.55*(1.-isDark));")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.clearcoat*=1.-isDark;");
  };
  m.customProgramCacheKey = () => "helmet"; return m;
}
