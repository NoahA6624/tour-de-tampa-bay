/** Fictional race teams and the classification jerseys. There is deliberately no youth jersey. */
export interface Kit { id: string; name: string; base: string; accent: string; text: string; shorts: string; dots?: boolean; short: string }
export const KITS: Kit[] = [
  { id: "team", name: "Team St. Pete", base: "#0a7f8c", accent: "#f4c430", text: "#ffffff", shorts: "#0b1d26", short: "ST. PETE" },
  { id: "leader", name: "Overall leader (yellow)", base: "#f6cf1f", accent: "#ffffff", text: "#0b2a33", shorts: "#111417", short: "TAMPA BAY" },
  { id: "points", name: "Points leader (green)", base: "#1f9d55", accent: "#ffffff", text: "#ffffff", shorts: "#0f2b1b", short: "SPRINT" },
  { id: "kom", name: "Mountains leader (polka dot)", base: "#ffffff", accent: "#c81d25", text: "#c81d25", shorts: "#1a1a1a", dots: true, short: "KOM" },
  { id: "ybor", name: "Ybor City Racing", base: "#a4161a", accent: "#f5e6c8", text: "#f5e6c8", shorts: "#1b0c0d", short: "YBOR" },
  { id: "gulf", name: "Gulfport Velo", base: "#ef6f51", accent: "#143642", text: "#ffffff", shorts: "#143642", short: "GULFPORT" },
  { id: "skyway", name: "Skyway Cycling", base: "#1d3f8a", accent: "#ffd23f", text: "#ffd23f", shorts: "#0d1a38", short: "SKYWAY" },
  { id: "pelican", name: "Pelican Pro", base: "#efe9dc", accent: "#5a7d7c", text: "#24403f", shorts: "#24403f", short: "PELICAN" },
  { id: "dunedin", name: "Dunedin Causeway CC", base: "#2f8f5b", accent: "#ffffff", text: "#ffffff", shorts: "#12301f", short: "DUNEDIN" },
  { id: "seminole", name: "Seminole Heights", base: "#20242b", accent: "#ff7a1a", text: "#ff7a1a", shorts: "#101216", short: "SEMINOLE" },
  { id: "tarpon", name: "Tarpon Sponge Dockers", base: "#7fc4e8", accent: "#12355b", text: "#12355b", shorts: "#12355b", short: "TARPON" },
];
export const kitById = (id: string) => KITS.find((k) => k.id === id) ?? KITS[0];
