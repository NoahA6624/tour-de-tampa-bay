import { DeviceHub } from "./devices/hub";
import { buildField, dress } from "./sim/field";
import { CRIT_MINUTES, TACTICS } from "./sim/levels";
import { aeroMultiplier, normal, rng } from "./sim/profiles";
import { Race } from "./sim/race";
import { makeRider, Ride } from "./sim/ride";
import { chosen, describe, liveWeather, rideEnv, type Weather } from "./sim/weather";
import { bestTimes, fieldTimes, keepBest, timeChecks } from "./sim/timetrial";
import { showBriefing } from "./ui/briefing";
import { screenshot, ScreenRecorder } from "./ui/capture";
import { button, clock, el, ordinal } from "./ui/dom";
import { Hud } from "./ui/hud";
import { Timing } from "./ui/panels";
import { preview } from "./ui/preview";
import { Recorder } from "./ui/recorder";
import { raceTable, trialTable } from "./ui/results";
import { loadSettings, type Settings } from "./ui/settings";
import { showSetup } from "./ui/setup";
import { CAMERAS, loadCourse, World } from "./world/world";

const COURSES = [{ id: "prologue", name: "Prologue: St. Pete Waterfront (4.2 mi)" }, { id: "north-loop", name: "Stage 1: North Loop Circuit (25.2 mi)" }, { id: "tampa-crit", name: "Stage 2: Downtown Tampa Crit (0.9 mi laps)", crit: true }, { id: "pinellas-park", name: "Stage 3: Pinellas Park Crit (2.1 mi laps)", crit: true }, { id: "brooksville", name: "Stage 4: Brooksville Road Race (16.6 mi laps)" }];
const NAMES = ["M. Castellano", "J. Whitcomb", "R. Okafor", "D. Lindqvist", "T. Alvarez", "S. Bakker", "L. Moreau", "K. Tanaka", "P. Hughes"], GROUP_KITS = ["ybor", "lakewood", "tarpon", "gulfport", "dunedin"], GROUP_BIKES = ["foil-rc", "madone-g8", "s5", "aeroad-cfr", "emonda-slr", "addict-rc"];
const ui = document.getElementById("ui")!, canvas = document.getElementById("view") as HTMLCanvasElement, hub = new DeviceHub();

/** Sprint and climb points belong in free rides and road stages, never in a prologue that is being raced. */
const pointsCount = (s: Settings) => s.mode === "free" || (s.mode === "road" && s.course !== "prologue");

function makeRide(s: Settings, files: Awaited<ReturnType<typeof loadCourse>>, weather: Weather) {
  const road = s.mode === "road", env = rideEnv(weather);
  const me = makeRider(0, s.name, { massKg: s.weightKg, heightM: s.heightM, ttKit: s.ttKit && !road }, s.bike, s.fit, s.ftp), ride = new Ride(files.course, env, me, { cornerBraking: s.cornerBraking, segments: pointsCount(s) && !(road && files.course.d.criterium) });
  if (s.mode === "free" && s.partners) {
    const r = rng(2026); ride.addPartners(Array.from({ length: s.partners }, (_, i) => { const m = 72 + normal(r) * 6; return makeRider(i + 1, NAMES[i], { massKg: m, heightM: 1.79 + normal(r) * 0.05 + (m - 72) * 0.004, aero: aeroMultiplier("rouleur", 0, r) }, GROUP_BIKES[i % GROUP_BIKES.length]); }));
    ride.partnerPower = s.partnerWkg * 72;
  }
  return ride;
}

