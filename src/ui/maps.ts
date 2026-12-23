import type { Course } from "../sim/course";

/** A stretch to colour on the map and the profile, as shares of a lap. */
export interface Mark { from: number; to: number; c: string }
export interface Fit { k: number; ox: number; oz: number }
export const SPRINT = "#37d67a", CLIMB = "#ff5a5f", CHECK = "#f4c430";
export const segmentMarks = (c: Course, list = c.d.segments): Mark[] => list.map((g) => ({ from: (g.atKm * 1000 - g.lengthM) / c.length, to: (g.atKm * 1000) / c.length, c: g.type === "sprint" ? SPRINT : CLIMB }));
export const checkMarks = (c: Course): Mark[] => c.d.timeChecks.map((km) => ({ from: (km * 1000) / c.length - 0.006, to: (km * 1000) / c.length + 0.006, c: CHECK }));

export function fitMap(c: Course, w: number, h: number): Fit {
  const d = c.d, x0 = Math.min(...d.x), x1 = Math.max(...d.x), z0 = Math.min(...d.z), z1 = Math.max(...d.z), k = Math.min((w - 50) / (x1 - x0), (h - 50) / (z1 - z0)); return { k, ox: w / 2 - (k * (x0 + x1)) / 2, oz: h / 2 - (k * (z0 + z1)) / 2 };
}
export function drawMap(g: CanvasRenderingContext2D, c: Course, F: Fit, marks: Mark[], w: number) {
  const d = c.d; g.lineJoin = "round";
  const path = (a: number, b: number) => { const n = d.x.length; g.beginPath(); for (let i = Math.floor(a * n); i <= b * n; i++) { const j = ((i % n) + n) % n; g.lineTo(d.x[j] * F.k + F.ox, d.z[j] * F.k + F.oz); } g.stroke(); };
  g.strokeStyle = "rgba(0,0,0,.55)"; g.lineWidth = 11; path(0, 1); g.strokeStyle = "#fff"; g.lineWidth = 5; path(0, 1); for (const s of marks) { g.strokeStyle = s.c; g.lineWidth = 9; path(s.from, s.to); }
  // Chequered finish line across the course, with its name beside it.
  const p = c.pose(0), x = p.x * F.k + F.ox, y = p.z * F.k + F.oz; g.save(); g.translate(x, y); g.rotate(Math.atan2(p.tz, p.tx)); for (let i = 0; i < 2; i++) for (let j = 0; j < 6; j++) { g.fillStyle = (i + j) % 2 ? "#fff" : "#101418"; g.fillRect(i * 6 - 6, j * 6 - 18, 6, 6); } g.restore();
  const left = x > w * 0.6; g.font = "italic 900 24px 'Arial Narrow',Arial"; g.textAlign = left ? "right" : "left"; g.lineWidth = 6; g.strokeStyle = "#062b33"; const tx = x + (left ? -24 : 24), ty = y + 8; g.strokeText("FINISH", tx, ty); g.fillStyle = "#fff"; g.fillText("FINISH", tx, ty);
}
export function drawProfile(g: CanvasRenderingContext2D, c: Course, marks: Mark[], w: number, h: number) {
  const ys = c.d.y, lo = Math.min(...ys), hi = Math.max(lo + 12, ...ys), y = (v: number) => h - 8 - ((v - lo) / (hi - lo)) * (h - 28); g.beginPath(); g.moveTo(0, h); ys.forEach((v, i) => g.lineTo((i / ys.length) * w, y(v))); g.lineTo(w, h); g.fillStyle = "#2f8f98"; g.fill();
  for (const s of marks) { g.fillStyle = s.c; g.globalAlpha = 0.45; g.fillRect(s.from * w, 0, (s.to - s.from) * w, h); g.globalAlpha = 1; }
  for (let i = 0; i < 2; i++) for (let j = 0; j * 11 < h; j++) { g.fillStyle = (i + j) % 2 ? "#fff" : "#101418"; g.fillRect(w - 22 + i * 11, j * 11, 11, 11); }
}
