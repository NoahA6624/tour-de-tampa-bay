import type { Race } from "../sim/race";
import type { Ride } from "../sim/ride";
import { button, clock, el } from "./dom";
import { GroupsPanel, OrdersPanel, RadioPanel, type Timing } from "./panels";
import type { Settings } from "./settings";

const ZONES: [number, string][] = [[0.6, "#9aa5a8"], [0.76, "#3b8fd1"], [0.9, "#37b26c"], [1.05, "#f4c430"], [1.18, "#f08a35"], [99, "#e0433b"]];
const zoneColor = (p: number, ftp: number) => ZONES.find(([z]) => p / ftp < z)![1];
const YOU = "#f4c430", MW = 380, MH = 440, PW = 1400, PH = 124;

export interface HudOptions { keyboard: boolean; race: Race | null; timing: Timing | null; camera(): void; pause(): void; end(): void; shot(): void; record(): void }

export class Hud {
  private e: Record<string, HTMLElement> = {}; private map = el("canvas", { width: MW, height: MH }); private prof = el("canvas", { width: PW, height: PH }); private mapBase = el("canvas", { width: MW, height: MH }); private profBase = el("canvas", { width: PW, height: PH });
  private toastUntil = 0; private last = 0; private power3: number[] = []; private seen = 0; private laps = 0; private yMin: number; private yMax: number; private fit: { k: number; ox: number; oz: number };
  private goalName: HTMLElement;
  private groups = new GroupsPanel(); private radio = new RadioPanel(); readonly orders: OrdersPanel | null;

  constructor(root: HTMLElement, readonly ride: Ride, readonly s: Settings, readonly o: HudOptions) {
    const n = (k: string, cls = "num") => (this.e[k] = el("span", { className: cls })), box = (k: string, label: string) => el("div", {}, el("div", {}, n(k)), el("small", { textContent: label })), imp = s.imperial, others = ride.riders.length > 1;
    this.e.zone = el("i"); this.e.tank = el("i");
    const power = el("div", { className: "panel power" }, el("div", { className: "num big" }, n("w"), el("em", { textContent: "W" })), el("div", { className: "zone" }, this.e.zone), el("div", { className: "line" }, box("wkg", "W/kg"), box("hr", "bpm"), box("cad", "rpm")), el("div", { className: "state" }, n("draft", ""), n("pos", "")), ...(o.race ? [el("div", { className: "tank" }, el("small", { textContent: "Reserve" }), el("div", { className: "zone" }, this.e.tank))] : []));
    const lap = box("lap", "to finish line"); this.goalName = lap.querySelector("small")!;
    const top = el("div", { className: "panel top" }, box("v", imp ? "mph" : "km/h"), box("d", imp ? "miles" : "km"), box("t", "time"), lap, box("up", imp ? "ft climbed" : "m climbed"));
    const key = others && !o.race ? [el("p", { className: "key", innerHTML: "<i></i>you <i class=w></i>others" })] : [];
    const right = el("div", { className: "right" }, el("div", { className: "panel map" }, this.map, ...key, n("g", "num grade")), ...(o.race ? [this.groups.node] : o.timing ? [o.timing.node] : []));
    this.e.rec = button("Record", o.record);
    const keys = el("div", { className: "panel keys" }, el("div", { innerHTML: `${o.keyboard ? "<b>↑ ↓</b> power, <b>Shift</b> bigger steps<br><b>Space</b> sprint<br>" : ""}<b>← →</b> steer, <b>C</b> camera, <b>H</b> hide panels<br><b>S</b> screenshot, <b>R</b> record, <b>P</b> pause` }), el("div", { className: "acts" }, button("Camera", o.camera), button("Pause", o.pause), button("Photo", o.shot), this.e.rec, button("End ride", o.end)));
    this.orders = o.race ? new OrdersPanel(o.race) : null; this.e.toast = el("div", { className: "panel toast hide" });
    root.append(power, top, right, el("div", { className: "panel prof" }, this.prof), el("div", { className: "left" }, ...(this.orders ? [this.orders.node] : []), keys), this.radio.node, this.e.toast);
    const d = ride.course.d, x0 = Math.min(...d.x), x1 = Math.max(...d.x), z0 = Math.min(...d.z), z1 = Math.max(...d.z), k = Math.min(330 / (x1 - x0), 390 / (z1 - z0)); this.fit = { k, ox: MW / 2 - (k * (x0 + x1)) / 2, oz: MH / 2 - (k * (z0 + z1)) / 2 };
    this.yMin = Math.min(...d.y); this.yMax = Math.max(this.yMin + 12, ...d.y); this.drawBases();
  }

