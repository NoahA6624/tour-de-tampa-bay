import { account } from "./account/client";
import { COURSES, placeOf } from "./courses";
import { DeviceHub } from "./devices/hub";
import { buildField, dress, planAll, playerRacer, type Racer, type Role, type Team } from "./sim/field";
import { changePlan } from "./sim/jobs";
import { CRIT_MINUTES, TACTICS } from "./sim/levels";
import { aeroMultiplier, normal, rng } from "./sim/profiles";
import type { Course } from "./sim/course";
import { Race } from "./sim/race";
import { makeRider, Ride } from "./sim/ride";
import { chosen, describe, liveWeather, rideEnv, type Weather } from "./sim/weather";
import { jerseys, loadTours, nextStage, overallNow, record as addStage, roadRows, saveTour, stageSeed, tourField, trialRows, type Row, type Tour } from "./sim/tour";
import { bestTimes, fieldTimes, keepBest, timeChecks } from "./sim/timetrial";
import { Roam } from "./sim/roam";
import { Journey } from "./journey";
import { pastRide, stravaAnswer, stravaUpload } from "./ui/account";
import { showBus } from "./ui/bus";
import { screenshot, ScreenRecorder } from "./ui/capture";
import { button, clock, el, ordinal } from "./ui/dom";
import { Hud } from "./ui/hud";
import { ends, loadNetwork } from "./ui/roamhud";
import { Timing } from "./ui/panels";
import { preview } from "./ui/preview";
import { Recorder } from "./ui/recorder";
import { report } from "./ui/report";
import { raceTable, trialTable } from "./ui/results";
import { loadSettings, type Settings } from "./ui/settings";
import { showMenu } from "./ui/menu";
import { stageTitle, standings } from "./ui/stagerace";
import { warmUp } from "./ui/warmup";
import { stock } from "./world/cyclist";
import { breath } from "./world/detail";
import { ease } from "./world/steps";
import type { TeamArea } from "./world/teamarea";
import { teamBike } from "./world/teams";
import { CAMERAS, loadCourse, World } from "./world/world";

const NAMES = ["M. Castellano", "J. Whitcomb", "R. Okafor", "D. Lindqvist", "T. Alvarez", "S. Bakker", "L. Moreau", "K. Tanaka", "P. Hughes"], GROUP_KITS = ["ybor", "lakewood", "tarpon", "gulfport", "dunedin"], GROUP_BIKES = ["foil-rc", "madone-g8", "s5", "aeroad-cfr", "emonda-slr", "addict-rc"];
const ui = document.getElementById("ui")!, canvas = document.getElementById("view") as HTMLCanvasElement, hub = new DeviceHub();

/** Sprint and climb points belong in free rides and road stages, never in a prologue that is being raced. */
const pointsCount = (s: Settings) => s.mode === "free" || (s.mode === "road" && s.course !== "prologue");

function makeRide(s: Settings, files: Awaited<ReturnType<typeof loadCourse>>, weather: Weather, on: Course = files.course) {
  const road = s.mode === "road", env = rideEnv(weather);
  const me = makeRider(0, s.name, { massKg: s.weightKg, heightM: s.heightM, /* For a time trial on a road bike. It would switch off drafting anywhere else. */ ttKit: s.ttKit && !s.ttBike && s.mode === "race" }, s.bike, s.fit, s.ftp), ride = new Ride(on, env, me, { cornerBraking: s.slowCorners, stops: s.mode === "free", autoSteer: s.autoSteer, segments: pointsCount(s) && !(road && files.course.d.criterium) });
  me.best = account.curve;
  if (s.mode === "free" && s.partners) {
    const r = rng(2026); ride.addPartners(Array.from({ length: s.partners }, (_, i) => { const m = 72 + normal(r) * 6; return makeRider(i + 1, NAMES[i], { massKg: m, heightM: 1.79 + normal(r) * 0.05 + (m - 72) * 0.004, aero: aeroMultiplier("rouleur", 0, r) }, GROUP_BIKES[i % GROUP_BIKES.length]); }));
    ride.partnerPower = s.partnerWkg * 72;
  }
  return ride;
}

