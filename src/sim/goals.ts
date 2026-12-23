import { look } from "./scouting";
import { choosePrizes, prizeOdds, type Prize } from "./prizes";
import { climbing, engine, goodOdds, mates, sprintOdds, sprintScore, type Overall, type Racer, type Role, type Team } from "./field";

/** What a team wants from a stage race: the overall, stage wins, or some of each. A jersey can come on top, but nobody chases more than two things: see `settle`. */
export type Aim = "gc" | "stages" | "both" | "free";
export const AIM_NAME: Record<Aim, string> = { gc: "The overall", stages: "Stage wins", both: "The overall and sprints", free: "Stage wins, one rider free for the overall" };
/** Decided before the first stage. `gc` and `fast` are the riders for the overall and for the sprints. */
export interface Goal { aim: Aim; suggested: Aim; gc: number; fast: number; /** Jersey the team is after. Missing in races saved before teams had one. */ prize?: Prize | null; suggestedPrize?: Prize | null; /** The teammate for each jersey. */ hunters?: Record<Prize, number> }
/** Two goals at most. A team here for the overall can add the sprints or a jersey, not both. */
export function settle(g: Goal, ours: boolean): Goal { return (g.aim !== "both" && g.aim !== "free") || !g.prize ? g : ours ? { ...g, aim: g.aim === "both" ? "gc" : "stages" } : { ...g, prize: null }; }
/** What a director knows about a stage from the race book. */
export interface Day { title: string; kind: "trial" | "hills" | "flat"; km: number; /** How many sprints and climbs on the way carry points. */ sprints: number; climbs: number }
/** Metres climbed per kilometre that make a course one for climbers. */
export const HILLY = 9;

/** Seconds a rider gains per kilometre in the hills for each 1% more threshold per kilo than the average. Simulated Brooksville races gave 0.04 at pro level to 0.13 in Cat 4. */
export const HILL_GAIN = 0.1;
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
/** Seconds each rider can expect to take from an average rival over these stages. Flat stages mostly finish together. */
export function outlook(field: Racer[], days: Day[]): Map<number, number> {
  const power = mean(field.map(engine)), light = mean(field.map(climbing)), sum = (kind: Day["kind"]) => days.filter((d) => d.kind === kind).reduce((a, d) => a + d.km, 0), trial = sum("trial"), hills = sum("hills");
  // Against the clock, speed goes with about the cube root of power.
  return new Map(field.map((q) => [q.r.id, ((trial * 1000) / 11.5) * (engine(q) / power - 1) / 3 + hills * HILL_GAIN * 100 * (climbing(q) / light - 1)]));
}

/** What each goal is worth if it comes off, with the overall at 100. In the UCI rankings for the biggest races the overall pays about six times a stage or a jersey. A jersey counts for more here, to keep the race for it alive. */
const REWARD = { gc: 100, stage: 16, points: 30, climb: 30, /** Another day in yellow. */ yellow: 10 };
/** A second goal has to be worth this share of the first. */
const SECOND = 0.45;
/** Share of flat stages that end in a bunch sprint. */
const BUNCH = 0.6;
/** How far off the forecast can be, in seconds: a little on the day, and more for every stage still to come. */
const DOUBT = [8, 2];
export interface Value { gc: number; stages: number; points: number; climb: number }
/** What each team can expect from each goal over these stages: the chance that it comes off, times the reward. */
export function values(teams: Team[], days: Day[], o: Overall | null, role: Role): Value[] {
  const field = teams.flatMap((t) => t.riders), end = projection(field, days, o), doubt = DOUBT[0] + DOUBT[1] * days.length, likely = (id: number) => Math.exp(-end.get(id)! / doubt), best = teams.map((t) => Math.max(...t.riders.map((q) => likely(q.r.id)))), all = best.reduce((a, b) => a + b, 0), decisive = days.some((d) => d.kind !== "flat");
  const ours = teams.map((t) => mates(t, role)), share = (f: (q: Racer) => number) => { const best = ours.map((r) => Math.max(...r.map(f))), top = Math.max(...best), w = best.map((b) => Math.exp(14 * (b / top - 1))), sum = w.reduce((a, b) => a + b, 0); return w.map((x) => x / sum); };
  // Riders with a real chance overall leave the climbs jersey to others.
  const likelyTop = new Set([...field].sort((a, b) => end.get(a.r.id)! - end.get(b.r.id)!).slice(0, 4).map((q) => q.r.id));
  const fast = share(sprintScore), strong = share(engine), light = share(climbing), jersey = { points: prizeOdds(teams, "points", days, role, o), climb: prizeOdds(teams, "climb", days, role, o, likelyTop) };
  return teams.map((t, i) => ({
    // With no hills or time trials to come, bonus seconds decide it, and only a sprinter who wins more than once gets enough of them.
    gc: REWARD.gc * (decisive ? best[i] / all : fast[i] ** 2 / fast.reduce((a, x) => a + x * x, 0)) + (t.riders.some((q) => o?.leader === q.r.id) ? REWARD.yellow : 0),
    stages: REWARD.stage * days.reduce((a, d) => a + (d.kind === "hills" ? light[i] : d.kind === "trial" ? strong[i] : BUNCH * fast[i] + (1 - BUNCH) * strong[i]), 0),
    points: REWARD.points * jersey.points[i], climb: REWARD.climb * jersey.climb[i],
  }));
}

