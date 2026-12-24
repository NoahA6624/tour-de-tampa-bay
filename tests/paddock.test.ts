import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Course, type CourseData } from "../src/sim/course";
import { Heights } from "../src/world/ground";
import { APRON, BUS, park, TRUCK, type Bay, type Site } from "../src/world/paddock";
import { cutRoads } from "../src/world/road";

type P = [number, number];
const ids = readdirSync("public/courses").filter((d) => existsSync(`public/courses/${d}/course.json`));
const inside = (p: P[] | number[], x: number, z: number) => { const q = p.flat(); let on = false; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) if (q[i + 1] > z !== q[j + 1] > z && x < ((q[j] - q[i]) * (z - q[i + 1])) / (q[j + 1] - q[i + 1]) + q[i]) on = !on; return on; };
/** Points half a metre apart all over what one team takes up: bus, riders and truck. */
function ground(b: Bay): P[] {
  const out: P[] = [], fill = (x: number, z: number, l: number, from: number, to: number) => { for (let a = -l / 2; a <= l / 2; a += 0.5) for (let o = from; o <= to; o += 0.5) out.push([x + b.ux * a + b.nx * o, z + b.uz * a + b.nz * o]); };
  fill(b.x, b.z, BUS.long, -BUS.wide, APRON - 1); if (b.truck) fill(b.truck[0], b.truck[1], TRUCK.long, -TRUCK.wide, 1); return out;
}
const box = (b: Bay, x: number, z: number, l: number, from: number, to: number): P[] => [[-l / 2, from], [l / 2, from], [l / 2, to], [-l / 2, to]].map(([a, o]) => [x + b.ux * a + b.nx * o, z + b.uz * a + b.nz * o]);

describe.each(ids)("team area of %s", (id) => {
  const dir = `public/courses/${id}/`, json = (f: string) => JSON.parse(readFileSync(dir + f, "utf8")), bin = (f: string) => { const b = readFileSync(dir + f); return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  const d = json("course.json") as CourseData, course = new Course(d), sc = json("scenery.json"), a = bin("trees.bin"), b = bin("cover.bin"), trees = new Int16Array(a.length + b.length); trees.set(a); trees.set(b, a.length);
  const hts = new Heights(bin("terrain.bin"), course), buildings = json("buildings.json") as { p: number[] }[], site: Site = { course, buildings, roads: cutRoads(json("roads.json"), sc.cuts), trees, scenery: sc, height: (x, z) => hts.at(x, z) };
  it.each([8, 10])("has room for %i teams, clear of the course, buildings, trees and water", (n) => {
    const bays = park(site, n), X = d.x[0], Z = d.z[0]; expect(bays).toHaveLength(n); expect(bays[0].truck).not.toBeNull(); expect(Math.hypot(bays[0].x - X, bays[0].z - Z)).toBeLessThan(150);
    const near = (x: number, z: number) => Math.hypot(x - X, z - Z) < 450, road = d.x.map((x, i): P => [x, d.z[i]]).filter((p) => near(...p)), walls = buildings.filter((q) => near(q.p[0], q.p[1])), trunks: P[] = []; for (let i = 0; i < trees.length; i += 4) { const x = trees[i] * d.treeUnit, z = trees[i + 1] * d.treeUnit; if (near(x, z)) trunks.push([x, z]); }
    for (const q of bays) {
      for (const [x, z] of ground(q)) { expect(Math.min(...road.map((p) => Math.hypot(p[0] - x, p[1] - z)))).toBeGreaterThan(d.roadHalfWidth + 4); expect(walls.some((w) => inside(w.p, x, z))).toBe(false); expect(hts.at(x, z)).toBeGreaterThan(0.4); }
      const parts = [box(q, q.x, q.z, BUS.long, -BUS.wide, APRON - 1), ...(q.truck ? [box(q, ...q.truck, TRUCK.long, -TRUCK.wide, 1)] : [])]; expect(trunks.filter((t) => parts.some((p) => inside(p, ...t)))).toEqual([]);
      expect(Math.hypot(q.ux, q.uz)).toBeCloseTo(1, 5); expect(q.ux * q.nx + q.uz * q.nz).toBeCloseTo(0, 5);
      // Nobody parks on anybody else.
      for (const o of bays) if (o !== q) expect(ground(o).some((p) => parts.some((r) => inside(r, ...p)))).toBe(false);
    }
  });
});
