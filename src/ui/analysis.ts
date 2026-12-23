import type { Sample } from "../devices/fit";

/** Upper edge of each power zone as a share of threshold, and its color. The panel, the live graph and the report all use these. */
export const ZONES: [number, string][] = [[0.6, "#9aa5a8"], [0.76, "#3b8fd1"], [0.9, "#37b26c"], [1.05, "#f4c430"], [1.18, "#f08a35"], [99, "#e0433b"]];
/** The same for heart rate, as a share of the maximum. */
export const HR_ZONES: [number, string][] = [[0.6, "#9aa5a8"], [0.7, "#3b8fd1"], [0.8, "#37b26c"], [0.9, "#f4c430"], [99, "#e0433b"]];
export const zoneOf = (share: number, zones = ZONES) => { for (let i = 0; i < zones.length - 1; i++) if (share < zones[i][0]) return i; return zones.length - 1; };
export const zoneColor = (watts: number, ftp: number) => ZONES[zoneOf(watts / ftp)][1];

export const mean = (v: ArrayLike<number>) => { let sum = 0; for (let i = 0; i < v.length; i++) sum += v[i]; return v.length ? sum / v.length : null; };
export const highest = (v: ArrayLike<number>) => { let top = -Infinity; for (let i = 0; i < v.length; i++) top = Math.max(top, v[i]); return v.length ? top : null; };
/** Readings from a sensor. A strap that has lost contact sends 0, which is no heart rate at all. */
export const heartRates = (all: Sample[]) => all.flatMap((q) => (q.hr ? [q.hr] : []));
/** Cadence while pedaling, so coasting does not drag the average down. */
export const cadences = (all: Sample[]) => all.flatMap((q) => (q.cadence ? [q.cadence] : []));

/** Power for each second of riding. A pause takes no ride time, so it leaves no gap; a missing second counts as 0 W. */
export function perSecond(all: Sample[]) {
  if (!all.length) return new Float64Array(0);
  const from = all[0].t, out = new Float64Array(Math.max(0, Math.floor(all[all.length - 1].t - from)) + 1); for (const q of all) out[Math.floor(q.t - from)] = q.power; return out;
}
/** Weighted average: 30 s rolling averages, to the fourth power. Null for a ride under 30 s. */
export function weightedPower(watts: ArrayLike<number>) {
  if (watts.length < 30) return null; let sum = 0, total = 0;
  for (let i = 0; i < watts.length; i++) { sum += watts[i] - (i >= 30 ? watts[i - 30] : 0); if (i >= 29) total += (sum / 30) ** 4; }
  return (total / (watts.length - 29)) ** 0.25;
}
/** 100 is an hour at threshold. */
export const trainingLoad = (seconds: number, weighted: number, ftp: number) => (ftp > 0 ? ((seconds * weighted * (weighted / ftp)) / (ftp * 3600)) * 100 : null);
/** Muscles turn about a quarter of the energy they burn into work, so kilojoules at the pedals come close to kilocalories burned. */
export const energyKcal = (watts: ArrayLike<number>) => (mean(watts) ?? 0) * watts.length / 1000;

export interface Best { seconds: number; watts: number; /** Second of the ride it began. */ from: number }
export const DURATIONS = [5, 15, 30, 60, 120, 300, 600, 1200, 3600];
/** Best average power for each duration the ride was long enough for. */
export function bestPower(watts: ArrayLike<number>, durations = DURATIONS): Best[] {
  const sum = new Float64Array(watts.length + 1); for (let i = 0; i < watts.length; i++) sum[i + 1] = sum[i] + watts[i];
  return durations.filter((d) => d > 0 && d <= watts.length).map((d) => { let top = -1, from = 0; for (let i = d; i <= watts.length; i++) if (sum[i] - sum[i - d] > top) { top = sum[i] - sum[i - d]; from = i - d; } return { seconds: d, watts: top / d, from }; });
}
/** Durations for a smooth curve, evenly spaced on a log scale and including the ones in the table. */
export function curveDurations(length: number) {
  const out = new Set(DURATIONS.filter((d) => d <= length)); for (let i = 0; i <= 60; i++) { const d = Math.round(5 * (3600 / 5) ** (i / 60)); if (d <= length) out.add(d); }
  if (length >= 5 && length < 3600) out.add(length); return [...out].sort((a, b) => a - b);
}

/** Seconds spent in each zone. */
export function zoneTimes(values: ArrayLike<number>, reference: number, zones = ZONES) { const out = zones.map(() => 0); if (reference > 0) for (let i = 0; i < values.length; i++) out[zoneOf(values[i] / reference, zones)]++; return out; }
export interface Histogram { from: number; width: number; counts: number[] }
export function histogram(values: ArrayLike<number>, width: number, from: number, to: number): Histogram {
  const counts = new Array<number>(Math.max(1, Math.ceil((to - from) / width))).fill(0);
  for (let i = 0; i < values.length; i++) counts[Math.max(0, Math.min(counts.length - 1, Math.floor((values[i] - from) / width)))]++;
  return { from, width, counts };
}
/** A round step that splits `range` into at most `parts`. */
export function roundStep(range: number, parts: number) { const raw = Math.max(1e-6, range / parts), ten = 10 ** Math.floor(Math.log10(raw)); return ten * ([1, 2, 5].find((k) => k * ten >= raw - 1e-9) ?? 10); }

export interface Column { from: number; to: number; power: number; hr: number | null; cadence: number | null }
/** The ride squeezed into at most `count` columns for drawing, each the average of its samples. */
export function columns(all: Sample[], count: number): Column[] {
  const n = Math.min(all.length, Math.max(1, Math.floor(count))), avg = (part: Sample[], k: "hr" | "cadence") => mean(part.flatMap((q) => (q[k] === null || (k === "hr" && !q.hr) ? [] : [q[k]!])));
  return Array.from({ length: n }, (_, i) => { const from = Math.floor((i * all.length) / n), to = Math.floor(((i + 1) * all.length) / n), part = all.slice(from, to); return { from, to, power: mean(part.map((q) => q.power))!, hr: avg(part, "hr"), cadence: avg(part, "cadence") }; });
}

export interface Lap { seconds: number; power: number | null; hr: number | null; /** The ride ended before the lap did. */ part: boolean }
/** Each lap with its averages. Empty unless there is more than one to compare. */
export function lapTable(laps: number[], all: Sample[]): Lap[] {
  let start = 0; const end = all.length ? all[all.length - 1].t : 0, lap = (seconds: number, part: boolean): Lap => { const q = all.filter((x) => x.t >= start && x.t < start + seconds); start += seconds; return { seconds, power: mean(q.map((x) => x.power)), hr: mean(heartRates(q)), part }; };
  const out = laps.map((t) => lap(t, false)); if (end - start >= 5) out.push(lap(end - start, true)); return out.length > 1 ? out : [];
}
