import * as THREE from "three";
import { expect, it } from "vitest";
import { Cyclist, sprintRock } from "../src/world/cyclist";

it("the bars come up on the side whose leg is going down", () => {
  for (let q = 0.1; q < Math.PI * 2; q += 0.1) {
    const leftFoot = (a: number) => -Math.cos(a), down = leftFoot(q + 0.01) < leftFoot(q), bars = new THREE.Vector3(0.2, 1, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), sprintRock(q, 1)).y - 1;
    if (Math.abs(Math.sin(q)) > 0.05) expect(bars > 0, `angle ${q.toFixed(1)}`).toBe(down);
    expect(Math.abs(sprintRock(q, 1))).toBeLessThan(0.12);
  }
});

it("the rider's own view does not rock with the bike", () => {
  const view = (rock: number) => { const c = Object.assign(Object.create(Cyclist.prototype), { tt: false, low: 1, stand: 1, lean: 0.1, rock, group: new THREE.Group() }) as Cyclist; c.group.rotation.set(0, 0.5, 0.1 + rock, "YXZ"); return c.view(new THREE.Vector3()); };
  expect(view(0.11).distanceTo(view(-0.11))).toBeLessThan(1e-9);
});
