import { account } from "../account/client";
import { priorities } from "../sim/jobs";
import { courseInfo, COURSES } from "../courses";
import type { DeviceHub } from "../devices/hub";
import { BIKES } from "../sim/bikes";
import { Course } from "../sim/course";
import { buildField, dress, FIELD_LIMITS, type Team } from "../sim/field";
import { PRIZE_NAME } from "../sim/prizes";
import { CRIT_MINUTES, LEVEL_NAME, LEVELS, type Level } from "../sim/levels";
import { makeRider } from "../sim/ride";
import { createTour, deleteTour, ensureGoals, goalOf, jerseys, loadTours, nextStage, overall, ranking, riderOf, saveTour, teamRanking, type Stage, type Tour } from "../sim/tour";
import { clock, el, gapText, ordinal } from "./dom";
import { table } from "./results";
import type { Settings } from "./settings";

const JERSEY = { leader: "Yellow", points: "Green", kom: "Polka dot" }, who = (t: Tour, id: number) => (id ? riderOf(t, id).name : "You");
export const stageTitle = (q: Stage) => courseInfo(q.course)?.title ?? q.course;
function stageLength(q: Stage, miles: boolean) { const c = courseInfo(q.course); if (c?.crit) return `${q.minutes} minutes`; const km = (c?.km ?? 0) * q.laps; return `${q.laps > 1 ? `${q.laps} laps, ` : ""}${(miles ? km / 1.609344 : km).toFixed(1)} ${miles ? "mi" : "km"}`; }
const kind = (q: Stage) => (courseInfo(q.course)?.crit ? "Criterium" : q.mode === "race" ? "Time trial" : "Road race");
export const progress = (t: Tour) => { const q = nextStage(t); return q ? `Stage ${t.results.length + 1} of ${t.stages.length} is next: ${stageTitle(q)}` : `Finished. ${who(t, overall(t)[0].id)} won.`; };

/** What the player's own team is after. Rivals keep their plans to themselves. */
export function goals(t: Tour, us?: Team) {
  const g = us?.goal ?? goalOf(t, 0)!, line = (what: string, id: number | null) => ({ me: id === 0, cells: [what, id === null ? "Whoever suits the day" : who(t, id)] });
  const list: [string, number | null][] = us?.goal ? priorities(us).map((p) => [p.title, p.rider ? p.rider.r.id : null]) : [...(g.aim === "stages" ? [["Stage wins", null] as [string, null]] : [["The overall", g.gc] as [string, number]]), ...(g.aim === "both" ? [["Sprint finishes", g.fast] as [string, number]] : []), ...(g.prize && g.hunters ? [[PRIZE_NAME[g.prize], g.hunters[g.prize]] as [string, number]] : [])];
  return table(["", "Goal", "Rider"], list.map(([what, id], i) => { const q = line(what, id); return { ...q, cells: [`${i + 1}`, ...q.cells] }; }));
}

type View = "Overall" | "Points" | "Mountains" | "Teams" | "Goals";
/** Standings with a button for each classification. Shows the first `top` riders, and the player. */
export function standings(t: Tour, us?: Team, top = 10) {
  const box = el("div", { className: "standings" }), all = overall(t), wears = jerseys(t), holder = (id: number) => { const k = wears.get(id); return k ? JERSEY[k] : ""; };
  const show = (v: View) => {
    const cut = <T extends { id: number }>(list: T[]) => list.map((q, i) => ({ q, i })).filter(({ q, i }) => i < top || q.id === 0), marks = v === "Points" ? "points" : "climb";
    const body = v === "Overall" ? table(["", "Rider", "Team", "Time", "Jersey"], cut(all).map(({ q, i }) => ({ me: !q.id, cells: [`${i + 1}`, who(t, q.id), riderOf(t, q.id).team, i ? (q.gap ? gapText(q.gap) : "same time") : clock(q.time), holder(q.id)] })))
      : v === "Goals" ? goals(t, us)
      : v === "Teams" ? table(["", "Team", "Time"], teamRanking(t).map((q, i) => ({ me: q.name === riderOf(t, 0).team, cells: [`${i + 1}`, q.name, i ? gapText(q.gap) : clock(q.time)] })))
      : ranking(t, marks).length ? table(["", "Rider", "Team", "Points"], cut(ranking(t, marks)).map(({ q, i }) => ({ me: !q.id, cells: [`${i + 1}`, who(t, q.id), riderOf(t, q.id).team, `${q[marks]}`] }))) : el("p", { textContent: "Nobody has scored yet." });
    box.replaceChildren(el("div", { className: "tabs" }, ...(["Overall", "Points", "Mountains", "Teams", ...(t.teams[0].goal ? ["Goals"] : [])] as View[]).map((n) => { const b = el("button", { textContent: n, className: n === v ? "on" : "" }); b.onclick = () => show(n); return b; })), body);
  };
  show("Overall"); return box;
}