  recording(on: boolean) { this.e.rec.textContent = on ? "Stop" : "Record"; this.e.rec.classList.toggle("on", on); }
  private at(s: number) { const p = this.ride.course.pose(s); return { x: p.x * this.fit.k + this.fit.ox, y: p.z * this.fit.k + this.fit.oz, tx: p.tx, tz: p.tz }; }
  /** Stretches to colour on the map: sprints and climbs, or the time checks of a time trial. */
  private marks() {
    const c = this.ride.course, L = c.length; if (this.o.timing) return c.d.timeChecks.map((km) => ({ from: (km * 1000 - L * 0.006) / L, to: (km * 1000 + L * 0.006) / L, c: YOU }));
    return this.ride.activeSegments.map(({ segment: g }) => ({ from: (g.atKm * 1000 - g.lengthM) / L, to: (g.atKm * 1000) / L, c: g.type === "sprint" ? "#37d67a" : "#ff5a5f" }));
  }
  private drawBases() {
    const d = this.ride.course.d, F = this.fit, g = this.mapBase.getContext("2d")!; g.lineJoin = "round";
    const path = (a: number, b: number) => { g.beginPath(); for (let i = Math.max(0, Math.floor(a * d.x.length)); i <= b * d.x.length; i++) { const j = i % d.x.length; g.lineTo(d.x[j] * F.k + F.ox, d.z[j] * F.k + F.oz); } g.stroke(); };
    g.strokeStyle = "rgba(0,0,0,.55)"; g.lineWidth = 11; path(0, 1); g.strokeStyle = "#fff"; g.lineWidth = 5; path(0, 1); for (const s of this.marks()) { g.strokeStyle = s.c; g.lineWidth = 9; path(s.from, s.to); }
    // Chequered finish line across the course, with its name beside it.
    const f = this.at(0); g.save(); g.translate(f.x, f.y); g.rotate(Math.atan2(f.tz, f.tx)); for (let i = 0; i < 2; i++) for (let j = 0; j < 6; j++) { g.fillStyle = (i + j) % 2 ? "#fff" : "#101418"; g.fillRect(i * 6 - 6, j * 6 - 18, 6, 6); } g.restore();
    const left = f.x > MW * 0.6; g.font = "italic 900 24px 'Arial Narrow',Arial"; g.textAlign = left ? "right" : "left"; g.lineWidth = 6; g.strokeStyle = "#062b33"; const tx = f.x + (left ? -24 : 24), ty = f.y + 8; g.strokeText("FINISH", tx, ty); g.fillStyle = "#fff"; g.fillText("FINISH", tx, ty);
    const h = this.profBase.getContext("2d")!, y = (v: number) => 116 - ((v - this.yMin) / (this.yMax - this.yMin)) * 96; h.beginPath(); h.moveTo(0, PH); d.y.forEach((v, i) => h.lineTo((i / d.y.length) * PW, y(v))); h.lineTo(PW, PH); h.fillStyle = "#2f8f98"; h.fill();
    for (const s of this.marks()) { h.fillStyle = s.c; h.globalAlpha = 0.45; h.fillRect(s.from * PW, 0, (s.to - s.from) * PW, PH); h.globalAlpha = 1; }
    for (let i = 0; i < 2; i++) for (let j = 0; j < 12; j++) { h.fillStyle = (i + j) % 2 ? "#fff" : "#101418"; h.fillRect(PW - 22 + i * 11, j * 11, 11, 11); }
  }
  toast(big: string, small: string, secs = 5) { this.e.toast.replaceChildren(el("div", { className: "num", textContent: big }), el("div", { textContent: small })); this.e.toast.classList.remove("hide"); this.toastUntil = performance.now() + secs * 1000; }
  private set(k: string, v: string) { const x = this.e[k]; if (x.textContent !== v) x.textContent = v; }

