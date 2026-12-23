import type { Course, Segment } from "../sim/course";
import { climbing, DAY_PLANS, SPECIALTY_NAME, sprintScore, type Plan, type Racer, type Role, type Team } from "../sim/field";
import { AIM_NAME, HILLY, type Aim } from "../sim/goals";
import { changePlan, jobs, TODAY } from "../sim/jobs";
import { CLIMB_POINTS, onOffer, PRIZE_NAME, PRIZES, SPRINT_POINTS, type Prize } from "../sim/prizes";
import { critSprints, overall, raceBook, ranking, setAim, setPrize, teamRanking, type Tour } from "../sim/tour";
import { kitById } from "../world/kits";
import { clock, el, ordinal } from "./dom";
import { checkMarks, drawMap, drawProfile, fitMap, segmentMarks } from "./maps";
import { goals, select, standings } from "./stagerace";

export interface Meeting {
  course: Course; title: string; weather: string; wet: boolean; imperial: boolean; trial: boolean; laps: number; /** Length of a criterium. */ minutes: number; /** Sprints and climbs carry points today. */ points: boolean;
  tour: Tour | null; role: Role; teams: Team[];
  /** Every team's plan again, once the player has changed job or the team's goal. */
  replan(role: Role): Team[];
}
type Page = "Course" | "Plan" | "Riders" | "Standings";

const JOB: [Role, string, string][] = [["helper", "Work for the team", "You are a domestique today"], ["leader", "Ride for me", "The team rides for you"], ["sprinter", "Sprint for the team", "You are the team's sprinter"], ["attacker", "Get in the break", "You ride up the road"]];
const name = (q: Racer) => (q.r.id ? q.r.name : "You"), listed = (n: string[]) => n.join(", ").replace(/, ([^,]*)$/, " and $1");
const count = (n: number, what: string) => `${["No", "One", "Two", "Three", "Four", "Five", "Six"][n] ?? n} ${what}${n === 1 ? "" : "s"}`;
const climbed = (c: Course) => { const y = c.d.y; let up = 0; for (let i = 1; i < y.length; i++) up += Math.max(0, y[i] - y[i - 1]); return up; };

/** The inside of the team bus, drawn around the screen at the front. */
function interior(wet: boolean, base: string, accent: string) {
  const sky = wet ? ["#6d7c84", "#a5b0b3"] : ["#4fa9dc", "#cfe9ef"], palm = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})" fill="#17402f"><path d="M-3 0q5-60 0-120h7q5 60 3 120z"/>${[-160, -125, -90, -55, -20, 15, 195].map((a) => `<path transform="translate(1 -120) rotate(${a})" d="M0 0q30-16 66 6q-34-4-66 0z"/>`).join("")}</g>`;
  const pane = (x: number, a: number, b: number, c: number, d: number, w: number) => `M${x} ${a}L${x + w} ${b}V${c}L${x} ${d}Z`;
  const side = `<path d="M0 0H215V780L0 900Z" fill="#1b2327"/><clipPath id="win"><path d="${pane(0, 120, 165, 560, 610, 92)}${pane(108, 172, 205, 508, 552, 82)}"/></clipPath><g clip-path="url(#win)"><rect width="200" height="640" fill="url(#sky)"/><path d="M0 500H200V640H0Z" fill="#3b7f8c"/><path d="M0 520q60-24 200-8v128H0z" fill="#31573a"/>${palm(48, 540, 1.7)}${palm(150, 520, 1.1)}</g><path d="${pane(0, 120, 165, 560, 610, 92)}${pane(108, 172, 205, 508, 552, 82)}" fill="none" stroke="#0c1114" stroke-width="9"/><path d="M0 74L215 146V158L0 92Z" fill="${accent}" opacity=".75"/>`;
  const seat = (x: number) => `<g transform="translate(${x} 0)"><path d="M-104 900q-6-92 24-118q80-24 160 0q30 26 24 118z" fill="#20292e"/><path d="M-62 806q-2-54 14-62q48-14 96 0q16 8 14 62z" fill="#2a353b"/><path d="M-52 756q52-13 104 0v13q-52-12-104 0z" fill="${base}"/><path d="M-52 772q52-12 104 0v5q-52-12-104 0z" fill="${accent}"/></g>`;
  return `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient><linearGradient id="roof" x2="0" y2="1"><stop stop-color="#3b474d"/><stop offset="1" stop-color="#1d262a"/></linearGradient></defs><rect width="1600" height="900" fill="#131a1d"/><path d="M0 0H1600L1385 146H215Z" fill="url(#roof)"/><path d="M430 0H520L560 146H520ZM1080 0H1170L1080 146H1040Z" fill="#f3fbff" opacity=".85"/>${side}<g transform="translate(1600 0) scale(-1 1)">${side}</g><path d="M215 780H1385L1600 900H0Z" fill="#0d1315"/>${[150, 480, 1120, 1450].map(seat).join("")}</svg>`;
}

