/** Byte-level encoding for the Bluetooth services. No browser APIs here, so everything can be unit tested. */

export interface TrainerSample { speedKmh?: number; cadence?: number; power?: number; hr?: number }

/** FTMS Indoor Bike Data (0x2AD2). Field order and presence follow the flags word. */
export function parseIndoorBike(d: DataView): TrainerSample {
  const f = d.getUint16(0, true);
  const out: TrainerSample = {};
  let o = 2;
  if (!(f & 0x0001)) { out.speedKmh = d.getUint16(o, true) / 100; o += 2; }   // bit 0 is "more data": speed present when 0
  if (f & 0x0002) o += 2;                                                       // average speed
  if (f & 0x0004) { out.cadence = d.getUint16(o, true) / 2; o += 2; }
  if (f & 0x0008) o += 2;                                                       // average cadence
  if (f & 0x0010) o += 3;                                                       // total distance
  if (f & 0x0020) o += 2;                                                       // resistance level
  if (f & 0x0040) { out.power = d.getInt16(o, true); o += 2; }
  if (f & 0x0080) o += 2;                                                       // average power
  if (f & 0x0100) o += 5;                                                       // energy
  if (f & 0x0200) { const hr = d.getUint8(o); if (hr) out.hr = hr; o += 1; }
  return out;
}

export function parseHeartRate(d: DataView): number {
  return d.getUint8(0) & 1 ? d.getUint16(1, true) : d.getUint8(1);
}

export interface CrankState { revs: number; time: number }
/** Cadence from two crank readings (time in 1/1024 s, both counters wrap at 65536). Null when nothing new turned. */
export function crankCadence(prev: CrankState | null, now: CrankState): number | null {
  if (!prev) return null;
  const revs = (now.revs - prev.revs + 65536) % 65536, t = (now.time - prev.time + 65536) % 65536;
  if (!t || !revs || revs > 20) return null;
  const rpm = (revs * 1024 * 60) / t;
  return rpm < 230 ? rpm : null;
}

/** Cycling Power Measurement (0x2A63). */
export function parsePower(d: DataView): { power: number; crank?: CrankState } {
  const f = d.getUint16(0, true);
  let o = 4;
  if (f & 0x01) o += 1;            // pedal balance
  if (f & 0x04) o += 2;            // accumulated torque
  if (f & 0x10) o += 6;            // wheel revolutions
  const power = d.getInt16(2, true);
  return f & 0x20 ? { power, crank: { revs: d.getUint16(o, true), time: d.getUint16(o + 2, true) } } : { power };
}

/** Cycling Speed and Cadence Measurement (0x2A5B). */
export function parseCsc(d: DataView): { crank?: CrankState } {
  const f = d.getUint8(0), o = f & 1 ? 7 : 1;
  return f & 2 ? { crank: { revs: d.getUint16(o, true), time: d.getUint16(o + 2, true) } } : {};
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const FTMS = {
  requestControl: () => new Uint8Array([0x00]),
  start: () => new Uint8Array([0x07]),
  /** Simulation: wind (m/s, + is a headwind), grade (%), rolling resistance and wind resistance (kg/m). */
  simulate(windMs: number, gradePct: number, crr: number, cw: number) {
    const b = new DataView(new ArrayBuffer(7));
    b.setUint8(0, 0x11);
    b.setInt16(1, Math.round(clamp(windMs, -32, 32) * 1000), true);
    b.setInt16(3, Math.round(clamp(gradePct, -40, 40) * 100), true);
    b.setUint8(5, Math.round(clamp(crr, 0, 0.025) * 10000));
    b.setUint8(6, Math.round(clamp(cw, 0, 2.5) * 100));
    return new Uint8Array(b.buffer);
  },
};

/** Wahoo's own control point, used by KICKRs whose firmware predates FTMS. */
export const WAHOO = {
  service: 0x1818,
  control: "a026e005-0a7d-4ab3-97fa-f1500f9feb8b",
  unlock: () => new Uint8Array([0x20, 0xee, 0xfc]),
  simMode(totalKg: number, crr: number, cw: number) {
    const b = new DataView(new ArrayBuffer(7));
    b.setUint8(0, 0x43);
    b.setUint16(1, Math.round(clamp(totalKg, 0, 655) * 100), true);
    b.setUint16(3, Math.round(clamp(crr, 0, 0.1) * 10000), true);
    b.setUint16(5, Math.round(clamp(cw, 0, 4) * 1000), true);
    return new Uint8Array(b.buffer);
  },
  grade(pct: number) {
    const b = new DataView(new ArrayBuffer(3));
    b.setUint8(0, 0x46);
    b.setUint16(1, Math.min(65535, Math.round(((clamp(pct, -100, 100) / 100 + 1) * 65535) / 2)), true);
    return new Uint8Array(b.buffer);
  },
  windResistance(cw: number) {
    const b = new DataView(new ArrayBuffer(3));
    b.setUint8(0, 0x45);
    b.setUint16(1, Math.round(clamp(cw, 0, 4) * 1000), true);
    return new Uint8Array(b.buffer);
  },
};