async function main() {
  const s = await loadSettings(), auto = new URLSearchParams(location.search), testing = auto.has("auto");
  // ?auto=250 skips the setup page and rides at that power; used for testing.
  if (testing) for (const k of ["quality", "bike", "mode", "course", "ability", "tactics", "role", "win", "weather"] as const) { const v = auto.get(k); if (v) (s as unknown as Record<string, string>)[k] = v; }
  if (testing && !auto.has("weather")) s.weather = "clear";
  const looking = testing ? auto.has("preview") : await showSetup(ui, s, hub, COURSES, Recorder.unfinished());
  if (looking) { s.mode = "free"; s.partners = 0; }
  const crit = !!COURSES.find((c) => c.id === s.course)?.crit; if (crit && s.mode === "race") s.mode = "road";
  if (s.mode === "road" && s.bike.startsWith("tt")) s.bike = "tarmac-sl8";
  hub.difficulty = s.difficulty; hub.feelDraft = s.feelDraft;
  const bar = el("i"), title = el("h1", { textContent: "Closing the roads" }), load = el("div", { className: "load" }, title, el("div", { className: "bar" }, bar)), show = (part: number) => { bar.style.width = `${part * 100}%`; }; ui.append(load);
  const forecast = s.weather === "live" ? liveWeather().catch(() => null) : Promise.resolve(chosen(s.weather, s.tempC, s.windMs, s.windFrom));
  let files, world: World, weather: Weather, noForecast = false;
  try { files = await loadCourse(s.course, (a, b) => show((a / b) * 0.6)); await new Promise((r) => setTimeout(r, 30)); const w = await forecast; noForecast = !w; weather = w ?? chosen("clear", 24, 0, 0); world = new World(canvas, files, s.quality, !pointsCount(s), weather); const p = files.course.pose(0); await world.prepare(p.x, p.z, (a) => show(0.6 + a * 0.4)); }
  catch (e) { console.error(e); load.replaceChildren(el("h1", { textContent: "The course did not load" }), el("p", { textContent: `${(e as Error).message}. Reload the page to try again.` })); return; }

  const { course } = files, ride = makeRide(s, files, weather), p = ride.player, rec = new Recorder(!testing && !looking), seed = Number(auto.get("seed")) || (Date.now() % 1e6) + 1;
  if (looking) { load.remove(); preview(ui, canvas, world, ride, course, s.imperial, Number(auto.get("preview"))); return; }
  let race: Race | null = null, timing: Timing | null = null;
  if (s.mode !== "free") {
    const teams = buildField(p, s.role, s.ability, course, seed); dress(teams, s.kit, seed); if (s.win !== "auto") teams[0].plan = s.win;
    if (s.mode === "race") { title.textContent = "Timing the field"; const checks = timeChecks(course, s.laps); timing = new Timing(checks, await fieldTimes(course, ride.env, teams, p, s.ability === "cat1" || s.ability === "pro", checks, show), testing ? null : bestTimes(s.course, s.laps)); }
    else { if (!testing) { load.remove(); await showBriefing(ui, teams[0], p, s.role); } race = new Race(ride, teams, TACTICS[s.tactics], s.laps, s.role, seed, pointsCount(s), crit ? s.minutes || CRIT_MINUTES[s.ability] : 0); race.radio.imperial = s.imperial; }
  }
  if (race) for (const t of race.teams) for (const q of t.riders) world.addRider(q.r, q.r === p ? s.kit : t.kit);
  else ride.riders.forEach((r, i) => world.addRider(r, i ? GROUP_KITS[i % GROUP_KITS.length] : s.kit));
  load.remove();

  const keyboard = !hub.slots.trainer && !hub.slots.power; let sim = Number(auto.get("auto")) || 0, sprint = false, paused = false, over = false, begun = sim > 0, shoot = false; const held = new Set<string>();
  const camera = () => { world.setView(world.view + 1); hud.toast(CAMERAS[world.view], "Camera", 1.2); };
  const pause = () => { if (over) return; paused = !paused; hud.toast(paused ? "Paused" : "Riding", paused ? "Press P to carry on" : "", paused ? 1e6 : 1); };
  const shot = () => { shoot = true; }, video = new ScreenRecorder(canvas, (on, note) => { hud.recording(on); hud.toast(on ? "Recording" : "Recording stopped", note, 3); }), record = () => { void video.toggle(); };
  const hud = new Hud(ui, ride, s, { keyboard, race, timing, camera, pause, shot, record, end: () => finish("Ride over") });
  // The weather moves on during a long ride. A time trial keeps the conditions its field was timed in.
  const watching = s.weather === "live" && !timing ? setInterval(() => { void liveWeather().then((w) => { Object.assign(ride.env, rideEnv(w)); world.setWeather(w); if (w.words !== weather.words && begun && !paused && !over) hud.toast(describe(w, s.imperial), "Weather", 5); weather = w; }).catch(() => {}); }, 15 * 60e3) : 0;
  if (!begun) hud.toast(race ? "On the start line" : "Start pedalling", (keyboard ? "Press the up arrow to add power" : "The clock starts with your first pedal stroke") + (noForecast ? ". The weather service did not answer, so it is a clear day" : ""), 1e6);
  addEventListener("keydown", (e) => {
    if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (!e.repeat) { if (k === "s") shot(); if (k === "r") record(); } if (over) return;
    if (k.startsWith("Arrow") || k === " ") e.preventDefault(); held.add(k);
    if (keyboard && k === "ArrowUp") sim = Math.min(1500, sim + (e.shiftKey ? 50 : 10)); if (keyboard && k === "ArrowDown") sim = Math.max(0, sim - (e.shiftKey ? 50 : 10));
    if (keyboard && k === " ") sprint = true; if (e.repeat) return; if (k === "c") camera(); if (k === "p") pause(); if (k === "h") document.body.classList.toggle("bare"); if (/^[1-5]$/.test(k)) hud.orders?.give(+k - 1);
  });
  addEventListener("keyup", (e) => { held.delete(e.key); if (e.key === " ") sprint = false; }); addEventListener("blur", () => { held.clear(); sprint = false; });
  addEventListener("beforeunload", (e) => { if (!over && rec.samples.length > 60) e.preventDefault(); });
  const wake = () => { navigator.wakeLock?.request("screen").catch(() => {}); }; wake(); document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });

  function finish(heading: string) {
    if (over) return; over = true; clearInterval(watching); const U = s.imperial ? 1609.344 : 1000, item = (k: string, v: string) => el("div", {}, el("dt", { textContent: k }), el("dd", { textContent: v }));
    const done = s.mode === "race" ? timing!.watch.times.at(-1) : race?.me.finish, t = heading === "Ride over" ? ride.time : done ?? ride.time, gone = Math.max(0, p.s), climbed = ride.elevationGain; let table: Node | null = null;
    if (heading !== "Ride over" && race) { race.playOut(); ride.elevationGain = climbed; const all = race.standings(), me = all.find((q) => q.unit === race!.me)!; heading = me.place === 1 ? "You won" : `You finished ${ordinal(me.place)}`; table = raceTable(race, all); }
    if (heading !== "Ride over" && timing) { if (!testing && keepBest(s.course, s.laps, [...timing.watch.times])) heading = "Your best time here"; table = trialTable(timing); }
    const save = el("button", { className: "go", textContent: "Save ride file" }); save.disabled = rec.samples.length < 2; save.onclick = () => { rec.save(ride); save.textContent = "Saved to Downloads"; };
    ui.append(el("div", { className: "end" }, el("h1", { textContent: heading }), el("dl", {}, item("Time", clock(t, true)), item(s.imperial ? "Miles" : "Kilometres", (gone / U).toFixed(2)), item(s.imperial ? "Average mph" : "Average km/h", t ? ((gone / t) * 3600 / U).toFixed(1) : "0"), item("Average watts", `${Math.round(rec.averagePower)}`)), ...(table ? [table] : []), el("div", { className: "acts" }, save, button("Back to setup", () => { location.href = location.pathname; })), el("p", { textContent: "Upload the file at strava.com/upload/select, or in Garmin Connect under Import Data. Strava files it as a Virtual Ride." })));
  }

  let last = performance.now();
  const advance = (dt: number) => {
    const live = hub.power, w = keyboard ? sim + (sprint ? s.ftp * 2 : 0) : live ?? 0;
    if (!begun) { if (w <= 0) return; begun = true; hud.toast("Go!", COURSES.find((c) => c.id === s.course)!.name, 2); }
    if (paused || over) return;
    ride.steer = (held.has("ArrowRight") ? 1 : 0) - (held.has("ArrowLeft") ? 1 : 0);
    for (let left = dt; left > 1e-6 && !over; ) {
      const h = Math.min(left, 1 / 30); left -= h;
      // Power readings arrive in steps about once a second; ease between them so speed stays smooth.
      p.power += (w - p.power) * Math.min(1, h * (keyboard ? 3 : 6)); if (w === 0 && p.power < 2) p.power = 0; p.cadence = hub.cadence ?? (p.power > 5 ? Math.min(112, 82 + (p.power / s.ftp) * 8) : 0);
      ride.step(h); rec.tick(ride, hub.hr, hub.cadence);
      if (timing?.watch.tick(p, ride.time)) { const n = timing.watch.times.length; if (n === timing.checks.length) finish("You finished"); else hud.toast(...timing.call(n - 1), 8); }
      if (race?.finished) finish("You finished");
    }
    const q = p.pose; hub.update({ gradePct: p.grade * 100, headwindMs: -(ride.env.windX * q.tx + ride.env.windZ * q.tz), cda: p.cda, rho: ride.env.rho, draft: p.draft, totalKg: p.massKg + p.bike.massKg, ease: p.braking });
  };
  const frame = (now: number) => {
    const wall = Math.max(0, (now - last) / 1000), dt = Math.min(wall, 0.25); last = now; advance(dt);
    world.render(p, course, paused || over ? 0 : dt, wall);
    if (shoot) { shoot = false; void screenshot(canvas).then((ok) => hud.toast(ok ? "Screenshot" : "No screenshot", ok ? "Saved to Downloads" : "The browser refused to make one", 1.5)); }
    hud.update(hub.hr, hub.cadence ?? (keyboard && p.power > 5 ? p.cadence : null)); if (!document.hidden) requestAnimationFrame(frame);
  };
  // The ride carries on in a hidden tab, where the browser stops drawing but still runs timers.
  setInterval(() => { if (document.hidden) { const now = performance.now(); advance(Math.min((now - last) / 1000, 65)); last = now; } }, 500);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { last = performance.now(); requestAnimationFrame(frame); } });
  requestAnimationFrame((t) => { last = t; frame(t); });
  if (import.meta.env.DEV) Object.assign(window, { dbg: { ride, race, timing, world, hub, hud, rec, step: advance, jump: (km: number) => { p.s = km * 1000; ride.step(0.001); world.setView(world.view); }, draw: () => frame(performance.now()) } });
}
main();
