import type { Sample } from "../devices/fit";
import type { Course } from "../sim/course";
import type { Race } from "../sim/race";
import type { Ride } from "../sim/ride";
import type { Roam } from "../sim/roam";
import { zoneColor } from "./analysis";
import { button, clock, el } from "./dom";
import { checkMarks, drawMap, drawProfile, fitMap, segmentMarks, type Fit } from "./maps";
import { GroupsPanel, OrdersPanel, RadioPanel, type Timing } from "./panels";
import { RoamHud, toLine } from "./roamhud";
import type { MapFiles } from "./roammap";
import { remember, type Settings } from "./settings";
import { Strip } from "./strip";

const YOU = "#f4c430", MW = 380, MH = 440, PW = 1400, PH = 124;

export interface HudOptions { keyboard: boolean; race: Race | null; timing: Timing | null; samples: Sample[]; /** For riding anywhere: the road being laid, and the world on show. */ free?: { roam: Roam; files(): MapFiles } | null; camera(): void; pause(): void; end(): void; shot(): void; record(): void }

export class Hud {
  private e: Record<string, HTMLElement> = {}; private map = el("canvas", { width: MW, height: MH }); private prof = el("canvas", { width: PW, height: PH }); private mapBase = el("canvas", { width: MW, height: MH }); private profBase = el("canvas", { width: PW, height: PH });
  private toastUntil = 0; private last = 0; private power3: number[] = []; private seen = 0; private laps = 0; private fit: Fit;
  private goalName: HTMLElement; private strip: Strip;
  private groups = new GroupsPanel(); private radio = new RadioPanel(); readonly orders: OrdersPanel | null; readonly roam: RoamHud | null = null; private place: Course;

  constructor(root: HTMLElement, readonly ride: Ride, readonly s: Settings, readonly o: HudOptions) {
    const n = (k: string, cls = "num") => (this.e[k] = el("span", { className: cls })), box = (k: string, label: string) => el("div", {}, el("div", {}, n(k)), el("small", { textContent: label })), imp = s.imperial, others = ride.riders.length > 1;
    this.place = o.free?.roam.loop.course ?? ride.course; if (o.free) this.roam = new RoamHud(ride, o.free.roam, imp, o.free.files, (big, small, secs) => this.toast(big, small, secs)); const free = this.roam;
    this.e.zone = el("i"); this.e.tank = el("i");
    const power = el("div", { className: "panel power" }, el("div", { className: "num big" }, n("w"), el("em", { textContent: "W" })), el("div", { className: "zone" }, this.e.zone), el("div", { className: "line" }, box("wkg", "W/kg"), box("hr", "bpm"), box("cad", "rpm")), el("div", { className: "state" }, n("draft", ""), n("pos", "")), ...(o.race ? [el("div", { className: "tank" }, el("small", { textContent: "Reserve" }), el("div", { className: "zone" }, this.e.tank))] : []));
    const lap = box("lap", "to finish line"); this.goalName = lap.querySelector("small")!;
    const top = el("div", { className: "panel top" }, box("v", imp ? "mph" : "km/h"), box("d", imp ? "miles" : "km"), box("t", "time"), lap, box("up", imp ? "ft climbed" : "m climbed"));
    const key = others && !o.race ? [el("p", { className: "key", innerHTML: "<i></i>you <i class=w></i>others" })] : [];
    const right = el("div", { className: free ? "right free" : "right" }, el("div", { className: "panel map" }, ...(free ? [free.mapBox, free.street] : [this.map, ...key]), n("g", "num grade")), ...(free ? [free.box] : []), ...(o.race ? [this.groups.node] : o.timing ? [o.timing.node] : []));
    this.e.rec = button("Record", o.record);
    const keys = el("div", { className: "panel keys" }, el("div", { innerHTML: `${o.keyboard ? "<b>↑ ↓</b> power, <b>Shift</b> bigger steps<br><b>Space</b> sprint<br>" : ""}<b>← →</b> steer, <b>C</b> camera, <b>G</b> graph<br><b>H</b> hide panels, <b>P</b> pause<br><b>S</b> screenshot, <b>R</b> record${free ? "<br><b>U</b> turn around, <b>M</b> map<br>Tap <b>← →</b> to pick a turn" : ""}` }), el("div", { className: "acts" }, button("Camera", o.camera), button("Pause", o.pause), button("Photo", o.shot), button("Graph", () => this.graph()), this.e.rec, button("End ride", o.end)));
    this.orders = o.race ? new OrdersPanel(o.race) : null; this.e.toast = el("div", { className: "panel toast hide" });
    this.strip = new Strip(o.samples, s.ftp, s.maxHr); this.strip.show(s.graph); this.e.prof = el("div", { className: s.graph ? "panel prof shared" : "panel prof" }, this.prof);
    root.append(power, top, right, this.e.prof, this.strip.node, el("div", { className: "left" }, ...(this.orders ? [this.orders.node] : []), keys), this.radio.node, ...(free ? [free.turns] : []), this.e.toast);
    this.fit = fitMap(this.place, MW, MH); this.drawBases();
  }

