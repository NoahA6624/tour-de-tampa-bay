import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COURSES } from "../src/courses";
import { Course } from "../src/sim/course";
import { buildField, climbing, planAll, type Overall, type Team } from "../src/sim/field";
import { chooseGoals, outlook, values, type Day } from "../src/sim/goals";
import { priorities } from "../src/sim/jobs";
import { TACTICS } from "../src/sim/levels";
import { airDensity } from "../src/sim/physics";
import { Race } from "../src/sim/race";
import { makeRider, Ride } from "../src/sim/ride";
import { createTour, ensureGoals, goalOf, raceBook, tourField } from "../src/sim/tour";

const course = (id: string) => new Course(JSON.parse(readFileSync(`public/courses/${id}/course.json`, "utf8"))), flat = course("north-loop"), hills = course("brooksville");
const player = () => makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tarmac-sl8", "amateur", 255), field = (seed: number) => buildField(player(), "helper", "cat4", flat, seed);
const day = (c: string, mode: "race" | "road" = "road", minutes = 0, laps = 1) => ({ course: c, mode, laps, minutes }), tour = raceBook([day("prologue", "race"), day("north-loop"), day("tampa-crit", "road", 40), day("pinellas-park", "road", 40), day("brooksville", "road", 0, 2)]);
const riders = (f: Team[]) => f.flatMap((t) => t.riders);
/** Everybody ten minutes down except the riders given. */
const standing = (f: Team[], near: [number, number][], left: number): Overall => ({ leader: near[0][0], gaps: new Map([...near, ...riders(f).map((q) => q.r.id).filter((id) => !near.some(([n]) => n === id)).map((id): [number, number] => [id, 600])]), left });

describe("goals before a stage race", () => {
  it("know which stages suit whom", () => {
    expect(tour.map((d) => d.kind)).toEqual(["trial", "flat", "flat", "flat", "hills"]);
    for (const c of COURSES) { const { d, n, length } = course(c.id); let up = 0; for (let i = 1; i < n; i++) up += Math.max(0, d.y[i] - d.y[i - 1]); expect(Math.abs(up / (length / 1000) - c.up)).toBeLessThan(0.1); }
    const f = riders(field(3)), best = [...f].sort((a, b) => climbing(b) - climbing(a)), worth = outlook(f, tour.slice(4)); expect(worth.get(best[0].r.id)!).toBeGreaterThan(20); expect(worth.get(best[39].r.id)!).toBeLessThan(-20); expect(outlook(f, tour.slice(1, 4)).get(best[0].r.id)).toBeCloseTo(0, 9);
  });
  it("differ between teams: some want the overall, some want stages", () => { for (const seed of [1, 2, 3, 4, 5, 6]) { const aims = chooseGoals(field(seed), tour, "helper").map((g) => g.aim); const n = aims.filter((a) => a === "gc" || a === "both").length; expect(n).toBeGreaterThan(0); expect(n).toBeLessThan(7); } });
  it("are about the stage when there is only one", () => { for (const g of chooseGoals(field(2), tour.slice(4), "helper")) expect(g.aim).toBe("stages"); });
  it("count on bonus seconds when every stage is flat", () => { for (const g of chooseGoals(field(2), tour.slice(1, 4), "helper")) if (g.aim !== "stages") expect(g.gc).toBe(g.fast); });
  const saved = (role: "leader" | "helper") => createTour({ name: "T", seed: 2, ability: "cat4", tactics: "cat4", stages: [day("north-loop"), day("brooksville")], bikes: { race: "tarmac-sl8", road: "tarmac-sl8" }, role }, buildField(player(), role, "cat4", flat, 2));
  it("follow the player's role, and let go of it when the role changes", () => {
    const t = saved("leader"); for (const aim of ["gc", "both"] as const) { t.teams[0].goal!.aim = aim; const T = tourField(t, player(), "leader", flat)[0]; expect(goalOf(t, 0, "leader")!.gc).toBe(0); expect(T.guard!.r.id).toBe(0); expect(T.leader.r.id).toBe(0); }
    const weak = makeRider(0, "You", { massKg: 90, heightM: 1.8 }, "tarmac-sl8", "amateur", 180), u = createTour({ ...saved("leader"), stages: [day("north-loop"), day("brooksville")] }, buildField(weak, "leader", "cat4", flat, 2)); expect(goalOf(u, 0, "leader")!.gc).toBe(0); expect(goalOf(u, 0, "helper")!.gc).not.toBe(0);
  });
  it("are worked out for races saved without them", () => { const t = saved("helper"), had = t.teams.map((s) => s.goal!.aim); t.teams.forEach((s) => { delete s.goal; }); ensureGoals(t, player()); expect(t.teams.every((s) => s.goal)).toBe(true); expect(had).toHaveLength(8); });
  it("still hold on the first morning", () => { for (let seed = 1; seed < 12; seed++) { const f = field(seed), days = raceBook([day("brooksville", "road", 0, 2), day("brooksville", "road", 0, 2)]), g = chooseGoals(f, days, "helper"); f.forEach((t, i) => { t.goal = g[i]; }); planAll(f, hills, "helper", null, days); f.forEach((t, i) => { if (g[i].aim !== "stages") expect(t.guard).not.toBeNull(); }); } });
});

