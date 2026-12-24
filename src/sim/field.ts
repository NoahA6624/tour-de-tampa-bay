import type { Course } from "./course";
import { Energy } from "./energy";
import { ABILITY, type Level } from "./levels";
import { makeRider, type RiderState } from "./ride";
import { HILLY, projection, type Day, type Goal, values, type Value } from "./goals";
import { TEAM_KITS } from "../world/kits";
import { look, scoutFor, type Scout, type Seen } from "./scouting";
import { planHunts, type Hunt } from "./prizes";
import { aeroMultiplier, gamma, lognormal, normal, rng, type Specialty } from "./profiles";

export type Plan = "sprint" | "break" | "late" | "climb" | "save";
export const PLAN_NAME: Record<Plan, string> = { sprint: "Keep it together for a sprint", break: "Get someone in the break", late: "Attack in turns, then send one late", climb: "Pace the climbs hard", save: "Stay safe and save legs" };
/** Plans for a one-day race: there is nothing to save legs for. */
export const DAY_PLANS: Plan[] = ["sprint", "break", "late", "climb"];
export type Role = "leader" | "sprinter" | "attacker" | "helper";
export const ROLE_NAME: Record<Role, string> = { leader: "Team leader", sprinter: "Sprinter", attacker: "Breakaway rider", helper: "Domestique" };
export const SPECIALTY_NAME: Record<Specialty, string> = { gc: "All-round leader", sprinter: "Sprinter", climber: "Climber", rouleur: "Rouleur", puncheur: "Puncheur", tt: "Time triallist" };

export interface Racer { r: RiderState; team: number; specialty: Specialty; energy: Energy; /** Another team's judgement of this rider. Never the real numbers. */ seen?: Seen }
export interface Team { /** What the director knows about the others. Without it they know everything. */ scout?: Scout; name: string; kit: string; riders: Racer[]; plan: Plan; suggested: Plan; why: string; /** Who the team rides for today. */ leader: Racer; /** The director's own choice of leader, kept when the player changes the plan. */ first?: Racer; /** Best placed in the overall standings: kept out of the wind and out of early moves. */ guard?: Racer | null; /** Stage races: what the team is here for. */ goal?: Goal; /** The guard wears yellow, and the team defends it. */ yellow?: boolean; /** The guard races for the overall alone: the others have something better to ride for. */ free?: boolean; /** Riding for two people today, so one helper stays with the rider for the overall. */ split?: boolean; /** Stage races: today's rider for the green or polka dot jersey. */ hunt?: Hunt | null }

