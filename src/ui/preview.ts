import type { Course } from "../sim/course";
import type { Ride } from "../sim/ride";
import type { World } from "../world/world";
import { button, el } from "./dom";
import { PLACES } from "./places";

const SPEEDS = [30, 60, 120, 240];

/** Flies along the course without a rider, so it can be looked over in minutes. */
export function preview(root: HTMLElement, canvas: HTMLCanvasElement, world: World, ride: Ride, course: Course, imperial: boolean, startKm = 0) {
  const p = ride.player, L = course.length, unit = imperial ? 1609.344 : 1000, short = imperial ? "mi" : "km"; let mph = 60, playing = true, s = Math.min(L - 1, Math.max(0, startKm * 1000));
  const fly = (world.fly = { height: 2.4, yaw: 0, pitch: 0 });
  const where = el("b", { className: "num" }), slider = el("input", { type: "range", min: "0", max: `${Math.floor(L)}`, step: "10", ariaLabel: "Position on the course" });
  const move = (to: number) => { s = Math.min(L - 1, Math.max(0, to)); fly.yaw = fly.pitch = 0; world.setView(world.view); };
  slider.oninput = () => move(+slider.value); slider.onchange = () => slider.blur();   // hand the keys back
  const play = button("Pause", () => toggle()), toggle = () => { playing = !playing; if (playing && s >= L - 1) move(0); play.textContent = playing ? "Pause" : "Play"; };
  const speed = button("", () => faster(1, true)), label = (v: number) => (imperial ? `${v} mph` : `${Math.round((v * 1.609344) / 10) * 10} km/h`);
  const faster = (by: number, round = false) => { const i = SPEEDS.indexOf(mph) + by; mph = SPEEDS[round ? i % SPEEDS.length : Math.min(SPEEDS.length - 1, Math.max(0, i))]; speed.textContent = label(mph); }; faster(0);
  const view = button("From above", () => { const up = fly.height < 10; fly.height = up ? 26 : 2.4; fly.pitch = 0; view.textContent = up ? "From the road" : "From above"; world.setView(world.view); });
  const stops: [string, number][] = [...(PLACES[course.d.id] ?? []), ...course.d.segments.map((q): [string, number] => [q.name, (q.atKm - q.lengthM / 1000 - 0.05 + L / 1000) % (L / 1000)])];
  const jumps = stops.sort((a, b) => a[1] - b[1]).map(([name, km]) => button(name, () => move(km * 1000)));
  root.append(el("div", { className: "panel preview" }, el("div", { className: "stops" }, ...jumps), el("div", { className: "line" }, play, slider, where), el("div", { className: "line" }, speed, view, el("span", { textContent: "Drag to look around. Left and right arrows skip, up and down change speed, Space pauses." }), button("Back to setup", () => { location.href = location.pathname; }))));

  addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target === slider) return; const skip = unit / 4;
    const act: Record<string, () => void> = { ArrowLeft: () => move(s - skip), ArrowRight: () => move(s + skip), ArrowUp: () => faster(1), ArrowDown: () => faster(-1), " ": toggle, c: () => view.click(), h: () => document.body.classList.toggle("bare") };
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key; if (act[key]) { e.preventDefault(); if (!e.repeat || key.startsWith("Arrow")) act[key](); }
  });
  canvas.style.touchAction = "none";
  canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove = (e) => { if (!canvas.hasPointerCapture(e.pointerId)) return; fly.yaw -= e.movementX * 0.004; fly.pitch = Math.max(-1.2, Math.min(0.8, fly.pitch - e.movementY * 0.003)); };

  let last = performance.now();
  const frame = (now: number) => {
    const wall = Math.max(0, (now - last) / 1000), dt = Math.min(wall, 0.1); last = now;
    if (playing) { s += mph * 0.44704 * dt; if (s >= L - 1) { s = L - 1; toggle(); } }
    p.s = s; course.pose(s, p.pose); p.x = p.pose.x; p.z = p.pose.z;
    world.render(p, course, dt, wall); if (document.activeElement !== slider || playing) slider.value = `${s}`; where.textContent = `${(s / unit).toFixed(1)} / ${(L / unit).toFixed(1)} ${short}`;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
