import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BIKES } from "../src/sim/bikes";
import { frameGeometry, partsGeometry } from "../src/world/bikes3d";
import { join, simplify } from "../src/world/detail";

const size = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!.getSize(new THREE.Vector3()); };
const triangles = (g: THREE.BufferGeometry) => (g.index ?? g.attributes.position).count / 3;

describe("levels of detail", () => {
  const frame = frameGeometry(BIKES[0]), parts = partsGeometry(BIKES[0]);
  it("keeps the shape of a bike while dropping most of its triangles", () => {
    for (const g of [frame, parts]) {
      const far = simplify(g, 0.013); expect(triangles(far)).toBeLessThan(triangles(g) * 0.4); expect(triangles(far)).toBeGreaterThan(200);
      expect(size(far).distanceTo(size(g))).toBeLessThan(0.026);
      for (const a of ["position", "normal", "color"]) expect((far.attributes[a].array as Float32Array).every(Number.isFinite)).toBe(true);
    }
  });
  it("joins frame and parts without losing any", () => {
    const a = simplify(frame, 0.013), b = simplify(parts, 0.013); expect(triangles(join([a, b]))).toBe(triangles(a) + triangles(b));
  });
});
