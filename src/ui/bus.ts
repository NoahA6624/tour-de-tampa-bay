import type { Course, Segment } from "../sim/course";
import { DAY_PLANS, SPECIALTY_NAME, type Plan, type Racer, type Role, type Team } from "../sim/field";
import { AIM_NAME, type Aim } from "../sim/goals";
import { briefing, changePlan, jobs, TODAY } from "../sim/jobs";
import { CLIMB_POINTS, onOffer, PRIZE_NAME, PRIZES, SPRINT_POINTS, type Prize } from "../sim/prizes";
import { overall, raceBook, ranking, setAim, setPrize, teamRanking, type Tour } from "../sim/tour";
import { kitById } from "../world/kits";
import { clock, el, ordinal } from "./dom";
import { checkMarks, drawMap, drawProfile, fitMap, segmentMarks } from "./maps";
import { select, standings } from "./stagerace";

export interface Meeting {
  course: Course; title: string; weather: string; wet: boolean; imperial: boolean; trial: boolean; laps: number; /** Length of a criterium. */ minutes: number; /** Sprints and climbs carry points today. */ points: boolean;
  tour: Tour | null; role: Role; teams: Team[];
  /** Every team's plan again, once the player has changed job or the team's goal. */
  replan(role: Role): Team[]; /** Keeps a new goal for the whole race. */ save(): void;
}
type Page = "Plan" | "Standings";

const JOB: [Role, string][] = [["helper", "Domestique"], ["leader", "Ride for me"], ["sprinter", "Sprinter"], ["attacker", "Breakaway"]];
const climbed = (c: Course) => { const y = c.d.y; let up = 0; for (let i = 1; i < y.length; i++) up += Math.max(0, y[i] - y[i - 1]); return up; };

/** The inside of the team bus, drawn around the screen at the front. */
function interior(wet: boolean, base: string, accent: string) {
  const sky = wet ? ["#6d7c84", "#a5b0b3"] : ["#4fa9dc", "#cfe9ef"], palm = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})" fill="#17402f"><path d="M-3 0q5-60 0-120h7q5 60 3 120z"/>${[-160, -125, -90, -55, -20, 15, 195].map((a) => `<path transform="translate(1 -120) rotate(${a})" d="M0 0q30-16 66 6q-34-4-66 0z"/>`).join("")}</g>`;
  const pane = (x: number, a: number, b: number, c: number, d: number, w: number) => `M${x} ${a}L${x + w} ${b}V${c}L${x} ${d}Z`;
  const side = `<path d="M0 0H215V780L0 900Z" fill="#1b2327"/><clipPath id="win"><path d="${pane(0, 120, 165, 560, 610, 92)}${pane(108, 172, 205, 508, 552, 82)}"/></clipPath><g clip-path="url(#win)"><rect width="200" height="640" fill="url(#sky)"/><path d="M0 500H200V640H0Z" fill="#3b7f8c"/><path d="M0 520q60-24 200-8v128H0z" fill="#31573a"/>${palm(48, 540, 1.7)}${palm(150, 520, 1.1)}</g><path d="${pane(0, 120, 165, 560, 610, 92)}${pane(108, 172, 205, 508, 552, 82)}" fill="none" stroke="#0c1114" stroke-width="9"/><path d="M0 74L215 146V158L0 92Z" fill="${accent}" opacity=".75"/>`;
  const seat = (x: number) => `<g transform="translate(${x} 0)"><path d="M-104 900q-6-92 24-118q80-24 160 0q30 26 24 118z" fill="#20292e"/><path d="M-62 806q-2-54 14-62q48-14 96 0q16 8 14 62z" fill="#2a353b"/><path d="M-52 756q52-13 104 0v13q-52-12-104 0z" fill="${base}"/><path d="M-52 772q52-12 104 0v5q-52-12-104 0z" fill="${accent}"/></g>`;
  return `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient><linearGradient id="roof" x2="0" y2="1"><stop stop-color="#3b474d"/><stop offset="1" stop-color="#1d262a"/></linearGradient></defs><rect width="1600" height="900" fill="#131a1d"/><path d="M0 0H1600L1385 146H215Z" fill="url(#roof)"/><path d="M430 0H520L560 146H520ZM1080 0H1170L1080 146H1040Z" fill="#f3fbff" opacity=".85"/>${side}<g transform="translate(1600 0) scale(-1 1)">${side}</g><path d="M215 780H1385L1600 900H0Z" fill="#0d1315"/>${[150, 480, 1120, 1450].map(seat).join("")}</svg>`;
}

