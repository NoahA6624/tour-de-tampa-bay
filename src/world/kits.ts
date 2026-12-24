/** Team kits for towns around Tampa Bay, each built around its own emblem, and the classification jerseys. There is deliberately no youth jersey. */
export type Pattern = "rainbow" | "splash" | "greek" | "tartan" | "cuban" | "pirate" | "waves" | "cables" | "scales" | "yoke";
export interface Kit {
  id: string; name: string; short: string; base: string; accent: string; text: string; shorts: string; dots?: boolean;
  /** Team jerseys only. */
  pattern?: Pattern; trim?: string; /** Color below the patterned band, where it isn't the same as above it. */ low?: string; /** What sponsors are printed in, white unless the cloth is pale. `lowInk` is for the part below the band. */ ink?: string; lowInk?: string; /** Line around the lettering. */ edge?: string;
  /** Sleeve colors from the shoulder down: each one ends at this share of the upper arm. The last one runs on down a long sleeve. */ sleeve?: [number, string][];
  /** Drawn emblem in `public/emblems/`. Lakewood's is a real logo, which stays out of the repo: see logos.ts. */ emblem?: string;
  /** Round badge behind the emblem, and its rim. */ disc?: [string, string];
}
export const RAINBOW = ["#e8318a", "#f0402f", "#ff8a1c", "#ffd21f", "#35b34a", "#12b5b0", "#2a6fd6", "#7b3fb5"];
const NAVY = "#10244a", GOLD = "#f2b632", WHITE = "#ffffff", BLACK = "#1d1d1f";
export const TEAM_KITS: Kit[] = [
  { id: "stpete", name: "St. Pete Pelicans", short: "ST. PETE", base: "#2a6fd6", accent: "#ffd21f", trim: "#e8318a", text: WHITE, edge: NAVY, shorts: NAVY, pattern: "rainbow", emblem: "stpete", disc: [NAVY, WHITE], sleeve: [[0.6, "#2a6fd6"], ...RAINBOW.map((c, i): [number, string] => [0.6 + (i + 1) * 0.043, c]), [1, "#2a6fd6"]] },
  { id: "lakewood", name: "Lakewood Spartans", short: "LAKEWOOD", base: BLACK, accent: "#8b9096", trim: GOLD, text: GOLD, shorts: "#111112", pattern: "yoke", sleeve: [[0.7, BLACK], [0.74, GOLD], [0.9, "#8b9096"], [0.94, GOLD], [1, BLACK]] },
  { id: "gulfport", name: "Gulfport Geckos", short: "GULFPORT", base: "#ff7a59", accent: "#12b5b0", trim: "#ffd84a", text: WHITE, edge: "#0c4a52", shorts: "#0c4a52", pattern: "splash", low: "#0c8f92", emblem: "gulfport", sleeve: [[0.68, "#ff7a59"], [0.74, "#ffb35c"], [1, "#0c8f92"]] },
  { id: "tarpon", name: "Tarpon Springs Divers", short: "TARPON SPRINGS", base: "#1463b5", accent: WHITE, trim: GOLD, text: WHITE, shorts: "#0b2d57", pattern: "greek", emblem: "tarpon", sleeve: [[0.72, "#1463b5"], [0.8, WHITE], [0.86, "#1463b5"], [0.94, WHITE], [1, "#1463b5"]] },
  { id: "dunedin", name: "Dunedin Highlanders", short: "DUNEDIN", base: "#12385c", accent: "#1f7a4d", trim: "#f4d35e", text: WHITE, edge: "#0c2238", shorts: "#0c2238", pattern: "tartan", emblem: "dunedin", sleeve: [[0.7, "#12385c"], [0.73, "#f4d35e"], [0.94, "#1f7a4d"], [1, "#12385c"]] },
  { id: "ybor", name: "Ybor City Cigars", short: "YBOR CITY", base: "#f7f0de", accent: "#c8202f", trim: "#17479e", text: "#c8202f", edge: "#f7f0de", shorts: "#3b2416", pattern: "cuban", ink: "#17305f", lowInk: "#17305f", emblem: "ybor", disc: ["#f7f0de", "#c8202f"], sleeve: [[0.74, "#f7f0de"], [0.8, "#17479e"], [0.86, "#f7f0de"], [0.94, "#c8202f"], [1, "#f7f0de"]] },
  { id: "tampa", name: "Tampa Privateers", short: "TAMPA", base: "#1b1e27", accent: "#c4142c", trim: GOLD, text: GOLD, shorts: "#12141a", pattern: "pirate", low: "#a8122a", emblem: "tampa", sleeve: [[0.72, "#1b1e27"], [0.75, GOLD], [1, "#a8122a"]] },
  { id: "clearwater", name: "Clearwater Dolphins", short: "CLEARWATER", base: "#f3fbfb", accent: "#19b8c4", trim: "#ff8f5a", text: "#0d6f86", shorts: "#0d5a70", pattern: "waves", low: "#0e8fa3", ink: "#0b4f66", emblem: "clearwater", sleeve: [[0.68, "#f3fbfb"], [0.8, "#84dbe0"], [1, "#0e8fa3"]] },
  { id: "skyway", name: "Skyway Cycling", short: "SKYWAY", base: "#17408b", accent: "#ffd21f", trim: "#6db4ee", text: "#ffd21f", shorts: "#0d1f47", pattern: "cables", emblem: "skyway", sleeve: [[0.84, "#17408b"], [0.94, "#ffd21f"], [1, "#17408b"]] },
  { id: "seminole", name: "Seminole Heights Gators", short: "SEMINOLE HEIGHTS", base: "#1f2a22", accent: "#ff7a1a", trim: "#7bbf4a", text: "#ff7a1a", shorts: "#121814", pattern: "scales", emblem: "seminole", sleeve: [[0.78, "#1f2a22"], [0.9, "#ff7a1a"], [1, "#1f2a22"]] },
];
export const KITS: Kit[] = [
  ...TEAM_KITS,
  { id: "leader", name: "Overall leader (yellow)", base: "#f6cf1f", accent: "#ffffff", text: "#0b2a33", shorts: "#111417", short: "TAMPA BAY" },
  { id: "points", name: "Points leader (green)", base: "#1f9d55", accent: "#ffffff", text: "#ffffff", shorts: "#0f2b1b", short: "SPRINT" },
  { id: "kom", name: "Mountains leader (polka dot)", base: "#ffffff", accent: "#c81d25", text: "#c81d25", shorts: "#1a1a1a", dots: true, short: "KOM" },
];
export const kitById = (id: string) => KITS.find((k) => k.id === id) ?? KITS[0];
