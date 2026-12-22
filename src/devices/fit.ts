/** Minimal FIT activity writer: enough for Strava and Garmin Connect to accept the ride with all its data. */
export interface Sample { t: number; lat: number; lon: number; alt: number; dist: number; speed: number; power: number; cadence: number | null; hr: number | null }
export interface LapMark { start: number; end: number }

const EPOCH = 631065600;                               // FIT time starts at 1989-12-31T00:00:00Z
const SIZE = { u8: 1, enum: 1, u16: 2, u32: 4, i32: 4, u32z: 4 } as const;
const BASE = { enum: 0x00, u8: 0x02, u16: 0x84, i32: 0x85, u32: 0x86, u32z: 0x8c } as const;
const EMPTY = { enum: 0xff, u8: 0xff, u16: 0xffff, i32: 0x7fffffff, u32: 0xffffffff, u32z: 0 } as const;
type T = keyof typeof SIZE;
type Field = [num: number, type: T];

const CRC = [0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];
export function fitCrc(b: Uint8Array, crc = 0): number {
  for (const x of b) {
    let t = CRC[crc & 15]; crc = ((crc >> 4) & 0xfff) ^ t ^ CRC[x & 15];
    t = CRC[crc & 15]; crc = ((crc >> 4) & 0xfff) ^ t ^ CRC[(x >> 4) & 15];
  }
  return crc;
}

class Writer {
  private buf = new DataView(new ArrayBuffer(1 << 16));
  n = 0;
  put(v: number, t: T) {
    if (this.n + 8 > this.buf.byteLength) { const b = new Uint8Array(this.buf.byteLength * 2); b.set(new Uint8Array(this.buf.buffer)); this.buf = new DataView(b.buffer); }
    if (SIZE[t] === 1) this.buf.setUint8(this.n, v); else if (t === "u16") this.buf.setUint16(this.n, v, true);
    else if (t === "i32") this.buf.setInt32(this.n, v, true); else this.buf.setUint32(this.n, v, true);
    this.n += SIZE[t];
  }
  define(local: number, global: number, fields: Field[]) {
    this.put(0x40 | local, "u8"); this.put(0, "u8"); this.put(0, "u8"); this.put(global, "u16"); this.put(fields.length, "u8");
    for (const [num, t] of fields) { this.put(num, "u8"); this.put(SIZE[t], "u8"); this.put(BASE[t], "u8"); }
    return (...v: (number | null)[]) => {
      this.put(local, "u8");
      fields.forEach(([, t], i) => { const x = v[i]; this.put(x === null || x === undefined || !Number.isFinite(x) ? EMPTY[t] : Math.round(x), t); });
    };
  }
  bytes() { return new Uint8Array(this.buf.buffer, 0, this.n); }
}

const mean = (a: (number | null)[]) => { const v = a.filter((x): x is number => x !== null); return v.length ? v.reduce((p, c) => p + c, 0) / v.length : null; };
const max = (a: (number | null)[]) => { let m: number | null = null; for (const x of a) if (x !== null && (m === null || x > m)) m = x; return m; };

/** `startMs` is the wall-clock start; samples are once a second with `t` in seconds from the start. */
export function encodeFit(samples: Sample[], laps: LapMark[], startMs: number, ascentM: number): Uint8Array {
  if (!samples.length) throw new Error("Nothing was recorded");
  const w = new Writer();
  const T0 = Math.round(startMs / 1000) - EPOCH, at = (t: number) => T0 + Math.round(t), semi = (d: number) => (d * 2 ** 31) / 180;
  const end = samples[samples.length - 1];
  // file_id: activity file from a development-range manufacturer id
  w.define(0, 0, [[0, "enum"], [1, "u16"], [2, "u16"], [3, "u32z"], [4, "u32"]])(4, 255, 1, 1, T0);
  const event = w.define(1, 21, [[253, "u32"], [0, "enum"], [1, "enum"]]);
  event(T0, 0, 0);
  const rec = w.define(2, 20, [[253, "u32"], [0, "i32"], [1, "i32"], [2, "u16"], [3, "u8"], [4, "u8"], [5, "u32"], [6, "u16"], [7, "u16"]]);
  for (const s of samples) rec(at(s.t), semi(s.lat), semi(s.lon), (s.alt + 500) * 5, s.hr, s.cadence, s.dist * 100, s.speed * 1000, s.power);
  event(at(end.t), 0, 4);
  const lap = w.define(3, 19, [[253, "u32"], [2, "u32"], [7, "u32"], [8, "u32"], [9, "u32"], [13, "u16"], [15, "u8"], [16, "u8"], [17, "u8"], [19, "u16"], [20, "u16"], [0, "enum"], [1, "enum"], [25, "enum"]]);
  const marks = laps.filter((l) => l.end - l.start >= 1);
  for (const l of marks) {
    const p = samples.filter((s) => s.t >= l.start && s.t <= l.end);
    if (!p.length) continue;
    const time = l.end - l.start, d = p[p.length - 1].dist - p[0].dist;
    lap(at(l.end), at(l.start), time * 1000, time * 1000, d * 100, (d / time) * 1000, mean(p.map((s) => s.hr)), max(p.map((s) => s.hr)), mean(p.map((s) => s.cadence)), mean(p.map((s) => s.power)), max(p.map((s) => s.power)), 9, 1, 2);
  }
  const total = Math.max(1, end.t), col = <K extends keyof Sample>(k: K) => samples.map((s) => s[k] as number | null);
  // sport 2 = cycling, sub_sport 58 = virtual activity, so Strava files it as a Virtual Ride
  w.define(4, 18, [[253, "u32"], [2, "u32"], [7, "u32"], [8, "u32"], [9, "u32"], [14, "u16"], [15, "u16"], [16, "u8"], [17, "u8"], [18, "u8"], [20, "u16"], [21, "u16"], [22, "u16"], [26, "u16"], [5, "enum"], [6, "enum"], [0, "enum"], [1, "enum"], [28, "enum"]])(
    at(total), T0, total * 1000, total * 1000, end.dist * 100, (end.dist / total) * 1000, max(col("speed"))! * 1000, mean(col("hr")), max(col("hr")), mean(col("cadence")), mean(col("power")), max(col("power")), ascentM, marks.length, 2, 58, 8, 1, 0);
  const local = -new Date(startMs).getTimezoneOffset() * 60;
  w.define(5, 34, [[253, "u32"], [5, "u32"], [0, "u32"], [1, "u16"], [2, "enum"], [3, "enum"], [4, "enum"]])(at(total), at(total) + local, total * 1000, 1, 0, 26, 1);
  const body = w.bytes(), head = new DataView(new ArrayBuffer(14));
  head.setUint8(0, 14); head.setUint8(1, 0x20); head.setUint16(2, 21158, true); head.setUint32(4, body.length, true);
  [0x2e, 0x46, 0x49, 0x54].forEach((c, i) => head.setUint8(8 + i, c));
  head.setUint16(12, fitCrc(new Uint8Array(head.buffer, 0, 12)), true);
  const out = new Uint8Array(14 + body.length + 2);
  out.set(new Uint8Array(head.buffer)); out.set(body, 14);
  new DataView(out.buffer).setUint16(14 + body.length, fitCrc(out.subarray(0, 14 + body.length)), true);
  return out;
}
