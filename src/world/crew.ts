import * as THREE from "three";
import { at, Shape } from "./instances";
import { shoeGeometry, V } from "./human";
import { kitById } from "./kits";
import { bodyMaterial, eyeTexture, RIDER_BONES, riderModel, type RiderBone } from "./rider";
import { carve, egg, sculpt, smin } from "./sdf";
import { simplify } from "./detail";

/** What somebody is doing with their arms. */
export type Stance = "easy" | "hips" | "phone" | "folded" | "carry";
export interface Person { x: number; y: number; z: number; rot: number; stance: Stance; /** Shirt: a team's kit id, or a plain color. */ shirt: string; shorts: string; look: number; cap: string | null; tall: number; seed: number }

const LOOKS = [["#cf9676", "#2c1d13", 0, 0.7], ["#7b4a31", "#0f0c0a", 1, 0.35], ["#dda68a", "#6b4a2b", 0, 0.5], ["#c9966c", "#14100e", 2, 0.35], ["#e0b096", "#9a9389", 0, 0.3], ["#b57b56", "#1a130e", 2, 0.6]] as const;
const cache = new Map<string, unknown>(), once = <T,>(k: string, f: () => T): T => (cache.has(k) ? cache.get(k) : cache.set(k, f()).get(k)) as T;

/** Elbows and wrists for the left side (+x), measured from the shoulder. */
const ARMS: Record<Stance, { elbow: [number, number, number]; hand: [number, number, number]; /** The other arm hangs. */ one?: boolean }> = {
  easy: { elbow: [0.05, -1, 0.02], hand: [-0.03, -1, 0.3] }, hips: { elbow: [0.72, -0.68, -0.25], hand: [-0.62, -0.52, 0.5] }, phone: { elbow: [0.02, -0.72, 0.7], hand: [-0.42, 0.8, 0.45] },
  folded: { elbow: [0.1, -0.95, 0.28], hand: [-0.93, 0.12, 0.42] }, carry: { elbow: [0.06, -1, 0.05], hand: [-0.1, 0.08, 1], one: true },
};
const dir = (a: THREE.Vector3, b: THREE.Vector3) => b.clone().sub(a).normalize(), turnX = (deg: number) => new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), THREE.MathUtils.degToRad(deg));

