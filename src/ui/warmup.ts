import type { DeviceHub } from "../devices/hub";
import type { Course } from "../sim/course";
import type { Bike } from "../sim/bikes";
import type { Racer, Team } from "../sim/field";
import type { RiderState } from "../sim/ride";
import { suggest, WARM_UP, WARM_UP_SECONDS } from "../sim/warmup";
import type { TeamArea } from "../world/teamarea";
import type { World } from "../world/world";
import { zoneColor } from "./analysis";
import { button, clock, el } from "./dom";

export interface WarmUp { world: World; area: TeamArea; course: Course; hub: DeviceHub; teams: Team[]; me: RiderState; ftp: number; trial: boolean; /** Power to start with, for testing. */ watts: number; kitOf(q: Racer, t: Team): string; bikeOf(q: Racer, t: Team): Bike | undefined; /** Rider ids and the look each one has in the race. */ looks: Map<number, number>; /** Called when everything stands and the picture can be shown. */ opened(): void }
/** Along the bus, out from it and up: where the camera is and what it looks at, each drifting slowly around its middle. */
interface Shot { name: string; from: [number, number, number]; to: [number, number, number]; drift: [number, number, number]; fov: number }
const SHOTS: Shot[] = [
  { name: "Your bus", from: [2.5, 4.05, 1.62], to: [-1.35, 0.9, 1.42], drift: [0.55, 0.1, 0.12], fov: 58 },
  { name: "Team area", from: [7.4, 7.7, 3.2], to: [-1.1, 0.6, 1.35], drift: [1.2, 0.35, 0.25], fov: 55 },
  { name: "Side by side", from: [-4.75, 1.55, 1.75], to: [1.4, 1.7, 0.95], drift: [0.12, 0.25, 0.12], fov: 52 },
  { name: "Close", from: [0.85, 3.5, 0.95], to: [-0.95, 1.65, 0.92], drift: [0.4, 0.15, 0.14], fov: 44 },
];
const WHEEL = 0.11;   // metres a second for each turn of the pedals a minute, in a middle gear

