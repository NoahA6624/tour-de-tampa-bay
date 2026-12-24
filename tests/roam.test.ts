import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { coursesIn, placeOf } from "../src/courses";
import { Course, type CourseData } from "../src/sim/course";
import { Loop, Network, type NetworkData, type Portal } from "../src/sim/network";
import { makeRider, Ride } from "../src/sim/ride";
import { Roam } from "../src/sim/roam";

const IDS = ["prologue", "north-loop", "tampa-crit", "pinellas-park", "brooksville"], read = (id: string, f: string) => JSON.parse(readFileSync(`public/courses/${id}/${f}.json`, "utf8"));
const PLACES = [...new Set(IDS.map(placeOf))], NETS: Record<string, Network> = Object.fromEntries(PLACES.map((p) => { const [first, second] = coursesIn(p), courses = [read(first, "course"), ...(second ? [read(p, "joined").course] : [])].map((d) => new Course(d as CourseData)); return [p, new Network(read(p, "network") as NetworkData, courses)]; }));
/** Each course as it is raced, and as a part of the open roads. */
const W = Object.fromEntries(IDS.map((id) => { const net = NETS[placeOf(id)]; return [id, { course: new Course(read(id, "course") as CourseData), net, loop: net.loops.find((q) => q.id === id)! }]; }));
const ENV = { rho: 1.18, windX: 0, windZ: 0 };
const start = (id: string, at = 0) => { const roam = new Roam(W[id].net, W[id].loop, at), p = makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tarmac"), ride = new Ride(roam, ENV, p, { cornerBraking: false, segments: true }); p.power = 260; p.lateral = p.lateralGoal = 2; roam.head(roam.loop); roam.follow(0); ride.place(); return { roam, ride, p }; };
/** Asks for the way somewhere, and turns round if that is shorter. */
const aim = (roam: Roam, goal: Portal | Loop, s: number, v: number) => { roam.head(goal); const at = roam.behind(s, v); if (at !== null) roam.turnBack(s, v, s, at); };
/** Rides on, and fails on any jump: the rider may not move faster than their speed allows, nor swing round tighter than a street corner. */
const go = (q: ReturnType<typeof start>, steps: number, each?: () => boolean | void) => {
  let { x, z } = q.p, h = Math.atan2(q.p.pose.tz, q.p.pose.tx), y = q.p.pose.y;
  for (let i = 0; i < steps; i++) {
    q.ride.step(0.05); q.roam.follow(q.p.s); const d = Math.hypot(q.p.x - x, q.p.z - z), h2 = Math.atan2(q.p.pose.tz, q.p.pose.tx), turn = Math.abs(Math.atan2(Math.sin(h2 - h), Math.cos(h2 - h)));
    if (d > q.p.v * 0.05 * 1.9 + 0.12 || turn > Math.max(0.2, q.p.v * 0.05 * 0.45) || Math.abs(q.p.pose.y - y) > 0.16 || Number.isNaN(q.p.v)) throw new Error(`jump at ${q.p.s.toFixed(1)} on ${q.roam.name(q.p.s)}: moved ${d.toFixed(2)} at ${q.p.v.toFixed(1)} m/s, turned ${turn.toFixed(2)}, rose ${(q.p.pose.y - y).toFixed(2)}`);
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
    let tried = 0, worst = 0, wrong = 0; for (const id of ["prologue", "north-loop", "tampa-crit"]) for (const at of [300, 900, 1400, 2300, 4600]) {
      const q = start(id, at), { roam, p } = q, { loop } = W[id]; let off = -1; roam.head(null);
      // Take the first road that leaves the course without going to another place, ride it for a while, then ask for the way back.
      go(q, 9000, () => { const j = roam.next, k = j && off < 0 ? j.options.findIndex((o) => !loop.streets.includes(o.arm.street) && !o.to) : -1; if (roam.along(loop, p.s) !== null) { if (k >= 0) roam.choose(k); return; } if (off < 0) off = p.s; return p.s > off + 60; });
      if (off < 0) continue; tried++; const from = p.s; aim(roam, loop, p.s, p.v); expect(go(q, 20000, () => roam.along(loop, p.s) !== null)).toBe(true); worst = Math.max(worst, p.s - from); go(q, 200); expect(roam.along(loop, p.s)).not.toBeNull(); if (roam.way(p.s, loop) < 0) wrong++;
    }
    expect(tried).toBeGreaterThan(5); expect(worst).toBeLessThan(2500); expect(wrong).toBe(0);
  }, 60000);
  it.each([["prologue", "north-loop"], ["north-loop", "prologue"]])("from the start of %s the road leads onto %s and back, with no tunnel and no change of place", (id, to) => {
    const q = start(id), { roam, p } = q, from = W[id].loop, other = W[to].loop, alone = (a: Loop, b: Loop) => () => { expect(roam.leaving(p.s) ?? roam.arriving(p.s)).toBeNull(); return roam.along(a, p.s) !== null && roam.along(b, p.s) === null; };
    for (const [a, b] of [[other, from], [from, other]]) { aim(roam, a, p.s, p.v); expect(roam.loop).toBe(a); expect(go(q, 60000, alone(a, b))).toBe(true); go(q, 200); expect(roam.way(p.s, a)).toBe(1); }
  }, 60000);
  it("the road follows whichever course is chosen, at every junction the two share", () => {
    const seen = new Set<string>(); for (const id of ["prologue", "north-loop"]) { const { loop, net } = W[id]; for (const [i, node] of loop.data.main) {
      if (net.arms[node].length < 3 || net.arms[node].some((a) => a.street.portal)) continue; const q = start(id, loop.course.wrap(i * loop.course.d.step - 150)); go(q, 700); expect(q.roam.way(q.p.s, loop)).toBe(1); seen.add(`${id} ${node}`);
      const o = start(id, loop.course.wrap(i * loop.course.d.step - 150)), j = o.roam.next; if (!j || Math.abs(j.s - 150) > 25) continue;      // the other road leaves too sharply to turn onto from this side
      const k = j.options.findIndex((w) => w.other); if (k < 0) continue; const want = j.options[k].other!; o.roam.choose(k); go(o, 9000, () => o.p.s > j.s + 60); expect(o.roam.along(want, o.p.s)).not.toBeNull();
    } } expect(seen.size).toBe(12);
  }, 60000);
  it("rides hardly further than it has to, from anywhere and in either direction", () => {
    for (const net of Object.values(NETS)) for (const goal of [...net.portals, ...net.loops]) {
      // The shortest way there is, if one could turn round and turn off sharply at will.
      const far = net.arms.map(() => Infinity); for (const v of goal instanceof Loop ? goal.streets.flatMap((q) => [q.a, q.b]) : [goal.street.a]) far[v] = 0; for (let more = true; more; ) { more = false; for (const q of net.streets) if (!q.portal) for (const [v, w] of [[q.a, q.b], [q.b, q.a]]) if (far[v] + q.n < far[w]) { far[w] = far[v] + q.n; more = true; } }
      for (const loop of net.loops) for (const back of [false, true]) for (let at = 20; at < loop.course.length; at += Math.max(35, loop.course.length / 200)) {
        const roam = new Roam(net, loop, at); let s = 0; const on = (to: number) => { while (s < to) roam.follow((s += 4)); }; if (back) on(roam.turnBack(0, 8) + 12);
        const from = s, q = roam.at(s), least = goal instanceof Loop && goal.streets.includes(q.street) ? 0 : Math.min(q.m + far[q.street.a], q.street.n - q.m + far[q.street.b]); aim(roam, goal, s, 8);
        while (!(goal instanceof Loop ? roam.way(s, goal) > 0 : roam.leaving(s)?.portal === goal) && s < from + least + 700) on(s + 4); expect(s - from - least, `${loop.id} ${Math.round(at)} ${back ? "backwards" : ""} to ${goal instanceof Loop ? goal.id : goal.to}`).toBeLessThan(650);
      }
    }
  }, 120000);
  it.each([[1315, "tampa-crit"], [3100, "pinellas-park"]])("turns round just behind a junction where the way to go is too sharp a turn: from km %i to %s", (at, to) => {
    const q = start("prologue", at), portal = W.prologue.net.portals.find((p) => p.to === to)!; aim(q.roam, portal, 0, 0); let planned = 0, was = q.roam.at(0), turned = 0;
    expect(go(q, 6000, () => { const j = q.roam.next, now = q.roam.at(q.p.s); if (j && q.roam.reverses(j)) planned = j.s; if (now.street === was.street && now.dir !== was.dir) turned = q.p.s; was = now; return turned > 0; })).toBe(true); expect(planned).toBeGreaterThan(0); expect(turned - planned).toBeLessThan(80); go(q, 300);
  }, 30000);
  it("counts the other course once the rider is on it and follows none", () => {
    const q = start("prologue", 700); q.roam.head(null); let last: unknown = null; expect(go(q, 9000, () => { const j = q.roam.next; if (j && j !== last) { last = j; const k = j.options.findIndex((o) => o.other); if (k >= 0) q.roam.choose(k); } return q.roam.loop.id === "north-loop"; })).toBe(true); expect(q.roam.station(q.p.s)).not.toBeNull();
  });
  it.each(IDS)("%s: only a real bend counts as one, also where two streets meet", (id) => {
    const q = start(id), end = W[id].course.length; let last = Math.atan2(q.p.pose.tz, q.p.pose.tx), at = 0; const heads: number[] = [last];
    for (let s = 1; s < end; s++) { q.roam.follow(s); const p = q.roam.pose(s), h = Math.atan2(p.tz, p.tx); at += Math.atan2(Math.sin(h - last), Math.cos(h - last)); last = h; heads.push(at); if (Math.abs(p.curv) > 0.25) expect(Math.abs(at - (heads[Math.max(1, s - 12)] ?? at)), `${s} m on ${q.roam.name(s)}`).toBeGreaterThan(0.4); expect(q.roam.turning(s)).toBeGreaterThan(30); }
  }, 60000);
  it("riders slow down to turn round, and only then", () => {
    const q = start("prologue", 600); go(q, 400); const before = q.p.v; q.roam.turnBack(q.p.s, q.p.v); let least = 99; go(q, 300, () => { least = Math.min(least, q.p.v); }); expect(before).toBeGreaterThan(9); expect(least).toBeGreaterThan(4.5); expect(least).toBeLessThan(6.5);
  });
  it("sprints and laps only count on the course, ridden the right way", () => {
    const q = start("prologue", W.prologue.course.length - 300); go(q, 1100); expect(q.ride.laps.length).toBe(0); q.roam.turnBack(q.p.s, q.p.v); go(q, 1600); expect(q.ride.laps.length).toBe(0);
  });
  it.each(IDS)("%s: a lap and its sprints take as long as on the closed course", (id) => {
    const lap = (open: boolean) => {
      const q = start(id), { course } = W[id], p = open ? q.p : makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tarmac"), ride = open ? q.ride : new Ride(course, ENV, p, { cornerBraking: false, segments: true }); p.power = 420; p.lateral = p.lateralGoal = 2; ride.place();
      for (let i = 0; i < 60000 && ride.laps.length < 1; i++) { ride.step(0.1); if (open) q.roam.follow(p.s); } return { laps: ride.laps, results: ride.results.map((r) => r.segment.name) };
    }, open = lap(true), closed = lap(false);
    // In the open the rider keeps to their lane, so tight corners cost a little more than on the racing line.
    expect(open.laps.length).toBe(1); expect(Math.abs(open.laps[0] / closed.laps[0] - 1)).toBeLessThan(0.1); expect(open.results).toEqual(closed.results);
  }, 60000);
  it("a slower rider keeps the say over turns, and the group waits for one who stops", () => {
    const { roam, ride, p } = start("prologue", 900), mates = [1, 2, 3].map((i) => makeRider(i, `Mate ${i}`, { massKg: 72, heightM: 1.8 }, "tarmac")); ride.addPartners(mates); p.power = 110; let near = 0; const offered = new Map<number, number>(), picked = new Map<number, unknown>(), held = new Set<number>();
    const on = (steps: number, each?: () => void) => { for (let i = 0; i < steps; i++) { ride.step(0.1); roam.follow(p.s, Math.max(...ride.riders.map((r) => r.s)), Math.min(...ride.riders.map((r) => r.s))); each?.(); } }, lead = () => Math.max(...mates.map((r) => r.s)) - p.s;
    // At every junction there has to be time to pick another way, and the pick has to hold for everyone.
    on(6000, () => { near = Math.max(near, lead()); const j = roam.next; if (j && j.s - p.s < 150) { offered.set(j.s, (offered.get(j.s) ?? 0) + 1); if (!picked.has(j.s) && picked.size < 3) { const k = j.options.findIndex((o, i) => i !== j.chosen && !o.to); if (k >= 0) { roam.choose(k); picked.set(j.s, j.options[k].arm.street); } } } for (const [s, street] of picked) if (p.s > s + 40 && p.s < s + 45) for (const r of [p, ...mates]) if (r.s > s + 40) { expect(roam.at(s + 40).street).toBe(street); held.add(s); } });
    expect(near).toBeLessThan(90); expect(picked.size).toBeGreaterThan(1); expect(held.size).toBe(picked.size); for (const steps of offered.values()) expect(steps).toBeGreaterThan(30);
    p.power = 0; on(3000); expect(lead()).toBeLessThan(120); expect(roam.turnBack(p.s, p.v, Math.max(...ride.riders.map((r) => r.s))) - p.s).toBeLessThan(200);
  }, 30000);
  it("no wind blows in a tunnel", () => { const q = start("prologue", 900); q.p.power = 420; q.roam.head(W.prologue.net.portals.find((p) => p.to === "pinellas-park")!); expect(q.roam.air(q.p.s)).toBe(1); go(q, 20000, () => (q.roam.leaving(q.p.s)?.past ?? 0) > 20); expect(q.roam.air(q.p.s)).toBe(0); }, 30000);
  it.each(IDS.flatMap((id) => W[id].net.portals.map((p) => [id, p.to] as const)))("%s to %s: the way there is found, and the road carries on into the other place", (id, to) => {
    const q = start(id, W[id].course.length * 0.3), portal = W[id].net.portals.find((p) => p.to === to)!; q.p.power = 420; aim(q.roam, portal, 0, 0);
    expect(go(q, 60000, () => (q.roam.leaving(q.p.s)?.past ?? 0) > 100)).toBe(true);
    const other = NETS[to].portals.find((p) => p.to === placeOf(id))!, s = q.p.s, v = q.p.v, side = q.p.lateral; q.roam.cross(s, NETS[to], other, 12, 300); q.ride.place();
    const e = other.street.n - 1; expect(Math.hypot(q.p.x - other.street.x[e], q.p.z - other.street.z[e])).toBeLessThan(330); expect(q.p.pose.y).toBeCloseTo(other.street.y[e], 1); expect(q.roam.arriving(s)!.along).toBeGreaterThan(300); expect([q.p.s, q.p.v, q.p.lateral]).toEqual([s, v, side]);
    expect(q.roam.loop.id).toBe(other.follow); expect(go(q, 12000, () => q.roam.station(q.p.s) !== null)).toBe(true);
  }, 60000);
  it("can turn round inside a tunnel before and after the change of course", () => {
    const q = start("prologue", 900), out = W.prologue.net.portals.find((p) => p.to === "pinellas-park")!; q.roam.head(out); go(q, 20000, () => (q.roam.leaving(q.p.s)?.past ?? 0) > 60); q.roam.turnBack(q.p.s, q.p.v); expect(go(q, 6000, () => q.roam.station(q.p.s) !== null)).toBe(true);
    q.roam.head(out); go(q, 20000, () => (q.roam.leaving(q.p.s)?.past ?? 0) > 60); q.roam.cross(q.p.s, NETS["pinellas-park"], NETS["pinellas-park"].portals.find((p) => p.to === "st-pete")!, 12, 300); q.ride.place(); go(q, 100); q.roam.turnBack(q.p.s, q.p.v); go(q, 800); expect(q.roam.leaving(q.p.s)!.past).toBeGreaterThan(200);
  }, 30000);
  it("every road between places has one coming the other way", () => { for (const id of PLACES) for (const p of NETS[id].portals) { expect(existsSync(`public/courses/${p.to}/network.json`)).toBe(true); const back = NETS[p.to].portals.find((q) => q.to === id); expect(back?.kind).toBe(p.kind); expect(NETS[p.to].loops.map((q) => q.id)).toContain(back!.follow); } });
  it("only courses and the roads between places can be ridden, but for the one street that joins a tunnel to its course", () => { for (const id of PLACES) expect([id, NETS[id].streets.filter((s) => !s.on.length && !s.portal).length]).toEqual([id, id === "tampa-crit" ? 1 : 0]); });
});
