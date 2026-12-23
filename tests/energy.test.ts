import { describe, expect, it } from "vitest";
import { Energy } from "../src/sim/energy";
import { ABILITY } from "../src/sim/levels";

describe("energy", () => {
  it("drains above threshold, refills below it and tires with work", () => {
    const e = new Energy(280, 20000, 1100, 75, ABILITY.cat4); e.step(480, 50); expect(e.balance).toBeCloseTo(10000, -1); const low = e.max; e.step(120, 120); expect(e.left).toBeGreaterThan(0.7); expect(e.max).toBeGreaterThan(low); for (let i = 0; i < 7200; i++) e.step(230, 1); expect(e.cp).toBeLessThan(255); expect(e.cp).toBeGreaterThan(225);
  });
});
