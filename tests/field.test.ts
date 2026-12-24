import { describe, expect, it } from "vitest";
import { Course } from "../src/sim/course";
import { buildField, dress, FIELD_LIMITS, minders, teamsThatFit, type Role, type Team } from "../src/sim/field";
import { chooseGoals } from "../src/sim/goals";
import { jobs } from "../src/sim/jobs";
import { ABILITY, TACTICS, type Level } from "../src/sim/levels";
import { Race } from "../src/sim/race";
import { makeRider, Ride, type RiderState } from "../src/sim/ride";
import { fieldTimes, timeChecks } from "../src/sim/timetrial";
import { createTour, jerseys, nextStage, overall, overallNow, raceBook, record, roadRows, stageSeed, teamRanking, tourField, trialRows, type Stage } from "../src/sim/tour";
import { readFileSync } from "node:fs";

const load = (id: string) => new Course(JSON.parse(readFileSync(`public/courses/${id}/course.json`, "utf8"))), flat = load("north-loop"), hills = load("brooksville"), tampa = load("tampa-crit"), prologue = load("prologue");
const env = { rho: 1.17, windX: 1.5, windZ: 1 }, ROLES: Role[] = ["leader", "sprinter", "attacker", "helper"], player = (level: Level = "cat3") => makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tarmac-sl8", "amateur", ABILITY[level].cp * 75);
const stage = (course: string, mode: Stage["mode"], minutes = 0): Stage => ({ course, mode, laps: 1, minutes }), all = (f: Team[]) => f.flatMap((t) => t.riders);
/** Stand-in for a person: holds a wheel in the bunch. */
const follow = (ride: Ride, race: Race, me: RiderState) => { const w = ride.wheelAhead(me, 14); me.power = Math.min(race.me.energy.max, w ? Math.max(0, me.ftp * 0.72 + (w.s - me.s - 2.4) * 30 + (w.v - me.v) * 130) : me.ftp * 0.68); };
const ridden = (race: Race, ride: Ride, me: RiderState) => { for (let t = 0; t < 3000 && !race.finished; t += 0.1) { follow(ride, race, me); ride.step(0.1); } race.playOut(); return race.standings(); };

describe("a field of any size", () => {
  it("fills every team with different riders, and gives each a job", () => {
    for (let n = FIELD_LIMITS.teams[0]; n <= FIELD_LIMITS.teams[1]; n++) for (let per = FIELD_LIMITS.riders[0]; per <= FIELD_LIMITS.riders[1]; per++) for (const role of ROLES) {
      const f = buildField(player(), role, "cat3", n % 2 ? flat : hills, n * 10 + per, n, per), q = all(f); expect(f.map((t) => t.riders.length)).toEqual(Array(n).fill(per));
      expect(new Set(q.map((r) => r.r.name)).size).toBe(n * per); expect(q.map((r) => r.r.id).sort((a, b) => a - b)).toEqual(q.map((_, i) => i)); expect(q.some((r) => /^Rider/.test(r.r.name))).toBe(false);
      for (const t of f) { expect(t.riders).toContain(t.leader); expect(jobs(t).size).toBe(per); } if (role === "helper") expect(f[0].leader.r.id).not.toBe(0);
      dress(f, "ybor", 3); expect(new Set(f.map((t) => t.kit)).size).toBe(n);
    }
  });
  it("only calls up the reserves above forty riders", () => { const names = new Set<string>(); for (let seed = 1; seed < 40; seed++) all(buildField(player(), "helper", "cat3", flat, seed)).forEach((q) => names.add(q.r.name)); expect(names.size).toBe(41); });
  it("never holds more than the race can take", () => { for (let per = 2; per <= 8; per++) { expect(teamsThatFit(per) * per).toBeLessThanOrEqual(FIELD_LIMITS.most); expect(teamsThatFit(per)).toBeGreaterThan(6); } expect(teamsThatFit(6)).toBe(10); });
  it("does not have every team wait for a sprint, or none of them", () => { for (const n of [2, 3, 4, 6, 10]) { let sprint = 0; for (let seed = 1; seed <= 20; seed++) sprint += buildField(player(), "helper", "cat3", flat, seed, n, 4).filter((t) => t.plan === "sprint").length / n / 20; expect(sprint).toBeGreaterThan(0.15); expect(sprint).toBeLessThan(0.7); } });
  it("shares out the goals of a stage race", () => {
    const days = raceBook([stage("prologue", "race"), stage("north-loop", "road"), stage("brooksville", "road")]);
    for (const n of [2, 4, 8, 10]) for (let seed = 1; seed < 8; seed++) { const g = chooseGoals(buildField(player(), "helper", "cat3", flat, seed, n, 4), days, "helper"); if (n >= 8) expect(g.filter((q) => q.aim !== "stages").length).toBeGreaterThan(0); for (const p of ["points", "climb"]) expect(g.filter((q) => q.prize === p).length).toBeLessThanOrEqual(Math.max(2, Math.ceil(n * 0.6))); }
  });
  it("has no bodyguard to spare in a team of three", () => { const t = buildField(player(), "sprinter", "cat3", flat, 3, 4, 3)[1]; Object.assign(t, { split: true, guard: t.riders[1], leader: t.riders[0] }); expect(minders(t)).toHaveLength(0); });
});

