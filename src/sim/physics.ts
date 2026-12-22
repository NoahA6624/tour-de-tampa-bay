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
/** Sideways grip used in corners, in g. 0.6 g is about a 31° lean. */
export const CORNER_G = 0.6;

export interface RiderSpec { massKg: number; heightM: number }
export interface Env {
  /** Air density, kg/m³. */
  rho: number;
  /** Wind vector (m/s, direction it blows TOWARDS) at rider height. */
  windX: number; windZ: number;
}

export const riderCdA = (r: RiderSpec, b: Bike): number => CDA_K * Math.sqrt(r.heightM * r.massKg) + b.dCdA;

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
}

/** Advance speed by dt with an energy update, which stays exact and stable from a standing start. */
export function stepSpeed(v: number, i: StepInput, dt: number): number {
  const total = i.massKg + i.bike.massKg;
  const inertia = total + i.bike.wheelInertiaKg;
  const n = Math.max(1, Math.ceil(dt / 0.05));
  const h = dt / n;
  for (let k = 0; k < n; k++) {
    const f = forces(v, i.grade, i.cda, total, i.rho, i.along, i.across, i.draft);
    const resist = f.aero + f.roll + f.gravity;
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
 * Speed limit at every course station: grip in the corner, then a backward pass so riders brake
 * in time for the corner ahead instead of at it.
 */
export function cornerLimits(curv: ArrayLike<number>, step: number, closed: boolean, g = CORNER_G): Float32Array {
  const n = curv.length;
  const lim = new Float32Array(n);
  for (let i = 0; i < n; i++) lim[i] = Math.min(40, Math.sqrt((g * G) / Math.max(Math.abs(curv[i]), 1e-5)));
  for (let pass = 0; pass < (closed ? 2 : 1); pass++)
    for (let i = n - 1; i >= 0; i--) {
      if (!closed && i === n - 1) continue;
      lim[i] = Math.min(lim[i], Math.sqrt(lim[(i + 1) % n] ** 2 + 2 * BRAKE_DECEL * 0.85 * step));
    }
  return lim;
}
