import type { Tour } from "../sim/tour";

/** One finished ride in a rider's history. `best` is null for a ride on the arrow keys, whose watts are made up. */
export interface PastRide { /** When it started, in milliseconds. */ id: number; name: string; kind: string; seconds: number; meters: number; climbed: number; average: number; load: number | null; best: Curve | null; /** The activity on Strava. */ activity?: string }
/** Best average watts by duration in seconds. */
export type Curve = Record<string, number>;
/** The part of a profile the game changes while it runs, in the same shape as the browser keeps it. */
export interface Saved { rider: Record<string, unknown>; settings: Record<string, unknown>; tours: Tour[]; /** Best time trial times by course and laps. */ bests: Record<string, number[]> }
export interface Profile extends Saved { v: 1; /** Goes up by one with every change, so two browsers cannot overwrite each other unnoticed. */ rev: number; curve: Curve; rides: PastRide[] }

export const CURVE = [5, 60, 300, 1200], RIDES_KEPT = 100;
export const emptyProfile = (): Profile => ({ v: 1, rev: 1, rider: {}, settings: {}, tours: [], bests: {}, curve: {}, rides: [] });

/** Every stage race from both sides. Of the same race, the one with more stages ridden stays; `mine` on a tie. */
export function mergeTours(mine: Tour[], other: Tour[]): Tour[] {
  const theirs = new Map(other.map((t) => [t.id, t])), out = mine.map((t) => { const q = theirs.get(t.id); theirs.delete(t.id); return q && q.results.length > t.results.length ? q : t; }); return [...out, ...theirs.values()];
}
/** The faster of the two for each course. */
export function mergeBests(a: Saved["bests"], b: Saved["bests"]) {
  const out = { ...a }; for (const [k, t] of Object.entries(b)) if (!out[k]?.length || t.at(-1)! < out[k].at(-1)!) out[k] = t; return out;
}
/** Puts changes this browser has not sent yet together with what another browser saved meanwhile. Choices made here win; no race is lost. */
export const merge = (mine: Saved, other: Saved): Saved => ({ rider: { ...other.rider, ...mine.rider }, settings: { ...other.settings, ...mine.settings }, tours: mergeTours(mine.tours, other.tours), bests: mergeBests(mine.bests, other.bests) });
/** The higher value at each duration. */
export function grow(curve: Curve, best: Curve | null): Curve { const out = { ...curve }; if (best) for (const d of CURVE) if (best[d] > (out[d] ?? 0)) out[d] = best[d]; return out; }
