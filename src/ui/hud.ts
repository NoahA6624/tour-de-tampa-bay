import type { Ride, RiderState } from "../sim/ride";
import type { Settings } from "./settings";
import { el } from "./setup";

export const clock = (t: number, tenths = false) => { const x = tenths ? Math.round(t * 10) / 10 : Math.floor(t), h = Math.floor(x / 3600), m = Math.floor((x % 3600) / 60), s = x % 60, S = tenths ? s.toFixed(1).padStart(4, "0") : `${Math.floor(s)}`.padStart(2, "0"); return h ? `${h}:${`${m}`.padStart(2, "0")}:${S}` : `${m}:${S}`; };
const ZONES: [number, string][] = [[0.6, "#9aa5a8"], [0.76, "#3b8fd1"], [0.9, "#37b26c"], [1.05, "#f4c430"], [1.18, "#f08a35"], [99, "#e0433b"]];
export const zoneColor = (p: number, ftp: number) => ZONES.find(([z]) => p / ftp < z)![1];

export class Hud {
  private e: Record<string, HTMLElement> = {}; private map: HTMLCanvasElement; private prof: HTMLCanvasElement; private mapBase = document.createElement("canvas"); private profBase = document.createElement("canvas");
  private toastUntil = 0; private last = 0; private power3: number[] = []; private seen = 0; private laps = 0; private yMin: number; private yMax: number;
  private fit: { k: number; ox: number; oz: number };
  constructor(root: HTMLElement, readonly ride: Ride, readonly s: Settings, readonly source: string, acts: { camera(): void; pause(): void; end(): void }) {
    const n = (k: string, cls = "num") => (this.e[k] = el("span", { className: cls })), box = (k: string, label: string) => el("div", {}, this.wrap(n(k)), el("small", { textContent: label })), imp = s.imperial;
    this.e.zone = el("i");
    const power = el("div", { className: "panel power" }, el("div", { className: "num big" }, n("w"), el("em", { textContent: "W" })), el("div", { className: "zone" }, this.e.zone), el("div", { className: "line" }, box("wkg", "W/kg"), box("hr", "bpm"), box("cad", "rpm")), el("div", { className: "state" }, n("draft", ""), n("pos", "")));
    const top = el("div", { className: "panel top" }, box("v", imp ? "mph" : "km/h"), box("d", imp ? "miles" : "km"), box("t", "time"), box("lap", "to finish line"), box("up", imp ? "ft climbed" : "m climbed"));
    this.map = el("canvas", { width: 380, height: 440 }); this.prof = el("canvas", { width: 1400, height: 124 });
    const btn = (t: string, f: () => void) => { const b = el("button", { textContent: t }); b.onclick = () => { f(); b.blur(); }; return b; };
    this.e.keys = el("div", { className: "panel keys", innerHTML: `${source === "keyboard" ? "<b>↑ ↓</b> power, <b>Shift</b> bigger steps, <b>Space</b> sprint<br>" : ""}<b>← →</b> steer, <b>C</b> camera, <b>H</b> hide panels` }); this.e.keys.append(el("div", { className: "acts" }, btn("Camera", acts.camera), btn("Pause", acts.pause), btn("End ride", acts.end)));
    this.e.field = el("div", { className: "panel field" }); this.e.toast = el("div", { className: "panel toast hide" });
    root.append(power, top, el("div", { className: "panel map" }, this.map, n("g", "num grade")), this.e.field, el("div", { className: "panel prof" }, this.prof), this.e.keys, this.e.toast);
    const d = ride.course.d, x0 = Math.min(...d.x), x1 = Math.max(...d.x), z0 = Math.min(...d.z), z1 = Math.max(...d.z), k = Math.min(340 / (x1 - x0), 400 / (z1 - z0)); this.fit = { k, ox: 190 - (k * (x0 + x1)) / 2, oz: 220 - (k * (z0 + z1)) / 2 };
    this.yMin = Math.min(...d.y); this.yMax = Math.max(this.yMin + 12, ...d.y); this.drawBases();
  }
  private wrap(x: HTMLElement) { return el("div", {}, x); }
  private marks() { return this.ride.activeSegments.map(({ segment: g }) => ({ from: (g.atKm * 1000 - g.lengthM) / this.ride.course.length, to: (g.atKm * 1000) / this.ride.course.length, c: g.type === "sprint" ? "#37d67a" : "#ff5a5f" })); }
  private drawBases() {
    const d = this.ride.course.d, m = this.mapBase, p = this.profBase, F = this.fit; m.width = 380; m.height = 440; p.width = 1400; p.height = 124;
    const g = m.getContext("2d")!; g.lineJoin = "round"; const path = (a: number, b: number) => { g.beginPath(); for (let i = Math.max(0, Math.floor(a * d.x.length)); i <= b * d.x.length; i++) { const j = i % d.x.length; g.lineTo(d.x[j] * F.k + F.ox, d.z[j] * F.k + F.oz); } g.stroke(); };
    g.strokeStyle = "rgba(0,0,0,.55)"; g.lineWidth = 11; path(0, 1); g.strokeStyle = "#fff"; g.lineWidth = 5; path(0, 1); for (const s of this.marks()) { g.strokeStyle = s.c; g.lineWidth = 7; path(s.from, s.to); }
    const h = p.getContext("2d")!, y = (v: number) => 116 - ((v - this.yMin) / (this.yMax - this.yMin)) * 96; h.beginPath(); h.moveTo(0, 124); d.y.forEach((v, i) => h.lineTo((i / d.y.length) * 1400, y(v))); h.lineTo(1400, 124); h.fillStyle = "#2f8f98"; h.fill();
    for (const s of this.marks()) { h.fillStyle = s.c; h.globalAlpha = 0.45; h.fillRect(s.from * 1400, 0, (s.to - s.from) * 1400, 124); h.globalAlpha = 1; }
  }
  toast(big: string, small: string, secs = 5) { this.e.toast.replaceChildren(el("div", { className: "num", textContent: big }), el("div", { textContent: small })); this.e.toast.classList.remove("hide"); this.toastUntil = performance.now() + secs * 1000; }
  private set(k: string, v: string) { const x = this.e[k]; if (x.textContent !== v) x.textContent = v; }

