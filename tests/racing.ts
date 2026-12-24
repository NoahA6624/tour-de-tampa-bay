import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Course } from "../src/sim/course";
import { buildField } from "../src/sim/field";
import { ABILITY, TACTICS, type Level } from "../src/sim/levels";
import { airDensity } from "../src/sim/physics";
import { Race } from "../src/sim/race";
import { makeRider, Ride } from "../src/sim/ride";

const load = (id: string) => new Course(JSON.parse(readFileSync(`public/courses/${id}/course.json`, "utf8"))), northLoop = load("north-loop");
export const tampa = load("tampa-crit"), pinellas = load("pinellas-park");
/** `solo`: ride alone at this share of threshold from the gun, instead of sitting in the bunch. */
export function run(ability: Level, tactics: Level, seed: number, dt = 0.1, watch?: (race: Race) => void, solo = 0, course = northLoop, minutes = 0) {
  const A = ABILITY[ability], me = makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tarmac-sl8", "amateur", A.cp * 75), ride = new Ride(course, { rho: airDensity(24, 0.65), windX: 1.5, windZ: 1 }, me, { cornerBraking: false, segments: true });
  const teams = buildField(me, "helper", ability, course, seed), race = new Race(ride, teams, TACTICS[tactics], 1, "helper", seed, true, minutes);
  // Stand-in for a person: holds the wheel of a rider in the middle of the bunch.
  for (let t = 0; t < 9000 && !race.finished; t += dt) { const w = solo ? null : ride.wheelAhead(me, 14); me.power = Math.min(race.me.energy.max, w ? Math.max(0, me.ftp * 0.72 + (w.s - me.s - 2.4) * 30 + (w.v - me.v) * 130) : me.ftp * (solo || 0.68)); ride.step(dt); if (watch && Math.floor(t) > Math.floor(t - dt)) watch(race); }
  race.playOut(); return { ride, race, teams };
}
const SPEED: Record<Level, [number, number]> = { cat5: [32, 38], cat4: [36, 41], cat3: [38, 43], cat2: [40.5, 46], cat1: [43, 48], pro: [45, 51] };
export function checkRace(level: Level) {
  describe(`${level} race`, () => {
    const runs = [7, 21, 33].map((seed) => { let pulls = 0, traitors = 0; const seen = new Map<number, number>(), lost = new Map<number, { since: number; low: number }>(), early: number[] = []; const r = run(level, level, seed, 0.1, (race) => {
      const at = race.groups.findIndex((g) => g.label === "P"), labels = race.groups.map((g) => g.label); if (at < 0) return;
      expect(labels).toEqual(race.groups.map((_, i) => (i === at ? "P" : i < at ? `E${i + 1}` : `A${i - at}`)));
      // Riders who lose the bunch outside the finale and are gone for 90 seconds: the least energy they have had by then. A rider who is nearly empty and still chasing gets until three minutes to finish the job.
      race.groups.forEach((g, i) => { for (const u of g.units) { if (u === race.me) continue; const id = u.r.id;
        if (i <= at) { seen.set(id, race.time); lost.delete(id); continue; }
        if (!lost.has(id) && race.time - (seen.get(id) ?? -9) < 2.5 && race.total - u.r.s > 1500) lost.set(id, { since: race.time, low: 1 });
        const q = lost.get(id); if (!q) continue; const gone = race.time - q.since; q.low = Math.min(q.low, u.energy.left); if (gone > 90 && (q.low < 0.2 || q.low > 0.3 || !u.chasing || gone > 180)) { early.push(q.low); lost.delete(id); }
      } });
      // Hard pulls in the bunch by riders with a teammate in a small group up the road.
      const ahead = new Set(race.groups.slice(0, Math.min(at, 2)).filter((g) => g.units.length < 8).flatMap((g) => g.units.filter((u) => u.away).map((u) => u.team)));
      if (race.groups[at].behind > 12) for (const u of race.groups[at].units) if (u.mode === "bunch" && u.worker && u.effort > 1.05 && !u.ahead && u !== race.me) { pulls++; if (ahead.has(u.team)) traitors++; }
    }); lost.forEach((q) => { if (r.race.time - q.since > 90) early.push(q.low); }); return { ...r, pulls, traitors, early, s: r.race.standings() }; });
    it("brings everybody home at a speed that fits the category", () => { for (const { s, race, ride } of runs) {
      const kmh = (ride.course.length / s[0].time) * 3.6; expect(s.length).toBe(40); expect(s.every((q) => Number.isFinite(q.time))).toBe(true); expect(kmh).toBeGreaterThan(SPEED[level][0]); expect(kmh).toBeLessThan(SPEED[level][1]);
      expect(race.tally.attacks).toBeGreaterThan(1); for (const u of race.units) expect(Math.abs(u.r.lateral)).toBeLessThan(ride.course.d.roadHalfWidth);
    } });
    it("only drops riders who are out of energy", () => { for (const r of runs) expect(Math.max(0, ...r.early)).toBeLessThan(0.2); });
    it("does not chase its own riders", () => { const pulls = runs.reduce((a, r) => a + r.pulls, 0), bad = runs.reduce((a, r) => a + r.traitors, 0); console.log(level, "hard pulls", pulls, "against a teammate", bad); expect(bad / Math.max(1, pulls)).toBeLessThan(0.05); });
    it("gives out bonuses and radio messages", () => { for (const { s, race } of runs) { expect(s[0].bonus).toBeGreaterThanOrEqual(10); expect(race.awards.length).toBe(3); expect(race.radio.log.length).toBeGreaterThan(5); } });
  });
}
