import * as THREE from "three";
import { expect, it } from "vitest";
import { refresh, Scatter } from "../src/world/instances";

const box = () => new THREE.BoxGeometry(1, 1, 1), spots = Array.from({ length: 300 }, (_, i) => ({ x: (i * 37) % 200, y: 0, z: (i * 61) % 400 - 200, rot: 0, sx: 1, sy: 1, seed: i / 300 }));
const make = () => new Scatter(spots, box(), box(), new THREE.MeshBasicMaterial(), 60, 300, { maxNear: 300, maxFar: 300 }), eye = (x: number) => new THREE.Vector3(x, 2, 0);

it("puts the nearest copies first, so they hide what is behind them", () => {
  const s = make(); s.update(eye(0), 1, 0); const m = new THREE.Matrix4(), p = new THREE.Vector3(); let last = 0; expect(s.far!.count).toBeGreaterThan(20);
  for (let i = 0; i < s.far!.count; i++) { s.far!.getMatrixAt(i, m); const d = p.setFromMatrixPosition(m).setY(2).distanceTo(eye(0)); expect(d).toBeGreaterThanOrEqual(last - 1e-3); last = d; }
});
it("spreads the work over frames, but leaves nothing out of date for long", () => {
  const sets = Array.from({ length: 12 }, make); refresh(sets, eye(0), 1, 0, 1); expect(sets.every((s) => s.stale(eye(0), 1, 0) === 0)).toBe(true);
  // A ride at 54 km/h and 30 frames a second.
  for (let x = 0, k = 0; k < 300; k++, x += 0.5) { const before = sets.map((s) => s.stale(eye(x), 1, 0)); refresh(sets, eye(x), 1, 0, 1); const after = sets.map((s) => s.stale(eye(x), 1, 0)); expect(after.filter((a, i) => a < before[i]).length).toBeLessThanOrEqual(2); expect(Math.max(...after)).toBeLessThan(2.5); }
  // Looking the other way renews everything at once, also across the seam where the angle jumps from 180 to -180 degrees.
  refresh(sets, eye(150), -1, 0.001, 1); expect(sets.every((s) => s.stale(eye(150), -1, 0.001) === 0)).toBe(true); expect(sets[0].stale(eye(150), -1, -0.001)).toBeLessThan(0.1);
});
