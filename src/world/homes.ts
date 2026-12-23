import * as THREE from "three";
import type { Batch } from "./buildings";
import { pitched } from "./roofs";

/** What was seen on the street for one house, added to its outline from the map. Colors are hex digits without the #. */
export interface Home {
  /** Detached house, one unit of a terrace, or a block of flats. */ q: "home" | "town" | "flats";
  /** Direction to the street. */ d: [number, number];
  /** Garage: doors as widths in metres, seen from the street the garage is on the left (-1) or right (1). */ g?: number[]; s?: 1 | -1; gc?: string;
  floors?: number; /** Gable over the garage. */ gb?: 1; /** Porch: arched, flat or none. */ en?: "arch" | "flat"; /** Round-topped front window. */ aw?: 1;
  /** Trim and front door. */ t?: string; dc?: string;
  /** Heights from the garage to the kerb, the length of the drive and its color; `pv` = pavers. */ dy?: number[]; dl?: number; dk?: string; pv?: 1; /** Mailbox at the kerb. */ mb?: 1;
  /** Flats: color of the ground floor and of the balcony rails; no balconies without a rail. */ b?: string; rl?: string;
}
/** Wall styles drawn by the building shader. */
const PLAIN = -1, GLASS = -3, DOOR = -4, PAVING = -5, ROOF = -2;
type V2 = THREE.Vector2; const V = (x: number, y: number) => new THREE.Vector2(x, y), hex = (s: string) => new THREE.Color(`#${s}`);
interface Edge { A: V2; B: V2; n: V2; a: number; b: number; v: number }

