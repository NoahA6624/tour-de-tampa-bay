import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Course } from "../src/sim/course";
import { ARCH, ARENA, BOLT } from "../src/world/arena";
import type { Building } from "../src/world/buildings";
import { makeRoom, thin } from "../src/world/landmarks";

const load = (id: string, f: string) => JSON.parse(readFileSync(`public/courses/${id}/${f}`, "utf8")), trees = (id: string) => { const b = readFileSync(`public/courses/${id}/trees.bin`); return new Int16Array(b.buffer, b.byteOffset, b.length / 2); };
describe("the arena in Tampa", () => {
  const course = new Course(load("tampa-crit", "course.json")), { landmarks } = load("tampa-crit", "scenery.json") as { landmarks: string[] };
  it("keeps the bolt and the arch off the road, but in sight of it", () => { for (const [x, z] of [BOLT, ARCH]) { const d = Math.min(...course.d.x.map((q, i) => Math.hypot(q - x, course.d.z[i] - z))); expect(d).toBeGreaterThan(course.d.roadHalfWidth + 6); expect(d).toBeLessThan(40); } });
  it("takes the place of the plain blocks there and no others", () => { const all = load("tampa-crit", "buildings.json") as Building[], left = makeRoom(landmarks, all, course); expect(all.length - left.length).toBeGreaterThan(6); expect(all.length - left.length).toBeLessThan(14); expect(left.some((b) => b.n === "Benchmark International Arena")).toBe(false); });
  it("clears the view of the bolt and keeps the other trees", () => { const all = trees("tampa-crit"), left = thin(landmarks, all, course), u = course.d.treeUnit; expect(left.length).toBeGreaterThan(all.length * 0.95); expect(left.length % 4).toBe(0); for (let i = 0; i < left.length; i += 4) { const x = left[i] * u, z = left[i + 1] * u; expect(Math.hypot(x - BOLT[0], z - BOLT[1])).toBeGreaterThan(12.9); expect(x > ARENA[0] && x < 36 && z > 9 && z < 162).toBe(false); } });
  it("leaves the other courses alone", () => { const other = new Course(load("pinellas-park", "course.json")), all = trees("pinellas-park"); expect(thin([], all, other)).toBe(all); });
});
