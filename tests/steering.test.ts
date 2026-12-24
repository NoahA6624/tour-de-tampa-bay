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

describe("automatic steering", () => {
  /** Comes up on slower riders without touching a key: how close the nearest shoulder came, and how far in front we end up. */
  const overtake = (lanes: number[], auto?: boolean) => {
    const spec = { massKg: 75, heightM: 1.8 }, me = makeRider(0, "You", spec, "tarmac-sl8", "amateur", 280), ride = new Ride(course, { rho: 1.17, windX: 0, windZ: 0 }, me, { cornerBraking: false, segments: false, autoSteer: auto });
    me.s = 1000; me.v = 11; course.pose(me.s, me.pose); const slow = lanes.map((lateral, i) => { const o = makeRider(i + 1, "Slow", spec, "tarmac-sl8", "amateur", 200); o.s = 1040; o.v = 7; course.pose(o.s, o.pose); ride.riders.push(o); return { o, lateral }; });
    ride.step(1 / 60); me.lateral = me.lateralGoal = lanes[0]; for (const q of slow) q.o.lateral = q.o.lateralGoal = q.lateral;
    let room = 9; for (let t = 0; t < 25; t += 1 / 60) { me.power = 330; for (const q of slow) { q.o.power = 90; q.o.lateral = q.o.lateralGoal = q.lateral; } ride.step(1 / 60); for (const { o } of slow) if (Math.abs(me.s - o.s) < 1.7) room = Math.min(room, Math.abs(me.lateral - o.lateral)); }
    return { room, clear: me.s - slow[0].o.s, me, ride };
  };
  it("goes round a slower rider with no key pressed", () => { const r = overtake([0.2]); expect(r.clear).toBeGreaterThan(15); expect(r.room).toBeGreaterThan(0.7); });
  it("finds the open side of a group", () => { for (const lanes of [[0, 0.8, 1.6], [0, -0.8, -1.6]]) expect(overtake(lanes).room).toBeGreaterThan(0.7); });
  it("comes back to the racing line afterwards", () => { const { me } = overtake([0.2]); expect(Math.abs(me.lateral - me.pose.line)).toBeLessThan(0.6); });
  it("stays where it is steered when switched off", () => {
    const { me, ride } = overtake([2.5], false); ride.steer = 1; for (let t = 0; t < 0.5; t += 1 / 60) ride.step(1 / 60); ride.steer = 0; for (let t = 0; t < 2; t += 1 / 60) ride.step(1 / 60);
    const at = me.lateral; for (let t = 0; t < 15; t += 1 / 60) { me.power = 250; ride.step(1 / 60); } expect(me.lateral).toBeCloseTo(at, 1);
  });
  it("sits still on a wheel instead of weaving", () => {
    const spec = { massKg: 75, heightM: 1.8 }, me = makeRider(0, "You", spec, "tarmac-sl8", "amateur", 280), o = makeRider(1, "Wheel", spec, "tarmac-sl8", "amateur", 280), ride = new Ride(course, { rho: 1.17, windX: 0, windZ: 0 }, me, { cornerBraking: false, segments: false }); ride.riders.push(o); me.s = 1000; o.s = 1003; me.v = o.v = 10; for (const r of [me, o]) course.pose(r.s, r.pose);
    let off = 0; for (let t = 0; t < 30; t += 1 / 60) { o.power = 220; me.power = 220 + (1003 - 1000 - (o.s - me.s)) * -60; ride.step(1 / 60); if (t > 5) off = Math.max(off, Math.abs(me.lateral - o.lateral)); } expect(off).toBeLessThan(0.7);
  });
});
