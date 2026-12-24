import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Course, type CourseData } from "../src/sim/course";
import { Network, type NetworkData } from "../src/sim/network";
import { Roam, type Junction, type Option } from "../src/sim/roam";
import { distance, goalAfter, goalName, notice, offered, quiet, shifted, streetName, toLine, wayName, wayNote } from "../src/ui/roamhud";

const read = (id: string, f: string) => JSON.parse(readFileSync(`public/courses/${id}/${f}.json`, "utf8")), course = new Course(read("pinellas-park", "course") as CourseData), net = new Network(read("pinellas-park", "network") as NetworkData, [course]), [loop] = net.loops;
/** The place that two courses share. */
const pete = new Network(read("st-pete", "network") as NetworkData, [new Course(read("north-loop", "course") as CourseData), new Course(read("st-pete", "joined").course as CourseData)]), [north, front] = pete.loops;
const opt = (o: Partial<Option>, on: unknown[] = []) => ({ turn: "straight", name: "Elm St", course: false, arm: { street: { on } }, ...o }) as Option;
const at = (s: number, options: Option[], chosen = 0): Junction => ({ s, options, chosen });
const course_ = opt({ course: true, name: "Main St" }, [{}]), side = opt({ turn: "right" }), far = opt({ turn: "left", name: "Tunnel to Tampa", to: "Tampa" }), others = opt({ turn: "left", name: "1st St N", other: north }, [{}]);

describe("turn chooser", () => {
  it("shows from 220 m, or 15 seconds at speed, and only when there is a choice", () => {
    expect(notice(8)).toBe(220); expect(notice(20)).toBe(300); const j = at(1000, [course_, side]);
    expect(offered(j, 770, 8)).toBe(false); expect(offered(j, 781, 8)).toBe(true); expect(offered(j, 710, 20)).toBe(true); expect(offered(null, 0, 8)).toBe(false); expect(offered(at(1000, [side]), 990, 8)).toBe(false);
  });
  it("moves the choice one at a time and stops at the ends", () => { const j = at(0, [far, course_, side], 1); expect([shifted(j, -1), shifted(j, 1)]).toEqual([0, 2]); expect(shifted({ ...j, chosen: 0 }, -1)).toBe(0); expect(shifted({ ...j, chosen: 2 }, 1)).toBe(2); });
  it("is quiet only when the course carries on and nothing leads elsewhere", () => { expect(quiet(at(0, [course_, side]))).toBe(true); expect(quiet(at(0, [course_, side], 1))).toBe(false); expect(quiet(at(0, [course_, far]))).toBe(false); expect(quiet(at(0, [others, course_], 1))).toBe(false); expect(quiet(at(0, [side, side]))).toBe(false); });
  it("names the ways", () => {
    expect([wayName(far), wayNote(far, front)]).toEqual(["to Tampa", "Tunnel to Tampa"]); expect([wayName(course_), wayNote(course_, front)]).toEqual(["Main St", "St. Pete Waterfront"]); expect([wayName(others), wayNote(others, front)]).toEqual(["1st St N", "North Loop Circuit"]); expect([wayName(opt({ name: "" })), wayNote(side, front)]).toEqual(["Unnamed road", ""]);
    expect([distance(100, true), distance(104, false), distance(-3, false)]).toEqual(["350 ft", "100 m", "0 m"]); expect([goalName(loop), goalName(null), goalName(net.portals[0])]).toEqual(["Follow the course", "Go straight on", net.portals[0].sign]); expect([goalName(front, false), goalName(north, false)]).toEqual(["St. Pete Waterfront", "North Loop Circuit"]);
  });
  it("turning off by hand does not lead straight back, and the road to another course goes there", () => {
    const P = net.portals[0], leads = (o: Option) => (o.to ? P : null), j = at(0, [far, course_, side], 1);
    expect(goalAfter(loop, j, 2, leads)).toBeNull(); expect(goalAfter(loop, j, 1, leads)).toBe(loop); expect(goalAfter(front, at(0, [others, course_], 1), 0, leads)).toBe(north); expect(goalAfter(null, j, 0, leads)).toBe(P); expect(goalAfter(P, j, 2, leads)).toBe(P); expect(goalAfter(loop, at(0, [side, side]), 1, leads)).toBe(loop);
  });
});

describe("free ride figures", () => {
  it("counts down to the finish line in either direction, and stops off the course", () => {
    const r = new Roam(net, loop, 1000), left = toLine(r, 0)!; expect(left).toBeCloseTo(course.length - 1000, -1); expect(toLine(r, 100)!).toBeLessThan(left); expect(streetName(r, 0)).toBe(loop.name(1000));
    const turn = r.turnBack(0, 5) + 20; expect(toLine(r, turn + 10)!).toBeLessThan(toLine(r, turn)!); expect(toLine(r, turn)!).toBeLessThan(1100);
    // Off the course on the road that the other one takes: nothing to count down to, but the street has a name.
    const leave = (q: Roam) => { while (!q.next?.options.some((o) => o.other)) q.follow((q.next?.s ?? s) + 30), (s += 30); const j = q.next!, k = j.options.findIndex((o) => o.other); q.choose(k); return { j, k }; }; let s = 0;
    const off = new Roam(pete, front, 350); off.head(front); const { j, k } = leave(off); expect(toLine(off, j.s - 30)).not.toBeNull(); expect(toLine(off, j.s + 60)).toBeNull(); expect(streetName(off, j.s + 60)).toBe(j.options[k].name);
    // The countdown is that of whichever course is followed.
    off.head(j.options[k].other!); expect(toLine(off, j.s + 60)).toBeCloseTo(north.course.length - off.along(north, j.s + 60)!, 3);
  });
});

describe("picking the other course by hand", () => {
  // What a tap on a turn does: see `take` in RoamHud.
  const pick = (r: Roam, k: number) => { r.goal = goalAfter(r.goal, r.next!, k, (o) => pete.leads(o.arm)); r.choose(k); };
  it.each([["the waterfront", front, north], ["the North Loop", north, front]] as const)("from %s: the ride stays on it past the next split, and it counts once the rider is there", (_, from, to) => {
    let splits = 0; for (const [i] of from.data.main) {
      const at = from.course.wrap(i * from.course.d.step - 150), r = new Roam(pete, from, at); r.head(from); let s = 0; const go = (m: number, each?: () => void) => { for (const end = s + m; s < end; s += 2) { r.follow(s); each?.(); } };
      const j = r.next; if (!j || Math.abs(j.s - 150) > 25) continue; const k = j.options.findIndex((o) => o.other); if (k < 0) continue;
      // Tapping away and back changes nothing.
      const was = j.chosen; pick(r, k); expect(r.loop).toBe(from); r.goal = from; r.choose(was); go(100); expect(r.loop).toBe(from);
      splits++; pick(r, k); expect(r.goal).toBe(to); go(90); expect(r.loop).toBe(to); expect(r.station(s)).not.toBeNull(); const way = r.way(s); go(4000, () => { expect(r.along(to, s)).not.toBeNull(); expect(r.loop).toBe(to); }); expect(r.way(s)).toBe(way);
      for (const o of r.next?.options ?? []) expect(o.other).not.toBe(to);
    }
    expect(splits).toBeGreaterThan(1);
  });
});
