import * as THREE from "three";
import type { Kit } from "./kits";
import { letters, printed, stamp } from "./cloth";
import { fitLogo, logo, picture } from "./logos";
import { paint, paintSleeve } from "./patterns";
import { teamInfo, type TitleSponsor } from "./teams";

/** The rider's body: MakeHuman's CC0 mesh, posed and dressed by tools/build_rider.py. */
export const RIDER_BONES = ["pelvis", "waist", "chest", "neck", "head", "clavL", "clavR", "thighL", "thighR", "shinL", "shinR", "footL", "footR", "upperL", "upperR", "foreL", "foreR", "handL", "handR"] as const;
export type RiderBone = (typeof RIDER_BONES)[number];
type P3 = [number, number, number];
interface Meta { scale: number; vertices: number; triangles: number; farTriangles: number; faces: number; eyeVertices: number; eyeTriangles: number; bones: string[]; poses: Record<Pose, { joints: Record<RiderBone | "eyes" | "crown", P3>; headPitch: number }> }
export type Pose = "road" | "tt";
export interface RiderModel { bodies: THREE.BufferGeometry[]; far: THREE.BufferGeometry[]; eyes: THREE.BufferGeometry[]; joints: Record<RiderBone | "eyes" | "crown", THREE.Vector3>; headPitch: number }
const models: Partial<Record<Pose, RiderModel>> = {}; let eyeMap: THREE.Texture | null = null;

export function parseRider(meta: Meta, pose: Pose, buf: ArrayBuffer): RiderModel {
  let o = 0; const nv = meta.vertices, nt = meta.triangles, ne = meta.eyeVertices, take = (n: number, unit: number) => { const a = new Int16Array(buf, o, n), f = new Float32Array(n); for (let i = 0; i < n; i++) f[i] = a[i] * unit; o += n * 2; return f; }, idx = (n: number) => { const a = new Uint16Array(buf, o, n).slice(); o += n * 2; return new THREE.BufferAttribute(a, 1); };
  const pos = Array.from({ length: meta.faces }, () => take(nv * 3, meta.scale)), zone = new THREE.BufferAttribute(take(nv * 3, 1e-4), 3), wrap = new THREE.BufferAttribute(take(nv * 2, 1e-4), 2), face = new THREE.BufferAttribute(take(nv * 3, 1e-4), 3), tri = idx(nt * 3), farTri = idx(meta.farTriangles * 3);
  const eye = Array.from({ length: meta.faces }, () => take(ne * 3, meta.scale)), uv = new THREE.BufferAttribute(take(ne * 2, 1e-4), 2), et = idx(meta.eyeTriangles * 3), si = new THREE.BufferAttribute(new Uint8Array(buf, o, nv * 4).slice(), 4); o += nv * 4; const sw = new THREE.BufferAttribute(new Uint8Array(buf, o, nv * 4).slice(), 4, true);
  const joints = Object.fromEntries(Object.entries(meta.poses[pose].joints).map(([k, v]) => [k, new THREE.Vector3(...v)])) as RiderModel["joints"];
  const bodies = pos.map((p) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setIndex(tri); g.computeVertexNormals(); g.setAttribute("zone", zone); g.setAttribute("wrap", wrap); g.setAttribute("face", face); g.setAttribute("skinIndex", si); g.setAttribute("skinWeight", sw); return g; });
  return {
    joints, bodies, far: bodies.map((b) => { const g = new THREE.BufferGeometry(); for (const k in b.attributes) g.setAttribute(k, b.attributes[k]); g.setIndex(farTri); return g; }), headPitch: THREE.MathUtils.degToRad(meta.poses[pose].headPitch),
    eyes: eye.map((p) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("uv", uv); g.setIndex(et); g.computeVertexNormals(); g.translate(-joints.head.x, -joints.head.y, -joints.head.z); return g; }),
  };
}
export async function loadRiders() {
  const get = async (f: string) => { const r = await fetch(`models/${f}`); if (!r.ok) throw new Error(`Could not load ${f} (${r.status})`); return r; }, meta = (await (await get("rider.json")).json()) as Meta;
  await Promise.all((["road", "tt"] as const).map(async (p) => { models[p] = parseRider(meta, p, await (await get(`rider_${p}.bin`)).arrayBuffer()); }));
  eyeMap = await new THREE.TextureLoader().loadAsync("models/eye.jpg"); eyeMap.colorSpace = THREE.SRGBColorSpace;
}
export const riderModel = (p: Pose) => models[p]!;
export const eyeTexture = () => eyeMap!;

