import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BIKES, bikeById } from "../src/sim/bikes";
import { Course } from "../src/sim/course";
import { draftFor } from "../src/sim/draft";
import { airDensity, cornerGrip, powerFor, riderCdA, steadySpeed, stepSpeed, tuckTarget } from "../src/sim/physics";
import { makeRider, Ride } from "../src/sim/ride";

const RHO = 1.225;                               // Zwift's sea-level air
const ref = { ...BIKES[0], dCdA: 0, massKg: 8 }; // stands in for the bike used in Zwift Insider's weight tests
const kph = (v: number) => v * 3.6;
const course = new Course(JSON.parse(readFileSync("public/courses/prologue/course.json", "utf8")));
const calm = { rho: RHO, windX: 0, windZ: 0 };

describe("steady speed", () => {
  it.each([[82, 39.7], [75, 40.4]])("matches Zwift Insider's flat test at %i kg, 300 W (%f km/h)", (kg, want) => {
    const v = steadySpeed(300, 0, riderCdA({ massKg: kg, heightM: 1.83 }, ref), kg + 8, RHO);
    expect(Math.abs(kph(v) - want)).toBeLessThan(0.25);
  });
  it.each([[82, 13.4], [75, 14.8]])("matches the Alpe du Zwift test at %i kg (%f km/h)", (kg, want) => {
    const v = steadySpeed(300, 0.085, riderCdA({ massKg: kg, heightM: 1.83 }, ref), kg + 8, 1.12);
    expect(Math.abs(kph(v) - want)).toBeLessThan(0.75);
  });
  it("makes 15 cm of height cost 5-10 W at 225 W", () => {
    const short = riderCdA({ massKg: 75, heightM: 1.68 }, ref), tall = riderCdA({ massKg: 75, heightM: 1.83 }, ref);
    const v = steadySpeed(225, 0, short, 83, RHO), extra = powerFor(v, 0, tall, 83, RHO) - 225;
    expect(extra).toBeGreaterThan(5); expect(extra).toBeLessThan(10);
  });
  it("reaches the steady speed when integrated from a standstill", () => {
    const cda = riderCdA({ massKg: 75, heightM: 1.8 }, ref);
    let v = 0;
    for (let i = 0; i < 6000; i++) v = stepSpeed(v, { powerW: 250, grade: 0, cda, bike: ref, massKg: 75, rho: RHO, along: 0, across: 0, draft: 0, limit: Infinity }, 1 / 30);
    expect(v).toBeCloseTo(steadySpeed(250, 0, cda, 83, RHO), 2);
  });
  it("gives the same result at 20 and 144 frames per second", () => {
    const run = (dt: number) => { let v = 0; for (let t = 0; t < 30 - 1e-9; t += dt) v = stepSpeed(v, { powerW: 400, grade: 0.01, cda: 0.3, bike: ref, massKg: 75, rho: RHO, along: 0, across: 0, draft: 0, limit: Infinity }, dt); return v; };
    expect(Math.abs(run(1 / 20) - run(1 / 144))).toBeLessThan(0.03);
  });
});

describe("bikes", () => {
  it("ranks sensibly: aero wins on the flat, light wins uphill, TT is fastest", () => {
    const at = (id: string, grade: number, w = 300) => { const b = bikeById(id); return steadySpeed(w, grade, riderCdA({ massKg: 75, heightM: 1.8 }, b), 75 + b.massKg, RHO); };
    expect(at("s5", 0)).toBeGreaterThan(at("emonda-slr", 0));
    expect(at("emonda-slr", 0.08)).toBeGreaterThan(at("s5", 0.08));
    expect(at("speed-concept", 0)).toBeGreaterThan(at("s5", 0));
  });
});

describe("draft", () => {
  const cda = 0.31, total = 83;
  /** Whole-power saving for the rider at the back of a single file, 60 cm between wheels, front rider at 300 W. */
  const saving = (ahead: number) => {
    const v = steadySpeed(300, 0, cda, total, RHO);
    const others = Array.from({ length: ahead }, (_, i) => ({ x: (i + 1) * 2.3, z: 0, v }));
    return 1 - powerFor(v, 0, cda, total, RHO, draftFor(0, 0, v, 1, 0, 0, 0, others)) / 300;
  };
  it.each([[1, 0.24], [2, 0.33], [3, 0.34]])("saves about what Pack Dynamics 4.1 does with %i riders ahead", (n, want) => {
    expect(Math.abs(saving(n) - want)).toBeLessThan(0.025);
  });
  it("fades with distance and disappears beside the wheel", () => {
    const at = (x: number, z: number) => draftFor(0, 0, 11, 1, 0, 0, 0, [{ x, z, v: 11 }]);
    expect(at(2.3, 0)).toBeGreaterThan(at(8, 0)); expect(at(25, 0)).toBe(0); expect(at(2.3, 2)).toBeLessThan(0.02);
    expect(at(-2.3, 0)).toBe(0);
  });
  it("moves the shelter downwind in a crosswind, so echelons work", () => {
    const wind = 5;                              // blowing towards +z
    const at = (z: number) => draftFor(0, 0, 11, 1, 0, 0, wind, [{ x: 2.3, z, v: 11 }]);
    expect(at(-1)).toBeGreaterThan(at(0)); expect(at(0)).toBeGreaterThan(at(1));
  });
});

