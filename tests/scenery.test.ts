import { existsSync, readFileSync, readdirSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Course, type CourseData } from "../src/sim/course";
import type { Building } from "../src/world/buildings";
import type { SideRoad } from "../src/world/ground";
import { cutRoads } from "../src/world/road";
import { rectangles } from "../src/world/roofs";
import type { Scenery } from "../src/world/signs";

const ids = readdirSync("public/courses").filter((d) => existsSync(`public/courses/${d}/course.json`)), json = (p: string) => JSON.parse(readFileSync(p, "utf8"));
describe.each(ids)("scenery of %s", (id) => {
  const d = json(`public/courses/${id}/course.json`) as CourseData, sc = json(`public/courses/${id}/scenery.json`) as Scenery, list = json(`public/courses/${id}/buildings.json`) as Building[], course = new Course(d), roads = json(`public/courses/${id}/roads.json`) as SideRoad[];
  const gap = (x: number, z: number) => { let m = 1e9; for (let i = 0; i < d.x.length; i++) m = Math.min(m, Math.hypot(d.x[i] - x, d.z[i] - z)); return m; };
  it("keeps signs and courts off the road", () => {
    for (const s of sc.signs) expect(gap(s.x, s.z), s.t).toBeGreaterThan(d.roadHalfWidth + ((s.k ?? 0) >= 4 ? 1.2 : s.k ? 4 : 0.3));
    for (const g of sc.grounds) for (let i = 0; i < g.p.length; i += 2) expect(gap(g.p[i], g.p[i + 1]), g.t).toBeGreaterThan(d.roadHalfWidth + 3);
    for (const c of sc.canopies) for (let i = 0; i < c.p.length; i += 2) expect(gap(c.p[i], c.p[i + 1])).toBeGreaterThan(d.roadHalfWidth + 2);
    for (const [km] of sc.billboards) expect(km * 1000).toBeLessThan(course.d.length);
  });
  it("keeps fences, cattle and hay off the road", () => {
    for (const f of sc.fences ?? []) for (let i = 0; i < f.p.length; i += 3) expect(gap(f.p[i], f.p[i + 1]), f.k).toBeGreaterThan(d.roadHalfWidth + 3.3);
    for (const [x, z] of [...(sc.cattle ?? []), ...(sc.bales ?? [])]) expect(gap(x, z)).toBeGreaterThan(d.roadHalfWidth + 8);
  }, 30000);
  it("keeps everything from the section files off the road", () => {
    for (const p of sc.props ?? []) { expect(gap(p.x, p.z), p.k).toBeGreaterThan(d.roadHalfWidth + 2.9); expect(Number.isFinite(p.y), p.k).toBe(true); }
    for (const b of list) if (b.e) { expect(Math.hypot(...b.e.d)).toBeCloseTo(1, 1); if (b.e.dl) { expect(b.e.dl).toBeLessThan(33); expect(b.e.dy?.length).toBe(5); } }
  });
  it("leaves no street running through a newer building", () => {
    for (const [road, a, b] of sc.cuts ?? []) { const w = roads[road].w; expect(w, `street ${road}`).toBeLessThan(5); expect(b).toBeGreaterThanOrEqual(a); expect(b * 3).toBeLessThan(roads[road].p.length); }
    const kept = cutRoads(roads, sc.cuts); expect(kept.every((r) => r.p.length >= 6)).toBe(true);
    expect(kept.reduce((n, r) => n + r.p.length / 3, 0)).toBeLessThanOrEqual(roads.reduce((n, r) => n + r.p.length / 3, 0));
  });
  it("marks one-way stretches in order, without overlaps", () => { let end = -1; for (const [a, b, way] of sc.oneWay ?? []) { expect(a).toBeGreaterThanOrEqual(end); expect(b).toBeGreaterThan(a); expect(Math.abs(way)).toBe(1); end = b; } });
  it("puts every mountain prize at the top of a climb", () => { for (const s of d.segments.filter((q) => q.type === "kom")) { const y = (m: number) => course.pose(m).y; expect(y(s.atKm * 1000) - y(s.atKm * 1000 - s.lengthM), s.name).toBeGreaterThan(d.rural ? 20 : 1); } });
  it("names and colors every sign", () => { for (const s of sc.signs) { expect(s.t.length).toBeGreaterThan(1); expect(s.b).toMatch(/^#[0-9a-f]{6}$/i); expect(s.f).toMatch(/^#[0-9a-f]{6}$/i); expect(s.b.toLowerCase()).not.toBe(s.f.toLowerCase()); } });
  it("covers each pitched house with its roof", () => {
    for (const b of list.filter((q) => q.r === "g" || q.r === "h").slice(0, 1500)) {
      const v: THREE.Vector2[] = []; for (let i = 0; i < b.p.length; i += 2) v.push(new THREE.Vector2(b.p[i], b.p[i + 1])); const parts = rectangles(v);
      expect(parts.length).toBeGreaterThan(0); for (const q of parts) { expect(Number.isFinite(q.x + q.z + q.l + q.w)).toBe(true); expect(q.w).toBeGreaterThan(0); }
      const c = v.reduce((a, p) => a.add(p), new THREE.Vector2()).divideScalar(v.length); for (const q of parts) expect(Math.hypot(q.x - c.x, q.z - c.y)).toBeLessThan(140);
    }
  });
  it("plants only kinds that exist", () => { const f = readFileSync(`public/courses/${id}/trees.bin`), t = new Int16Array(f.buffer.slice(f.byteOffset, f.byteOffset + f.length)); for (let i = 3; i < t.length; i += 4) expect(t[i] >= 0 && t[i] < 16).toBe(true); });
});
