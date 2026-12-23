import { describe, expect, it } from "vitest";
import type { Sample } from "../src/devices/fit";
import { bestPower, cadences, columns, curveDurations, energyKcal, heartRates, highest, histogram, lapTable, mean, perSecond, roundStep, trainingLoad, weightedPower, zoneOf, zoneTimes, HR_ZONES } from "../src/ui/analysis";

const ride = (n: number, power: (t: number) => number, hr: (t: number) => number | null = () => null, cadence: (t: number) => number | null = () => null): Sample[] => Array.from({ length: n }, (_, t) => ({ t, lat: 0, lon: 0, alt: 0, dist: t * 10, speed: 10, power: power(t), hr: hr(t), cadence: cadence(t) }));
const flat = (n: number, w: number) => new Array<number>(n).fill(w);

describe("ride analysis", () => {
  it("an hour at threshold is a load of 100", () => { const w = flat(3600, 250); expect(weightedPower(w)).toBeCloseTo(250); expect(trainingLoad(3600, 250, 250)).toBeCloseTo(100); expect(energyKcal(w)).toBeCloseTo(900); });
  it("uneven power weighs more than its average", () => { const w = Array.from({ length: 3600 }, (_, i) => (Math.floor(i / 60) % 2 ? 300 : 100)); expect(mean(w)).toBe(200); expect(weightedPower(w)!).toBeGreaterThan(225); expect(weightedPower(w)!).toBeLessThan(260); });
  it("matches the 30 s definition worked out the long way", () => {
    const w = Array.from({ length: 200 }, (_, i) => (i * 37) % 400), rolling = w.slice(29).map((_, i) => mean(w.slice(i, i + 30))!); expect(weightedPower(w)).toBeCloseTo(mean(rolling.map((v) => v ** 4))! ** 0.25, 6);
  });
  it("gives no number, never NaN, when there is too little to go on", () => {
    expect(weightedPower([])).toBeNull(); expect(weightedPower(flat(29, 200))).toBeNull(); expect(weightedPower(flat(60, 0))).toBe(0); expect(trainingLoad(60, 200, 0)).toBeNull(); expect(mean([])).toBeNull(); expect(highest([])).toBeNull(); expect(energyKcal([])).toBe(0);
    expect(perSecond([])).toHaveLength(0); expect(bestPower([])).toEqual([]); expect(columns([], 100)).toEqual([]); expect(lapTable([], [])).toEqual([]); expect(curveDurations(3)).toEqual([]); expect(zoneTimes([100], 0)).toEqual([0, 0, 0, 0, 0, 0]);
  });
  it("finds the best effort and where it began", () => {
    const w = flat(400, 150); for (let i = 100; i < 160; i++) w[i] = 400; const all = bestPower(w); expect(all.map((b) => b.seconds)).toEqual([5, 15, 30, 60, 120, 300]);
    expect(all[3]).toEqual({ seconds: 60, watts: 400, from: 100 }); expect(all[4].watts).toBeCloseTo(275); expect(all[5].watts).toBeCloseTo(200);
  });
  it("counts a missing second as no power", () => { const q = ride(10, () => 200); q.splice(4, 2); expect([...perSecond(q)]).toEqual([200, 200, 200, 200, 0, 0, 200, 200, 200, 200]); });
  it("leaves out lost heart rate and coasting", () => { const q = ride(4, () => 100, (t) => [null, 0, 140, 150][t], (t) => [0, 90, null, 80][t]); expect(heartRates(q)).toEqual([140, 150]); expect(cadences(q)).toEqual([90, 80]); });
  it("puts values in zones", () => { expect([0, 0.6, 0.8, 1, 1.1, 5].map((v) => zoneOf(v))).toEqual([0, 1, 2, 3, 4, 5]); expect(zoneTimes([90, 125, 150, 170, 190], 190, HR_ZONES)).toEqual([1, 1, 1, 1, 1]); });
  it("keeps every value in a histogram", () => { const h = histogram([0, 9, 10, 55, 60, 200], 10, 0, 60); expect(h.counts).toEqual([2, 1, 0, 0, 0, 3]); expect(histogram([5], 10, 5, 5).counts).toEqual([1]); });
  it("squeezes a long ride without losing any of it", () => {
    const c = columns(ride(3601, (t) => t, (t) => (t < 1800 ? 120 : null)), 500); expect(c).toHaveLength(500); expect(c[0].from).toBe(0); expect(c[499].to).toBe(3601); c.slice(1).forEach((q, i) => expect(q.from).toBe(c[i].to)); expect(c[10].hr).toBe(120); expect(c[499].hr).toBeNull(); expect(c[3].cadence).toBeNull();
    expect(columns(ride(5, () => 1), 500)).toHaveLength(5);
  });
  it("averages each lap", () => {
    const q = ride(201, (t) => (t < 100 ? 100 : 300), (t) => (t < 100 ? null : 150)); expect(lapTable([200], q)).toEqual([]);
    const l = lapTable([100, 50], q); expect(l.map((x) => [x.seconds, x.power, x.hr, x.part])).toEqual([[100, 100, null, false], [50, 300, 150, false], [50, 300, 150, true]]);
  });
  it("steps an axis in round numbers", () => { expect(roundStep(600, 4)).toBe(200); expect(roundStep(1000, 5)).toBe(200); expect(roundStep(90, 10)).toBe(10); });
});