export const TEAMS: [string, string][] = TEAM_KITS.map((k) => [k.name, k.id]);
/** Give every team its colors: the player's own first, Lakewood always, then a draw from the rest. */
export function dress(teams: Team[], kit: string, seed: number) {
  const R = rng(seed + 77), mine = TEAMS.find((t) => t[1] === kit) ?? TEAMS[0], rest = TEAMS.filter((t) => t !== mine); for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  const home = rest.findIndex((t) => t[1] === "lakewood"); if (home > 0) rest.unshift(...rest.splice(home, 1));
  [mine, ...rest].slice(0, teams.length).forEach(([name, id], i) => Object.assign(teams[i], { name, kit: id }));
}
const NAMES = "M. Castellano,J. Whitcomb,R. Okafor,D. Lindqvist,T. Alvarez,S. Bakker,L. Moreau,K. Tanaka,P. Hughes,A. Ferrante,C. Delgado,B. Novak,E. Sorensen,G. Pruitt,H. Mbeki,I. Kowalski,N. Abara,O. Reyes,F. Lindgren,V. Costa,W. Tran,Z. Haddad,J. Burke,M. Oyelaran,T. Vasquez,R. Keller,D. Amato,S. Petrov,L. Nguyen,K. Doyle,P. Marchetti,A. Boateng,C. Rourke,B. Eklund,E. Santos,G. Walsh,H. Ito,N. Farrow,O. Lund,F. Beck".split(",");
/** Called up only when a field has more than forty riders, so the names in a normal field never change. */
const RESERVES = "J. Mercer,S. Adeyemi,P. Nowicki,C. Barreto,D. Hollis,R. Vance,M. Ishikawa,T. Garnier,A. Solberg,L. Carmody,K. Osei,B. Radford,E. Castile,G. Ashworth,H. Zielinski,N. Prescott,O. Villanueva,F. Rahimi,V. Tanner,W. Ostrowski,Z. Malik,J. Pereira,M. Stroud,T. Engel,R. Cardenas,D. Whitlock,S. Halloran,L. Baptiste,K. Vesely,P. Lockhart,A. Kimura,C. Thorne,B. Quintero,E. Haugen,G. Sandoval,H. Bellamy,N. Zamora,O. Fischer,F. Mwangi,V. Leclair".split(",");
const BIKES: Record<Specialty, string[]> = { gc: ["tarmac-sl8", "madone-g8"], sprinter: ["foil-rc", "s5", "aeroad-cfr"], climber: ["emonda-slr", "addict-rc"], rouleur: ["s5", "foil-rc", "madone-g8"], puncheur: ["tarmac-sl8", "aeroad-cfr"], tt: ["foil-rc", "s5"] };
/** How each type differs from the field: 5 s, 1 min and threshold in standard deviations, then weight in kilos. */
const SHAPE: Record<Specialty, [number, number, number, number]> = { sprinter: [1.7, 0.6, -0.7, 5], puncheur: [0.5, 1.1, 0.1, -2], rouleur: [0, 0.1, 0.4, 4], tt: [-0.4, -0.2, 0.8, 2], climber: [-1, 0, 0.8, -9], gc: [-0.3, 0.3, 1.1, -4] };
/** Most important rider first, so a small team is the start of the list and a big one goes to the end. */
const SQUADS: Specialty[][] = [["sprinter", "rouleur", "rouleur", "puncheur", "tt", "rouleur", "climber", "puncheur"], ["gc", "rouleur", "climber", "puncheur", "rouleur", "climber", "tt", "rouleur"], ["puncheur", "tt", "rouleur", "puncheur", "sprinter", "rouleur", "climber", "rouleur"], ["sprinter", "rouleur", "tt", "rouleur", "rouleur", "puncheur", "rouleur", "climber"], ["gc", "climber", "puncheur", "rouleur", "tt", "rouleur", "climber", "sprinter"]];
/** Fewest and most teams, riders in a team, and the most in a race. Above sixty, hard races in the hills break into a dozen groups and leave riders behind who are not spent yet. */
export const FIELD_LIMITS = { teams: [2, 10], riders: [2, 8], most: 60 } as const;
/** The most teams of this size a race has room for. */
export const teamsThatFit = (perTeam: number) => Math.min(FIELD_LIMITS.teams[1], Math.floor(FIELD_LIMITS.most / perTeam));

export function racerFrom(r: RiderState, team: number, specialty: Specialty, level: Level, p5s: number, p1m: number, cp: number): Racer {
  // The 5 s figure is an average over a fading effort, so the very first pedal strokes are a little higher.
  return { r, team, specialty, energy: new Energy(cp, Math.max(8000, (p1m - cp) * 60 * 1.05), cp + (p5s - cp) * 1.12, r.massKg, ABILITY[level]) };
}

/**
 * What the player's director expects of them: their threshold, and the level's averages until their own rides say more.
 * A saved best is only the most the rider has shown so far. A better one than expected always counts. A lower one counts
 * as far as it looks all-out, and takes off a fifth at most: closing a gap is not a sprint. The limits are our estimate.
 */
export function playerPower(player: Pick<RiderState, "ftp" | "massKg" | "best">, role: Role, level: Level) {
  const A = ABILITY[level], kg = player.massKg, saved = (seconds: number, most: number) => { const w = player.best?.[seconds] ?? 0; return w <= most * kg ? w : 0; };
  // More than the best in the world can do is a faulty reading. An old best 20 minutes adds a tenth at most, so the rider's own threshold still counts.
  const s5 = saved(5, 26), m1 = saved(60, 12.5), m5 = saved(300, 8), cp = Math.max(player.ftp, Math.min(1.1 * player.ftp, 0.95 * saved(1200, 7)));
  const judge = (guess: number, shown: number, easy: number, hard: number) => (shown >= guess ? shown : Math.max(0.8 * guess, guess + (shown - guess) * Math.max(0, Math.min(1, (shown / cp - easy) / (hard - easy)))));
  // Five minutes above threshold show how big the reserve has to be at least.
  const reserve = cp + (300 / 63) * Math.max(0, Math.min(0.3 * cp, m5 - cp));
  const p1m = Math.max(judge(Math.max(cp * 1.7, cp + (A.p1m - A.cp) * kg), m1, 1.7, 2.2), reserve);
  return { cp, p1m, p5s: Math.max(judge(Math.max(cp * 3, A.p5s * kg * (role === "sprinter" ? 1.05 : 0.95)), s5, 3, 4.4), p1m) };
}
/** The player as the directors see them. */
export function playerRacer(player: RiderState, role: Role, level: Level): Racer {
  const { p5s, p1m, cp } = playerPower(player, role, level); return racerFrom(player, 0, role === "sprinter" ? "sprinter" : role === "leader" ? "gc" : "rouleur", level, p5s, p1m, cp);
}

