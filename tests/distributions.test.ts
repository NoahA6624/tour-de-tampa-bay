import { expect, it } from "vitest";
import { createRacer } from "../src/sim/field";
import type { Specialty } from "../src/sim/profiles";
import { beta, gamma, lognormal, normal, rng } from "../src/sim/profiles";

const N = 20000;
function shape(draw: () => number, n = N) {
  const l = Array.from({ length: n }, draw), mean = l.reduce((a, b) => a + b) / n, sd = Math.sqrt(l.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  return { mean, sd, skew: l.reduce((a, b) => a + ((b - mean) / sd) ** 3, 0) / n, low: Math.min(...l), high: Math.max(...l) };
}
it("draws gamma, lognormal and beta values with the mean and spread asked for", () => {
  const R = rng(4);
  for (const spread of [0.16, 0.45, 1, 1.4]) { const g = shape(() => gamma(R, spread)); expect(Math.abs(g.mean - 1)).toBeLessThan(0.04); expect(Math.abs(g.sd / spread - 1)).toBeLessThan(0.06); expect(g.low).toBeGreaterThanOrEqual(0); expect(g.skew).toBeGreaterThan(spread * 1.5); }
  const w = shape(() => lognormal(R, 0.075)); expect(w.mean).toBeCloseTo(1, 2); expect(w.sd).toBeCloseTo(0.075, 2); expect(w.skew).toBeGreaterThan(0.08);
  const b = shape(() => beta(R, 0.44, 0.17)); expect(b.mean).toBeCloseTo(0.44, 1); expect(Math.abs(b.sd - 0.17)).toBeLessThan(0.01); expect(b.low).toBeGreaterThan(0); expect(b.high).toBeLessThan(1);
});
it("spreads riders the way measured riders are spread", () => {
  const riders = (s: Specialty) => { const R = rng(9); return Array.from({ length: 4000 }, (_, i) => createRacer(R, "pro", s, normal(R) * 0.35, i + 1, "", 0)); };
  const of = (l: ReturnType<typeof riders>, f: (q: (typeof l)[0]) => number) => { let i = 0; return shape(() => f(l[i++]), l.length); }, c = riders("climber"), r = riders("rouleur");
  const light = of(c, (q) => q.r.massKg), heavy = of(r, (q) => q.r.massKg), reserve = of(r, (q) => q.energy.wPrime0 / 1000), power = of(r, (q) => q.energy.cp0 / q.r.massKg);
  console.log("climbers", light, "rouleurs", heavy, "reserve kJ", reserve, "threshold W/kg", power);
  expect(light.sd / light.mean).toBeLessThan(heavy.sd / heavy.mean); expect(heavy.skew).toBeGreaterThan(0.05);
  expect(reserve.sd / reserve.mean).toBeGreaterThan(0.15); expect(reserve.sd / reserve.mean).toBeLessThan(0.27); expect(reserve.skew).toBeGreaterThan(0.15);
  expect(Math.abs(power.skew)).toBeLessThan(0.15);
});