/** Side panels, pocket seams and the zip. */
function finish(g: CanvasRenderingContext2D, Y: (v: number) => number) {
  g.fillStyle = "rgba(0,0,0,.16)"; for (const x of [238, 762]) g.fillRect(x, Y(0.72), 24, 512);
  g.strokeStyle = "rgba(0,0,0,.38)"; g.lineWidth = 1.6; for (const x of [380, 468, 556, 644]) { g.beginPath(); g.moveTo(x, Y(0.1)); g.lineTo(x, Y(0.3)); g.stroke(); } g.beginPath(); g.moveTo(380, Y(0.3)); g.quadraticCurveTo(512, Y(0.285), 644, Y(0.3)); g.stroke();
  for (const x of [1, 1022]) { g.fillStyle = "rgba(15,15,15,.75)"; g.fillRect(x - 1.5, 0, 3, 512); }
}
/** A logo about as tall as it is wide needs more height to be read. */
const squat = (s: TitleSponsor, a: HTMLCanvasElement | null) => !!a && !s.cloth?.beside && a.width < a.height * 2.2;
/** Jersey print wrapped around the torso: u = 0.5 is the middle of the back, v = 0 the waist and 1 the collar. */
const prints = new Map<string, THREE.CanvasTexture>();
function jersey(k: Kit): THREE.CanvasTexture {
  const made = prints.get(k.id); if (made) return made;
  const c = document.createElement("canvas"), t = new THREE.CanvasTexture(c); c.width = 2048; c.height = 1024; const g = c.getContext("2d")!; g.scale(2, 2); const Y = (v: number) => (1 - v) * 512;
  g.fillStyle = k.base; g.fillRect(0, 0, 1024, 512);
  if (k.dots) { g.fillStyle = k.accent; for (let y = 0; y < 9; y++) for (let x = 0; x < 17; x++) { g.beginPath(); g.ellipse(x * 62 + (y % 2) * 31, y * 58 + 24, 17, 19, 0, 0, 7); g.fill(); } }
  else if (k.pattern) paint(g, k);
  else {
    const h = g.createLinearGradient(0, Y(0.46), 0, Y(0.1)); h.addColorStop(0, "rgba(0,0,0,0)"); h.addColorStop(1, k.shorts); g.globalAlpha = 0.8; g.fillStyle = h; g.fillRect(0, Y(0.46), 1024, 512); g.globalAlpha = 1;
    for (const [d, a] of [[0, 1], [0.075, 0.45]] as const) { g.globalAlpha = a; g.fillStyle = k.accent; for (const x of [0, 512, 1024]) { g.beginPath(); g.moveTo(x - 260, Y(0.86 - d)); g.lineTo(x, Y(0.74 - d)); g.lineTo(x + 260, Y(0.86 - d)); g.lineTo(x + 260, Y(0.895 - d)); g.lineTo(x, Y(0.775 - d)); g.lineTo(x - 260, Y(0.895 - d)); g.fill(); } } g.globalAlpha = 1;
  }
  const word = (t: string, x: number, y: number, w: number, px: number, col: string, rim?: string) => { do g.font = `italic 900 ${px--}px Arial`; while (g.measureText(t).width > w); g.fillStyle = col; g.textAlign = "center"; g.textBaseline = "middle"; if (rim) { g.strokeStyle = rim; g.lineWidth = 9; g.strokeText(t, x, y); } g.fillText(t, x, y); };
  if (k.dots) { g.fillStyle = "#fff"; g.fillRect(392, Y(0.62), 240, 60); }
  // The print bunches up towards the spine and the zip and spreads out to the sides, so it is laid down in strips that undo that.
  const wide = (x: number, y: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const a = document.createElement("canvas"), W = 260, H = 130; a.width = W * 4; a.height = H * 4; const q = a.getContext("2d")!; q.scale(4, 4); q.translate(W / 2, H / 2); draw(q);
    const to = (d: number) => 163 * Math.atan(d / 105); for (let i = 0; i < W; i++) { const l = to(i - W / 2), r = to(i + 1 - W / 2); g.drawImage(a, i * 4, 0, 4, H * 4, x + l, y - H / 2, r - l + 0.15, H); }
  };
  if (k.pattern) {
    // Everything is printed straight on the cloth in one ink: the title sponsor on chest and back, the second one below the band, the bike maker on the sides and the town at the neck.
    const team = teamInfo(k.id), s = team?.sponsor, two = team?.second, ink = k.ink ?? "#ffffff", low = k.lowInk ?? "#ffffff", clean = g.getImageData(0, 0, c.width, c.height);
    const put = (a: HTMLCanvasElement | null, b: HTMLCanvasElement | null) => {
      g.putImageData(clean, 0, 0); const at = (x: number, v: number, draw: (g: CanvasRenderingContext2D) => void) => wide(x, Y(v), draw);
      for (const x of [0, 1024]) at(x, 0.75, (q) => (s ? stamp(q, s, a, 0, 0, 164, squat(s, a) ? 60 : 52, ink) : letters(q, k.short, 0, 0, 164, 40, ink)));
      at(512, 0.715, (q) => (!s ? letters(q, k.short, 0, 0, 220, 48, ink) : s.cloth?.back ? stamp(q, { ...s, name: s.cloth.back, cloth: undefined }, null, 0, 0, 220, 76, ink) : stamp(q, s, a, 0, 0, 220, squat(s, a) ? 98 : 76, ink)));
      if (two) for (const [x, w, h] of [[0, 142, 38], [1024, 142, 38], [512, 190, 44]]) at(x, 0.336, (q) => stamp(q, two, b, 0, 0, w, h, low));
      for (const x of [205, 819]) at(x, 0.3, (q) => letters(q, (team?.bike ?? "").toUpperCase(), 0, 0, 92, 17, low)); at(512, 0.86, (q) => letters(q, k.short, 0, 0, 120, 15, k.pattern === "cuban" ? "#ffffff" : ink)); seams(); t.needsUpdate = true;
    };
    const seams = () => finish(g, Y); put(null, null); void Promise.all([printed(s, ink), printed(two, low)]).then(([a, b]) => { if (a || b) put(a, b); });
  }
  else { word(k.short, 512, Y(0.555), 230, 50, k.text); word(k.short, 0, Y(0.58), 190, 40, k.text); word(k.short, 1024, Y(0.58), 190, 40, k.text); word("TOUR OF TAMPA BAY", 512, Y(0.44), 180, 17, k.text); }
  if (!k.pattern) finish(g, Y);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; prints.set(k.id, t);
  return t;
}
/** The team's emblem on its badge, or with a white line around it so it reads on any color. Null when there is no picture. */
export async function emblem(k: Kit): Promise<HTMLCanvasElement | null> {
  const i = await (k.emblem ? picture(`emblems/${k.emblem}.svg`) : logo(k.id)); if (!i) return null; const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d")!;
  if (k.disc) { g.fillStyle = k.disc[1]; g.beginPath(); g.arc(256, 256, 252, 0, 7); g.fill(); g.fillStyle = k.disc[0]; g.beginPath(); g.arc(256, 256, 240, 0, 7); g.fill(); }
  const size = k.disc ? 424 : 484;
  if (k.emblem) { const m = document.createElement("canvas"); m.width = m.height = 512; const q = m.getContext("2d")!; fitLogo(q, i, 256, 256, size, size); q.globalCompositeOperation = "source-in"; q.fillStyle = "#fff"; q.fillRect(0, 0, 512, 512); for (let a = 0; a < 24; a++) g.drawImage(m, 9 * Math.cos(a / 3.82), 9 * Math.sin(a / 3.82)); }
  fitLogo(g, i, 256, 256, k.emblem ? size : 500, k.emblem ? size : 500); return c;
}
/** The emblem: a badge on the band at the back, and a small one on the chest. */
const crests = new Map<string, THREE.CanvasTexture>();
function crest(k: Kit) {
  const made = crests.get(k.id); if (made) return made;
  const c = document.createElement("canvas"); c.width = c.height = k.pattern ? 512 : 4; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; crests.set(k.id, t);
  if (k.pattern) void emblem(k).then((i) => { if (i) { c.getContext("2d")!.drawImage(i, 0, 0); t.needsUpdate = true; } });
  return t;
}
const sleeves = new Map<string, THREE.CanvasTexture>();
function sleeve(k: Kit) {
  const made = sleeves.get(k.id); if (made) return made;
  const c = document.createElement("canvas"); c.width = 1024; c.height = 4; paintSleeve(c.getContext("2d")!, 1024, k);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; sleeves.set(k.id, t); return t;
}
/** Race number pinned over the left pocket. */
function bib(num: number) {
  const c = document.createElement("canvas"); c.width = 272; c.height = 232; const g = c.getContext("2d")!; g.fillStyle = "#fbfbf8"; g.fillRect(0, 0, 272, 232); g.strokeStyle = "#8d9196"; g.lineWidth = 7; g.strokeRect(3, 3, 266, 226); g.fillStyle = "#111"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "italic 900 184px Arial"; g.fillText(`${num}`, 134, 126, 240);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export interface BodyLook { skin: string; hair: string; long: boolean; gloves: boolean; number: number; build: number; stubble: number }
/** Skin, lycra, gloves and socks in one material. Hems, seams and facial features are drawn per pixel from where each point lies on the body. */
export function bodyMaterial(k: Kit, look: BodyLook, noise: THREE.Texture) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.6, sheen: 0.35, sheenRoughness: 0.45, sheenColor: new THREE.Color(0xffffff) }), C = (v: string) => ({ value: new THREE.Color(v) });
  const u = { print: { value: jersey(k) }, bib: { value: bib(look.number) }, crest: { value: crest(k) }, sleeve: { value: sleeve(k) }, team: { value: k.pattern ? 1 : 0 }, noiseMap: { value: noise }, cSkin: C(look.skin), cHair: C(look.hair), cShort: C(k.shorts), cBase: C(k.base), cAcc: C(k.accent), cuff: { value: look.long ? 1.93 : 0.83 }, glove: { value: look.gloves ? 1 : 0 }, stubble: { value: look.stubble }, build: { value: look.build }, hideHead: { value: 0 }, armCut: { value: 0.62 }, sweat: { value: 0 }, bare: { value: 0 } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 zone, face; attribute vec2 wrap; uniform float build; varying vec3 vZone, vFace, vRest; varying vec2 vWrap;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvZone=zone; vWrap=wrap; vRest=position; vFace=face; transformed+=normal*build*(zone.x+zone.y>.02?1.-smoothstep(1.5,1.9,zone.y):1.-smoothstep(.85,1.1,zone.z));");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", /* glsl */ `#include <common>
      varying vec3 vZone, vFace, vRest; varying vec2 vWrap; uniform sampler2D print, bib, crest, sleeve, noiseMap; uniform vec3 cSkin,cHair,cShort,cBase,cAcc; uniform float bare,team,armCut,cuff,glove,stubble,hideHead,sweat; float isSkin, isHair, bodyBump, edge;
      float EDGE(float v,float e){ float w=fwidth(v)*.8+.0008; return smoothstep(e-w,e+w,v); }
      float spot(vec2 p,vec2 c,vec2 r){ return 1.-smoothstep(.55,1.,length((p-c)/r)); }`)
      .replace("#include <map_fragment>", /* glsl */ `
        float leg=vZone.x, arm=vZone.y, tor=vZone.z; bool head=vFace.z>-.16;                                  /* the last triangles before the neck have no face position */ if(hideHead>.5 && leg<.02 && arm<armCut) discard;
        isSkin=0.; isHair=0.; edge=0.; vec4 n0=texture2D(noiseMap,vRest.xy*1.7+vRest.z*1.3), n1=texture2D(noiseMap,vRest.xy*9.+vRest.z*7.), n2=texture2D(noiseMap,vRest.zy*31.+vRest.x*23.); vec3 col;
        #define HEM(v,e,w) edge=max(edge,1.-smoothstep(0.,w,abs(v-e)))
        if(leg>.02){ float g=EDGE(leg,.655)*(1.-EDGE(leg,.70)); col=mix(cShort,cAcc,g); isSkin=EDGE(leg,.70); HEM(leg,.70,.012);
          float sock=EDGE(leg,1.70); col=mix(col,vec3(.90),sock); col=mix(col,cAcc,EDGE(leg,1.725)*(1.-EDGE(leg,1.75))); isSkin*=1.-sock; HEM(leg,1.70,.014); }
        else if(arm>.02){ col=team>.5?texture2D(sleeve,vec2(arm*.5,.5)).rgb:cBase; float band=EDGE(arm,cuff-.07)*(1.-EDGE(arm,cuff)); if(team<.5) col=mix(col,cAcc,band); isSkin=EDGE(arm,cuff); HEM(arm,cuff,.014); HEM(arm,.05,.03);
          float gl=glove*EDGE(arm,1.97); col=mix(col,vec3(.028,.03,.034),gl); isSkin*=1.-gl; if(glove>.5) HEM(arm,1.97,.02); }
        else { float a=atan(vWrap.x,vWrap.y)*.15915494; vec2 uvj=vec2(.5-a,tor), dx=dFdx(uvj), dy=dFdy(uvj); dx.x-=floor(dx.x+.5); dy.x-=floor(dy.x+.5);
          col=textureGrad(print,uvj,dx,dy).rgb; vec2 nk=vec2(15.06,8.83), nb=(uvj-vec2(.4297,.205))*nk+.5; if(all(greaterThan(nb,vec2(0.)))&&all(lessThan(nb,vec2(1.)))) col=textureGrad(bib,nb,dx*nk,dy*nk).rgb; if(team>.5){ vec2 kn=vec2(2.63,2.33); for(int i=0;i<2;i++){ vec2 q=uvj-vec2(i==0?.5:.072,i==0?.487:.875); q.x-=floor(q.x+.5); if(i==0) q.x*=1.+1.3*q.y;  /* the back narrows to the waist, so round badges stay round */ float big=i==0?2.35:4.2; vec2 b=q*kn*big+.5; if(all(greaterThan(b,vec2(0.)))&&all(lessThan(b,vec2(1.)))){ vec4 d=textureGrad(crest,b,dx*kn*big,dy*kn*big); col=mix(col,d.rgb/max(d.a,.01),d.a); } } } float sh=1.-EDGE(tor,.105); col=mix(col,cShort,sh); HEM(tor,.105,.010);
          isSkin=EDGE(tor,1.035); col=mix(col,cAcc,EDGE(tor,1.018)*(1.-isSkin)); HEM(tor,1.035,.012); if(head) isSkin=1.; }
        if(bare>.5 && leg<1.6){ isSkin=1.; edge=0.; }
        vec3 sk=cSkin*(.95+.10*n1.r)*(.965+.07*n2.g); float lum=dot(cSkin,vec3(.33));
        sk=mix(sk,sk*vec3(1.10,.80,.74),(.35*smoothstep(.12,.0,abs(leg-1.0))+.30*smoothstep(.14,.0,abs(arm-1.0)))*step(.02,leg+arm));      // redder knees and elbows
        if(head){ vec3 f=vFace; vec2 q=vec2(abs(f.x),f.y); float front=smoothstep(.02,.055,f.z);
          sk=mix(sk,sk*vec3(1.13,.76,.72),front*(.55*spot(q,FACE_CHEEK,vec2(.026,.022))+.5*spot(q,FACE_NOSE,vec2(.018,.016)))+.35*smoothstep(.074,.088,q.x));
          float lip=spot(q,FACE_MOUTH,vec2(.0275,.0125-q.x*.13))*front; sk=mix(sk,sk*vec3(.90,.52,.50),lip*.85);
          sk*=1.-.38*spot(q,FACE_MOUTH+vec2(0.,.0004),vec2(.024,.0020))*front;
          sk*=1.-.20*spot(q,FACE_EYE,vec2(.021,.013))*front;                                                                                     // shadowed lids
          float bl=(q.x-.012)/.040, by=FACE_BROW+.0055*sin(clamp(bl,0.,1.)*2.4)-.004*bl; float brow=(1.-smoothstep(.0018,.0052,abs(f.y-by)*(1.+max(0.,bl-.6)*1.6)))*smoothstep(.0,.12,bl)*(1.-smoothstep(.85,1.,bl))*front;
          sk=mix(sk,cHair*.55,brow*(.62+.38*n2.b));
          float beard=front*smoothstep(-.050,-.066,f.y+.35*max(0.,.055-q.x)*step(-.09,f.y))*(1.-lip)+smoothstep(.02,.06,f.z)*spot(q,FACE_MOUTH+vec2(0.,.013),vec2(.030,.0065)); sk=mix(sk,sk*mix(vec3(.62,.64,.70),cHair*1.4,.3),clamp(beard,0.,1.)*stubble*(.6+.5*n2.r));
          isHair=smoothstep(-.004,.006,f.y-(.030+.55*max(0.,f.z-.02)-.25*max(0.,-f.z-.01))+.012*(n1.g-.5))*(1.-smoothstep(.055,.075,f.z-.2*max(0.,f.y-.05)))*(q.x<.083?1.:0.); sk=mix(sk,cHair*(.6+.7*n2.r),isHair); }
        diffuseColor.rgb=mix(col*(.94+.10*n1.g),sk,isSkin); diffuseColor.rgb*=1.-.35*edge*(1.-isHair)*step(tor,1.2);
        // Heights for the bump: stitched hems, stretched-fabric folds where joints crease, knitted texture; pores and tendons on skin.
        float cr=exp(-pow((tor-.20)*7.,2.))*step(leg+arm,.02)+.9*exp(-pow((arm-.10)*6.,2.))*step(.02,arm)+.8*exp(-pow((leg-.10)*6.,2.))*step(.02,leg)+(cuff>1.?.8*exp(-pow((arm-1.)*6.,2.)):0.);
        vec3 qf=vRest*vec3(34.,90.,64.); float fold=(sin(qf.y+qf.z+5.*n0.r+2.*sin(qf.x*.7))*.6+sin(qf.y*1.8-qf.z*1.1+qf.x+5.*n0.b)*.4)*.0006*cr; float near=1.-smoothstep(3.,9.,length(vViewPosition));
        bodyBump=mix(fold+(n2.a-.5)*.00016*near, (n2.r-.5)*.00022*near+(n1.b-.5)*.0004, isSkin)-edge*.0006+isHair*(n2.g-.5)*.0012;`
        .replace(/FACE_CHEEK/g, "vec2(.044,-.062)").replace(/FACE_NOSE/g, "vec2(0.,-.056)").replace(/FACE_MOUTH/g, "vec2(0.,-.0945)").replace(/FACE_EYE/g, "vec2(.031,-.030)").replace(/FACE_BROW/g, "(-.0085)"))
      .replace("#include <normal_fragment_maps>", "{ vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition), r1=cross(sy,normal), r2=cross(normal,sx); float det=dot(sx,r1); vec3 gr=sign(det)*(dFdx(bodyBump)*r1+dFdy(bodyBump)*r2); normal=normalize(abs(det)*normal-gr); }")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(roughness-.08*n1.r, .50-.10*n1.g-.22*sweat, isSkin); roughnessFactor=mix(roughnessFactor,.75,isHair);")
      // Light that has travelled through skin comes out red where it turns away from us.
      .replace("#include <opaque_fragment>", "float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.5); outgoingLight+=isSkin*(1.-isHair)*diffuseColor.rgb*vec3(.16,.045,.03)*rim;\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => "rider"; return Object.assign(m, { look: u });
}
