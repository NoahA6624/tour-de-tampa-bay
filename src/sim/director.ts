import type { Racer } from "./field";

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface Move {
  size: number;
  /** Threshold power of its riders against the bunch average: 1 is average. */
  strength: number;
  /** Reserve they have left, 0 to 1. */
  reserve: number;
  /** Seconds in front, and metres still to race. */
  gap: number; left: number;
  /** Riders in it that other teams are riding for. */
  leaders: number;
  /** Stage races only: seconds they would have to gain to pass our best-placed rider. */
  overall?: number;
}
/**
 * How worried we should be, 0 to 100. Strong, fresh riders in a group of a useful size are dangerous, and so is any gap
 * close to what a bunch can still bring back: about a minute for every 10 km. The weights are our own estimates.
 */
export function danger(m: Move): number {
  const size = m.size === 1 ? -6 : m.size <= 7 ? 3 * m.size : 14, catchable = Math.max(5, (m.left / 10000) * 60);
  return clamp(32 + 170 * (m.strength - 1) + 30 * (m.reserve - 0.6) + 10 * Math.min(m.leaders, 2) + size + (m.gap > 1 ? 55 * clamp(m.gap / catchable - 0.35, -0.2, 0.8) : 0) + (m.left < 3500 ? 26 : m.left < 10000 ? 10 : 0) + (m.overall === undefined ? 0 : m.overall > 180 ? -12 : 26 * (1 - m.overall / 180)), 0, 100);
}

export interface Candidate { racer: Racer; /** Metres behind the move. */ behind: number; you: boolean; cracked: boolean; free: boolean; onDuty: boolean }
/** Who should go with a move: fresh, strong, close to it, and not the rider we are saving unless the finish is near. */
export function pickCover(list: Candidate[], protectedId: number, left: number, average: number): { best: Candidate | null; able: Candidate[] } {
  const able = list.filter((c) => c.free && !c.cracked && c.racer.energy.left > 0.5 && c.behind < 26);
  const worth = (c: Candidate) => c.racer.energy.left + 2 * (c.racer.energy.cp / average - 1) - c.behind / 40 + (c.onDuty ? 0.25 : 0) - (c.racer.r.id === protectedId ? (left < 8000 ? 0.35 : 1.2) : 0);
  return { best: able.sort((a, b) => worth(b) - worth(a))[0] ?? null, able };
}