describe("air", () => {
  it("is thinner on a hot humid Tampa Bay day than at 15 °C", () => {
    expect(airDensity(15, 0)).toBeCloseTo(1.225, 2);
    expect(airDensity(32, 0.7)).toBeLessThan(1.15);
  });
});

describe("course", () => {
  it("is a smooth closed loop of about 6.8 km", () => {
    expect(course.length).toBeGreaterThan(6600); expect(course.length).toBeLessThan(7000);
    let worst = 0, a = course.pose(0);
    for (let s = 1; s <= course.length; s++) { const b = course.pose(s); worst = Math.max(worst, Math.hypot(b.x - a.x, b.z - a.z)); expect(Math.abs(b.grade)).toBeLessThan(0.06); a = b; }
    expect(worst).toBeLessThan(1.2);
  });
  it("keeps braking plus turning inside the tyre's grip everywhere", () => {
    for (const g of [0.54, 0.62, 0.75]) {
      const lim = course.limits(g);
      for (let i = 0; i < lim.length; i++) {
        const n = lim[(i + 1) % lim.length], brake = Math.max(0, (lim[i] ** 2 - n ** 2) / (2 * course.d.step)), turn = lim[i] ** 2 * Math.abs(course.d.curv[i]);
        expect(brake).toBeLessThan(4.01);
        expect(Math.hypot(brake, turn) / 9.80665).toBeLessThan(g * 1.03);
      }
    }
  });
});

describe("real time trials", () => {
  /** Flat, straight, standing start: finishing time in seconds. Power is at the crank, so 2.5% is lost in the chain. */
  const tt = (o: { w: number; kg: number; m: number; km: number; rho: number; fit: "pro" | "amateur"; bike: string }) => {
    const bike = bikeById(o.bike), cda = riderCdA({ massKg: o.kg, heightM: o.m }, bike, o.fit);
    let v = 0, s = 0, t = 0;
    while (s < o.km * 1000) { v = stepSpeed(v, { powerW: o.w * 0.975, grade: 0, cda, bike, massKg: o.kg, rho: o.rho, along: 0, across: 0, draft: 0, limit: Infinity }, 0.05); s += v * 0.05; t += 0.05; }
    return { t, kmh: (o.km * 3600) / t };
  };
  it("Lisbon 2024, McNulty 12:35 (57.2 km/h) at an estimated 500 W: within 2.5%", () => {
    const r = tt({ w: 500, kg: 69.4, m: 1.83, km: 12, rho: airDensity(27, 0.5), fit: "pro", bike: "tt2" });
    expect(Math.abs(r.kmh / 57.2 - 1)).toBeLessThan(0.025);
  });
  it("Utrecht 2015, Durbridge 50.9 km/h at a measured 445 W: within 2.5%", () => {
    const r = tt({ w: 445, kg: 78, m: 1.87, km: 13.8, rho: airDensity(32, 0.4), fit: "amateur", bike: "speed-concept" });
    expect(Math.abs(r.kmh / 50.9 - 1)).toBeLessThan(0.025);
  });
  it("a pro at 500 W averages 46-54 km/h round this twisty prologue, in line with Romandie's (47-51 km/h)", () => {
    const r = new Ride(course, { rho: 1.18, windX: 0, windZ: 0 }, makeRider(0, "Pro", { massKg: 69.4, heightM: 1.83 }, "tt2", "pro"), { cornerBraking: true, segments: false });
    while (!r.laps.length) { r.player.power = 488; r.step(1 / 30); }
    const kmh = (course.length / r.laps[0]) * 3.6;
    console.info(`prologue at 500 W: ${r.laps[0].toFixed(0)} s, ${kmh.toFixed(1)} km/h`);
    expect(kmh).toBeGreaterThan(46); expect(kmh).toBeLessThan(54);
  });
  it("gives pros more corner speed than amateurs, and road bikes more than TT bikes", () => {
    expect(cornerGrip("pro", bikeById("s5"))).toBeGreaterThan(cornerGrip("amateur", bikeById("s5")));
    expect(cornerGrip("pro", bikeById("s5"))).toBeGreaterThan(cornerGrip("pro", bikeById("p5")));
  });
});

