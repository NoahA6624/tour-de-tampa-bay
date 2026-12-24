import type { BikeSpec } from "./build";
import { starter } from "./starter";

/** Orbea. Still plain starters: see specialized.ts for how a finished file looks and docs/BIKES.md for how to get there. */
export const ORBEA: Record<string, BikeSpec> = {
  "orca": starter("ORBEA", "light", { maker: "shimano", wheels: "Oquo" }),
  "orca-aero": starter("ORBEA", "aero", { maker: "shimano", wheels: "Oquo" }),
  "ordu": starter("ORBEA", "tt", { maker: "shimano", wheels: "Oquo" }),
};
