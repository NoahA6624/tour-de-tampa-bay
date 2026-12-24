import { DeviceHub, windCoefficient, type Terrain } from "../src/devices/hub";
import { Decoder, Stream } from "@garmin/fitsdk";
import { describe, expect, it } from "vitest";
import { encodeFit, type Sample } from "../src/devices/fit";
import { crankCadence, FTMS, parseCsc, parseHeartRate, parseIndoorBike, parsePower, WAHOO } from "../src/devices/protocol";
import { powerFor } from "../src/sim/physics";
import { aeroMultiplier, rng } from "../src/sim/profiles";

const dv = (...b: number[]) => new DataView(new Uint8Array(b).buffer);

describe("Bluetooth messages", () => {
  it("reads speed, cadence, power and heart rate from a trainer", () => {
    // flags: cadence + power + heart rate; 35.50 km/h, 90 rpm, 251 W, 148 bpm
    expect(parseIndoorBike(dv(0x44, 0x02, 0xde, 0x0d, 0xb4, 0x00, 0xfb, 0x00, 148))).toEqual({ speedKmh: 35.5, cadence: 90, power: 251, hr: 148 });
  });
  it("skips optional trainer fields it does not use", () => {
    // average speed, cadence, average cadence, distance (3 bytes), resistance, power, average power
    expect(parseIndoorBike(dv(0xfe, 0x00, 0, 0, 1, 1, 0xb4, 0, 2, 2, 3, 3, 3, 4, 4, 0x2c, 0x01, 5, 5))).toMatchObject({ cadence: 90, power: 300 });
  });
  it("leaves speed out when the more-data bit is set", () => { expect(parseIndoorBike(dv(0x41, 0x00, 0xc8, 0x00))).toEqual({ power: 200 }); });
  it("reads 8 and 16 bit heart rate", () => { expect(parseHeartRate(dv(0x10, 155, 1, 2))).toBe(155); expect(parseHeartRate(dv(0x11, 0x9b, 0x00))).toBe(155); });
  it("reads a power meter with crank data behind other fields", () => {
    expect(parsePower(dv(0x25, 0x00, 0x18, 0x01, 100, 9, 9, 0x10, 0x00, 0x00, 0x04))).toEqual({ power: 280, crank: { revs: 16, time: 1024 } });
  });
  it("reads a combined speed and cadence sensor", () => { expect(parseCsc(dv(3, 1, 0, 0, 0, 2, 2, 7, 0, 0, 8)).crank).toEqual({ revs: 7, time: 2048 }); });
  it("turns crank counters into rpm, through a counter wrap", () => {
    expect(crankCadence({ revs: 65535, time: 65024 }, { revs: 1, time: 853 })).toBeCloseTo(90, 0);
    expect(crankCadence({ revs: 5, time: 100 }, { revs: 5, time: 100 })).toBeNull();
    expect(crankCadence(null, { revs: 5, time: 100 })).toBeNull();
  });
  it("encodes FTMS simulation commands", () => {
    expect([...FTMS.simulate(0, 5, 0.004, 0.19)]).toEqual([0x11, 0, 0, 0xf4, 0x01, 40, 19]);
    expect([...FTMS.simulate(-1.5, -2.5, 0.004, 0.19)]).toEqual([0x11, 0x24, 0xfa, 0x06, 0xff, 40, 19]);
  });
  it("encodes Wahoo simulation commands", () => {
    expect([...WAHOO.simMode(83, 0.004, 0.19)]).toEqual([0x43, 0x6c, 0x20, 40, 0, 190, 0]);
    const g = (p: number) => { const b = WAHOO.grade(p); return b[1] | (b[2] << 8); };
    expect(g(0)).toBe(32768); expect(g(10)).toBeGreaterThan(g(0)); expect(g(-100)).toBe(0); expect(g(100)).toBe(65535);
  });
});

