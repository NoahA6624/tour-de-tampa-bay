import { account } from "../account/client";
import { COURSES, type CourseInfo } from "../courses";
import { DeviceHub, type Role } from "../devices/hub";
import { bikeById, BIKES } from "../sim/bikes";
import { ABILITY, CRIT_MINUTES, LEVEL_NAME, LEVELS, type Level } from "../sim/levels";
import { loadTours, nextStage, type Tour } from "../sim/tour";
import { describe, liveWeather, WEATHER_NAME, type Weather, type WeatherChoice } from "../sim/weather";
import { TEAM_KITS } from "../world/kits";
import { logo } from "../world/logos";
import { accountPage } from "./account";
import { el } from "./dom";
import { softwareRendering } from "./graphics";
import routes from "./routes.json";
import { saveSettings, type RaceType, type Settings } from "./settings";
import { progress, ridersEach, select, stageRaces, STYLE, teamCounts } from "./stagerace";

const LB = 2.20462, INCH = 0.0254;
export type Choice = { go: "ride" | "preview" } | { go: "stage"; tour: Tour };
const TYPES: [RaceType, string, string][] = [["road", "Road race", "Everybody starts together"], ["crit", "Criterium", "Short laps and bonus sprints"], ["trial", "Time trial", "You against the clock"], ["stage", "Stage race", "Several days, one overall winner"]];
const suits = (t: RaceType | "free", c: CourseInfo) => t === "free" || (t === "crit") === !!c.crit;

