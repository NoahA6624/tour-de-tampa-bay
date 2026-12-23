import type { Race, Standing } from "../sim/race";
import { clock, el, gapText } from "./dom";
import type { Timing } from "./panels";

export const table = (head: string[], rows: { me: boolean; cells: string[] }[]) => el("table", {}, el("thead", {}, el("tr", {}, ...head.map((t) => el("th", { textContent: t })))), el("tbody", {}, ...rows.map((r) => el("tr", { className: r.me ? "me" : "" }, ...r.cells.map((t) => el("td", { textContent: t }))))));
/** The first ten, and the player if they are further back. */
const short = <T,>(all: T[], me: (q: T) => boolean) => all.filter((q, i) => i < 10 || me(q));

export function raceTable(race: Race, all: Standing[], jerseys = true) {
  const best = (k: "points" | "climb") => all.reduce((a, b) => (b[k] > a[k] ? b : a)), points = best("points"), climb = best("climb");
  const t = table(["", "Rider", "Team", "Time", "Bonus"], short(all, (q) => q.unit === race.me).map((q) => ({ me: q.unit === race.me, cells: [`${q.place}`, q.unit === race.me ? "You" : q.unit.r.name, q.team, q.down ? `${q.down} ${q.down > 1 ? "laps" : "lap"} down` : q.place === 1 ? clock(q.time) : q.time - all[0].time < 0.5 ? "same time" : gapText(q.time - all[0].time), q.bonus ? `${q.bonus} s` : ""] })));
  const who = (q: Standing) => (q.unit === race.me ? "you" : q.unit.r.name);
  return el("div", {}, t, ...(jerseys ? [el("p", { textContent: `Green jersey: ${who(points)}, ${points.points} points.${climb.climb ? ` Polka dots: ${who(climb)}, ${climb.climb}.` : ""}` })] : []));
}
export function trialTable(timing: Timing) {
  const i = timing.checks.length - 1, all = [...timing.field.map((f) => ({ name: f.name, team: f.team, times: f.times, me: false })), { name: "You", team: "", times: timing.watch.times, me: true }].sort((a, b) => a.times[i] - b.times[i]);
  return table(["", "Rider", "Team", ...timing.checks.map((c) => c.name)], short(all, (q) => q.me).map((q) => ({ me: q.me, cells: [`${all.indexOf(q) + 1}`, q.name, q.team, ...q.times.map((t) => clock(t, true))] })));
}
