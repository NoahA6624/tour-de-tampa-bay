import { climbing, sprintScore, type Overall, type Racer, type Role, type Team } from "./field";
import type { Aim, Day } from "./goals";

/** The jerseys a team can race for besides yellow. */
export type Prize = "points" | "climb";
export const PRIZE_NAME: Record<Prize, string> = { points: "Green jersey", climb: "Polka dot jersey" };
export const PRIZES: Prize[] = ["points", "climb"];
export const FINISH_POINTS = [25, 20, 16, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1], SPRINT_POINTS = [8, 6, 4, 2, 1], CLIMB_POINTS = [3, 2, 1], TRIAL_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

/** Today's rider for a jersey. `away`: more points are to be had from the break than from the bunch. */
export interface Hunt { prize: Prize; rider: Racer; away: boolean; why: string }

/** Most teams that set out after the same jersey: three of eight, and always enough for a contest. */
const rivals = (teams: number) => Math.max(2, Math.round((3 * teams) / 8));
/** Fewest that make a contest of it. */
const CONTEST = 2;
/** Share of the points left that a rider can be behind and still be worth riding for. Estimate. */
const HOPE = 0.5;
/** Chance that a break is still clear when it reaches a line, a rider's chance of being first there from a small group, and what a day in front leaves for the finish. Estimates. */
const CLEAR = 0.5, SMALL = 0.45, SPENT = 0.4;
/** A sprinter seldom sees the front at the end of a hilly stage. */
const HILLY_FINISH = 0.2;

const score = (p: Prize) => (p === "points" ? sprintScore : climbing);
/** Points one rider could still win on the way, and at the finish. */
const onTheWay = (d: Day, p: Prize) => (p === "points" ? d.sprints * SPRINT_POINTS[0] : d.climbs * CLIMB_POINTS[0]);
const atTheEnd = (d: Day, p: Prize, hilly = HILLY_FINISH) => (p === "climb" ? 0 : d.kind === "trial" ? TRIAL_POINTS[0] : FINISH_POINTS[0] * (d.kind === "hills" ? hilly : 1));
/** Points a rider for this jersey can hope to win over these stages, or with `all` the most anybody could. */
export const onOffer = (days: Day[], p: Prize, all = false) => days.reduce((a, d) => a + onTheWay(d, p) + atTheEnd(d, p, all ? 1 : HILLY_FINISH), 0);

/** A player who rides as a sprinter goes for green, and a breakaway rider for polka dots. In other roles a teammate does. */
export const suits = (role: Role, p: Prize) => (p === "points" ? role === "sprinter" : role === "attacker");

interface Entry { team: number; prize: Prize; rider: Racer; have: number; /** Chance of beating the other teams' best at it. */ odds: number }
/** Each team's best rider for a jersey: points won so far plus what they can expect from here. `busy` riders have another job. */
function entries(teams: Team[], prize: Prize, days: Day[], role: Role, have: (id: number) => number, busy: (t: Team, q: Racer, p: Prize, i: number) => boolean): Entry[] {
  const f = score(prize), top = Math.max(...teams.flatMap((t) => t.riders).map(f)), pull = (q: Racer) => Math.exp(14 * (f(q) / top - 1)), left = onOffer(days, prize), most = Math.max(...teams.flatMap((t) => t.riders).map((q) => have(q.r.id))), list: Entry[] = [];
  const best = teams.map((t, i) => {
    const you = t.riders.find((q) => q.r.id === 0), mine = have(0), ahead = you && mine > 0 && (mine >= most || mine - Math.max(...t.riders.filter((q) => q !== you).map((q) => have(q.r.id))) > left / 4);
    // A player who has won the points already keeps the job in any role: nobody on the team races them for it. In a team of two they may be the only one free.
    if (you && (suits(role, prize) || ahead)) return you;
    return t.riders.filter((q) => q !== you && !busy(t, q, prize, i)).sort((a, b) => have(b.r.id) + left * 0.5 * pull(b) - have(a.r.id) - left * 0.5 * pull(a))[0] ?? you;
  }), sum = best.reduce((a, q) => a + (q ? pull(q) : 0), 0);
  best.forEach((rider, team) => { if (rider) list.push({ team, prize, rider, have: have(rider.r.id), odds: pull(rider) / sum }); }); return list;
}

/** Each team's chance of winning a jersey, from the points so far and what its best rider can still expect. */
export function prizeOdds(teams: Team[], p: Prize, days: Day[], role: Role, o: Overall | null, /** Riders with a better job. */ taken = new Set<number>()): number[] {
  const left = onOffer(days, p); if (!left || days.length + (o ? 1 : 0) < 2) return teams.map(() => 0);
  const list = entries(teams, p, days, role, (id) => o?.[p]?.get(id) ?? 0, (_, q) => taken.has(q.r.id)), sure = list.map((e) => e.have + left * e.odds), top = Math.max(...sure), w = sure.map((x) => Math.exp((8 * (x - top)) / Math.max(top, 1))), sum = w.reduce((a, b) => a + b, 0);
  return teams.map((_, i) => { const k = list.findIndex((e) => e.team === i); return k < 0 ? 0 : w[k] / sum; });
}

