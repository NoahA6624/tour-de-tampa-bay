import type { BikeSpec } from "./build";
import { starter } from "./starter";

/** Factor. Still plain starters: see specialized.ts for how a finished file looks and docs/BIKES.md for how to get there. */
export const FACTOR: Record<string, BikeSpec> = {
  "ostro-vam": starter("FACTOR", "aero", { maker: "sram", wheels: "Black Inc" }),
  "o2-vam": starter("FACTOR", "light", { maker: "sram", wheels: "Black Inc" }),
  "hanzo": starter("FACTOR", "tt", { maker: "sram", wheels: "Black Inc" }),
};