/** Fills in doors, windows, garage, porch, gables, drive and mailbox. `h` is the height of the eaves. */
export function dress(b: Batch, e: Home, pts: V2[], y0: number, h: number, wall: THREE.Color, roof: THREE.Color, seed: number) {
  const n = V(e.d[0], e.d[1]), r = V(n.y, -n.x), trim = hex(e.t ?? "f4f2ec"), dark = new THREE.Color(0x3a3936), door = hex(e.dc ?? "5a4636"), garage = hex(e.gc ?? "f1efe9"), edges: Edge[] = [];
  for (let i = 0; i < pts.length; i++) {
    const A = pts[i], B = pts[(i + 1) % pts.length], L = A.distanceTo(B); if (L < 0.6) continue;
    const m = V((B.y - A.y) / L, -(B.x - A.x) / L); if (m.dot(n) > 0.75) edges.push({ A, B, n: m, a: A.dot(r), b: B.dot(r), v: (A.dot(n) + B.dot(n)) / 2 });
  }
  if (!edges.length) return;
  const all = pts.map((p) => p.dot(r)), U0 = Math.min(...all), U1 = Math.max(...all);
  const front = (u: number) => edges.filter((q) => Math.min(q.a, q.b) - 0.05 <= u && Math.max(q.a, q.b) + 0.05 >= u).sort((p, q) => q.v - p.v)[0] as Edge | undefined;
  /** A convex panel on a wall. `shape` holds u and height pairs, anticlockwise as seen from the street. */
  const panel = (q: Edge, shape: [number, number][], col: THREE.Color, st: number, off: number, sd = seed) => {
    const us = shape.map((p) => p[0]), hs = shape.map((p) => p[1]), u0 = Math.min(...us), v0 = Math.min(...hs), info = [Math.max(...hs) - v0, Math.max(...us) - u0];
    const id = shape.map(([u, y]) => { const t = (u - q.a) / (q.b - q.a), p = q.A.clone().lerp(q.B, t).addScaledVector(q.n, off); return b.vert(p.x, y0 + y, p.y, [q.n.x, 0, q.n.y], col, [u - u0, y - v0, st, sd], info); });
    const flip = q.b > q.a; for (let i = 1; i + 1 < id.length; i++) if (flip) b.idx.push(id[0], id[i + 1], id[i]); else b.idx.push(id[0], id[i], id[i + 1]);
  };
  const rect = (u: number, w: number, lo: number, hi: number): [number, number][] => [[u - w / 2, lo], [u + w / 2, lo], [u + w / 2, hi], [u - w / 2, hi]];
  const arch = (u: number, w: number, lo: number, hi: number): [number, number][] => [[u - w / 2, lo], [u + w / 2, lo], ...Array.from({ length: 9 }, (_, i): [number, number] => { const t = (i / 8) * Math.PI; return [u + (Math.cos(t) * w) / 2, hi - w / 2 + (Math.sin(t) * w) / 2]; })];
  const pane = (q: Edge, u: number, w: number, lo: number, hi: number, round = false) => {
    const [a, c] = [Math.min(q.a, q.b), Math.max(q.a, q.b)], W = Math.min(w, c - a - 0.5); if (W < 0.45) return; const x = Math.max(a + W / 2 + 0.25, Math.min(c - W / 2 - 0.25, u)), f = round ? arch : rect;
    panel(q, f(x, W + 0.26, lo - 0.13, hi + 0.13), trim, PLAIN, 0.045); panel(q, f(x, W, lo, hi), new THREE.Color(0x39444a), GLASS, 0.07, (x * 7.31) % 1); panel(q, rect(x, W + 0.36, lo - 0.2, lo - 0.1), trim, PLAIN, 0.1);
  };
  const box = (c: V2, along: V2, w: number, d: number, lo: number, hi: number, col: THREE.Color, top = col): V2[] => {
    const o = V(-along.y, along.x), q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => c.clone().addScaledVector(along, (i * w) / 2).addScaledVector(o, (j * d) / 2));
    for (let i = 0; i < 4; i++) { const A = q[i], B = q[(i + 1) % 4], L = A.distanceTo(B), m = [(B.y - A.y) / L, 0, -(B.x - A.x) / L], v = [[A, lo], [B, lo], [A, hi], [B, hi]].map(([p, y]) => b.vert((p as V2).x, y as number, (p as V2).y, m, col, [0, 1.6, PLAIN, 0], [0, 0])); b.quad(v[0], v[2], v[1], v[3]); }
    const v = q.map((p) => b.vert(p.x, hi, p.y, [0, 1, 0], top, [0, 1.6, PLAIN, 0], [0, 0])); b.idx.push(v[0], v[2], v[1], v[0], v[3], v[2]); return q;
  };
  const gable = (u: number, q: Edge, w: number, y: number, slope: number, vent: boolean, ahead = 0) => {
    const p = q.A.clone().lerp(q.B, (u - q.a) / (q.b - q.a)).addScaledVector(n, ahead), c = p.clone().addScaledVector(n, -2.55), top = pitched(b, { x: c.x, z: c.y, ux: n.x, uz: n.y, l: 2.6, w: w / 2 }, y0 + y, "g", slope, roof, wall, trim, ROOF, seed);
    if (vent) { const o: Edge = { ...q, A: q.A.clone().addScaledVector(n, ahead), B: q.B.clone().addScaledVector(n, ahead) }, vy = y + (top - y0 - y) * 0.42; panel(o, Array.from({ length: 12 }, (_, i): [number, number] => [u + Math.cos((i / 12) * 6.2832) * 0.36, vy + Math.sin((i / 12) * 6.2832) * 0.36]), trim, PLAIN, 0.09); panel(o, Array.from({ length: 12 }, (_, i): [number, number] => [u + Math.cos((i / 12) * 6.2832) * 0.24, vy + Math.sin((i / 12) * 6.2832) * 0.24]), new THREE.Color(0xb9b4aa), PLAIN, 0.11); }
  };
  const drive = (q: Edge, u: number, w: number, ahead: number) => {
    if (!e.dy || !e.dl) return; const col = hex(e.dk ?? "c9c5bb"), N = e.dy.length - 1, p = q.A.clone().lerp(q.B, (u - q.a) / (q.b - q.a)).addScaledVector(n, ahead); let last: number[] | null = null;
    for (let i = 0; i <= N; i++) { const t = (i / N) * e.dl, c = p.clone().addScaledVector(n, t), v = [-1, 1].map((k) => b.vert(c.x + (r.x * k * w) / 2, e.dy![i] + 0.06, c.y + (r.y * k * w) / 2, [0, 1, 0], col, [((k + 1) * w) / 2, t, PAVING, e.pv ? 0.9 : 0.1], [e.dl!, w])); if (last) b.idx.push(last[0], v[0], last[1], last[1], v[0], v[1]); last = v; }
    if (e.mb) { const c = p.clone().addScaledVector(n, e.dl - 0.7).addScaledVector(r, (-(e.s ?? 1) * (w + 1.3)) / 2), y = e.dy[N], W = new THREE.Color(0xf6f5f0); box(c, r, 0.13, 0.13, y - 0.2, y + 1.15, W); box(c.clone().addScaledVector(n, 0.12), r, 0.24, 0.55, y + 1.0, y + 1.27, W); }
  };
  const s = e.s ?? 1, floors = e.floors ?? 1;

  if (e.q === "town") {
    const mid = (U0 + U1) / 2, w = (U1 - U0) / 2, gu = mid + (s * w) / 2, eu = mid - (s * w) / 2, q = front(gu), k = front(eu); if (!q || !k) return; const D = 1.1;
    const c = q.A.clone().lerp(q.B, (gu - q.a) / (q.b - q.a)).addScaledVector(n, D / 2 - 0.02); box(c, r, w, D, y0 - 0.6, y0 + h, wall);
    const o: Edge = { ...q, A: q.A.clone().addScaledVector(n, D), B: q.B.clone().addScaledVector(n, D) };
    const gx = gu + s * 0.12, gw = Math.min(2.5, w - 0.35); panel(o, rect(gx, gw + 0.3, 0, 2.38), trim, PLAIN, 0.03); panel(o, rect(gx, gw, 0.02, 2.22), garage, DOOR, 0.05, 0.8); panel(o, rect(gu, w, 2.86, 3.04), trim, PLAIN, 0.05);
    pane(o, gx, 1.5, 3.75, 5.2); for (const t of [-0.24, 0.24]) pane(k, eu + t * w, 0.75, 3.85, 5.15); panel(k, rect(eu + s * w * 0.22, 1.05, 0.05, 2.25), trim, PLAIN, 0.04); panel(k, rect(eu + s * w * 0.22, 0.86, 0.05, 2.14), door, PLAIN, 0.06); pane(k, eu - s * w * 0.26, 0.7, 0.95, 2.05); panel(k, rect(eu, w, 2.86, 3.04), trim, PLAIN, 0.05);
    if (e.gb) gable(mid + s * w, { ...q, b: q.b }, w * 2, h, 0.62, true, D);
    drive(q, gu, w - 0.2, D); return;
  }
  if (e.q === "flats") return;

  const g = e.g ?? [], total = g.reduce((a, w) => a + w, 0) + Math.max(0, g.length - 1) * 0.5, inset = 0.55; let from = U0 + 0.4, to = U1 - 0.4, y1 = 0;
  if (g.length) {
    const gu = s > 0 ? U1 - inset - total / 2 : U0 + inset + total / 2, q = front(gu);
    if (q) {
      const lo = Math.min(q.a, q.b) + 0.25, hi = Math.max(q.a, q.b) - 0.25, k = Math.min(1, (hi - lo) / total), W = total * k, c = Math.max(lo + W / 2, Math.min(hi - W / 2, gu)); let u = c - W / 2;
      for (const w of s > 0 ? g : [...g].reverse()) { const ww = w * k; panel(q, rect(u + ww / 2, ww + 0.28, 0, 2.38), trim, PLAIN, 0.03); panel(q, rect(u + ww / 2, ww, 0.02, 2.24), garage, DOOR, 0.05, seed); u += ww + 0.5 * k; }
      for (const x of [c - W / 2 - 0.32, c + W / 2 + 0.32]) { const p = q.A.clone().lerp(q.B, (x - q.a) / (q.b - q.a)).addScaledVector(q.n, 0.09); box(p, r, 0.14, 0.18, y0 + 1.85, y0 + 2.15, dark); }
      if (floors > 1) { const p = q.A.clone().lerp(q.B, (c - q.a) / (q.b - q.a)).addScaledVector(n, -1.1); y1 = pitched(b, { x: p.x, z: p.y, ux: r.x, uz: r.y, l: W / 2 + 0.4, w: 2.1 }, y0 + 2.85, "h", 0.42, roof, wall, trim, ROOF, seed) - y0; for (const t of [-0.25, 0.25]) pane(q, c + t * W, 1.1, Math.max(3.75, y1 + 0.15), 5.1); if (e.gb) gable(c, q, W + 1.1, h, 0.5, true); }
      else if (e.gb) gable(c, q, W + 1.1, h, 0.52, true);
      drive(q, c, W + 0.3, 0); if (s > 0) to = c - W / 2 - 0.5; else from = c + W / 2 + 0.5;
    }
  }
  if (to - from < 1.6) return;
  // The porch stands next to the garage; the rest of the front is windows.
  const eu = s > 0 ? to - 1.35 : from + 1.35, q = front(eu);
  if (q && e.en) {
    const tall = h + (floors > 1 ? 0.1 : 0.75), c = q.A.clone().lerp(q.B, (eu - q.a) / (q.b - q.a)).addScaledVector(n, 0.55), D = 1.15; box(c, r, 2.5, D, y0 - 0.5, y0 + tall, wall);
    pitched(b, { x: c.x - n.x * 0.5, z: c.y - n.y * 0.5, ux: r.x, uz: r.y, l: 1.35, w: 1.1 }, y0 + tall, "h", 0.42, roof, wall, trim, ROOF, seed);
    const o: Edge = { ...q, A: q.A.clone().addScaledVector(n, 0.55 + D / 2), B: q.B.clone().addScaledVector(n, 0.55 + D / 2) }, top = Math.min(tall - 0.4, 3.15), f = e.en === "arch" ? arch : rect;
    panel(o, f(eu, 1.96, 0, top + 0.16), trim, PLAIN, 0.03); panel(o, f(eu, 1.64, 0, top), dark, PLAIN, 0.045); panel(o, f(eu, 1.02, 0.05, top - 0.42), door, PLAIN, 0.06); for (const t of [-0.66, 0.66]) panel(o, rect(eu + t, 0.2, 0.3, 2.1), new THREE.Color(0x39444a), GLASS, 0.065, 0.3);
    if (floors > 1) pane(o, eu, 0.9, 3.95, 5.1, true); if (s > 0) to = eu - 1.5; else from = eu + 1.5;
  } else if (q) { panel(q, rect(eu, 1.3, 0, 2.3), trim, PLAIN, 0.04); panel(q, rect(eu, 1.0, 0.05, 2.15), door, PLAIN, 0.06); if (floors > 1) pane(q, eu, 0.9, 3.85, 5.1); if (s > 0) to = eu - 0.9; else from = eu + 0.9; }
  const N = Math.max(0, Math.min(3, Math.floor((to - from) / 2.3)));
  for (let i = 0; i < N; i++) { const u = from + ((i + 0.5) / N) * (to - from), p = front(u); if (!p) continue; const big = !!e.aw && i === (s > 0 ? 0 : N - 1); pane(p, u, big ? 1.7 : 1.35, 0.75, big ? 2.7 : 2.25, big); if (floors > 1) pane(p, u, 1.2, 3.85, 5.1); }
}
