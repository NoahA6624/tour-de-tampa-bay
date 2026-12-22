import * as THREE from "three";
import type { RiderState } from "../sim/ride";
import { BB, crankGeometry, CRANK, decal, frameGeometry, FRONT, partsGeometry, pedalGeometry, R, REAR, wheelGeometry } from "./bikes3d";
import { bodyGeometry, BONES, handGeometry, headGeometry, restJoints, roadHelmet, shoeGeometry, ttHelmet, V, type BoneName, type Joints } from "./human";
import type { Kit } from "./kits";

const cache = new Map<string, unknown>();
const once = <T,>(k: string, f: () => T): T => (cache.has(k) ? cache.get(k) : cache.set(k, f()).get(k)) as T;
const SKIN = ["#c78f6e", "#8a5a3e", "#dba585", "#5f3c2a", "#cf9a77"], ref = (n: string) => (/thigh|shin/.test(n) ? V(0, 0.4, 1) : /upper|fore/.test(n) ? V(0, 1, 0.3) : V(0, 1, -1));

/** Orientation with a fixed twist, so skin never spins around the bone. */
function basis(name: string, a: THREE.Vector3, b: THREE.Vector3, q: THREE.Quaternion) {
  const y = b.clone().sub(a).normalize(), x = ref(name).cross(y).normalize(), z = x.clone().cross(y);
  return q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

/** Jersey print wrapped around the torso: u = 0.5 is the middle of the back, v = 0 the waist and 1 the collar. */
function jersey(k: Kit, num: number): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 512; const g = c.getContext("2d")!, Y = (v: number) => (1 - v) * 512;
  g.fillStyle = k.base; g.fillRect(0, 0, 1024, 512);
  if (k.dots) { g.fillStyle = k.accent; for (let y = 0; y < 9; y++) for (let x = 0; x < 17; x++) { g.beginPath(); g.ellipse(x * 62 + (y % 2) * 31, y * 58 + 24, 17, 19, 0, 0, 7); g.fill(); } }
  else {
    const h = g.createLinearGradient(0, Y(0.42), 0, Y(0)); h.addColorStop(0, "rgba(0,0,0,0)"); h.addColorStop(1, k.shorts); g.globalAlpha = 0.75; g.fillStyle = h; g.fillRect(0, Y(0.42), 1024, 512); g.globalAlpha = 1;
    g.fillStyle = k.accent; for (const x of [0, 512, 1024]) { g.beginPath(); g.moveTo(x - 260, Y(0.50)); g.lineTo(x, Y(0.36)); g.lineTo(x + 260, Y(0.50)); g.lineTo(x + 260, Y(0.545)); g.lineTo(x, Y(0.405)); g.lineTo(x - 260, Y(0.545)); g.fill(); }
  }
  const word = (t: string, x: number, y: number, w: number, px: number, col: string) => { do g.font = `italic 900 ${px--}px Arial`; while (g.measureText(t).width > w); g.fillStyle = col; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, x, y); };
  if (k.dots) { g.fillStyle = "#fff"; g.fillRect(392, Y(0.80), 240, 66); }
  word(k.short, 512, Y(0.73), 215, 58, k.text); word(k.short, 0, Y(0.70), 190, 46, k.text); word(k.short, 1024, Y(0.70), 190, 46, k.text);
  g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = 2.5; for (const x of [372, 466, 558, 652]) { g.beginPath(); g.moveTo(x, Y(0.02)); g.lineTo(x, Y(0.25)); g.stroke(); } g.beginPath(); g.moveTo(372, Y(0.25)); g.lineTo(652, Y(0.25)); g.stroke();
  for (const x of [1, 1022]) { g.fillStyle = "rgba(20,20,20,.7)"; g.fillRect(x - 2, 0, 4, 512); }
  g.save(); g.translate(452, Y(0.15)); g.rotate(-0.06); g.fillStyle = "#fbfbf8"; g.fillRect(-46, -38, 92, 76); word(`${num}`, 0, 4, 84, 62, "#111"); g.restore();
  g.fillStyle = k.accent; g.fillRect(0, 0, 1024, 12);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

