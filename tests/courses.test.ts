import { run } from "../src/world/steps";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { barrierSpots, planZones } from "../src/world/furniture";
import { mouths } from "../src/world/road";
import { Course } from "../src/sim/course";
import { makeRider, Ride } from "../src/sim/ride";
import { Heights } from "../src/world/ground";

/** Every generated course must be rideable and have nothing standing in the road. */
const ids = readdirSync("public/courses").filter((d) => existsSync(`public/courses/${d}/course.json`));
describe.each(ids)("course %s", { timeout: 30000 }, (id) => {
  const dir = `public/courses/${id}/`, json = (f: string) => JSON.parse(readFileSync(dir + f, "utf8"));
  const i16 = (f: string) => { const b = readFileSync(dir + f); return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  const course = new Course(json("course.json")), d = course.d, hw = d.roadHalfWidth, hts = new Heights(i16("terrain.bin"), course);
  const cells = new Map<string, number[]>();
  for (let i = 0; i < course.n; i++) { const k = `${Math.floor(d.x[i] / 20)},${Math.floor(d.z[i] / 20)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(i); }
  const gap = (x: number, z: number) => {
    let m = 99; const a = Math.floor(x / 20), b = Math.floor(z / 20);
    for (let u = a - 1; u <= a + 1; u++) for (let v = b - 1; v <= b + 1; v++) for (const i of cells.get(`${u},${v}`) ?? []) m = Math.min(m, Math.hypot(d.x[i] - x, d.z[i] - z));
    return m;
  };

  /** Between two directions of the course that run side by side. */
  const onMedian = (x: number, z: number) => { const near: number[] = []; for (let i = 0; i < course.n; i++) if (Math.hypot(d.x[i] - x, d.z[i] - z) < hw + 4.5) near.push(i); return near.some((i) => Math.abs(i - near[0]) > 40 && (d.x[i] - x) * (d.x[near[0]] - x) + (d.z[i] - z) * (d.z[near[0]] - z) < 0); };

  it("has no tree, building, boat or pier in the road, and no boat on land", () => {
    const t = i16("trees.bin"), bad: string[] = [];
    for (let i = 0; i < t.length; i += 4) { const g = gap(t[i] * d.treeUnit, t[i + 1] * d.treeUnit); if (g < hw + 1.8 && !(g > hw + 0.6 && onMedian(t[i] * d.treeUnit, t[i + 1] * d.treeUnit))) bad.push(`tree ${g.toFixed(1)} m`); }
    for (const b of json("buildings.json") as { p: number[] }[]) for (let i = 0; i < b.p.length; i += 2) if (gap(b.p[i], b.p[i + 1]) < hw) bad.push("building");
    const w = json("water.json") as { boats: number[][]; piers: number[][] };
    for (const [x, z, len] of w.boats) { if (gap(x, z) < len / 2 + hw + 3) bad.push("boat"); if (hts.at(x, z) > 0) bad.push("boat on land"); }
    for (const p of w.piers) for (let i = 0; i < p.length; i += 2) if (gap(p[i], p[i + 1]) < hw + 2) bad.push("pier");
    expect(bad).toEqual([]);
  });
  it("never puts up more than one row of barriers on each side", () => {
    const spots = barrierSpots(course, planZones(course, run(mouths(course, json("roads.json"))), false)), grid = new Map<string, typeof spots>(), key = (x: number, z: number) => `${Math.floor(x / 5)},${Math.floor(z / 5)}`; for (const q of spots) (grid.get(key(q.x, q.z)) ?? grid.set(key(q.x, q.z), []).get(key(q.x, q.z))!).push(q);
    let doubled = 0; for (const q of spots) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of grid.get(key(q.x + a * 5, q.z + b * 5)) ?? []) { if (o === q || Math.abs(Math.cos(o.rot - q.rot)) < 0.95) continue; const dx = o.x - q.x, dz = o.z - q.z, across = Math.abs(dx * Math.sin(q.rot) + dz * Math.cos(q.rot)), along = Math.abs(dx * Math.cos(q.rot) - dz * Math.sin(q.rot)); if (along < 1.2 && across < 4) doubled++; }
    console.log(id, "barriers", spots.length, "shared", spots.filter((q) => q.shared).length, "doubled", doubled); expect(spots.length).toBeGreaterThan(300); expect(doubled).toBe(0);
  });
  it("keeps the ground below the road and within sane heights", () => {
    let over = 0; for (let i = 0; i < course.n; i++) if (hts.at(d.x[i], d.z[i]) > d.y[i] + 0.02) over++;
    expect(over).toBe(0);
    let lo = 0, hi = 0; for (const v of hts.cm) { lo = Math.min(lo, v); hi = Math.max(hi, v); } expect(lo).toBeGreaterThan(-500); expect(hi).toBeLessThan(9000);
  });
  it("can be ridden for a whole lap, on the road, at a sensible speed", () => {
    const r = new Ride(course, { rho: 1.18, windX: 0, windZ: 0 }, makeRider(0, "You", { massKg: 78, heightM: 1.8 }, "tarmac-sl8"), { cornerBraking: true, segments: false });
    let worst = 0, slow = 99, steep = 0;
    while (!r.laps.length && r.time < 9000) { r.player.power = 250; r.step(1 / 30); worst = Math.max(worst, Math.abs(r.player.lateral)); steep = Math.max(steep, Math.abs(r.player.grade)); if (r.time > 40) slow = Math.min(slow, r.player.v); }
    const kmh = course.length / r.laps[0] * 3.6; console.info(`${id}: ${(r.laps[0] / 60).toFixed(1)} min at 250 W, ${kmh.toFixed(1)} km/h, slowest ${(slow * 3.6).toFixed(0)} km/h, steepest ${(steep * 100).toFixed(1)} %`);
    expect(kmh).toBeGreaterThan(32); expect(kmh).toBeLessThan(42); expect(worst).toBeLessThan(hw); expect(slow * 3.6).toBeGreaterThan(d.rural ? 8 : 18); expect(steep).toBeLessThan(d.rural ? 0.12 : 0.08);
  });
});
