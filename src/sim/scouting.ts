import { climbing, createRacer, engine, sprintScore, type Racer, type Team } from "./field";
import { HILL_GAIN, type Day } from "./goals";
import { LEVELS, type Level } from "./levels";
import { normal, rng, type Specialty } from "./profiles";

/**
 * What a director knows. They have their own riders' numbers. Of the others they know the type of rider and the spread
 * that riders at this level come from, so they can tell roughly where their own stand. The rest they learn from results.
 */
export interface Scout { level: Level; seed: number; /** How well this director judges riders, 0 to 1. */ eye: number; /** Stages so far. */ watched: Watched[] }
/** A finished stage: what kind it was, and everybody's time and place. */
export interface Watched { day: Day; rows: { id: number; time: number; place: number }[] }
export interface Seen { engine: number; sprint: number; climb: number }
type Trait = keyof Seen;

const TRAITS: Trait[] = ["engine", "sprint", "climb"], TYPES: Specialty[] = ["gc", "sprinter", "climber", "rouleur", "puncheur", "tt"], score: Record<Trait, (q: Racer) => number> = { engine: (q) => engine(q), sprint: (q) => sprintScore(q), climb: (q) => climbing(q) };
/** How far one result can be off as a sign of what a rider can do, as a share of their strength: form, tactics and luck. Estimates. */
const NOISE = { trial: 0.03, hills: 0.05, sprint: 0.05 };

/** Better directors work at higher levels, but they vary everywhere. */
export function scoutFor(level: Level, seed: number, team: number, watched: Watched[] = []): Scout { const R = rng(seed * 13 + team * 101 + 7); return { level, seed: seed * 17 + team * 997, eye: Math.max(0.1, Math.min(1, 0.35 + LEVELS.indexOf(level) * 0.09 + normal(R) * 0.18)), watched }; }

interface Spread { mean: number; sd: number }
type Spreads = Record<Trait, Spread & { type: Record<Specialty, Spread> }>;
const known = new Map<Level, Spreads>();
const of = (list: number[]): Spread => { const mean = list.reduce((a, b) => a + b, 0) / list.length; return { mean, sd: Math.sqrt(list.reduce((a, b) => a + (b - mean) ** 2, 0) / list.length) }; };
/** The spread of riders at a level, in logs, from a few hundred drawn the same way as the race's own. */
export function spreads(level: Level): Spreads {
  let s = known.get(level); if (s) return s;
  const R = rng(4242), drawn = TYPES.map((type) => Array.from({ length: 60 }, (_, i) => createRacer(R, level, type, normal(R) * 0.35, i + 1, "", 0)));
  s = Object.fromEntries(TRAITS.map((t) => { const each = drawn.map((l) => l.map((q) => Math.log(score[t](q)))); return [t, { ...of(each.flat()), type: Object.fromEntries(TYPES.map((k, i) => [k, of(each[i])])) }]; })) as Spreads;
  known.set(level, s); return s;
}

/** Roughly how far above or below the average a place is, in standard deviations. */
const fromPlace = (place: number, n: number) => { const p = Math.min(0.99, Math.max(0.01, 1 - (place - 0.5) / n)); return Math.log(p / (1 - p)) / 1.7; };
/** What a stage says about each rider: one trait, in logs. */
function lessons(w: Watched, s: Spreads): { trait: Trait; noise: number; says: Map<number, number> } {
  const times = w.rows.map((r) => r.time).sort((a, b) => a - b), mid = times[times.length >> 1], n = w.rows.length, cap = (x: number) => Math.max(-0.2, Math.min(0.2, x));
  // Against the clock, time goes with about the cube root of power.
  if (w.day.kind === "trial") return { trait: "engine", noise: NOISE.trial, says: new Map(w.rows.map((r) => [r.id, s.engine.mean + cap(3 * Math.log(mid / r.time))])) };
  if (w.day.kind === "hills") return { trait: "climb", noise: NOISE.hills, says: new Map(w.rows.map((r) => [r.id, s.climb.mean + cap((mid - r.time) / (HILL_GAIN * 100 * w.day.km))])) };
  // Only the front of a flat finish says who can sprint. The others may have been working or not trying.
  return { trait: "sprint", noise: NOISE.sprint, says: new Map(w.rows.filter((r) => r.place <= n / 3).map((r) => [r.id, s.sprint.mean + s.sprint.sd * fromPlace(r.place, n)])) };
}

/** The field through one director's eyes: their own team as it is, and everybody else as they judge them. */
export function look(teams: Team[], i: number): Team[] {
  const own = teams[i].scout; if (!own) return teams;
  const s = spreads(own.level), taught = own.watched.map((w) => lessons(w, s)), blur = 2.2 - 1.2 * own.eye, off = rng(own.seed), lean = Object.fromEntries(TRAITS.map((t) => [t, normal(off) * 0.03 * (1 - own.eye)])) as unknown as Seen;
  const judge = (q: Racer): Seen => {
    const R = rng(own.seed + q.r.id * 7919);
    return Object.fromEntries(TRAITS.map((t) => {
      // Start from the type of rider and weigh in each result. What is still unknown is filled in with a hunch, which counts for less as results come in.
      const from = s[t].type[q.specialty]; let sum = from.mean / from.sd ** 2, sure = 1 / from.sd ** 2; for (const l of taught) { const x = l.trait === t ? l.says.get(q.r.id) : undefined; if (x !== undefined) { const w = 1 / (l.noise * blur) ** 2; sum += x * w; sure += w; } }
      return [t, Math.exp(sum / sure + (normal(R) + lean[t] / from.sd) / Math.sqrt(sure))];
    })) as unknown as Seen;
  };
  return teams.map((t, k) => (k === i ? t : { ...t, riders: t.riders.map((q) => ({ ...q, seen: judge(q) })) }));
}
