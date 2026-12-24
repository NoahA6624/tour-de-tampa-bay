import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Course } from "../src/sim/course";
import { buildField, playerPower, playerRacer, sprintScore, type Role } from "../src/sim/field";
import { look } from "../src/sim/scouting";
import { airDensity } from "../src/sim/physics";
import { TACTICS } from "../src/sim/levels";
import { Race } from "../src/sim/race";
import { makeRider, Ride } from "../src/sim/ride";

const flat = new Course(JSON.parse(readFileSync("public/courses/north-loop/course.json", "utf8")));
const you = (best?: Record<string, number>, ftp = 250) => Object.assign(makeRider(0, "You", { massKg: 75, heightM: 1.8 }, "tarmac-sl8", "amateur", ftp), { best });
const power = (best?: Record<string, number>, role: Role = "helper") => playerPower(you(best), role, "cat4");

describe("saved power", () => {
  const guess = power();
  it("keeps the estimate without saved rides", () => { expect(power({})).toEqual(guess); expect(guess.cp).toBe(250); expect(guess.p5s).toBeCloseTo(14.9 * 75 * 0.95); });
  it("believes a better effort than expected", () => { const p = power({ 5: 1300, 60: 640, 1200: 290 }); expect(p.p5s).toBe(1300); expect(p.p1m).toBe(640); expect(p.cp).toBeCloseTo(275); });
  it("does not judge anyone by an easy ride", () => expect(power({ 5: 600, 60: 400, 300: 250, 1200: 235 })).toEqual(guess));
  it("believes an all-out effort that is lower than expected", () => { const p = playerPower(you({ 5: 1000 }, 220), "helper", "cat4"); expect(p.p5s).toBe(1000); });
  it("never empties the reserve because of a hard minute that was not all-out", () => { const w = (m?: number) => playerRacer(you(m ? { 60: m } : {}), "helper", "cat4").energy.wPrime0; for (let m = 200; m <= 700; m += 10) expect(w(m)).toBeGreaterThan(w() * 0.6); });
  it("ignores a faulty reading", () => expect(power({ 5: 2500, 60: 2500, 300: 2500, 1200: 2500 })).toEqual(guess));
  it("fills in only what is missing", () => { const p = power({ 5: 1250 }); expect(p.p5s).toBe(1250); expect([p.p1m, p.cp]).toEqual([guess.p1m, guess.cp]); });
  it("never lowers the threshold the rider set", () => expect(power({ 1200: 200 }).cp).toBe(250));
  it("sees a bigger reserve in five hard minutes, within reason", () => { const w = (b?: Record<string, number>) => playerRacer(you(b), "helper", "cat4").energy.wPrime0; expect(w({ 300: 325 })).toBeGreaterThan(w() * 1.1); expect(w({ 300: 590 })).toBeLessThan(24000); });
});

it("rides for a player who has shown a sprint, and less often for one who has not", () => {
  const leads = (best: Record<string, number>) => { let n = 0; for (let seed = 1; seed <= 30; seed++) n += +(buildField(you(best), "leader", "cat4", flat, seed)[0].suggested === "sprint"); return n; }, fast = leads({ 5: 1450 }), slow = leads({ 5: 950 });
  expect(fast).toBeGreaterThan(20); expect(slow).toBeLessThan(fast - 10);
});
it("tells the player's own director, and no other team", () => {
  const field = (best?: Record<string, number>) => buildField(you(best), "leader", "cat4", flat, 4), a = field(), b = field({ 5: 1450, 60: 700, 1200: 320 }), me = (f: typeof a, team: number) => look(f, team)[0].riders.find((q) => q.r.id === 0)!;
  expect(sprintScore(me(b, 0))).toBeGreaterThan(sprintScore(me(a, 0)) * 1.2); for (let t = 1; t < a.length; t++) expect(me(b, t).seen).toEqual(me(a, t).seen);
});
it("has rivals answer the same attack with or without saved power", () => {
  const answered = (best?: Record<string, number>) => {
    const me = you(best), ride = new Ride(flat, { rho: airDensity(24, 0.65), windX: 1, windZ: 1 }, me, { cornerBraking: true, segments: false }), race = new Race(ride, buildField(me, "helper", "cat4", flat, 6), TACTICS.cat4, 1, "helper", 6, false), seen: number[] = [], spy = race as unknown as { answer(u: { r: { id: number } }): void }, was = spy.answer.bind(race);
    spy.answer = (u) => { if (u.r.id === 0) seen.push(1); was(u); }; me.power = 225; for (let i = 0; i < 6000; i++) { const w = ride.wheelAhead(me, 14); me.power = i % 1500 > 900 ? 385 : Math.max(0, 180 + (w ? (w.s - me.s - 2.4) * 30 + (w.v - me.v) * 130 : 0)); ride.step(0.1); } return seen.length;
  };
  const plain = answered(); expect(plain).toBeGreaterThan(0); expect(answered({ 1200: 330 })).toBeGreaterThan(0);
});
