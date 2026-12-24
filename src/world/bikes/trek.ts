import type { BikeSpec } from "./build";
import { starter } from "./starter";

/** Trek. Still plain starters: see specialized.ts for how a finished file looks and docs/BIKES.md for how to get there. */
export const TREK: Record<string, BikeSpec> = {
  "madone-g8": starter("TREK", "aero", { maker: "sram", wheels: "Bontrager" }),
  "emonda-slr": starter("TREK", "light", { maker: "sram", wheels: "Bontrager" }),
  "speed-concept": starter("TREK", "tt", { maker: "sram", wheels: "Bontrager" }),
};
