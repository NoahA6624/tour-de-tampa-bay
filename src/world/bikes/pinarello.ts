import type { BikeSpec } from "./build";
import { starter } from "./starter";

/** Pinarello. Still plain starters: see specialized.ts for how a finished file looks and docs/BIKES.md for how to get there. */
export const PINARELLO: Record<string, BikeSpec> = {
  "dogma-f": starter("PINARELLO", "aero", { maker: "shimano", wheels: "Scope" }),
  "bolide-f": starter("PINARELLO", "tt", { maker: "shimano", wheels: "Scope" }),
};
