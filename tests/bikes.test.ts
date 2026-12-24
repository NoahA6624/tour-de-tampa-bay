import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BIKES } from "../src/sim/bikes";
import { bikeShape, BIKE_SPECS } from "../src/world/bikes";
import { AXLE, axles, BUDGET, CARRIERS, MODEL } from "../src/world/bikes/build";
import { BB, Frame } from "../src/world/bikes/loft";
import { between, clear, racked } from "../src/world/bikes/parts";
import { TYRE } from "../src/world/bikes/wheels";

const triangles = (g: THREE.BufferGeometry) => g.index!.count / 3, V = (left: number, up: number, forward: number) => new THREE.Vector3(left / 1000, up / 1000 + BB, forward / 1000);
/** mm from a point to the nearest point of a shape. */
const gap = (g: THREE.BufferGeometry, at: THREE.Vector3) => { const P = g.attributes.position, p = new THREE.Vector3(); let best = 1e9; for (let i = 0; i < P.count; i++) best = Math.min(best, p.fromBufferAttribute(P, i).distanceTo(at)); return best * 1000; };

it("has a shape for every bike in the catalogue, and no others", () => expect(Object.keys(BIKE_SPECS).sort()).toEqual(BIKES.map((b) => b.id).sort()));

describe.each(BIKES.map((b) => [b.id, b] as const))("%s", (id, bike) => {
  const spec = BIKE_SPECS[id], made = bikeShape(id), C = spec.chart;
  it("follows its geometry chart", () => {
    const { rear, front } = axles(spec); expect(Math.hypot(rear, AXLE)).toBeCloseTo(C.chainstay, 3); expect(front - rear).toBeCloseTo(C.wheelbase, 3); expect(C.source.length).toBeGreaterThan(5);
    // The top of the head tube, where stack and reach are measured, lies in the frame.
    const frame = new Frame(spec.frame, { ...made.axles, radius: TYRE }), top = V(0, C.stack, C.reach); expect(Math.min(...frame.lofts.map((l) => l.dist(top)))).toBeLessThan(0.012);
  });
  it("keeps to the budgets in every level, without broken points", () => {
    for (const level of [0, 1, 2]) for (const [k, most] of [["bike", BUDGET.bike[level]], ["front", BUDGET.wheel[level]], ["rear", BUDGET.wheel[level]], ["crank", BUDGET.crank[level]]] as const) {
      const g = made[k][level], n = triangles(g); expect(n, `${k} ${level}`).toBeLessThanOrEqual(most); expect(n).toBeGreaterThan(80); expect(g.userData.inks).toHaveLength(g.attributes.position.count);
      for (const a of ["position", "normal", "color", "finish", "uv"]) expect((g.attributes[a].array as Float32Array).every(Number.isFinite), `${k} ${a}`).toBe(true);
    }
  });
  it("keeps its name readable from far away, so nothing vanishes as a rider rides off", () => {
    const words = (g: THREE.BufferGeometry) => { const u = g.attributes.uv, I = g.index!; let n = 0; for (let i = 0; i < I.count; i += 3) if (u.getX(I.getX(i)) >= 0) n++; return n; };
    if (spec.letters?.some((l) => l.art.w >= 150 && l.side !== "front")) expect(words(made.bike[2]), "frame").toBeGreaterThan(0);
    for (const k of ["front", "rear"] as const) if (spec.wheels[k].disc?.face || spec.wheels[k].art?.some((a) => a.art.w >= 90)) expect(words(made[k][2]), k).toBeGreaterThan(0);
  });
  it("shows its chainring from both sides in every level", () => {
    for (const g of made.crank) { const P = g.attributes.position, N = g.attributes.normal, sides = new Set<number>(); for (let i = 0; i < P.count; i++) if (Math.abs(N.getX(i)) > 0.9 && Math.hypot(P.getY(i), P.getZ(i)) > 0.09 && P.getX(i) < -0.03 && P.getX(i) > -0.055) sides.add(Math.sign(N.getX(i))); expect([...sides].sort()).toEqual([-1, 1]); }
  });
  if (spec.bottles) it("carries its bottles in their cages: against a tube, not in it, and clear of each other", () => {
    const { lofts } = new Frame(spec.frame, { ...made.axles, radius: TYRE }), list = racked(spec.bottles!, lofts, CARRIERS);
    for (const [i, q] of list.entries()) if (!q.cradle) {
      expect(q.toward, `bottle ${i} found its tube`).toBeDefined(); const room = clear(q, lofts); expect(room, `bottle ${i} in the frame`).toBeGreaterThan(0); expect(room, `bottle ${i} floats`).toBeLessThan(12);
    }
    if (list.length > 1) expect(between(list[0], list[1])).toBeGreaterThan(73);
  });
  it("leaves the tyres room to turn", () => {
    const P = made.bike[0].attributes.position; let worst = 1e9, where = "";
    for (let i = 0; i < P.count; i++) { if (Math.abs(P.getX(i)) > 0.0145) continue; for (const z of [made.axles.front, made.axles.rear]) { const d = Math.hypot(P.getY(i) - TYRE, P.getZ(i) - z); if (d > 0.27 && d - TYRE < worst) { worst = d - TYRE; where = [P.getX(i), P.getY(i) - BB, P.getZ(i)].map((v) => Math.round(v * 1000)).join(); } } }
    expect(worst * 1000, `mm of room at ${where}`).toBeGreaterThan(1);
  });
  it("fits the rider: hands, elbows and hips meet the bike", () => {
    const c = made.contacts, near = (a: readonly number[], b: readonly number[], mm: number, what: string) => { expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), `${what} away from where the body can go`).toBeLessThan(mm); expect(gap(made.bike[0], V(a[0], a[1], a[2])), `${what} away from the bike`).toBeLessThan(26); };
    near(c.saddle, MODEL.saddle, 25, "hips"); if (bike.kind === "tt") { near(c.pad!, MODEL.pad, 30, "elbows"); near(c.grip!, MODEL.grip, 25, "hands"); } else { near(c.hood!, MODEL.hood, 25, "hands"); near(c.drop!, MODEL.drop, 35, "hands in the drops"); }
  });
});