export const select = <T,>(opts: [T, string][], now: T, set: (v: T) => void) => { const x = el("select"); opts.forEach(([v, t], i) => x.append(el("option", { value: `${i}`, textContent: t, selected: v === now }))); x.onchange = () => set(opts[+x.value][0]); return x; };
const usual = (course: string, level: Level, mode: Stage["mode"]): Stage => { const c = courseInfo(course)!; return { course, mode: c.crit ? "road" : mode, laps: mode === "race" ? 1 : c.laps?.[level] ?? 1, minutes: c.crit ? CRIT_MINUTES[level] : 0 }; };

const [FEWEST, MOST] = FIELD_LIMITS.teams, [SMALL, LARGE] = FIELD_LIMITS.riders, upTo = (from: number, to: number, what: string) => Array.from({ length: to - from + 1 }, (_, i): [number, string] => [from + i, `${from + i} ${what}`]);
/** Choices that keep the field no larger than the game can handle. */
export const teamCounts = (each: number) => upTo(FEWEST, Math.min(MOST, Math.floor(FIELD_LIMITS.most / each)), "teams"), ridersEach = (teams: number) => upTo(SMALL, Math.min(LARGE, Math.floor(FIELD_LIMITS.most / teams)), "riders");
/** How each level races, in a line. */
export const STYLE: Record<Level, string> = { cat5: "They attack all day and hardly work together.", cat4: "Plenty of attacks. Teams help each other now and then.", cat3: "Teams have a plan, and most riders stick to it.", cat2: "Longer attacks and well organised chases.", cat1: "Disciplined teams that waste very little.", pro: "Teams control the race and ride for their leader." };

