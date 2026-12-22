/**
 * Slipstream model.
 *
 * Every rider leaves a wake that points away from the APPARENT wind, not straight back, so in a crosswind the
 * best shelter moves to the side and echelons form. Shelter fades with distance and is narrow, then adds up with
 * diminishing returns. Tuned to Zwift Insider's Pack Dynamics 4.1 paceline tests at 300 W on the flat
 * (total power saved: 2nd wheel 24%, 3rd 33%, 4th 34%); see tests/physics.test.ts.
 */
export interface Wake { x: number; z: number; v: number }

const BIKE_LENGTH = 1.7;
const FADE_M = 10;
const REACH_M = 18;
const PACELINE_MAX = 0.42;
const PACK_EXTRA = 0.18;

/** Shelter 0-1 from one rider `ahead` metres upwind (centre to centre) and `side` metres off the wake axis. */
export function shelter(ahead: number, side: number): number {
  if (ahead < 0.4 || ahead > REACH_M) return 0;
  const gap = Math.max(0, ahead - BIKE_LENGTH);
  const width = 0.5 + 0.06 * ahead;
  const cut = Math.min(1, (REACH_M - ahead) / 6);
  const near = Math.min(1, (ahead - 0.4) / 0.8);
  return Math.exp(-gap / FADE_M) * Math.exp(-((side / width) ** 2)) * cut * near;
}

/**
 * Fraction of aerodynamic drag removed for the rider at (x,z) travelling along the unit vector (tx,tz).
 * World coordinates are used directly, so `others` should hold only riders within about 20 m.
 */
export function draftFor(x: number, z: number, v: number, tx: number, tz: number, windX: number, windZ: number, others: Iterable<Wake>): number {
  // Apparent wind as felt by the rider points from ahead to behind; its opposite is "upwind".
  let ux = tx * v - windX, uz = tz * v - windZ;
  const m = Math.hypot(ux, uz);
  if (m < 1) return 0;
  ux /= m; uz /= m;
  let sum = 0;
  for (const o of others) {
    const dx = o.x - x, dz = o.z - z;
    const ahead = dx * ux + dz * uz;
    if (ahead <= 0.4 || ahead > REACH_M) continue;
    const strength = Math.min(1, o.v / Math.max(v, 1));   // a rider who is nearly stopped shelters nobody
    sum += shelter(ahead, dx * uz - dz * ux) * strength;
  }
  if (sum <= 0) return 0;
  const cap = PACELINE_MAX + PACK_EXTRA * (1 - Math.exp(-Math.max(0, sum - 2.5) / 3));
  return cap * (1 - Math.exp(-1.14 * sum));
}
