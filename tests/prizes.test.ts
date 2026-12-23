import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Course } from "../src/sim/course";
import { buildField, planAll, type Overall, type Role, type Team } from "../src/sim/field";
import { chooseGoals } from "../src/sim/goals";
import { TACTICS } from "../src/sim/levels";
import { breakPays, onOffer, type Prize } from "../src/sim/prizes";
import { Race } from "../src/sim/race";
import { makeRider, Ride } from "../src/sim/ride";
import { createTour, critSprints, ensureGoals, overallNow, raceBook, record, setPrize, tourField } from "../src/sim/tour";

const course = (id: string) => new Course(JSON.parse(readFileSync(`public/courses/${id}/course.json`, "utf8"))), flat = course("north-loop"), hills = course("brooksville");
const player = () => makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tarmac-sl8", "amateur", 255), day = (c: string, mode: "race" | "road" = "road", minutes = 0, laps = 1) => ({ course: c, mode, laps, minutes });
const stages = [day("prologue", "race"), day("north-loop"), day("tampa-crit", "road", 40), day("pinellas-park", "road", 40), day("brooksville", "road", 0, 2)], days = raceBook(stages);
const field = (seed: number, role: Role = "helper") => { const f = buildField(player(), role, "cat3", flat, seed); chooseGoals(f, days, role).forEach((g, i) => { f[i].goal = g; }); return f; };
/** Everybody level on time, with these points for one jersey. */
const scored = (f: Team[], p: Prize, pts: [number, number][], left: number): Overall => { const ids = f.flatMap((t) => t.riders).map((q) => q.r.id); return { leader: ids[7], gaps: new Map(ids.map((id) => [id, 0])), left, [p]: new Map(pts) }; };

describe("green and polka dots", () => {
  it("are chosen by the teams they suit", () => {
    for (let seed = 1; seed < 15; seed++) { const goals = field(seed).map((t) => t.goal!); for (const p of ["points", "climb"] as const) { const n = goals.filter((g) => g.prize === p).length; expect(n).toBeGreaterThan(0); expect(n).toBeLessThan(4); }
      for (const g of goals) { if (g.aim === "gc") expect(g.prize).toBeNull(); if (g.prize === "climb") expect(g.aim).toBe("stages"); if (g.aim !== "stages" && g.gc !== g.fast) expect(Object.values(g.hunters!)).not.toContain(g.gc); } }
  });
  it("need a second stage, and climbs for the polka dots", () => { const f = field(2); expect(chooseGoals(f, days.slice(4), "helper").every((g) => g.prize === null)).toBe(true); expect(chooseGoals(f, raceBook([stages[2], stages[3]]), "helper").some((g) => g.prize === "climb")).toBe(false); expect(onOffer(raceBook([stages[2]]), "climb")).toBe(0); });
  it("send a rider into the break where that pays", () => {
    const [, loop, , , brooksville] = days; expect(breakPays(brooksville, "climb", 0.2)).toBe(true); expect(breakPays(loop, "climb", 0.2)).toBe(false); expect(breakPays(brooksville, "points", 0.3)).toBe(true); expect(breakPays(loop, "points", 0.4)).toBe(false); expect(breakPays(loop, "points", 0.05)).toBe(true); expect(breakPays(days[0], "points", 0.05)).toBe(false);
  });
  it("are dropped once they are out of reach, and defended by whoever leads", () => {
    const f = field(3), k = f.findIndex((t, i) => i > 0 && t.goal!.prize === "climb"), own = f[k].goal!.hunters!.climb, other = f[k === 1 ? 2 : 1].riders[0].r.id, last = days.slice(4), plan = (pts: [number, number][]) => { planAll(f, hills, "helper", scored(f, "climb", pts, 0), last); return f[k].hunt; };
    expect(plan([[other, 6], [own, 0]])!.prize).toBe("climb"); expect(plan([[other, 6]])!.why).toContain("off the polka dot jersey"); expect(plan([[other, 14]])?.prize).not.toBe("climb"); expect(plan([[own, 9], [other, 5]])!.why).toContain("leads the race"); expect(plan([[own, 40], [other, 5]])?.prize).not.toBe("climb");
  });
  it("belong to the player in the right role, and follow the player's choice", () => {
    for (const [role, prize] of [["sprinter", "points"], ["attacker", "climb"]] as const) { const f = field(4, role); f[0].goal!.prize = prize; planAll(f, hills, role, null, days.slice(4)); expect(f[0].hunt!.rider.r.id).toBe(0); expect(f[0].hunt!.why).toMatch(/^You are our rider/); }
    const t = createTour({ name: "T", seed: 4, ability: "cat3", tactics: "cat3", stages, bikes: { race: "tarmac-sl8", road: "tarmac-sl8" }, role: "helper" }, field(4)); setPrize(t, "climb"); expect(tourField(t, player(), "helper", hills)[0].hunt!.rider.r.id).not.toBe(0); setPrize(t, null); expect(tourField(t, player(), "helper", hills)[0].hunt).toBeNull();
    ensureGoals(t, player()); expect(t.teams[0].goal!.prize).toBeNull();
    // A race saved when teams had goals but no jerseys keeps its goals.
    const aims = t.teams.map((s) => s.goal!.aim); t.teams.forEach((s) => { delete s.goal!.prize; delete s.goal!.hunters; }); ensureGoals(t, player()); expect(t.teams.map((s) => s.goal!.aim)).toEqual(aims); expect(t.teams.some((s) => s.goal!.prize)).toBe(true);
    record(t, t.teams.flatMap((s) => s.riders).map((q, i) => ({ id: q?.id ?? 0, place: i + 1, time: 600, bonus: 0, points: i ? 0 : 10, climb: 0, down: 0 })), tourField(t, player(), "helper", flat)); expect([...overallNow(t)!.points!.values()].reduce((a, b) => a + b, 0)).toBe(10);
  });
  it("know how many bonus sprints a criterium has", () => { expect(critSprints(40, 1.51)).toBe(4); expect(critSprints(30, 3.29)).toBe(1); expect(critSprints(5, 1.51)).toBe(0); });
  it("are raced for on the road, mostly by the riders after them", () => {
    let hunters = 0, all = 0; for (const seed of [2, 6]) { const me = player(), f = buildField(me, "helper", "pro", hills, seed); chooseGoals(f, days, "helper").forEach((g, i) => { f[i].goal = g; }); planAll(f, hills, "helper", null, days.slice(4)); const ride = new Ride(hills, { rho: 1.17, windX: 1, windZ: 1 }, me, { cornerBraking: true, segments: true }), race = new Race(ride, f, TACTICS.pro, 1, "helper", seed, true);
      for (let t = 0; t < 2600 && race.awards.length < 4; t += 0.1) { me.power = 200; ride.step(0.1); } for (const a of race.awards) { const p = a.segment.type === "sprint" ? "points" : "climb"; all++; if (a.riders.some((u) => f[u.team].hunt?.rider.r === u.r && f[u.team].hunt!.prize === p)) hunters++; } }
    expect(all).toBe(8); expect(hunters).toBeGreaterThan(4);
  }, 40000);
});
