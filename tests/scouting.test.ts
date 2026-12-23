import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Course } from "../src/sim/course";
import { buildField, climbing, engine, planAll, sprintScore, type Racer, type Team } from "../src/sim/field";
import { chooseGoals, HILL_GAIN } from "../src/sim/goals";
import { ABILITY } from "../src/sim/levels";
import { makeRider } from "../src/sim/ride";
import { look, scoutFor, spreads, type Watched } from "../src/sim/scouting";
import { raceBook } from "../src/sim/tour";
import { normal, rng } from "../src/sim/profiles";

const flat = new Course(JSON.parse(readFileSync("public/courses/north-loop/course.json", "utf8"))), field = (seed: number) => buildField(makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tarmac-sl8", "amateur", 255), "helper", "cat3", flat, seed);
const day = (course: string, mode: "race" | "road" = "road", minutes = 0, laps = 1) => ({ course, mode, laps, minutes }), days = raceBook([day("prologue", "race"), day("north-loop"), day("tampa-crit", "road", 40), day("pinellas-park", "road", 40), day("brooksville", "road", 0, 2)]);
const all = (f: Team[]) => f.flatMap((t) => t.riders), mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
/** How a stage would end if legs were nearly everything. */
function stage(f: Team[], i: number, seed: number): Watched {
  const R = rng(seed), d = days[i], riders = all(f), avg = (g: (q: Racer) => number) => mean(riders.map(g)), E = avg(engine), C = avg(climbing), S = avg(sprintScore);
  const time = (q: Racer) => (d.kind === "trial" ? 560 * (engine(q) / E) ** (-1 / 3) * (1 + 0.006 * normal(R)) : d.kind === "hills" ? 5000 - HILL_GAIN * 100 * d.km * (climbing(q) / C - 1) + 8 * normal(R) : 4000 - 10 * (sprintScore(q) / S - 1) + 0.4 * normal(R));
  return { day: d, rows: riders.map((q) => ({ id: q.r.id, time: time(q), place: 0 })).sort((a, b) => a.time - b.time).map((q, k) => ({ ...q, place: k + 1 })) };
}
/** Average size of a director's mistakes about the other teams, in logs. */
const wrong = (f: Team[], i: number, g: (q: Racer) => number) => { const seen = look(f, i); return mean(all(f).filter((q) => q.team !== i && q.r.id).map((q) => Math.abs(Math.log(g(seen[q.team].riders.find((x) => x.r.id === q.r.id)!) / g(q))))); };

describe("what directors know", () => {
  it("is their own riders' numbers, and only a judgement of the others'", () => {
    const f = field(3), seen = look(f, 2); expect(seen[2]).toBe(f[2]); for (const t of seen) for (const q of t.riders) if (q.team !== 2) { const real = f[q.team].riders.find((x) => x.r.id === q.r.id)!; expect(q.seen).toBeDefined(); expect(engine(q)).not.toBe(engine(real)); }
    // Changing a rival's real strength changes nothing for a director who has not seen them race.
    const g = field(3); for (const q of g[5].riders) Object.assign(q.energy, { cp0: q.energy.cp0 * 1.3, peak: q.energy.peak * 1.3 }); expect(all(look(g, 2)).filter((q) => q.team === 5).map((q) => engine(q))).toEqual(all(seen).filter((q) => q.team === 5).map((q) => engine(q)));
  });
  it("starts from the spread the riders come from", () => {
    for (const level of ["cat5", "cat3", "pro"] as const) { const s = spreads(level); expect(Math.exp(s.climb.mean)).toBeGreaterThan(ABILITY[level].cp * 0.94); expect(Math.exp(s.climb.mean)).toBeLessThan(ABILITY[level].cp * 1.08); expect(s.sprint.type.sprinter.mean).toBeGreaterThan(s.sprint.type.climber.mean); expect(s.climb.type.climber.mean).toBeGreaterThan(s.climb.type.sprinter.mean); }
  });
  it("gets closer to the truth with every stage that shows it", () => {
    let before = [0, 0, 0], after = [0, 0, 0]; for (let seed = 1; seed < 9; seed++) { const f = field(seed), get = () => [engine, sprintScore, climbing].map((g) => mean(f.map((_, i) => wrong(f, i, g)))); before = before.map((x, k) => x + get()[k]); f.forEach((t) => { t.scout!.watched = [0, 1, 2, 4, 4].map((d, k) => stage(f, d, seed * 10 + k)); }); after = after.map((x, k) => x + get()[k]); }
    console.log("LEARN", before.map((x) => (x / 8).toFixed(3)).join(" "), "->", after.map((x) => (x / 8).toFixed(3)).join(" ")); expect(after[0]).toBeLessThan(before[0] * 0.85); expect(after[1]).toBeLessThan(before[1]); expect(after[2]).toBeLessThan(before[2] * 0.85);
  });
  it("depends on how good the director is", () => {
    let sharp = 0, dull = 0; for (let seed = 1; seed < 9; seed++) { const f = field(seed); f.forEach((t) => { t.scout!.watched = [0, 4].map((d, k) => stage(f, d, seed * 10 + k)); }); for (const eye of [1, 0.1]) { f.forEach((t) => { t.scout!.eye = eye; }); const w = mean(f.map((_, i) => wrong(f, i, climbing) + wrong(f, i, engine))); if (eye === 1) sharp += w; else dull += w; } }
    console.log("EYE", (sharp / 16).toFixed(3), (dull / 16).toFixed(3)); expect(sharp).toBeLessThan(dull * 0.9);
    const eyes = (level: "cat5" | "pro") => mean(Array.from({ length: 200 }, (_, i) => scoutFor(level, i, i % 8).eye)); expect(eyes("pro")).toBeGreaterThan(eyes("cat5") + 0.2);
  });
  it("is the same every time the same morning is planned", () => { const plan = () => { const f = field(6); chooseGoals(f, days, "helper").forEach((g, i) => { f[i].goal = g; }); planAll(f, flat, "helper", null, days); return f.map((t) => [t.plan, t.leader.r.id, t.guard?.r.id, t.goal!.aim, t.why].join()); }; expect(plan()).toEqual(plan()); });
});