  /** Shows or hides the power graph. The course profile makes room for it. */
  graph() { const on = (this.s.graph = !this.s.graph); this.strip.show(on); this.e.prof.classList.toggle("shared", on); remember("graph", on); }
  recording(on: boolean) { this.e.rec.textContent = on ? "Stop" : "Record"; this.e.rec.classList.toggle("on", on); }
  private at(s: number) { const p = this.ride.course.pose(s); return { x: p.x * this.fit.k + this.fit.ox, y: p.z * this.fit.k + this.fit.oz, tx: p.tx, tz: p.tz }; }
  /** Stretches to colour on the map: sprints and climbs, or the time checks of a time trial. */
  private marks() {
    const c = this.place; return this.o.timing ? checkMarks(c) : segmentMarks(c, this.ride.activeSegments.map((q) => q.segment));
  }
  private drawBases() { const c = this.place, marks = this.marks(), g = this.profBase.getContext("2d")!; if (!this.roam) drawMap(this.mapBase.getContext("2d")!, c, this.fit, marks, MW); g.clearRect(0, 0, PW, PH); drawProfile(g, c, marks, PW, PH); }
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
    const now = performance.now(); if (now > this.toastUntil) this.e.toast.classList.add("hide"); if (this.roam && !/\b(bare|over)\b/.test(document.body.className)) this.roam.map.draw(now); if (now - this.last < 200) return; this.last = now;
    const { ride, s, o } = this, p = ride.player, free = this.roam?.roam, c = free?.loop.course ?? ride.course, imp = s.imperial, U = imp ? 1609.344 : 1000, L = c.length;
    this.power3.push(p.power); if (this.power3.length > 15) this.power3.shift(); const w = this.power3.reduce((a, b) => a + b) / this.power3.length;
    this.set("w", `${Math.round(w)}`); this.set("wkg", (w / p.massKg).toFixed(1)); this.set("hr", hr === null ? "--" : `${Math.round(hr)}`); this.set("cad", cadence === null ? "--" : `${Math.round(cadence)}`);
    this.e.zone.style.width = `${Math.min(100, (w / s.ftp) * 66)}%`; this.e.zone.style.background = zoneColor(w, s.ftp);
    const fixed = p.bike.kind === "tt" || p.ttKit; this.set("draft", p.draft > 0.03 ? `Draft ${Math.round(p.draft * 100)}%` : "In the wind"); this.e.draft.classList.toggle("on", p.draft > 0.03); this.set("pos", p.braking ? "Easing for the corner" : fixed ? "TT tuck" : p.tuck > 0.5 ? "Racing tuck" : "Relaxed");
    const goal = s.mode === "free" ? (ride.lap + 1) * L : s.laps * L, gone = Math.max(0, p.s);
    this.set("v", ((p.v * 3600) / U).toFixed(1)); this.set("d", (gone / U).toFixed(2)); this.set("t", clock(ride.time)); this.set("lap", o.race?.minutes ? (o.race.counting ? `${o.race.lapsToGo}` : clock(Math.max(0, o.race.minutes * 60 - ride.time))) : (Math.max(0, goal - gone) / U).toFixed(1)); if (free) { const left = toLine(free, p.s); this.set("lap", left === null ? "--" : (left / U).toFixed(1)); this.goalName.textContent = left === null ? "off the course" : "to finish line"; } if (o.race?.minutes) this.goalName.textContent = o.race.counting ? (o.race.lapsToGo === 1 ? "last lap" : "laps to go") : "time left"; this.set("up", `${Math.round(ride.elevationGain * (imp ? 3.281 : 1))}`); this.set("g", `${p.grade >= 0 ? "" : "-"}${Math.abs(p.grade * 100).toFixed(1)}%`);
    if (this.roam) { this.roam.update(); if (c !== this.place) { this.place = c; this.drawBases(); } } else this.drawDots(); this.strip.update(); const spot = free ? free.station(p.s) : c.wrap(p.s);
    const h = this.prof.getContext("2d")!; h.clearRect(0, 0, PW, PH); h.drawImage(this.profBase, 0, 0); if (spot !== null) { h.fillStyle = YOU; h.fillRect((spot / L) * PW - 3, 0, 6, PH); }
    if (o.race) { const left = o.race.me.energy.left; this.groups.update(o.race); this.orders!.mark(); this.radio.update(o.race.radio.log, o.race.time); this.e.tank.style.width = `${left * 100}%`; this.e.tank.style.background = left > 0.5 ? "#37b26c" : left > 0.2 ? YOU : "#e0433b"; }
    o.timing?.update();
    for (; this.seen < ride.results.length; this.seen++) { const r = ride.results[this.seen]; this.toast(clock(r.seconds, true), r.segment.name); }
    if (ride.laps.length > this.laps) { this.laps = ride.laps.length; const time = clock(ride.laps[this.laps - 1], true), R = o.race; if (R?.finished || o.timing) return;
      if (R?.minutes && R.bell > p.s && R.bell - p.s < L) this.toast("Bonus sprint", "Next time across the line: 3, 2 and 1 seconds", 7);
      else this.toast(time, R?.minutes && R.counting ? (R.lapsToGo === 1 ? "Last lap" : `${R.lapsToGo} laps to go`) : `Lap ${this.laps}`); }
  }
}