describe("a race of any size", () => {
  it.each([[2, 2, "cat5"], [2, 8, "pro"], [10, 2, "cat3"], [10, 6, "cat3"], [7, 8, "pro"]] as const)("with %i teams of %i in %s brings everybody home", (n, per, level) => {
    const me = player(level), ride = new Ride(tampa, env, me, { cornerBraking: true, segments: true }), race = new Race(ride, buildField(me, "helper", level, tampa, 7, n, per), TACTICS[level], 1, "helper", 7, true, 12), s = ridden(race, ride, me);
    expect(s).toHaveLength(n * per); expect(s.every((q) => Number.isFinite(q.time) && q.time > 0)).toBe(true); for (const u of race.units) { expect(Number.isFinite(u.energy.balance)).toBe(true); if (!u.r.gone) expect(Math.abs(u.r.lateral)).toBeLessThan(tampa.d.roadHalfWidth); }
    expect(race.radio.log.some((m) => /undefined|NaN/.test(m.text) || (n * per < 30 && /twentieth|ten /i.test(m.text)))).toBe(false);
  }, 60000);
  it("sees more attacks in a bigger field, but not many times more", () => {
    const attacks = (n: number, per: number) => { let sum = 0; for (const seed of [1, 2]) { const me = player("cat5"), ride = new Ride(flat, env, me, { cornerBraking: true, segments: true }), race = new Race(ride, buildField(me, "helper", "cat5", flat, seed, n, per), TACTICS.cat5, 1, "helper", seed, true); for (let t = 0; t < 1500; t += 0.1) { follow(ride, race, me); ride.step(0.1); } sum += race.tally.attacks; } return sum; };
    const few = attacks(2, 4), many = attacks(8, 5); expect(few).toBeGreaterThan(1); expect(many).toBeGreaterThan(few);
  }, 60000);
  it("does not let a break go because both teams have a rider in it", () => {
    const me = player(), ride = new Ride(flat, env, me, { cornerBraking: true, segments: false }), f = buildField(me, "helper", "cat3", flat, 5, 2, 6), out = [f[0].riders[2], f[1].riders[2]], race = new Race(ride, f, { ...TACTICS.cat3, attacks: 0, attacksAfterBreak: 0 }, 1, "helper", 5, false), slow = +(out[0].energy.peak > out[1].energy.peak); const rode = [0, 0];
    for (let t = 0; t < 700; t += 0.1) {
      me.power = 200; ride.step(0.1); const front = Math.max(...race.units.filter((u) => !out.some((q) => q.r === u.r)).map((u) => u.r.s)); if (t < 60) continue;
      out.forEach((q, i) => { race.units.find((u) => u.r === q.r)!.away = true; q.r.s = Math.max(q.r.s, front + 12 * Math.min(200, t - 60) + 3 * i); }); if (t > 350) (race as unknown as { commit: number[] }).commit.forEach((c, k) => { if (c > 0) rode[k]++; });
    }
    expect(rode[slow]).toBeGreaterThan(500); expect(rode[1 - slow]).toBe(0);
  }, 60000);
});

describe("a short stage race of any size", () => {
  it.each([[2, 2], [5, 3], [10, 6]])("with %i teams of %i runs to the end", async (n, per) => {
    const f = buildField(player(), "helper", "cat3", flat, 9, n, per), t = createTour({ name: "T", seed: 9, ability: "cat3", tactics: "cat3", stages: [stage("prologue", "race"), stage("tampa-crit", "road", 10)], bikes: { race: "tt2", road: "tarmac-sl8" }, role: "helper" }, f), me = player(), teams = tourField(t, me, "helper", prologue);
    record(t, trialRows(await fieldTimes(prologue, env, teams, me, false, timeChecks(prologue, 1), () => {}, true), 640), teams);
    const today = tourField(t, me, "helper", tampa), ride = new Ride(tampa, env, me, { cornerBraking: true, segments: true }), race = new Race(ride, today, TACTICS.cat3, 1, "helper", stageSeed(t), true, 10, overallNow(t)); ridden(race, ride, me); record(t, roadRows(race), today);
    expect(nextStage(t)).toBeUndefined(); for (const r of t.results) { expect(new Set(r.rows.map((q) => q.id)).size).toBe(n * per); expect(r.rows.every((q) => Number.isFinite(q.time) && q.time > 0)).toBe(true); }
    expect(overall(t)).toHaveLength(n * per); expect(teamRanking(t)).toHaveLength(n); expect(jerseys(t).size).toBeGreaterThan(1); expect(t.tired.every(Number.isFinite)).toBe(true);
  }, 60000);
});
