import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { Course } from "../src/sim/course";
import { buildField } from "../src/sim/field";
import { makeRider } from "../src/sim/ride";
import { fieldTimes, timeChecks } from "../src/sim/timetrial";

it("times a field over the prologue at T1 and the finish", async () => {
  const course = new Course(JSON.parse(readFileSync("public/courses/prologue/course.json", "utf8"))), env = { rho: 1.18, windX: 0, windZ: 0 }, me = makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tt2"), checks = timeChecks(course, 1);
  expect(checks.map((c) => c.name)).toEqual(["T1", "Finish"]); expect(checks[0].at).toBe(3930);
  const speed = async (level: "cat4" | "pro") => { const f = await fieldTimes(course, env, buildField(me, "helper", level, course, 5), me, level === "pro", checks, () => {}, true); expect(f.length).toBe(39); for (const q of f) { expect(q.times.length).toBe(2); expect(q.times[1]).toBeGreaterThan(q.times[0]); } return f.map((q) => (course.length / q.times[1]) * 3.6).sort((a, b) => b - a); };
  const cat4 = await speed("cat4"), pro = await speed("pro"); console.log("prologue km/h: cat 4", cat4[0].toFixed(1), cat4[38].toFixed(1), "pro", pro[0].toFixed(1), pro[38].toFixed(1));
  expect(pro[0]).toBeGreaterThan(48); expect(pro[0]).toBeLessThan(56); expect(cat4[0]).toBeLessThan(pro[19]);
});

it("gives the same results as before the catalogue grew", async () => {
  // Taken from the code as it was with 13 bikes: every opponent's times on the prologue, for two seeds.
  const course = new Course(JSON.parse(readFileSync("public/courses/prologue/course.json", "utf8"))), env = { rho: 1.18, windX: 1, windZ: 2 }, checks = timeChecks(course, 1); let h = 7;
  for (const seed of [5, 11]) { const me = makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tt2"), f = await fieldTimes(course, env, buildField(me, "helper", "cat3", course, seed), me, false, checks, () => {}, true); for (const c of f.map((q) => `${q.name}${q.times.map((t) => t.toFixed(2))}`).join("|")) h = (h * 31 + c.charCodeAt(0)) >>> 0; }
  expect(h).toBe(522131791);
}, 30000);
