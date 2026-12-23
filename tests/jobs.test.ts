import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Course } from "../src/sim/course";
import { buildField, DAY_PLANS, planAll, sprintScore, type Role } from "../src/sim/field";
import { chooseGoals } from "../src/sim/goals";
import { briefing, changePlan, jobs } from "../src/sim/jobs";
import { makeRider } from "../src/sim/ride";
import { createTour, raceBook, setAim, setPrize, tourField } from "../src/sim/tour";

const course = (id: string) => new Course(JSON.parse(readFileSync(`public/courses/${id}/course.json`, "utf8"))), flat = course("north-loop"), hills = course("brooksville");
const player = (ftp = 255) => makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tarmac-sl8", "amateur", ftp), day = (c: string) => ({ course: c, mode: "road" as const, laps: 1, minutes: 0 }), stages = [day("north-loop"), day("brooksville")];
const tour = (seed: number, role: Role) => createTour({ name: "T", seed, ability: "cat3", tactics: "cat3", stages, bikes: { race: "tarmac-sl8", road: "tarmac-sl8" }, role }, buildField(player(), role, "cat3", flat, seed));

describe("the team meeting", () => {
  it("gives every rider a job that fits the plan", () => {
    for (let seed = 1; seed < 25; seed++) for (const c of [flat, hills]) { const f = buildField(player(), "helper", "cat3", c, seed); for (const t of f) {
      const list = jobs(t); expect(list.size).toBe(t.riders.length); for (const j of list.values()) { expect(j.title).not.toBe(""); expect(j.text).toMatch(/\.$/); }
      expect(list.get(t.leader)!.title).toBe(t.plan === "sprint" ? "Sprinter" : "Leader"); const said = briefing(t.riders.some((q) => !q.r.id) ? t : { ...t, riders: [...t.riders, f[0].riders[1]] }, false); expect(said.race).toBeNull(); expect(said.today).not.toMatch(/undefined|null/);
    } }
  });
  it("defends yellow when the player leads the race as a domestique", () => {
    const f = buildField(player(), "helper", "cat3", hills, 4), ids = f.flatMap((t) => t.riders).map((q) => q.r.id).sort((a, b) => a - b), days = raceBook(stages).slice(1); chooseGoals(f, days, "helper").forEach((g, i) => { f[i].goal = { ...g, aim: "stages" }; });
    planAll(f, hills, "helper", { leader: 0, gaps: new Map(ids.map((id, i) => [id, i * 5])), left: 0 }, days); const us = f[0], me = us.riders.find((q) => !q.r.id)!, said = briefing(us, false);
    expect(us.yellow).toBe(true); expect(jobs(us).get(me)!.title).toContain("Yellow jersey"); expect(said.today).toContain("We're defending yellow with you"); expect(said.race).toContain("GC with you");
    planAll(f, hills, "helper", null, days); expect(us.yellow).toBe(false);
  });
  it("keeps a well placed domestique working for the others", () => {
    const days = raceBook(stages).slice(1); for (let seed = 1; seed < 15; seed++) { const f = buildField(player(), "helper", "cat3", hills, seed), ids = f.flatMap((t) => t.riders).map((q) => q.r.id), rival = f[2].riders[0].r.id; chooseGoals(f, days, "helper").forEach((g, i) => { f[i].goal = g; });
      planAll(f, hills, "helper", { leader: rival, gaps: new Map([[rival, 0], [0, 9], ...ids.filter((id) => id && id !== rival).map((id, i): [number, number] => [id, 20 + i])]), left: 0 }, days); expect(f[0].leader.r.id).not.toBe(0); expect(f[0].guard?.r.id).not.toBe(0); expect(briefing(f[0], false).today).not.toContain("our leader"); }
  });
  it("lets a breakaway rider go on a day the others would save their legs", () => {
    for (let seed = 1; seed < 25; seed++) { const t = tour(seed, "attacker"); setAim(t, "stages"); setPrize(t, "climb"); expect(tourField(t, player(), "attacker", flat)[0].plan).not.toBe("save"); }
  });
  it("never makes a domestique the leader, however strong", () => {
    for (let seed = 1; seed < 25; seed++) for (const c of [flat, hills]) { const us = buildField(player(420), "helper", "cat4", c, seed)[0]; for (const plan of DAY_PLANS) { changePlan(us, plan, "helper"); expect(us.leader.r.id).not.toBe(0); } }
    const t = tour(3, "helper"); for (const aim of ["gc", "stages", "both"] as const) { setAim(t, aim); for (const c of [flat, hills]) { const us = tourField(t, player(420), "helper", c)[0]; expect(us.leader.r.id).not.toBe(0); expect(us.guard?.r.id).not.toBe(0); } }
  });
  it("lets the player ask the team to ride for them, and change back", () => {
    const f = buildField(player(), "helper", "cat3", flat, 5), was = f[0].leader, plan = f[0].plan; planAll(f, flat, "leader"); expect(f[0].leader.r.id).toBe(0); for (const p of DAY_PLANS) { changePlan(f[0], p, "leader"); expect(f[0].leader.r.id).toBe(0); }
    planAll(f, flat, "helper"); expect(f[0].leader).toBe(was); expect(f[0].plan).toBe(plan);
  });
  it("rides for the right rider when the plan changes, and for the first choice when it changes back", () => {
    for (let seed = 1; seed < 15; seed++) { const us = buildField(player(), "helper", "cat3", hills, seed)[0], first = us.leader, plan = us.plan, others = us.riders.filter((q) => q.r.id); if (plan === "sprint") continue;
      changePlan(us, "sprint", "helper"); expect(us.leader).toBe([...others].sort((a, b) => sprintScore(b) - sprintScore(a))[0]); changePlan(us, plan, "helper"); expect(us.leader).toBe(first); }
  });
  it("keeps the race goal apart from today's: polka dots for the race, saved legs on the flat day before", () => {
    let saved = 0;
    for (let seed = 1; seed < 40; seed++) {
      const t = tour(seed, "helper"); setAim(t, "stages"); setPrize(t, "climb"); const us = tourField(t, player(), "helper", flat)[0]; if (us.suggested !== "save") continue;
      saved++; expect(us.goal!.prize).toBe("climb"); expect(us.goal!.aim).toBe("stages"); expect(us.hunt!.prize).toBe("climb"); expect(us.why).toContain("Brooksville"); expect(jobs(us).get(us.hunt!.rider)!.title).toContain("Polka dots");
    }
    expect(saved).toBeGreaterThan(5);
  });
  it("does not save legs on the hills, where the points are", () => {
    const days = raceBook(stages).slice(1); for (let seed = 1; seed < 20; seed++) { const f = buildField(player(), "helper", "cat3", hills, seed); chooseGoals(f, days, "helper").forEach((g, i) => { f[i].goal = g; }); planAll(f, hills, "helper", null, days); for (const t of f) if (t.goal!.prize === "climb") expect(t.suggested).not.toBe("save"); }
  });
});