/** The field, forty riders unless told otherwise, spread around the level's averages. The player takes a place in the first team. */
export function buildField(player: RiderState, playerRole: Role, level: Level, course: Course, seed: number, teamCount = 8, perTeam = 5): Team[] {
  const R = rng(seed), names = [...NAMES]; for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; } names.push(...RESERVES);
  let id = 1;
  const teams = TEAMS.slice(0, teamCount).map(([name, kit], t) => {
    const strength = normal(R) * 0.35, squad = SQUADS[Math.floor(R() * SQUADS.length)];
    const riders = squad.slice(0, perTeam).map((specialty, i) => {
      if (t === 0 && i === (playerRole === "helper" ? 1 : 0)) {
        return playerRacer(player, playerRole, level);
      }
      const q = createRacer(R, level, specialty, strength, id, names[id - 1] ?? `Rider ${id}`, t); id++; return q;
    });
    return { name, kit, riders, plan: "sprint", suggested: "sprint", why: "", leader: riders[0], scout: scoutFor(level, seed, t) } as Team;
  });
  planAll(teams, course, playerRole);
  return teams;
}
/** Body weight in men is lognormal. The spread is that of 76 WorldTour riders: narrower for climbers. */
const WEIGHT_SPREAD = (s: Specialty) => (s === "climber" ? 0.056 : 0.075);
/** How much the reserve above threshold differs between riders with the same threshold and sprint. Tests of trained cyclists give about 25% for everything together, part of it measurement error. */
const RESERVE_SPREAD = 0.16;
/** One rider of this type, drawn from the level's spread. */
export function createRacer(R: () => number, level: Level, specialty: Specialty, strength: number, id: number, name: string, team: number): Racer {
      const A = ABILITY[level], S = SHAPE[specialty], form = normal(R) * 0.55 + strength, mass = Math.max(52, (73 + S[3]) * lognormal(R, WEIGHT_SPREAD(specialty))), cpZ = S[2] + form + normal(R) * 0.6;
      const cp = A.cp * (1 + 0.052 * cpZ) * mass, p1m = A.p1m * (1 + 0.05 * (S[1] + form + normal(R) * 0.6)) * mass, p5s = A.p5s * (1 + 0.055 * (S[0] + form * 0.7 + normal(R) * 0.6)) * mass, bikes = BIKES[specialty];
      const r = makeRider(id, name, { massKg: mass, heightM: 1.79 + (mass - 73) * 0.006 + normal(R) * 0.035, aero: aeroMultiplier(specialty, cpZ, R) }, bikes[Math.floor(R() * bikes.length)], level === "pro" || level === "cat1" ? "pro" : "amateur", cp);
      return racerFrom(r, team, specialty, level, p5s, cp + Math.max((p1m - cp) * gamma(R, RESERVE_SPREAD), cp * 0.3), cp);
}

export const sprintScore = (q: Racer) => q.seen?.sprint ?? q.energy.peak / Math.sqrt(q.r.baseCda * 1000);
export const engine = (q: Racer) => q.seen?.engine ?? q.energy.cp0 / Math.sqrt(q.r.baseCda * 1000);
/** Chance of winning a bunch sprint, as a softmax over every team's fastest rider. */
export function sprintOdds(team: Team, teams: Team[], /** Who could sprint for the team. */ ours = team.riders) { const best = teams.map((t) => Math.max(...(t === team ? ours : t.riders).map(sprintScore))), top = Math.max(...best), w = best.map((b) => Math.exp(((b - top) / top) * 14)); return w[teams.indexOf(team)] / w.reduce((a, b) => a + b, 0); }

/** A chance in the sprint that is good for eight teams, adjusted to how many race. Better than even is always good. */
export const goodOdds = (odds: number, teams: Team[]) => Math.min(0.5, (odds * 8) / teams.length);

