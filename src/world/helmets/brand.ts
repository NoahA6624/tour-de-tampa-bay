import type { Kit } from "../kits";
import type { Sdf } from "../sdf";
import type { Coat } from "./paint";
import { curve, type Line, type Shape } from "./shell";

/** A maker's road and time trial helmets, and how they look in a team's colors. */
export interface Brand { road: Shape; trial: Shape; paint: (k: Kit, trial: boolean) => Coat }

/** Areas for a second color or a visor. Each is negative inside. */
export const below = (l: Line): Sdf => { const f = curve(l); return (_x, y, z) => y - f(z); };
/** Behind a straight line in the side view, from one [z, y] to another. */
export const behind = ([z0, y0]: readonly [number, number], [z1, y1]: readonly [number, number]): Sdf => { const l = Math.hypot(z1 - z0, y1 - y0), s = y1 > y0 ? 1 : -1; return (_x, y, z) => (s * ((z - z0) * (y1 - y0) - (y - y0) * (z1 - z0))) / l; };
export const strip = (half: number, x = 0): Sdf => (px) => Math.abs(Math.abs(px) - x) - half;
export const both = (...f: Sdf[]): Sdf => (x, y, z) => Math.max(...f.map((g) => g(x, y, z)));
export const either = (...f: Sdf[]): Sdf => (x, y, z) => Math.min(...f.map((g) => g(x, y, z)));
export const not = (f: Sdf): Sdf => (x, y, z) => -f(x, y, z);
/** The visor: under one line and in front of another, with a rounded corner. */
export const pane = (top: Sdf, back: Sdf, r = 16): Sdf => (x, y, z) => { const a = top(x, y, z) + r, b = back(x, y, z) + r; return Math.min(Math.max(a, b), 0) - r + Math.hypot(Math.max(a, 0), Math.max(b, 0)); };
/** A rounded box seen from the side. */
export const patch = (z: number, y: number, half: readonly [number, number], tilt = 0, r = 6): Sdf => { const c = Math.cos((tilt * Math.PI) / 180), s = Math.sin((tilt * Math.PI) / 180); return (_x, py, pz) => { const a = Math.abs((pz - z) * c + (py - y) * s) - half[0] + r, b = Math.abs((py - y) * c - (pz - z) * s) - half[1] + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(0, Math.max(a, b)) - r; }; };
