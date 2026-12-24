import { BIKES, type Bike } from "../sim/bikes";
import type { Racer } from "../sim/field";
import { kitById, TEAM_KITS } from "./kits";

/** Who pays for the bus. `colors` are the panel and the lettering. `logo` is a key in `public/logos/index.json`; without a picture for it the name is lettered. */
export interface TitleSponsor { name: string; colors: [string, string]; logo?: string; /** How the logo goes on clothing: the part to use and the color it stands on, `beside` for a drawing that needs its name, `plain` for one that only works in full color, and `back` for the words on the rider's back where the logo is too fine to read from behind. */ cloth?: { back?: string; crop?: [number, number, number, number]; paper?: string; beside?: boolean; plain?: boolean } }
export interface TeamInfo { bike: string; /** Helmet maker: a key of HELMETS in helmets/index.ts. */ helmet: string; sponsor?: TitleSponsor; /** The name after the title sponsor's, in smaller places. */ second?: TitleSponsor }

/**
 * Bikes and title sponsors by team. Five makers build the road bikes in the game, so each one equips two teams.
 * The title sponsor is on the team's bus, truck, jerseys and staff shirts, and the second one is there too, only smaller.
 * None of these companies has anything to do with the game; their logos stay out of the repo, so without them the names are lettered.
 */
export const TEAM_INFO: Record<string, TeamInfo> = {
  stpete: { bike: "Specialized", helmet: "Specialized", sponsor: { name: "Mazzaro's Italian Market", colors: ["#ffffff", "#12502c"], logo: "Mazzaro's Italian Market", cloth: { back: "Mazzaro's" } }, second: { name: "The Chattaway", colors: ["#fff6ef", "#b8384c"], logo: "The Chattaway", cloth: { beside: true } } },
  lakewood: { bike: "Trek", helmet: "Trek", sponsor: { name: "Jabil", colors: ["#0b2238", "#ffffff"], logo: "Jabil" }, second: { name: "Eckerd College", colors: ["#ffffff", "#4b4f54"], logo: "Eckerd College" } },
  gulfport: { bike: "Canyon", helmet: "Ekoi", sponsor: { name: "The Gabber", colors: ["#ffffff", "#111111"], logo: "The Gabber" }, second: { name: "Gulfport Merchants Chamber", colors: ["#ffffff", "#0d5c86"], logo: "Gulfport Merchants Chamber", cloth: { plain: true } } },
  tarpon: { bike: "Scott", helmet: "MET", sponsor: { name: "Hellas", colors: ["#ffffff", "#b3202c"], logo: "Hellas", cloth: { back: "Hellas", crop: [0, 0, 1, 0.79], beside: true } }, second: { name: "Rusty Bellies", colors: ["#ffffff", "#7a2f1c"], logo: "Rusty Bellies" } },
  dunedin: { bike: "Cervélo", helmet: "POC", sponsor: { name: "Achieva", colors: ["#ffffff", "#8a0f3c"], logo: "Achieva", cloth: { crop: [0.03, 0.31, 0.97, 0.66], paper: "#8a0f3c" } }, second: { name: "BayCare", colors: ["#ffffff", "#013b82"], logo: "BayCare" } },
  ybor: { bike: "Trek", helmet: "Kask", sponsor: { name: "La Segunda", colors: ["#fffaf0", "#6d0f2a"], logo: "La Segunda", cloth: { back: "La Segunda" } }, second: { name: "Casa Santo Stefano", colors: ["#fffaf0", "#526558"], logo: "Casa Santo Stefano" } },
  tampa: { bike: "Specialized", helmet: "Specialized", sponsor: { name: "Tampa General", colors: ["#003a70", "#ffffff"], logo: "Tampa General" }, second: { name: "Port Tampa Bay", colors: ["#0b2f4f", "#ffffff"], logo: "Port Tampa Bay" } },
  clearwater: { bike: "Canyon", helmet: "Abus", sponsor: { name: "Clearwater Marine Aquarium", colors: ["#ffffff", "#074760"], logo: "Clearwater Marine Aquarium", cloth: { back: "Clearwater Marine Aquarium" } }, second: { name: "Honeywell Aerospace", colors: ["#ffffff", "#1e1e25"], logo: "Honeywell Aerospace" } },
  skyway: { bike: "Scott", helmet: "Lazer", sponsor: { name: "Tampa Electric", colors: ["#ffffff", "#0b4a8f"], logo: "Tampa Electric" }, second: { name: "Visit St. Pete/Clearwater", colors: ["#ffffff", "#0a7fa5"], logo: "Visit St. Pete/Clearwater" } },
  seminole: { bike: "Cervélo", helmet: "Giro", sponsor: { name: "ZooTampa", colors: ["#ffffff", "#1f5b34"], logo: "ZooTampa", cloth: { crop: [0, 0, 1, 0.8] } }, second: { name: "Front Porch Grille", colors: ["#ffffff", "#2a2a2a"], logo: "Front Porch Grille", cloth: { beside: true } } },
};
/** A long name in two lines of about the same length, for boards without a logo. */
export function lines(name: string): string[] {
  const w = name.toUpperCase().split(" "); if (name.length < 14 || w.length < 2) return [w.join(" ")]; let best = 1; const uneven = (i: number) => Math.abs(w.slice(0, i).join(" ").length - w.slice(i).join(" ").length); for (let i = 2; i < w.length; i++) if (w[i - 1] !== "ST." && uneven(i) < uneven(best)) best = i; return [w.slice(0, best).join(" "), w.slice(best).join(" ")];
}
export const teamInfo = (kit: string): TeamInfo | undefined => TEAM_INFO[kit];

const luma = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); return r * 0.3 + g * 0.6 + b * 0.1; };
/** The team color that stands out most against another one. */
export function contrast(kit: string, on: string) { const k = kitById(kit); return [k.accent, k.text, k.trim ?? k.accent, "#ffffff", "#15171b"].reduce((a, c) => (Math.abs(luma(c) - luma(on)) > Math.abs(luma(a) - luma(on)) + 0.12 ? c : a)); }

const FIRST: Record<Racer["specialty"], Bike["kind"][]> = { sprinter: ["aero", "all-round"], rouleur: ["aero", "all-round"], tt: ["aero", "all-round"], puncheur: ["all-round", "aero"], gc: ["all-round", "climbing", "aero"], climber: ["climbing", "all-round", "aero"] };
const made = new Map<string, Bike>();
/**
 * What a rider's bike looks like: their team's make, in team colors, in the model that suits them. The bike the field was
 * drawn with still sets their speed. The models differ by less than wind tunnels can agree on, and races saved before
 * teams had bikes keep the riders and results they had.
 */
export function teamBike(kit: string, specialty: Racer["specialty"], trial = false): Bike | undefined {
  const brand = TEAM_INFO[kit]?.bike, own = BIKES.filter((b) => b.brand === brand); if (!own.length || !TEAM_KITS.some((k) => k.id === kit)) return;
  // Scott has no time trial bike here, so its riders keep the aero road bike.
  const order: Bike["kind"][] = [...(trial ? (["tt", "aero"] as const) : []), ...FIRST[specialty]], b = own.find((q) => q.kind === order.find((k) => own.some((o) => o.kind === k)))!, id = `${b.id}/${kit}`;
  if (!made.has(id)) { const frame = kitById(kit).base; made.set(id, { ...b, id, shape: b.id, frame, accent: contrast(kit, frame) }); }
  return made.get(id)!;
}
