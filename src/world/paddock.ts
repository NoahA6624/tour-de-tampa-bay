import type { Course } from "../sim/course";
import type { Building } from "./buildings";
import type { SideRoad } from "./ground";
import type { Scenery } from "./signs";

/** Sizes in metres: a coach, a box truck behind it, and the room its riders and staff need beside them. */
export const BUS = { long: 12.2, wide: 2.55 }, TRUCK = { long: 7.2, wide: 2.4 }, APRON = 4.7;
const GAP = 0.9, SPACE = 1.4;
/**
 * One team's place. (x, z) is the middle of the wall of the bus that faces its riders, (ux, uz) runs along the bus to its
 * nose, and (nx, nz) points from the bus out over the riders.
 */
export interface Bay { x: number; z: number; ux: number; uz: number; nx: number; nz: number; /** Middle of the same wall of the truck, if there is room for one. */ truck: [number, number] | null }

/**
 * Where teams park, as rows measured from the start line: the back of the first bus, the back of the last one, with the
 * riders to the right of that direction. Picked from the map for each course: side streets and a parking lot that are
 * closed for the race, and a clearing in the country.
 */
const ROWS: Record<string, [number, number, number, number][]> = {
  prologue: [[-100, 9.4, -17, 9.4], [-19, 24.3, -102, 24.3]],
  "north-loop": [[-90, -62, 1, -62], [2, -47, -92, -47]],
  "tampa-crit": [[-78, -143.4, 3, -143.4], [3, -128.5, -78, -128.5], [-160, -143.4, -80, -143.4]],
  "pinellas-park": [[32, -14, 104, -14], [104, 9, 32, 9], [146, 9, 116, 9]],
  brooksville: [[-62, -21.2, -26, -21.2], [-23, -7, -50, -7], [-140, -22.4, -77, -22.4], [-80, -7.5, -140, -7.5], [-200, -128.6, -14, -128.6]],
};

export interface Site { course: Course; buildings: Pick<Building, "p">[]; roads: SideRoad[]; trees: Int16Array; scenery: Pick<Scenery, "grounds" | "signs" | "props" | "fences" | "canopies">; height(x: number, z: number): number }
type P = [number, number];
const inside = (p: number[], x: number, z: number, n = 2) => { let on = false; for (let i = 0, j = p.length - n; i < p.length; j = i, i += n) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) on = !on; return on; };

/** Answers whether a rectangle is clear of the course, buildings, trees, water and everything else that stands there. */
export function clearance(site: Site, reach = 420) {
  const { course, scenery: sc } = site, { d } = course, X = d.x[0], Z = d.z[0], near = (x: number, z: number) => Math.hypot(x - X, z - Z) < reach, road: P[] = [], posts: [number, number, number][] = [], walls: number[][] = [];
  d.x.forEach((x, i) => { if (near(x, d.z[i])) road.push([x, d.z[i]]); });
  for (let i = 0; i < site.trees.length; i += 4) { const x = site.trees[i] * d.treeUnit, z = site.trees[i + 1] * d.treeUnit; if (near(x, z)) posts.push([x, z, 0.9]); }
  for (const q of [...sc.signs, ...(sc.props ?? [])]) if (near(q.x, q.z)) posts.push([q.x, q.z, 0.6 + ("s" in q ? q.s ?? 0 : 0) * 0.4]);
  for (const f of sc.fences ?? []) for (let i = 0; i < f.p.length; i += 3) if (near(f.p[i], f.p[i + 1])) posts.push([f.p[i], f.p[i + 1], 0.8]);
  for (const b of [...site.buildings, ...sc.canopies]) if (near(b.p[0], b.p[1])) walls.push(b.p);
  for (const g of sc.grounds) if (g.t !== "plain" && g.t !== "lot" && near(g.p[0], g.p[1])) walls.push(g.p);
  /** (x, z) is the middle of one long side; the rectangle runs `l` along u and `w` along n. */
  return (x: number, z: number, ux: number, uz: number, nx: number, nz: number, l: number, w: number, room = 0) => {
    const local = (px: number, pz: number): P => [(px - x) * ux + (pz - z) * uz, (px - x) * nx + (pz - z) * nz], away = (px: number, pz: number) => { const [a, b] = local(px, pz); return Math.hypot(Math.max(0, Math.abs(a) - l / 2), Math.max(0, -b, b - w)); };
    // The pavement, barriers and crowd beside the course take about five metres.
    for (const [px, pz] of road) if (away(px, pz) < d.roadHalfWidth + 5) return false;
    for (const [px, pz, r] of posts) if (away(px, pz) < r + room) return false;
    for (let a = -l / 2; a <= l / 2 + 0.01; a += l / Math.ceil(l)) for (let b = 0; b <= w + 0.01; b += w / Math.ceil(w)) { const px = x + ux * a + nx * b, pz = z + uz * a + nz * b; if (site.height(px, pz) < 0.4) return false; for (const p of walls) if (inside(p, px, pz)) return false; }
    for (const p of walls) for (let i = 0; i < p.length; i += 2) if (away(p[i], p[i + 1]) < 0.7) return false;
    return true;
  };
}