export const climbing = (q: Racer) => q.seen?.climb ?? q.energy.cp0 / q.r.massKg;
/** Metres climbed per kilometre. */
export function hilliness(course: Course) { let up = 0; for (let i = 1; i < course.n; i++) up += Math.max(0, course.d.y[i] - course.d.y[i - 1]); return up / (course.length / 1000); }

/** The overall standings at the start of a stage. One-day races have none. */
export interface Overall { /** Rider in yellow. */ leader: number; /** Seconds behind yellow, by rider, best placed first. */ gaps: Map<number, number>; /** Stages still to come after this one. */ left: number; /** Points so far, by rider. */ points?: Map<number, number>; climb?: Map<number, number> }
/** A gap that could still be closed: less as the race runs out of stages. Our estimate. */
export const reach = (o: Pick<Overall, "left">) => 40 + 30 * o.left;
export function bestPlaced(team: Team, o: Overall) { const racer = [...team.riders].sort((a, b) => (o.gaps.get(a.r.id) ?? 1e9) - (o.gaps.get(b.r.id) ?? 1e9) || +(b.r.id === o.leader) - +(a.r.id === o.leader))[0]; return { racer, gap: o.gaps.get(racer.r.id) ?? 1e9 }; }

/** Every director's plan for the day. `days` are the stages of a stage race still to ride, today's first. */
export function planAll(teams: Team[], course: Course, role: Role, overall: Overall | null = null, days: Day[] | null = null) {
  const sees = teams.map((_, i) => look(teams, i)), worth = teams.map((t, i) => (days?.length && t.goal ? values(sees[i], days, overall ?? null, role)[i] : undefined)), plans = teams.map((t, i) => (overall || days ? forTheTour(t, sees[i], course, role, overall, days ?? [], worth[i]) : { ...forTheDay(t, sees[i], course, role), guard: null, split: false }));
  teams.forEach((t, i) => Object.assign(t, { yellow: false, free: false }, plans[i], { plan: plans[i].suggested, first: undefined })); if (!days?.length) return;
  planHunts(teams, sees, role, overall, days);
  // Two goals at most: a team with a rider for the overall and one for a jersey rides for one of those two today, unless the player's role says otherwise.
  teams.forEach((t, i) => { const pair = t.guard && t.hunt ? [t.guard, t.hunt.rider] : null; if (pair && !pair.includes(t.leader) && (role === "helper" || !t.riders.some((q) => q.r.id === 0))) { const p = forTheTour(t, sees[i], course, role, overall, days, worth[i], pair); Object.assign(t, p, { plan: p.suggested }); } });
  // A team after the polka dots races where the climbs are. The day before, unless it can win a sprint, it saves its legs.
  if (days[1]?.kind === "hills" && days[0].kind === "flat") for (const t of teams) if (t.hunt?.prize === "climb" && t.goal?.aim === "stages" && !t.guard && t.suggested !== "sprint" && !(role !== "helper" && t.riders.some((q) => q.r.id === 0))) Object.assign(t, { suggested: "save", plan: "save", leader: t.hunt.rider, why: `We are here for the polka dots, and they are won at ${days[1].title}. Save your legs today.` });
}

/** The rider a plan is best ridden for. A player who rides as a domestique is never the one. */
export function bestFor(team: Team, plan: Plan, role: Role) { const f = plan === "sprint" ? sprintScore : plan === "climb" ? climbing : engine; return [...mates(team, role)].sort((a, b) => f(b) - f(a))[0]; }
export const mates = (team: Team, role: Role) => (role === "helper" && team.riders.length > 1 ? team.riders.filter((q) => q.r.id !== 0) : team.riders);
/** On a team riding for two people, the helpers who stay with the rider for the overall while the others work: half of those free, rounded up, because the overall comes first. A team of two or three has nobody to spare for it. */
export function minders(t: Team) { const free = t.split && t.riders.length > 3 ? t.riders.filter((q) => q !== t.leader && q !== t.guard && q !== t.hunt?.rider && q.r.id !== 0).sort((a, b) => a.energy.cp0 - b.energy.cp0) : []; return free.slice(0, Math.ceil(free.length / 2)); }