/** The team meeting on the bus before a stage or a race. The director goes through the course, the plan, the jobs and the standings. */
export function showBus(root: HTMLElement, m: Meeting): Promise<{ role: Role; teams: Team[] }> {
  return new Promise((go) => {
    const { course, tour: t, imperial } = m, crit = m.minutes > 0, U = imperial ? 1609.344 : 1000, unit = imperial ? "mi" : "km", dist = (metres: number, d = 1) => `${(metres / U).toFixed(d)} ${unit}`;
    let { role, teams } = m, page: Page = "Course", us = teams[0]; const kit = kitById(us.kit), PAGES: Page[] = ["Course", "Plan", "Riders", "Standings"];
    const pts = !m.points ? [] : crit ? course.d.segments.filter((s) => s.type === "sprint") : course.d.segments, up = climbed(course), hilly = up / (course.length / 1000) > HILLY, stage = t ? t.results.length + 1 : 0;
    const screen = el("div", { className: "screen" }), said = el("p"), start = el("button", { className: "go", textContent: m.trial ? "To the start ramp" : "To the start line" }), next = el("button", { textContent: "Next" }), tabs = el("div", { className: "tabs" });
    const again = () => { teams = m.replan(role); us = teams[0]; draw(); };

    /** The rivals the plan has to deal with. */
    const watch = () => {
      const others = teams.slice(1).flatMap((q) => q.riders.map((r) => ({ r, team: q.name }))), out = new Map<Racer, string[]>(), add = (q: { r: Racer } | undefined, why: string) => { if (q) out.set(q.r, [...(out.get(q.r) ?? []), why]); }, by = (f: (r: Racer) => number) => [...others].sort((a, b) => f(b.r) - f(a.r));
      if (t?.results.length) { const all = overall(t); add(others.find((q) => q.r.r.id === all[0].id), "wears yellow"); const h = us.hunt; if (h) { const best = ranking(t, h.prize).find((q) => others.some((o) => o.r.r.id === q.id)); add(others.find((q) => q.r.r.id === best?.id), `has ${best?.[h.prize]} points for the ${PRIZE_NAME[h.prize].toLowerCase()}`); } }
      by(m.trial ? (r) => r.energy.cp0 / Math.cbrt(r.r.baseCda) : hilly ? climbing : sprintScore).slice(0, 3).forEach((q, i) => add(q, m.trial ? ["is the strongest rider here", "is one of the strongest here", "is one of the strongest here"][i] : hilly ? ["is the best climber here", "climbs with the best", "climbs with the best"][i] : ["is the fastest finisher here", "is very fast in a sprint", "is very fast in a sprint"][i]));
      return [...out].slice(0, 4).map(([r, why]) => el("li", {}, el("b", { textContent: r.r.name }), ` (${others.find((q) => q.r === r)!.team}) ${listed(why)}.`));
    };

    const views: Record<Page, () => { say: string; body: Node[] }> = {
      Course: () => {
        const map = el("canvas", { width: 760, height: 760 }), prof = el("canvas", { width: 1400, height: 230 }), marks = m.trial ? checkMarks(course) : segmentMarks(course, pts), g = map.getContext("2d")!; g.scale(2, 2); drawMap(g, course, fitMap(course, 380, 380), marks, 380); drawProfile(prof.getContext("2d")!, course, marks, 1400, 230);
        const laps = m.laps, total = course.length * laps, sprints = pts.filter((s) => s.type === "sprint").length * laps, climbs = pts.filter((s) => s.type === "kom").length * laps, high = `${Math.round(up * (crit ? 1 : laps) * (imperial ? 3.28084 : 1)).toLocaleString("en-US")} ${imperial ? "ft" : "m"}`;
        const facts = (k: string, v: string) => el("div", {}, el("dt", { textContent: k }), el("dd", { textContent: v })), what = (s: Segment) => (s.type === "sprint" ? `${SPRINT_POINTS[0]} points${s.bonusSeconds ? `, ${s.bonusSeconds.join(", ")} seconds` : ""}` : `${CLIMB_POINTS[0]} climbers' points`), bells = critSprints(m.minutes, course.length / 1000);
        const lines = m.trial ? course.d.timeChecks.map((km, i) => [`Time check ${i + 1}`, dist(km * 1000), ""]) : pts.map((s) => [s.name, crit ? "at the line" : dist(s.atKm * 1000), what(s)]);
        const say = m.trial ? `${dist(total)} against the clock. No drafting and no tactics. Start hard, but leave something for the last mile.` : crit ? `${m.minutes} minutes on a ${dist(course.length)} lap. ${bells ? `Expect ${bells === 1 ? "one bonus sprint" : `about ${bells} bonus sprints`}, and listen for the bell.` : "No bonus sprints today."} Stay near the front, because every corner strings it out.` : `${dist(total)}${laps > 1 ? `, ${laps} laps` : ""}. ${pts.length ? `${listed([...(sprints ? [count(sprints, "sprint")] : []), ...(climbs ? [count(climbs, "climb").toLowerCase()] : [])])} with points. ` : ""}${hilly ? "It never lets up, so eat early and be in front before the hills." : "It is flat, so the wind and the corners do the damage."}`;
        return { say: say.replace(/^(.)/, (c) => c.toUpperCase()), body: [el("div", { className: "course" }, map, el("div", {}, el("dl", {}, facts(crit ? "Race" : "Distance", crit ? `${m.minutes} min` : dist(total)), ...(crit ? [facts("Lap", dist(course.length))] : laps > 1 ? [facts("Laps", `${laps}`)] : []), facts(crit ? "Climbing per lap" : "Climbing", high)), el("p", { textContent: m.weather }), prof, el("ul", { className: "lines" }, ...lines.map(([a, b, c], i) => el("li", { className: m.trial ? "check" : pts[i].type }, el("b", { textContent: a }), el("span", { textContent: b }), el("span", { textContent: c }))), ...(!m.trial && !crit && laps > 1 && pts.length ? [el("li", { textContent: "Distances are for each lap." })] : []))))] };
      },
      Plan: () => {
        const g = t?.teams[0].goal, row = (label: string, x: HTMLElement) => el("label", { className: "row" }, label, x), change = (f: () => void) => { f(); again(); }, plans = t ? (Object.keys(TODAY) as Plan[]) : DAY_PLANS, rivals = watch();
        const race = t && g ? [el("section", {}, el("h3", { textContent: "Goal for the whole race" }), row("Team goal", select((Object.keys(AIM_NAME) as Aim[]).map((a) => [a, AIM_NAME[a]]), g.aim, (a) => change(() => setAim(t, a)))), row("Jersey to chase", select<Prize | null>([null, ...PRIZES.filter((p) => onOffer(raceBook(t.stages), p) > 0)].map((p) => [p, p ? PRIZE_NAME[p] : "None"]), g.prize ?? null, (p) => change(() => setPrize(t, p)))), ...(us.hunt ? [el("p", { textContent: us.hunt.why })] : g.prize ? [el("p", { textContent: `The ${PRIZE_NAME[g.prize].toLowerCase()} can no longer be won.` })] : []))] : [];
        const today = el("section", {}, el("h3", { textContent: "Goal for today" }), ...(m.trial ? [el("p", { textContent: us.guard ? `${us.guard.r.id ? `${us.guard.r.name} rides` : "You ride"} for the overall, so every second counts. The rest go for the best time they can.` : "The best time each of us can do." })] : [row("Today", select(plans.map((p) => [p, `${TODAY[p]}${p === us.suggested ? " (suggested)" : ""}`]), us.plan, (p) => { changePlan(us, p, role); draw(); })), el("p", { textContent: us.plan === us.suggested ? us.why : `Your call. ${us.leader.r.id ? `We ride for ${us.leader.r.name}.` : "We ride for you."}` })]));
        return { say: m.trial ? "Nobody can help you out there. Ride your own pace, and don't look at anybody else's." : `Today we ${{ sprint: "want a sprint", break: "want somebody in the break", late: "wear them down and go late", climb: "make the climbs hurt", save: "save our legs" }[us.plan]}. ${us.leader.r.id ? `${us.leader.r.name} is the one we ride for.` : "You are the one we ride for."}`, body: [el("div", { className: "two" }, today, ...race, el("section", { className: "all" }, el("h3", { textContent: "Riders to watch" }), el("ul", {}, ...rivals)))] };
      },
      Riders: () => {
        const list = jobs(us, m.trial), all = t?.results.length ? overall(t) : null, place = (q: Racer) => { const i = all!.findIndex((x) => x.id === q.r.id); return i < 0 ? "" : ordinal(i + 1); }, sprint = (q: Racer) => (q.energy.peak - q.energy.cp0) / 1.12 + q.energy.cp0, mine = list.get(us.riders.find((q) => !q.r.id)!)!;
        const table = el("table", {}, el("thead", {}, el("tr", {}, ...["Rider", "Type", "Threshold", "5 seconds", ...(all ? ["Overall"] : []), "Job today"].map((x) => el("th", { textContent: x })))), el("tbody", {}, ...us.riders.map((q) => el("tr", { className: q.r.id ? "" : "me" }, ...[name(q), q.r.id ? SPECIALTY_NAME[q.specialty] : "", `${Math.round(q.energy.cp0)} W`, `${Math.round(sprint(q))} W`, ...(all ? [place(q)] : [])].map((x) => el("td", { textContent: x })), el("td", { className: "job" }, el("b", { textContent: list.get(q)!.title }), el("span", { textContent: list.get(q)!.text }))))));
        const pick = el("div", { className: "jobs" }, ...JOB.map(([r, label, note]) => { const b = el("button", { className: r === role ? "on" : "" }, el("b", { textContent: label }), el("small", { textContent: note })); b.ariaPressed = `${r === role}`; b.onclick = () => { if (r === role) return; role = r; again(); }; return b; }));
        return { say: `Your job: ${mine.text.replace(/^(.)/, (c) => c.toLowerCase())}`, body: [...(m.trial ? [] : [el("h3", { textContent: "What do you want to do today?" }), pick]), table] };
      },
      Standings: () => {
        if (!t) return { say: "One race, one winner. Nobody is saving anything for tomorrow.", body: [el("h3", { textContent: "Riders to watch" }), el("ul", {}, ...watch())] };
        if (!t.results.length) return { say: "Everybody starts level today. This is what each team came for.", body: [el("div", { className: "standings" }, goals(t))] };
        const all = overall(t), ids = us.riders.map((q) => q.r.id), best = all.findIndex((q) => ids.includes(q.id)), who = (id: number) => (id ? us.riders.find((q) => q.r.id === id)!.r.name : "You"), team = teamRanking(t).findIndex((q) => q.name === us.name) + 1;
        const jersey = PRIZES.map((p) => { const list = ranking(t, p), i = list.findIndex((q) => ids.includes(q.id)), what = p === "points" ? "green" : "the polka dots"; return i < 0 ? "" : i ? ` ${who(list[i].id)} ${list[i].id ? "is" : "are"} ${ordinal(i + 1)} for ${what}, ${list[0][p] - list[i][p]} behind.` : ` ${who(list[0].id)} ${list[0].id ? "leads" : "lead"} for ${what}.`; }).join(""), q = all[best];
        return { say: `${who(q.id)} ${q.id ? "is" : "are"} our best overall, ${best ? `${ordinal(best + 1)}${q.gap ? ` at ${clock(q.gap)}` : " on the same time"}` : "in yellow"}.${jersey} We are ${ordinal(team)} of ${t.teams.length} teams.`, body: [standings(t)] };
      },
    };
    const draw = () => {
      const v = views[page](); tabs.replaceChildren(...PAGES.map((p) => { const b = el("button", { textContent: p, className: p === page ? "on" : "" }); b.onclick = () => { page = p; draw(); }; return b; })); screen.replaceChildren(...v.body); screen.scrollTop = 0; said.textContent = v.say; next.hidden = page === "Standings";
    };
    next.onclick = () => { page = PAGES[PAGES.indexOf(page) + 1]; draw(); }; start.onclick = () => { node.remove(); go({ role, teams }); };
    const art = el("div", { className: "cabin" }); art.innerHTML = interior(m.wet, kit.base, kit.accent);
    const node = el("div", { className: "bus" }, art, el("div", { className: "tv" }, el("header", {}, el("div", {}, el("h1", { textContent: us.name }), el("p", { textContent: t ? `Stage ${stage} of ${t.stages.length}: ${m.title}` : m.title })), tabs), screen, el("footer", {}, el("i", { style: `background:linear-gradient(135deg,${kit.base} 50%,${kit.accent} 50%)` } as never), el("div", {}, el("small", { textContent: "Sports director" }), said), next, start)));
    draw(); root.append(node); next.focus();
  });
}