/** Straight side streets near the start, for a course nobody has picked places on. */
function streets(site: Site): number[][] {
  const { d } = site.course, X = d.x[0], Z = d.z[0], out: { r: number[]; far: number }[] = [];
  for (const s of site.roads) if (s.w >= 5) for (let i = 3; i < s.p.length; i += 3) {
    const [x, z, , a, b] = [...s.p.slice(i - 3, i), ...s.p.slice(i, i + 2)], l = Math.hypot(a - x, b - z), far = Math.hypot((x + a) / 2 - X, (z + b) / 2 - Z); if (l < 14 || far > 380) continue;
    const ox = (-(b - z) / l) * (s.w / 2), oz = ((a - x) / l) * (s.w / 2); out.push({ far, r: [x - ox - X, z - oz - Z, a - ox - X, b - oz - Z] });
  }
  return out.sort((p, q) => p.far - q.far).slice(0, 40).map((q) => q.r);
}

/** A place for every team, the first one nearest the start. Trucks are left at home where the row is too short for them. */
export function park(site: Site, teams: number): Bay[] {
  const { d } = site.course, free = clearance(site), rows = ROWS[d.id] ?? streets(site), X = d.x[0], Z = d.z[0]; let best: Bay[] = [];
  for (let trucks = teams; trucks >= 0; trucks--) {
    const out: Bay[] = [];
    // Trucks go with the first teams, so the player always has one if anybody does.
    const lay = (first: boolean) => { for (const [x0, z0, x1, z1] of rows) {
      const L = Math.hypot(x1 - x0, z1 - z0), far = Math.hypot(x0, z0) > Math.hypot(x1, z1), ux = (x1 - x0) / L, uz = (z1 - z0) / L, nx = -uz, nz = ux;
      // Fill each row from the end nearest the start.
      for (let s = 0; out.length < teams; ) {
        const lorry = first && out.length < trucks, need = BUS.long + (lorry ? GAP + TRUCK.long : 0); if (s + need > L) break;
        const on = (c: number): P => { const q = far ? L - c : c; return [X + x0 + ux * q, Z + z0 + uz * q]; }, [a, b] = on(s + need / 2);
        if (!free(a, b, ux, uz, nx, nz, need, BUS.wide, 0.5) || !free(a + nx * BUS.wide, b + nz * BUS.wide, ux, uz, nx, nz, need, APRON - BUS.wide / 4)) { s += 0.5; continue; }
        // The nose points along the row, so the door is on the riders' side, and the truck stands behind the tail.
        const bus = on(far ? s + BUS.long / 2 : s + need - BUS.long / 2), t = on(far ? s + need - TRUCK.long / 2 : s + TRUCK.long / 2), w = BUS.wide; out.push({ x: bus[0] + nx * w, z: bus[1] + nz * w, ux, uz, nx, nz, truck: lorry ? [t[0] + nx * w, t[1] + nz * w] : null }); s += need + SPACE;
      }
    } };
    lay(true); if (out.length > best.length) best = out; if (best.length === teams) break;
  }
  return best;
}