type Orders = Pick<Team, "suggested" | "why" | "leader">;
/** Race to win today, for the rider the course suits best. */
function forTheDay(team: Team, teams: Team[], course: Course, role: Role): Orders {
  const by = (f: (q: Racer) => number) => [...mates(team, role)].sort((a, b) => f(b) - f(a))[0], best = (t: Team, f: (q: Racer) => number) => Math.max(...t.riders.map(f)), fast = by(sprintScore), strong = by(engine), odds = sprintOdds(team, teams, mates(team, role));
  const you = team.riders.find((q) => q.r.id === 0), named = (q: Racer) => (q === you ? "You are" : `${q.r.name} is`);
  if (hilliness(course) > HILLY && (!you || (role !== "sprinter" && role !== "attacker"))) {
    const goat = you && role === "leader" ? you : by(climbing), rank = teams.filter((t) => best(t, climbing) > climbing(goat)).length;
    if (rank < teams.length / 2) return { suggested: "climb", leader: goat, why: `${named(goat)} one of the best climbers here.` };
    // Heavy sprinters seldom see the finish of a hilly race with the bunch, so the others gamble on a move.
    return { suggested: "break", leader: goat, why: `${goat === you ? "You climb" : `${goat.r.name} climbs`} well, but others climb better. Get up the road before the hills decide it.` };
  }
  if (you && role === "leader") return { suggested: odds > goodOdds(0.18, teams) ? "sprint" : "late", leader: you, why: odds > goodOdds(0.18, teams) ? "We can win a sprint, so keep you fresh for it." : "Others are faster in a sprint. Go before it comes to that." };
  if (you && role === "attacker") return { suggested: "break", leader: you, why: "You are here to get up the road." };
  if (odds > goodOdds(0.15, teams) || (you && role === "sprinter")) return { suggested: "sprint", leader: you && role === "sprinter" ? you : fast, why: `${you && role === "sprinter" ? "You are" : `${fast.r.name} is`} fast enough to win a bunch sprint.` };
  const rank = [...teams].sort((a, b) => best(b, engine) - best(a, engine)).indexOf(team);
  return rank < (3 * teams.length) / 8 ? { suggested: "late", leader: strong, why: `Other teams have faster sprinters, but ${strong.r.name} can hold off the bunch over the last few miles.` } : { suggested: "break", leader: strong, why: "Other teams have faster sprinters, so a bunch finish is a losing bet." };
}

/**
 * A day in a stage race. The team's goal was set before the start. The standings and the stages still to come decide
 * whether it still holds: a climber who is down on time is worth protecting while there are hills ahead.
 */
