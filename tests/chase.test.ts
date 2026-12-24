import { describe, expect, it } from "vitest";
import type { Race } from "../src/sim/race";
import { makeRider, Ride } from "../src/sim/ride";
import { run, tampa } from "./racing";

describe("the chase", () => {
  it("keeps its speed when riders change turns", () => {
    // Riders finishing a pull used to brake in front of the bunch, which cost it about 5 km/h each time.
    let slow = 0, n = 0, coming = 0, m = 0;
    for (const seed of [1, 2]) run("pro", "pro", seed, 0.1, (r: Race) => { const g = r.bunch; if (!g || r.groups[0] === g || g.behind < 15) return; const us = g.units.filter((u) => u !== r.me && u.mode === "bunch"), front = us.reduce((a, b) => (a.r.s > b.r.s ? a : b)), pacer = us.find((u) => !u.ahead); if (!pacer || Math.abs(front.r.grade) > 0.01) return; if (pacer === front) { n++; slow += front.r.v; } else { m++; coming += front.r.v; } });
    expect(m).toBeGreaterThan(50); expect(coming / m).toBeGreaterThan((slow / n) - 0.8);
  }, 60000);
  it("brings back many breaks, and not all of them", () => {
    let caught = 0, won = 0; for (const level of ["cat4", "cat2", "pro"] as const) for (let seed = 1; seed <= 6; seed++) { let away = false; run(level, level, seed, 0.1, (r) => { const g = r.bunch; if (!g || r.units.some((u) => u.finish !== null)) return; const gap = r.groups[0] === g ? 0 : g.behind; if (gap > 15) away = true; else if (gap < 3 && away) { away = false; caught++; } }); if (away) won++; }
    expect(caught).toBeGreaterThan(won); expect(won).toBeGreaterThan(0);
  }, 900000);   // eighteen whole races
  it("slows riders at the back of the bunch in a tight corner, and not on the straight", () => {
    const slowest = (depth: number) => { const r = makeRider(0, "R", { massKg: 72, heightM: 1.8 }, "s5", "pro", 380), ride = new Ride(tampa, { rho: 1.15, windX: 0, windZ: 0 }, r, { cornerBraking: true, segments: false }); r.depth = depth; r.v = 12; let low = 99, top = 0; for (let t = 0; t < 130; t += 0.1) { r.power = 380; ride.step(0.1); low = Math.min(low, r.v); top = Math.max(top, r.v); } return { low, top }; };
    const front = slowest(0), back = slowest(1); expect(back.low).toBeLessThan(front.low * 0.96); expect(back.low).toBeGreaterThan(front.low * 0.8); expect(back.top).toBeCloseTo(front.top, 0);
  });
  it("sends nobody after a teammate, however big the group in front", () => {
    let own = 0, sent = 0, clear = 0, set = false;
    run("pro", "pro", 3, 0.1, (r) => {
      if (r.time < 240 || r.time > 900) return; const g = r.bunch!, front = Math.max(...g.units.map((u) => u.r.s));
      // One ordinary rider from every team, held 25 seconds up the road.
      if (!set) r.teams.forEach((t, k) => { const u = g.units.find((q) => q.team === k && q !== r.me && q.r !== t.leader.r); if (u) { u.away = true; u.mode = "bunch"; u.r.s = front + 330; } });
      set = true; const gone = r.units.filter((u) => u.r.s > front + 100); for (const u of gone) { u.r.s = front + 330 + (u.r.s % 8); u.away = true; } if (gone.length < 8 || r.time < 270) return; clear++; if (r["commit"].some((c) => c > 0)) sent++;
      for (const u of g.units) if (u.worker && u.mode === "bunch" && u.effort > 0.95 && u.r.s > front - 25 && gone.some((q) => q.team === u.team)) own++;
    });
    expect(clear).toBeGreaterThan(200); expect(sent).toBe(0);
    // A few riders may still be jumping across for a moment.
    expect(own).toBeLessThan(clear * 0.05);
  }, 60000);
});
