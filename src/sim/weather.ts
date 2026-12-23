import { airDensity, type Env } from "./physics";

/** Downtown St. Petersburg. */
const PLACE = { lat: 27.77, lon: -82.64 };
const URL_ = `https://api.open-meteo.com/v1/forecast?latitude=${PLACE.lat}&longitude=${PLACE.lon}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,visibility&minutely_15=precipitation&past_minutely_15=12&forecast_minutely_15=1&wind_speed_unit=ms&timezone=GMT`;

export type WeatherChoice = "live" | "clear" | "cloudy" | "rain" | "storm";
export const WEATHER_NAME: Record<WeatherChoice, string> = { live: "Live from St. Pete", clear: "Clear", cloudy: "Cloudy", rain: "Rain", storm: "Storm" };

export interface Weather {
  tempC: number; humidity: number;
  /** Share of the sky covered, 0-1. */ clouds: number;
  /** 0 = dry, 1 = a downpour. */ rain: number;
  /** Water on the road, 0-1. It outlasts the rain. */ wet: number;
  /** Wind at 10 m, and the compass direction it comes from. */ windMs: number; windFrom: number;
  visibilityM: number;
  /** Where the sun is, in degrees: height above the horizon, and compass direction. */ sunHeight: number; sunFrom: number;
  words: string;
}

/** Forecasts give wind at 10 m. Among houses and trees, about half of it is left at a rider's height (log profile, z0 ≈ 0.1-0.3 m). */
const AT_RIDER = 0.5;
/** Share of dry grip a rider is willing to use on a fully wet road. A judgement: published tyre tests lose 10-30%, and riders leave extra margin. */
export const WET_GRIP = 0.7;
/** The sun never sinks below this, so evening rides stay bright enough to see. */
const LOWEST_SUN = 9;

const D = Math.PI / 180, clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Height and compass direction of the sun, to about half a degree (NOAA's short formula). */
export function sunAt(date: Date, lat = PLACE.lat, lon = PLACE.lon): { height: number; from: number } {
  const n = date.getTime() / 864e5 + 2440587.5 - 2451545, L = 280.46 + 0.9856474 * n, g = (357.528 + 0.9856003 * n) * D, l = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D, e = 23.439 * D;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l)), hour = ((280.46062 + 360.98564737 * n + lon) * D - ra), p = lat * D;
  const height = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(hour)), from = Math.atan2(-Math.sin(hour), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(hour));
  return { height: height / D, from: (from / D + 360) % 360 };
}
/** After dark the light stays where the sun set, or where it is about to rise. */
function daylight(now: Date) {
  const s = sunAt(now); if (s.height >= LOWEST_SUN) return s;
  const dir = s.from > 180 ? -1 : 1; for (let m = 0; m <= 900; m += 5) { const q = sunAt(new Date(now.getTime() + dir * m * 6e4)); if (q.height >= LOWEST_SUN) return { height: LOWEST_SUN, from: q.from }; }
  return { height: LOWEST_SUN, from: 118 };
}

const words = (code: number, clouds: number): string =>
  code >= 95 ? "thunderstorms" : code >= 80 ? "showers" : code >= 65 ? "heavy rain" : code >= 61 ? "rain" : code >= 51 ? "drizzle" : code >= 45 ? "fog" : clouds > 0.85 ? "overcast" : clouds > 0.5 ? "mostly cloudy" : clouds > 0.2 ? "partly cloudy" : "clear";

interface Reply { current: { interval: number; temperature_2m: number; relative_humidity_2m: number; precipitation: number; weather_code: number; cloud_cover: number; wind_speed_10m: number; wind_direction_10m: number; visibility?: number }; minutely_15?: { precipitation: (number | null)[] } }

/** Water left on the road by the last three hours of rain, given in quarters of an hour, oldest first. 0.6 mm soaks it; it then dries by half in about an hour (estimates). */
const leftOver = (mm: (number | null)[]) => mm.slice(-13).reduce<number>((wet, v) => Math.min(1, wet * 0.84 + (v ?? 0) / 0.6), 0);

export function parse(r: Reply, now: Date): Weather {
  const c = r.current; if (![c?.temperature_2m, c?.wind_speed_10m, c?.wind_direction_10m, c?.cloud_cover].every(Number.isFinite)) throw new Error("The weather reply is incomplete");
  const mmh = (c.precipitation || 0) * (3600 / (c.interval || 900)), wetCode = (c.weather_code >= 51 && c.weather_code <= 67) || c.weather_code >= 80, rain = clamp(Math.sqrt(mmh / 10), wetCode ? 0.15 : 0, 1);
  const left = leftOver(r.minutely_15?.precipitation ?? []), sun = daylight(now), clouds = clamp(c.cloud_cover / 100, 0, 1);
  return { tempC: c.temperature_2m, humidity: clamp((c.relative_humidity_2m ?? 65) / 100, 0, 1), clouds: rain ? Math.max(0.75, clouds) : clouds, rain, wet: Math.max(left, rain && Math.min(1, 0.5 + rain * 0.6)), windMs: c.wind_speed_10m, windFrom: c.wind_direction_10m, visibilityM: c.visibility ?? 20000, sunHeight: sun.height, sunFrom: sun.from, words: words(c.weather_code, clouds) };
}

let last: { at: number; w: Weather } | null = null;
/** Asks again only when the last answer is over ten minutes old, so a ride starts in the weather the setup page showed. */
export async function liveWeather(now = new Date()): Promise<Weather> {
  if (last && now.getTime() - last.at < 10 * 60e3) return last.w;
  const r = await fetch(URL_, { signal: AbortSignal.timeout(6000) }); if (!r.ok) throw new Error(`Weather service: ${r.status}`); last = { at: now.getTime(), w: parse(await r.json() as Reply, now) }; return last.w;
}

/** Weather you pick yourself. Wind comes from the setup page, temperature from the saved settings. */
export function chosen(kind: Exclude<WeatherChoice, "live">, tempC: number, windMs: number, windFrom: number): Weather {
  const k = { clear: { clouds: 0.3, rain: 0, wet: 0, visibilityM: 22000 }, cloudy: { clouds: 0.9, rain: 0, wet: 0, visibilityM: 16000 }, rain: { clouds: 0.95, rain: 0.45, wet: 0.8, visibilityM: 6000 }, storm: { clouds: 1, rain: 1, wet: 1, visibilityM: 2500 } }[kind];
  return { tempC, humidity: k.rain ? 0.9 : 0.65, ...k, windMs: windMs / AT_RIDER, windFrom, sunHeight: 40, sunFrom: 118, words: WEATHER_NAME[kind].toLowerCase() };
}

export function rideEnv(w: Weather): Env {
  const a = w.windFrom * D, v = w.windMs * AT_RIDER;
  return { rho: airDensity(w.tempC, w.humidity), windX: -Math.sin(a) * v, windZ: Math.cos(a) * v, grip: Math.round((1 - (1 - WET_GRIP) * w.wet) * 100) / 100 };
}

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
export function describe(w: Weather, imperial: boolean): string {
  const v = w.windMs * (imperial ? 2.23694 : 3.6), t = imperial ? `${Math.round(w.tempC * 1.8 + 32)}°F` : `${Math.round(w.tempC)}°C`;
  return `${t}, ${w.words}, ${v < 1.5 ? "calm" : `wind ${Math.round(v)} ${imperial ? "mph" : "km/h"} from the ${COMPASS[Math.round(w.windFrom / 45) % 8]}`}${w.wet > 0.1 && !w.rain ? ", roads still damp" : ""}`;
}