  private drawDots() {
    const g = this.map.getContext("2d")!, { ride, o } = this, p = ride.player, dot = (x: number, y: number, col: string, R: number) => { g.beginPath(); g.arc(x, y, R, 0, 7); g.fillStyle = col; g.fill(); g.lineWidth = 3; g.strokeStyle = "#062b33"; g.stroke(); };
    g.clearRect(0, 0, MW, MH); g.drawImage(this.mapBase, 0, 0);
    if (o.race) {
      g.font = "italic 900 21px 'Arial Narrow',Arial"; g.textAlign = "center"; g.textBaseline = "middle";
      for (const q of [...o.race.groups].reverse().sort((a, b) => +a.player - +b.player)) { const c = this.at(q.head); dot(c.x, c.y, q.player ? YOU : "#fff", 16); g.fillStyle = "#062b33"; g.fillText(q.label, c.x - 1, c.y + 1); }
      return;
    }
    const F = this.fit; for (const r of ride.riders) if (r !== p) dot(r.x * F.k + F.ox, r.z * F.k + F.oz, "#fff", 7); dot(p.x * F.k + F.ox, p.z * F.k + F.oz, YOU, 12);
  }

  /** `hr` and `cadence` are null when nothing is measuring them. Panels refresh five times a second. */
  update(hr: number | null, cadence: number | null) {
    const now = performance.now(); if (now > this.toastUntil) this.e.toast.classList.add("hide"); if (now - this.last < 200) return; this.last = now;
    const { ride, s, o } = this, p = ride.player, c = ride.course, imp = s.imperial, U = imp ? 1609.344 : 1000, L = c.length;
    this.power3.push(p.power); if (this.power3.length > 15) this.power3.shift(); const w = this.power3.reduce((a, b) => a + b) / this.power3.length;
    this.set("w", `${Math.round(w)}`); this.set("wkg", (w / p.massKg).toFixed(1)); this.set("hr", hr === null ? "--" : `${Math.round(hr)}`); this.set("cad", cadence === null ? "--" : `${Math.round(cadence)}`);
    this.e.zone.style.width = `${Math.min(100, (w / s.ftp) * 66)}%`; this.e.zone.style.background = zoneColor(w, s.ftp);
    const fixed = p.bike.kind === "tt" || p.ttKit; this.set("draft", p.draft > 0.03 ? `Draft ${Math.round(p.draft * 100)}%` : "In the wind"); this.e.draft.classList.toggle("on", p.draft > 0.03); this.set("pos", p.braking ? "Easing for the corner" : fixed ? "TT tuck" : p.tuck > 0.5 ? "Racing tuck" : "Relaxed");
    const goal = s.mode === "free" ? (ride.lap + 1) * L : s.laps * L, gone = Math.max(0, p.s);
    this.set("v", ((p.v * 3600) / U).toFixed(1)); this.set("d", (gone / U).toFixed(2)); this.set("t", clock(ride.time)); this.set("lap", o.race?.minutes ? (o.race.counting ? `${o.race.lapsToGo}` : clock(Math.max(0, o.race.minutes * 60 - ride.time))) : (Math.max(0, goal - gone) / U).toFixed(1)); if (o.race?.minutes) this.goalName.textContent = o.race.counting ? (o.race.lapsToGo === 1 ? "last lap" : "laps to go") : "time left"; this.set("up", `${Math.round(ride.elevationGain * (imp ? 3.281 : 1))}`); this.set("g", `${p.grade >= 0 ? "" : "-"}${Math.abs(p.grade * 100).toFixed(1)}%`);
    this.drawDots();
    const h = this.prof.getContext("2d")!; h.clearRect(0, 0, PW, PH); h.drawImage(this.profBase, 0, 0); h.fillStyle = YOU; h.fillRect((c.wrap(p.s) / L) * PW - 3, 0, 6, PH);
    if (o.race) { const left = o.race.me.energy.left; this.groups.update(o.race); this.orders!.mark(); this.radio.update(o.race.radio.log, o.race.time); this.e.tank.style.width = `${left * 100}%`; this.e.tank.style.background = left > 0.5 ? "#37b26c" : left > 0.2 ? YOU : "#e0433b"; }
    o.timing?.update();
    for (; this.seen < ride.results.length; this.seen++) { const r = ride.results[this.seen]; this.toast(clock(r.seconds, true), r.segment.name); }
    if (ride.laps.length > this.laps) { this.laps = ride.laps.length; const time = clock(ride.laps[this.laps - 1], true), R = o.race; if (R?.finished || o.timing) return;
      if (R?.minutes && R.bell > p.s && R.bell - p.s < L) this.toast("Bonus sprint", "Next time across the line: 3, 2 and 1 seconds", 7);
      else this.toast(time, R?.minutes && R.counting ? (R.lapsToGo === 1 ? "Last lap" : `${R.lapsToGo} laps to go`) : `Lap ${this.laps}`); }
  }
}
