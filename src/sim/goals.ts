import { choosePrizes, type Prize } from "./prizes";
import { climbing, engine, goodOdds, sprintOdds, sprintScore, type Overall, type Racer, type Role, type Team } from "./field";

/** What a team wants from a stage race: the overall, stage wins, or some of each. */
export type Aim = "gc" | "stages" | "both";
export const AIM_NAME: Record<Aim, string> = { gc: "The overall", stages: "Stage wins", both: "The overall and sprints" };
/** Decided before the first stage. `gc` and `fast` are the riders for the overall and for the sprints. */
export interface Goal { aim: Aim; suggested: Aim; gc: number; fast: number; /** Jersey the team is after. Missing in races saved before teams had one. */ prize?: Prize | null; suggestedPrize?: Prize | null; /** The teammate for each jersey. */ hunters?: Record<Prize, number> }
/** What a director knows about a stage from the race book. */
export interface Day { title: string; kind: "trial" | "hills" | "flat"; km: number; /** How many sprints and climbs on the way carry points. */ sprints: number; climbs: number }
/** Metres climbed per kilometre that make a course one for climbers. */
export const HILLY = 9;

/** Seconds a rider gains per kilometre in the hills for each 1% more threshold per kilo than the average. Simulated Brooksville races gave 0.04 at pro level to 0.13 in Cat 4. */
const HILL_GAIN = 0.1;
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
/** Seconds each rider can expect to take from an average rival over these stages. Flat stages mostly finish together. */
export function outlook(field: Racer[], days: Day[]): Map<number, number> {
  const power = mean(field.map(engine)), light = mean(field.map(climbing)), sum = (kind: Day["kind"]) => days.filter((d) => d.kind === kind).reduce((a, d) => a + d.km, 0), trial = sum("trial"), hills = sum("hills");
  // Against the clock, speed goes with about the cube root of power.
  return new Map(field.map((q) => [q.r.id, ((trial * 1000) / 11.5) * (engine(q) / power - 1) / 3 + hills * HILL_GAIN * 100 * (climbing(q) / light - 1)]));
}

/** Every team's goal for the race, from its riders and the stages to come. The riders named are the best for the job, whatever role the player has that day. */
export function chooseGoals(teams: Team[], days: Day[], role: Role): Goal[] {
  const field = teams.flatMap((t) => t.riders), worth = outlook(field, days), chance = (q: Racer) => worth.get(q.r.id)!, decisive = days.some((d) => d.kind !== "flat"), sprints = days.some((d) => d.kind === "flat");
  const picks = teams.map((t) => {
    const crew = t.riders.filter((q) => q.r.id !== 0), top = (f: (q: Racer) => number) => [...(crew.length ? crew : t.riders)].sort((a, b) => f(b) - f(a))[0], you = t.riders.find((q) => q.r.id === 0), quick = top(sprintScore), fast = you && role === "sprinter" ? you : quick, able = decisive ? top(chance) : quick;
    // With no hills or time trials, the overall comes down to bonus seconds in the sprints.
    return { quick, able, gc: you && role === "leader" ? you : decisive ? able : fast, odds: sprintOdds(t, teams) };
  });
  const goals = picks.map((p) => {
    const better = decisive ? picks.filter((q) => chance(q.gc) > chance(p.gc)).length : picks.filter((q) => q.odds > p.odds).length, overall = days.length > 1 && better < Math.max(2, teams.length / 2), sprint = sprints && p.odds > goodOdds(0.12, teams);
    const aim: Aim = overall ? (sprint ? "both" : "gc") : "stages"; return { aim, suggested: aim, gc: p.able.r.id, fast: p.quick.r.id };
  }), prizes = choosePrizes(teams, goals, days, role);
  return goals.map((g, i) => ({ ...g, prize: prizes[i].prize, suggestedPrize: prizes[i].prize, hunters: prizes[i].hunters }));
}

/** Seconds behind the likely winner at the end of the race, if every rider does what their legs suggest from here. */
export function projection(field: Racer[], days: Day[], o: Overall | null): Map<number, number> {
  const worth = outlook(field, days), end = field.map((q): [number, number] => [q.r.id, (o ? o.gaps.get(q.r.id) ?? 1e9 : 0) - worth.get(q.r.id)!]), best = Math.min(...end.map(([, s]) => s));
  return new Map(end.map(([id, s]) => [id, s - best]));
}
