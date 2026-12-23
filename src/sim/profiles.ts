/** Random but repeatable rider generation: normal spread around a target, plus small specialty effects. */
export type Specialty = "gc" | "sprinter" | "climber" | "rouleur" | "puncheur" | "tt";

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Standard normal, clipped at 2.5 SD so nobody is absurd. */
export function normal(r: () => number): number {
  const z = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  return Math.max(-2.5, Math.min(2.5, z));
}
/** Gamma with a mean of 1 and this spread, for things that cannot go below zero and have a longer tail above. Method of Marsaglia and Tsang. */
export function gamma(r: () => number, spread: number): number {
  const k = 1 / spread ** 2; if (k < 1) return gamma(r, 1 / Math.sqrt(k + 1)) * ((k + 1) / k) * (1 - r()) ** (1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) { const z = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), v = (1 + c * z) ** 3; if (v > 0 && Math.log(1 - r()) < 0.5 * z * z + d - d * v + d * Math.log(v)) return (d * v) / k; }
}
/** Beta with this mean and standard deviation, for shares between 0 and 1. */
export function beta(r: () => number, mean: number, sd: number): number { const n = (mean * (1 - mean)) / sd ** 2 - 1, a = mean * n * gamma(r, 1 / Math.sqrt(mean * n)), b = (1 - mean) * n * gamma(r, 1 / Math.sqrt((1 - mean) * n)); return a / (a + b); }
/** Lognormal with a mean of 1 and this spread. */
export const lognormal = (r: () => number, spread: number) => Math.exp(spread * normal(r) - spread ** 2 / 2);
/** People of the same size differ by a few percent in how well they hide from the wind. */
const AERO_SD = 0.03;
/** Deliberately small: riders who live on their position have worked on it. */
const SPECIALTY: Record<Specialty, number> = { tt: -0.02, gc: -0.012, rouleur: -0.008, puncheur: 0, climber: 0, sprinter: 0.004 };
/** Per standard deviation of threshold power above the field. */
const POWER_EFFECT = -0.004;
export const aeroMultiplier = (s: Specialty, powerZ: number, r: () => number): number =>
  1 + SPECIALTY[s] + POWER_EFFECT * powerZ + AERO_SD * normal(r);
