/**
 * Bike catalogue.
 *
 * `massKg`: race-ready build. Tarmac, Foil and Speed Concept follow published team-bike weigh-ins;
 *   the others are estimates for a top-end build.
 * `dCdA`: drag-area difference (m²) against the reference bike that the rider model is calibrated on
 *   (a mid-pack aero road bike). ESTIMATES: published tunnel tests use different riders, yaw and speeds, so treat
 *   gaps smaller than about 0.002 m² (roughly 2 W at 40 km/h) as noise. TT values follow the gap Zwift Insider
 *   measured between Zwift's TT and road reference bikes at 300 W.
 */
export type BikeKind = "aero" | "climbing" | "all-round" | "tt";
export interface Bike {
  id: string; brand: string; model: string; kind: BikeKind;
  massKg: number; dCdA: number;
  /** Rotational inertia of both wheels expressed as extra mass at the rim. */
  wheelInertiaKg: number;
  /** As on Zwift, TT bikes get no draft. */
  drafts: boolean;
  frame: string; accent: string; rimDepthMm: number;
}
export const BIKES: Bike[] = [
  { id: "tarmac-sl8", brand: "Specialized", model: "S-Works Tarmac SL8", kind: "all-round", massKg: 7.1, dCdA: -0.001, wheelInertiaKg: 1.0, drafts: true, frame: "#b3122a", accent: "#f2f2f2", rimDepthMm: 55 },
  { id: "madone-g8", brand: "Trek", model: "Madone SLR Gen 8", kind: "all-round", massKg: 7.2, dCdA: -0.002, wheelInertiaKg: 1.0, drafts: true, frame: "#12325c", accent: "#e8e8ea", rimDepthMm: 51 },
  { id: "foil-rc", brand: "Scott", model: "Foil RC", kind: "aero", massKg: 7.6, dCdA: -0.005, wheelInertiaKg: 1.1, drafts: true, frame: "#17181b", accent: "#c9a34a", rimDepthMm: 60 },
  { id: "s5", brand: "Cervélo", model: "S5", kind: "aero", massKg: 7.5, dCdA: -0.007, wheelInertiaKg: 1.1, drafts: true, frame: "#e9e6dc", accent: "#111111", rimDepthMm: 60 },
  { id: "aeroad-cfr", brand: "Canyon", model: "Aeroad CFR", kind: "aero", massKg: 7.4, dCdA: -0.005, wheelInertiaKg: 1.1, drafts: true, frame: "#23364f", accent: "#d8dde2", rimDepthMm: 60 },
  { id: "emonda-slr", brand: "Trek", model: "Émonda SLR", kind: "climbing", massKg: 6.8, dCdA: 0.006, wheelInertiaKg: 0.8, drafts: true, frame: "#5b1f3a", accent: "#e7e7e7", rimDepthMm: 37 },
  { id: "addict-rc", brand: "Scott", model: "Addict RC", kind: "climbing", massKg: 6.8, dCdA: 0.007, wheelInertiaKg: 0.8, drafts: true, frame: "#2f4a3a", accent: "#e5e1d3", rimDepthMm: 40 },
  { id: "speed-concept", brand: "Trek", model: "Speed Concept SLR", kind: "tt", massKg: 8.4, dCdA: -0.036, wheelInertiaKg: 1.4, drafts: false, frame: "#c8102e", accent: "#ffffff", rimDepthMm: 80 },
  { id: "shiv-tt", brand: "Specialized", model: "S-Works Shiv TT", kind: "tt", massKg: 8.5, dCdA: -0.035, wheelInertiaKg: 1.4, drafts: false, frame: "#101114", accent: "#9fd3e6", rimDepthMm: 80 },
];
export const bikeById = (id: string): Bike => BIKES.find((b) => b.id === id) ?? BIKES[0];
