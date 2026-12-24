import * as THREE from "three";
import type { Bike } from "../sim/bikes";
import type { P3 } from "./sdf";
import { bikeShape } from "./bikes";
import { BB } from "./bikes/loft";
import { CRANK } from "./bikes/parts";
import { TYRE as R } from "./bikes/wheels";
import type { Shape } from "./instances";

/** What the rest of the game needs to know about bikes. How each one looks is written down in the folder `bikes`. */
export { BB, CRANK, R };
/** Rear axle of the first bike in the catalogue. Others differ by a few millimetres. */
export const REAR = -0.405;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Straight tube between two points, for anything that is made of tubes. */
export function tube(s: Shape, a: P3, b: P3, ra: number, rb: number, color: THREE.ColorRepresentation, flat = 1, sides = 10) {
  const A = V(...a), y = V(...b).sub(A), L = y.length(); y.normalize();
  const x = V(1, 0, 0).addScaledVector(y, -y.x).normalize(), z = x.clone().cross(y);
  s.add(new THREE.CylinderGeometry(rb, ra, L, sides, 1), color, new THREE.Matrix4().makeBasis(x.multiplyScalar(flat), y, z).setPosition(A.add(V(...b)).multiplyScalar(0.5)));
}

/** A loose wheel of this bike, turning around its axle, detailed enough to stand next to. */
export const wheelGeometry = (b: Bike, rear: boolean): THREE.BufferGeometry => bikeShape(b.shape ?? b.id)[rear ? "rear" : "front"][1];
