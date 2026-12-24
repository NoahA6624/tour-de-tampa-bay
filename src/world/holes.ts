import * as THREE from "three";

/** Strips of ground and water left out where a road goes below them: x and z at both ends. */
export interface Holes { ground: { value: THREE.Vector4[] }; water: { value: THREE.Vector4[] } }
const NOWHERE = 1e6, blank = (n: number) => ({ value: Array.from({ length: n }, () => new THREE.Vector4(NOWHERE, NOWHERE, NOWHERE + 1, NOWHERE)) });
export const HOLES = { ground: 10, water: 12 };
export const noHoles = (): Holes => ({ ground: blank(HOLES.ground), water: blank(HOLES.water) });
/** Strips overlap a little, so that no sliver is left between two of them on a bend. */
export const holeTest = (name: string, n: number, half: number, p: string) => `for (int i = 0; i < ${n}; i++) { vec4 h = ${name}[i]; vec2 a = ${p}-h.xy, b = h.zw-h.xy; float l = max(length(b),.01), k = dot(a,b)/l; if (k > -1.6 && k < l+1.6 && abs(a.x*b.y-a.y*b.x) < ${half.toFixed(2)}*l) discard; }\n`;
