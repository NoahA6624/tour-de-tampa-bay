import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BIKES, bikeById } from "../src/sim/bikes";
import { Course, type CourseData } from "../src/sim/course";
import { buildField, dress } from "../src/sim/field";
import { makeRider } from "../src/sim/ride";
import { createTour, tourField, type Tour } from "../src/sim/tour";
import { suggest, WARM_UP_SECONDS } from "../src/sim/warmup";
import { TEAM_KITS } from "../src/world/kits";
import { TEAM_INFO, lines, teamBike } from "../src/world/teams";

const id = "brooksville", course = new Course(JSON.parse(readFileSync(`public/courses/${id}/course.json`, "utf8")) as CourseData);
const KINDS = ["sprinter", "rouleur", "tt", "puncheur", "gc", "climber"] as const;

describe("bikes by team", () => {
  it("gives every team one maker, and no maker more than two teams", () => {
    expect(Object.keys(TEAM_INFO).sort()).toEqual(TEAM_KITS.map((k) => k.id).sort()); const makers = Object.values(TEAM_INFO).map((t) => t.bike);
    for (const [m, n] of Object.entries({ Specialized: 2, Trek: 2, Orbea: 1, Scott: 1, Factor: 1, Pinarello: 1, Canyon: 1, Cervélo: 1 })) expect(makers.filter((x) => x === m), m).toHaveLength(n);
  });
  it("puts every rider on the team's make, in team colors, on a time trial bike where there is one", () => {
    for (const k of TEAM_KITS) for (const s of KINDS) {
      const road = teamBike(k.id, s)!, tt = teamBike(k.id, s, true)!, make = TEAM_INFO[k.id].bike; for (const b of [road, tt]) { expect(b.brand).toBe(make); expect(b.frame).toBe(k.base); expect(b.accent).not.toBe(b.frame); expect(bikeById(b.shape!).id).toBe(b.shape); }
      expect(road.kind).not.toBe("tt"); expect(tt.kind).toBe(BIKES.some((b) => b.brand === make && b.kind === "tt") ? "tt" : "aero");
    }
  });
  it("suits the model to the rider where the maker has a choice", () => { expect(teamBike("lakewood", "climber")!.shape).toBe("emonda-slr"); expect(teamBike("lakewood", "gc")!.shape).toBe("madone-g8"); expect(teamBike("dunedin", "climber")!.shape).toBe("o2-vam"); expect(teamBike("gulfport", "sprinter")!.shape).toBe("orca-aero"); /* The newer of two alike. */ expect(teamBike("stpete", "gc")!.shape).toBe("tarmac-sl9"); expect(teamBike("tarpon", "sprinter")!.shape).toBe("foil-rc"); expect(teamBike("tarpon", "climber")!.shape).toBe("addict-rc"); });
  it("leaves classification jerseys without a bike of their own", () => expect(teamBike("leader", "gc")).toBeUndefined());
  it("does not touch the riders or the bikes they were drawn with", () => {
    const field = () => { const me = makeRider(0, "You", { massKg: 70, heightM: 1.78 }, "tarmac-sl8"), teams = buildField(me, "leader", "cat3", course, 5, 8, 5); dress(teams, "stpete", 5); return teams; }, sum = (t: ReturnType<typeof field>) => t.flatMap((q) => q.riders.map((r) => [q.kit, r.r.name, r.r.bike.id, r.r.massKg, r.r.ftp, r.r.cda]));
    const a = field(), before = sum(a); for (const t of a) for (const q of t.riders) teamBike(t.kit, q.specialty); expect(sum(a)).toEqual(before); expect(sum(field())).toEqual(before); for (const t of a) for (const q of t.riders) expect(BIKES).toContain(q.r.bike);
  });
});
describe("stage races saved before teams had bikes", () => {
  // Taken from the code as it was before this change: every rider's name, team, bike, size, power and drag.
  const PRINT = 2190701650;
  it("load with the same riders", () => {
    const me = () => makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tarmac-sl8", "amateur", 255), f = buildField(me(), "helper", "cat4", course, 9); dress(f, "stpete", 9);
    const saved = JSON.stringify(createTour({ name: "Test", seed: 9, ability: "cat4", tactics: "cat4", stages: [{ course: id, mode: "road", laps: 1, minutes: 0 }], bikes: { race: "tarmac-sl8", road: "tarmac-sl8" }, role: "helper" }, f)); expect(saved).not.toMatch(/"shape"|\/(stpete|lakewood)"/);
    const text = tourField(JSON.parse(saved) as Tour, me(), "helper", course).flatMap((t) => t.riders.map((q) => [t.kit, q.r.name, q.r.bike.id, q.r.massKg.toFixed(4), q.r.ftp.toFixed(3), q.r.cda.toFixed(5)].join())).join("|"); let h = 7; for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0; expect(h).toBe(PRINT);
  });
});
describe("warm-up plan", () => {
  it("builds gently, has three short efforts and ends easy", () => {
    expect(WARM_UP_SECONDS).toBeGreaterThan(480); expect(WARM_UP_SECONDS).toBeLessThan(900); expect(suggest(0, 200)!.watts).toBeLessThan(suggest(230, 200)!.watts);
    let hard = 0, was = false; for (let t = 0; t < WARM_UP_SECONDS; t++) { const on = suggest(t, 200)!.watts > 210; if (on && !was) hard++; was = on; } expect(hard).toBe(3); expect(suggest(WARM_UP_SECONDS - 1, 200)!.watts).toBeLessThan(120); expect(suggest(WARM_UP_SECONDS + 1, 200)).toBeNull();
  });
});
describe("team sponsors", () => {
  it("gives every team two different sponsors, none of them shared", () => {
    const names = Object.values(TEAM_INFO).flatMap((t) => [t.sponsor!.name, t.second!.name]); expect(new Set(names).size).toBe(2 * TEAM_KITS.length);
  });
  it("breaks long names into two even lines", () => {
    expect(lines("Jabil")).toEqual(["JABIL"]); expect(lines("Gulfport Merchants Chamber")).toEqual(["GULFPORT", "MERCHANTS CHAMBER"]); for (const t of Object.values(TEAM_INFO)) for (const s of [t.sponsor!, t.second!]) expect(lines(s.name).join(" ")).toBe(s.name.toUpperCase());
  });
  it("keeps St. with the name it belongs to", () => { for (const l of lines("Visit St. Pete/Clearwater")) expect(l.endsWith("ST.")).toBe(false); });
  it("ends every long sleeve in one of the jersey's own plain colors", () => { for (const k of TEAM_KITS) expect([k.base, k.low]).toContain(k.sleeve![k.sleeve!.length - 1][1]); });
});
