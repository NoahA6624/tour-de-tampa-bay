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
/** People of the same size differ by a few percent in how well they hide from the wind. */
const AERO_SD = 0.03;
/** Deliberately small: riders who live on their position have worked on it. */
const SPECIALTY: Record<Specialty, number> = { tt: -0.02, gc: -0.012, rouleur: -0.008, puncheur: 0, climber: 0, sprinter: 0.004 };
/** Per standard deviation of threshold power above the field. */
const POWER_EFFECT = -0.004;
export const aeroMultiplier = (s: Specialty, powerZ: number, r: () => number): number =>
  1 + SPECIALTY[s] + POWER_EFFECT * powerZ + AERO_SD * normal(r);