  /** `hr`/`cadence` are null when nothing is measuring them. Panels refresh five times a second. */
  update(hr: number | null, cadence: number | null, force = false) {
    const now = performance.now(); if (now > this.toastUntil) this.e.toast.classList.add("hide"); if (!force && now - this.last < 200) return; this.last = now;
    const { ride, s } = this, p = ride.player, c = ride.course, imp = s.imperial, U = imp ? 1609.344 : 1000, L = c.length;
    this.power3.push(p.power); if (this.power3.length > 15) this.power3.shift(); const w = this.power3.reduce((a, b) => a + b) / this.power3.length;
    this.set("w", `${Math.round(w)}`); this.set("wkg", (w / p.massKg).toFixed(1)); this.set("hr", hr === null ? "--" : `${Math.round(hr)}`); this.set("cad", cadence === null ? "--" : `${Math.round(cadence)}`);
    this.e.zone.style.width = `${Math.min(100, (w / s.ftp) * 66)}%`; this.e.zone.style.background = zoneColor(w, s.ftp);
    const fixed = p.bike.kind === "tt" || p.ttKit; this.set("draft", p.draft > 0.03 ? `Draft ${Math.round(p.draft * 100)}%` : "In the wind"); this.e.draft.classList.toggle("on", p.draft > 0.03); this.set("pos", p.braking ? "Braking" : fixed ? "TT tuck" : p.tuck > 0.5 ? "Racing tuck" : "Relaxed");
    this.set("v", ((p.v * 3600) / U).toFixed(1)); this.set("d", (p.s / U).toFixed(2)); this.set("t", clock(ride.time)); const goal = this.s.mode === "race" ? this.s.laps * L : (ride.lap + 1) * L; this.set("lap", (Math.max(0, goal - p.s) / U).toFixed(1)); this.set("up", `${Math.round(ride.elevationGain * (imp ? 3.281 : 1))}`); this.set("g", `${p.grade >= 0 ? "" : "-"}${Math.abs(p.grade * 100).toFixed(1)}%`);
    const g = this.map.getContext("2d")!, F = this.fit, dot = (r: RiderState, col: string, R: number) => { g.beginPath(); g.arc(r.x * F.k + F.ox, r.z * F.k + F.oz, R, 0, 7); g.fillStyle = col; g.fill(); g.lineWidth = 3; g.strokeStyle = "#062b33"; g.stroke(); };
    g.clearRect(0, 0, 380, 440); g.drawImage(this.mapBase, 0, 0); for (const r of ride.riders) if (r !== p) dot(r, "#fff", 8); dot(p, "#f4c430", 12);
    const h = this.prof.getContext("2d")!, X = (c.wrap(p.s) / L) * 1400; h.clearRect(0, 0, 1400, 124); h.drawImage(this.profBase, 0, 0); h.fillStyle = "#f4c430"; h.fillRect(X - 3, 0, 6, 124);
    if (ride.riders.length > 1) this.e.field.replaceChildren(...[...ride.riders].sort((a, b) => b.s - a.s).map((r) => { const gap = r.s - p.s; return el("div", { className: r === p ? "me" : "" }, el("span", { textContent: r.name }), el("span", { className: "num", textContent: r === p ? "" : `${gap > 0 ? "+" : "-"}${(Math.abs(gap) / Math.max(2, p.v)).toFixed(1)} s` })); })); else this.e.field.hidden = true;
    for (; this.seen < ride.results.length; this.seen++) { const r = ride.results[this.seen]; this.toast(clock(r.seconds, true), r.segment.name); }
    if (ride.laps.length > this.laps) { this.laps = ride.laps.length; this.toast(clock(ride.laps[this.laps - 1], true), `Lap ${this.laps}`); }
  }
}
