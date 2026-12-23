import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { COURSES } from "../src/courses";
import { Course } from "../src/sim/course";
import { danger } from "../src/sim/director";
import { buildField, dress, planAll, type Overall, type Team } from "../src/sim/field";
import { TACTICS } from "../src/sim/levels";
import { airDensity } from "../src/sim/physics";
import { Race } from "../src/sim/race";
import { makeRider, Ride } from "../src/sim/ride";
import { createTour, jerseys, loadTours, nextStage, overall, overallNow, ranking, record, roadRows, saveTour, stageSeed, teamRanking, tourField, trialRows, type Row, type Tour } from "../src/sim/tour";

const course = (id: string) => new Course(JSON.parse(readFileSync(`public/courses/${id}/course.json`, "utf8"))), flat = course("north-loop"), hills = course("brooksville"), tampa = course("tampa-crit");
const player = () => makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tarmac-sl8", "amateur", 255), env = { rho: airDensity(24, 0.65), windX: 1, windZ: 1 };
const fresh = (stages: Tour["stages"], seed = 9) => { const f = buildField(player(), "helper", "cat4", flat, seed); dress(f, "stpete", seed); return createTour({ name: "Test", seed, ability: "cat4", tactics: "cat4", stages, bikes: { race: "tarmac-sl8", road: "tarmac-sl8" }, role: "helper" }, f); };
const road = { course: "north-loop", mode: "road" as const, laps: 1, minutes: 0 }, trial = { ...road, mode: "race" as const };
const row = (id: number, place: number, time: number, more: Partial<Row> = {}): Row => ({ id, place, time, bonus: 0, points: 0, climb: 0, down: 0, ...more });
const store = new Map<string, string>(); beforeAll(() => { Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } } }); });

describe("standings", () => {
  it("counts whole seconds less bonuses, and splits ties by the fractions of the time trial", () => {
    const t = fresh([trial, road]); record(t, [row(1, 1, 500.2), row(2, 2, 500.7), row(3, 3, 512.4)], []); expect(overall(t).map((q) => q.id)).toEqual([1, 2, 3]); expect(overall(t)[1].gap).toBe(0);
    record(t, [row(3, 1, 4000.9, { bonus: 10, points: 25 }), row(2, 2, 4000.9, { bonus: 6, points: 20 }), row(1, 3, 4003.1, { bonus: 4, points: 16 })], []);
    expect(overall(t).map((q) => [q.id, q.gap])).toEqual([[2, 0], [1, 5], [3, 8]]); expect(ranking(t, "points")[0].id).toBe(3); expect(nextStage(t)).toBeUndefined();
  });
  it("gives each jersey to a different rider, yellow first", () => {
    const t = fresh([road]); record(t, [row(1, 1, 100, { points: 25, climb: 9 }), row(2, 2, 101, { points: 20, climb: 3 }), row(3, 3, 102, { points: 1, climb: 1 })], []);
    expect([...jerseys(t)]).toEqual([[1, "leader"], [2, "points"], [3, "kom"]]);
  });
  it("adds up the first three of every team", () => { const t = fresh([road]), ids = t.teams.flatMap((s) => s.riders.map((q) => q?.id ?? 0)); record(t, ids.map((id, i) => row(id, i + 1, 1000 + i)), []); expect(teamRanking(t)[0].time).toBe(1000 + 1001 + 1002); expect(teamRanking(t)).toHaveLength(8); });
});

describe("saving", () => {
  it("brings back the same rivals, and never replaces a later stage with an earlier one", () => {
    const t = fresh([road, road]), stale = structuredClone(t); expect(saveTour(t)).toBe(true); const back = loadTours()[0], a = tourField(t, player(), "helper", flat), b = tourField(back, player(), "helper", flat);
    expect(b.map((s) => [s.name, s.kit, s.plan, ...s.riders.map((q) => [q.r.name, q.energy.cp0])])).toEqual(a.map((s) => [s.name, s.kit, s.plan, ...s.riders.map((q) => [q.r.name, q.energy.cp0])]));
    record(t, [row(1, 1, 10)], a); expect(saveTour(t)).toBe(true); expect(saveTour(stale)).toBe(false); expect(loadTours()[0].results).toHaveLength(1);
  });
  it("ignores damaged data", () => { store.set("totb-stage-races", '[{"v":1},5,null]'); expect(loadTours()).toEqual([]); store.set("totb-stage-races", "{"); expect(loadTours()).toEqual([]); });
  it("knows the length of every course", () => { for (const c of COURSES) expect(Math.abs(course(c.id).length / 1000 - c.km)).toBeLessThan(0.02); });
});

