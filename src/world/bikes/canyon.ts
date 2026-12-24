import type { BikeSpec } from "./build";
import { starter } from "./starter";

/** Canyon. Still plain starters: see specialized.ts for how a finished file looks and docs/BIKES.md for how to get there. */
export const CANYON: Record<string, BikeSpec> = {
  "aeroad-cfr": starter("CANYON", "aero", { maker: "shimano", wheels: "Shimano" }),
  "speedmax-tt": starter("CANYON", "tt", { maker: "shimano", wheels: "Shimano" }),
};