/** The rider's body stood up, with its joints: the same people as in the race, off the bike. */
function skeleton(stance: Stance) {
  return once(`bones/${stance}`, () => {
    const J = riderModel("road").joints, rot = {} as Record<RiderBone, THREE.Quaternion>, pos = {} as Record<RiderBone, THREE.Vector3>, leanOf = (a: RiderBone, b: RiderBone) => (Math.atan2(J[b].z - J[a].z, J[b].y - J[a].y) * 180) / Math.PI;
    const step = (n: RiderBone, par: RiderBone, q: THREE.Quaternion) => { rot[n] = q; pos[n] = J[n].clone().sub(J[par]).applyQuaternion(rot[par]).add(pos[par]); };
    const legs = V(0.012, -1, 0.012), shins = V(0.0, -1, -0.03), up = J.thighL.distanceTo(J.shinL) + J.shinL.distanceTo(J.footL) + 0.106;
    rot.pelvis = turnX(3 - leanOf("pelvis", "waist")); pos.pelvis = V(0, up + 0.035, -0.03); step("waist", "pelvis", turnX(-2 - leanOf("waist", "chest"))); step("chest", "waist", turnX(5 - leanOf("chest", "neck"))); step("neck", "chest", turnX(17 - leanOf("neck", "head"))); step("head", "neck", turnX(stance === "phone" ? 2 : 0));
    for (const [s, x] of [["L", 1], ["R", -1]] as const) {
      const b = (n: string) => `${n}${s}` as RiderBone, limb = (n: RiderBone, end: RiderBone, to: THREE.Vector3) => { to.x *= x; rot[n].premultiply(new THREE.Quaternion().setFromUnitVectors(dir(J[n], J[end]).applyQuaternion(rot[n]), to.normalize())); };
      // Hips: the legs carry on below the pelvis wherever it has turned to.
      rot[b("thigh")] = turnX(0); pos[b("thigh")] = V(x * 0.098, up, -0.005); limb(b("thigh"), b("shin"), legs.clone().setX(0.03)); step(b("shin"), b("thigh"), turnX(-20)); limb(b("shin"), b("foot"), shins.clone().setX(0.012)); step(b("foot"), b("shin"), turnX(-14));
      const A = ARMS[stance], hang = A.one && x < 0 ? ARMS.easy : A, chest = rot.chest; step(b("clav"), "chest", chest.clone()); step(b("upper"), b("clav"), chest.clone()); limb(b("upper"), b("fore"), V(...hang.elbow)); step(b("fore"), b("upper"), rot[b("upper")].clone()); limb(b("fore"), b("hand"), V(...hang.hand)); step(b("hand"), b("fore"), rot[b("fore")].clone());
    }
    return { rot, pos };
  });
}
/** The body in a stance: positions and normals. */
function posed(stance: Stance, face: number) {
  return once(`posed/${stance}/${face}`, () => {
    const g = riderModel("road").bodies[face], { rot, pos } = skeleton(stance), P = g.attributes.position, N = g.attributes.normal, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, p = new Float32Array(P.count * 3), n = new Float32Array(P.count * 3), v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), J = riderModel("road").joints;
    for (let i = 0; i < P.count; i++) { a.set(0, 0, 0); b.set(0, 0, 0); for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (!w) continue; const q = RIDER_BONES[si.getComponent(i, k)]; a.addScaledVector(v.fromBufferAttribute(P, i).sub(J[q]).applyQuaternion(rot[q]).add(pos[q]), w); b.addScaledVector(v.fromBufferAttribute(N, i).applyQuaternion(rot[q]), w); } a.toArray(p, i * 3); b.normalize().toArray(n, i * 3); }
    return { p, n };
  });
}
/** Triangles with a corner that `keep` wants. */
const cut = (g: THREE.BufferGeometry, keep: (i: number) => boolean) => { const idx: number[] = []; for (let i = 0; i < g.index!.count; i += 3) { const t = [0, 1, 2].map((k) => g.index!.getX(i + k)); if (t.some(keep)) idx.push(...t); } return idx; };
/** Skin that shows: head, neck, forearms and calves. Clothes cover the rest, so it is left out. */
function skin(stance: Stance, face: number) {
  return once(`skin/${stance}/${face}`, () => {
    const g = riderModel("road").bodies[face], Z = g.attributes.zone;
    return { ...posed(stance, face), zone: Z.array, wrap: g.attributes.wrap.array, face: g.attributes.face.array, idx: cut(g, (i) => (Z.getX(i) > 0.02 ? Z.getX(i) > 0.76 : Z.getY(i) > 0.02 ? Z.getY(i) > 0.42 : Z.getZ(i) > 0.93)) };
  });
}
/** A T-shirt and shorts, cut from the body itself and let out: they hang straight from the chest and widen to the hem. `cloth` holds which piece it is and the height above the shirt's hem. */
function clothes(stance: Stance) {
  return once(`clothes/${stance}`, () => {
    const g = riderModel("road").bodies[0], Z = g.attributes.zone, { p, n } = posed(stance, 0), { pos: B } = skeleton(stance), hip = B.thighL.y, sh = B.upperL.y, hem = hip - 0.045, x0 = 0, z0 = B.waist.z, count = Z.count, out = { pos: [] as number[], nor: [] as number[], uv: [] as number[], zone: [] as number[], cloth: [] as number[], idx: [] as number[] };
    const arm = (i: number) => Z.getY(i) > 0.02, leg = (i: number) => Z.getX(i) > 0.02, A = 32, wrapped = (a: number) => ((a % A) + A) % A, around = (x: number, z: number) => ((Math.atan2(x - x0, z - z0) / Math.PI + 1) * A) / 2;
    // How far the body reaches in every direction at chest and hip height.
    const ring = (from: number, to: number) => { const r = new Float32Array(A); for (let i = 0; i < count; i++) { const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2]; if (arm(i) || y < from || y > to) continue; const a = wrapped(Math.round(around(x, z))); for (const [k, w] of [[a, 1], [wrapped(a + 1), 0.97], [wrapped(a - 1), 0.97]]) r[k] = Math.max(r[k], Math.hypot(x - x0, z - z0) * w); } return r.map((_, i) => (r[wrapped(i - 1)] + 2 * r[i] + r[wrapped(i + 1)]) / 4); };
    const chest = ring(sh - 0.2, sh - 0.12), hips = ring(hip - 0.1, hip + 0.07), read = (r: Float32Array, a: number) => { const f = Math.floor(a), t = a - f; return r[wrapped(f)] * (1 - t) + r[wrapped(f + 1)] * t; };
    const piece = (kind: number, keep: (i: number) => boolean) => {
      const o = out.pos.length / 3, S = THREE.MathUtils.smoothstep; for (let i = 0; i < count; i++) {
        let x = p[i * 3], z = p[i * 3 + 2]; const y = p[i * 3 + 1], low = S(sh - y, 0.08, 0.5), wide = kind ? 0.013 + 0.02 * S(Z.getX(i), 0.15, 0.8) : arm(i) ? 0.009 + 0.017 * S(Z.getY(i), 0.1, 0.5) : 0.008 + 0.014 * low; x += n[i * 3] * wide; z += n[i * 3 + 2] * wide; const Y = y + n[i * 3 + 1] * wide * (kind ? 0.3 : 0.7);
        if (!kind && !arm(i) && y < sh - 0.16) { const a = around(x, z), d = Math.hypot(x - x0, z - z0) || 1, t = S(sh - 0.16 - y, 0, sh - 0.16 - hip), to = (read(chest, a) * (1 - t) + read(hips, a) * t) * 0.985 + 0.012 + 0.024 * t, near = S(hip + 0.17 - y, 0, 0.09), q = (Math.max(d, to) * (1 - near) + to * 1.04 * near) / d; x = x0 + (x - x0) * q; z = z0 + (z - z0) * q; }
        // Soft folds, only in the shading. Below the waist the shirt faces straight out, whatever the body under it does.
        const flat = kind || arm(i) ? 0 : S(hip + 0.13 - y, 0, 0.08), rad = Math.hypot(x - x0, z - z0) || 1, N = [n[i * 3] * (1 - flat) + ((x - x0) / rad) * flat, n[i * 3 + 1] * (1 - flat), n[i * 3 + 2] * (1 - flat) + ((z - z0) / rad) * flat], f = 0.13 * Math.sin(y * 34 + x * 25 + 1.7 * Math.sin(z * 27)) * (kind ? 0.8 : 0.35 + low), nx = N[0] + f * 0.5, ny = N[1] * (kind || arm(i) ? 1 : 1 - 0.6 * low) + f, nz = N[2] + f * 0.3, l = Math.hypot(nx, ny, nz) || 1; out.pos.push(x, Y, z); out.nor.push(nx / l, ny / l, nz / l); out.zone.push(Z.getX(i), Z.getY(i), Z.getZ(i)); out.cloth.push(kind, Y - hem);
        const back = arm(i) ? n[i * 3 + 2] < 0 : z < z0; out.uv.push(kind ? 0.5 : (back ? 0.75 : 0.25) + THREE.MathUtils.clamp((back ? -x : x) / 0.62, -0.49, 0.49) * 0.5, kind ? 0.04 : 0.1 + 0.9 * THREE.MathUtils.clamp((Y - hip + 0.14) / (sh + 0.1 - hip + 0.14), 0, 1));
      }
      for (const i of cut(g, keep)) out.idx.push(o + i);
    };
    piece(0, (i) => (arm(i) ? Z.getY(i) < 0.6 : p[i * 3 + 1] > hip + 0.065)); piece(1, (i) => !arm(i) && (leg(i) ? Z.getX(i) < 0.92 : Z.getZ(i) < 0.2));
    // The body folds in around the seat, so the last stretch of the shirt is a plain tube that hangs from the waist.
    const rows = [hip + 0.092, hip + 0.05, hip, hem - 0.012]; for (let q = 0; q < 64; q++) for (let r = 0; r < 3; r++) {
      const o = out.pos.length / 3, back = Math.cos(((q + 0.5) / 32 - 1) * Math.PI) < 0;
      for (const [i, j] of [[q, r], [q + 1, r], [q, r + 1], [q + 1, r + 1]]) { const a = i / 2, y = rows[j], h = (a * 2 / A - 1) * Math.PI, t = THREE.MathUtils.smoothstep(sh - 0.16 - y, 0, sh - 0.16 - hip), R = ((read(chest, a) * (1 - t) + read(hips, a) * t) * 0.985 + 0.012 + 0.024 * t) * 1.04 + (j ? 0 : -0.002), nx = Math.sin(h), nz = Math.cos(h), x = x0 + nx * R, z = z0 + nz * R, f = 0.13 * Math.sin(y * 34 + x * 25 + 1.7 * Math.sin(z * 27)), l = Math.hypot(nx + f * 0.5, f, nz + f * 0.3);
        out.pos.push(x, y, z); out.nor.push((nx + f * 0.5) / l, f / l, (nz + f * 0.3) / l); out.zone.push(0, 0, 0); out.cloth.push(0, y - hem); out.uv.push((back ? 0.75 : 0.25) + THREE.MathUtils.clamp((back ? -x : x) / 0.62, -0.49, 0.49) * 0.5, 0.1 + 0.9 * THREE.MathUtils.clamp((y - hip + 0.14) / (sh + 0.1 - hip + 0.14), 0, 1)); }
      out.idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
    }
    return out;
  });
}
/** Shirt and shorts are trimmed per pixel, so their edges are clean whatever the triangles underneath. */
function fabric(map: THREE.Texture | null) {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: !map, roughness: 0.86, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 zone; attribute vec2 cloth; varying vec3 vZone; varying vec2 vCloth;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvZone=zone; vCloth=cloth;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vZone; varying vec2 vCloth;")
      .replace("#include <map_fragment>", "float cutAt=vCloth.x>.5?(.86-vZone.x)*.4:vZone.y>.02?(.53-vZone.y)*.3:min(vCloth.y,vZone.x>.02?1.:(1.0-vZone.z)*.5); if(cutAt<0.) discard;\n#include <map_fragment>\ndiffuseColor.rgb*=1.-.3*(smoothstep(.016,.018,cutAt)-smoothstep(.019,.021,cutAt)); bool low=vCloth.x<.5&&vCloth.y<.22; if(!gl_FrontFacing&&!low) diffuseColor.rgb*=.55;")
      // The body's folds around the groin turn some triangles of the shirt over. There the way the cloth faces counts.
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nif(low){ vec3 straight=normalize(vNormal); if(dot(straight,vViewPosition)>0.) normal=straight; }");
  };
  m.customProgramCacheKey = () => `fabric${!map}`; return m;
}
/** Joins indexed shapes that have the same attributes. */
function stack(list: THREE.BufferGeometry[]) { const o = new THREE.BufferGeometry(), idx: number[] = []; let n = 0; for (const g of list) { for (let i = 0; i < g.index!.count; i++) idx.push(g.index!.getX(i) + n); n += g.attributes.position.count; } for (const k of Object.keys(list[0].attributes)) { const v = new Float32Array(n * 3); let q = 0; for (const g of list) { v.set(g.attributes[k].array as Float32Array, q); q += g.attributes[k].array.length; } o.setAttribute(k, new THREE.BufferAttribute(v, 3)); } o.setIndex(idx); return o; }
const cap = () => once("cap", () => { const out = egg([0, 0.043, -0.014], [0.0895, 0.094, 0.127]), inn = egg([0, 0.034, -0.014], [0.0815, 0.086, 0.118]), brim = egg([0, 0.047, 0.115], [0.074, 0.0075, 0.082]); return sculpt((x, y, z) => { const crown = carve(Math.max(out(x, y, z), 0.03 + 0.12 * Math.max(0, z - 0.02) - y), inn(x, y, z), 0.003); return smin(crown, Math.max(brim(x, y - 0.35 * x * x * -6, z), 0.075 - z), 0.006); }, [-0.1, 0.0, -0.15], [0.1, 0.145, 0.205], 0.005); });
const hair = () => once("hair", () => { const out = egg([0, 0.042, -0.018], [0.0885, 0.097, 0.128]); return sculpt((x, y, z) => { const edge = 0.052 * THREE.MathUtils.smoothstep(z, -0.02, 0.07) + 0.012 - 0.075 * THREE.MathUtils.smoothstep(-z, 0.02, 0.1); return Math.max(out(x, y, z) + 0.0032 * Math.sin(x * 150 + z * 60) * Math.sin(z * 170 + y * 40), (edge - y) * 0.7); }, [-0.1, -0.09, -0.155], [0.1, 0.15, 0.115], 0.0062); });

