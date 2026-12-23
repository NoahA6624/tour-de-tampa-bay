import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Course, type CourseData } from "../src/sim/course";
import { Network, type NetworkData } from "../src/sim/network";
import { Roam, type Junction, type Option } from "../src/sim/roam";
import { distance, goalAfter, goalName, notice, offered, quiet, shifted, streetName, toLine, wayName, wayNote } from "../src/ui/roamhud";

const read = (id: string, f: string) => JSON.parse(readFileSync(`public/courses/${id}/${f}.json`, "utf8")), course = new Course(read("prologue", "course") as CourseData), net = new Network(read("prologue", "network") as NetworkData, course);
const opt = (o: Partial<Option>, from: number | null = null) => ({ turn: "straight", name: "Elm St", course: false, arm: { street: { from } }, ...o }) as Option;
const at = (s: number, options: Option[], chosen = 0): Junction => ({ s, options, chosen });
const course_ = opt({ course: true, name: "Main St" }, 0), side = opt({ turn: "right" }), far = opt({ turn: "left", name: "Tunnel to Tampa", to: "Tampa" });

describe("turn chooser", () => {
  it("shows from 220 m, or 15 seconds at speed, and only when there is a choice", () => {
    expect(notice(8)).toBe(220); expect(notice(20)).toBe(300); const j = at(1000, [course_, side]);
    expect(offered(j, 770, 8)).toBe(false); expect(offered(j, 781, 8)).toBe(true); expect(offered(j, 710, 20)).toBe(true); expect(offered(null, 0, 8)).toBe(false); expect(offered(at(1000, [side]), 990, 8)).toBe(false);
  });
  it("moves the choice one at a time and stops at the ends", () => { const j = at(0, [far, course_, side], 1); expect([shifted(j, -1), shifted(j, 1)]).toEqual([0, 2]); expect(shifted({ ...j, chosen: 0 }, -1)).toBe(0); expect(shifted({ ...j, chosen: 2 }, 1)).toBe(2); });
  it("is quiet only when the course carries on and nothing leads elsewhere", () => { expect(quiet(at(0, [course_, side]))).toBe(true); expect(quiet(at(0, [course_, side], 1))).toBe(false); expect(quiet(at(0, [course_, far]))).toBe(false); expect(quiet(at(0, [side, side]))).toBe(false); });
  it("names the ways", () => {
    expect([wayName(far), wayNote(far)]).toEqual(["to Tampa", "Tunnel to Tampa"]); expect([wayName(course_), wayNote(course_)]).toEqual(["Main St", "course"]); expect([wayName(opt({ name: "" })), wayNote(side)]).toEqual(["Side street", ""]);
    expect([distance(100, true), distance(104, false), distance(-3, false)]).toEqual(["350 ft", "100 m", "0 m"]); expect([goalName("course"), goalName(null), goalName(net.portals[0])]).toEqual(["Follow the course", "Go straight on", "North Loop"]);
  });
  it("turning off by hand does not lead straight back, and the road to another course goes there", () => {
    const P = net.portals[0], leads = (o: Option) => (o.to ? P : null), j = at(0, [far, course_, side], 1);
    expect(goalAfter("course", j, 2, leads)).toBeNull(); expect(goalAfter("course", j, 1, leads)).toBe("course"); expect(goalAfter(null, j, 0, leads)).toBe(P); expect(goalAfter(P, j, 2, leads)).toBe(P); expect(goalAfter("course", at(0, [side, side]), 1, leads)).toBe("course");
  });
});

describe("free ride figures", () => {
  it("counts down to the finish line in either direction, and stops off the course", () => {
    const r = new Roam(course, net, 1000), left = toLine(r, 0)!; expect(left).toBeCloseTo(course.length - 1000, -1); expect(toLine(r, 100)!).toBeLessThan(left); expect(streetName(r, 0)).toBe(net.courseName(1000));
    const turn = r.turnBack(0, 5) + 20; expect(toLine(r, turn + 10)!).toBeLessThan(toLine(r, turn)!); expect(toLine(r, turn)!).toBeLessThan(1100);
    const off = new Roam(course, net, 1000), j = off.next!, k = j.options.findIndex((o) => !o.course && !o.to); expect(k).toBeGreaterThanOrEqual(0); off.choose(k); expect(toLine(off, j.s + 30)).toBeNull(); expect(streetName(off, j.s + 30)).toBe(j.options[k].name);
  });
});