export interface StageRaceOptions { /** Heading with the kinds of race, for the pages where one is still being chosen. */ top(): HTMLElement; open?: string; back(): void; start(t: Tour): void }
/** Make, choose and follow stage races, inside the race page. */
export function stageRaces(page: HTMLElement, s: Settings, hub: DeviceHub, o: StageRaceOptions) {
  page.className = "setup tour";
  const act = (text: string, f: () => void, cls = "") => { const b = el("button", { textContent: text, className: cls }); b.onclick = f; return b; };
  const head = (title: string, text: string) => el("header", {}, el("h1", { textContent: title }), el("p", { textContent: text })), foot = (...b: HTMLElement[]) => el("div", { className: "start" }, el("span", {}), ...b), hint = (t: string) => el("p", { className: "note", textContent: t });
  const erase = (t: Tour, after: () => void) => { const b = act("Delete", () => { if (b.textContent === "Delete") { b.textContent = "Delete for good"; return; } deleteTour(t.id); after(); }); return b; };
  const you = () => Object.assign(makeRider(0, s.name, { massKg: s.weightKg, heightM: s.heightM }, "tarmac-sl8", s.fit, s.ftp), { best: account.curve });

  function list() {
    const all = loadTours(); if (!all.length) return build(true);
    page.replaceChildren(o.top(), el("div", { className: "races" }, ...all.map((t) => el("div", {}, el("div", {}, el("b", { textContent: t.name }), el("small", { textContent: `${LEVEL_NAME[t.ability]}. ${progress(t)}` })), erase(t, list), act(nextStage(t) ? "Continue" : "Open", () => show(t), "main")))), hint(`Races are saved ${account.rider ? "with your login" : "in this browser"} after every stage, so you can spread one over days.`), foot(act("Back", o.back), act("New stage race", () => build(false), "go")));
  }

  function build(first: boolean) {
    let level = s.ability, tactics = s.tactics, teams = s.teams, each = s.perTeam, name = "Tour of Tampa Bay"; let days = COURSES.map((c) => usual(c.id, level, c.id === "prologue" ? "race" : "road")); const error = el("p", { className: "warn", hidden: true });
    const levels = LEVELS.map((l) => [l, LEVEL_NAME[l]] as [Level, string]), row = (label: string, input: HTMLElement) => el("label", { className: "row" }, label, input);
    const draw = () => {
      const title = el("input", { value: name, maxLength: 40 }); title.oninput = () => { name = title.value; };
      const stages = days.map((q, i) => {
        const c = courseInfo(q.course)!, swap = (j: number) => { [days[i], days[j]] = [days[j], days[i]]; draw(); }, up = act("↑", () => swap(i - 1)), down = act("↓", () => swap(i + 1)), drop = act("Remove", () => { days.splice(i, 1); draw(); });
        up.disabled = !i; down.disabled = i === days.length - 1; drop.disabled = days.length === 1; up.ariaLabel = `Move stage ${i + 1} earlier`; down.ariaLabel = `Move stage ${i + 1} later`; drop.ariaLabel = `Remove stage ${i + 1}`;
        return el("li", {}, select(COURSES.map((k) => [k.id, k.title]), q.course, (id) => { days[i] = usual(id, level, q.mode); draw(); }),
          c.crit ? el("span", { textContent: "Criterium" }) : select<Stage["mode"]>([["road", "Road race"], ["race", "Time trial"]], q.mode, (m) => { days[i] = usual(q.course, level, m); draw(); }),
          c.crit ? select([20, 30, 40, 45, 50, 60].map((n) => [n, `${n} minutes`]), q.minutes, (n) => { q.minutes = n; }) : select([1, 2, 3, 4, 5].map((n) => [n, stageLength({ ...q, laps: n }, s.imperial)]), q.laps, (n) => { q.laps = n; }),
          el("div", {}, up, down, drop));
      });
      page.replaceChildren(o.top(), error,
        el("div", { className: "cols" }, el("section", {}, el("h2", { textContent: "Race" }), row("Name", title), row("Teams", select(teamCounts(each), teams, (n) => { teams = n; draw(); })), row("Riders per team", select(ridersEach(teams), each, (n) => { each = n; draw(); })),
          row("Ability", select(levels, level, (l) => { days = days.map((q) => { const was = usual(q.course, level, q.mode), now = usual(q.course, l, q.mode); return { ...q, laps: q.laps === was.laps ? now.laps : q.laps, minutes: q.minutes === was.minutes ? now.minutes : q.minutes }; }); level = l; draw(); })), row("Strategy", select(levels, tactics, (l) => { tactics = l; draw(); })), hint(STYLE[tactics]),
          hint("The same riders race you every day. You choose your role on the team bus before each stage.")),
        el("section", { className: "wide" }, el("h2", { textContent: "Stages" }), el("ol", { className: "stages" }, ...stages), ...(days.length < 21 ? [act("Add a stage", () => { days.push(usual("north-loop", level, "road")); draw(); })] : []))),
        foot(act("Back", first ? o.back : list), act("Create race", create, "go")));
    };
    let busy = false; const create = async () => { if (busy) return; busy = true; await make(); busy = false; };
    const make = async () => {
      const seed = (Date.now() % 1e9) + 1, me = you(), file = await fetch(`courses/${days[0].course}/course.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null); if (!file) { error.hidden = false; error.textContent = "The course did not load. Check that the launcher window is still open, then try again."; return; }
      const field = buildField(me, s.role, level, new Course(file), seed, teams, each); dress(field, s.kit, seed);
      const t = createTour({ name: name.trim() || "Stage race", seed, ability: level, tactics, stages: days, bikes: { race: s.ttBike || s.bike, road: s.bike }, role: s.role }, field);
      if (saveTour(t) !== "saved") { error.hidden = false; error.textContent = "The browser has no room to save this race. Delete an old one, or save your unfinished ride from the home screen, then try again."; return; }
      void navigator.storage?.persist?.().catch(() => {}); show(t);
    };
    draw();
  }

  function show(t: Tour) {
    ensureGoals(t, you());
    const next = nextStage(t), all = overall(t), mine = all.findIndex((q) => q.id === 0), kinds = BIKES.filter((b) => (next?.mode === "road" ? b.kind !== "tt" : true));
    const stages = t.stages.map((q, i) => { const r = t.results[i], me = r?.rows.find((x) => x.id === 0); return el("li", { className: i === t.results.length ? "next" : "" }, el("b", { textContent: stageTitle(q) }), el("small", { textContent: `${kind(q)}, ${stageLength(q, s.imperial)}` }), el("span", { textContent: r ? `${who(t, r.rows[0].id)} won${me && me.place > 1 ? `, you were ${ordinal(me.place)}` : ""}` : i === t.results.length ? "Next" : "" })); });
    const ahead = next ? [el("h2", { textContent: `Stage ${t.results.length + 1}: ${stageTitle(next)}` }), el("label", { className: "row wide" }, "Bike", select(kinds.map((b) => [b.id, `${b.brand} ${b.model}${b.kind === "tt" ? " (time trial)" : ""}`]), t.bikes[next.mode], (b) => { t.bikes[next.mode] = b; saveTour(t); })),
      hint("Your director has the plan and your role ready on the team bus."), hint(`${hub.slots.trainer ? "Your trainer is paired." : "No trainer is paired. You can pair one on the home screen."} The stage counts once you cross the line. If you stop early, you ride it again.`)] : [el("h2", { textContent: "Final result" }), el("p", { textContent: `${who(t, all[0].id)} won the race.${mine > 0 ? ` You finished ${ordinal(mine + 1)} overall.` : ""}` })];
    page.replaceChildren(head(t.name, `${LEVEL_NAME[t.ability]}, ${t.stages.length} ${t.stages.length > 1 ? "stages" : "stage"}. ${mine >= 0 ? `You are ${ordinal(mine + 1)}${mine ? `, ${all[mine].gap ? `${clock(all[mine].gap)} behind` : "on the same time as"} ${who(t, all[0].id)}` : " and in yellow"}.` : "You start with everyone on the same time."}`),
      el("div", { className: "cols" }, el("section", {}, ...ahead), el("section", {}, el("h2", { textContent: "Stages" }), el("ol", { className: "done" }, ...stages)), ...(t.results.length ? [el("section", {}, el("h2", { textContent: "Standings" }), standings(t))] : [])),
      foot(act("Back", list), ...(next ? [act(`Ride stage ${t.results.length + 1}`, () => o.start(t), "go")] : [])));
  }

  const start = o.open ? loadTours().find((t) => t.id === o.open) : undefined; if (start) show(start); else list();
}