/** Skin, lycra and socks in one material; hems are drawn per pixel from where each point lies along the limb. */
function bodyMaterial(k: Kit, skin: string, long: boolean, num: number) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.7, sheen: 0.25, sheenRoughness: 0.55, sheenColor: new THREE.Color(0xffffff) }), u = { print: { value: jersey(k, num) }, cSkin: { value: new THREE.Color(skin) }, cShort: { value: new THREE.Color(k.shorts) }, cBase: { value: new THREE.Color(k.base) }, cAcc: { value: new THREE.Color(k.accent) }, cuff: { value: long ? 1.96 : 0.84 } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 zone, wrap; varying vec3 vZone, vWrap, vRest;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvZone=zone; vWrap=wrap; vRest=position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vZone, vWrap, vRest; uniform sampler2D print; uniform vec3 cSkin,cShort,cBase,cAcc; uniform float cuff; float isSkin;")
      .replace("#include <map_fragment>", /* glsl */ `
        #define EDGE(v,e) smoothstep(e-fwidth(v)-.002,e+fwidth(v)+.002,v)
        float leg=vZone.x, arm=vZone.y, tor=vZone.z;
        float a=atan(vWrap.x,vWrap.y)*.15915494; vec2 uvj=vec2(.5-a,tor), dx=dFdx(uvj), dy=dFdy(uvj); dx.x-=floor(dx.x+.5); dy.x-=floor(dy.x+.5);
        vec3 col=textureGrad(print,uvj,dx,dy).rgb; isSkin=0.;
        float inArm=smoothstep(.02,.10,arm); col=mix(col,cBase,inArm);
        if(arm>.0){ float band=EDGE(arm,cuff-.10)*(1.-EDGE(arm,cuff-.03)); col=mix(col,cAcc,band); isSkin=EDGE(arm,cuff); }
        float hem=min(dot(vRest.yz-vec2(.985,-.185),vec2(.62,.784))-.062, dot(vRest.yz-vec2(.99,-.16),vec2(.9,.43))-.094), sh=1.-EDGE(hem,0.); if(leg>.35){ float g=EDGE(leg,.66)*(1.-EDGE(leg,.70)); vec3 lc=mix(cShort,cAcc,g); isSkin=EDGE(leg,.70); float sock=EDGE(leg,1.70); lc=mix(lc,vec3(.93),sock); lc=mix(lc,cAcc,EDGE(leg,1.72)*(1.-EDGE(leg,1.745))); isSkin*=1.-sock; col=lc; } else col=mix(col,cShort,sh);
        float nk=EDGE(tor,1.13)*step(arm,.02)*step(leg,.35); isSkin=max(isSkin,nk);
        vec3 sk=cSkin*(.94+.10*sin(vRest.y*31.+vRest.z*17.)*.3); diffuseColor.rgb=mix(col,sk,isSkin);`)
      // Lycra gathers in fine folds at the waist, hips and armpits; muscle and skin stay smooth.
      .replace("#include <normal_fragment_maps>", /* glsl */ `
        { float t=vZone.z, w=(1.-isSkin)*(exp(-pow((t-.30)*5.,2.))+.8*exp(-pow((vZone.y-.12)*7.,2.))*step(.001,vZone.y)+.6*exp(-pow((vZone.x-.12)*7.,2.))*step(.001,vZone.x)); vec3 q=vRest*vec3(38.,95.,70.);
          float hgt=(sin(q.y+q.z+2.2*sin(q.x*.8)+1.3*sin(q.z*.6))*.6+sin(q.y*1.7-q.z*.9+q.x)*.4)*.00075*w; vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition), r1=cross(sy,normal), r2=cross(normal,sx); float det=dot(sx,r1); vec3 gr=sign(det)*(dFdx(hgt)*r1+dFdy(hgt)*r2); normal=normalize(abs(det)*normal-gr); }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(roughness,.47,isSkin);").replace("#include <opaque_fragment>", "outgoingLight+=isSkin*diffuseColor.rgb*vec3(.10,.03,.02)*pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => "body"; return m;
}
/** TT helmet: gloss shell with a mirrored visor whose edge is drawn per pixel. */
function ttShell(k: Kit) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05 });
  m.onBeforeCompile = (s) => {
    s.uniforms.cA = { value: new THREE.Color(k.base) }; s.uniforms.cB = { value: new THREE.Color(k.accent) };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRest;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest=position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vRest; uniform vec3 cA,cB; float vis;").replace("#include <map_fragment>", /* glsl */ `
      vec3 r=vRest; float top=.047-.30*max(0.,.055-r.z), rim=min(top-r.y, r.z-.012+(r.y+.03)*.25), e=fwidth(rim)+.0004; vis=smoothstep(-e,e,rim); float seal=smoothstep(-e,e,rim+.0045)*(1.-vis);
      float inner=smoothstep(.0,.004,-r.y-.02)*step(length(r.xz*vec2(1.,.8)),.075); float st=smoothstep(.001,-.001,abs(abs(r.x)-.030-.12*max(0.,-r.z))-.0055)*step(.055,r.y);
      vec3 c=mix(cA,cB,st); c=mix(c,vec3(.02),max(seal,inner)); diffuseColor.rgb=mix(c,vec3(.10,.085,.06),vis);`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(roughness,.04,vis);").replace("#include <metalnessmap_fragment>", "float metalnessFactor=vis*.88;");
  };
  m.customProgramCacheKey = () => "ttshell"; return m;
}
const paint = () => once("paint", () => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.30, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.06 }));
const parts = () => once("parts", () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.28 }));

export class Cyclist {
  readonly group = new THREE.Group();
  private front: THREE.Mesh; private rear: THREE.Mesh; private crank: THREE.Mesh; private pedals: THREE.Mesh[] = []; private shoes: THREE.Mesh[] = []; private hands: THREE.Mesh[] = [];
  private bones: THREE.Bone[] = []; private inv: THREE.Quaternion[] = []; private head = new THREE.Group(); private eyes: THREE.Group;
  private angle = Math.random() * 6; private lean = 0; private low = 0; private stand = 0; private roll = 0;
  private readonly tt: boolean; private readonly suit: boolean; private readonly k: number; private readonly w: number;

  constructor(r: RiderState, kit: Kit, index: number) {
    this.group.rotation.order = "YXZ"; const b = r.bike; this.tt = b.kind === "tt"; this.suit = this.tt || !!r.ttKit;
    const add = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D = this.group) => { const o = new THREE.Mesh(g, m); o.castShadow = true; o.receiveShadow = true; p.add(o); return o; };
    add(once("frame" + b.id, () => frameGeometry(b)), paint()); add(once("parts" + b.id, () => partsGeometry(b)), parts());
    this.front = add(once("w" + b.id, () => wheelGeometry(b, false)), parts()); this.front.position.set(0, R, FRONT); this.rear = add(once("r" + b.id, () => wheelGeometry(b, true)), parts()); this.rear.position.set(0, R, REAR);
    this.crank = add(once("crank", crankGeometry), parts()); this.crank.position.set(0, BB, 0);
    // lettering on both sides of the down tube
    const word = once("decal" + b.id, () => new THREE.MeshStandardMaterial({ map: decal(b), transparent: true, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 })), a = Math.atan2(0.42, 0.413), off = b.kind === "tt" ? 0.0225 : b.kind === "aero" ? 0.0245 : b.kind === "climbing" ? 0.032 : 0.0268;
    for (const s of [1, -1]) { const p = new THREE.Mesh(once("plate", () => new THREE.PlaneGeometry(0.36, 0.045)), word); p.position.set(s * off, 0.505, 0.235); p.rotation.set(0, s * Math.PI / 2, 0); p.rotateZ(s > 0 ? -a : a); this.group.add(p); }
    // A heavier rider of the same height is broader; a taller one has longer limbs.
    this.k = Math.min(1.07, Math.max(0.92, r.heightM / 1.8)); this.w = Math.min(1.2, Math.max(0.9, Math.sqrt(r.massKg / r.heightM / (72 / 1.8))));
    const skin = SKIN[index % SKIN.length], body = new THREE.SkinnedMesh(once("body", bodyGeometry), bodyMaterial(kit, skin, this.suit, index * 10 + 1)); body.castShadow = body.receiveShadow = true; body.frustumCulled = false;
    const rest = restJoints(); for (const n of BONES) { const bone = new THREE.Bone(); bone.position.copy(rest[n][0]); basis(n, rest[n][0], rest[n][1], bone.quaternion); this.bones.push(bone); this.group.add(bone); }
    this.group.add(body); this.group.updateMatrixWorld(true); body.bind(new THREE.Skeleton(this.bones), body.matrixWorld);
    const shoe = new THREE.MeshPhysicalMaterial({ color: "#f3f4f4", roughness: 0.28, clearcoat: 0.8 }), glove = this.suit ? new THREE.MeshStandardMaterial({ color: skin, roughness: 0.5 }) : new THREE.MeshStandardMaterial({ color: "#1d1f23", roughness: 0.8 });
    for (const x of [1, -1]) { const q = add(once("shoe", shoeGeometry), shoe); q.scale.x = x; this.shoes.push(q); const h = add(once("hand", handGeometry), glove); h.scale.setScalar(0.94); h.scale.x *= x; this.hands.push(h); this.pedals.push(add(once("pedal", pedalGeometry), parts())); }
    if (kit) for (const q of [...this.shoes, ...this.hands]) (q.material as THREE.Material).side = THREE.DoubleSide;
    // head
    const face = new THREE.MeshPhysicalMaterial({ color: skin, vertexColors: true, roughness: 0.48, sheen: 0.12, sheenRoughness: 0.4, sheenColor: new THREE.Color("#ff9d80") }); add(once("head", () => headGeometry()), face, this.head);
    this.eyes = new THREE.Group(); const white = once("eyeW", () => new THREE.MeshPhysicalMaterial({ color: "#c9c0b8", roughness: 0.12, clearcoat: 1 })), iris = new THREE.MeshStandardMaterial({ color: ["#4b2f1c", "#2c4f66", "#3f5a35"][index % 3], roughness: 0.15 }), pupil = once("pupil", () => new THREE.MeshStandardMaterial({ color: "#050505", roughness: 0.05 }));
    for (const x of [1, -1]) { const e = new THREE.Group(); e.position.set(x * 0.0305, -0.0005, 0.0722); for (const [rad, m, cap] of [[0.0112, white, 1.5], [0.01135, iris, 0.5], [0.0115, pupil, 0.22]] as const) { const o = new THREE.Mesh(once(`eye${cap}`, () => new THREE.SphereGeometry(rad, 16, 8, 0, 7, 0, cap)), m); o.rotation.x = Math.PI / 2; e.add(o); } this.eyes.add(e); } this.head.add(this.eyes);
    if (this.suit) add(once("tth", ttHelmet), ttShell(kit), this.head);
    else {
      add(once("roadh", roadHelmet), new THREE.MeshPhysicalMaterial({ color: kit.dots || kit.id === "leader" || index % 2 ? kit.base : "#f4f5f4", roughness: 0.32, clearcoat: 0.8, side: THREE.DoubleSide }), this.head);
      add(once("liner", () => new THREE.SphereGeometry(1, 20, 10, 0, 7, 0, 1.45).scale(0.079, 0.083, 0.115).translate(0, 0.043, -0.016)), once("eps", () => new THREE.MeshStandardMaterial({ color: "#121316", roughness: 0.95 })), this.head);
      const strap = once("strap", () => new THREE.MeshStandardMaterial({ color: "#16181b", roughness: 0.9 })); for (const x of [1, -1]) for (const z of [0.035, -0.045]) add(once(`strap${x}${z}`, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(x * 0.076, 0.035, z), V(x * 0.0745, -0.045, 0.008 + z * 0.15), V(x * 0.045, -0.092, 0.03), V(0, -0.112, 0.042)]), 14, 0.0032, 5)), strap, this.head);
      // Every third rider goes without glasses.
      if (index % 3 !== 1) {
        const lens = once("lens", () => { const g = new THREE.PlaneGeometry(2, 1, 32, 8), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i), v = p.getY(i) * 2, a = u * 1.12, h = 0.0205 * Math.sqrt(1 - 0.62 * u ** 4) * (v < 0 ? 1 - 0.42 * Math.exp(-((u / 0.16) ** 2)) : 1); p.setXYZ(i, Math.sin(a) * 0.0775, 0.003 + v * h, 0.0235 + Math.cos(a) * 0.0735 - v * v * 0.0025); } g.computeVertexNormals(); return g; });
        add(lens, new THREE.MeshPhysicalMaterial({ color: ["#1c3550", "#5a2414", "#1b1c20"][index % 3], roughness: 0.05, metalness: 0.75, side: THREE.DoubleSide }), this.head); for (const x of [1, -1]) add(once(`temple${x}`, () => new THREE.TubeGeometry(new THREE.LineCurve3(V(x * 0.0705, 0.008, 0.056), V(x * 0.0765, 0.012, -0.015)), 1, 0.0028, 5)), once("temple", () => new THREE.MeshStandardMaterial({ color: "#e9ecec", roughness: 0.3 })), this.head);
      }
    }
    this.group.add(this.head); void this.inv; this.pose(0, r, 0, 0);
  }

  private joint(a: THREE.Vector3, b: THREE.Vector3, la: number, lb: number, pole: THREE.Vector3) {
    const d = b.clone().sub(a), L = Math.min(d.length(), (la + lb) * 0.998); d.normalize(); const c = (la * la + L * L - lb * lb) / (2 * L), h = Math.sqrt(Math.max(0, la * la - c * c)), p = pole.addScaledVector(d, -pole.dot(d)).normalize();
    return a.clone().addScaledVector(d, c).addScaledVector(p, h);
  }
  update(r: RiderState, dt: number) {
    this.lean += (Math.atan((r.v * r.v * r.pose.curv) / 9.81) - this.lean) * Math.min(1, dt * 5); this.low += (r.tuck - this.low) * Math.min(1, dt * 3);
    // Out of the saddle for sprints and hard, slow climbing.
    const up = !this.suit && r.cadence > 0 && (r.power > r.ftp * 1.9 || (r.grade > 0.05 && r.power > r.ftp * 1.15)) ? 1 : 0; this.stand += (up - this.stand) * Math.min(1, dt * 2.5);
    this.roll += (r.v * dt) / R; this.angle += (r.cadence / 60) * Math.PI * 2 * dt; const g = this.group;
    g.position.set(r.x, r.pose.y + 0.03, r.z); g.rotation.set(-Math.atan(r.grade), Math.atan2(r.pose.tx, r.pose.tz) - ((r.lateralGoal - r.lateral) * 0.03) / (1 + r.v * 0.05), this.lean + Math.sin(this.angle) * 0.1 * this.stand); this.pose(this.angle, r, this.low, this.stand);
  }
  private pose(q: number, r: RiderState, low: number, stand: number) {
    const k = this.k, tt = this.tt, rad = THREE.MathUtils.degToRad, bob = Math.sin(q * 2) * (0.003 + 0.018 * stand), rock = Math.sin(q) * 0.006; void r;
    this.front.rotation.x = this.rear.rotation.x = this.roll; this.crank.rotation.x = q;
    // Back angle, with a natural curve: the pelvis is steeper than the upper back.
    const a = rad(tt ? 10 : this.suit ? 15 : 39 - 19 * low + 4 * stand), P = V(rock, 1.012 + 0.085 * stand + bob, -0.195 + 0.15 * stand), dir = (deg: number, l: number) => V(0, Math.sin(a + rad(deg)) * l * k, Math.cos(a + rad(deg)) * l * k);
    const W = P.clone().add(dir(17, 0.191)), C = W.clone().add(dir(4, 0.182)), N = C.clone().add(dir(-10, 0.179)), H = N.clone().add(V(0, 0.098 * k, 0.066 * k + (tt ? 0.012 : 0)));
    const J = { pelvis: [P, W], waist: [W, C], chest: [C, N], neck: [N, H] } as unknown as Joints, sd = N.clone().sub(C).normalize(), out = V(0, sd.z, -sd.y);
    for (const [n, x, i] of [["L", 1, 0], ["R", -1, 1]] as const) {
      const t = q + (x > 0 ? 0 : Math.PI), pedal = V(x * 0.110, BB - Math.cos(t) * CRANK, -Math.sin(t) * CRANK), tip = 0.24 + 0.20 * Math.cos(t + 1.15);
      this.pedals[i].position.copy(pedal); this.pedals[i].rotation.x = tip * 0.9; const S = this.shoes[i]; S.rotation.x = tip; const fwd = V(0, -Math.sin(tip), Math.cos(tip)), upv = V(0, Math.cos(tip), Math.sin(tip));
      S.position.copy(pedal).addScaledVector(fwd, -0.052).addScaledVector(upv, 0.010); const ankle = S.position.clone().addScaledVector(fwd, -0.072).addScaledVector(upv, 0.108);
      const hip = P.clone().add(V(x * 0.088, 0.006, 0.024)), knee = this.joint(hip, ankle, 0.442 * k, 0.452 * k, V(x * 0.07, 0.35, 1)); J[`thigh${n}`] = [hip, knee]; J[`shin${n}`] = [knee, ankle];
      const sh = C.clone().addScaledVector(sd, 0.142 * k).addScaledVector(out, -0.012).add(V(x * 0.172 * (tt ? 0.93 : 1), 0, 0.012)), hand = tt ? V(x * 0.042, 1.03, 0.735) : V(x * 0.199, 0.940, 0.600), wr = tt ? hand.clone().add(V(x * 0.004, -0.028, -0.080)) : hand.clone().add(V(x * 0.004, 0.030 + 0.012 * (1 - low), -0.078));
      const el = this.joint(sh, wr, 0.285 * k, 0.245 * k, tt ? V(x * -0.25, -1, 0.15) : V(x * (0.42 + 0.25 * low), -1, -0.35)); J[`upper${n}`] = [sh, el]; J[`fore${n}`] = [el, wr];
      const h = this.hands[i]; h.position.copy(hand); if (tt) h.position.y -= 0.004; const d = hand.clone().sub(wr); h.rotation.set(-Math.atan2(d.y + 0.018, d.z), 0, tt ? x * -1.25 : x * 0.12);
    }
    BONES.forEach((n: BoneName, i) => { const b = this.bones[i], [u, v] = J[n]; b.position.copy(u); basis(n, u, v, b.quaternion); const w = /thigh|shin|upper|fore/.test(n) ? 1 + (this.w - 1) * 0.6 : n === "neck" ? 1 : this.w; b.scale.set(w, k, w); });
    this.head.position.copy(H).add(V(0, 0.070, 0.040)); this.head.rotation.x = tt || this.suit ? 0.16 : 0.10 + 0.10 * low - 0.06 * stand;
  }
}
