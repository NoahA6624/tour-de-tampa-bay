import { readFileSync } from "node:fs";
import * as THREE from "three";
import { vi } from "vitest";
import { Cyclist } from "../src/world/cyclist";
import { kitById } from "../src/world/kits";
import { loadRiders } from "../src/world/rider";
import { makeRider } from "../src/sim/ride";

/** Riders as the game builds and poses them, without a screen: every drawing on a canvas is swallowed. */
export async function getDressed() {
  const nothing: unknown = new Proxy(function () {}, { get: (_t, k) => (k === "width" || k === "actualBoundingBoxAscent" ? 100 : k === Symbol.toPrimitive ? () => 1 : k === "then" ? undefined : nothing), set: () => true, apply: () => nothing });
  vi.stubGlobal("document", { createElement: () => ({ width: 1, height: 1, getContext: () => nothing }) });
  vi.stubGlobal("Image", class { onerror?: () => void; set src(_: string) { setTimeout(() => this.onerror?.()); } });
  vi.stubGlobal("fetch", async (f: string) => { try { return new Response(readFileSync(`public/${f}`)); } catch { return new Response(null, { status: 404 }); } });
  vi.spyOn(THREE.TextureLoader.prototype, "loadAsync").mockResolvedValue(new THREE.Texture() as never); await loadRiders();
}
export interface Stance { road?: boolean; look?: number; fatigue?: number; tuck?: number }
/** A rider of a team in time trial clothes, on the time trial bike or on a road bike. */
export function ride(team: string, index: number, { road = false, look = 0, fatigue = 0, tuck = 1 }: Stance = {}) {
  const r = Object.assign(makeRider(index, "", { massKg: 72, heightM: 1.8 }, road ? "tarmac-sl8" : "p5"), { tuck, fatigue, power: 250, cadence: 90, v: 12, pose: { x: 0, y: 0, z: 0, tx: 0, tz: 1, curv: 0 } });
  const c = new Cyclist(r, kitById(team), index, new THREE.Texture(), undefined, team, true); for (let i = 0; i < 80; i++) c.update(r, 0.1);
  Object.assign(c, { look }); c.update(r, 1e-6); c.group.updateMatrixWorld(true); return c;
}
/** Every point of the posed body in the helmet's millimetres. `bulk` is how much a heavy rider's trunk is puffed out, in metres. */
export function bodyPoints(c: Cyclist, bulk = 0.009) {
  const { body, headGear } = c as unknown as { body: THREE.SkinnedMesh; headGear: THREE.Group }, to = headGear.children[0].matrixWorld.clone().invert(), g = body.geometry, zone = g.attributes.zone, n = new THREE.Vector3(), out: THREE.Vector3[] = [], P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(P, i), t = zone.getZ(i); if (zone.getX(i) + zone.getY(i) <= 0.02) v.addScaledVector(n.fromBufferAttribute(g.attributes.normal, i), bulk * (1 - THREE.MathUtils.smoothstep(t, 0.85, 1.1)));
    out.push(body.applyBoneTransform(i, v).applyMatrix4(body.matrixWorld).applyMatrix4(to).multiplyScalar(1000));
  }
  return out;
}
