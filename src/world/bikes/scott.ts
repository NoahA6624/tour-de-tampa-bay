import type { BikeSpec } from "./build";
import { starter } from "./starter";

/** Scott. Still plain starters: see specialized.ts for how a finished file looks and docs/BIKES.md for how to get there. */
export const SCOTT: Record<string, BikeSpec> = {
  "foil-rc": starter("SCOTT", "aero", { maker: "sram", wheels: "Zipp" }),
  "addict-rc": starter("SCOTT", "light", { maker: "sram", wheels: "Zipp" }),
};