describe("what goals are worth", () => {
  const at = (f: Team[], id: number, lead: number, left: number) => values(f, tour.slice(-left), standing(f, [[id, 0], ...riders(f).filter((q) => q.r.id !== id).slice(0, 12).map((q, i): [number, number] => [q.r.id, lead + i])], left - 1), "helper");
  it("rises with the lead in yellow, and as the finish gets closer", () => { const f = field(3), best = riders(f).filter((q) => q.team === 2).sort((a, b) => climbing(b) - climbing(a))[0].r.id, team = 2; expect(at(f, best, 60, 1)[team].gc).toBeGreaterThan(at(f, best, 5, 1)[team].gc); expect(at(f, best, 60, 1)[team].gc).toBeGreaterThan(60); });
  it("adds up: somebody wins every stage, the overall and each jersey", () => { for (const seed of [1, 2, 3]) { const v = values(field(seed), tour, null, "helper"), sum = (k: "gc" | "stages" | "points" | "climb") => v.reduce((a, q) => a + q[k], 0); expect(sum("gc")).toBeCloseTo(100, 6); expect(sum("stages")).toBeCloseTo(80, 6); expect(sum("points")).toBeCloseTo(30, 6); expect(sum("climb")).toBeCloseTo(30, 6); } });
  it("never gives a team more than two goals", () => { for (let seed = 1; seed < 12; seed++) for (const n of [5, 3, 2]) { const f = field(seed), days = tour.slice(-n); chooseGoals(f, days, "helper").forEach((g, i) => { f[i].goal = g; if (g.aim === "both" || g.aim === "free") expect(g.prize).toBeNull(); }); planAll(f, flat, "helper", null, days); for (const t of f) expect(priorities(t).length).toBeLessThan(3); } });
  it("lets a sprint team leave its rider for the overall alone, but not in yellow", () => {
    const f = field(3), goals = chooseGoals(f, tour, "helper"); f.forEach((t, i) => { t.goal = i ? goals[i] : { ...goals[0], aim: "free", prize: null }; }); planAll(f, flat, "helper", null, tour); expect(f[0].free).toBe(true); expect(f[0].guard).not.toBeNull(); expect(f[0].split).toBe(false); expect(priorities(f[0]).map((p) => p.title)).toEqual(["Stage wins", "The overall"]);
    planAll(f, flat, "helper", standing(f, [[f[0].guard!.r.id, 0], [f[1].riders[0].r.id, 20]], 3), tour.slice(1)); expect(f[0].free).toBe(false); expect(f[0].yellow).toBe(true); expect(priorities(f[0])[0].title).toBe("The overall");
  });
});

