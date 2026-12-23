import { describe, expect, it } from "vitest";
import { run } from "./racing";

describe("riding away alone at a steady pace", () => {
  it.each(["cat4", "pro"] as const)("does not win a %s race by default", (level) => {
    const places = [13, 26, 39].map((seed) => { const { race } = run(level, level, seed, 0.15, undefined, 0.95); return race.standings().findIndex((q) => q.unit === race.me) + 1; });
    expect(places.filter((p) => p === 1).length).toBeLessThan(2);
  }, 110000);
});
