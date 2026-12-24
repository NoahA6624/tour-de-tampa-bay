import { readFileSync } from "node:fs";
import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { headgear, HELMETS } from "../src/world/helmets";
import { EDGE, glasses, levels, sculptShell, solid, straps } from "../src/world/helmets/shell";
import { TEAM_KITS } from "../src/world/kits";
import { parseRider, RIDER_BONES } from "../src/world/rider";
import { teamBike, teamInfo } from "../src/world/teams";
import { bodyPoints, getDressed, ride } from "./posed";

const meta = JSON.parse(readFileSync("public/models/rider.json", "utf8")), H = RIDER_BONES.indexOf("head"), KINDS = ["road", "trial"] as const, tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const riders = Object.fromEntries(KINDS.map((k) => { const pose = k === "road" ? "road" : "tt", b = readFileSync(`public/models/rider_${pose}.bin`); return [k, parseRider(meta, pose, b.buffer.slice(b.byteOffset, b.byteOffset + b.length))]; }));
/** What the single helmets of before cost at middle distance, far away and in the shadows, with their straps and glasses. */
const LIMIT = { road: [16812, 2710, 506], trial: [23858, 4397, 793] };

/** Every point of a rider's body in helmet coordinates, and how much of it moves with the head. */
function skin(kind: "road" | "trial", face: number) {
  const m = riders[kind], level = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -m.headPitch), { position: P, skinIndex: si, skinWeight: sw } = m.bodies[face].attributes, out: { v: THREE.Vector3; head: number }[] = [];
  for (let i = 0; i < P.count; i++) { let head = 0; for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === H) head += sw.getComponent(i, k); const v = new THREE.Vector3().fromBufferAttribute(P, i).sub(m.joints.crown).applyQuaternion(level); v.y += 0.03; if (v.length() < 0.4) out.push({ v, head }); }
  return out;
}

it("every team has a helmet maker", () => { for (const k of TEAM_KITS) expect(Object.keys(HELMETS)).toContain(teamInfo(k.id)?.helmet); expect(new Set(TEAM_KITS.map((k) => teamInfo(k.id)!.helmet)).size).toBe(Object.keys(HELMETS).length); });

describe.each(KINDS)("%s helmets", (kind) => {
  const trial = kind === "trial";
  describe.each(Object.keys(HELMETS))("%s", (name) => {
    const s = HELMETS[name][kind], { shell: d, rim } = solid(s, trial), whole = sculptShell(s, trial, true);
    it("is closed, finite and outward facing", () => {
      const p = whole.attributes.position, q = whole.index!, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), edges = new Map<string, number>(); let volume = 0;
      for (const v of p.array) if (!Number.isFinite(v)) throw new Error("not finite"); for (const v of whole.attributes.mark.array) if (!Number.isFinite(v)) throw new Error("mark not finite");
      for (let i = 0; i < q.count; i += 3) { const t = [0, 1, 2].map((k) => q.getX(i + k)); a.fromBufferAttribute(p, t[0]); b.fromBufferAttribute(p, t[1]); c.fromBufferAttribute(p, t[2]); volume += a.dot(b.cross(c)) / 6; for (let k = 0; k < 3; k++) { const [u, v] = [t[k], t[(k + 1) % 3]].sort((x, y) => x - y), e = `${u}/${v}`; edges.set(e, (edges.get(e) ?? 0) + 1); } }
      expect(volume).toBeGreaterThan(0.0004); expect([...edges.values()].filter((n) => n % 2).length).toBe(0);
    });
    it.each(riders[kind].bodies.map((_, i) => i))("fits head %i with no gap and nothing poking through", (face) => {
      const from = new THREE.Vector3(0, 0.04, 0); let out = -1, gap = 0, bite = 99, open = 0, count = 0;
      for (const { v, head } of skin(kind, face)) {
        // No part of the body, from nose to shoulder blades, may touch the shell.
        bite = Math.min(bite, d(v.x * 1000, v.y * 1000, v.z * 1000)); if (head < 0.9 || v.y * 1000 < rim(v.z * 1000) + 8 || v.y < 0.06) continue; count++;
        // From the middle of the head outwards: the skin has to come before the outside of the helmet, and close to the inside of it.
        const w = v.clone().sub(from), r = w.length(); w.normalize(); let first = 0, last = 0; for (let t = r - 0.02; t < r + 0.09; t += 0.0005) if (d((from.x + w.x * t) * 1000, (from.y + w.y * t) * 1000, (from.z + w.z * t) * 1000) < 0) { first ||= t; last = t; }
        if (!first) { open++; continue; } out = Math.max(out, r - last); gap = Math.max(gap, first - r);
      }
      console.log(name, kind, face, `shell ${(-out * 1000).toFixed(1)} mm outside the skin at least, widest gap ${(gap * 1000).toFixed(1)}, closest to the body ${bite.toFixed(1)}`);
      expect(count).toBeGreaterThan(80); expect(open).toBe(0); expect(out).toBeLessThan(-0.005); expect(gap).toBeLessThan(0.022); expect(bite).toBeGreaterThan(0.5);
      const m = riders[kind], eye = new THREE.Box3().setFromBufferAttribute(m.eyes[face].attributes.position as THREE.BufferAttribute).getCenter(new THREE.Vector3()).add(m.joints.head).sub(m.joints.crown).applyQuaternion(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -m.headPitch)); expect(Math.abs(eye.y + 0.03)).toBeLessThan(0.006);
    });
    it("leaves room for the glasses", () => { if (trial) return; const p = glasses().attributes.position; let near = 99; for (let i = 0; i < p.count; i++) near = Math.min(near, d(p.getX(i) * 1000, p.getY(i) * 1000, p.getZ(i) * 1000)); expect(near).toBeGreaterThan(1); });
    it("costs no more than the plain helmet did, except close by", () => {
      const l = levels(sculptShell(s, trial), straps(trial), trial ? null : glasses(), trial), n = l.slice(1).map(tris); console.log(name, kind, "triangles", tris(l[0]), ...n); n.forEach((t, i) => expect(t).toBeLessThanOrEqual(LIMIT[kind][i])); expect(tris(l[0])).toBeLessThan(60000);
    }, 30000);
  });
});

