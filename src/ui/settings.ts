import type { Plan, Role } from "../sim/field";
import type { Level } from "../sim/levels";
import { KITS } from "../world/kits";
import type { WeatherChoice } from "../sim/weather";
import type { Quality } from "../world/world";
export interface Settings {
  name: string; weightKg: number; heightM: number; ftp: number; bike: string; fit: "amateur" | "pro"; ttKit: boolean; kit: string; imperial: boolean;
  weather: WeatherChoice; course: string; mode: "free" | "race" | "road"; laps: number; /** Length of a criterium; 0 goes by category. */ minutes: number; ability: Level; tactics: Level; role: Role; win: "auto" | Plan; partners: number; partnerWkg: number; windMs: number; windFrom: number; tempC: number;
  quality: Quality; difficulty: number; feelDraft: boolean; cornerBraking: boolean;
}
export const DEFAULTS: Settings = { name: "You", weightKg: 75, heightM: 1.78, ftp: 240, bike: "tarmac-sl8", fit: "amateur", ttKit: false, kit: "stpete", imperial: true, weather: "live", course: "prologue", mode: "free", laps: 1, minutes: 0, ability: "cat4", tactics: "cat4", role: "helper", win: "auto", partners: 4, partnerWkg: 2.6, windMs: 2, windFrom: 60, tempC: 24, quality: "high", difficulty: 1, feelDraft: true, cornerBraking: true };
const KEY = "totb-settings-2";
/** Saved choices win over the private rider.local.json, which wins over the generic defaults. */
export async function loadSettings(): Promise<Settings> {
  let local = {}, saved = {};
  try { const r = await fetch("rider.local.json"); if (r.ok && r.headers.get("content-type")?.includes("json")) local = await r.json(); } catch { /* optional file */ }
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { /* start fresh */ }
  const s = { ...DEFAULTS, ...local, ...saved }; if (!KITS.some((k) => k.id === s.kit)) s.kit = DEFAULTS.kit; return s;
}
export const saveSettings = (s: Settings) => localStorage.setItem(KEY, JSON.stringify(s));
