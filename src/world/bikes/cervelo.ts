import type { BikeSpec } from "./build";
import { starter } from "./starter";

/** Cervélo. Still plain starters: see specialized.ts for how a finished file looks and docs/BIKES.md for how to get there. */
export const CERVELO: Record<string, BikeSpec> = {
  "s5": starter("cervélo", "aero", { maker: "sram", wheels: "Reserve" }),
  "p5": starter("cervélo", "tt", { maker: "sram", wheels: "Reserve" }),
};
