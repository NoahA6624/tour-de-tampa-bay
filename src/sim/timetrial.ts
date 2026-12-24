import { store } from "../account/store";
import type { Course } from "./course";
import type { Team } from "./field";
import type { Env } from "./physics";
import { makeRider, Ride, type RiderState } from "./ride";

export interface Check { name: string; at: number }
export interface Splits { id: number; name: string; team: string; times: number[] }

/** The course's intermediate time checks on every lap, then the finish. */
export function timeChecks(course: Course, laps: number): Check[] {
  const out: Check[] = [];
  for (let lap = 0; lap < laps; lap++) for (const km of course.d.timeChecks) out.push({ name: `T${out.length + 1}`, at: lap * course.length + km * 1000 });
  return [...out, { name: "Finish", at: laps * course.length }];
}

/** Notes the time as a rider passes each check. Call it after every physics step. */
export class Stopwatch {
  readonly times: number[] = [];
  constructor(readonly checks: Check[]) {}
  /** Returns the check just passed, if any. */
  tick(r: RiderState, time: number): Check | null {
    const c = this.checks[this.times.length]; if (!c || r.s < c.at) return null;
    this.times.push(time - (r.s - c.at) / Math.max(r.v, 1)); return c;
  }
}

/** Rides the course for one opponent: steady at threshold, plus the reserve spread over the whole distance. */
export function soloTimes(course: Course, env: Env, r: RiderState, cp: number, wPrime: number, checks: Check[], cornerBraking: boolean): number[] {
  const ride = new Ride(course, env, r, { cornerBraking, segments: false }), watch = new Stopwatch(checks), guess = checks.at(-1)!.at / 11.5, power = cp + (0.9 * wPrime) / guess;
  while (watch.times.length < checks.length && ride.time < 24 * 3600) { r.power = power * Math.max(0.6, 1 + r.grade * 6); ride.step(0.2); watch.tick(r, ride.time); }
  return watch.times;
}

/** The time trial bikes the field is drawn on, by rider number. Leave this list alone when bikes are added: another length would change every result. */
const FIELD_BIKES = ["speed-concept", "shiv-tt", "tt2", "bolide-f", "p5", "speedmax-tt"];
/** Times for everybody in the field except the player, on the same sort of bike the player chose. */
export async function fieldTimes(course: Course, env: Env, teams: Team[], player: RiderState, pro: boolean, checks: Check[], progress: (part: number) => void, cornerBraking: boolean): Promise<Splits[]> {
  const tt = player.bike.kind === "tt", all = teams.flatMap((t) => t.riders.filter((q) => q.r !== player).map((q) => ({ q, team: t.name }))), out: Splits[] = [];
  for (const { q, team } of all) {
    const r = makeRider(q.r.id, q.r.name, { massKg: q.r.massKg, heightM: q.r.heightM, aero: q.r.aero, ttKit: player.ttKit }, tt ? FIELD_BIKES[q.r.id % FIELD_BIKES.length] : q.r.bike.id, pro ? "pro" : "amateur", q.energy.cp);
    out.push({ id: q.r.id, name: q.r.name, team, times: soloTimes(course, env, r, q.energy.cp, q.energy.wPrime0, checks, cornerBraking) });
    if (out.length % 4 === 0) { progress(out.length / all.length); await new Promise((f) => setTimeout(f)); }
  }
  return out;
}

const KEY = "totb-best-times";
const bests = (): Record<string, number[]> => { try { return JSON.parse(store.get(KEY) ?? "{}"); } catch { return {}; } };
export const bestTimes = (course: string, laps: number): number[] | null => bests()[`${course}/${laps}`] ?? null;
/** Keeps the splits if this was the player's fastest ride here. */
export function keepBest(course: string, laps: number, times: number[]) { const all = bests(), k = `${course}/${laps}`; if (all[k] && all[k].at(-1)! <= times.at(-1)!) return false; all[k] = times; store.set(KEY, JSON.stringify(all)); return true; }
