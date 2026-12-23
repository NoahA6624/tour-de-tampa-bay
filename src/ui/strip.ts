import type { Sample } from "../devices/fit";
import { zoneColor } from "./analysis";
import { chart, GRID, HEART, INK, label, outlined, SOFT } from "./chart";
import { el } from "./dom";

const SPAN = 300;   // seconds on show
/** Power and heart rate over the last few minutes, along the bottom of the screen. Redraws when the recorder adds a sample, once a second. */
export class Strip {
  private drawn = -1; private readonly plot = chart("Power and heart rate over the last five minutes", (g, w, h) => this.draw(g, w, h));
  readonly node = el("div", { className: "panel strip" }, this.plot.node);
  constructor(private readonly samples: Sample[], private readonly ftp: number, private readonly maxHr: number) {}
  show(on: boolean) { this.node.hidden = !on; this.drawn = -1; }
  update() { if (this.node.hidden || this.samples.length === this.drawn) return; this.drawn = this.samples.length; this.plot.draw(); }
  private draw(g: CanvasRenderingContext2D, w: number, h: number) {
    const all = this.samples, n = all.length, first = Math.max(0, n - SPAN), step = w / SPAN, top = 15; let most = this.ftp * 2, beat = this.maxHr || 200, heart = false;
    for (let i = first; i < n; i++) { most = Math.max(most, all[i].power); if (all[i].hr) { heart = true; beat = Math.max(beat, all[i].hr!); } }
    // The newest second sits at the right edge and older ones move left.
    const x = (i: number) => w - (n - i) * step, y = (v: number) => h - (v / most) * (h - top), b = (v: number) => h - (v / beat) * (h - top);
    for (let i = first; i < n; i++) { g.fillStyle = zoneColor(all[i].power, this.ftp); const v = y(all[i].power); g.fillRect(x(i), v, step + 0.5, h - v); }
    g.fillStyle = GRID; for (let m = 1; m < SPAN / 60; m++) g.fillRect(w - m * 60 * step, top, 1, h - top);
    g.setLineDash([4, 4]); g.lineWidth = 1; g.strokeStyle = "rgba(255,255,255,.55)"; g.beginPath(); g.moveTo(0, y(this.ftp)); g.lineTo(w, y(this.ftp)); g.stroke(); g.setLineDash([]);
    if (heart) { g.beginPath(); let on = false; for (let i = first; i < n; i++) { const v = all[i].hr; if (!v) { on = false; continue; } if (on) g.lineTo(x(i) + step / 2, b(v)); else g.moveTo(x(i) + step / 2, b(v)); on = true; } outlined(g, HEART); }
    label(g, "Last 5 minutes", 0, 6); g.fillStyle = "#37b26c"; g.fillRect(w - (heart ? 142 : 56), 2, 9, 9); label(g, "Power", w - (heart ? 129 : 43), 6, "left", INK);
    if (heart) { g.fillStyle = HEART; g.fillRect(w - 84, 5, 14, 3); label(g, "Heart rate", w - 65, 6, "left", INK); }
    if (!n) label(g, "Starts with your first pedal stroke", w / 2, h / 2 + 6, "center", SOFT);
  }
}
