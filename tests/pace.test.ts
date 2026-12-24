import { expect, it } from "vitest";
import { Pace } from "../src/world/pace";

/** Rides for some seconds at a frame rate, and counts how often the picture changed size. */
const ride = (p: Pace, seconds: number, fps: number | ((p: Pace) => number)) => { let changes = 0; for (let t = 0; t < seconds; ) { const wall = 1 / (typeof fps === "number" ? fps : fps(p)); t += wall; if (p.tick(wall)) changes++; } return changes; };

it("keeps the full picture through a stutter at the start", () => { const p = new Pace(); ride(p, 4.5, 8); ride(p, 60, 60); expect(p.ratio).toBe(1); });
it("draws fewer pixels on a slow computer, down to half", () => { const p = new Pace(); ride(p, 12, 20); expect(p.ratio).toBeLessThan(1); ride(p, 200, 20); expect(p.ratio).toBe(0.5); });
it("gets sharp again after a rough patch", () => { const p = new Pace(); ride(p, 25, 18); expect(p.ratio).toBeLessThan(0.8); ride(p, 60, 60); expect(p.ratio).toBe(1); });
it("does not keep switching when only the smaller picture runs well", () => { const p = new Pace(); expect(ride(p, 1200, (q) => (q.ratio > 0.9 ? 24 : 58))).toBeLessThan(30); });
