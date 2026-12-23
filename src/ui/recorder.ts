import { encodeFit, type LapMark, type Sample } from "../devices/fit";
import type { Ride } from "../sim/ride";

const KEY = "totb-unfinished";
interface Saved { start: number; ascent: number; laps: LapMark[]; rows: (number | null)[][] }

/** One sample a second. A copy goes to browser storage every 20 s, so a crash or closed tab does not lose the ride. */
export class Recorder {
  readonly samples: Sample[] = []; readonly start = Date.now(); private next = 0;
  constructor(readonly backup = true) {}
  tick(ride: Ride, hr: number | null, cadence: number | null) {
    if (ride.time < this.next) return;
    const p = ride.player, [lat, lon] = ride.course.latLon(p.x, p.z);
    this.samples.push({ t: this.next, lat, lon, alt: p.pose.y, dist: Math.max(0, p.s), speed: p.v, power: Math.round(p.power), cadence: cadence === null ? null : Math.round(cadence), hr: hr === null ? null : Math.round(hr) });
    this.next = Math.floor(ride.time) + 1; if (this.samples.length % 20 === 0) this.keep(ride);
  }
  private laps(ride: Ride): LapMark[] { let t = 0; const out = ride.laps.map((l) => ({ start: t, end: (t += l) })); const end = this.samples.at(-1)?.t ?? 0; if (end - t >= 1) out.push({ start: t, end }); return out; }
  private keep(ride: Ride) { if (this.backup) try { localStorage.setItem(KEY, JSON.stringify({ start: this.start, ascent: ride.elevationGain, laps: this.laps(ride), rows: this.samples.map((s) => [s.t, +s.lat.toFixed(6), +s.lon.toFixed(6), +s.alt.toFixed(1), +s.dist.toFixed(1), +s.speed.toFixed(2), s.power, s.cadence, s.hr]) } satisfies Saved)); } catch (e) { console.warn("Backup copy not saved", e); } }
  save(ride: Ride) { download(encodeFit(this.samples, this.laps(ride), this.start, ride.elevationGain), this.start); Recorder.clear(); }
  get averagePower() { return this.samples.length ? this.samples.reduce((a, s) => a + s.power, 0) / this.samples.length : 0; }
  static clear() { localStorage.removeItem(KEY); }
  static unfinished(): (() => void) | null {
    let s: Saved; try { s = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (!s?.rows.length) return null; } catch { return null; }
    return () => { download(encodeFit(s.rows.map((r) => ({ t: r[0]!, lat: r[1]!, lon: r[2]!, alt: r[3]!, dist: r[4]!, speed: r[5]!, power: r[6]!, cadence: r[7], hr: r[8] })), s.laps, s.start, s.ascent), s.start); Recorder.clear(); };
  }
}
/** Hands a file to the browser's Downloads folder. */
export function save(b: Blob, name: string) { const a = document.createElement("a"), url = URL.createObjectURL(b); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
export const stamp = (t = Date.now()) => { const d = new Date(t), p = (n: number) => `${n}`.padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };
const download = (b: Uint8Array, start: number) => save(new Blob([b as Uint8Array<ArrayBuffer>], { type: "application/octet-stream" }), `tour-of-tampa-bay-${stamp(start)}.fit`);
