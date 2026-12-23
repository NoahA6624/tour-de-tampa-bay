/** Team kits for towns around Tampa Bay, each built around its own emblem, and the classification jerseys. There is deliberately no youth jersey. */
export type Pattern = "rainbow" | "splash" | "greek" | "tartan" | "cuban" | "pirate" | "waves" | "cables" | "scales" | "yoke";
export interface Kit {
  id: string; name: string; short: string; base: string; accent: string; text: string; shorts: string; dots?: boolean;
  /** Team jerseys only. */
  pattern?: Pattern; trim?: string; /** Line around the lettering. */ edge?: string;
  /** Sleeve colors from the shoulder down: each one ends at this share of the upper arm. */ sleeve?: [number, string][];
  /** Drawn emblem in `public/emblems/`. Lakewood's is a real logo, which stays out of the repo: see logos.ts. */ emblem?: string;
  /** Round badge behind the emblem, and its rim. */ disc?: [string, string];
}
export const RAINBOW = ["#e8318a", "#f0402f", "#ff8a1c", "#ffd21f", "#35b34a", "#12b5b0", "#2a6fd6", "#7b3fb5"];
const NAVY = "#10244a", GOLD = "#f2b632", WHITE = "#ffffff", BLACK = "#1d1d1f";
export const TEAM_KITS: Kit[] = [
  { id: "stpete", name: "St. Pete Pelicans", short: "ST. PETE", base: "#2a6fd6", accent: "#ffd21f", trim: "#e8318a", text: WHITE, edge: NAVY, shorts: NAVY, pattern: "rainbow", emblem: "stpete", disc: [NAVY, WHITE], sleeve: RAINBOW.map((c, i): [number, string] => [(i + 1) / 8, c]) },
  { id: "lakewood", name: "Lakewood Spartans", short: "LAKEWOOD", base: BLACK, accent: "#8b9096", trim: GOLD, text: GOLD, shorts: "#111112", pattern: "yoke", sleeve: [[0.2, "#8b9096"], [0.24, GOLD], [0.55, BLACK], [0.6, GOLD], [0.7, "#8b9096"], [0.75, GOLD], [1, BLACK]] },
  { id: "gulfport", name: "Gulfport Geckos", short: "GULFPORT", base: "#ff7a59", accent: "#12b5b0", trim: "#ffd84a", text: WHITE, edge: "#0c4a52", shorts: "#0c4a52", pattern: "splash", emblem: "gulfport", sleeve: [[0.45, "#ff7a59"], [0.55, "#ffd84a"], [1, "#12b5b0"]] },
  { id: "tarpon", name: "Tarpon Springs Divers", short: "TARPON SPRINGS", base: "#1463b5", accent: WHITE, trim: GOLD, text: WHITE, shorts: "#0b2d57", pattern: "greek", emblem: "tarpon", sleeve: [[0.4, "#1463b5"], [0.5, WHITE], [0.6, "#1463b5"], [0.7, WHITE], [0.8, "#1463b5"], [0.9, WHITE], [1, "#1463b5"]] },
  { id: "dunedin", name: "Dunedin Highlanders", short: "DUNEDIN", base: "#12385c", accent: "#1f7a4d", trim: "#f4d35e", text: WHITE, edge: "#0c2238", shorts: "#0c2238", pattern: "tartan", emblem: "dunedin", sleeve: [[0.5, "#12385c"], [0.54, "#f4d35e"], [0.72, "#1f7a4d"], [0.76, WHITE], [1, "#12385c"]] },
  { id: "ybor", name: "Ybor City Cigars", short: "YBOR CITY", base: "#f7f0de", accent: "#c8202f", trim: "#17479e", text: "#c8202f", edge: "#f7f0de", shorts: "#3b2416", pattern: "cuban", emblem: "ybor", disc: ["#f7f0de", "#c8202f"], sleeve: [[0.42, "#c8202f"], [0.47, WHITE], [0.58, "#17479e"], [0.69, WHITE], [0.8, "#17479e"], [1, WHITE]] },
  { id: "tampa", name: "Tampa Privateers", short: "TAMPA", base: "#1b1e27", accent: "#c4142c", trim: GOLD, text: GOLD, shorts: "#12141a", pattern: "pirate", emblem: "tampa", sleeve: [[0.5, "#1b1e27"], [0.54, GOLD], [1, "#c4142c"]] },
  { id: "clearwater", name: "Clearwater Dolphins", short: "CLEARWATER", base: "#f3fbfb", accent: "#19b8c4", trim: "#ff8f5a", text: "#0d6f86", shorts: "#0d5a70", pattern: "waves", emblem: "clearwater", sleeve: [[0.5, "#f3fbfb"], [0.56, "#ff8f5a"], [0.74, "#7fdfe0"], [1, "#19b8c4"]] },
  { id: "skyway", name: "Skyway Cycling", short: "SKYWAY", base: "#17408b", accent: "#ffd21f", trim: "#6db4ee", text: "#ffd21f", shorts: "#0d1f47", pattern: "cables", emblem: "skyway", sleeve: [[0.5, "#17408b"], [0.6, "#ffd21f"], [0.7, "#17408b"], [0.8, "#ffd21f"], [1, "#17408b"]] },
  { id: "seminole", name: "Seminole Heights Gators", short: "SEMINOLE HEIGHTS", base: "#1f2a22", accent: "#ff7a1a", trim: "#7bbf4a", text: "#ff7a1a", shorts: "#121814", pattern: "scales", emblem: "seminole", sleeve: [[0.5, "#1f2a22"], [0.6, "#ff7a1a"], [0.66, "#7bbf4a"], [1, "#1f2a22"]] },
];
export const KITS: Kit[] = [
  ...TEAM_KITS,
  { id: "leader", name: "Overall leader (yellow)", base: "#f6cf1f", accent: "#ffffff", text: "#0b2a33", shorts: "#111417", short: "TAMPA BAY" },
  { id: "points", name: "Points leader (green)", base: "#1f9d55", accent: "#ffffff", text: "#ffffff", shorts: "#0f2b1b", short: "SPRINT" },
  { id: "kom", name: "Mountains leader (polka dot)", base: "#ffffff", accent: "#c81d25", text: "#c81d25", shorts: "#1a1a1a", dots: true, short: "KOM" },
];
export const kitById = (id: string) => KITS.find((k) => k.id === id) ?? KITS[0];