/** The team meeting on the bus before a stage or a race: one page with the course, the plan and everybody's role, and one with the standings. */
export function showBus(root: HTMLElement, m: Meeting): Promise<{ role: Role; teams: Team[]; /** Ride on the trainer by the bus first. */ warm: boolean }> {
  return new Promise((go) => {
    const { course, tour: t, imperial } = m, crit = m.minutes > 0, U = imperial ? 1609.344 : 1000, dist = (metres: number) => `${(metres / U).toFixed(1)} ${imperial ? "mi" : "km"}`;
    let { role, teams } = m, page: Page = "Plan", us = teams[0], picked: Plan | null = null; const kit = kitById(us.kit), pts = !m.points ? [] : crit ? course.d.segments.filter((s) => s.type === "sprint") : course.d.segments;
    const screen = el("div", { className: "screen" }), said = el("p"), warm = el("button", { className: "go plain", textContent: "Warm up" }), start = el("button", { className: "go", textContent: "Go to the start" }), tabs = el("div", { className: "tabs" });
    const again = () => { teams = m.replan(role); us = teams[0]; if (picked) changePlan(us, picked, role); draw(); };

    const map = el("canvas", { width: 760, height: 560 }), prof = el("canvas", { width: 1200, height: 170 }), marks = m.trial ? checkMarks(course) : segmentMarks(course, pts), g = map.getContext("2d")!; g.scale(2, 2); drawMap(g, course, fitMap(course, 380, 280), marks, 380); drawProfile(prof.getContext("2d")!, course, marks, 1200, 170);
    const fact = (k: string, v: string) => el("div", {}, el("dt", { textContent: k }), el("dd", { textContent: v })), up = climbed(course) * (crit ? 1 : m.laps) * (imperial ? 3.28084 : 1), what = (s: Segment) => (s.type === "sprint" ? `${SPRINT_POINTS[0]} pts${s.bonusSeconds ? `, ${s.bonusSeconds.join("-")} s` : ""}` : `${CLIMB_POINTS[0]} pts`);
    const lines = m.trial ? course.d.timeChecks.map((km, i) => ["check", `Time check ${i + 1}`, dist(km * 1000), ""]) : pts.map((s) => [s.type, s.name, crit ? "At the line" : dist(s.atKm * 1000), what(s)]);
    const road = el("section", {}, el("dl", {}, fact(crit ? "Race" : "Distance", crit ? `${m.minutes} min` : dist(course.length * m.laps)), ...(crit ? [fact("Lap", dist(course.length))] : m.laps > 1 ? [fact("Laps", `${m.laps}`)] : []), fact(crit ? "Climbing per lap" : "Climbing", `${Math.round(up).toLocaleString("en-US")} ${imperial ? "ft" : "m"}`)), el("p", { textContent: m.weather }), map, prof,
      el("ul", { className: "lines" }, ...lines.map(([cls, a, b, c]) => el("li", { className: cls }, el("b", { textContent: a }), el("span", { textContent: b }), el("span", { textContent: c })))), ...(!crit && m.laps > 1 && lines.length ? [el("p", { className: "note", textContent: "Distances are for each lap." })] : []));

    const plan = () => {
      const aim = t?.teams[0].goal, words = briefing(us, m.trial), change = (f: () => void) => { f(); m.save(); picked = null; again(); }, named = (x: HTMLSelectElement, label: string) => { x.ariaLabel = label; return x; }, plans = t ? (Object.keys(TODAY) as Plan[]) : DAY_PLANS;
      const part = (title: string, text: string, ...picks: HTMLElement[]) => el("section", { className: "part" }, el("header", {}, el("h3", { textContent: title }), ...picks), el("p", { textContent: text }));
      // A jersey nobody has to ride for any more is either won or lost.
      const settled = !t || !aim?.prize || us.hunt ? "" : us.riders.some((q) => q.r.id === ranking(t, aim.prize!)[0]?.id) ? ` The ${PRIZE_NAME[aim.prize].toLowerCase()} is already ours.` : ` The ${PRIZE_NAME[aim.prize].toLowerCase()} is out of reach.`;
      const race = t && aim ? [part("Race plan", words.race! + settled, named(select((Object.keys(AIM_NAME) as Aim[]).filter((a) => a !== "free" || us.riders.length > 2 || aim.aim === a).map((a) => [a, AIM_NAME[a]]), aim.aim, (a) => change(() => setAim(t, a))), "Team goal"), named(select<Prize | null>([null, ...PRIZES.filter((p) => onOffer(raceBook(t.stages), p) > 0)].map((p) => [p, p ? PRIZE_NAME[p] : "No jersey"]), aim.prize ?? null, (p) => change(() => setPrize(t, p))), "Jersey to chase"))] : [];
      const today = part(t ? "Today's plan" : "Race plan", words.today, ...(m.trial ? [] : [named(select(plans.map((p) => [p, `${TODAY[p]}${p === us.suggested ? " (suggested)" : ""}`]), us.plan, (p) => { picked = p === us.suggested ? null : p; changePlan(us, p, role); draw(); }), "Today's plan")]));
      const all = t?.results.length ? overall(t) : null, place = (q: Racer) => { const i = all!.findIndex((x) => x.id === q.r.id); return i < 0 ? "" : ordinal(i + 1); }, list = jobs(us, m.trial), mine = us.riders.find((q) => !q.r.id)!, crew = [mine, ...us.riders.filter((q) => q !== mine)];
      const pick = el("div", { className: "jobs" }, ...JOB.map(([r, label]) => { const b = el("button", { className: r === role ? "on" : "", textContent: label }); b.ariaPressed = `${r === role}`; b.onclick = () => { if (r === role) return; role = r; again(); }; return b; }));
      const table = el("table", {}, el("tbody", {}, ...crew.map((q) => el("tr", { className: q.r.id ? "" : "me" }, el("td", {}, el("b", { textContent: q.r.id ? q.r.name : "You" }), el("span", { textContent: [q.r.id ? SPECIALTY_NAME[q.specialty] : "", all ? `${place(q)} overall` : ""].filter(Boolean).join(", ") })), el("td", {}, el("b", { textContent: list.get(q)!.title }), el("span", { textContent: list.get(q)!.text }))))));
      said.textContent = m.trial ? "Nobody can help you out there. Ride your own pace." : us.plan === us.suggested ? us.why : "Your call. Let's do it.";
      return [el("div", { className: "plan" }, road, el("div", {}, ...race, today, el("section", { className: "part" }, el("header", {}, el("h3", { textContent: "Roles" }), ...(m.trial ? [] : [pick])), table)))];
    };
    const ranks = () => {
      if (!t!.results.length) { said.textContent = "Everybody starts level today."; return [standings(t!, us)]; }
      const all = overall(t!), ids = us.riders.map((q) => q.r.id), best = all.findIndex((q) => ids.includes(q.id)), who = (id: number) => (id ? us.riders.find((q) => q.r.id === id)!.r.name : "You"), team = teamRanking(t!).findIndex((q) => q.name === us.name) + 1, q = all[best];
      const jersey = PRIZES.map((p) => { const list = ranking(t!, p), i = list.findIndex((x) => ids.includes(x.id)), name = p === "points" ? "green" : "the polka dots"; return i < 0 ? "" : i ? ` ${who(list[i].id)} ${list[i].id ? "is" : "are"} ${ordinal(i + 1)} for ${name}, ${list[0][p] - list[i][p]} behind.` : ` ${who(list[0].id)} ${list[0].id ? "leads" : "lead"} for ${name}.`; }).join("");
      said.textContent = `${who(q.id)} ${q.id ? "is" : "are"} our best overall, ${best ? `${ordinal(best + 1)}${q.gap ? ` at ${clock(q.gap)}` : " on the same time"}` : "in yellow"}.${jersey} We are ${ordinal(team)} of ${t!.teams.length} teams.`; return [standings(t!, us)];
    };
    const draw = () => {
      tabs.replaceChildren(...(t ? (["Plan", "Standings"] as Page[]) : []).map((p) => { const b = el("button", { textContent: p, className: p === page ? "on" : "" }); b.onclick = () => { page = p; draw(); }; return b; })); screen.replaceChildren(...(page === "Plan" ? plan() : ranks())); screen.scrollTop = 0;
    };
    for (const b of [warm, start]) b.onclick = () => { node.remove(); go({ role, teams, warm: b === warm }); };
    const art = el("div", { className: "cabin" }), disc = el("i"); art.innerHTML = interior(m.wet, kit.base, kit.accent); disc.style.background = `linear-gradient(135deg,${kit.base} 50%,${kit.accent} 50%)`;
    const node = el("div", { className: "bus" }, art, el("div", { className: "tv" }, el("header", {}, el("div", {}, el("h1", { textContent: us.name }), el("p", { textContent: t ? `Stage ${t.results.length + 1} of ${t.stages.length}: ${m.title}` : m.title })), tabs), screen, el("footer", {}, disc, el("div", {}, el("small", { textContent: "Sports director" }), said), el("div", { className: "acts" }, warm, start))));
    draw(); root.append(node); start.focus();
  });
}