describe("directors", () => {
  const field = (c: Course, o: Overall | null) => { const f = buildField(player(), "helper", "cat4", c, 21); planAll(f, c, "helper", o); return f; }, ids = (f: Team[]) => f.flatMap((t) => t.riders.map((q) => q.r.id));
  it("ignore the standings in a one-day race", () => { for (const t of field(flat, null)) expect(t.guard).toBeNull(); });
  it("protect the best climber of the team in the hills, and a fast finisher on the flat", () => {
    for (const t of field(hills, null).slice(1)) { const kg = (q: Team["leader"]) => q.energy.cp0 / q.r.massKg; expect(kg(t.leader)).toBe(Math.max(...t.riders.map(kg))); }
    for (const t of field(tampa, null).filter((q) => q.plan === "sprint")) expect(t.leader.energy.peak).toBeGreaterThan(t.riders.reduce((a, q) => a + q.energy.peak, 0) / 5);
  });
  it("defend yellow, look after a rider who is close, and go for stages when far down", () => {
    const f = field(flat, null), yellow = f[2].riders[1].r.id, near = f[3].riders[0].r.id, gaps = new Map([[yellow, 0], [near, 20], ...ids(f).filter((id) => id !== yellow && id !== near).map((id) => [id, 900] as [number, number])]), g = field(flat, { leader: yellow, gaps, left: 1 });
    expect(g[2].guard!.r.id).toBe(yellow); expect(["sprint", "climb"]).toContain(g[2].plan); expect(g[3].guard!.r.id).toBe(near); expect(g[4].guard).toBeNull(); expect(g[2].why).toContain("20 seconds");
  });
  it("rate a move as more dangerous when it threatens our place overall", () => { const m = { size: 3, strength: 1, reserve: 0.8, gap: 20, left: 20000, leaders: 0 }; expect(danger({ ...m, overall: 10 })).toBeGreaterThan(danger(m)); expect(danger({ ...m, overall: 900 })).toBeLessThan(danger(m)); });
});

describe("a short tour", () => {
  it("runs from the first stage to the last with all forty riders", () => {
    const t = fresh([{ course: "prologue", mode: "race", laps: 1, minutes: 0 }, { course: "tampa-crit", mode: "road", laps: 1, minutes: 20 }, { course: "tampa-crit", mode: "road", laps: 1, minutes: 20 }], 31);
    const f = tourField(t, player(), "helper", tampa); record(t, trialRows(f.flatMap((s) => s.riders.filter((q) => q.r.id).map((q) => ({ id: q.r.id, name: "", team: "", times: [700 - q.energy.cp0 / 4] }))), 640), f); expect(t.tired[5]).toBeGreaterThan(0);
    while (nextStage(t)) {
      const me = player(), ride = new Ride(tampa, env, me, { cornerBraking: true, segments: false }), teams = tourField(t, me, "helper", tampa), race = new Race(ride, teams, TACTICS.cat4, 1, "helper", stageSeed(t), true, 20, overallNow(t)); expect(teams.filter((s) => s.guard).length).toBeGreaterThan(0);
      for (let s = 0; s < 3000 && !race.finished; s += 0.1) { const w = ride.wheelAhead(me, 14); me.power = Math.min(race.me.energy.max, w ? Math.max(0, me.ftp * 0.72 + (w.s - me.s - 2.4) * 30 + (w.v - me.v) * 130) : me.ftp * 0.68); ride.step(0.1); race.virtual(); }
      race.playOut(); record(t, roadRows(race), teams);
    }
    for (const r of t.results) { expect(new Set(r.rows.map((q) => q.id)).size).toBe(40); expect(r.rows.every((q) => Number.isFinite(q.time) && q.time > 0)).toBe(true); }
    expect(overall(t)).toHaveLength(40); expect(jerseys(t).has(overall(t)[0].id)).toBe(true); expect(t.tired[0]).toBe(0); expect(Math.max(...t.tired)).toBeLessThan(6000);
  }, 60000);
});
