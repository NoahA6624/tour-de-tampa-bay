import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Course } from "../src/sim/course";
import { makeRider, Ride } from "../src/sim/ride";

const course = new Course(JSON.parse(readFileSync("public/courses/north-loop/course.json", "utf8")));
/** Rides behind another rider, steers for `held` seconds, and says how far across the road that moved us a second and a half later. */
const press = (way: -1 | 1, held: number, before: -1 | 0 | 1 = 0) => {
  const me = makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tarmac-sl8", "amateur", 280), other = makeRider(1, "Other", { massKg: 75, heightM: 1.8 }, "tarmac-sl8", "amateur", 280);
  const ride = new Ride(course, { rho: 1.17, windX: 0, windZ: 0 }, me, { cornerBraking: true, segments: false }); ride.riders.push(other); other.s = 4;
  const go = (steer: number, s: number) => { ride.steer = steer; for (let t = 0; t < s - 1e-6; t += 1 / 60) { me.power = other.power = 220; ride.step(1 / 60); } };
  go(0, 30); if (before) go(before, 0.5); const from = me.lateral; go(way, held); go(0, 1.5); return (me.lateral - from) * way;
};

describe("steering", () => {
  it("moves on a quick tap, either way", () => { for (const way of [-1, 1] as const) { expect(press(way, 1 / 60)).toBeGreaterThan(0.35); expect(press(way, 1 / 60)).toBeLessThan(1); } });
  it("follows the newest press, not the one before", () => { for (const way of [-1, 1] as const) expect(press(way, 0.1, -way as -1 | 1)).toBeGreaterThan(0.35); });
  it("adds up taps the same way", () => { for (const way of [-1, 1] as const) expect(press(way, 1 / 60, way)).toBeGreaterThan(press(way, 1 / 60) + 0.4); });
  it("goes further the longer it is held", () => expect(press(1, 1)).toBeGreaterThan(press(1, 0.1) + 1));
});
