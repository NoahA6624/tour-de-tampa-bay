import { bestFor, minder, type Plan, type Racer, type Role, type Team } from "./field";

/** What a team wants from today, as opposed to from the whole race. */
export const TODAY: Record<Plan, string> = { sprint: "Win the sprint", break: "Win from a break", late: "Win with a late attack", climb: "Win on the climbs", save: "Save our legs" };
export interface Job { title: string; text: string }

const short = (q: Racer) => (q.r.id ? q.r.name.split(" ").at(-1)! : "you");
const LEAD: Record<Plan, string> = {
  sprint: "Stay out of the wind, get on a teammate's wheel for the last mile, then sprint.",
  break: "Get in the right move and win from it.",
  late: "Sit still all day, then attack once in the last few miles.",
  climb: "Stay sheltered until the climbs, and go when the others crack.",
  save: "Stay near the front of the bunch and spend nothing.",
};
/** Everybody's job today. It says what the riders really do once the race starts. */
export function jobs(team: Team, trial = false): Map<Racer, Job> {
  const stay = minder(team), out = new Map<Racer, Job>(), lead = team.leader, guard = team.guard, hunt = team.hunt;
  for (const q of team.riders) {
    if (trial) { out.set(q, q === guard ? { title: "Overall", text: "Every second counts today. Empty yourself by the line." } : { title: "Time trial", text: "Ride your own race, flat out." }); continue; }
    const jobs: Job[] = [];
    if (q === lead) jobs.push({ title: team.plan === "sprint" ? "Sprinter" : team.plan === "save" && q === guard ? "Overall" : "Leader", text: LEAD[team.plan] });
    if (q === guard && q !== lead) jobs.push({ title: "Overall", text: "Stay near the front, lose no time, and spend nothing you don't have to." });
    if (hunt?.rider === q) { const line = hunt.prize === "points" ? "sprint" : "climb"; jobs.push({ title: hunt.prize === "points" ? "Green jersey" : "Polka dots", text: hunt.away ? `Get in the break and take the points at every ${line}.` : `Go for every ${line} that counts, and rest in between.` }); }
    if (!jobs.length) jobs.push(q === stay && guard ? { title: "Bodyguard", text: `Stay with ${short(guard)}. No pulling and no attacks.` }
      : team.plan === "sprint" ? { title: "Domestique", text: `Pull on the front, bring breaks back, then lead out ${short(lead)}.` }
      : team.plan === "break" ? { title: "Breakaway", text: "Go with the early moves. We need somebody in front." }
      : team.plan === "late" ? { title: "Attacker", text: `Attack and follow moves to tire the others, until ${short(lead)} can go.` }
      : team.plan === "climb" ? { title: "Domestique", text: `Attack on the climbs to thin the bunch out for ${short(lead)}.` }
      : { title: "Domestique", text: "Sit in the bunch and save your legs for the days that matter." });
    out.set(q, { title: jobs.map((j) => j.title).join(", "), text: jobs.map((j) => j.text).join(" ") });
  }
  return out;
}

/** Changes today's plan. A plan the director did not suggest needs the right rider for it, unless the team already rides for the player. */
export function changePlan(team: Team, plan: Plan, role: Role) { const first = (team.first ??= team.leader); team.plan = plan; team.leader = plan === team.suggested || first.r.id === 0 ? first : bestFor(team, plan, role); }
