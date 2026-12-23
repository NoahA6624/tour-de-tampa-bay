import { describe, expect, it, vi } from "vitest";
import { chosen, describe as say, liveWeather, parse, rideEnv, sunAt, WET_GRIP } from "../src/sim/weather";
import { steadySpeed } from "../src/sim/physics";

const reply = (o: object, past = [0, 0, 0, 0]) => ({ current: { interval: 900, temperature_2m: 20, relative_humidity_2m: 80, precipitation: 0, weather_code: 0, cloud_cover: 10, wind_speed_10m: 6, wind_direction_10m: 90, visibility: 16000, ...o }, minutely_15: { precipitation: past } });
const noon = new Date("2026-12-23T17:28:00Z");
describe("weather", () => {
  it("puts the sun where it belongs over St. Pete", () => {
    // Solar noon on the solstice: 90 - 27.77 - 23.43 = 38.8 degrees, due south. In June it is almost overhead.
    const w = sunAt(noon); expect(w.height).toBeCloseTo(38.8, 0); expect(Math.abs(w.from - 180)).toBeLessThan(3);
    expect(sunAt(new Date("2026-06-21T17:32:00Z")).height).toBeGreaterThan(84);
    const rise = sunAt(new Date("2026-12-23T12:17:00Z")); expect(Math.abs(rise.height)).toBeLessThan(1.5); expect(rise.from).toBeGreaterThan(112); expect(rise.from).toBeLessThan(120);
    const eve = sunAt(new Date("2026-12-23T22:39:00Z")); expect(Math.abs(eve.height)).toBeLessThan(1.5); expect(eve.from).toBeGreaterThan(240);
  });
  it("keeps night rides at dusk or dawn light", () => { for (let h = 0; h < 24; h++) { const w = parse(reply({}), new Date(Date.UTC(2026, 11, 23, h))); expect(w.sunHeight).toBeGreaterThanOrEqual(8.9); if (h === 2) expect(w.sunFrom).toBeGreaterThan(220); if (h === 10) expect(w.sunFrom).toBeLessThan(140); } });
  it("reads rain, and roads that are still drying", () => {
    const dry = parse(reply({}), noon), wetNow = parse(reply({ precipitation: 1.5, weather_code: 63, cloud_cover: 60 }), noon), after = parse(reply({}, [0, 0, 0, 3]), noon);
    expect([dry.rain, dry.wet]).toEqual([0, 0]); expect(wetNow.rain).toBeGreaterThan(0.6); expect(wetNow.wet).toBeGreaterThan(0.8); expect(wetNow.clouds).toBeGreaterThanOrEqual(0.75); expect(after.rain).toBe(0); expect(after.wet).toBeGreaterThan(0.5); expect(say(after, true)).toContain("damp");
    // A shower that ended half an hour ago still counts, then fades without jumping.
    const ago = (n: number) => parse(reply({}, [2, ...Array<number>(n).fill(0)]), noon).wet; expect(ago(2)).toBeGreaterThan(0.6); for (let n = 1; n < 12; n++) { expect(ago(n)).toBeLessThan(ago(n - 1)); expect(ago(n - 1) - ago(n)).toBeLessThan(0.2); } expect(ago(12)).toBeLessThan(0.15);
  });
  it("turns it into wind, air and grip for the ride", () => {
    const e = rideEnv(parse(reply({ precipitation: 3, weather_code: 65 }), noon)); expect(e.windX).toBeLessThan(-2.5); expect(Math.abs(e.windZ)).toBeLessThan(1e-9);   // from the east, so blowing west
    expect(e.grip).toBeCloseTo(WET_GRIP, 1); const pick = rideEnv(chosen("clear", 24, 3, 0)); expect(pick.windZ).toBeCloseTo(3, 6); expect(pick.grip).toBe(1);
    expect(steadySpeed(250, 0, 0.32, 83, e.rho, 0, -3)).toBeLessThan(steadySpeed(250, 0, 0.32, 83, e.rho));
  });
  it("starts the ride in the weather the setup page showed", async () => {
    const ask = vi.fn(async () => new Response(JSON.stringify(reply({ precipitation: 1.5, weather_code: 63 })))); vi.stubGlobal("fetch", ask);
    const shown = await liveWeather(noon); vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    expect(await liveWeather(new Date(noon.getTime() + 5 * 60e3))).toBe(shown); await expect(liveWeather(new Date(noon.getTime() + 15 * 60e3))).rejects.toThrow("offline"); vi.unstubAllGlobals();
  });
  it("refuses a reply with holes in it", () => { expect(() => parse(reply({ wind_speed_10m: null }) as never, noon)).toThrow(); });
});