/** Everything before the start: the home screen, a free ride, a race, and the rider's own page. Resolves with what to start. */
export function showMenu(root: HTMLElement, s: Settings, hub: DeviceHub, recover: (() => void) | null, race?: string): Promise<Choice> {
  return new Promise((go) => {
    const page = el("div", { className: "setup" }), save = () => saveSettings(s), slow = softwareRendering();
    let draw = () => {}, now: Weather | null | undefined; liveWeather().then((w) => { now = w; }, () => { now = null; }).finally(() => { const p = page.querySelector(".sky"); if (p) p.textContent = sky(); });
    const sky = () => now === undefined ? "Checking the weather…" : now ? `Now in St. Pete: ${describe(now, s.imperial)}. Data: Open-Meteo.com` : "The weather service did not answer, so it will be a clear day.";
    const leave = (c: Choice) => { save(); clearInterval(timer); hub.onChange = () => {}; page.remove(); go(c); };
    const show = (f: () => void) => { draw = f; page.className = "setup"; f(); page.scrollTop = 0; };
    const act = (text: string, f: () => void, cls = "") => { const b = el("button", { textContent: text, className: cls }); b.onclick = f; return b; };
    const row = (label: string, input: HTMLElement, wide = false) => el("label", { className: wide ? "row wide" : "row" }, label, input), hint = (t: string, cls = "note") => el("p", { className: cls, textContent: t }), part = (title: string, ...kids: (Node | string)[]) => el("section", {}, el("h2", { textContent: title }), ...kids);
    const head = (title: string, text: string) => el("header", {}, el("h1", { textContent: title }), el("p", { textContent: text })), foot = (...b: HTMLElement[]) => el("div", { className: "start" }, el("span", {}), ...b);
    const num = (get: () => number, set: (v: number) => void, min: number, max: number) => { const i = el("input", { type: "number", min: `${min}`, max: `${max}`, step: "any", value: `${+get().toFixed(1)}` }); i.onchange = () => { const v = Number(i.value); if (i.value !== "" && Number.isFinite(v)) set(Math.min(max, Math.max(min, v))); i.value = `${+get().toFixed(1)}`; save(); }; return i; };
    const pick = <K extends keyof Settings>(k: K, opts: [Settings[K], string][], redraw = false) => select(opts, s[k], (v) => { s[k] = v; save(); if (redraw) draw(); });
    const tick = (k: "ttKit" | "softDraft" | "slowCorners" | "autoSteer" | "graph") => { const i = el("input", { type: "checkbox", checked: s[k] }); i.onchange = () => { s[k] = i.checked; save(); draw(); }; return i; };
    const beats = () => { const i = el("input", { type: "number", min: "100", max: "230", value: s.maxHr ? `${s.maxHr}` : "" }), show = () => { i.value = s.maxHr ? `${s.maxHr}` : ""; }; i.onchange = () => { const v = Math.round(Number(i.value)); if (i.value === "" && !i.validity.badInput) s.maxHr = 0; else if (v > 0) s.maxHr = Math.min(230, Math.max(100, v)); show(); save(); }; return i; };
    const far = (km: number) => `${(s.imperial ? km / 1.609344 : km).toFixed(1)} ${s.imperial ? "mi" : "km"}`, high = (m: number) => `${Math.round(s.imperial ? m * 3.28084 : m)} ${s.imperial ? "ft" : "m"}`;

    /** One card for each course that suits this kind of ride. */
    const cards = (type: RaceType | "free") => {
      const list = COURSES.filter((c) => suits(type, c)); if (!list.some((c) => c.id === s.course)) s.course = list[0].id;
      return el("div", { className: "routes" }, ...list.map((c) => {
        const b = el("button", { className: c.id === s.course ? "on" : "" }), art = el("span", { className: "shot" }); b.ariaPressed = `${c.id === s.course}`;
        art.style.backgroundImage = `url(home/${c.id}.jpg)`; art.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><path class="under" d="${routes[c.id as keyof typeof routes].path}"/><path d="${routes[c.id as keyof typeof routes].path}"/></svg>`;
        b.append(art, el("b", { textContent: c.title }), el("small", { textContent: `${far(c.km)}${c.crit ? " a lap" : ""}, ${high(c.km * c.up)} of climbing` })); b.onclick = () => { s.course = c.id; save(); draw(); }; return b;
      }));
    };
    const conditions = () => {
      const from: [number, string][] = [[0, "North"], [45, "North-east"], [60, "East-north-east"], [90, "East"], [135, "South-east"], [180, "South"], [225, "South-west"], [270, "West"], [315, "North-west"]], k = s.imperial ? 2.23694 : 3.6;
      return part("Weather", row("Weather", pick("weather", Object.entries(WEATHER_NAME) as [WeatherChoice, string][], true)), ...(s.weather === "live" ? [hint(sky(), "note sky")] : [row(`Wind (${s.imperial ? "mph" : "km/h"})`, num(() => s.windMs * k, (v) => { s.windMs = v / k; }, 0, s.imperial ? 30 : 50)), row("Wind from", pick("windFrom", from))]));
    };

    /** The strip along the bottom of the home screen. */
    const sensors = () => {
      if (!DeviceHub.supported) return el("div", { className: "sensors none" }, hint("This browser has no Bluetooth. Open the game in Chrome or Edge to pair your trainer. You can still ride with the arrow keys."));
      const err = hint("", "err"), tiles = ([["trainer", "Smart trainer", "W"], ["power", "Power meter", "W"], ["hr", "Heart rate", "bpm"], ["cadence", "Cadence", "rpm"]] as [Role, string, string][]).map(([role, name, unit]) => {
        const d = hub.slots[role], b = act(d ? "Remove" : "Pair", async () => {
          if (hub.slots[role]) return hub.forget(role); b.disabled = true; let text = ""; try { await hub.pair(role); } catch (e) { if ((e as Error).name !== "NotFoundError") { text = `${name} did not connect: ${(e as Error).message} Wake it up, close other apps using it, then try again.`; hub.forget(role); } } draw(); const p = page.querySelector(".err"); if (p) p.textContent = text;
        }); b.ariaLabel = `${d ? "Remove" : "Pair"} ${name.toLowerCase()}`;
        return el("div", { className: d?.connected ? "dev live" : "dev" }, el("span", {}, el("b", { textContent: name }), el("small", { textContent: d ? `${d.name}, ${d.connected ? "connected" : "reconnecting"}${role === "trainer" && d.connected && !hub.controllable ? ", power only" : ""}` : "Not paired" })), el("span", { className: "num" }, el("i", {}), el("small", { textContent: d?.connected ? unit : "" })), b);
      });
      return el("div", { className: "sensors" }, err, ...tiles);
    };

    /** Who is riding. Opens the sign-in page or the rider's own page. */
    const chip = () => { const name = account.rider?.name, b = act("", () => show(login), name ? "chip" : ""); b.append(...(name ? [el("i", { textContent: [...name][0].toUpperCase() })] : []), el("span", { textContent: name ?? "Sign in" })); if (name) b.ariaLabel = `Rider page of ${name}`; return b; };
    const login = () => accountPage(page, s, { back: () => show(home), edit: () => show(rider) });
    const home = () => {
      page.className = "setup home"; const going = loadTours().find(nextStage), big = (title: string, text: string, f: () => void) => { const b = act("", f, "big"); b.append(el("b", { textContent: title }), el("small", { textContent: text })); return b; };
      page.replaceChildren(el("header", {}, el("h1", { innerHTML: "Tour of<br>Tampa Bay" }), el("nav", {}, ...(recover ? [act("Save unfinished ride", recover)] : []), act("Rider and bike", () => show(rider)), ...(account.service ? [chip()] : []))),
        ...(slow ? [hint("This browser is not using your graphics card, so the ride will be very slow. In Chrome, open chrome://settings/system (in Edge, edge://settings/system), turn on graphics acceleration and relaunch the browser.", "warn")] : []),
        el("main", {}, big("Ride", "Pick a route and go", () => show(ride)), big("Race", going ? `${going.name}: ${progress(going).replace(/^Stage/, "stage")}` : "Road race, criterium, time trial or stage race", () => show(races))), sensors());
    };

    const ride = () => {
      page.replaceChildren(head("Ride", "Pick a route. Ride it alone or with company."), cards("free"),
        el("div", { className: "cols" }, part("Company", row("Riders with you", select(Array.from({ length: 10 }, (_, i) => [i, i ? `${i}` : "None, ride alone"]), s.partners, (v) => { s.partners = v; save(); draw(); })), ...(s.partners ? [row("Their effort (W/kg)", num(() => s.partnerWkg, (v) => { s.partnerWkg = v; }, 1, 6))] : [])),
          part("Bike", row("Bike", select([[false, bikeName(s.bike)], ...(s.ttBike ? [[true, bikeName(s.ttBike)] as [boolean, string]] : [])], s.aeroRide && !!s.ttBike, (v) => { s.aeroRide = v; save(); draw(); }), true), ...(s.aeroRide && s.ttBike ? [hint("A time trial bike gets no draft and corners a little slower.")] : [])), conditions()),
        foot(act("Back", () => show(home)), act("Preview course", () => { s.mode = "free"; leave({ go: "preview" }); }), act("Ride", () => { s.mode = "free"; leave({ go: "ride" }); }, "go")));
    };

    const top = () => el("div", {}, head("Race", ""), el("div", { className: "types" }, ...TYPES.map(([t, name, text]) => { const b = act("", () => { s.type = t; save(); show(races); }, t === s.type ? "on" : ""); b.ariaPressed = `${t === s.type}`; b.append(el("b", { textContent: name }), el("small", { textContent: text })); return b; })));
    const races = (open?: string) => {
      if (s.type === "stage" || open) return stageRaces(page, s, hub, { top, open, back: () => show(home), start: (tour) => leave({ go: "stage", tour }) });
      const levels = LEVELS.map((l): [Level, string] => [l, LEVEL_NAME[l]]), trial = s.type === "trial", crit = s.type === "crit", route = cards(s.type), c = COURSES.find((q) => q.id === s.course)!, mine = s.ftp / s.weightKg;
      page.replaceChildren(top(), route,
        el("div", { className: "cols" },
          part("Race", crit ? row("Length", select([[0, `${CRIT_MINUTES[s.ability]} minutes (usual)`], ...[20, 30, 45, 60].map((n): [number, string] => [n, `${n} minutes`])], s.minutes, (v) => { s.minutes = v; save(); })) : row("Laps", select(Array.from({ length: 10 }, (_, i) => [i + 1, `${i + 1}${i ? " laps" : " lap"}, ${far(c.km * (i + 1))}`]), s.laps, (v) => { s.laps = v; save(); })),
            row("Teams", select(teamCounts(s.perTeam), s.teams, (v) => { s.teams = v; save(); draw(); })), row("Riders per team", select(ridersEach(s.teams), s.perTeam, (v) => { s.perTeam = v; save(); draw(); })), hint(`${s.teams * s.perTeam} riders, you included.`)),
          part("Rivals", row("Ability", pick("ability", levels, true)), hint(`The average rider holds ${ABILITY[s.ability].cp.toFixed(1)} W/kg at threshold. You hold ${mine.toFixed(1)}.`), ...(trial ? [] : [row("Strategy", pick("tactics", levels, true)), hint(STYLE[s.tactics])])),
          conditions()),
        foot(act("Back", () => show(home)), act("Preview course", () => { s.mode = "free"; leave({ go: "preview" }); }), act("Start race", () => { s.mode = trial ? "race" : "road"; leave({ go: "ride" }); }, "go")));
    };

    const bikeName = (id: string) => { const b = bikeById(id); return `${b.brand} ${b.model}`; };
    const rider = () => {
      const imp = s.imperial, kinds = { "all-round": "All-round", aero: "Aero", climbing: "Climbing", tt: "Time trial" };
      const kits = el("div", { className: "kits" }, ...TEAM_KITS.map((k) => { const b = el("button", { className: k.id === s.kit ? "on" : "" }), art = el("span", {}); art.style.background = `linear-gradient(135deg,${k.base} 58%,${k.accent} 58%)`; const badge = (src: string) => art.append(el("img", { src, alt: "" })); if (k.emblem) badge(`emblems/${k.emblem}.svg`); else void logo(k.id).then((p) => { if (p) badge(p.src); }); b.ariaPressed = `${k.id === s.kit}`; b.append(art, el("small", { textContent: k.name })); b.onclick = () => { s.kit = k.id; save(); draw(); }; return b; }));
      page.replaceChildren(head("Rider and bike", `Used for every ride and race. Kept ${account.rider ? "with your login" : "in this browser"}.`),
        el("div", { className: "cols" }, part("Rider", row("Units", pick("imperial", [[true, "Miles, pounds"], [false, "Kilometres, kilos"]], true)),
          row(`Weight (${imp ? "lb" : "kg"})`, imp ? num(() => s.weightKg * LB, (v) => { s.weightKg = v / LB; }, 80, 330) : num(() => s.weightKg, (v) => { s.weightKg = v; }, 36, 150)),
          row(`Height (${imp ? "in" : "cm"})`, imp ? num(() => s.heightM / INCH, (v) => { s.heightM = v * INCH; }, 54, 84) : num(() => s.heightM * 100, (v) => { s.heightM = v / 100; }, 137, 213)),
          row("Threshold power (W)", num(() => s.ftp, (v) => { s.ftp = v; }, 60, 550)), row("Maximum heart rate (optional)", beats()), hint("Sets the heart rate zones in the ride report.")),
          part("Bikes", row("Road bike", pick("bike", BIKES.filter((b) => b.kind !== "tt").map((b) => [b.id, `${bikeName(b.id)} (${kinds[b.kind].toLowerCase()})`])), true),
            row("Time trial bike", pick("ttBike", [...BIKES.filter((b) => b.kind === "tt").map((b): [string, string] => [b.id, bikeName(b.id)]), ["", "None, use my road bike"]], true), true),
            s.ttBike ? row("Time trial position", pick("fit", [["amateur", "Typical amateur"], ["pro", "Wind-tunnel pro"]])) : row("Aero suit and TT helmet", tick("ttKit")), hint(s.ttBike ? "Road races and criteriums are always on the road bike." : "The suit and helmet are for riding against the clock. You hold a full tuck and get no draft.")),
          part("Trainer", row("Difficulty", pick("difficulty", [[1, "100% (real gradient)"], [0.75, "75%"], [0.5, "50%"], [0.25, "25%"], [0, "Flat"]])), row("Feel the draft", tick("softDraft")), hint("With this on, the trainer eases off when you sit on a wheel, and you need a bigger gear. A headwind always makes it harder. A tailwind only makes you faster on screen.")),
          part("Game", row("Automatic steering", tick("autoSteer")), hint("The bike follows wheels and goes round slower riders by itself. The left and right arrows still work."), row("Slow down for corners", tick("slowCorners")), hint("Off, everybody takes corners at full speed. On, all riders brake for them, and the back of the bunch has to sprint out of every bend."), row("Power graph while riding", tick("graph")), row("Graphics", pick("quality", [["low", "Low (720p)"], ["medium", "Medium (900p)"], ["high", "High (Full HD)"]])))),
        part("Jersey", kits), foot(act("Done", () => show(home), "go")));
    };

    hub.onChange = () => { if (draw === home) page.querySelector(".sensors")?.replaceWith(sensors()); };
    const timer = setInterval(() => { const v = [hub.slots.trainer && hub.power, hub.slots.power && hub.power, hub.hr, hub.cadence]; page.querySelectorAll(".sensors .num i").forEach((b, i) => { const t = page.querySelectorAll(".sensors .dev")[i].classList.contains("live") && v[i] !== null && v[i] !== undefined ? `${Math.round(v[i] as number)}` : ""; if (b.textContent !== t) b.textContent = t; }); }, 500);
    if (race) show(() => races(race)); else show(home); root.append(page);
  });
}
