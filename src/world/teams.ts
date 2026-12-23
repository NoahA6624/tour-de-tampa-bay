import { BIKES, type Bike } from "../sim/bikes";
import type { Racer } from "../sim/field";
import { kitById, TEAM_KITS } from "./kits";

/** Who pays for the bus. `colors` are the panel and the lettering. `logo` is a key in `public/logos/index.json`; without a picture for it the name is lettered. */
export interface TitleSponsor { name: string; colors: [string, string]; logo?: string }
export interface TeamInfo { bike: string; sponsor?: TitleSponsor }

/**
 * Bikes and title sponsors by team. Five makers build the road bikes in the game, so each one equips two teams.
 * To sign a sponsor, add for example `sponsor: { name: "Bayside Coffee", colors: ["#2a1a14", "#ffffff"], logo: "Bayside Coffee" }`.
 * It then appears on the team's bus, truck, jerseys and staff shirts.
 */
export const TEAM_INFO: Record<string, TeamInfo> = {
  stpete: { bike: "Specialized" },
  lakewood: { bike: "Trek" },
  gulfport: { bike: "Canyon" },
  tarpon: { bike: "Scott" },
  dunedin: { bike: "Cervélo" },
  ybor: { bike: "Trek" },
  tampa: { bike: "Specialized" },
  clearwater: { bike: "Canyon" },
  skyway: { bike: "Scott" },
  seminole: { bike: "Cervélo" },
};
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
