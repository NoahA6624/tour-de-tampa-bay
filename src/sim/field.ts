import type { Course } from "./course";
import { Energy } from "./energy";
import { ABILITY, type Level } from "./levels";
import { makeRider, type RiderState } from "./ride";
import { TEAM_KITS } from "../world/kits";
import { aeroMultiplier, normal, rng, type Specialty } from "./profiles";

export type Plan = "sprint" | "break" | "late" | "climb";
export const PLAN_NAME: Record<Plan, string> = { sprint: "Keep it together for a sprint", break: "Get someone in the break", late: "Attack in turns, then send one late", climb: "Pace the climbs hard" };
export type Role = "leader" | "sprinter" | "attacker" | "helper";
export const ROLE_NAME: Record<Role, string> = { leader: "Team leader", sprinter: "Sprinter", attacker: "Breakaway rider", helper: "Domestique" };
export const SPECIALTY_NAME: Record<Specialty, string> = { gc: "All-round leader", sprinter: "Sprinter", climber: "Climber", rouleur: "Rouleur", puncheur: "Puncheur", tt: "Time triallist" };

export interface Racer { r: RiderState; team: number; specialty: Specialty; energy: Energy }
export interface Team { name: string; kit: string; riders: Racer[]; plan: Plan; suggested: Plan; why: string; /** Who the team rides for today. */ leader: Racer; /** Best placed in the overall standings: kept out of the wind and out of early moves. */ guard?: Racer | null }

export const TEAMS: [string, string][] = TEAM_KITS.map((k) => [k.name, k.id]);
/** Give every team its colors: the player's own first, Lakewood always, then a draw from the rest. */
export function dress(teams: Team[], kit: string, seed: number) {
  const R = rng(seed + 77), mine = TEAMS.find((t) => t[1] === kit) ?? TEAMS[0], rest = TEAMS.filter((t) => t !== mine); for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  const home = rest.findIndex((t) => t[1] === "lakewood"); if (home > 0) rest.unshift(...rest.splice(home, 1));
  [mine, ...rest].slice(0, teams.length).forEach(([name, id], i) => Object.assign(teams[i], { name, kit: id }));
}
const NAMES = "M. Castellano,J. Whitcomb,R. Okafor,D. Lindqvist,T. Alvarez,S. Bakker,L. Moreau,K. Tanaka,P. Hughes,A. Ferrante,C. Delgado,B. Novak,E. Sorensen,G. Pruitt,H. Mbeki,I. Kowalski,N. Abara,O. Reyes,F. Lindgren,V. Costa,W. Tran,Z. Haddad,J. Burke,M. Oyelaran,T. Vasquez,R. Keller,D. Amato,S. Petrov,L. Nguyen,K. Doyle,P. Marchetti,A. Boateng,C. Rourke,B. Eklund,E. Santos,G. Walsh,H. Ito,N. Farrow,O. Lund,F. Beck".split(",");
const BIKES: Record<Specialty, string[]> = { gc: ["tarmac-sl8", "madone-g8"], sprinter: ["foil-rc", "s5", "aeroad-cfr"], climber: ["emonda-slr", "addict-rc"], rouleur: ["s5", "foil-rc", "madone-g8"], puncheur: ["tarmac-sl8", "aeroad-cfr"], tt: ["foil-rc", "s5"] };
/** How each type differs from the field: 5 s, 1 min and threshold in standard deviations, then weight in kilos. */
const SHAPE: Record<Specialty, [number, number, number, number]> = { sprinter: [1.7, 0.6, -0.7, 5], puncheur: [0.5, 1.1, 0.1, -2], rouleur: [0, 0.1, 0.4, 4], tt: [-0.4, -0.2, 0.8, 2], climber: [-1, 0, 0.8, -9], gc: [-0.3, 0.3, 1.1, -4] };
const SQUADS: Specialty[][] = [["sprinter", "rouleur", "rouleur", "puncheur", "tt"], ["gc", "rouleur", "climber", "puncheur", "rouleur"], ["puncheur", "tt", "rouleur", "puncheur", "sprinter"], ["sprinter", "rouleur", "tt", "rouleur", "rouleur"], ["gc", "climber", "puncheur", "rouleur", "tt"]];

export function racerFrom(r: RiderState, team: number, specialty: Specialty, level: Level, p5s: number, p1m: number, cp: number): Racer {
  // The 5 s figure is an average over a fading effort, so the very first pedal strokes are a little higher.
  return { r, team, specialty, energy: new Energy(cp, Math.max(8000, (p1m - cp) * 60 * 1.05), cp + (p5s - cp) * 1.12, r.massKg, ABILITY[level]) };
}

