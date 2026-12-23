import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { roadHelmet, ttHelmet } from "../src/world/human";
import { parseRider, RIDER_BONES } from "../src/world/rider";

const meta = JSON.parse(readFileSync("public/models/rider.json", "utf8"));
/** Helmets as cyclist.ts puts them on: 3 cm below the crown point, slightly stretched. */
const GEAR = { road: { make: roadHelmet, scale: [1.03, 0.95, 1.04] }, tt: { make: ttHelmet, scale: [1.04, 1.04, 1.04] } } as const;

describe.each(["road", "tt"] as const)("%s helmets", (pose) => {
  const b = readFileSync(`public/models/rider_${pose}.bin`), m = parseRider(meta, pose, b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), H = RIDER_BONES.indexOf("head"), g = GEAR[pose];
  const shell = new THREE.Mesh(g.make().scale(...(g.scale as unknown as [number, number, number])).translate(0, -0.03, 0), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), level = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -m.headPitch);
  it.each(m.bodies.map((_, i) => i))("fit head %i with no gap and nothing poking through", (face) => {
    const P = m.bodies[face].attributes.position, si = m.bodies[face].attributes.skinIndex, sw = m.bodies[face].attributes.skinWeight, skull: THREE.Vector3[] = [], ray = new THREE.Raycaster(), from = new THREE.Vector3(0, 0.01, 0);
    for (let i = 0; i < P.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === H) w += sw.getComponent(i, k); const v = new THREE.Vector3().fromBufferAttribute(P, i).sub(m.joints.crown).applyQuaternion(level); if (w > 0.9 && v.y > 0.03) skull.push(v); }
    expect(skull.length).toBeGreaterThan(100); let out = -1, gap = 0;
    // From the middle of the head outwards: the skin has to come before the outside of the helmet, and close to the inside of it.
    for (const v of skull) { const d = v.clone().sub(from), r = d.length(); ray.set(from, d.normalize()); const hit = ray.intersectObject(shell); if (hit.length < 2) continue; out = Math.max(out, r - hit.at(-1)!.distance); gap = Math.max(gap, hit[0].distance - r); }
    console.log(pose, face, "outermost skin against the shell", (out * 1000).toFixed(1), "mm, widest gap", (gap * 1000).toFixed(1), "mm"); expect(out).toBeLessThan(0); expect(gap).toBeLessThan(0.035);
    const eye = new THREE.Box3().setFromBufferAttribute(m.eyes[face].attributes.position as THREE.BufferAttribute).getCenter(new THREE.Vector3()).add(m.joints.head).sub(m.joints.crown).applyQuaternion(level); expect(Math.abs(eye.y + 0.03)).toBeLessThan(0.006);
  });
});
