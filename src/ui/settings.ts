import { store } from "../account/store";
import { BIKES } from "../sim/bikes";
import type { Plan, Role } from "../sim/field";
import type { Level } from "../sim/levels";
import type { WeatherChoice } from "../sim/weather";
import { TEAM_KITS } from "../world/kits";
import type { Quality } from "../world/world";

/** The person riding. Stored apart from the game's settings. */
export interface Rider { name: string; weightKg: number; heightM: number; ftp: number; /** Beats a minute; 0 when the rider has not said. */ maxHr: number }
export type RaceType = "road" | "crit" | "trial" | "stage";
export interface Settings extends Rider {
  /** Road bike, and the bike for time trials. An empty `ttBike` means the road bike does both. */
  bike: string; ttBike: string; /** Free rides on the time trial bike. */ aeroRide: boolean; fit: "amateur" | "pro"; ttKit: boolean; kit: string; imperial: boolean;
  weather: WeatherChoice; course: string; mode: "free" | "race" | "road"; /** Last kind of race set up. */ type: RaceType; laps: number; /** Length of a criterium; 0 goes by category. */ minutes: number; teams: number; perTeam: number; ability: Level; tactics: Level; role: Role; /** Set from the address bar when testing. */ win: "auto" | Plan; partners: number; partnerWkg: number; windMs: number; windFrom: number; tempC: number;
  quality: Quality; difficulty: number; /** Lighter pedals behind other riders. */ softDraft: boolean; slowCorners: boolean; /** The bike finds its own way; the arrow keys still work. */ autoSteer: boolean; /** Power and heart rate along the bottom of the screen. */ graph: boolean;
}
const RIDER: Rider = { name: "You", weightKg: 75, heightM: 1.78, ftp: 240, maxHr: 0 };
export const DEFAULTS: Settings = { ...RIDER, bike: "tarmac-sl8", ttBike: BIKES.find((b) => b.kind === "tt")!.id, aeroRide: false, fit: "amateur", ttKit: false, kit: "stpete", imperial: true, weather: "live", course: "prologue", mode: "free", type: "road", laps: 1, minutes: 0, teams: 8, perTeam: 5, ability: "cat4", tactics: "cat4", role: "helper", win: "auto", partners: 4, partnerWkg: 2.6, windMs: 2, windFrom: 60, tempC: 24, quality: "high", difficulty: 1, softDraft: false, slowCorners: false, autoSteer: true, graph: true };
const KEY = "totb-settings-2", RIDER_KEY = "totb-rider-1", stored = (k: string) => { try { return JSON.parse(store.get(k) ?? "{}"); } catch { return {}; } };
/** The settings as this tab last read or saved them. */
let last: Partial<Settings> = {};
/** Saved choices win over the private rider.local.json, which wins over the generic defaults. */
export async function loadSettings(): Promise<Settings> {
  let local = {};
  // The private file describes whoever set up the game, so a rider who signs in does not get those numbers.
  if (!store.signedIn) try { const r = await fetch("rider.local.json"); if (r.ok && r.headers.get("content-type")?.includes("json")) local = await r.json(); } catch { /* optional file */ }
  const s: Settings = { ...DEFAULTS, ...local, ...stored(KEY), ...stored(RIDER_KEY), win: "auto" }; last = { ...s }; if (!TEAM_KITS.some((k) => k.id === s.kit)) s.kit = DEFAULTS.kit;
  // One bike used to serve for everything.
  if (BIKES.find((b) => b.id === s.bike)?.kind === "tt") { s.ttBike = s.bike; s.bike = DEFAULTS.bike; }
  s.laps = Math.max(1, Math.min(10, s.laps)); return s;
}
/** Saves one choice made during a ride, leaving out what the ride itself has changed. */
export function remember<K extends keyof Settings>(k: K, v: Settings[K]) { try { store.set(KEY, JSON.stringify({ ...stored(KEY), [k]: v })); } catch { /* storage is full: the choice lasts for this ride */ } }
/** Saves what was changed in this tab. The rest stays as stored, which may be newer: another tab or browser can have changed it. */
export function saveSettings(s: Settings) {
  const now = { ...stored(KEY), ...stored(RIDER_KEY) } as Record<string, unknown>, all = Object.fromEntries((Object.keys(s) as (keyof Settings)[]).map((k) => [k, k in now && s[k] === last[k] ? now[k] : s[k]]));
  const rider = Object.fromEntries((Object.keys(RIDER) as (keyof Rider)[]).map((k) => [k, all[k]])), rest = Object.fromEntries(Object.entries(all).filter(([k]) => !(k in RIDER)));
  store.set(RIDER_KEY, JSON.stringify(rider)); store.set(KEY, JSON.stringify(rest)); last = { ...s };
}
