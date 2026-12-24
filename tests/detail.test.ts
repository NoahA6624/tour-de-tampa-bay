import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { bikeShape } from "../src/world/bikes";
import { join, simplify } from "../src/world/detail";

const size = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!.getSize(new THREE.Vector3()); };
const triangles = (g: THREE.BufferGeometry) => (g.index ?? g.attributes.position).count / 3;

describe("levels of detail", () => {
  const { bike: [frame], front: [parts] } = bikeShape("tarmac-sl9");
  it("keeps the shape of a model while dropping most of its triangles", () => {
    for (const g of [frame, parts]) {
      const far = simplify(g, 0.013); expect(triangles(far)).toBeLessThan(triangles(g) * 0.55); expect(triangles(far)).toBeGreaterThan(200);
      expect(size(far).distanceTo(size(g))).toBeLessThan(0.026);
      for (const a of ["position", "normal", "color"]) expect((far.attributes[a].array as Float32Array).every(Number.isFinite)).toBe(true);
    }
  });
  it("joins frame and parts without losing any", () => {
    const a = simplify(frame, 0.013), b = simplify(parts, 0.013); expect(triangles(join([a, b]))).toBe(triangles(a) + triangles(b));
  });
});