describe("riding position", () => {
  it("is low on the front, higher in the bunch, and upright when easy or on a slow climb", () => {
    const front = tuckTarget(12, 1, 0, 0), bunch = tuckTarget(12, 1, 0.35, 0);
    expect(front).toBeCloseTo(1); expect(bunch).toBeLessThan(0.4);
    expect(tuckTarget(8.5, 0.5, 0, 0)).toBe(0); expect(tuckTarget(5, 1.1, 0, 0.08)).toBe(0);
  });
  it("orders casual > racing > solo TT kit > TT bike for drag", () => {
    const spec = { massKg: 80, heightM: 1.8 }, road = makeRider(0, "", spec, "tarmac-sl8"), kit = makeRider(0, "", { ...spec, ttKit: true }, "tarmac-sl8"), tt = makeRider(0, "", spec, "p5");
    expect(kit.cda).toBeCloseTo(0.242, 2);                // the measured road-bike time trial, scaled to this size
    expect(road.baseCda * 0.87).toBeGreaterThan(kit.cda); expect(kit.cda).toBeGreaterThan(tt.cda);
  });
});

describe("ride", () => {
  const rider = () => makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tarmac-sl8");
  const go = (r: Ride, secs: number, f?: (t: number) => void) => { for (let i = 0; i < secs * 30; i++) { f?.(i / 30); r.step(1 / 30); } };
  it("completes laps, times segments, and slows for corners", () => {
    const r = new Ride(course, calm, rider(), { cornerBraking: true, segments: true });
    let min = 99; go(r, 1500, () => { r.player.power = 280; if (r.time > 30) min = Math.min(min, r.player.v); });
    expect(r.laps.length).toBeGreaterThanOrEqual(2);
    expect(r.results.map((x) => x.segment.type)).toContain("sprint");
    expect(r.results.map((x) => x.segment.type)).toContain("kom");
    expect(kph(min)).toBeGreaterThan(25); expect(kph(min)).toBeLessThan(36);
    const lap = course.length / r.laps[1] * 3.6;
    expect(lap).toBeGreaterThan(36); expect(lap).toBeLessThan(42);
  });
  it("takes every bend at full speed when corners are off", () => {
    const r = new Ride(course, calm, rider(), { cornerBraking: false, segments: false });
    let min = 99; go(r, 700, () => { r.player.power = 280; if (r.time > 60) min = Math.min(min, r.player.v); expect(r.player.braking).toBe(false); }); expect(kph(min)).toBeGreaterThan(36);
  });
  it("stops the clock of a free ride while the rider stands still, and never that of a race", () => {
    for (const stops of [true, false]) {
      const r = new Ride(course, { rho: 1.18, windX: 2, windZ: 2 }, rider(), { cornerBraking: false, segments: false, stops });
      go(r, 20, () => { r.player.power = 200; }); r.player.power = 0; r.player.v = 0; const at = r.time;
      go(r, 60); expect(r.time - at).toBeCloseTo(stops ? 0 : 60, 0);
      go(r, 10, () => { r.player.power = 200; }); expect(r.time - at).toBeCloseTo(stops ? 10 : 70, 0);
    }
  });
  it("has no sprint or KOM points in race mode", () => {
    const r = new Ride(course, calm, rider(), { cornerBraking: true, segments: false });
    go(r, 700, () => { r.player.power = 300; });
    expect(r.results).toHaveLength(0);
  });
  it("keeps a partner paceline together, and lets the player sit in for less power", () => {
    const r = new Ride(course, calm, rider(), { cornerBraking: false, segments: true });
    r.addPartners([1, 2, 3, 4].map((i) => makeRider(i, `P${i}`, { massKg: 74, heightM: 1.8 }, "foil-rc")));
    r.partnerPower = 260;
    let e = 0, n = 0, worst = 0, saved = 0, pulling = 0;
    go(r, 600, () => {
      const p = r.player, w = r.riders.slice(1).reduce((a, b) => (b.s < a.s ? b : a));
      p.power = Math.max(0, Math.min(600, powerFor(Math.max(3, w.v), p.grade, p.cda, 82, RHO, p.draft) + (w.s - p.s - 2.3) * 40 + (w.v - p.v) * 120));
      if (r.time > 90) { e += p.power; n++; pulling += r.riders.slice(1).reduce((a, b) => a + b.power, 0) / 4; saved += p.draft; worst = Math.max(worst, Math.max(...r.riders.map((x) => x.s)) - Math.min(...r.riders.map((x) => x.s))); }
    });
    expect(worst).toBeLessThan(22);
    expect(saved / n).toBeGreaterThan(0.25);
    expect(e / pulling).toBeLessThan(0.95);
  });
});
