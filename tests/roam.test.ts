import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Course, type CourseData } from "../src/sim/course";
import { Network, type NetworkData } from "../src/sim/network";
import { makeRider, Ride } from "../src/sim/ride";
import { Roam } from "../src/sim/roam";

const IDS = ["prologue", "north-loop", "tampa-crit", "pinellas-park", "brooksville"], read = (id: string, f: string) => JSON.parse(readFileSync(`public/courses/${id}/${f}.json`, "utf8"));
const world = (id: string) => { const course = new Course(read(id, "course") as CourseData); return { course, net: new Network(read(id, "network") as NetworkData, course) }; };
const W = Object.fromEntries(IDS.map((id) => [id, world(id)])) as Record<string, ReturnType<typeof world>>;
const ENV = { rho: 1.18, windX: 0, windZ: 0 };
const start = (id: string, at = 0) => { const roam = new Roam(W[id].course, W[id].net, at), p = makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tarmac"), ride = new Ride(roam, ENV, p, { cornerBraking: true, segments: true }); p.power = 260; p.lateral = p.lateralGoal = 2; roam.follow(0); ride.place(); return { roam, ride, p }; };
/** Rides on, and fails on any jump: the rider may not move faster than their speed allows, nor swing round at once. */
const go = (q: ReturnType<typeof start>, steps: number, each?: () => boolean | void) => {
  let { x, z } = q.p, h = Math.atan2(q.p.pose.tz, q.p.pose.tx), y = q.p.pose.y;
  for (let i = 0; i < steps; i++) {
    q.ride.step(0.05); q.roam.follow(q.p.s); const d = Math.hypot(q.p.x - x, q.p.z - z), h2 = Math.atan2(q.p.pose.tz, q.p.pose.tx), turn = Math.abs(Math.atan2(Math.sin(h2 - h), Math.cos(h2 - h)));
    if (d > q.p.v * 0.05 * 1.9 + 0.12 || turn > 0.2 || Math.abs(q.p.pose.y - y) > 0.16 || Number.isNaN(q.p.v)) throw new Error(`jump at ${q.p.s.toFixed(1)} on ${q.roam.name(q.p.s)}: moved ${d.toFixed(2)} at ${q.p.v.toFixed(1)} m/s, turned ${turn.toFixed(2)}, rose ${(q.p.pose.y - y).toFixed(2)}`);
    ({ x, z } = q.p); h = h2; y = q.p.pose.y; if (each?.()) return true;
  }
  return false;
};

describe("free ride roads", () => {
  it.each(IDS)("%s: the course itself is followed for a lap, timed, when no turn is chosen", (id) => {
    const q = start(id, 50), L = W[id].course.length; go(q, L > 20000 ? 9000 : 6000);
    expect(q.roam.station(q.p.s)).not.toBeNull(); expect(Math.abs(W[id].course.delta(50 + q.p.s, q.roam.station(q.p.s)!))).toBeLessThan(Math.max(6, q.p.s * 0.01));
  });
  it.each(IDS)("%s: any turns can be taken without a jump", (id) => {
    for (const seed of [1, 2, 3]) { let n = seed * 7919, last: unknown = null; const q = start(id, W[id].course.length * (seed / 4)), R = () => (n = (n * 48271) % 2147483647) / 2147483647; go(q, 7000, () => { const j = q.roam.next; if (j && j !== last && j.s - q.p.s < 120) { last = j; const open = j.options.map((o, i) => (o.to ? -1 : i)).filter((i) => i >= 0); q.roam.choose(open[Math.floor(R() * open.length)]); } }); expect(q.p.s).toBeGreaterThan(1200); }
  }, 30000);
  it("turning round leads back past the place where the ride began", () => {
    const q = start("prologue", 600), x = q.p.x, z = q.p.z; go(q, 700); q.roam.turnBack(q.p.s, q.p.v); expect(go(q, 1500, () => Math.hypot(q.p.x - x, q.p.z - z) < 7)).toBe(true); expect(q.roam.at(q.p.s).dir).toBe(-1);
    q.roam.turnBack(q.p.s, q.p.v); go(q, 600); expect(q.roam.at(q.p.s).dir).toBe(1);
  });
  it("leads a rider who left the course back to it, the right way round", () => {
    let tried = 0, worst = 0, wrong = 0; for (const id of ["prologue", "north-loop", "tampa-crit"]) for (const at of [300, 900, 1400, 2300]) {
      const q = start(id, at), { roam, p } = q; let off = -1; roam.head(null);
      // Take the first ordinary side street, ride it for a while, then ask for the way back.
      go(q, 9000, () => { const j = roam.next, k = j ? j.options.findIndex((o) => !o.course && !o.to) : -1; if (roam.station(p.s) !== null) { if (k >= 0) roam.choose(k); return; } if (off < 0) off = p.s; return p.s > off + 60; });
      if (off < 0) continue; tried++; roam.head("course"); const from = p.s; go(q, 20000, () => roam.station(p.s) !== null); expect(roam.station(p.s)).not.toBeNull(); worst = Math.max(worst, p.s - from); go(q, 60); if (roam.at(p.s).dir < 0) wrong++;
    }
    expect(tried).toBeGreaterThan(5); expect(worst).toBeLessThan(2500); expect(wrong).toBe(0);
  }, 30000);
  it("sprints and laps only count on the course, ridden the right way", () => {
    const q = start("prologue", W.prologue.course.length - 300); go(q, 1100); expect(q.ride.laps.length).toBe(0); q.roam.turnBack(q.p.s, q.p.v); go(q, 1600); expect(q.ride.laps.length).toBe(0);
  });
  it.each(IDS)("%s: a lap and its sprints take as long as on the closed course", (id) => {
    const lap = (open: boolean) => {
      const q = start(id), { course } = W[id], p = open ? q.p : makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tarmac"), ride = open ? q.ride : new Ride(course, ENV, p, { cornerBraking: true, segments: true }); p.power = 420; p.lateral = p.lateralGoal = 2; ride.place();
      for (let i = 0; i < 60000 && ride.laps.length < 1; i++) { ride.step(0.1); if (open) q.roam.follow(p.s); } return { laps: ride.laps, results: ride.results.map((r) => r.segment.name) };
    }, open = lap(true), closed = lap(false);
    // In the open the rider keeps to their lane, so tight corners cost a little more than on the racing line.
    expect(open.laps.length).toBe(1); expect(Math.abs(open.laps[0] / closed.laps[0] - 1)).toBeLessThan(0.1); expect(open.results).toEqual(closed.results);
  }, 60000);
  it("a slower rider keeps the say over turns, and the group waits for one who stops", () => {
    const { roam, ride, p } = start("prologue", 900), mates = [1, 2, 3].map((i) => makeRider(i, `Mate ${i}`, { massKg: 72, heightM: 1.8 }, "tarmac")); ride.addPartners(mates); p.power = 110; let offered = 0, near = 0;
    const on = (steps: number, each?: () => void) => { for (let i = 0; i < steps; i++) { ride.step(0.1); roam.follow(p.s, Math.max(...ride.riders.map((r) => r.s)), Math.min(...ride.riders.map((r) => r.s))); each?.(); } }, lead = () => Math.max(...mates.map((r) => r.s)) - p.s;
    on(6000, () => { near = Math.max(near, lead()); const j = roam.next; if (j && j.s - p.s < 150) offered++; }); expect(near).toBeLessThan(90); expect(offered).toBeGreaterThan(300);
    p.power = 0; on(3000); expect(lead()).toBeLessThan(120); expect(roam.turnBack(p.s, p.v, Math.max(...ride.riders.map((r) => r.s))) - p.s).toBeLessThan(200);
  }, 30000);
  it("no wind blows in a tunnel", () => { const q = start("prologue", 900); q.p.power = 420; q.roam.head(W.prologue.net.portals.find((p) => p.to === "north-loop")!); expect(q.roam.air(q.p.s)).toBe(1); go(q, 20000, () => (q.roam.leaving(q.p.s)?.past ?? 0) > 20); expect(q.roam.air(q.p.s)).toBe(0); }, 30000);
  it.each(IDS.flatMap((id) => W[id].net.portals.map((p) => [id, p.to] as const)))("%s to %s: the way there is found, and the road carries on into the other course", (id, to) => {
    const q = start(id, W[id].course.length * 0.3), portal = W[id].net.portals.find((p) => p.to === to)!; q.p.power = 420; q.roam.head(portal);
    expect(go(q, 60000, () => (q.roam.leaving(q.p.s)?.past ?? 0) > 100)).toBe(true);
    const other = W[to].net.portals.find((p) => p.to === id)!, s = q.p.s, v = q.p.v, side = q.p.lateral; q.roam.cross(s, W[to].course, W[to].net, other, 12, 300); q.ride.place();
    const e = other.street.n - 1; expect(Math.hypot(q.p.x - other.street.x[e], q.p.z - other.street.z[e])).toBeLessThan(330); expect(q.p.pose.y).toBeCloseTo(other.street.y[e], 1); expect(q.roam.arriving(s)!.along).toBeGreaterThan(300); expect([q.p.s, q.p.v, q.p.lateral]).toEqual([s, v, side]);
    expect(go(q, 12000, () => q.roam.station(q.p.s) !== null)).toBe(true);
  }, 60000);
  it("can turn round inside a tunnel before and after the change of course", () => {
    const q = start("prologue", 900), out = W.prologue.net.portals.find((p) => p.to === "north-loop")!; q.roam.head(out); go(q, 20000, () => (q.roam.leaving(q.p.s)?.past ?? 0) > 60); q.roam.turnBack(q.p.s, q.p.v); expect(go(q, 6000, () => q.roam.station(q.p.s) !== null)).toBe(true);
    q.roam.head(out); go(q, 20000, () => (q.roam.leaving(q.p.s)?.past ?? 0) > 60); q.roam.cross(q.p.s, W["north-loop"].course, W["north-loop"].net, W["north-loop"].net.portals.find((p) => p.to === "prologue")!, 12, 300); q.ride.place(); go(q, 100); q.roam.turnBack(q.p.s, q.p.v); go(q, 800); expect(q.roam.leaving(q.p.s)!.past).toBeGreaterThan(200);
  }, 30000);
  it("every road between courses has one coming the other way", () => { for (const id of IDS) for (const p of W[id].net.portals) { expect(existsSync(`public/courses/${p.to}/network.json`)).toBe(true); const back = W[p.to].net.portals.find((q) => q.to === id); expect(back?.kind).toBe(p.kind); } });
});