describe("a team with a goal", () => {
  const setup = (aim: "gc" | "stages" | "both", down: number, days: Day[], c = flat, seed = 3) => {
    const f = field(seed), goals = chooseGoals(f, tour, "helper"), k = goals.findIndex((g, i) => i > 0 && g.aim !== "stages"), other = f[k === 1 ? 2 : 1].riders[0].r.id; f.forEach((t, i) => { t.goal = goals[i]; }); f[k].goal = { ...goals[k], aim };
    planAll(f, c, "helper", standing(f, [[other, 0], [goals[k].gc, down]], days.length - 1), days); return { team: f[k], man: goals[k].gc, f };
  };
  it("still protects a climber who is well down while Brooksville is to come, and not once it is over", () => {
    const seeds = Array.from({ length: 16 }, (_, i) => i + 1), before = seeds.map((s) => setup("both", 95, tour.slice(3), flat, s).team).filter((t) => t.guard), after = seeds.map((s) => setup("both", 95, tour.slice(3, 4), flat, s).team).filter((t) => t.guard);
    expect(before.length).toBeGreaterThan(5); for (const t of before) expect(t.why).toContain("Brooksville"); expect(after).toHaveLength(0);
  });
  it("saves its legs on a flat day before the hills if it is only here for the overall", () => { const { team, man } = setup("gc", 30, tour.slice(3)); expect(team.plan).toBe("save"); expect(team.guard!.r.id).toBe(man); expect(setup("gc", 30, tour.slice(4), hills).team.plan).not.toBe("save"); });
  it("rides for two people when it wants both", () => { const { team, man } = setup("both", 30, tour.slice(3)); expect(team.guard!.r.id).toBe(man); expect(team.plan).not.toBe("save"); if (team.leader.r.id !== man) expect(team.split).toBe(true); });
  it("goes for the stage if that is what it came for, unless one of its riders is in the first three", () => { expect(setup("stages", 5, tour.slice(3)).team.guard).not.toBeNull(); const f = field(3), g = chooseGoals(f, tour, "helper"); f.forEach((t, i) => { t.goal = { ...g[i], aim: "stages" }; }); planAll(f, flat, "helper", standing(f, [1, 6, 11, 16].map((id, i) => [riders(f).filter((q) => q.r.id)[id].r.id, i * 5]), 2), tour.slice(2)); expect(f.filter((t) => t.guard).length).toBeLessThan(4); expect(f.some((t) => t.why.startsWith("We are here for stage wins"))).toBe(true); });
  it("never gives up on a rider in the first three on the last day", () => {
    for (const aim of ["gc", "both", "stages"] as const) for (let seed = 1; seed < 9; seed++) { const f = field(seed), g = chooseGoals(f, tour, "helper"), climbers = riders(f).filter((q) => q.r.id && q.team !== 1).sort((a, b) => climbing(a) - climbing(b)), second = climbers[0], third = f[1].riders[0]; f.forEach((t, i) => { t.goal = { ...g[i], aim }; });
      planAll(f, hills, "helper", standing(f, [[climbers.find((q) => q.team !== second.team)!.r.id, 0], [second.r.id, 1], [third.r.id, 9], [f[1].riders[1].r.id, 12]], 0), tour.slice(4)); expect(f[second.team].guard!.r.id).toBe(second.r.id); expect(f[1].guard!.r.id).toBe(third.r.id); }
  });
  it("looks after a teammate in the first three when the player leads but is out of it", () => {
    for (const aim of ["gc", "both"] as const) for (const c of [flat, hills]) { const f = buildField(player(), "leader", "cat4", flat, 3), days = c === hills ? tour.slice(4) : tour.slice(3, 4); chooseGoals(f, tour, "leader").forEach((g, i) => { f[i].goal = i ? g : { ...g, aim, gc: 0 }; }); const mate = f[0].riders.find((q) => q.r.id)!.r.id;
      planAll(f, c, "leader", standing(f, [[f[1].riders[0].r.id, 0], [f[2].riders[0].r.id, 3], [mate, 6], [0, 300]], 0), days); expect(f[0].guard!.r.id).toBe(mate); expect(f[0].leader.r.id).toBe(0); expect(f[0].plan).not.toBe("save"); }
  });
  it("keeps half its helpers with the rider for the overall when it rides for two", () => {
    const me = player(), ride = new Ride(flat, { rho: airDensity(24, 0.65), windX: 1, windZ: 1 }, me, { cornerBraking: true, segments: false }), f = buildField(me, "helper", "pro", flat, 9), T = f[3]; Object.assign(T, { plan: "sprint", leader: T.riders[0], guard: T.riders[1], split: true }); const mind = T.riders.slice(2).sort((a, b) => a.energy.cp0 - b.energy.cp0).slice(0, 2).map((q) => q.r), race = new Race(ride, f, TACTICS.pro, 1, "helper", 9, false); let n = 0, others = 0;
    for (let t = 0; t < 900; t += 0.1) { me.power = 250; ride.step(0.1); if (mind.every((r) => race.bunch.units.some((u) => u.r === r))) for (const u of race.bunch.units) if (u.team === 3 && u.worker) { if (mind.includes(u.r)) n++; else others++; } } expect(n).toBe(0); expect(others).toBeGreaterThan(0);
  }, 20000);
  it("does less work on a day it is saving its legs", () => {
    // Share of the time its riders spend on the front of the bunch, chasing or attacking.
    const busy = (plan: "save" | "late") => { let n = 0; for (const seed of [4, 9, 14]) { const me = player(), ride = new Ride(flat, { rho: airDensity(24, 0.65), windX: 1, windZ: 1 }, me, { cornerBraking: true, segments: false }), f = buildField(me, "helper", "cat2", flat, seed); f[3].plan = plan; const race = new Race(ride, f, TACTICS.cat2, 1, "helper", seed, true); for (let t = 0; t < 1200; t += 0.1) { me.power = 180; ride.step(0.1); n += race.units.filter((u) => u.team === 3 && (u.worker || u.mode === "attack" || u.mode === "follow")).length; } } return n; };
    expect(busy("save")).toBeLessThan(busy("late") * 0.6);
  }, 30000);
});
