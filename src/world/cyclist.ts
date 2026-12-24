import * as THREE from "three";
import { bikeById, type Bike } from "../sim/bikes";
import type { RiderState } from "../sim/ride";
import { BB, crankGeometry, CRANK, decal, frameGeometry, FRONT, partsGeometry, pedalGeometry, R, REAR, wheelGeometry } from "./bikes3d";
import { join, SHADOW_LAYER, simplify, SKIN_SHADOW } from "./detail";
import { roadHelmet, shoeGeometry, ttHelmet, V } from "./human";
import type { Kit } from "./kits";
import { bodyMaterial, eyeTexture, RIDER_BONES, riderModel, type RiderBone, type RiderModel } from "./rider";

const cache = new Map<string, unknown>();
const once = <T,>(k: string, f: () => T): T => (cache.has(k) ? cache.get(k) : cache.set(k, f()).get(k)) as T;
/** Skin and hair, with the face shape that goes with them. */
const PEOPLE = [["#cf9676", "#2c1d13", 0], ["#7b4a31", "#0f0c0a", 1], ["#dda68a", "#6b4a2b", 0], ["#c9966c", "#14100e", 2], ["#553322", "#0c0a09", 1], ["#b57b56", "#1a130e", 0], ["#e0b096", "#8a5a30", 0], ["#d1a17a", "#15110f", 2]] as const;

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

/** Orientation of a limb: along it, and square to the plane it bends in. */
function frame(dir: THREE.Vector3, side: THREE.Vector3) { const y = dir.clone().normalize(), x = side.clone().addScaledVector(y, -side.dot(y)).normalize(); return new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)); }
interface Limb { la: number; lb: number; pole: THREE.Vector3; a: THREE.Matrix4; b: THREE.Matrix4 }
const X = V(1, 0, 0), rad = THREE.MathUtils.degToRad;
/**
 * How far away each level of detail starts, and the size of the smallest detail it keeps. At these distances that is
 * less than one pixel in Full HD, so the change cannot be seen.
 */
const MID = 7, FAR = 18, MID_CELL = 0.005, FAR_CELL = 0.013, SHADOW_CELL = 0.03;
/** Riders this far away no longer throw a shadow that lands inside the shadow map. */
const SHADOW_RANGE = 130;
/** One moving part of the bike or kit in three levels of detail, with a rough copy that casts its shadow. */
interface Part { mesh: THREE.Mesh; levels: (THREE.BufferGeometry | null)[]; caster: THREE.Mesh | null }
const detailLevels = (key: string, make: () => THREE.BufferGeometry) => { const full = once(key, make); return [full, once(`${key}/mid`, () => simplify(full, MID_CELL)), once(`${key}/far`, () => simplify(full, FAR_CELL))]; };

/** The frame in other colors. Every point takes the new color of the part it belongs to. */
function repaint(g: THREE.BufferGeometry, from: Bike, to: Bike) {
  const o = new THREE.BufferGeometry(), src = g.attributes.color, v = new Float32Array(src.count * 3), C = (h: string) => new THREE.Color(h), old = [C(from.frame), C(from.accent), C("#121316")], now = [C(to.frame), C(to.accent), old[2]], c = new THREE.Color(), off = (a: THREE.Color) => (a.r - c.r) ** 2 + (a.g - c.g) ** 2 + (a.b - c.b) ** 2;
  for (const k in g.attributes) if (k !== "color") o.setAttribute(k, g.attributes[k]); o.setIndex(g.index);
  for (let i = 0; i < src.count; i++) { c.fromBufferAttribute(src, i); let k = 2, best = off(old[2]); for (const j of [0, 1]) { const d = off(old[j]); if (d < best) { best = d; k = j; } } now[k].toArray(v, i * 3); }
  o.setAttribute("color", new THREE.BufferAttribute(v, 3)); return o;
}
/** Frame, and frame with everything bolted to it, in the levels of detail. A repaint shares the shape of the bike it came from. */
function bikeLevels(b: Bike) {
  const id = b.shape ?? b.id, src = bikeById(id), plain = detailLevels("frame" + id, () => frameGeometry(src)), bolted = detailLevels("parts" + id, () => partsGeometry(src)), shell = b.shape ? plain.map((g, i) => once(`frame${b.id}/${i}`, () => repaint(g, src, b))) : plain;
  return { id, shell, bolted, whole: once("bike" + b.id, () => join([shell[2], bolted[2]])) };
}
/** A whole bike standing still, in two pieces: glossy frame and the rest. */
export function stillBike(b: Bike) {
  const { id, shell, bolted } = bikeLevels(b), put = (g: THREE.BufferGeometry, x: number, y: number, z: number) => { const o = new THREE.BufferGeometry(); for (const k of ["position", "normal", "color"]) o.setAttribute(k, g.attributes[k].clone()); o.setIndex(g.index); return o.translate(x, y, z); };
  const wheel = (rear: boolean) => once(`wheel${rear}${id}/mid`, () => wheelGeometry(b, rear, 48));
  return { frame: shell[1], rest: once(`still${id}`, () => join([put(bolted[1], 0, 0, 0), put(wheel(false), 0, R, FRONT), put(wheel(true), 0, R, REAR), put(once("crank/mid", () => simplify(once("crank", crankGeometry), MID_CELL)), 0, BB, 0)])), wheel };
}
export { paint as bikePaint, parts as bikeParts };