/** Standing people shift their weight a little. Every material of theirs moves in step. */
function sway<T extends THREE.Material>(m: T, time: { value: number }): T {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => { before.call(m, s, r); s.uniforms.uTime = time; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 sway; uniform float uTime;").replace("#include <project_vertex>", "{ float h=sway.y*sway.y, a=uTime*.7+sway.x*40.; transformed.x+=h*.011*(sin(a)+.6*sin(a*.43+2.)); transformed.z+=h*.009*sin(a*.61+1.); }\n#include <project_vertex>"); };
  m.customProgramCacheKey = () => `${key}/sway`; return m;
}

/** Positions and colors only, with what the materials would trim away left out, for people seen from afar. */
function tinted(g: THREE.BufferGeometry, kind: string, a: string, c: string, team: (kit: string) => string) {
  const o = new THREE.BufferGeometry(), Z = g.attributes.zone, W = g.attributes.cloth, n = g.attributes.position.count, col = new Float32Array(n * 3), k = new THREE.Color(), tone = kind === "skin" ? LOOKS[+a] : null, [one, two] = (tone ? ["#e8e9e8", tone[0]] : kind === "shirt" ? [c, team(a)] : ["#000", "#000"]).map((q) => new THREE.Color(q));
  for (let i = 0; i < n; i++) { if (tone) k.copy(Z.getX(i) > 1.7 ? one : two); else if (kind === "shirt") k.copy(W.getX(i) ? one : two); else k.fromBufferAttribute(g.attributes.color, i); k.toArray(col, i * 3); }
  const trim = (i: number) => !W || (W.getX(i) ? Z.getX(i) < 0.88 : Z.getY(i) > 0.02 ? Z.getY(i) < 0.55 : W.getY(i) > -0.02), idx: number[] = [], I = g.index!; for (let i = 0; i < I.count; i += 3) { const t = [0, 1, 2].map((q) => I.getX(i + q)); if (t.every(trim)) idx.push(...t); }
  o.setAttribute("position", g.attributes.position); o.setAttribute("normal", g.attributes.normal); o.setAttribute("color", new THREE.BufferAttribute(col, 3)); o.setIndex(idx); return o;
}
/** Everybody standing around the buses, merged into a few meshes. `shirtOf` gives a team's shirt. */
export function buildPeople(list: Person[], noise: THREE.Texture, time: { value: number }, shirtOf: (kit: string, shorts: string) => THREE.Texture): { full: THREE.Group; /** The same people with a fraction of the triangles. */ light: THREE.Group } {
  const full = new THREE.Group(), light = new THREE.Group(), mats = new Map<string, { pos: number[]; nor: number[]; sway: number[]; extra: Record<string, number[]>; idx: number[] }>(), M = new THREE.Matrix4(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
  /** Adds a copy of a shape under one material. */
  const put = (key: string, who: Person, base: THREE.Matrix4, local: THREE.Matrix4 | null, pos: ArrayLike<number>, nor: ArrayLike<number>, idx: ArrayLike<number>, extra: Record<string, [ArrayLike<number>, number]>) => {
    const b = mats.get(key) ?? { pos: [], nor: [], sway: [], extra: {}, idx: [] }; mats.set(key, b); const o = b.pos.length / 3, m = local ? M.copy(base).multiply(local) : M.copy(base), used = new Int32Array(pos.length / 3).fill(-1); nm.getNormalMatrix(m); const mirrored = m.determinant() < 0, more = Object.entries(extra).map(([n, [a, s]]) => ({ a, s, to: (b.extra[n] ??= []) })); let met = 0;
    for (let i = 0; i < idx.length; i++) { const k = idx[mirrored && i % 3 ? i + (i % 3 === 1 ? 1 : -1) : i]; let to = used[k]; if (to < 0) { to = met++; used[k] = to; v.set(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]).applyMatrix4(m); b.pos.push(v.x, v.y, v.z); b.sway.push(who.seed, Math.max(0, v.y - who.y)); v.set(nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]).applyMatrix3(nm).normalize(); b.nor.push(v.x, v.y, v.z); for (const { a, s, to: e } of more) for (let q = 0; q < s; q++) e.push(a[k * s + q]); } b.idx.push(o + to); }
  };
  const geo = (key: string, who: Person, base: THREE.Matrix4, local: THREE.Matrix4 | null, g: THREE.BufferGeometry, extra: Record<string, [ArrayLike<number>, number]>) => put(key, who, base, local, g.attributes.position.array, g.attributes.normal.array, g.index!.array, extra);
  const J = riderModel("road").joints, shoe = once("shoe", () => simplify(shoeGeometry(), 0.008)), tint = (n: number, c: string) => { const k = new THREE.Color(c), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); return a; };
  for (const q of list) {
    const base = at(q.x, q.y, q.z, 0, q.rot, 0, q.tall, q.tall, q.tall), { rot, pos } = skeleton(q.stance), face = LOOKS[q.look][2], s = skin(q.stance, face);
    put(`skin/${q.look}`, q, base, null, s.p, s.n, s.idx, { zone: [s.zone, 3], wrap: [s.wrap, 2], face: [s.face, 3] });
    const cl = clothes(q.stance); const plain = q.shirt.startsWith("#"), garment: Record<string, [ArrayLike<number>, number]> = { zone: [cl.zone, 3], cloth: [cl.cloth, 2] };
    if (plain) { const a = new THREE.Color(q.shirt), b = new THREE.Color(q.shorts), c = new Float32Array(cl.zone.length); for (let i = 0; i < c.length / 3; i++) (cl.cloth[i * 2] ? b : a).toArray(c, i * 3); garment.color = [c, 3]; } else garment.uv = [cl.uv, 2];
    put(plain ? "plain" : `shirt/${q.shirt}/${q.shorts}`, q, base, null, cl.pos, cl.nor, cl.idx, garment);
    const head = new THREE.Matrix4().compose(pos.head, rot.head, V(1, 1, 1)), eyes = riderModel("road").eyes[face]; geo("eyes", q, base, head, eyes, { uv: [eyes.attributes.uv.array, 2] });
    const top = head.clone().multiply(new THREE.Matrix4().makeTranslation(...J.crown.clone().sub(J.head).toArray())).multiply(at(0, 0, 0, THREE.MathUtils.degToRad(riderModel("road").headPitch))).multiply(at(0, -0.03, 0)), wear = (hat: THREE.BufferGeometry, id: string, color: string, size: number) => { const l = once(`${id}/light`, () => simplify(hat, 0.009)); geo("cloth", q, base, top.clone().multiply(at(0, 0, 0, 0, 0, 0, size, size, size)), l, { color: [tint(l.attributes.position.count, color), 3] }); }; wear(hair(), "hair", LOOKS[q.look][1], q.cap ? 0.95 : 1); if (q.cap) wear(cap(), "cap", q.cap, 1.01);
    for (const f of ["L", "R"] as const) geo("cloth", q, base, at(pos[`foot${f}`].x, 0, pos[`foot${f}`].z + 0.072, 0, f === "L" ? 0.07 : -0.07, 0, f === "L" ? 1.13 : -1.13, 1.12, 1.05), shoe, { color: [tint(shoe.attributes.position.count, ["#e9ebea", "#2a2d31", "#9aa3a8", "#5a6b7a"][Math.floor(q.seed * 4)]), 3] });
    if (q.stance === "phone") { const p = pos.handL.clone().add(pos.handR).multiplyScalar(0.5), g = once("phone", () => { const t = new Shape().add(new THREE.BoxGeometry(0.075, 0.15, 0.009), "#101214").add(new THREE.PlaneGeometry(0.068, 0.142), "#7fa3b5", at(0, 0, -0.0052, 0, Math.PI)).build(); return simplify(t, 0.0005); }); geo("cloth", q, base, at(p.x, p.y + 0.1, p.z + 0.07, -0.12), g, { color: [g.attributes.color.array, 3] }); }
  }
  const plain = kitById("leader"), far: THREE.BufferGeometry[] = [];
  for (const [key, b] of mats) {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(b.nor, 3)); g.setAttribute("sway", new THREE.Float32BufferAttribute(b.sway, 2)); for (const [n, a] of Object.entries(b.extra)) g.setAttribute(n, new THREE.Float32BufferAttribute(a, a.length / (b.pos.length / 3))); g.setIndex(b.idx);
    const [kind, a, c] = key.split("/"); let m: THREE.Material;
    if (kind === "skin") { const [tone, dark, , stubble] = LOOKS[+a], body = bodyMaterial(plain, { skin: tone, hair: dark, long: false, gloves: false, number: 0, build: 0, stubble }, noise); body.look.bare.value = 1; m = body; }
    else if (kind === "shirt") m = fabric(shirtOf(a, c));
    else if (kind === "plain") m = fabric(null);
    else if (kind === "eyes") m = new THREE.MeshPhysicalMaterial({ map: eyeTexture(), roughness: 0.08, clearcoat: 1 }); else m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
    sway(m, time); const o = new THREE.Mesh(g, m); o.receiveShadow = true; full.add(o); if (kind !== "eyes") far.push(simplify(tinted(g, kind, a, c, (id) => kitById(id).base), 0.05));
  }
  const f = new THREE.Mesh(stack(far), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide })); f.receiveShadow = true; light.add(f); return { full, light };
}
