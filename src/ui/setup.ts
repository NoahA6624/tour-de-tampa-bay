import { DeviceHub, type Role } from "../devices/hub";
import { BIKES } from "../sim/bikes";
import { DAY_PLANS, PLAN_NAME, ROLE_NAME, type Plan, type Role as RaceRole } from "../sim/field";
import { CRIT_MINUTES, LEVEL_NAME, LEVELS } from "../sim/levels";
import { KITS } from "../world/kits";
import { describe, liveWeather, WEATHER_NAME, type Weather, type WeatherChoice } from "../sim/weather";
import { loadTours, nextStage } from "../sim/tour";
import { el } from "./dom";
import { softwareRendering } from "./graphics";
import { progress } from "./stagerace";
import { saveSettings, type Settings } from "./settings";

const LB = 2.20462;

/** Resolves with what the rider chose to do. */
export function showSetup(root: HTMLElement, s: Settings, hub: DeviceHub, courses: { id: string; name: string; crit?: boolean }[], recover: (() => void) | null): Promise<"ride" | "preview" | "tour"> {
  return new Promise((go) => {
    const slow = softwareRendering() ? el("p", { className: "warn", textContent: "This browser is not using your graphics card, so the ride will be very slow. In Chrome, open chrome://settings/system (in Edge, edge://settings/system), turn on graphics acceleration and relaunch the browser." }) : null;
    let now: Weather | null | undefined; liveWeather().then((w) => { now = w; }, () => { now = null; }).finally(() => { const p = page.querySelector(".sky"); if (p) p.textContent = sky(); });
    const sky = () => now === undefined ? "Checking the weather…" : now ? `Now in St. Pete: ${describe(now, s.imperial)}. Data: Open-Meteo.com` : "The weather service did not answer, so it will be a clear day.";
    const page = el("div", { className: "setup" }), draw = () => {
      page.replaceChildren();
      const row = (label: string, input: HTMLElement, wide = false) => el("label", { className: wide ? "row wide" : "row" }, label, input);
      const save = () => saveSettings(s);
      const num = (get: () => number, set: (v: number) => void, min: number, max: number, _step: number) => { const i = document.createElement("input"); i.type = "number"; i.min = `${min}`; i.max = `${max}`; i.step = "any"; i.value = `${+get().toFixed(1)}`; i.onchange = () => { const v = Number(i.value); if (i.value !== "" && Number.isFinite(v)) set(Math.min(max, Math.max(min, v))); i.value = `${+get().toFixed(1)}`; save(); }; return i; };
      const pick = <K extends keyof Settings>(k: K, opts: [Settings[K], string][], redraw = false) => { const x: HTMLSelectElement = document.createElement("select"); opts.forEach(([v, t], i) => x.append(el("option", { value: `${i}`, textContent: t, selected: v === s[k] }))); x.onchange = () => { s[k] = opts[+x.value][0]; save(); if (redraw) draw(); }; return x; };
      const tick = (k: "ttKit" | "feelDraft" | "cornerBraking") => { const i = document.createElement("input"); i.type = "checkbox"; i.checked = s[k]; i.onchange = () => { s[k] = i.checked; save(); }; return i; };
      const crit = !!courses.find((c) => c.id === s.course)?.crit; if (crit && s.mode === "race") s.mode = "road";
      const road = s.mode === "road"; if (road && BIKES.find((b) => b.id === s.bike)?.kind === "tt") s.bike = "tarmac-sl8";
      const levels = LEVELS.map((l) => [l, LEVEL_NAME[l]] as [typeof l, string]), hint = (t: string) => el("p", { className: "note", textContent: t });
      const inch = 0.0254, imp = s.imperial, tt = BIKES.find((b) => b.id === s.bike)?.kind === "tt";
      const you = el("section", {}, el("h2", { textContent: "Rider" }),
        row("Units", pick("imperial", [[true, "Miles, pounds"], [false, "Kilometres, kilos"]], true)),
        row(`Weight (${imp ? "lb" : "kg"})`, imp ? num(() => s.weightKg * LB, (v) => { s.weightKg = v / LB; }, 80, 330, 0.5) : num(() => s.weightKg, (v) => { s.weightKg = v; }, 36, 150, 0.5)),
        row(`Height (${imp ? "in" : "cm"})`, imp ? num(() => s.heightM / inch, (v) => { s.heightM = v * inch; }, 54, 84, 0.5) : num(() => s.heightM * 100, (v) => { s.heightM = v / 100; }, 137, 213, 1)),
        row("Threshold power (W)", num(() => s.ftp, (v) => { s.ftp = v; }, 60, 550, 5)),
        row("Jersey", pick("kit", KITS.map((k) => [k.id, k.name]))));
      const kinds = { "all-round": "All-round", aero: "Aero", climbing: "Climbing", tt: "Time trial" };
      const bike = el("section", {}, el("h2", { textContent: "Bike" }), row("Bike", pick("bike", BIKES.filter((b) => !road || b.kind !== "tt").map((b) => [b.id, `${kinds[b.kind]}: ${b.brand} ${b.model}`]), true), true),
        ...(road ? [hint("Road bikes only in a mass start. You sit up when it is easy or sheltered, and get low when you work in the wind.")] : [tt ? row("TT position", pick("fit", [["amateur", "Typical amateur"], ["pro", "Wind-tunnel pro"]])) : row("Aero suit and TT helmet", tick("ttKit")),
        el("p", { className: "note", textContent: tt ? "Time-trial bikes get no draft, and corner a little slower." : "You sit up when it is easy or sheltered, and get low when you are working in the wind. With the aero suit you hold a full tuck, but get no draft." })]));
      const dir: [number, string][] = [[0, "North"], [45, "North-east"], [60, "East-north-east"], [90, "East"], [135, "South-east"], [180, "South"], [225, "South-west"], [270, "West"], [315, "North-west"]];
      const ride = el("section", {}, el("h2", { textContent: "Ride" }), row("Course", pick("course", courses.map((c) => [c.id, c.name]), true), true),
        row("Mode", pick("mode", [["road", crit ? "Criterium, 40 riders" : "Road race, 40 riders"], ...(crit ? [] : [["race", "Time trial"] as ["race", string]]), ["free", "Free ride with a group"]], true), true),
        ...(s.mode !== "free" ? [crit ? row("Race length", pick("minutes", [[0, `By ability (${CRIT_MINUTES[s.ability]} minutes)`], [20, "20 minutes"], [30, "30 minutes"], [45, "45 minutes"], [60, "60 minutes"]])) : row("Laps", num(() => s.laps, (v) => { s.laps = Math.round(v); }, 1, 20, 1)), row("Ability", pick("ability", levels, crit)), ...(road ? [row("Strategy", pick("tactics", levels)), row("Your role", pick("role", Object.entries(ROLE_NAME) as [RaceRole, string][])), row("How to win", pick("win", [["auto", "Let the director decide"], ...DAY_PLANS.map((p): [Plan, string] => [p, PLAN_NAME[p]])]), true), hint("Ability sets how strong the others are. Strategy sets how they race: Cat 5 attacks on impulse, Pro rides to a plan.")] : [hint("Ability sets the times you are up against.")])] : [row("Riders with you", num(() => s.partners, (v) => { s.partners = Math.round(v); }, 0, 9, 1)), row("Their effort (W/kg)", num(() => s.partnerWkg, (v) => { s.partnerWkg = v; }, 1, 6, 0.1))]),
        row("Weather", pick("weather", Object.entries(WEATHER_NAME) as [WeatherChoice, string][], true), true), ...(s.weather === "live" ? [el("p", { className: "note sky", textContent: sky() })] : [
        row(`Wind (${imp ? "mph" : "km/h"})`, num(() => s.windMs * (imp ? 2.23694 : 3.6), (v) => { s.windMs = v / (imp ? 2.23694 : 3.6); }, 0, imp ? 30 : 50, 1)), row("Wind from", pick("windFrom", dir))]),
        row("Brake for corners", tick("cornerBraking")), row("Graphics", pick("quality", [["low", "Low (720p)"], ["medium", "Medium (900p)"], ["high", "High (Full HD)"]])));
      const dev = el("section", {}, el("h2", { textContent: "Sensors and trainer" }));
      if (!DeviceHub.supported) dev.append(el("p", { className: "note", textContent: "This browser has no Bluetooth. Open the app in Chrome or Edge to pair your KICKR and sensors. You can still ride with the keyboard." }));
      else {
        const err = el("p", { className: "note err" });
        for (const [role, name] of [["trainer", "Smart trainer"], ["power", "Power meter"], ["hr", "Heart rate"], ["cadence", "Cadence"]] as [Role, string][]) {
          const d = hub.slots[role], live = role === "hr" ? hub.hr : role === "cadence" ? hub.cadence : hub.power, b = el("button", { textContent: d ? "Remove" : "Pair" });
          b.onclick = async () => { err.textContent = ""; if (d) return hub.forget(role); b.disabled = true; try { await hub.pair(role); } catch (e) { if ((e as Error).name !== "NotFoundError") { err.textContent = `${name} did not connect: ${(e as Error).message} Wake it up, close other apps using it, then try again.`; hub.forget(role); } } draw(); if (err.textContent) page.querySelector(".err")!.textContent = err.textContent; };
          dev.append(el("div", { className: "dev" }, el("span", {}, name, el("small", { textContent: d ? `${d.name}, ${d.connected ? "connected" : "reconnecting"}${role === "trainer" && d.connected && !hub.controllable ? ", power only" : ""}` : "Not paired" })), el("b", { className: "live num", textContent: d?.connected && live !== null ? `${Math.round(live)}` : "" }), b));
        }
        dev.append(err);
      }
      const pct: [number, string][] = [[1, "100% (real gradient)"], [0.75, "75%"], [0.5, "50%"], [0.25, "25%"], [0, "Flat"]];
      dev.append(row("Trainer difficulty", pick("difficulty", pct)), row("Feel the draft", tick("feelDraft")));
      const leave = (to: "ride" | "preview" | "tour") => { save(); clearInterval(timer); hub.onChange = () => {}; page.remove(); go(to); };
      const going = loadTours().find(nextStage), stages = el("button", { textContent: going ? "Continue" : "Set one up" }); stages.onclick = () => leave("tour");
      const band = el("div", { className: "band" }, el("div", {}, el("b", { textContent: going?.name ?? "Stage race" }), el("small", { textContent: going ? progress(going) : "Several courses in a row with overall standings and leader jerseys. It is saved after every stage, so you can spread it over days." })), stages);
      const start = el("button", { className: "go", textContent: "Ride" }); start.onclick = () => { leave("ride"); };
      const look = el("button", { textContent: "Preview course" }); look.onclick = () => { leave("preview"); };
      const bar = el("div", { className: "start" }, el("span", { textContent: hub.slots.trainer ? "Your trainer sets the power." : "No trainer paired: use the up and down arrows for power." })); if (recover) { const b = el("button", { textContent: "Save unfinished ride" }); b.onclick = recover; bar.append(b); } bar.append(look, start);
      page.append(el("header", {}, el("h1", { innerHTML: "Tour of<br>Tampa Bay" }), el("p", { textContent: "Race the real streets of St. Petersburg and Tampa." })), ...(slow ? [slow] : []), band, el("div", { className: "cols" }, ride, you, bike, dev), bar);
    };
    hub.onChange = draw; draw(); root.append(page);
    // Live values refresh without rebuilding a form somebody is typing in.
    const timer = setInterval(() => { const v = { trainer: hub.power, power: hub.power, hr: hub.hr, cadence: hub.cadence }; page.querySelectorAll(".dev b").forEach((b, i) => { const k = (["trainer", "power", "hr", "cadence"] as const)[i]; b.textContent = hub.slots[k]?.connected && v[k] !== null ? `${Math.round(v[k]!)}` : ""; }); }, 500);
  });
}