/** Tilt of the bike in a standing effort, in radians; positive lifts the rider's left side. The left foot drives down while sin(angle) is negative. */
export const sprintRock = (angle: number, drops = 0) => -Math.sin(angle) * (0.065 + 0.045 * drops);

export class Cyclist {
  readonly group = new THREE.Group();
  private bits: Part[] = []; private casters: THREE.Mesh[] = []; private level = -1; private bodyShadow!: THREE.SkinnedMesh;
  private front: THREE.Mesh; private rear: THREE.Mesh; private crank: THREE.Mesh; private pedals: THREE.Mesh[] = []; private shoes: THREE.Mesh[] = [];
  private bones = {} as Record<RiderBone, THREE.Bone>; private body: THREE.SkinnedMesh; private mat: ReturnType<typeof bodyMaterial>; private model: RiderModel; private face: number; private extras: THREE.Object3D[] = []; private headGear = new THREE.Group();
  private limbs = {} as Record<"legL" | "legR" | "armL" | "armR", Limb>; private hip = V(0, 0, 0);
  private angle = Math.random() * 6; private lean = 0; private low = 0; private stand = 0; private rise = 0; private up = false; private cad = 0; private rock = 0; private drops = 0; private tired = 0; private roll = 0; private look = 0; private t = Math.random() * 99;
  private readonly tt: boolean; private readonly suit: boolean;

  /** On a stationary trainer: the front wheel rests in a block. */
  parked = false;

  /** `b` is what the bike looks like. */
  constructor(r: RiderState, kit: Kit, index: number, noise: THREE.Texture, b: Bike = r.bike) {
    this.group.rotation.order = "YXZ"; this.tt = b.kind === "tt"; this.suit = this.tt || !!r.ttKit;
    const add = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D = this.group) => { const o = new THREE.Mesh(g, m); o.receiveShadow = true; p.add(o); return o; };
    /** Adds a part with its levels of detail. `shade` is the shape that casts the shadow; null for parts too small to matter. */
    const part = (l: (THREE.BufferGeometry | null)[], m: THREE.Material, shade: THREE.BufferGeometry | null, p: THREE.Object3D = this.group) => {
      const mesh = add(l[0]!, m, p); let caster: THREE.Mesh | null = null;
      if (shade) { caster = new THREE.Mesh(shade, m); caster.layers.set(SHADOW_LAYER); caster.castShadow = true; mesh.add(caster); this.casters.push(caster); }
      this.bits.push({ mesh, levels: l, caster }); return mesh;
    };
    const rough = (key: string, g: THREE.BufferGeometry) => once(`${key}/shadow`, () => simplify(g, SHADOW_CELL));
    // Far away the frame and everything bolted to it is one piece.
    const { id, shell, bolted, whole } = bikeLevels(b);
    part([shell[0], shell[1], whole], paint(), rough("bike" + id, whole)); part([bolted[0], bolted[1], null], parts(), null);
    const wheel = (rear: boolean) => { const k = `wheel${rear}${id}`, mid = once(`${k}/mid`, () => wheelGeometry(b, rear, 48)), far = once(`${k}/far`, () => wheelGeometry(b, rear, 28)); return part([once(k, () => wheelGeometry(b, rear)), mid, far], parts(), rough(k, far)); };
    this.front = wheel(false); this.front.position.set(0, R, FRONT); this.rear = wheel(true); this.rear.position.set(0, R, REAR);
    this.crank = part(detailLevels("crank", crankGeometry), parts(), null); this.crank.position.set(0, BB, 0);
    const word = once("decal" + b.id, () => new THREE.MeshStandardMaterial({ map: decal(b), transparent: true, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 })), a = Math.atan2(0.42, 0.413), off = b.kind === "tt" ? 0.0225 : b.kind === "aero" ? 0.0245 : b.kind === "climbing" ? 0.032 : 0.0268;
    for (const s of [1, -1]) { const p = new THREE.Mesh(once("plate", () => new THREE.PlaneGeometry(0.36, 0.045)), word); p.position.set(s * off, 0.505, 0.235); p.rotation.set(0, s * Math.PI / 2, 0); p.rotateZ(s > 0 ? -a : a); this.group.add(p); this.extras.push(p); }

