import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CourseData } from "../src/sim/course";
import type { SideRoad } from "../src/world/ground";
import { BACK, KINDS } from "../src/world/trees";

/** Crown radius in metres of the kinds of one size; undergrowth counts as none. */
const R: Record<number, number> = { 1: 2.4, 2: 1.6, 3: 3.2, 4: 3.6, 5: 3, 8: 2.5, 9: 1.7, 10: 0, 11: 1.5, 13: 0, 14: 2.8 };
/** The woods that tools/tree_cover.py adds from the infrared photo. */
const ids = readdirSync("public/courses").filter((d) => existsSync(`public/courses/${d}/course.json`));
describe.each(ids)("woods of %s", { timeout: 30000 }, (id) => {
  const dir = `public/courses/${id}/`, json = (f: string) => JSON.parse(readFileSync(dir + f, "utf8")), d = json("course.json") as CourseData, hw = d.roadHalfWidth;
  const read = (f: string) => { const b = readFileSync(dir + f), t = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); return Array.from({ length: t.length / 4 }, (_, i) => ({ x: t[i * 4] * d.treeUnit, z: t[i * 4 + 1] * d.treeUnit, size: t[i * 4 + 2] / 10, k: t[i * 4 + 3] })); };
  const added = read("cover.bin"), all = [...read("trees.bin"), ...added];
  /** Shortest distance to a set of points, for distances up to `reach`. */
  const finder = (pts: [number, number][], reach: number) => {
    const cells = new Map<string, [number, number][]>(); for (const p of pts) { const k = `${Math.floor(p[0] / reach)},${Math.floor(p[1] / reach)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(p); }
    return (x: number, z: number) => { let m = reach; const a = Math.floor(x / reach), b = Math.floor(z / reach); for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) for (const p of cells.get(`${i},${j}`) ?? []) m = Math.min(m, Math.hypot(p[0] - x, p[1] - z)); return m; };
  };
  const road = finder(d.x.map((x, i) => [x, d.z[i]] as [number, number]), 60);

  it("keeps clear of the course, its verge and the finish", () => {
    const end = finder(d.x.map((x, i) => [x, d.z[i]] as [number, number]).filter((_, i) => Math.min(i, d.x.length - i) * d.step < 100), 60);
    for (const t of added) { expect(t.size).toBeGreaterThan(1); expect(t.k % BACK).toBeLessThan(KINDS); expect(road(t.x, t.z)).toBeGreaterThan(hw + 5.4); expect(end(t.x, t.z)).toBeGreaterThan(hw + 10.4); }
  });
  it("puts clumps only where nobody rides past", () => { for (const t of added) if (t.k >= 16 && t.k < BACK) expect(road(t.x, t.z)).toBeGreaterThan(49.9); });
  it("keeps clear of side streets", () => {
    const bad: string[] = [], cells = new Map<string, { x: number; z: number }[]>(); for (const t of added) { const k = `${Math.floor(t.x / 20)},${Math.floor(t.z / 20)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(t); }
    for (const r of json("roads.json") as SideRoad[]) for (let i = 3; i < r.p.length; i += 3) { const n = Math.ceil(Math.hypot(r.p[i] - r.p[i - 3], r.p[i + 1] - r.p[i - 2]) / 2) || 1; for (let k = 0; k <= n; k++) { const x = r.p[i - 3] + ((r.p[i] - r.p[i - 3]) * k) / n, z = r.p[i - 2] + ((r.p[i + 1] - r.p[i - 2]) * k) / n, a = Math.floor(x / 20), b = Math.floor(z / 20); for (let u = a - 1; u <= a + 1; u++) for (let v = b - 1; v <= b + 1; v++) for (const t of cells.get(`${u},${v}`) ?? []) if (Math.hypot(t.x - x, t.z - z) < r.w / 2 + 1.7) bad.push(`${t.x},${t.z}`); } }
    expect(bad).toEqual([]);
  });
  it("keeps trunks off paving and crowns out of houses, and clumps out of side streets too", () => {
    type P = { x: number; z: number }; const crown = (t: { size: number; k: number }) => { const k = t.k % BACK; return R[k] ?? t.size * (k === 7 ? 0.85 : 1); };
    const cells = new Map<string, typeof added>(); for (const t of added) { const k = `${Math.floor(t.x / 20)},${Math.floor(t.z / 20)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(t); }
    const reach = (p: P, a: P, b: P) => { const u = b.x - a.x, w = b.z - a.z, l = u * u + w * w || 1e-9, s = Math.max(0, Math.min(1, ((p.x - a.x) * u + (p.z - a.z) * w) / l)); return Math.hypot(p.x - a.x - u * s, p.z - a.z - w * s); };
    /** Every added tree near a shape, with its distance to it; 0 inside a closed one. */
    const near = (p: P[], closed: boolean, half: number, see: (t: (typeof added)[0], away: number) => void) => {
      const x0 = Math.min(...p.map((q) => q.x)) - 15, x1 = Math.max(...p.map((q) => q.x)) + 15, z0 = Math.min(...p.map((q) => q.z)) - 15, z1 = Math.max(...p.map((q) => q.z)) + 15;
      for (let a = Math.floor(x0 / 20); a <= Math.floor(x1 / 20); a++) for (let b = Math.floor(z0 / 20); b <= Math.floor(z1 / 20); b++) for (const t of cells.get(`${a},${b}`) ?? []) {
        let m = 99, inside = false; for (let i = closed ? 0 : 1; i < p.length; i++) { const q = p[(i || p.length) - 1], r = p[i]; m = Math.min(m, reach(t, q, r)); if (closed && q.z > t.z !== r.z > t.z && t.x < ((r.x - q.x) * (t.z - q.z)) / (r.z - q.z) + q.x) inside = !inside; }
        see(t, inside ? 0 : Math.max(0, m - half));
      }
    };
    const pairs = (p: number[], n: number) => Array.from({ length: p.length / n }, (_, i) => ({ x: p[i * n], z: p[i * n + 1] })), bad: string[] = [], note = (what: string, t: P) => bad.push(`${what} at ${t.x.toFixed(0)}, ${t.z.toFixed(0)}`), clump = (t: { k: number }) => t.k >= 16 && t.k < BACK;
    for (const b of json("buildings.json") as { p: number[] }[]) near(pairs(b.p, 2), true, 0, (t, m) => { if (m < (clump(t) ? crown(t) - 3 : crown(t) * 0.5 - 0.3)) note("house", t); });
    for (const r of json("roads.json") as SideRoad[]) near(pairs(r.p, 3), false, r.w / 2, (t, m) => { if (clump(t) && m < crown(t) - 3) note("street", t); });
    for (const g of json("scenery.json").grounds as { t: string; p: number[]; c?: string }[]) { const [r, v, b] = [0, 2, 4].map((i) => parseInt((g.c ?? "").slice(i, i + 2), 16)); if (g.t === "plain" && Math.min(v - r, v - b) > 4) continue; near(pairs(g.p, 2), true, 0, (t, m) => { if (m === 0) note(g.t, t); }); }
    expect(bad).toEqual([]);
  });
  it("keeps out of open water", () => {
    const [w, h] = d.terrain, b = readFileSync(dir + "terrain.bin"), g = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), [sx, sz] = d.size;
    const at = (x: number, z: number) => { const u = Math.max(0, Math.min(w - 1.001, ((x + sx / 2) / sx) * (w - 1))), v = Math.max(0, Math.min(h - 1.001, ((z + sz / 2) / sz) * (h - 1))), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j; return ((g[j * w + i] * (1 - s) + g[j * w + i + 1] * s) * (1 - t) + (g[j * w + w + i] * (1 - s) + g[j * w + w + i + 1] * s) * t) / 100; };
    expect(added.filter((t) => at(t.x, t.z) < 0.05)).toEqual([]);
  });
  it("covers about as much ground as the real trees do", () => {
    // Real cover within 150 m of the road, measured by `python tools/tree_cover.py report <course>`.
    const measured = json("cover.json") as { real: number; after: number }, away = finder(d.x.map((x, i) => [x, d.z[i]] as [number, number]), 150), C = 4, on = new Set<string>();
    for (const t of all) { const k = t.k % BACK, r = R[k] ?? t.size * (k === 7 ? 0.85 : 1); if (r) for (let x = Math.ceil((t.x - r) / C); x * C <= t.x + r; x++) for (let z = Math.ceil((t.z - r) / C); z * C <= t.z + r; z++) if (Math.hypot(x * C - t.x, z * C - t.z) <= r) on.add(`${x},${z}`); }
    let ground = 0, shade = 0; const [sx, sz] = d.size; for (let x = Math.ceil(-sx / 2 / C); x * C < sx / 2; x++) for (let z = Math.ceil(-sz / 2 / C); z * C < sz / 2; z++) { const a = away(x * C, z * C); if (a < 150 && a > hw) { ground++; if (on.has(`${x},${z}`)) shade++; } }
    console.info(`${id}: trees over ${((shade / ground) * 100).toFixed(1)} % of the ground, really ${(measured.real * 100).toFixed(1)} %`);
    expect(Math.abs(shade / ground - measured.after)).toBeLessThan(0.015); expect(Math.abs(measured.after - measured.real)).toBeLessThan(0.05);
  });
});
