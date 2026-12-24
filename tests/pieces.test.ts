import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { stretches, type Fence } from "../src/world/farm";
import { at, Shape } from "../src/world/instances";

describe("building scenery in small pieces", () => {
  it("copies parts exactly as three.js would place them", () => {
    const m = at(3, 1, -7, 0.4, 1.1, -0.3, 1.5, 0.7, 2), g = new Shape().add(new THREE.SphereGeometry(1, 5, 4), 0xff8800).add(new THREE.BoxGeometry(1, 2, 3), 0x3366cc, m).build(), whole = new THREE.BoxGeometry(1, 2, 3).toNonIndexed().applyMatrix4(m);
    const first = new THREE.SphereGeometry(1, 5, 4).index!.count, n = whole.attributes.position.count; expect(g.attributes.position.count).toBe(first + n);
    for (const k of ["position", "normal", "uv"]) { const a = g.attributes[k], b = whole.attributes[k]; for (let i = 0; i < n; i++) for (let c = 0; c < b.itemSize; c++) expect(a.getComponent(first + i, c)).toBeCloseTo(b.getComponent(i, c), 4); }
    const blue = new THREE.Color(0x3366cc); expect(g.attributes.color.getZ(first)).toBeCloseTo(blue.b, 5);
  });
  it("cuts a long fence into short stretches that join up", () => {
    const f = (k: Fence["k"], n: number): Fence => ({ k, p: Array.from({ length: n }, (_, i) => [i * 2, 0, 0]).flat() });
    for (const [k, longest] of [["screen", 11], ["hedge", 22], ["iron", 62], ["board", 202]] as const) for (const n of [2, 3, 14, 400]) {
      const list = stretches(f(k, n)); expect(list[0][0]).toBe(0); expect(list[list.length - 1][1]).toBe((n - 1) * 3);
      list.forEach(([a, b], i) => { expect(((b - a) / 3) * 2).toBeLessThanOrEqual(longest); if (i) expect(a).toBe(list[i - 1][1]); });
    }
  });
});
