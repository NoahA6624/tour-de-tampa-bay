import type { Bike } from "./bikes";

export const G = 9.80665;
/** Zwift's published rolling resistance for road tyres on pavement (Zwift Insider). */
export const CRR_PAVEMENT = 0.004;
/**
 * CdA = K·√(height·mass). K and the square-root shape are fitted to Zwift Insider's flat tests:
 * 183 cm at 300 W rides 39.7 km/h at 82 kg and 40.4 km/h at 75 kg. See tests/physics.test.ts.
 */
const CDA_K = 0.02596;
/** Tyre grip limits how much force can be put down from a standstill. */
const MAX_DRIVE_ACCEL = 4.5;
export const BRAKE_DECEL = 4.0;
/**
 * How much the TT position shrinks the rider's road CdA, fitted to two real time trials (docs/PHYSICS.md):
 *  - pro: Vuelta 2024 stage 1, Lisbon 12 km, McNulty 57.2 km/h at ~500 W (power is a published ESTIMATE).
 *  - amateur: Tour 2015 stage 1, Utrecht 13.8 km, Durbridge 50.9 km/h at 445 W (measured). A 2015 pro set-up is
 *    about what a well-fitted amateur gets from today's equipment.
 * Zwift's own TT bikes are far milder (about 0.88), which would make a modern pro roughly 5 km/h too slow.
 */
export const TT_POSITION = { pro: 0.64, amateur: 0.76 } as const;
export type Fit = keyof typeof TT_POSITION;
/**
 * Sideways grip a rider is willing to use, in g. Dry tyres hold about 0.9-1.0 g and ordinary riders use 0.2-0.3 g.
 * The racer values between are judgement, not measurements: 0.6 g is a 31° lean, 0.75 g is 37°.
 * TT bikes get less, because the bars and body position make them slower to place in a corner.
 */
export const CORNER_G = { amateur: 0.62, pro: 0.75 } as const;
export const TT_CORNER_PENALTY = 0.08;
export const cornerGrip = (fit: Fit, b: Bike): number => CORNER_G[fit] - (b.kind === "tt" ? TT_CORNER_PENALTY : 0);
/** Extra drag from tyre slip while cornering, as a share of the sideways force. */
const CORNER_SCRUB = 0.007;

/**
 * Solo time-trial kit on a road bike: skinsuit, TT helmet and a held tuck. Backed out of a real amateur time trial with
 * a power meter (15.3 km out and back, light wind) at CdA 0.25 +/- 0.01, 22% below the same rider's road position.
 */
export const TT_KIT_ON_ROAD_BIKE = 0.78;

/**
 * Road-bike positions as a share of the casual (hoods) drag area. A rider on the front of a race is low, close to the
 * solo tuck but not quite there: the tuck is measured (0.78 above), 0.87 is an estimate placed between the two.
 */
