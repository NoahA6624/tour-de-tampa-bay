/**
 * Bike catalogue.
 *
 * `massKg`: race-ready build. Tarmac, Foil and Speed Concept follow published team-bike weigh-ins;
 *   the others are estimates for a top-end build. The bikes added last start from the maker's or a magazine's weight without
 *   pedals and cages, plus 0.3 to 0.4 kg for those; HANZØ and Ordu have no published weight and are plain estimates.
 *   No road bike is below the 6.8 kg that racing allows.
 * `dCdA`: drag-area difference (m²) against the reference bike that the rider model is calibrated on
 *   (a mid-pack aero road bike). ESTIMATES: published tunnel tests use different riders, yaw and speeds, so treat
 *   gaps smaller than about 0.002 m² (roughly 2 W at 40 km/h) as noise. For TT bikes this is only the difference
 *   between TT frames; the much larger gain from the position itself is TT_POSITION in physics.ts.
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
  /** The bike this one is a repaint of. */ shape?: string;
}
export const BIKES: Bike[] = [
  { id: "tarmac-sl8", brand: "Specialized", model: "S-Works Tarmac SL8", kind: "all-round", massKg: 7.1, dCdA: -0.001, wheelInertiaKg: 1.0, drafts: true, frame: "#b3122a", accent: "#f2f2f2", rimDepthMm: 55 },
  { id: "madone-g8", brand: "Trek", model: "Madone SLR Gen 8", kind: "all-round", massKg: 7.2, dCdA: -0.002, wheelInertiaKg: 1.0, drafts: true, frame: "#12325c", accent: "#e8e8ea", rimDepthMm: 51 },
  { id: "foil-rc", brand: "Scott", model: "Foil RC", kind: "aero", massKg: 7.6, dCdA: -0.005, wheelInertiaKg: 1.1, drafts: true, frame: "#17181b", accent: "#c9a34a", rimDepthMm: 60 },
  { id: "s5", brand: "Cervélo", model: "S5", kind: "aero", massKg: 7.5, dCdA: -0.007, wheelInertiaKg: 1.1, drafts: true, frame: "#e9e6dc", accent: "#111111", rimDepthMm: 60 },
  { id: "aeroad-cfr", brand: "Canyon", model: "Aeroad CFR", kind: "aero", massKg: 7.4, dCdA: -0.005, wheelInertiaKg: 1.1, drafts: true, frame: "#23364f", accent: "#d8dde2", rimDepthMm: 60 },
  { id: "emonda-slr", brand: "Trek", model: "Émonda SLR", kind: "climbing", massKg: 6.8, dCdA: 0.006, wheelInertiaKg: 0.8, drafts: true, frame: "#5b1f3a", accent: "#e7e7e7", rimDepthMm: 37 },
  { id: "addict-rc", brand: "Scott", model: "Addict RC", kind: "climbing", massKg: 6.8, dCdA: 0.007, wheelInertiaKg: 0.8, drafts: true, frame: "#2f4a3a", accent: "#e5e1d3", rimDepthMm: 40 },
  { id: "speed-concept", brand: "Trek", model: "Speed Concept SLR", kind: "tt", massKg: 8.4, dCdA: 0, wheelInertiaKg: 1.4, drafts: false, frame: "#c8102e", accent: "#ffffff", rimDepthMm: 80 },
  { id: "shiv-tt", brand: "Specialized", model: "S-Works Shiv TT", kind: "tt", massKg: 8.5, dCdA: 0.001, wheelInertiaKg: 1.4, drafts: false, frame: "#101114", accent: "#9fd3e6", rimDepthMm: 80 },
  { id: "tt2", brand: "Colnago", model: "TT2", kind: "tt", massKg: 7.5, dCdA: -0.001, wheelInertiaKg: 1.3, drafts: false, frame: "#f4f4f2", accent: "#1b1b1b", rimDepthMm: 80 },
  { id: "bolide-f", brand: "Pinarello", model: "Bolide F", kind: "tt", massKg: 8.2, dCdA: -0.002, wheelInertiaKg: 1.4, drafts: false, frame: "#1d2a44", accent: "#d9482b", rimDepthMm: 80 },
  { id: "p5", brand: "Cervélo", model: "P5", kind: "tt", massKg: 8.3, dCdA: -0.001, wheelInertiaKg: 1.4, drafts: false, frame: "#d9b400", accent: "#141414", rimDepthMm: 80 },
  { id: "speedmax-tt", brand: "Canyon", model: "Speedmax CFR TT", kind: "tt", massKg: 8.3, dCdA: 0, wheelInertiaKg: 1.4, drafts: false, frame: "#2b2f36", accent: "#3fc1c9", rimDepthMm: 80 },
  // New bikes go at the end: settings take the first time trial bike as their default.
  { id: "tarmac-sl9", brand: "Specialized", model: "S-Works Tarmac SL9", kind: "all-round", massKg: 7.0, dCdA: -0.002, wheelInertiaKg: 1.0, drafts: true, frame: "#a5131f", accent: "#f2f2f2", rimDepthMm: 51 },
  { id: "ostro-vam", brand: "Factor", model: "OSTRO VAM", kind: "aero", massKg: 7.2, dCdA: -0.004, wheelInertiaKg: 1.0, drafts: true, frame: "#1f3b36", accent: "#d9dcd6", rimDepthMm: 58 },
  { id: "o2-vam", brand: "Factor", model: "O2 VAM", kind: "climbing", massKg: 6.8, dCdA: 0.004, wheelInertiaKg: 0.8, drafts: true, frame: "#d8d3c6", accent: "#1c1d20", rimDepthMm: 45 },
  { id: "hanzo", brand: "Factor", model: "HANZØ", kind: "tt", massKg: 8.3, dCdA: -0.001, wheelInertiaKg: 1.4, drafts: false, frame: "#16181b", accent: "#d9dcd6", rimDepthMm: 80 },
  { id: "dogma-f", brand: "Pinarello", model: "Dogma F", kind: "all-round", massKg: 7.1, dCdA: -0.003, wheelInertiaKg: 1.0, drafts: true, frame: "#8d1420", accent: "#f0eee8", rimDepthMm: 50 },
  { id: "orca", brand: "Orbea", model: "Orca", kind: "climbing", massKg: 7.0, dCdA: 0.006, wheelInertiaKg: 0.8, drafts: true, frame: "#3c4a57", accent: "#e8743b", rimDepthMm: 45 },
  { id: "orca-aero", brand: "Orbea", model: "Orca Aero", kind: "aero", massKg: 7.4, dCdA: -0.005, wheelInertiaKg: 1.1, drafts: true, frame: "#1d5c63", accent: "#f0efe9", rimDepthMm: 57 },
  { id: "ordu", brand: "Orbea", model: "Ordu", kind: "tt", massKg: 8.3, dCdA: 0, wheelInertiaKg: 1.4, drafts: false, frame: "#23262b", accent: "#e8743b", rimDepthMm: 80 },
  { id: "plasma-rc", brand: "Scott", model: "Plasma RC TT", kind: "tt", massKg: 8.3, dCdA: -0.001, wheelInertiaKg: 1.4, drafts: false, frame: "#e9edf0", accent: "#1fa3d8", rimDepthMm: 82 },
];
export const bikeById = (id: string): Bike => BIKES.find((b) => b.id === id) ?? BIKES[0];
