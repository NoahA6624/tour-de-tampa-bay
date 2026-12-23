import { AIM_NAME } from "../sim/goals";
import { DAY_PLANS, PLAN_NAME, ROLE_NAME, SPECIALTY_NAME, type Overall, type Plan, type Role, type Team } from "../sim/field";
import type { RiderState } from "../sim/ride";
import { el, gapText } from "./dom";

/** The team meeting before a road race: who you have, what the director suggests, and the chance to change it. */
export function showBriefing(root: HTMLElement, team: Team, you: RiderState, role: Role, overall: Overall | null = null): Promise<void> {
  return new Promise((go) => {
    const plan = el("select"); for (const p of team.goal ? (Object.keys(PLAN_NAME) as Plan[]) : DAY_PLANS) plan.append(el("option", { value: p, textContent: PLAN_NAME[p] + (p === team.suggested ? " (suggested)" : ""), selected: p === team.plan })); plan.onchange = () => { team.plan = plan.value as Plan; };
    const place = (id: number) => { const g = overall!.gaps.get(id); return id === overall!.leader ? "Leader" : g === undefined ? "" : g ? gapText(g) : "same time"; };
    const rows = team.riders.map((q) => el("tr", { className: q.r === you ? "me" : "" }, el("td", { textContent: q.r === you ? "You" : q.r.name }), el("td", { textContent: q.r === you ? ROLE_NAME[role] : SPECIALTY_NAME[q.specialty] }), el("td", { textContent: `${Math.round(q.energy.cp0)} W` }), el("td", { textContent: `${Math.round((q.energy.peak - q.energy.cp0) / 1.12 + q.energy.cp0)} W` }), ...(overall ? [el("td", { textContent: place(q.r.id) })] : []), el("td", { textContent: q === team.leader ? "Protected" : q === team.guard ? "Protected (overall)" : "" })));
    const start = el("button", { className: "go", textContent: "To the start line" }); start.onclick = () => { page.remove(); go(); };
    const page = el("div", { className: "end brief" }, el("h1", { textContent: team.name }), el("table", {}, el("thead", {}, el("tr", {}, ...["Rider", "Type", "Threshold", "5 seconds", ...(overall ? ["Overall"] : []), ""].map((t) => el("th", { textContent: t })))), el("tbody", {}, ...rows)), ...(team.goal ? [el("p", { textContent: `Our goal for the race: ${AIM_NAME[team.goal.aim].toLowerCase()}.` })] : []), el("p", { textContent: team.why }), ...(team.hunt ? [el("p", { textContent: team.hunt.why })] : []), el("label", { className: "row" }, "Team plan", plan), el("div", { className: "acts" }, start));
    root.append(page); start.focus();
  });
}
