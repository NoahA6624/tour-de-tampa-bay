import type { Tour } from "../sim/tour";

/** One finished ride in a rider's history. `best` is null for a ride on the arrow keys, whose watts are made up. */
export interface PastRide { /** When it started, in milliseconds. */ id: number; name: string; kind: string; seconds: number; meters: number; climbed: number; average: number; load: number | null; best: Curve | null; /** The activity on Strava. */ activity?: string }
/** Best average watts by duration in seconds. */
export type Curve = Record<string, number>;
/** The part of a profile the game changes while it runs, in the same shape as the browser keeps it. */
export interface Saved { rider: Record<string, unknown>; settings: Record<string, unknown>; tours: Tour[]; /** Best time trial times by course and laps. */ bests: Record<string, number[]> }
export interface Profile extends Saved { v: 1; /** Goes up by one with every change to the saved part, so two browsers cannot overwrite each other unnoticed. Rides and best power only ever add up, so they leave it alone. */ rev: number; curve: Curve; rides: PastRide[] }
/** What the login held when this browser last heard from it. Whatever differs from it has changed here since. Stage races are kept as a short fingerprint each. */
export interface Base { rev: number; rider: Saved["rider"]; settings: Saved["settings"]; bests: Saved["bests"]; tours: Record<string, string> }

export const CURVE = [5, 60, 300, 1200], RIDES_KEPT = 100;
export const emptyProfile = (): Profile => ({ v: 1, rev: 1, rider: {}, settings: {}, tours: [], bests: {}, curve: {}, rides: [] });

/** A 64-bit fingerprint, in two halves, with the length. */
function print(v: unknown) { const t = JSON.stringify(v); let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return `${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}.${t.length}`; }
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export const baseOf = (q: Saved, rev: number): Base => ({ rev, rider: q.rider, settings: q.settings, bests: q.bests, tours: Object.fromEntries(q.tours.map((t) => [t.id, print(t)])) });
/** True when the browser has anything the login does not know of. Only a stage race can be deleted; any other value that is missing here is just unknown. */
export function differs(base: Base, mine: Saved) {
  const now = baseOf(mine, 0), other = (a: Record<string, unknown>, b: Record<string, unknown>) => Object.keys(b).some((k) => b[k] != null && !same(a[k], b[k])); return other(base.rider, now.rider) || other(base.settings, now.settings) || other(base.bests, now.bests) || other(base.tours, now.tours) || Object.keys(base.tours).some((id) => !(id in now.tours));
}

/** The faster of the two for each course. */
export function mergeBests(a: Saved["bests"], b: Saved["bests"]) {
  const out = { ...a }; for (const [k, t] of Object.entries(b)) if (!out[k]?.length || t.at(-1)! < out[k].at(-1)!) out[k] = t; return out;
}
/** Their choices, with only the ones made here since `base` on top. A choice missing here is unknown, not deleted. */
function fields(base: Record<string, unknown>, mine: Record<string, unknown>, theirs: Record<string, unknown>) {
  const out = { ...theirs }; for (const k of Object.keys(mine)) if (mine[k] != null && !same(mine[k], base[k])) out[k] = mine[k]; return out;
}
/** A race changed on both sides keeps the longer copy, or the one here on a tie. A race deleted on one side goes, unless the other side has ridden on. */
function mergeTours(base: Base["tours"], mine: Tour[], theirs: Tour[]) {
  const left = new Map(theirs.map((t) => [t.id, t])), changed = (t: Tour) => print(t) !== base[t.id], out: Tour[] = [];
  for (const m of mine) { const t = left.get(m.id); left.delete(m.id); if (!t) { if (changed(m)) out.push(m); } else out.push(!changed(m) || (changed(t) && t.results.length > m.results.length) ? t : m); }
  for (const t of left.values()) if (changed(t)) out.push(t); return out;
}
/** Puts what changed here since `base` together with what the login holds now. Without a base nothing counts as deleted, and what is here wins. */
export const merge = (base: Base | null, mine: Saved, theirs: Saved): Saved => ({ rider: fields(base?.rider ?? {}, mine.rider, theirs.rider), settings: fields(base?.settings ?? {}, mine.settings, theirs.settings), tours: mergeTours(base?.tours ?? {}, mine.tours, theirs.tours), bests: mergeBests(mine.bests, theirs.bests) });
/** What is here, with anything missing filled in from what the login last held. */
export const complete = (base: Base, mine: Saved): Saved => ({ ...merge(base, mine, { ...base, tours: [] }), tours: mine.tours });
/** The higher value at each duration. */
export function grow(curve: Curve, best: Curve | null): Curve { const out = { ...curve }; if (best) for (const d of CURVE) if (best[d] > (out[d] ?? 0)) out[d] = best[d]; return out; }