export const RACE_POSITION = 0.87;
/** How far down a road rider gets, 0 = casual to 1 = racing tuck. Hard work in the wind means low; shelter or a slow climb means sitting up. */
export function tuckTarget(v: number, effort: number, draft: number, grade: number): number {
  const ramp = (x: number, a: number, b: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  const windy = 1 - 0.75 * ramp(draft, 0.1, 0.3);
  return ramp(effort, 0.6, 0.9) * ramp(v, 6, 9) * windy * (1 - ramp(grade, 0.04, 0.07) * (1 - ramp(v, 8, 11)));
}

export interface RiderSpec {
  massKg: number; heightM: number;
  /** Personal aerodynamics: 1 is typical for the size, lower is slipperier. See profiles.ts. */
  aero?: number;
  ttKit?: boolean;
}
export interface Env {
  /** Air density, kg/m³. */
  rho: number;
  /** Wind vector (m/s, direction it blows TOWARDS) at rider height. */
  windX: number; windZ: number;
  /** Share of dry grip the road offers; below 1 when it is wet. */
  grip?: number;
}

export const riderCdA = (r: RiderSpec, b: Bike, fit: Fit = "amateur"): number =>
  CDA_K * Math.sqrt(r.heightM * r.massKg) * (r.aero ?? 1) * (b.kind === "tt" ? TT_POSITION[fit] : r.ttKit ? TT_KIT_ON_ROAD_BIKE : 1) + b.dCdA;

/** Moist-air density from temperature (°C), relative humidity (0-1) and altitude (m). */
export function airDensity(tempC: number, humidity: number, altitudeM = 0): number {
  const T = tempC + 273.15;
  const p = 101325 * Math.pow(1 - 2.25577e-5 * altitudeM, 5.25588);
  const pv = humidity * 610.78 * Math.exp((17.27 * tempC) / (tempC + 237.3));
  return (p - pv) / (287.058 * T) + pv / (461.495 * T);
}

export interface Forces { aero: number; roll: number; gravity: number }

/**
 * Resisting forces in newtons (positive = slows the rider).
 * `along` and `across` are the wind components in the direction of travel and sideways.
 * `draft` is the fraction of aerodynamic drag removed by other riders.
 */
export function forces(v: number, grade: number, cda: number, massKg: number, rho: number, along: number, across: number, draft: number, crr = CRR_PAVEMENT): Forces {
  const rel = v - along;
  const speed = Math.hypot(rel, across);
  const slope = Math.atan(grade);
  return {
    aero: 0.5 * rho * cda * speed * rel * (1 - draft),
    roll: v > 0.01 ? crr * massKg * G * Math.cos(slope) : 0,
    gravity: massKg * G * Math.sin(slope),
  };
}

export interface StepInput {
  powerW: number; grade: number; cda: number; bike: Bike; massKg: number; rho: number; along: number; across: number;
  draft: number;
  /** Speed the corner or a braking zone ahead allows; Infinity when free. */
  limit: number;
  /** Curvature of the path being ridden, 1/m. */
  curv?: number;
}

/** Advance speed by dt with an energy update, which stays exact and stable from a standing start. */
export function stepSpeed(v: number, i: StepInput, dt: number): number {
  const total = i.massKg + i.bike.massKg;
  const inertia = total + i.bike.wheelInertiaKg;
  const n = Math.max(1, Math.ceil(dt / 0.05));
  const h = dt / n;
  for (let k = 0; k < n; k++) {
    const f = forces(v, i.grade, i.cda, total, i.rho, i.along, i.across, i.draft);
    const resist = f.aero + f.roll + f.gravity + CORNER_SCRUB * total * v * v * Math.abs(i.curv ?? 0);
    const e = v * v + (2 * h * (i.powerW - resist * v)) / inertia;
    let next = Math.sqrt(Math.max(0, e));
    // At rest the power term alone cannot see gravity; let the bike roll away on a descent.
    if (v < 0.3 && resist < 0) next = Math.max(next, v + (-resist / inertia) * h);
    next = Math.min(next, v + MAX_DRIVE_ACCEL * h);
    if (next > i.limit) next = Math.max(i.limit, v - BRAKE_DECEL * h);
    v = Math.max(0, next);
  }
  return v;
}

/** Steady speed for a constant power (used by tests, pace partners and the garage's comparison). */
export function steadySpeed(powerW: number, grade: number, cda: number, totalKg: number, rho: number, draft = 0, along = 0, across = 0): number {
  let lo = 0, hi = 40;
  for (let k = 0; k < 60; k++) {
    const v = (lo + hi) / 2;
    const f = forces(v, grade, cda, totalKg, rho, along, across, draft);
    if ((f.aero + f.roll + f.gravity) * v < powerW) lo = v; else hi = v;
  }
  return lo;
}

/** Power needed to hold a speed. */
export function powerFor(v: number, grade: number, cda: number, totalKg: number, rho: number, draft = 0, along = 0, across = 0): number {
  const f = forces(v, grade, cda, totalKg, rho, along, across, draft);
  return (f.aero + f.roll + f.gravity) * v;
}

/**
 * Speed limit at every course station: grip in the corner, then a backward pass so riders brake in time.
 * Braking and turning share the same tyres (the friction circle), so the closer a rider is to the apex the less
 * braking is left. That gives trail braking: hard on the straight, easing off as the bike leans in.
 */
export function cornerLimits(curv: ArrayLike<number>, step: number, closed: boolean, grip: number): Float32Array {
  const n = curv.length;
  const lim = new Float32Array(n);
  for (let i = 0; i < n; i++) lim[i] = Math.min(40, Math.sqrt((grip * G) / Math.max(Math.abs(curv[i]), 1e-5)));
  for (let pass = 0; pass < (closed ? 2 : 1); pass++)
    for (let i = n - 1; i >= 0; i--) {
      if (!closed && i === n - 1) continue;
      const v2 = lim[(i + 1) % n] ** 2;
      // Entry speed sets how much grip the turn uses, and grip sets the entry speed: a few rounds settle it.
      let enter = v2;
      for (let k = 0; k < 6; k++) {
        const lat = enter * Math.abs(curv[i]);
        const left = Math.sqrt(Math.max(0, (grip * G) ** 2 - lat * lat));
        enter = (enter + v2 + 2 * Math.min(BRAKE_DECEL * 0.85, left) * step) / 2;
      }
      lim[i] = Math.min(lim[i], Math.sqrt(enter));
    }
  return lim;
}
