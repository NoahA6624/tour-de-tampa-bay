import type { BikeSpec } from "./build";
import { starter } from "./starter";

/** Colnago. Still plain starters: see specialized.ts for how a finished file looks and docs/BIKES.md for how to get there. */
export const COLNAGO: Record<string, BikeSpec> = {
  "tt2": starter("COLNAGO", "tt", { maker: "shimano", wheels: "ENVE" }),
};