/** The player as the directors see them, from their threshold and the level's averages. */
export function playerRacer(player: RiderState, role: Role, level: Level): Racer {
  const A = ABILITY[level], fitness = player.ftp, kg = player.massKg;
  return racerFrom(player, 0, role === "sprinter" ? "sprinter" : role === "leader" ? "gc" : "rouleur", level, Math.max(fitness * 3, A.p5s * kg * (role === "sprinter" ? 1.05 : 0.95)), Math.max(fitness * 1.7, fitness + (A.p1m - A.cp) * kg), fitness);
}

/** Forty riders, five to a team, spread around the level's averages. The player takes a place in the first team. */
export function buildField(player: RiderState, playerRole: Role, level: Level, course: Course, seed: number, teamCount = 8, perTeam = 5): Team[] {
  const R = rng(seed), A = ABILITY[level], names = [...NAMES]; for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
  let id = 1;
  const teams = TEAMS.slice(0, teamCount).map(([name, kit], t) => {
    const strength = normal(R) * 0.35, squad = SQUADS[Math.floor(R() * SQUADS.length)];
    const riders = squad.slice(0, perTeam).map((specialty, i) => {
      if (t === 0 && i === (playerRole === "helper" ? 1 : 0)) {
        return playerRacer(player, playerRole, level);
      }
      const S = SHAPE[specialty], form = normal(R) * 0.55 + strength, mass = Math.max(54, 73 + S[3] + normal(R) * 4.5), cpZ = S[2] + form + normal(R) * 0.6;
      const cp = A.cp * (1 + 0.052 * cpZ) * mass, p1m = A.p1m * (1 + 0.05 * (S[1] + form + normal(R) * 0.6)) * mass, p5s = A.p5s * (1 + 0.055 * (S[0] + form * 0.7 + normal(R) * 0.6)) * mass, bikes = BIKES[specialty];
      const r = makeRider(id, names[id - 1] ?? `Rider ${id}`, { massKg: mass, heightM: 1.79 + (mass - 73) * 0.006 + normal(R) * 0.035, aero: aeroMultiplier(specialty, cpZ, R) }, bikes[Math.floor(R() * bikes.length)], level === "pro" || level === "cat1" ? "pro" : "amateur", cp); id++;
      return racerFrom(r, t, specialty, level, p5s, Math.max(p1m, cp * 1.35), cp);
    });
    return { name, kit, riders, plan: "sprint", suggested: "sprint", why: "", leader: riders[0] } as Team;
  });
  planAll(teams, course, playerRole);
  return teams;
}

const sprintScore = (q: Racer) => q.energy.peak / Math.sqrt(q.r.baseCda * 1000);
const engine = (q: Racer) => q.energy.cp0 / Math.sqrt(q.r.baseCda * 1000);
/** Chance of winning a bunch sprint, as a softmax over every team's fastest rider. */
export function sprintOdds(team: Team, teams: Team[]) { const best = teams.map((t) => Math.max(...t.riders.map(sprintScore))), top = Math.max(...best), w = best.map((b) => Math.exp(((b - top) / top) * 14)); return w[teams.indexOf(team)] / w.reduce((a, b) => a + b, 0); }

const climbing = (q: Racer) => q.energy.cp0 / q.r.massKg;
/** Metres climbed per kilometre. */
function hilliness(course: Course) { let up = 0; for (let i = 1; i < course.n; i++) up += Math.max(0, course.d.y[i] - course.d.y[i - 1]); return up / (course.length / 1000); }

/** The overall standings at the start of a stage. One-day races have none. */
export interface Overall { /** Rider in yellow. */ leader: number; /** Seconds behind yellow, by rider, best placed first. */ gaps: Map<number, number>; /** Stages still to come after this one. */ left: number }
/** A gap that could still be closed: less as the race runs out of stages. Our estimate. */
export const reach = (o: Overall) => 40 + 30 * o.left;
export function bestPlaced(team: Team, o: Overall) { const racer = [...team.riders].sort((a, b) => (o.gaps.get(a.r.id) ?? 1e9) - (o.gaps.get(b.r.id) ?? 1e9) || +(b.r.id === o.leader) - +(a.r.id === o.leader))[0]; return { racer, gap: o.gaps.get(racer.r.id) ?? 1e9 }; }

/** Every director's plan for the day. */
export function planAll(teams: Team[], course: Course, role: Role, overall: Overall | null = null) {
  const plans = teams.map((t) => (overall ? forTheTour(t, teams, course, role, overall) : { ...forTheDay(t, teams, course, role), guard: null }));
  teams.forEach((t, i) => Object.assign(t, plans[i], { plan: plans[i].suggested }));
}

