import { readdirSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { fence, stretches, type Fence } from "../src/world/farm";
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
  it("keeps a hedge as thick and as tall as it should be", () => {
    for (const [k, h] of [["hedge", 1.2], ["screen", 2.4]] as const) {
      const f: Fence = { k, h, p: [0, 0, 0, 6, 0, 0, 12, 0, 0] }, box = new THREE.Box3().setFromObject(fence(f, 0, 6)), most = h > 1.4 ? 0.7 : 0.52;
      expect(box.max.y).toBeGreaterThan(h * 0.85); expect(box.max.y).toBeLessThan(h + most * 0.6);
      expect(box.max.z).toBeGreaterThan(most * 0.8); expect(box.max.z).toBeLessThan(most * 1.5); expect(box.min.z).toBeGreaterThan(-most * 1.5);
    }
  });
  it("never passes the color of one part on to the next", () => {
    const g = new Shape().add(new THREE.BoxGeometry(), 0xff0000).add(new THREE.BoxGeometry(), "##oops").build(); expect(g.attributes.color.getY(40)).toBe(1);
  });
  it("finds only well-written colors in the scenery files", () => {
    for (const c of readdirSync("public/courses")) {
      const d = JSON.parse(readFileSync(`public/courses/${c}/scenery.json`, "utf8")) as { props?: { c?: string }[]; signs?: Record<string, string>[] };
      for (const q of d.props ?? []) if (q.c) expect(q.c, c).toMatch(/^[0-9a-f]{6}$/i);
      for (const s of d.signs ?? []) for (const k of ["b", "f", "m", "q"]) if (s[k]) expect(s[k], `${c} ${s.t}`).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});
