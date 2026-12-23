/** Team kits in the colors of local high schools, cut like their football jerseys, and the classification jerseys. There is deliberately no youth jersey. */
export interface Kit {
  id: string; name: string; base: string; accent: string; text: string; shorts: string; short: string; dots?: boolean;
  /** Football styling: a colored shoulder yoke, or plain shoulders. Leaves out the logo and stripes when missing. */
  cut?: "yoke" | "plain"; /** Second stripe color. */ trim?: string;
}
const school = (id: string, name: string, short: string, base: string, accent: string, trim: string, text: string, shorts: string, cut: "yoke" | "plain"): Kit => ({ id, name, short, base, accent, trim, text, shorts, cut });
const GOLD = "#e0a01c", BLACK = "#1d1d1f", WHITE = "#ffffff";
/** The first eight are the schools asked for by name; every race draws eight teams from the whole list. */
export const SCHOOLS: Kit[] = [
  school("stpete", "St. Pete Green Devils", "ST. PETE", "#00824b", WHITE, BLACK, WHITE, "#0d1712", "plain"),
  school("gibbs", "Gibbs Gladiators", "GIBBS", "#034cb2", GOLD, WHITE, GOLD, "#04204a", "plain"),
  school("lakewood", "Lakewood Spartans", "LAKEWOOD", BLACK, "#8b9096", GOLD, GOLD, "#111112", "yoke"),
  school("bocaciega", "Boca Ciega Pirates", "BOCA CIEGA", "#022c66", GOLD, WHITE, WHITE, "#011a3d", "yoke"),
  school("northeast", "Northeast Vikings", "NORTHEAST", "#cc0022", BLACK, WHITE, WHITE, BLACK, "yoke"),
  school("blake", "Blake Yellow Jackets", "BLAKE", BLACK, GOLD, GOLD, GOLD, "#111112", "plain"),
  school("dunedin", "Dunedin Falcons", "DUNEDIN", WHITE, "#cc0022", BLACK, "#cc0022", "#8f0018", "plain"),
  school("tarpon", "Tarpon Springs Spongers", "TARPON SPRINGS", "#8f0018", WHITE, WHITE, WHITE, "#3d000b", "plain"),
  school("hollins", "Hollins Royals", "HOLLINS", "#022c66", WHITE, WHITE, WHITE, "#011a3d", "plain"),
  school("spcatholic", "St. Pete Catholic Barons", "ST. PETE CATHOLIC", BLACK, GOLD, WHITE, WHITE, "#111112", "yoke"),
  school("shorecrest", "Shorecrest Chargers", "SHORECREST", "#005b34", GOLD, WHITE, GOLD, "#02301c", "plain"),
  school("canterbury", "Canterbury Crusaders", "CANTERBURY", WHITE, "#034cb2", GOLD, "#034cb2", "#04204a", "yoke"),
  school("farragut", "Farragut Blue Jackets", "FARRAGUT", "#c9b36a", "#022c66", WHITE, "#022c66", "#011a3d", "yoke"),
  school("keswick", "Keswick Crusaders", "KESWICK", WHITE, "#00824b", "#00824b", "#00824b", "#0d1712", "yoke"),
  school("northside", "Northside Mustangs", "NORTHSIDE", "#1a4a9c", WHITE, WHITE, WHITE, "#0b2350", "yoke"),
  school("pinellaspark", "Pinellas Park Patriots", "PINELLAS PARK", "#cc0022", "#022c66", WHITE, WHITE, "#011a3d", "plain"),
];
export const KITS: Kit[] = [
  ...SCHOOLS,
  { id: "leader", name: "Overall leader (yellow)", base: "#f6cf1f", accent: "#ffffff", text: "#0b2a33", shorts: "#111417", short: "TAMPA BAY" },
  { id: "points", name: "Points leader (green)", base: "#1f9d55", accent: "#ffffff", text: "#ffffff", shorts: "#0f2b1b", short: "SPRINT" },
  { id: "kom", name: "Mountains leader (polka dot)", base: "#ffffff", accent: "#c81d25", text: "#c81d25", shorts: "#1a1a1a", dots: true, short: "KOM" },
];
export const kitById = (id: string) => KITS.find((k) => k.id === id) ?? KITS[0];
