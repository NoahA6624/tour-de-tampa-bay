/** One part of the warm-up. Power runs evenly from one share of threshold to another. */
export interface Step { name: string; seconds: number; from: number; to: number }
const spin: Step = { name: "Easy", seconds: 40, from: 0.5, to: 0.5 }, short: Step = { name: "Short effort", seconds: 20, from: 1.2, to: 1.2 };
/** A gentle build, a taste of race pace, three short efforts and a last easy minute: a bit over ten minutes. */
export const WARM_UP: Step[] = [
  { name: "Easy build", seconds: 240, from: 0.4, to: 0.65 }, { name: "Steady", seconds: 120, from: 0.75, to: 0.75 }, { name: "Race pace", seconds: 60, from: 0.92, to: 0.92 }, { ...spin, seconds: 60 },
  short, spin, short, spin, short, { ...spin, seconds: 90 },
];
export const WARM_UP_SECONDS = WARM_UP.reduce((n, s) => n + s.seconds, 0);

/** What is suggested after this many seconds. Null once the plan is done. */
export function suggest(t: number, ftp: number): { step: Step; watts: number; left: number; next: Step | null } | null {
  let at = 0; for (const [i, step] of WARM_UP.entries()) { if (t < at + step.seconds) return { step, watts: Math.round((ftp * (step.from + ((step.to - step.from) * (t - at)) / step.seconds)) / 5) * 5, left: at + step.seconds - t, next: WARM_UP[i + 1] ?? null }; at += step.seconds; }
  return null;
}