/** Every team's goal for the race: whatever its riders can expect most from in the stages to come, and a second goal if that is worth it too. The riders named are the best for the job, whatever role the player has that day. */
export function chooseGoals(teams: Team[], days: Day[], role: Role): Goal[] {
  const sees = teams.map((_, i) => look(teams, i)), decisive = days.some((d) => d.kind !== "flat"), sprints = days.some((d) => d.kind === "flat");
  const picks = teams.map((t, i) => {
    const worth = outlook(sees[i].flatMap((q) => q.riders), days), chance = (q: Racer) => worth.get(q.r.id)!, crew = t.riders.filter((q) => q.r.id !== 0), top = (f: (q: Racer) => number) => [...(crew.length ? crew : t.riders)].sort((a, b) => f(b) - f(a))[0], you = t.riders.find((q) => q.r.id === 0), quick = top(sprintScore), fast = you && role === "sprinter" ? you : quick, able = decisive ? top(chance) : quick;
    // With no hills or time trials, the overall comes down to bonus seconds in the sprints.
    return { quick, able, gc: you && role === "leader" ? you : decisive ? able : fast, odds: sprintOdds(t, sees[i], crew.length && fast !== you ? crew : t.riders) };
  });
  const goals = picks.map((p, i): Goal & { hunt: boolean } => {
    const v = values(sees[i], days, null, role)[i], jersey = Math.max(v.points, v.climb), sprint = sprints && p.odds > goodOdds(0.12, teams), many = days.length > 1;
    // The best of the three, and the next one if it is worth the trouble.
    const [a, b] = ([["gc", v.gc], ["stages", v.stages], ["jersey", jersey]] as const).slice().sort((x, y) => y[1] - x[1]), two = b[1] > a[1] * SECOND ? b[0] : null;
    const aim: Aim = !many ? "stages" : a[0] === "gc" ? (two === "stages" && sprint ? "both" : "gc") : a[0] === "stages" && two === "gc" ? (teams[i].riders.length > 2 ? "free" : "stages") : two === "gc" ? "gc" : "stages";
    return { aim, suggested: aim, gc: p.able.r.id, fast: p.quick.r.id, hunt: a[0] === "jersey" || two === "jersey" };
  }), prizes = choosePrizes(teams, sees, goals, days, role);
  return goals.map(({ hunt: _, ...g }, i) => settle({ ...g, suggested: prizes[i].prize && g.aim === "free" ? "stages" : g.suggested, prize: prizes[i].prize, suggestedPrize: prizes[i].prize, hunters: prizes[i].hunters }, true));
}

/** Seconds behind the likely winner at the end of the race, if every rider does what their legs suggest from here. */
export function projection(field: Racer[], days: Day[], o: Overall | null): Map<number, number> {
  const worth = outlook(field, days), end = field.map((q): [number, number] => [q.r.id, (o ? o.gaps.get(q.r.id) ?? 1e9 : 0) - worth.get(q.r.id)!]), best = Math.min(...end.map(([, s]) => s));
  return new Map(end.map(([id, s]) => [id, s - best]));
}
