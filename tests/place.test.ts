import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { coursesIn } from "../src/courses";
import { Course } from "../src/sim/course";
import { Heights, type Fine } from "../src/world/ground";

/** The place that two courses share in a free ride. Both have to be as clear, and as level, as they are on their own. */
describe("St. Petersburg in one piece", { timeout: 30000 }, () => {
  const json = (f: string) => JSON.parse(readFileSync(`public/courses/${f}.json`, "utf8")), i16 = (f: string) => { const b = readFileSync(`public/courses/st-pete/${f}.bin`); return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  const [first, second] = coursesIn("st-pete"), joined = json("st-pete/joined"), home = new Course(json(`${first}/course`)), guest = new Course(joined.course), alone = new Course(json(`${second}/course`)), hw = home.d.roadHalfWidth;
  const hts = new Heights(i16("terrain"), home, { ...joined.fine, cm: i16("fine") } as Fine), cells = new Map<string, [number, number][]>();
  for (const { d, n } of [home, guest]) for (let i = 0; i < n; i++) { const k = `${Math.floor(d.x[i] / 20)},${Math.floor(d.z[i] / 20)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push([d.x[i], d.z[i]]); }
  const gap = (x: number, z: number) => { let m = 99; const a = Math.floor(x / 20), b = Math.floor(z / 20); for (let u = a - 1; u <= a + 1; u++) for (let v = b - 1; v <= b + 1; v++) for (const [p, q] of cells.get(`${u},${v}`) ?? []) m = Math.min(m, Math.hypot(p - x, q - z)); return m; };

  it("has the waterfront course at its full length, on the other course's road or on its own", () => {
    expect(guest.n).toBe(alone.n); expect(guest.length).toBe(alone.length); let far = 0;
    for (let i = 0; i < guest.n; i++) { if (joined.own.some(([a, b]: number[]) => i >= a && i <= b)) continue; let near = 99, y = 0; for (let j = 0; j < home.n; j++) { const g = Math.hypot(home.d.x[j] - guest.d.x[i], home.d.z[j] - guest.d.z[i]); if (g < near) { near = g; y = home.d.y[j]; } } far = Math.max(far, near, Math.abs(y - guest.d.y[i]) * 5); }
    expect(far).toBeLessThan(1.1);
    let steep = 0; for (let i = 1; i < guest.n; i++) steep = Math.max(steep, Math.abs(guest.d.y[i] - guest.d.y[i - 1]) / Math.max(0.5, Math.hypot(guest.d.x[i] - guest.d.x[i - 1], guest.d.z[i] - guest.d.z[i - 1]))); expect(steep).toBeLessThan(0.08);
  });
  it("has nothing standing in either road", () => {
    const bad: string[] = [], u = home.d.treeUnit;
    for (const f of ["trees", "cover"]) { const t = i16(f); for (let i = 0; i < t.length; i += 4) if (gap(t[i] * u, t[i + 1] * u) < hw + 0.6) bad.push(`${f} ${t[i] * u}, ${t[i + 1] * u}`); }
    for (const b of json("st-pete/buildings") as { p: number[] }[]) for (let i = 0; i < b.p.length; i += 2) if (gap(b.p[i], b.p[i + 1]) < hw - 0.6) bad.push(`building ${b.p[i]}, ${b.p[i + 1]}`);
    const s = json("st-pete/scenery"); for (const k of ["signs", "props"]) for (const q of s[k]) if (gap(q.x, q.z) < hw) bad.push(`${k} ${q.x}, ${q.z}`);
    const w = json("st-pete/water") as { boats: number[][] }; for (const [x, z, len] of w.boats) { if (gap(x, z) < len / 2 + hw) bad.push(`boat ${x}, ${z}`); if (hts.at(x, z) > 0) bad.push(`boat on land ${x}, ${z}`); }
    expect(bad).toEqual([]);
  });
  it("keeps the ground just below both roads, and without a step where the finer ground begins", () => {
    let over = 0, under = 0; for (const { d, n } of [home, guest]) for (let i = 0; i < n; i++) { const g = d.y[i] - hts.at(d.x[i], d.z[i]); if (g < -0.02) over++; if (d === guest.d && g > 0.6) under++; } expect(over).toBe(0); console.log("low ground", under);
    const plain = new Heights(hts.cm, home), [x0, z0, x1, z1] = (hts as unknown as { box: number[] }).box; let step = 0; for (let k = 0; k <= 400; k++) { const x = x0 + ((x1 - x0) * k) / 400, z = z0 + ((z1 - z0) * k) / 400; for (const [a, b] of [[x, z0], [x0, z], [x1, z]]) step = Math.max(step, Math.abs(hts.at(a, b) - plain.at(a, b))); } expect(step).toBeLessThan(0.35);
  });
});
