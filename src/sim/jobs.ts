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
/** For a leader who also has a jersey to ride for on the way. */
const THEN: Record<Plan, string> = { sprint: "Then win the sprint at the finish.", break: "Then win from the break.", late: "Then attack once more near the finish.", climb: "Then go when the others crack on the climbs.", save: "" };
/** Everybody's job today. It says what the riders really do once the race starts. */
export function jobs(team: Team, trial = false): Map<Racer, Job> {
  const stay = minder(team), out = new Map<Racer, Job>(), lead = team.leader, guard = team.guard, hunt = team.hunt;
  for (const q of team.riders) {
    if (trial) { out.set(q, q === guard ? { title: "Overall", text: "Every second counts today. Empty yourself by the line." } : { title: "Time trial", text: "Ride your own race, flat out." }); continue; }
    const jobs: Job[] = [], saving = team.plan === "save" && hunt?.rider === q;
    if (q === guard && team.yellow) jobs.push({ title: "Yellow jersey", text: "Stay near the front and out of the wind. The team controls the race." });
    else if (q === lead && !saving) jobs.push({ title: team.plan === "sprint" ? "Sprinter" : team.plan === "save" && q === guard ? "Overall" : "Leader", text: LEAD[team.plan] });
    if (q === guard && q !== lead && !team.yellow) jobs.push({ title: "Overall", text: "Stay near the front, lose no time, and spend nothing you don't have to." });
    if (hunt?.rider === q) { const line = hunt.prize === "points" ? "sprint" : "climb"; jobs.push({ title: hunt.prize === "points" ? "Green jersey" : "Polka dots", text: saving ? `Save your legs, except for every ${line} that counts.` : hunt.away ? `Get in the break and take the points at every ${line}.` : `Go for every ${line} that counts, and rest in between.` }); }
    if (q === lead && hunt?.rider === q && !saving && !(q === guard && team.yellow)) jobs.reverse()[1].text = THEN[team.plan];
    if (!jobs.length) jobs.push(q === stay && guard ? { title: "Bodyguard", text: `Stay with ${short(guard)}. No pulling and no attacks.` }
      : team.yellow && guard && team.plan === "sprint" ? { title: "Domestique", text: `Control the race. Chase only riders who are close to ${short(guard)} on time.` }
      : team.plan === "sprint" ? { title: "Domestique", text: `Pull on the front, bring breaks back, then lead out ${short(lead)}.` }
      : team.plan === "break" ? { title: "Breakaway", text: "Go with the early moves. We need somebody in front." }
      : team.plan === "late" ? { title: "Attacker", text: `Attack and follow moves to tire the others, until ${short(lead)} can go.` }
      : team.plan === "climb" ? { title: "Domestique", text: `Set a hard pace on the climbs to thin the bunch out for ${short(lead)}.` }
      : { title: "Domestique", text: "Sit in the bunch and save your legs for the days that matter." });
    out.set(q, { title: jobs.map((j) => j.title).join(", "), text: jobs.map((j) => j.text).join(" ") });
  }
  return out;
}

/** Changes today's plan. A plan the director did not suggest needs the right rider for it, unless the team already rides for the player. */
export function changePlan(team: Team, plan: Plan, role: Role) { const first = (team.first ??= team.leader); team.plan = plan; team.leader = plan === team.suggested || first.r.id === 0 ? first : bestFor(team, plan, role); }

const AS: Record<string, string> = { "Yellow jersey": "in yellow", Sprinter: "our sprinter", Leader: "our leader", Overall: "our protected rider", "Green jersey": "our rider for green", "Polka dots": "our rider for the polka dots", Bodyguard: "a bodyguard", Domestique: "a domestique", Breakaway: "in the break", Attacker: "an attacker" };
/** Both plans in the director's words, each with the player's part in it. A one-day race has only today's. */
export function briefing(team: Team, trial: boolean): { race: string | null; today: string } {
  const me = team.riders.find((q) => !q.r.id)!, mine = jobs(team, trial).get(me)!, g = team.goal, find = (id: number) => team.riders.find((q) => q.r.id === id), full = (q: Racer | undefined) => (q?.r.id ? q.r.name : "you");
  const today = `${trial ? "Everybody rides their own time trial." : team.yellow && team.plan === team.suggested ? `We're defending yellow with ${full(team.guard!)}${team.leader !== team.guard ? `, and going for the stage with ${full(team.leader)}` : ""}.` : { sprint: `We're going for the sprint with ${full(team.leader)}.`, break: `We want ${full(team.leader)} in the winning break.`, late: `We're going for a late attack with ${full(team.leader)}.`, climb: `We're making the climbs hard for ${full(team.leader)}.`, save: "We're saving our legs." }[team.plan]} ${trial ? "" : `You are ${mine.title.split(", ").map((t) => AS[t]).join(" and ")}. `}${mine.text}`;
  if (!g) return { race: null, today };
  const lead = g.aim === "stages" && !team.guard ? undefined : team.guard ?? find(g.gc), fast = find(g.fast), hunter = team.hunt?.rider, prize = team.hunt?.prize, jersey = prize === "points" ? "green" : "the polka dots", aims = [...(g.aim === "stages" ? ["stage wins"] : []), ...(lead ? [`GC with ${full(lead)}`] : []), ...(g.aim === "both" ? [`the sprints with ${full(fast)}`] : []), ...(hunter ? [`${jersey} with ${full(hunter)}`] : [])];
  const part = me === lead ? "You are the protected rider. Stay safe and save your energy." : me === hunter ? `You are our rider for ${jersey}. Take points whenever they are on offer.` : me === fast && g.aim === "both" ? "You are our sprinter. Save yourself for the flat finishes." : lead ? `You are a domestique. Look after ${full(lead)}.` : "You are here to help win stages, for yourself or a teammate.";
  return { race: `We're going for ${aims.join(", ").replace(/, ([^,]*)$/, " and $1")}. ${part}`, today };
}
