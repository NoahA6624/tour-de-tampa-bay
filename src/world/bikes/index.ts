import { bikeById } from "../../sim/bikes";
import { buildBike, palette, type BikeSpec, type Built } from "./build";
import { CANYON } from "./canyon";
import { CERVELO } from "./cervelo";
import { COLNAGO } from "./colnago";
import { FACTOR } from "./factor";
import { ORBEA } from "./orbea";
import { PINARELLO } from "./pinarello";
import { SCOTT } from "./scott";
import { SPECIALIZED } from "./specialized";
import { TREK } from "./trek";

/** Every bike of the catalogue by id. Each maker has a file of its own. */
export const BIKE_SPECS: Record<string, BikeSpec> = { ...CANYON, ...CERVELO, ...COLNAGO, ...FACTOR, ...ORBEA, ...PINARELLO, ...SCOTT, ...SPECIALIZED, ...TREK };
const made = new Map<string, Built>();
/** The shape of a bike in all levels of detail, in the colors of the catalogue. Built when first needed, then shared. */
export function bikeShape(id: string): Built { let b = made.get(id); if (!b) { b = buildBike(BIKE_SPECS[id], palette(bikeById(id))); made.set(id, b); } return b; }
