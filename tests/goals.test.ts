import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COURSES } from "../src/courses";
import { Course } from "../src/sim/course";
import { buildField, climbing, planAll, type Overall, type Team } from "../src/sim/field";
import { chooseGoals, outlook, type Day } from "../src/sim/goals";
import { TACTICS } from "../src/sim/levels";
import { airDensity } from "../src/sim/physics";
import { Race } from "../src/sim/race";
import { makeRider, Ride } from "../src/sim/ride";
import { raceBook } from "../src/sim/tour";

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
  it("differ between teams: some want the overall, some want stages", () => { for (const seed of [1, 2, 3, 4, 5, 6]) { const aims = chooseGoals(field(seed), tour, "helper").map((g) => g.aim); expect(aims.filter((a) => a !== "stages")).toHaveLength(4); expect(aims.filter((a) => a !== "gc").length).toBeGreaterThan(3); } });
  it("are about the stage when there is only one", () => { for (const g of chooseGoals(field(2), tour.slice(4), "helper")) expect(g.aim).toBe("stages"); });
  it("count on bonus seconds when every stage is flat", () => { for (const g of chooseGoals(field(2), tour.slice(1, 4), "helper")) if (g.aim !== "stages") expect(g.gc).toBe(g.fast); });
  it("follow the player's role", () => { const f = buildField(player(), "leader", "cat4", flat, 2); expect(chooseGoals(f, tour, "leader")[0].gc).toBe(0); });
});

describe("a team with a goal", () => {
  const setup = (aim: "gc" | "stages" | "both", down: number, days: Day[], c = flat) => {
    const f = field(3), goals = chooseGoals(f, tour, "helper"), k = goals.findIndex((g, i) => i > 0 && g.aim !== "stages"), other = f[k === 1 ? 2 : 1].riders[0].r.id; f.forEach((t, i) => { t.goal = goals[i]; }); f[k].goal = { ...goals[k], aim };
    planAll(f, c, "helper", standing(f, [[other, 0], [goals[k].gc, down]], days.length - 1), days); return { team: f[k], man: goals[k].gc, f };
  };
  it("still protects a climber who is well down while Brooksville is to come, and not once it is over", () => {
    const before = setup("both", 95, tour.slice(3)).team, after = setup("both", 95, tour.slice(3, 4)).team; expect(before.guard).not.toBeNull(); expect(before.why).toContain("Brooksville"); expect(after.guard).toBeNull();
  });
  it("saves its legs on a flat day before the hills if it is only here for the overall", () => { const { team, man } = setup("gc", 30, tour.slice(3)); expect(team.plan).toBe("save"); expect(team.guard!.r.id).toBe(man); expect(setup("gc", 30, tour.slice(4), hills).team.plan).not.toBe("save"); });
  it("rides for two people when it wants both", () => { const { team, man } = setup("both", 30, tour.slice(3)); expect(team.guard!.r.id).toBe(man); expect(team.plan).not.toBe("save"); if (team.leader.r.id !== man) expect(team.split).toBe(true); });
  it("goes for the stage if that is what it came for, unless one of its riders is in the first three", () => { expect(setup("stages", 5, tour.slice(3)).team.guard).not.toBeNull(); const f = field(3), g = chooseGoals(f, tour, "helper"); f.forEach((t, i) => { t.goal = { ...g[i], aim: "stages" }; }); planAll(f, flat, "helper", standing(f, [1, 6, 11, 16].map((id, i) => [riders(f).filter((q) => q.r.id)[id].r.id, i * 5]), 2), tour.slice(2)); expect(f.filter((t) => t.guard).length).toBeLessThan(4); expect(f.some((t) => t.why.startsWith("We are here for stage wins"))).toBe(true); });
  it("does less work on a day it is saving its legs", () => {
    // Share of the time its riders spend on the front of the bunch, chasing or attacking.
    const busy = (plan: "save" | "late") => { let n = 0; for (const seed of [4, 9, 14]) { const me = player(), ride = new Ride(flat, { rho: airDensity(24, 0.65), windX: 1, windZ: 1 }, me, { cornerBraking: true, segments: false }), f = buildField(me, "helper", "cat2", flat, seed); f[3].plan = plan; const race = new Race(ride, f, TACTICS.cat2, 1, "helper", seed, true); for (let t = 0; t < 1200; t += 0.1) { me.power = 180; ride.step(0.1); n += race.units.filter((u) => u.team === 3 && (u.worker || u.mode === "attack" || u.mode === "follow")).length; } } return n; };
    expect(busy("save")).toBeLessThan(busy("late") * 0.6);
  }, 30000);
});