describe("FIT file", () => {
  const start = Date.UTC(2026, 11, 22, 22, 0, 0);
  const samples: Sample[] = Array.from({ length: 601 }, (_, t) => ({ t, lat: 27.7737, lon: -82.6316 + t * 1e-5, alt: 1.4, dist: t * 10, speed: 10, power: 200 + (t % 50), cadence: t < 10 ? null : 90, hr: t < 5 ? null : 150 }));
  it("is accepted and read back by Garmin's own decoder", () => {
    const dec = new Decoder(Stream.fromByteArray(encodeFit(samples, [{ start: 0, end: 300 }, { start: 300, end: 600 }], start, 12)));
    expect(dec.isFIT()).toBe(true); expect(dec.checkIntegrity()).toBe(true);
    const { messages: m, errors } = dec.read() as unknown as { messages: Record<string, any[]>; errors: unknown[] };
    expect(errors).toHaveLength(0);
    expect(m.recordMesgs).toHaveLength(601); expect(m.lapMesgs).toHaveLength(2);
    const r = m.recordMesgs[100];
    expect(r.power).toBe(200); expect(r.heartRate).toBe(150); expect(r.cadence).toBe(90); expect(r.distance).toBeCloseTo(1000, 1); expect(r.altitude).toBeCloseTo(1.4, 1);
    expect((r.positionLat * 180) / 2 ** 31).toBeCloseTo(27.7737, 5);
    expect(m.recordMesgs[0].heartRate).toBeUndefined();
    const s = m.sessionMesgs[0];
    expect(s.sport).toBe("cycling"); expect(s.subSport).toBe("virtualActivity"); expect(s.totalDistance).toBeCloseTo(6000, 0); expect(s.totalElapsedTime).toBe(600); expect(s.numLaps).toBe(2); expect(s.totalAscent).toBe(12);
    expect(m.fileIdMesgs[0].type).toBe("activity"); expect(new Date(m.sessionMesgs[0].startTime).getTime()).toBe(start);
    expect(m.activityMesgs[0].numSessions).toBe(1);
  });
  it("refuses to write an empty ride", () => { expect(() => encodeFit([], [], start, 0)).toThrow(); });
});

describe("rider aerodynamics", () => {
  it("varies by a few percent, with only a small edge for specialists", () => {
    const r = rng(1), many = (s: "tt" | "sprinter") => Array.from({ length: 4000 }, () => aeroMultiplier(s, 0, r));
    const avg = (a: number[]) => a.reduce((x, y) => x + y) / a.length, tt = many("tt"), sp = many("sprinter");
    expect(avg(sp) - avg(tt)).toBeGreaterThan(0.015); expect(avg(sp) - avg(tt)).toBeLessThan(0.035);
    const sd = Math.sqrt(avg(tt.map((x) => (x - avg(tt)) ** 2)));
    expect(sd).toBeGreaterThan(0.025); expect(sd).toBeLessThan(0.034);
  });
});

describe("trainer resistance", () => {
  const road: Terrain = { gradePct: 0, headwindMs: 0, cda: 0.3, rho: 1.18, draft: 0, totalKg: 85 };
  const told = (t: Partial<Terrain>, feelDraft = false) => {
    const hub = new DeviceHub(), sent: Terrain[] = [], inside = hub as unknown as { send: (t: Terrain) => Promise<void>; last: { at: number } };
    hub.feelDraft = feelDraft; inside.send = (x) => { sent.push(x); return Promise.resolve(); }; inside.last.at = -1e6; hub.update({ ...road, ...t }); return sent[0];
  };
  /** Watts a trainer asks for at a wheel speed, from the bytes it receives: 0.5 x coefficient x airspeed squared, plus rolling and slope. */
  const watts = (t: Terrain, v: number) => {
    const b = new DataView(FTMS.simulate(t.headwindMs, t.gradePct, 0.004, windCoefficient(t)).buffer), air = v + b.getInt16(1, true) / 1000;
    return (0.5 * (b.getUint8(6) / 100) * air * Math.abs(air) + 85 * 9.81 * (b.getUint8(5) / 10000 + b.getInt16(3, true) / 10000)) * v;
  };
  it("asks for the same power as the road in the game", () => {
    for (const v of [7, 10, 12.5]) for (const gradePct of [0, 4]) for (const headwindMs of [0, 3]) {
      const real = powerFor(v, gradePct / 100, 0.3, 85, 1.18, 0, -headwindMs); expect(Math.abs(watts(told({ gradePct, headwindMs }), v) / real - 1), `${v} m/s, ${gradePct}%, wind ${headwindMs}`).toBeLessThan(0.03);
    }
  });
  it("is never lighter than still air, whatever the wind", () => {
    const calm = watts(told({}), 11); expect(watts(told({ headwindMs: -5 }), 11)).toBe(calm); expect(watts(told({ headwindMs: 3 }), 11)).toBeGreaterThan(calm * 1.3);
  });
  it("eases behind a wheel only when the rider asked for it", () => { expect(told({ draft: 0.3 }).draft).toBe(0); expect(told({ draft: 0.3 }, true).draft).toBe(0.3); });
});