    // Frame size goes with height, so bike and rider are scaled together. Weight for height shows as bulk.
    this.group.scale.setScalar(Math.min(1.06, Math.max(0.94, r.heightM / 1.8)));
    const [skin, hair, face] = PEOPLE[(index * 5) % PEOPLE.length], m = (this.model = riderModel(this.tt ? "tt" : "road")), J = m.joints; this.face = face;
    this.mat = bodyMaterial(kit, { skin, hair, long: this.suit, gloves: !this.suit && index % 4 !== 3, number: Math.floor(index / 5) * 10 + (index % 5) + 1, build: Math.min(0.009, Math.max(-0.002, (r.massKg / r.heightM ** 2 - 21.8) * 0.0016)), stubble: [0.35, 0.7, 0.15, 0.5][index % 4] }, noise);
    this.body = new THREE.SkinnedMesh(m.bodies[face], this.mat); this.body.receiveShadow = true;
    const bones = RIDER_BONES.map((n) => { const q = (this.bones[n] = new THREE.Bone()); q.position.copy(J[n]); this.group.add(q); return q; });
    this.group.add(this.body); this.group.updateMatrixWorld(true); this.body.bind(new THREE.Skeleton(bones), this.body.matrixWorld);
    // A fixed sphere around bike and rider: working it out from the moving skin every frame would cost more than it saves.
    const reach = new THREE.Sphere(V(0, 0.95, 0.05), 1.25), ghost = (this.bodyShadow = new THREE.SkinnedMesh(m.far[face], this.mat)); this.body.boundingSphere = ghost.boundingSphere = reach;
    ghost.layers.set(SHADOW_LAYER); ghost.castShadow = true; ghost.customDepthMaterial = SKIN_SHADOW; this.group.add(ghost); ghost.bind(this.body.skeleton, this.body.bindMatrix); this.casters.push(ghost);
    this.hip.copy(J.thighL).add(J.thighR).multiplyScalar(0.5);
    for (const s of ["L", "R"] as const) for (const [k, p] of [["leg", ["thigh", "shin", "foot"]], ["arm", ["upper", "fore", "hand"]]] as const) {
      const [A, B, C] = p.map((n) => J[`${n}${s}` as RiderBone]), d = C.clone().sub(A).normalize(), pole = B.clone().sub(A); pole.addScaledVector(d, -pole.dot(d)).normalize(); const side = d.clone().cross(pole);
      this.limbs[`${k}${s}`] = { la: A.distanceTo(B), lb: B.distanceTo(C), pole, a: frame(B.clone().sub(A), side).invert(), b: frame(C.clone().sub(B), side).invert() };
    }
    const shoe = once("shoeM" + (index % 3), () => new THREE.MeshPhysicalMaterial({ color: ["#f3f4f4", "#17181b", "#e9ecec"][index % 3], roughness: 0.28, clearcoat: 0.8, side: THREE.DoubleSide }));
    for (const x of [1, -1]) { const q = part(detailLevels("shoe", shoeGeometry), shoe, null); q.scale.x = x; this.shoes.push(q); this.pedals.push(part([once("pedal", pedalGeometry), once("pedal", pedalGeometry), null], parts(), null)); }

