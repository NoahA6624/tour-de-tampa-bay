import { describe, expect, it } from "vitest";
import { CRIT_MINUTES, type Level } from "../src/sim/levels";
import type { Race } from "../src/sim/race";
import { run, tampa } from "./racing";

export const critRun = (level: Level, seed: number, watch?: (r: Race) => void, solo = 0, course = tampa) => run(level, level, seed, 0.1, watch, solo, course, CRIT_MINUTES[level]);
export function checkCrit(level: Level, speed: [number, number], course = tampa) {
  const L = course.length;
  describe(`${level} criterium at ${course.d.name}`, () => {
    const runs = [7, 21].map((seed) => { const cards: number[] = [], bells: { at: number; left: number }[] = []; let lapped = 0; const r = critRun(level, seed, (race) => {
      if (race.counting && race.me.finish === null && cards.at(-1) !== race.lapsToGo) cards.push(race.lapsToGo); if (race.bell && bells.at(-1)?.at !== race.bell) bells.push({ at: race.bell, left: race.total - race.bell });
      const on = race.units.filter((u) => u.finish === null && u !== race.me).map((u) => u.r.s); if (on.length && Math.max(...race.units.map((u) => u.r.s)) - Math.min(...on) >= L) lapped++;
    }, 0, course); return { ...r, cards, bells, lapped, s: r.race.standings() }; });
    runs.forEach(({ race, s, bells, cards }, i) => console.log(level, i, "laps", race.total / L, "min", (s[0].time / 60).toFixed(1), "km/h", ((race.total / s[0].time) * 3.6).toFixed(1), "attacks", race.tally.attacks, "caught", race.tally.caught, "best gap", race.tally.bestGap.toFixed(0), "same time", s.filter((q) => q.time === s[0].time).length, "2nd", (s[1].time - s[0].time).toFixed(1), "10th", (s[9].time - s[0].time).toFixed(1), "down", s.filter((q) => q.down).length, "me", s.find((q) => q.unit === race.me)!.place, "bells", bells.map((b) => b.at / L).join(), "cards", cards.join(), "awards", race.awards.length));
    it("lasts as long as it should", () => { for (const { race, s } of runs) { /* The lap count is fixed with five to go, so it can be just over half a lap out. */ expect(Math.abs(s[0].time / 60 - CRIT_MINUTES[level])).toBeLessThan(Math.max(2, (s[0].time / 60 / (race.total / L)) * 0.65)); expect(race.total / L).toBeCloseTo(Math.round(race.total / L), 6); const v = (race.total / s[0].time) * 3.6; expect(v).toBeGreaterThan(speed[0]); expect(v).toBeLessThan(speed[1]); } });
    it("counts the last laps down without skipping one", () => { for (const { cards } of runs) expect(cards).toEqual([5, 4, 3, 2, 1]); });
    it("rings for bonus sprints before the finale and pays them", () => { for (const { race, bells, s } of runs) { expect(bells.length).toBeGreaterThan(1); for (const b of bells) { expect(b.at / L).toBeCloseTo(Math.round(b.at / L), 6); expect(b.left).toBeGreaterThan(2.9 * L); } expect(race.awards.length).toBe(bells.length); expect(s.reduce((a, q) => a + q.bonus, 0)).toBe(20 + 6 * bells.length); } });
    it("places everybody, and takes riders off before they are lapped", () => { for (const { race, s, lapped } of runs) { expect(s.length).toBe(40); expect(lapped).toBe(0); expect(s.every((q) => Number.isFinite(q.time))).toBe(true); const first = s.findIndex((q) => q.down); if (first >= 0) expect(s.slice(first).every((q) => q.down)).toBe(true); for (let i = 1; i < 40; i++) expect(s[i].time).toBeGreaterThanOrEqual(s[i - 1].time); for (const u of race.units) if (!u.r.gone) expect(Math.abs(u.r.lateral)).toBeLessThan(tampa.d.roadHalfWidth); } });
  });
}