async function main() {
  const auto = new URLSearchParams(location.search), testing = auto.has("auto"); if (!testing) { await account.begin(); if (location.hash.startsWith("#strava=")) await stravaAnswer(ui, location.hash.slice(8)); }
  const s = await loadSettings();
  // ?auto=250 skips the menus and rides at that power; used for testing.
  if (testing) for (const k of ["quality", "bike", "mode", "course", "ability", "tactics", "role", "win", "weather"] as const) { const v = auto.get(k); if (v) (s as unknown as Record<string, string>)[k] = v; }
  if (testing && !auto.has("weather")) s.weather = "clear";
  let looking = auto.has("preview"), tour: Tour | null = testing && auto.has("tour") ? loadTours()[0] ?? null : null;
  const open = location.hash.startsWith("#race=") ? location.hash.slice(6) : "";
  if (!testing) { const choice = await showMenu(ui, s, hub, Recorder.unfinished(), open); looking = choice.go === "preview"; if (choice.go === "stage") tour = choice.tour; if (open) history.replaceState(null, "", location.pathname); }
  const stage = tour && nextStage(tour), day = tour ? tour.results.length + 1 : 0; if (!stage) tour = null;
  // A stage sets the course and the rules. These choices are for this ride only and are not saved as settings.
  if (tour && stage) Object.assign(s, { course: stage.course, mode: stage.mode, laps: stage.laps, minutes: stage.minutes, ability: tour.ability, tactics: tour.tactics, role: tour.role, win: "auto", bike: tour.bikes[stage.mode], kit: tour.teams[0].kit });
  else if (!testing && s.ttBike && (s.mode === "race" || (s.mode === "free" && s.aeroRide))) s.bike = s.ttBike;
  if (looking) { s.mode = "free"; s.partners = 0; }
  const crit = !!COURSES.find((c) => c.id === s.course)?.crit; if (crit && s.mode === "race") s.mode = "road";
  if (s.mode === "road" && s.bike.startsWith("tt")) s.bike = "tarmac-sl8";
  hub.difficulty = s.difficulty; hub.feelDraft = s.softDraft;
  const bar = el("i"), title = el("h1", { textContent: "Closing the roads" }), load = el("div", { className: "load" }, title, el("div", { className: "bar" }, bar)), show = (part: number) => { bar.style.width = `${part * 100}%`; }; ui.append(load);
  const forecast = s.weather === "live" ? liveWeather().catch(() => null) : Promise.resolve(chosen(s.weather, s.tempC, s.windMs, s.windFrom));
  const from = testing && s.mode === "free" ? Number(auto.get("at")) * 1000 || 0 : 0; let files, world: World, weather: Weather, noForecast = false, net: Awaited<ReturnType<typeof loadNetwork>> = null;
  try { const place = s.mode === "free" && !looking ? placeOf(s.course) : s.course; files = await loadCourse(place, (a, b) => show((a / b) * 0.6)); await new Promise((r) => setTimeout(r, 30)); const w = await forecast; noForecast = !w; weather = w ?? chosen("clear", 24, 0, 0); world = new World(canvas, s.quality, !pointsCount(s), weather); net = s.mode === "free" && !looking ? await loadNetwork(place, files.courses) : null; if (!net && place !== s.course) files = await loadCourse(s.course, () => {}); world.enter(await world.build(files, net)); const p = (net?.loops.find((q) => q.id === s.course)?.course ?? files.course).pose(from); await world.prepare(p.x, p.z, (a) => show(0.6 + a * 0.4)); }
  catch (e) { console.error(e); load.replaceChildren(el("h1", { textContent: "The course did not load" }), el("p", { textContent: `${(e as Error).message}. Reload the page to try again.` })); return; }

  // A free ride goes anywhere: its road is laid ahead of the rider. Without a map of the streets it stays on the course.
  const { course } = files, roam = net && new Roam(net, net.loops.find((q) => q.id === s.course)!, from), follow = () => { if (roam) roam.follow(p.s, ...ends(ride)); };
  const ride = makeRide(s, files, weather, roam ?? course), p = ride.player, rec = new Recorder(!testing && !looking), seed = tour ? stageSeed(tour) : Number(auto.get("seed")) || (Date.now() % 1e6) + 1, wears = tour ? jerseys(tour) : new Map<number, string>();
  if (looking) { load.remove(); preview(ui, canvas, world, ride, course, s.imperial, Number(auto.get("preview"))); return; }
  const kitOf = (q: Racer, t: Team) => wears.get(q.r.id) ?? (q.r === p ? s.kit : t.kit), bikeOf = (q: Racer, t: Team) => (q.r === p ? undefined : teamBike(t.kit, q.specialty, s.mode === "race"));
  /** Everyone keeps the same face, helmet and number in the warm-up and in the race. */
  let looks = new Map<number, number>(), hurry = false, parking: Promise<TeamArea> | null = null;
  /** Parks the buses and makes the bikes and helmets: in the background during the team meeting, then as fast as it can. */
  const park = (teams: Team[]) => { const all = teams.flatMap((t) => t.riders.map((q) => ({ q, t }))); looks = new Map(all.map(({ q }, i) => [q.r.id, i])); const rest = () => (document.hidden ? breath() : new Promise<void>((r) => setTimeout(r, hurry ? 0 : 60))); return (async () => { const area = await ease(world.parkTeams(teams.map((t) => t.kit), Math.max(...teams.map((t) => t.riders.length))), rest, 12); if (s.mode === "road") await ease(stock(all.map(({ q, t }, index) => ({ bike: bikeOf(q, t) ?? q.r.bike, team: t.kit, index, trial: !!q.r.ttKit, own: q.r === p }))), rest, 5); return area; })(); };
  let warm = auto.has("warmup"), field: Team[] = [], race: Race | null = null, timing: Timing | null = null;
  if (s.mode !== "free") {
    let teams = field = tour ? tourField(tour, p, s.role, course) : buildField(p, s.role, s.ability, course, seed, s.teams, s.perTeam); if (!tour) dress(teams, s.kit, seed);
    const minutes = crit ? s.minutes || CRIT_MINUTES[s.ability] : 0, chosenPlan = (role: Role) => { if (s.win !== "auto") changePlan(teams[0], s.win, role); }; chosenPlan(s.role);
    // The same riders with new jobs: in a one-day race only the player's own entry changes.
    const replan = (role: Role) => { if (tour) return tourField(tour, p, role, course); const us = teams[0], i = us.riders.findIndex((q) => q.r === p); us.riders[i] = playerRacer(p, role, s.ability); planAll(teams, course, role); chosenPlan(role); return teams; };
    const start = park(teams); start.catch(() => {}); parking = start;
    if (!testing) {
      load.remove(); const met = await showBus(ui, { course, title: COURSES.find((c) => c.id === s.course)!.title, weather: describe(weather, s.imperial), wet: weather.rain > 0 || weather.clouds > 0.8, imperial: s.imperial, trial: s.mode === "race", laps: crit ? 1 : s.laps, minutes, points: pointsCount(s), tour, role: s.role, teams, replan, save: () => { if (tour) saveTour(tour); } });
      teams = field = met.teams; warm = met.warm; s.role = met.role; if (tour) { tour.role = met.role; saveTour(tour); } ui.append(load);
    }
    hurry = true;
    if (s.mode === "race") { title.textContent = "Timing the field"; const checks = timeChecks(course, s.laps); timing = new Timing(checks, await fieldTimes(course, ride.env, teams, p, s.ability === "cat1" || s.ability === "pro", checks, show, s.slowCorners), testing ? null : bestTimes(s.course, s.laps)); }
    else { race = new Race(ride, teams, TACTICS[s.tactics], s.laps, s.role, seed, pointsCount(s), minutes, tour && overallNow(tour)); race.radio.imperial = s.imperial; }
  }
  // The screen stays on from the warm-up to the end.
  const wake = () => { navigator.wakeLock?.request("screen").catch(() => {}); }; wake(); document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });
  if (parking) {
    title.textContent = "Parking the team buses"; const area = await parking.catch((e) => { console.error(e); return null; });   // the race can do without the buses
    if (!area) warm = false; if (warm && area?.places[0]) { await warmUp(ui, { world, area, course, hub, teams: field, me: p, ftp: s.ftp, trial: s.mode === "race", watts: Number(auto.get("auto")) || 0, kitOf, bikeOf, looks, opened: () => load.remove() }); }
  }
  // Dressing a team takes a moment, so the page gets a turn after each one.
  if (race) { title.textContent = "Lining up the riders"; ui.append(load); for (const t of race.teams) { for (const q of t.riders) world.addRider(q.r, kitOf(q, t), bikeOf(q, t), looks.get(q.r.id), t.kit, false, q.r === p); await new Promise((r) => setTimeout(r)); } }
  else ride.riders.forEach((r, i) => world.addRider(r, i ? GROUP_KITS[i % GROUP_KITS.length] : wears.get(0) ?? s.kit, undefined, looks.get(r.id) ?? i, i ? undefined : s.kit, s.mode === "race" && i > 0, !i));
  await world.compile(); load.remove();

  const keyboard = !hub.slots.trainer && !hub.slots.power; let sim = Number(auto.get("auto")) || 0, sprint = false, paused = false, over = false, unsaved = false, begun = sim > 0 && !warm, shoot = false, /** Legs are still turning after a warm-up, so the start waits a moment. */ settle = warm ? 10 : 0; const held = new Set<string>(); let tapped = 0;
  const camera = () => { world.setView(world.view + 1); hud.toast(CAMERAS[world.view], "Camera", 1.2); };
  const pause = () => { if (over) return; paused = !paused; if (!paused && !begun) { ready(); return; } hud.toast(paused ? "Paused" : "Riding", paused ? "Press P to carry on" : "", paused ? 1e6 : 1); };
  const shot = () => { shoot = true; }, video = new ScreenRecorder(canvas, (on, note) => { hud.recording(on); hud.toast(on ? "Recording" : "Recording stopped", note, 3); }), record = () => { void video.toggle(); };
  const hud = new Hud(ui, ride, s, { keyboard, race, timing, samples: rec.samples, free: roam && { roam, files: () => world.files }, camera, pause, shot, record, end: () => { if (!tour || !begun || confirm("Stop this stage? It will not count, and you will have to ride it again from the start.")) finish("Ride over"); } });
  // The weather moves on during a long ride. A time trial keeps the conditions its field was timed in.
  const watching = s.weather === "live" && !timing ? setInterval(() => { void liveWeather().then((w) => { Object.assign(ride.env, rideEnv(w)); world.setWeather(w); if (w.words !== weather.words && begun && !paused && !over) hud.toast(describe(w, s.imperial), "Weather", 5); weather = w; }).catch(() => {}); }, 15 * 60e3) : 0;
  /** What to do before the clock starts. After a warm-up it first counts down. */
  const ready = () => { const n = Math.ceil(settle), note = noForecast ? ". The weather service did not answer, so it is a clear day" : ""; if (n > 0) hud.toast(race ? "On the start line" : "On the start ramp", `You can start in ${n} ${n === 1 ? "second" : "seconds"}${note}`, 1e6); else hud.toast(race ? "On the start line" : warm ? "Ready to start" : "Start pedaling", (keyboard ? "Press the up arrow to add power" : "The clock starts with your first pedal stroke") + note, 1e6); };
  if (!begun) ready();
  addEventListener("keydown", (e) => {
    if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (!e.repeat) { if (k === "s") shot(); if (k === "r") record(); } if (over) return;
    if (k.startsWith("Arrow") || k === " ") e.preventDefault(); held.add(k); if (!e.repeat && (k === "ArrowLeft" || k === "ArrowRight")) { const by = k === "ArrowRight" ? 1 : -1; if (!hud.roam?.arrow(by, e.timeStamp)) tapped = by; }
    if (keyboard && k === "ArrowUp") sim = Math.min(1500, sim + (e.shiftKey ? 50 : 10)); if (keyboard && k === "ArrowDown") sim = Math.max(0, sim - (e.shiftKey ? 50 : 10));
    if (keyboard && k === " ") sprint = true; if (e.repeat) return; if (k === "c") camera(); if (k === "g" && !document.body.classList.contains("bare")) hud.graph(); if (k === "p") pause(); if (k === "u" && begun && !paused) hud.roam?.turnBack(); if (k === "m") hud.roam?.zoom(); if (k === "h") document.body.classList.toggle("bare"); if (/^[1-5]$/.test(k)) hud.orders?.give(+k - 1);
  });
  addEventListener("keyup", (e) => { held.delete(e.key); if (e.key === "ArrowLeft" || e.key === "ArrowRight") hud.roam?.lift(e.key === "ArrowRight" ? 1 : -1, e.timeStamp); if (e.key === " ") sprint = false; }); addEventListener("blur", () => { held.clear(); hud.roam?.drop(); sprint = false; });
  addEventListener("beforeunload", (e) => { if (unsaved || (!over && rec.samples.length > 60)) e.preventDefault(); });

  /** The courses ridden, in order. */
  const seen: string[] = [s.course];
  function finish(heading: string) {
    if (over) return; over = true; clearInterval(watching); const stopped = heading === "Ride over", laps = [...ride.laps], segments = [...ride.results];
    const done = s.mode === "race" ? timing!.watch.times.at(-1) : race?.me.finish, t = heading === "Ride over" ? ride.time : done ?? ride.time, gone = Math.max(0, p.s), climbed = ride.elevationGain; let table: Node | null = null;
    let rows: Row[] | null = null, after: HTMLElement[] = [];
    if (heading !== "Ride over" && race) { race.playOut(); ride.elevationGain = climbed; const all = race.standings(), me = all.find((q) => q.unit === race!.me)!; heading = me.place === 1 ? "You won" : `You finished ${ordinal(me.place)}`; table = raceTable(race, all, !tour); if (tour) rows = roadRows(race); }
    if (heading !== "Ride over" && timing) { if (!testing && keepBest(s.course, s.laps, [...timing.watch.times])) heading = "Your best time here"; table = trialTable(timing); if (tour) { rows = trialRows(timing.field, timing.watch.times.at(-1)!); const n = rows.find((q) => !q.id)!.place; heading = n === 1 ? "You won" : `You finished ${ordinal(n)}`; } }
    if (tour && rows) {
      const t = tour, had = wears.get(0) === "leader"; addStage(t, rows, field); const all = overallNow(t)!, mine = all.gaps.get(0) ?? 0, last = !nextStage(t), note = el("p"), again = button("Save the stage", () => keep());
      const keep = () => { const got = testing && !import.meta.env.DEV ? "saved" : saveTour(t); unsaved = got === "full"; again.hidden = !unsaved; note.textContent = got === "saved" ? (last ? "" : `Stage ${day} is saved. Stage ${day + 1}, ${stageTitle(nextStage(t)!)}, is ready whenever you are.`) : unsaved ? "The browser has no room to save this stage. Save your ride file first to make room, then save the stage." : "This stage was already ridden and saved in another tab, and that result stands."; }; keep();
      if (last) heading = all.leader ? `${t.name}: you finished ${ordinal(1 + [...all.gaps.keys()].indexOf(0))} overall` : `${t.name}: you won!`; else if (!all.leader) heading = had ? "You keep the yellow jersey" : "You take the yellow jersey"; else if (had) heading = mine ? `You lose the yellow jersey by ${clock(mine)}` : "You lose the yellow jersey on a tie-break";
      after = [el("section", {}, el("h2", { textContent: last ? "Final standings" : `Standings after stage ${day}` }), standings(t)), el("div", { className: "acts" }, note, again)];
    } else if (tour) after = [el("p", { textContent: `Stage ${day} does not count until you finish it. Ride it again from the stage race page.` })];
    const save = el("button", { className: "go", textContent: "Save ride file" }); save.disabled = rec.samples.length < 2; save.onclick = () => { rec.save(ride); save.textContent = "Saved to Downloads"; };
    // A race stopped early has no result, except to say what that means for a stage.
    const results = table ? [el("h2", { className: "result", textContent: heading }), ...after.slice(1), el("div", { className: "tables" }, el("section", {}, ...(tour ? [el("h2", { textContent: `Stage ${day}: ${stageTitle(stage!)}` })] : []), table), ...after.slice(0, 1))] : after.length ? [el("h2", { className: "result", textContent: heading }), ...after] : null;
    const kind = s.mode === "free" ? "Free ride" : `${s.mode === "race" ? "Time trial" : crit ? "Criterium" : "Road race"}${stopped ? ", stopped early" : ""}`, title = [...new Set(seen)].map((id) => COURSES.find((c) => c.id === id)!.title).join(", ");
    const sent = account.rider && rec.samples.length > 1 ? stravaUpload({ ride: rec.start, name: `Tour of Tampa Bay: ${title}`, file: () => rec.file(ride), done: () => Recorder.clear(), real: !keyboard }) : null;
    if (!testing && rec.samples.length >= 60) { const past = pastRide({ id: rec.start, name: title, kind, seconds: t, meters: gone, climbed, samples: rec.samples, ftp: s.ftp, real: !keyboard }); void account.finished(past).then(() => { if (sent && !sent.button.disabled && account.strava.connected && account.strava.auto && !keyboard && t >= 300) void sent.go(); }); }
    const page = report({ name: tour ? `${tour.name}, stage ${day}: ${title}` : title, kind, s, samples: rec.samples, seconds: t, meters: gone, climbed, laps, segments, results, note: sent ? [sent.text, " For Garmin, save the ride file and add it in Garmin Connect under Import Data."] : [`Upload the file at strava.com/upload/select, or in Garmin Connect under Import Data. Strava files it as a Virtual Ride.${account.service && !account.rider ? " Sign in on the home screen to upload from this page." : ""}`],
      buttons: [save, ...(sent ? [sent.button] : []), ...(tour ? [button("Back to the stage race", () => { location.hash = `race=${tour!.id}`; location.reload(); }, "go")] : []), button("Back to the home screen", () => { location.href = location.pathname; })] });
    document.body.classList.add("over"); ui.append(page.node); page.focus();
  }

  const journey = roam && new Journey(world, ride, roam, placeOf(s.course), (id) => { hud.toast(COURSES.find((c) => c.id === id)!.title, "Welcome to", 5); }); follow();

  let last = performance.now();
  const advance = (dt: number) => {
    if (hud.roam) hud.roam.still = paused || over || (!begun && !sim && !hub.power);
    const tap = tapped; tapped = 0;   // a tap can begin and end between two frames, so it still counts for one
    const live = hub.power, w = keyboard ? sim + (sprint ? s.ftp * 2 : 0) : live ?? 0;
    if (!begun) {
      if (paused) return;
      if (settle > 0) { const n = Math.ceil(settle); settle = Math.max(0, settle - dt); if (Math.ceil(settle) !== n) ready(); return; }
      if (w <= 0) return; begun = true; hud.toast("Go!", COURSES.find((c) => c.id === s.course)!.name, 2); }
    if (paused || over) return;
    ride.steer = hud.roam?.waiting ? 0 : (held.has("ArrowRight") ? 1 : 0) - (held.has("ArrowLeft") ? 1 : 0) || (held.has("ArrowRight") ? 0 : tap);
    for (let left = dt; left > 1e-6 && !over; ) {
      const h = Math.min(left, 1 / 30); left -= h;
      // Power readings arrive in steps about once a second; ease between them so speed stays smooth.
      p.power += (w - p.power) * Math.min(1, h * (keyboard ? 3 : 6)); if (w === 0 && p.power < 2) p.power = 0; p.cadence = hub.cadence ?? (p.power > 5 ? Math.min(112, 82 + (p.power / s.ftp) * 8) : 0);
      ride.step(h); follow(); if (roam?.way(p.s) && seen.at(-1) !== roam.loop.id) seen.push(roam.loop.id); rec.tick(ride, hub.hr, hub.cadence);
      if (timing?.watch.tick(p, ride.time)) { const n = timing.watch.times.length; if (n === timing.checks.length) finish("You finished"); else hud.toast(...timing.call(n - 1), 8); }
      if (race?.finished) finish("You finished");
    }
    const q = p.pose; hub.update({ gradePct: p.grade * 100, headwindMs: -(ride.env.windX * q.tx + ride.env.windZ * q.tz) * ride.course.air(p.s), cda: p.cda, rho: ride.env.rho, draft: p.draft, totalKg: p.massKg + p.bike.massKg });
  };
  // On the start line almost nothing moves, so the shadows are drawn every other frame until the clock starts.
  let drawing = 0, turns = false; const next = () => { cancelAnimationFrame(drawing); drawing = requestAnimationFrame(frame); };
  const frame = (now: number) => {
    const shadows = world.renderer.shadowMap; shadows.autoUpdate = begun || !field.length; if (!shadows.autoUpdate) shadows.needsUpdate = (turns = !turns);
    const wall = Math.max(0, (now - last) / 1000), dt = Math.min(wall, 0.25); last = now; advance(dt);
    journey?.tick(now); world.render(p, roam ?? course, paused || over ? 0 : dt, wall);
    if (shoot) { shoot = false; void screenshot(canvas).then((ok) => hud.toast(ok ? "Screenshot" : "No screenshot", ok ? "Saved to Downloads" : "The browser refused to make one", 1.5)); }
    hud.update(hub.hr, hub.cadence ?? (keyboard && p.power > 5 ? p.cadence : null)); if (!document.hidden) next();
  };
  // The ride carries on in a hidden tab, where the browser stops drawing but still runs timers.
  setInterval(() => { if (document.hidden) { const now = performance.now(); advance(Math.min((now - last) / 1000, 65)); journey?.tick(now); last = now; } }, 500);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { last = performance.now(); next(); } });
  last = performance.now(); next();
  if (import.meta.env.DEV) Object.assign(window, { dbg: { roam, journey, ride, race, timing, world, hub, hud, rec, step: advance, jump: (km: number) => { p.s = km * 1000; follow(); ride.step(0.001); world.setView(world.view); }, draw: () => frame(performance.now()) } });
}
main();