    // Everything on the head moves with the head bone. Helmets and glasses are modelled with the eyes at height zero.
    const head = this.bones.head, eyes = add(m.eyes[face], once("eyes", () => new THREE.MeshPhysicalMaterial({ map: eyeTexture(), roughness: 0.08, clearcoat: 1 })), head); this.extras.push(eyes);
    const gear = this.headGear; gear.position.copy(J.crown).sub(J.head); gear.rotation.x = m.headPitch; head.add(gear); const kitOn = new THREE.Group(); kitOn.position.y = -0.030; gear.add(kitOn);
    const helmet = this.suit ? detailLevels("tth", ttHelmet) : detailLevels("roadh", roadHelmet), helmetShadow = rough(this.suit ? "tth" : "roadh", helmet[2]!);
    if (this.suit) part(helmet, ttShell(kit), helmetShadow, kitOn).scale.setScalar(1.04);
    else {
      part(helmet, new THREE.MeshPhysicalMaterial({ color: kit.dots || kit.id === "leader" || index % 2 ? kit.base : "#f4f5f4", roughness: 0.32, clearcoat: 0.8, side: THREE.DoubleSide }), helmetShadow, kitOn).scale.set(1.03, 0.95, 1.04);
      this.extras.push(add(once("liner", () => new THREE.SphereGeometry(1, 20, 10, 0, 7, 0, 1.45).scale(0.084, 0.087, 0.120).translate(0, 0.045, -0.016)), once("eps", () => new THREE.MeshStandardMaterial({ color: "#121316", roughness: 0.95 })), kitOn));
      const strap = once("strap", () => new THREE.MeshStandardMaterial({ color: "#16181b", roughness: 0.9 })); for (const x of [1, -1]) for (const z of [0.040, -0.050]) this.extras.push(add(once(`strap${x}${z}`, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(x * 0.082, 0.032, z), V(x * 0.081, -0.052, 0.004 + z * 0.12), V(x * 0.056, -0.104, 0.022), V(x * 0.024, -0.128, 0.040), V(0, -0.133, 0.044)]), 18, 0.0034, 5)), strap, kitOn));
      if (index % 3 !== 1) {
        const lens = once("lens", () => { const g = new THREE.PlaneGeometry(2, 1, 32, 8), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i), v = p.getY(i) * 2, q = u * 1.12, h = 0.0215 * Math.sqrt(1 - 0.62 * u ** 4) * (v < 0 ? 1 - 0.42 * Math.exp(-((u / 0.16) ** 2)) : 1); p.setXYZ(i, Math.sin(q) * 0.081, 0.004 + v * h, 0.0345 + Math.cos(q) * 0.0745 - v * v * 0.0025); } g.computeVertexNormals(); return g; });
        this.extras.push(add(lens, once("lensM" + (index % 3), () => new THREE.MeshPhysicalMaterial({ color: ["#1c3550", "#5a2414", "#1b1c20"][index % 3], roughness: 0.05, metalness: 0.75, side: THREE.DoubleSide })), kitOn)); for (const x of [1, -1]) this.extras.push(add(once(`temple${x}`, () => new THREE.TubeGeometry(new THREE.LineCurve3(V(x * 0.0735, 0.008, 0.066), V(x * 0.084, 0.010, -0.015)), 1, 0.0028, 5)), once("temple", () => new THREE.MeshStandardMaterial({ color: "#e9ecec", roughness: 0.3 })), kitOn));
      }
    }
    this.pose(0, 0);
  }

  /** Head and shoulders are left out when looking through this rider's eyes; the arms, hands and bike stay. */
  set firstPerson(on: boolean) { this.mat.look.hideHead.value = on ? 1 : 0; this.mat.look.armCut.value = 0.03; this.headGear.visible = !on; for (const e of this.extras) if (e.parent === this.bones.head) e.visible = !on; }
  /** Where the camera sits for the rider's own view. It leans into corners with the bike but does not rock with it. */
  view(out: THREE.Vector3) { const g = this.group, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(g.rotation.x, g.rotation.y, this.lean, "YXZ")); return out.copy(this.eye).multiply(g.scale).applyQuaternion(q).add(g.position); }
  /** Frees what belongs to this rider alone. Shapes stay for the next one. */
  dispose() { this.group.removeFromParent(); this.body.skeleton.dispose(); this.mat.look.bib.value.dispose(); this.mat.dispose(); }
  /** Lean into the corner, without the rocking of a sprint. */
  get cornerLean() { return this.lean; }
  private get eye() { return this.tt ? V(0, 1.36, 0.33) : V(0, 1.47 - 0.05 * this.low + 0.10 * this.stand, 0.15 + 0.10 * this.stand); }

  update(r: RiderState, dt: number, distance = 0) {
    const ease = (v: number, to: number, k: number) => v + (to - v) * Math.min(1, dt * k);
    this.t += dt; this.lean = ease(this.lean, Math.atan((r.v * r.v * r.pose.curv) / 9.81), 5); this.low = ease(this.low, r.tuck, 3); this.tired = ease(this.tired, r.fatigue ?? 0, 0.5);
    const hard = r.power / r.ftp, less = this.up ? 0.8 : 1;   // once standing, a rider sits again only when the effort really drops
    this.up = !this.suit && r.cadence > 0 && (hard > 1.9 * less || (r.grade > 0.05 * less && hard > (this.up ? 1.05 : 1.15))); this.rise = ease(this.rise, this.up ? 1 : 0, 5); this.stand = ease(this.stand, this.rise, 5); this.cad = ease(this.cad, r.cadence, 4); this.drops = ease(this.drops, !this.tt && r.v > 9 && (hard > 1.9 || r.v > 16) ? 1 : 0, 3);
    this.roll += (r.v * dt) / R; this.angle += (this.cad / 60) * Math.PI * 2 * dt; const g = this.group;
    // A little slack at each border, so nobody flickers between two levels.
    const slack = 0.6, was = this.level, level = distance < MID - (was > 0 ? slack : 0) ? 0 : distance < FAR - (was > 1 ? slack : 0) ? 1 : 2;
    if (level !== was) {
      this.level = level; this.body.geometry = (level ? this.model.far : this.model.bodies)[this.face];
      for (const b of this.bits) { const q = b.levels[level]; b.mesh.visible = !!q; if (q) b.mesh.geometry = q; }
      for (const e of this.extras) e.visible = level < 2 && (e.parent !== this.bones.head || !this.mat.look.hideHead.value);
    }
    const shade = distance < SHADOW_RANGE; if (this.bodyShadow.visible !== shade) for (const c of this.casters) c.visible = shade;
    // Out of the saddle the bike tips away from the leg that is pushing: the arm on that side pulls its half of the bars up.
    this.rock = sprintRock(this.angle, this.drops) * this.stand;
    g.position.set(r.x, r.pose.y + 0.03, r.z); g.rotation.set(-Math.atan(r.grade), Math.atan2(r.pose.tx, r.pose.tz) - ((r.lateralGoal - r.lateral) * 0.03) / (1 + r.v * 0.05), this.lean + this.rock); this.pose(this.angle, dt);
  }

  private limb(k: keyof Limb | string, from: THREE.Vector3, to: THREE.Vector3, pole: THREE.Vector3, a: THREE.Bone, b: THREE.Bone) {
    const L = this.limbs[k as "legL"], d = to.clone().sub(from), l = Math.min(d.length(), (L.la + L.lb) * 0.9985); d.normalize();
    const c = (L.la ** 2 + l * l - L.lb ** 2) / (2 * l), p = pole.addScaledVector(d, -pole.dot(d)).normalize(), side = d.clone().cross(p), mid = from.clone().addScaledVector(d, c).addScaledVector(p, Math.sqrt(Math.max(0, L.la ** 2 - c * c)));
    a.position.copy(from); a.quaternion.setFromRotationMatrix(frame(mid.clone().sub(from), side).multiply(L.a)); b.position.copy(mid); b.quaternion.setFromRotationMatrix(frame(to.clone().sub(mid), side).multiply(L.b));
  }
  private pose(q: number, dt: number) {
    const { low, stand, tired, drops } = this, B = this.bones, J = this.model.joints, tt = this.tt, sway = Math.sin(q);
    this.rear.rotation.x = this.roll; this.front.rotation.x = this.parked ? 0.3 : this.roll; this.crank.rotation.x = q;
    // The body is modelled in a mid racing position. Sitting up or getting low turns the pelvis and lets the spine follow.
    const bend = tt ? 0 : this.suit ? 15 : -7 + 19 * low - 3 * stand + 5 * drops, breath = Math.sin(this.t * (1.6 + 1.2 * tired)) * (0.4 + 0.9 * tired), roll = sway * (0.012 + 0.02 * tired) * (1 - 0.5 * stand);
    // Hips, back and head stay nearly upright over the road while the bike rocks beneath them; hands and feet go with the bike.
    const upright = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -this.rock * 0.8), turn = (deg: number, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(deg), 0, z)).premultiply(upright), P = turn(bend * 0.75, roll), W = turn(bend * 0.9, roll * 0.5), C = turn(bend + breath * 0.4, -roll * 0.6);
    const hip = this.hip.clone().add(V(sway * 0.004, 0.062 * stand + Math.sin(q * 2) * (0.002 + 0.006 * stand), 0.15 * stand)).applyQuaternion(upright), step = (n: RiderBone, par: RiderBone, rot: THREE.Quaternion) => { B[n].quaternion.copy(rot); B[n].position.copy(J[n]).sub(J[par]).applyQuaternion(B[par].quaternion).add(B[par].position); };
    B.pelvis.quaternion.copy(P); B.pelvis.position.copy(J.pelvis).sub(this.hip).applyQuaternion(P).add(hip); step("waist", "pelvis", W); step("chest", "waist", C);
    // The head stays level while the back drops; a tired rider lets it hang and nod.
    this.look += ((Math.sin(this.t * 0.21) * Math.sin(this.t * 0.083) > 0.55 && !tt ? 0.35 * Math.sin(this.t * 0.7) : 0) - this.look) * Math.min(1, dt * 2);
    const nod = tired * (10 + 4 * Math.sin(q)); step("neck", "chest", turn(bend * 0.45 + nod * 0.5)); step("head", "neck", new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(nod + bend * 0.12), this.look, tired * 0.05 * sway)).premultiply(upright));
    for (const [n, x, i] of [["L", 1, 0], ["R", -1, 1]] as const) {
      const t = q + (x > 0 ? 0 : Math.PI), pedal = V(x * 0.110, BB - Math.cos(t) * CRANK, -Math.sin(t) * CRANK), tip = 0.24 + 0.20 * Math.cos(t + 1.15), fwd = V(0, -Math.sin(tip), Math.cos(tip)), upv = V(0, Math.cos(tip), Math.sin(tip)), shoe = this.shoes[i];
      this.pedals[i].position.copy(pedal); this.pedals[i].rotation.x = tip * 0.9; shoe.rotation.x = tip; shoe.position.copy(pedal).addScaledVector(fwd, -0.052).addScaledVector(upv, 0.010);
      const ankle = shoe.position.clone().addScaledVector(fwd, -0.072).addScaledVector(upv, 0.108), foot = B[`foot${n}`]; foot.position.copy(ankle); foot.quaternion.setFromAxisAngle(X, tip - rad(14));
      this.limb(`leg${n}`, J[`thigh${n}`].clone().sub(this.hip).applyQuaternion(P).add(hip), ankle, V(x * 0.05, 0.35, 1), B[`thigh${n}`], B[`shin${n}`]);
      step(`clav${n}`, "chest", C); const hand = B[`hand${n}`]; hand.position.copy(J[`hand${n}`]).add(V(x * 0.012, -0.142, -0.055).multiplyScalar(drops)); hand.quaternion.setFromAxisAngle(X, 0.10 * drops);
      this.limb(`arm${n}`, J[`upper${n}`].clone().sub(J[`clav${n}`]).applyQuaternion(C).add(B[`clav${n}`].position), hand.position, this.limbs[`arm${n}`].pole.clone().add(V(x * 0.25 * low * (tt ? 0 : 1), 0, -0.2 * drops)), B[`upper${n}`], B[`fore${n}`]);
    }
  }
}