/** What a camera sees of a helmet on a bare head: shares of shell, dark inside and skin, above the nape. `yaw` is degrees away from straight behind. */
function behind(kind: "road" | "trial", name: string, points: ReturnType<typeof skin>, yaw: number, up: number) {
  const { shell, outer, slotted } = solid(HELMETS[name][kind], kind === "trial"), a = (yaw * Math.PI) / 180, b = (up * Math.PI) / 180, to = new THREE.Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b)), right = new THREE.Vector3(0, 1, 0).cross(to).normalize(), over = to.clone().cross(right), CELL = 12, seen = new Map<string, number>();
  // The head as a height map towards the camera.
  for (const { v, head } of points) { if (head < 0.9 || v.y < (kind === "trial" ? -0.03 : 0.045)) continue; const p = v.clone().multiplyScalar(1000), k = `${Math.round(p.dot(right) / CELL)}/${Math.round(p.dot(over) / CELL)}`; seen.set(k, Math.max(seen.get(k) ?? -999, p.dot(to))); }
  let bare = 0, dark = 0, paint = 0; const p = new THREE.Vector3();
  for (let i = -13; i <= 13; i++) for (let j = -11; j <= 17; j++) {
    const at = (t: number) => p.set(0, 0, 0).addScaledVector(right, i * CELL).addScaledVector(over, j * CELL).addScaledVector(to, t), head = seen.get(`${i}/${j}`) ?? -400; let t = 330, hit = false;
    while (t > head) { at(t); const d = shell(p.x, p.y, p.z); if (d < 0.4) { hit = true; break; } t -= Math.max(0.4, d * 0.6); }
    if (hit && p.y > (kind === "trial" ? -35 : 45)) { if (-outer(p.x, p.y, p.z) > EDGE + 1.5 && slotted(p.x, p.y, p.z) > 5) dark++; else paint++; } else if (!hit && head > -400) bare++;
  }
  return { bare: bare / (paint + dark + bare), dark: dark / (paint + dark + bare) };
}
describe.each(KINDS)("%s helmets from behind", (kind) => {
  it.each(Object.keys(HELMETS))("%s covers the back of the head and shows no hollow", (name) => {
    for (const face of [0, 1, 2]) { const points = skin(kind, face); for (const yaw of [0, 25, 50]) for (const up of [0, 20, 40]) { const { bare, dark } = behind(kind, name, points, yaw, up), where = `head ${face}, ${yaw} degrees to the side, ${up} up: bare ${bare.toFixed(3)}, dark ${dark.toFixed(3)}`; expect(bare, where).toBeLessThan(0.01); if (kind === "trial") expect(dark, where).toBeLessThan(0.04); } }
  }, 90000);
});

describe("dressed for a time trial", () => {
  beforeAll(getDressed);
  it("everyone wears the aero suit and helmet, also on a road bike", () => {
    // Tarpon Springs and Skyway ride a maker that has no time trial bike.
    const road = (id: string) => teamBike(id, "climber", true)!.kind !== "tt"; expect(TEAM_KITS.filter((t) => road(t.id)).length).toBeGreaterThan(0);
    for (const t of TEAM_KITS) { const c = ride(t.id, 0, { road: road(t.id) }) as unknown as { suit: boolean; headGear: THREE.Group }; expect(c.suit).toBe(true); expect((c.headGear.children[0].children[0] as THREE.Mesh).material).toBe(headgear(t.id, true, 0).material); }
  });
  it.each([["the time trial bike", false], ["a road bike", true]] as const)("no helmet touches the body on %s, also with the head turned", (_, road) => {
    const shells = Object.entries(HELMETS).map(([n, b]) => [n, solid(b.trial, true).shell] as const);
    for (const look of road ? [0, 0.35, -0.35] : [0]) for (const fatigue of [0, 1]) for (const i of [0, 1, 3]) { const p = bodyPoints(ride("stpete", i, { road, look, fatigue })); for (const [n, d] of shells) { let near = 99; for (const v of p) near = Math.min(near, d(v.x, v.y, v.z)); expect(near, `${n}, turned ${look}, tired ${fatigue}, rider ${i}`).toBeGreaterThan(1); } }
  }, 60000);
  it("a team shares one sheet of lettering", () => {
    const make = vi.spyOn(document, "createElement"), before = make.mock.calls.length; for (const i of [0, 1, 2, 3, 4, 5]) headgear("ybor", false, i); expect(make.mock.calls.length - before).toBe(1); make.mockRestore();
  });
});