function forTheTour(team: Team, teams: Team[], course: Course, role: Role, o: Overall | null, days: Day[], worth?: Value, /** The only riders the team would ride for. */ only = team.riders): Orders & Pick<Team, "guard" | "split" | "yellow" | "free"> {
  const among = (riders: Racer[]) => { const part = riders.length === team.riders.length ? team : { ...team, riders }; return forTheDay(part, teams.map((t) => (t === team ? part : t)), course, role); }, day = among(only), field = teams.flatMap((t) => t.riders), end = projection(field, days, o), goal = team.goal, aim = goal?.aim ?? "both", behind = (q: Racer) => (o ? o.gaps.get(q.r.id) ?? 1e9 : 0);
  // A domestique works for the others, however well placed, unless they wear yellow.
  const first = o ? bestPlaced(o.leader ? { ...team, riders: mates(team, role) } : team, o).racer : null, place = o && first ? [...o.gaps.keys()].indexOf(first.r.id) : 99, ahead = days.slice(1), boss = role === "leader" && aim !== "stages" ? team.riders.find((q) => q.r.id === 0) : undefined;
  // Hopeless only if both the clock and the stages to come say so.
  const out = (q: Racer) => !!o && behind(q) > reach(o) && end.get(q.r.id)! > reach(o);
  // Yellow always comes first, then a player who leads the team. With nothing decisive to come, a place in the first three beats any forecast.
  // Otherwise the rider chosen before the race keeps the job, unless a teammate is clearly better placed to win it.
  const keep = o && first && first.r.id === o.leader ? first : boss && !out(boss) ? boss : (first && place < 3 && (aim === "stages" || ahead.every((d) => d.kind === "flat")) ? first : null), chances = (q: Racer) => end.get(q.r.id)! - (q.r.id === goal?.gc ? 15 : 0), pick = keep ?? [...mates(team, role)].sort((a, b) => chances(a) - chances(b) || behind(a) - behind(b))[0], man = out(pick) && first && !out(first) ? first : pick, gap = behind(man);
  const you = man.r.id === 0, name = man.r.name, short = (q: Racer) => (q.r.id === 0 ? "you" : q.r.name.split(" ").at(-1)!), hilly = hilliness(course) > HILLY, hills = ahead.find((d) => d.kind === "hills"), turn = hills ?? ahead.find((d) => d.kind === "trial");
  const climbs = hilly && field.filter((q) => climbing(q) > climbing(man)).length < field.length / 4, say = (s: number) => (s < 60 ? `${Math.round(s)} second${Math.round(s) === 1 ? "" : "s"}` : `${Math.floor(s / 60)}:${`${Math.floor(s % 60)}`.padStart(2, "0")}`), alone = { guard: null, split: false };
  // The player's own choice of role stands: the team rides for them, and looks after its rider for the overall too.
  const chosen = team.riders.some((q) => q.r.id === 0) && role !== "helper", two = aim === "both" && day.leader !== man;
  // The rest of the team works for whatever it can expect most from. The player's own team keeps to what the player chose, except that yellow is always worth defending there.
  const other = !worth ? 0 : goal?.prize && aim !== "both" ? worth[goal.prize] : aim === "gc" ? 0 : worth.stages, gc = worth?.gc ?? 1, mine = team.riders.some((q) => q.r.id === 0), solo = mine ? aim === "free" && o?.leader !== man.r.id && !(chosen && you) : gc < other * (aim === "free" ? 1.5 : 0.7);
  if (o && man.r.id === o.leader && !solo) {
    const next = Math.min(...[...o.gaps].filter(([id]) => id !== o.leader).map(([, g]) => g)), both = (aim === "both" || (aim === "stages" && !goal?.prize)) && day.suggested === "sprint" && day.leader !== man;
    return { suggested: climbs ? "climb" : "sprint", leader: chosen || (both && !climbs) ? day.leader : man, guard: man, split: false, yellow: true, why: `${you ? "You lead" : `${name} leads`} overall${next < 1 ? " on a tie-break" : ` by ${say(next)}`}. Control the race and only chase riders who are close on time.${both && !climbs ? ` ${day.leader.r.id === 0 ? "You go" : `${day.leader.r.name} goes`} for the sprint.` : ""}` };
  }
  if (aim === "stages" && place > 2) return { ...day, ...alone, why: `We are here for stage wins. ${day.why}` };
  if (out(man)) return { ...day, ...alone, why: `Our best rider is ${say(behind(first!))} down overall, so today is about winning the stage. ${day.why}` };
  const start = !o ? `${you ? "You are" : `${name} is`} our rider for the overall.` : aim === "stages" ? `We came for stages, but ${you ? "you are" : `${name} is`} ${ordinal(place + 1)} overall, so look after ${you ? "yourself" : "them"}.` : `${you ? "You are" : `${name} is`} ${gap < 1 ? "level on time with" : `${say(gap)} off`} yellow${gap > 40 && turn ? `, with ${turn.title} still to come` : ""}.`;
  if (solo) { const rest = among(only.filter((q) => q !== man)); return { ...rest, guard: man, split: false, free: true, why: `${start} ${you ? "You race" : "They race"} for it alone, because the team has more to win elsewhere. ${rest.why}` }; }
  if (chosen && !(role === "leader" && aim === "gc" && you)) return { ...day, guard: man, split: two, why: `${start} ${day.why}` };
  if (climbs) return { suggested: "climb", leader: chosen ? day.leader : man, guard: man, split: false, why: `${start} Make the climbs hard and take time there.` };
  // A team here only for the overall has nothing to win on a flat day before the hills, and a lot to lose.
  if (aim === "gc" && !hilly && hills) return { suggested: "save", leader: man, guard: man, split: false, why: `${start} No stage to win for us today. Stay near the front, stay out of trouble and save your legs for ${hills.title}.` };
  if (day.suggested === "sprint") return { ...day, guard: man, split: two, why: `${start} Keep ${you ? "yourself" : "them"} safe near the front, and ${day.leader === man ? "ride for the sprint" : day.leader.r.id === 0 ? "go for the sprint yourself" : `ride for ${short(day.leader)} in the sprint`}.` };
  // Only the first few overall, within touching distance, gamble the day on it. The others race their own race and stay out of trouble.
  if (!o || gap > reach(o) / 2 || [...o.gaps.keys()].indexOf(man.r.id) > 4) return { ...day, guard: man, split: two, why: `${start} ${day.why}` };
  return { suggested: "late", leader: man, guard: man, split: false, why: `${start} Wear them down, then ${you ? "go late yourself" : `send ${short(man)} late`}.` };
}
const ordinal = (n: number) => ["", "first", "second", "third"][n] ?? `${n}th`;
