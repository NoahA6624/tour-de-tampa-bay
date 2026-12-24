import * as THREE from "three";
import { expect, it } from "vitest";
import { BIKES } from "../src/sim/bikes";
import { bikeShape } from "../src/world/bikes";
import { rolling } from "../src/world/cyclist";
import { fuseColors } from "../src/world/rig";
import { teamBike } from "../src/world/teams";
import { Stream, type Piece } from "../src/world/stream";

const slow = (ms: number) => { const t = performance.now(); while (performance.now() - t < ms); }, row = (n: number, at: number, ms: number): Piece[] => Array.from({ length: n }, (_, i) => ({ x: at + i, z: 0, r: 1, make: () => { slow(ms); return new THREE.Object3D(); } }));
const frames = (s: Stream, x: number) => { let n = 0; do { s.update(x, 0, 2.5); n++; } while (s.pending && n < 999); return n; };

it("loads one piece a frame at least when much is missing or it is close", () => { const near = new Stream(row(20, 0, 5)); expect(frames(near, 0)).toBeLessThanOrEqual(21); });
it("takes a breather between big pieces that are still far off", () => { const s = new Stream(row(12, 850, 8)); frames(s, 0); const n = frames(s, 80); expect(n).toBeGreaterThan(13); expect(n).toBeLessThan(60); });
it("keeps the maker's paint, also when a team asks for the shape first", () => {
  const b = teamBike("lakewood", "gc")!; rolling(b); const id = b.shape!, own = rolling(BIKES.find((q) => q.id === id)!)[2], team = rolling(b)[2], plain = fuseColors(["bike", "front", "rear", "crank"].map((k) => ({ shape: bikeShape(id)[k as "bike"][2], bone: 0 })), own);
  expect(team.attributes.position).toBe(own.attributes.position); expect(own.attributes.color.array).toEqual(plain.attributes.color.array); expect(team.attributes.color.array).not.toEqual(own.attributes.color.array);
});
