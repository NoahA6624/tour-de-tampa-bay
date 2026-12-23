import { describe, expect, it } from "vitest";
import { danger, pickCover, type Candidate } from "../src/sim/director";

const move = { size: 1, strength: 1, reserve: 0.8, gap: 0, left: 20000, leaders: 0 };
describe("danger of a move", () => {
  it("rises with stronger riders, a team leader, a better size and a nearer finish", () => {
    const base = danger(move);
    expect(danger({ ...move, strength: 1.1 })).toBeGreaterThan(base);
    expect(danger({ ...move, leaders: 1 })).toBeGreaterThan(base);
    expect(danger({ ...move, size: 5 })).toBeGreaterThan(base);
    expect(danger({ ...move, left: 3000 })).toBeGreaterThan(base);
  });
  it("rises as the gap gets too big to close, and stays between 0 and 100", () => {
    expect(danger({ ...move, gap: 100 })).toBeGreaterThan(danger({ ...move, gap: 20 }));
    expect(danger({ size: 7, strength: 1.4, reserve: 1, gap: 300, left: 2000, leaders: 5 })).toBe(100);
    expect(danger({ ...move, strength: 0.6, reserve: 0.1 })).toBe(0);
  });
});

const rider = (id: number, left: number, more: Partial<Candidate> = {}) => ({ racer: { r: { id }, energy: { left, cp: 300 } } as unknown as Candidate["racer"], behind: 5, you: id === 0, cracked: false, free: true, onDuty: false, ...more });
describe("who covers a move", () => {
  it("sends you when nobody else can go", () => {
    const { best, able } = pickCover([rider(0, 0.8), rider(1, 0.2), rider(2, 0.9, { behind: 60 }), rider(3, 0.9, { cracked: true })], 1, 20000, 300);
    expect(best?.you).toBe(true); expect(able).toHaveLength(1);
  });
  it("prefers the freshest teammate", () => expect(pickCover([rider(0, 0.6), rider(1, 0.95), rider(2, 0.7)], 9, 20000, 300).best?.racer.r.id).toBe(1));
  it("saves the protected rider early, and spends them late", () => {
    const team = [rider(0, 0.95), rider(1, 0.55)];
    expect(pickCover(team, 0, 25000, 300).best?.you).toBe(false);
    expect(pickCover(team, 0, 5000, 300).best?.you).toBe(true);
  });
  it("sends nobody when everybody is spent", () => expect(pickCover([rider(0, 0.1), rider(1, 0.3)], 1, 20000, 300).best).toBeNull());
});
