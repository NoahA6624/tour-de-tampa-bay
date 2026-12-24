import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Course } from "../src/sim/course";
import { buildField, playerPower, playerRacer, sprintScore, type Role } from "../src/sim/field";
import { makeRider } from "../src/sim/ride";
import { look } from "../src/sim/scouting";

const flat = new Course(JSON.parse(readFileSync("public/courses/north-loop/course.json", "utf8")));
const you = (best?: Record<string, number>, ftp = 250) => Object.assign(makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tarmac-sl8", "amateur", ftp), { best });
const power = (best?: Record<string, number>, role: Role = "helper") => playerPower(you(best), role, "cat4");

describe("saved power", () => {
  const guess = power();
  it("keeps the estimate without saved rides", () => { expect(power({})).toEqual(guess); expect(guess.cp).toBe(250); expect(guess.p5s).toBeCloseTo(14.9 * 75 * 0.95); });
  it("believes a better effort than expected", () => { const p = power({ 5: 1300, 60: 640, 1200: 290 }); expect(p.p5s).toBe(1300); expect(p.p1m).toBe(640); expect(p.cp).toBeCloseTo(275.5); });
  it("does not judge anyone by an easy ride", () => expect(power({ 5: 330, 60: 230, 300: 205, 1200: 190 })).toEqual(guess));
  it("believes a real effort that is lower than expected", () => { const p = power({ 5: 800, 60: 400 }); expect(p.p5s).toBe(800); expect(p.p1m).toBe(400); });
  it("fills in only what is missing", () => { const p = power({ 5: 1250 }); expect(p.p5s).toBe(1250); expect([p.p1m, p.cp]).toEqual([guess.p1m, guess.cp]); });
  it("never lowers the threshold the rider set", () => expect(power({ 1200: 200 }).cp).toBe(250));
  it("sees a bigger reserve in five hard minutes, within reason", () => { const w = (b?: Record<string, number>) => playerRacer(you(b), "helper", "cat4").energy.wPrime0; expect(w({ 60: 380, 300: 295 })).toBeGreaterThan(w({ 60: 380 })); expect(w({ 300: 900 })).toBeLessThan(20000); });
});

it("rides for a player who has shown a sprint, and less often for one who has not", () => {
  const leads = (best: Record<string, number>) => { let n = 0; for (let seed = 1; seed <= 30; seed++) n += +(buildField(you(best), "leader", "cat4", flat, seed)[0].suggested === "sprint"); return n; }, fast = leads({ 5: 1450 }), slow = leads({ 5: 780 });
  expect(fast).toBeGreaterThan(20); expect(slow).toBeLessThan(fast - 10);
});
it("tells the player's own director, and no other team", () => {
  const field = (best?: Record<string, number>) => buildField(you(best), "leader", "cat4", flat, 4), a = field(), b = field({ 5: 1450, 60: 700, 1200: 320 }), me = (f: typeof a, team: number) => look(f, team)[0].riders.find((q) => q.r.id === 0)!;
  expect(sprintScore(me(b, 0))).toBeGreaterThan(sprintScore(me(a, 0)) * 1.2); for (let t = 1; t < a.length; t++) expect(me(b, t).seen).toEqual(me(a, t).seen);
});