type Day = Pick<Team, "suggested" | "why" | "leader">;
/** Race to win today, for the rider the course suits best. */
function forTheDay(team: Team, teams: Team[], course: Course, role: Role): Day {
  const by = (f: (q: Racer) => number) => [...team.riders].sort((a, b) => f(b) - f(a))[0], best = (t: Team, f: (q: Racer) => number) => Math.max(...t.riders.map(f)), fast = by(sprintScore), strong = by(engine), odds = sprintOdds(team, teams);
  const you = team.riders.find((q) => q.r.id === 0), named = (q: Racer) => (q === you ? "You are" : `${q.r.name} is`);
  if (hilliness(course) > 9 && role !== "sprinter" && role !== "attacker" || hilliness(course) > 9 && !you) {
    const goat = you && role === "leader" ? you : by(climbing), rank = teams.filter((t) => best(t, climbing) > climbing(goat)).length;
    if (rank < 4) return { suggested: "climb", leader: goat, why: `${named(goat)} one of the best climbers here.` };
    // Heavy sprinters seldom see the finish of a hilly race with the bunch, so the others gamble on a move.
    return { suggested: "break", leader: goat, why: `${goat === you ? "You climb" : `${goat.r.name} climbs`} well, but others climb better. Get up the road before the hills decide it.` };
  }
  if (you && role === "leader") return { suggested: odds > 0.18 ? "sprint" : "late", leader: you, why: odds > 0.18 ? "We can win a sprint, so keep you fresh for it." : "Others are faster in a sprint. Go before it comes to that." };
  if (you && role === "attacker") return { suggested: "break", leader: you, why: "You are here to get up the road." };
  if (odds > 0.15 || (you && role === "sprinter")) return { suggested: "sprint", leader: you && role === "sprinter" ? you : fast, why: `${you && role === "sprinter" ? "You are" : `${fast.r.name} is`} fast enough to win a bunch sprint.` };
  const rank = [...teams].sort((a, b) => best(b, engine) - best(a, engine)).indexOf(team);
  return rank < 3 ? { suggested: "late", leader: strong, why: `Other teams have faster sprinters, but ${strong.r.name} can hold off the bunch over the last few miles.` } : { suggested: "break", leader: strong, why: "Other teams have faster sprinters, so a bunch finish is a losing bet." };
}

/** Race to the standings: defend yellow, attack it if it is close enough, and otherwise go for the stage. */
function forTheTour(team: Team, teams: Team[], course: Course, role: Role, o: Overall): Day & Pick<Team, "guard"> {
  const day = forTheDay(team, teams, course, role), { racer: man, gap } = bestPlaced(team, o), you = man.r.id === 0, name = man.r.name, hilly = hilliness(course) > 9;
  const climbs = hilly && teams.flatMap((t) => t.riders).filter((q) => climbing(q) > climbing(man)).length < 10, say = (s: number) => (s < 60 ? `${Math.round(s)} seconds` : `${Math.floor(s / 60)}:${`${Math.floor(s % 60)}`.padStart(2, "0")}`);
  // The player's own choice of role stands: the team rides for them, and looks after its best-placed rider too.
  const chosen = team.riders.some((q) => q.r.id === 0) && role !== "helper";
  if (man.r.id === o.leader) {
    const next = Math.min(...[...o.gaps].filter(([id]) => id !== o.leader).map(([, g]) => g)), both = day.suggested === "sprint" && day.leader !== man;
    return { suggested: climbs ? "climb" : "sprint", leader: chosen || (both && !climbs) ? day.leader : man, guard: man, why: `${you ? "You lead" : `${name} leads`} overall${next < 1 ? " on a tie-break" : ` by ${say(next)}`}. Control the race and only chase riders who are close on time.${both && !climbs ? ` ${day.leader.r.id === 0 ? "You go" : `${day.leader.r.name} goes`} for the sprint.` : ""}` };
  }
  if (gap > reach(o)) return { ...day, guard: null, why: `Our best rider is ${say(gap)} down overall, so today is about winning the stage. ${day.why}` };
  const start = `${you ? "You are" : `${name} is`} ${gap < 1 ? "level on time with" : `${say(gap)} off`} yellow.`;
  if (chosen) return { ...day, guard: man, why: `${start} ${day.why}` };
  if (climbs) return { suggested: "climb", leader: man, guard: man, why: `${start} Make the climbs hard and take time there.` };
  if (day.suggested === "sprint") return { ...day, guard: man, why: `${start} Keep ${you ? "yourself" : "them"} safe near the front, and ride for the sprint.` };
  // Only the first few overall, within touching distance, gamble the day on it. The others race their own race and stay out of trouble.
  if (gap > reach(o) / 2 || [...o.gaps.keys()].indexOf(man.r.id) > 4) return { ...day, guard: man, why: `${start} ${day.why}` };
  return { suggested: "late", leader: man, guard: man, why: `${start} Wear them down, then send ${you ? "you" : name.split(" ").at(-1)} late.` };
}
