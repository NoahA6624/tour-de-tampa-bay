import type { Durability } from "./energy";

export const LEVELS = ["cat5", "cat4", "cat3", "cat2", "cat1", "pro"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_NAME: Record<Level, string> = { cat5: "Cat 5", cat4: "Cat 4", cat3: "Cat 3", cat2: "Cat 2", cat1: "Cat 1", pro: "Pro" };

/**
 * Field averages in W/kg for 5 s, 1 min and threshold, from the middle of the bands in Coggan's power profile.
 * Matching bands to licence categories, and most of the durability values, are our estimates.
 */
export interface Ability extends Durability { p5s: number; p1m: number; cp: number }
export const ABILITY: Record<Level, Ability> = {
  cat5: { p5s: 13.1, p1m: 6.8, cp: 2.8, recovery: 1.3, fade: 0.2 },
  cat4: { p5s: 14.9, p1m: 7.5, cp: 3.4, recovery: 1.15, fade: 0.17 },
  cat3: { p5s: 16.7, p1m: 8.2, cp: 3.9, recovery: 1, fade: 0.13 },
  cat2: { p5s: 18.5, p1m: 8.9, cp: 4.5, recovery: 0.85, fade: 0.085 },
  cat1: { p5s: 20.3, p1m: 9.6, cp: 5.1, recovery: 0.7, fade: 0.05 },
  pro: { p5s: 22.2, p1m: 10.3, cp: 5.7, recovery: "elite", fade: 0.024 },
};

/** How a field races, whatever its legs. Estimates, checked by simulating whole races. */
export interface Tactics {
  /** Attacks an hour across the field while nothing is away, and once a break has gone. */
  attacks: number; attacksAfterBreak: number;
  /** Chance that the bunch reacts at once and closes a move down. */
  shut: number;
  /** Attack length in seconds and power as a multiple of CP. */
  attackFor: [number, number]; attackAt: number;
  /** 0 to 1: how likely teams are to share a plan, ride for a leader and chase together. */
  order: number;
  /** How impulsive riders are: 0 always takes the best move, 1 often takes a worse one. */
  temperature: number;
  /** Gap the bunch accepts, in seconds per 10 km still to race. */
  leash: number;
  /** Where riders open their sprint, metres from the line. */
  sprintFrom: [number, number];
}
/** Length of a criterium, in minutes. */
export const CRIT_MINUTES: Record<Level, number> = { cat5: 30, cat4: 40, cat3: 45, cat2: 50, cat1: 60, pro: 60 };

export const TACTICS: Record<Level, Tactics> = {
  cat5: { attacks: 36, attacksAfterBreak: 20, shut: 0.88, attackFor: [10, 20], attackAt: 2.0, order: 0.2, temperature: 0.9, leash: 16, sprintFrom: [160, 420] },
  cat4: { attacks: 38, attacksAfterBreak: 20, shut: 0.88, attackFor: [15, 30], attackAt: 1.95, order: 0.35, temperature: 0.7, leash: 17, sprintFrom: [170, 380] },
  cat3: { attacks: 36, attacksAfterBreak: 16, shut: 0.88, attackFor: [20, 45], attackAt: 1.85, order: 0.5, temperature: 0.5, leash: 18, sprintFrom: [180, 330] },
  cat2: { attacks: 32, attacksAfterBreak: 12, shut: 0.82, attackFor: [30, 60], attackAt: 1.75, order: 0.68, temperature: 0.35, leash: 20, sprintFrom: [180, 300] },
  cat1: { attacks: 28, attacksAfterBreak: 8, shut: 0.72, attackFor: [40, 80], attackAt: 1.65, order: 0.82, temperature: 0.22, leash: 19, sprintFrom: [180, 270] },
  pro: { attacks: 24, attacksAfterBreak: 2, shut: 0.66, attackFor: [50, 110], attackAt: 1.55, order: 0.96, temperature: 0.1, leash: 17, sprintFrom: [170, 240] },
};