/** Before the first stage: which teams go for which jersey. Only those with a jersey among their two best goals. */
export function choosePrizes(teams: Team[], /** The field as each director sees it. */ sees: Team[][], aims: { aim: Aim; gc: number; fast: number; /** A jersey is one of its two best goals. */ hunt: boolean }[], days: Day[], role: Role): { prize: Prize | null; hunters: Record<Prize, number> }[] {
  const busy = (_: Team, q: Racer, p: Prize, i: number) => { const g = aims[i]; return g.aim !== "stages" && q.r.id === g.gc && !(p === "points" && g.gc === g.fast); }, none = () => 0, out = teams.map((): Prize | null => null);
  if (days.length > 1) {
    const every = PRIZES.filter((p) => onOffer(days, p) > 0).flatMap((p) => sees.flatMap((v, i) => entries(v, p, days, role, none, busy).filter((e) => e.team === i))).sort((a, b) => b.odds - a.odds), all = every.filter((e) => aims[e.team].hunt);
    for (const e of all) if (!out[e.team] && out.filter((p) => p === e.prize).length < rivals(teams.length)) out[e.team] = e.prize;
    // A jersey hardly anybody wants is an easy one to win, so the best of the teams without a second goal go for it.
    for (const e of every) if (!out[e.team] && aims[e.team].aim !== "both" && out.filter((p) => p === e.prize).length < CONTEST) out[e.team] = e.prize;
  }
  // The teammate for each, for days when the player has another job.
  const mates = Object.fromEntries(PRIZES.map((p) => [p, sees.flatMap((v, i) => entries(v, p, days, "helper", none, busy).filter((e) => e.team === i))])) as Record<Prize, Entry[]>;
  return teams.map((_, i) => ({ prize: out[i], hunters: { points: mates.points.find((e) => e.team === i)?.rider.r.id ?? 0, climb: mates.climb.find((e) => e.team === i)?.rider.r.id ?? 0 } }));
}

/** Whether the break is the better place to win points today, for a rider with this chance in a sprint against everyone. */
export function breakPays(d: Day, p: Prize, odds: number) {
  // In simulated races a day in front paid on Brooksville's climbs, and not for the bridge on the North Loop.
  if (p === "climb") return d.kind === "hills" && d.climbs > 0;
  const road = onTheWay(d, p), end = atTheEnd(d, p); if (!road) return false;
  return road * CLEAR * SMALL + end * odds * SPENT > road * (1 - CLEAR) * odds + end * odds;
}

/** Each morning: who rides for which jersey today, given the points so far and what is left to win. `days` starts with today. */
export function planHunts(teams: Team[], sees: Team[][], role: Role, o: Overall | null, days: Day[]) {
  const have = (p: Prize) => (id: number) => o?.[p]?.get(id) ?? 0, busy = (t: Team, q: Racer, p: Prize) => q === t.guard && !(p === "points" && q === t.leader && days[0].kind === "flat"), field = teams.flatMap((t) => t.riders);
  const lists = Object.fromEntries(PRIZES.map((p) => { const left = onOffer(days, p), marks = field.map((q) => have(p)(q.r.id)).sort((a, b) => b - a); return [p, { left, full: onOffer(days, p, true), top: marks[0], second: marks[1] ?? 0, third: marks[2] ?? 0, all: sees.flatMap((v, i) => entries(v, p, days, role, have(p), busy).filter((e) => e.team === i)) }]; })) as Record<Prize, { left: number; full: number; top: number; second: number; third: number; all: Entry[] }>;
  teams.forEach((t, i) => {
    t.hunt = null; const g = t.goal; if (!g || g.aim === "both" || g.aim === "free") return;
    const entry = (p: Prize) => lists[p].all.find((e) => e.team === i), alive = (e: Entry | undefined, chosen: boolean) => { if (!e) return false; const l = lists[e.prize]; return l.full > 0 && (l.top > 0 && e.have === l.top ? l.second + l.full >= l.top : l.top - e.have <= (chosen ? l.full : l.left * HOPE)); };
    // Our own team keeps to what the player chose for as long as it can be won. The others follow the points.
    let e = g.prize ? entry(g.prize) : undefined; if (!alive(e, !i)) e = undefined;
    if (!e && i && o && g.aim === "stages") e = PRIZES.map(entry).filter((q): q is Entry => !!q && q.have > 0 && q.have >= lists[q.prize].third && alive(q, false)).sort((a, b) => b.have / lists[b.prize].top - a.have / lists[a.prize].top)[0];
    if (!e) return;
    const l = lists[e.prize], day = days[0], you = e.rider.r.id === 0, jersey = PRIZE_NAME[e.prize].toLowerCase(), name = e.rider.r.name, away = e.rider !== t.guard && !t.yellow && breakPays(day, e.prize, e.odds), road = onTheWay(day, e.prize), off = l.top - e.have;
    const now = l.top > 0 && !off ? `${you ? "You lead" : `${name} leads`} the race for the ${jersey}.` : l.top > 0 ? `${you ? "You are" : `${name} is`} ${off} point${off === 1 ? "" : "s"} off the ${jersey}.` : `${you ? "You are" : `${name} is`} our rider for the ${jersey}.`;
    const next = !road ? (e.prize === "climb" ? "No climbs count today, so save it for later." : "All the points are at the finish today.") : away ? `The points today are up the road, so ${you ? "get in the break" : "we want them in the break"}.` : e.prize === "climb" ? `${day.climbs === 1 ? "One climb" : `${day.climbs} short climbs`} today. ${you ? "Be first over the top, from the break or from the bunch" : "They stay with the bunch and go just before the top"}.` : `${you ? "Go" : "They go"} for the sprints on the way, then the finish.`;
    t.hunt = { prize: e.prize, rider: e.rider, away, why: `${now} ${next}` };
  });
}