/** Riding on a stationary trainer next to the team bus until the player goes to the start. Nothing here counts for the race. */
export async function warmUp(root: HTMLElement, m: WarmUp): Promise<void> {
  const { world, hub, ftp } = m, keyboard = !hub.slots.trainer && !hub.slots.power, crew: { r: RiderState; q: number; base: number }[] = []; let me!: RiderState, watts = m.watts, t = 0, view = 0, over = false, last = performance.now();
  // Stand-ins with the riders' looks. The riders themselves wait for the race.
  for (const [i, team] of m.teams.entries()) {
    // Teams further down the row are small on the screen, so their trainers stay empty.
    const place = m.area.places[i], home = m.area.places[0]?.bay; if (!place || Math.hypot(place.bay.x - home.x, place.bay.z - home.z) > 32) continue; const list = i ? team.riders : [...team.riders].sort((a, b) => +(b.r === m.me) - +(a.r === m.me));
    list.slice(0, place.stands.length).forEach((q, n) => {
      const s = place.stands[n], r: RiderState = { ...q.r, s: 0, v: 0, power: 0, cadence: 0, tuck: 0, lateral: 0, lateralGoal: 0, draft: 0, grade: 0, fatigue: 0, gone: false, braking: false, x: s.x, z: s.z, pose: { ...q.r.pose, x: s.x, y: s.y - 0.028, z: s.z, tx: s.tx, tz: s.tz, curv: 0 } };
      world.addRider(r, m.kitOf(q, team), m.bikeOf(q, team), m.looks.get(q.r.id), team.kit, m.trial && q.r !== m.me, q.r === m.me).parked = true; if (q.r === m.me) me = r; else crew.push({ r, q: Math.random() * 60, base: 0.45 + Math.random() * 0.25 });
    });
    // Dressing a team takes a moment, so the page gets a turn after each one.
    await new Promise((r) => setTimeout(r));
  }
  m.opened();
  return new Promise((done) => {
    const num = (cls = "num") => el("div", { className: cls }), big = num("num big"), hr = num(), rpm = num(), time = num(), aim = el("b"), what = el("span"), next = el("small"), dot = el("i"), zone = el("i"), said = el("div", { className: "panel shot" });
    const plan = el("div", { className: "steps" }, ...WARM_UP.map((s) => { const b = el("i"); b.style.flexGrow = `${s.seconds}`; b.style.background = zoneColor((s.from + s.to) / 2, 1); const h = (v: number) => 100 - Math.min(100, v * 78); b.style.clipPath = `polygon(0 ${h(s.from)}%,100% ${h(s.to)}%,100% 100%,0 100%)`; return b; }), dot);
    const pair = (n: HTMLElement, label: string) => el("div", {}, n, el("small", { textContent: label })), node = el("div", { className: "warm" },
      el("div", { className: "panel power" }, big, el("div", { className: "zone" }, zone), el("div", { className: "line" }, pair(hr, "Heart rate"), pair(rpm, "Cadence"), pair(time, "Time"))),
      el("div", { className: "panel aim" }, el("small", { textContent: "Suggested power" }), el("p", {}, aim, what), plan, next),
      el("div", { className: "panel foot" }, el("span", { textContent: keyboard ? "Up and down arrows change your power. C changes the camera." : "C changes the camera." }), button("Camera", () => turn()), button("Home screen", () => { location.href = location.pathname; }), button("Go to the start", () => leave(), "go")), said);
    // Only legs move here, so the shadows are drawn every other frame.
    const shadows = world.renderer.shadowMap; let turns = false; shadows.autoUpdate = false;
    let shown = 0; const turn = () => { view = (view + 1) % SHOTS.length; said.textContent = SHOTS[view].name; shown = 1.6; };
    world.film = (cam) => {
      const s = SHOTS[view], w = t * 0.12, a = [Math.sin(w), Math.sin(w * 0.8 + 1), Math.sin(w * 0.6 + 2)], p = m.area.places[0]; p.at(s.from[0] + s.drift[0] * a[0], s.from[1] + s.drift[1] * a[1], s.from[2] + s.drift[2] * a[2], cam.position); cam.up.set(0, 1, 0); cam.lookAt(p.at(...s.to));
      if (cam.fov !== s.fov) { cam.fov = s.fov; cam.updateProjectionMatrix(); }
    };
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.key.startsWith("Arrow")) e.preventDefault(); if (keyboard && e.key === "ArrowUp") watts = Math.min(1500, watts + (e.shiftKey ? 50 : 10)); if (keyboard && e.key === "ArrowDown") watts = Math.max(0, watts - (e.shiftKey ? 50 : 10));
      if (!e.repeat && e.key.toLowerCase() === "c") turn(); if (!e.repeat && e.key.toLowerCase() === "h") document.body.classList.toggle("bare");
    };
    const leave = () => {
      if (over) return; over = true; clearInterval(timer); cancelAnimationFrame(drawing); removeEventListener("keydown", key); document.removeEventListener("visibilitychange", back); world.film = null; shadows.autoUpdate = true; world.removeRider(me); for (const c of crew) world.removeRider(c.r); node.remove(); done();
    };
    const step = (dt: number) => {
      const w = keyboard ? watts : hub.power ?? 0; if (me.power > 0 || w > 0) t += dt;
      me.power += (w - me.power) * Math.min(1, dt * 4); if (!w && me.power < 2) me.power = 0; me.cadence = hub.cadence ?? (me.power > 5 ? Math.min(112, 82 + (me.power / ftp) * 8) : 0); me.v = me.cadence * WHEEL;
      // The others follow plans of their own, with a hard effort now and then.
      for (const c of crew) { c.q += dt; const hard = c.q % 75 > 63, to = (hard ? 1.15 : c.base + 0.12 * Math.sin(c.q * 0.05)) * c.r.ftp; c.r.power += (to - c.r.power) * Math.min(1, dt); c.r.cadence = 84 + c.base * 12 + (hard ? 12 : 0) + 3 * Math.sin(c.q * 0.21); c.r.v = c.r.cadence * WHEEL; }
      // Flat road, no wind, and air resistance as if riding alone: light and steady.
      hub.update({ gradePct: 0, headwindMs: 0, cda: 0.32, rho: 1.2, draft: 0, totalKg: me.massKg + me.bike.massKg });
    };
    const draw = () => {
      const g = suggest(t, ftp), bpm = hub.hr, cad = hub.cadence ?? (keyboard && me.power > 5 ? me.cadence : null); big.replaceChildren(`${Math.round(me.power)}`, el("em", { textContent: "W" })); hr.textContent = bpm ? `${Math.round(bpm)}` : "--"; rpm.textContent = cad ? `${Math.round(cad)}` : "--"; time.textContent = clock(t);
      zone.style.width = `${Math.min(100, (me.power / ftp / 1.5) * 100)}%`; zone.style.background = zoneColor(me.power, ftp); dot.style.left = `${Math.min(100, (t / WARM_UP_SECONDS) * 100)}%`;
      aim.textContent = g ? `${g.watts} W` : "Ready"; what.textContent = g ? `${g.step.name}, ${clock(Math.ceil(g.left))}` : "You're warmed up"; next.textContent = g ? (g.next ? `Next: ${g.next.name.toLowerCase()}, ${Math.round((g.next.from * ftp) / 5) * 5} W` : "Then you're ready") : m.trial ? "Head to the start ramp whenever you like" : "Head to the start line whenever you like";
      said.style.opacity = shown > 0 ? "1" : "0";
    };
    let drawing = 0; const again = () => { cancelAnimationFrame(drawing); drawing = requestAnimationFrame(frame); };
    const frame = (now: number) => { if (over) return; const wall = Math.max(0, (now - last) / 1000), dt = Math.min(wall, 0.25); last = now; shown -= dt; step(dt); shadows.needsUpdate = (turns = !turns); world.render(me, m.course, dt, wall); draw(); if (!document.hidden) again(); };
    // Keeps counting in a hidden tab, like the ride does.
    const timer = setInterval(() => { if (document.hidden) { const now = performance.now(); step(Math.min((now - last) / 1000, 65)); last = now; } }, 500), back = () => { if (!document.hidden) { last = performance.now(); again(); } };
    addEventListener("keydown", key); document.addEventListener("visibilitychange", back); root.append(node); last = performance.now(); again();
    if (import.meta.env.DEV) Object.assign(window, { dbg: { world, area: m.area, warm: { turn, leave, me, set: (w: number) => { watts = w; }, skip: (s: number) => { t += s; } } } });
  });
}
