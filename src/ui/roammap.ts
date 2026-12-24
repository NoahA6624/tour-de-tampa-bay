import type { Course } from "../sim/course";
import { runOf, type Loop, type Network, type Street } from "../sim/network";
import type { Ride } from "../sim/ride";
import type { Roam } from "../sim/roam";
import { Heights } from "../world/ground";
import type { CourseFiles } from "../world/world";
import { el } from "./dom";
import { segmentMarks, type Mark } from "./maps";

export type MapFiles = Pick<CourseFiles, "course" | "buildings" | "roads" | "terrain" | "veg" | "fine">;
export const VIEWS = ["Near", "Far", "Whole course"] as const;
/** Size on screen, and how many canvas pixels there are to one of those. */
const W = 234, H = 250, DOT = 2, TILE = 512, MOST = 24, FRAME = 28;
/** Canvas pixels per metre in the close and wide views, and in the tiles drawn for each. */
const ZOOM = [1.34, 0.36], FINE = [1.2, 0.32];
const LAND = [72, 92, 84], GREEN = [58, 118, 74], MEADOW = [65, 105, 79], WATER = [30, 98, 146], DEEP = "#1e6292", INK = "#062b33", YOU = "#f4c430", LINK = "#c9a2ff";
const FONT = "italic 900 21px 'Arial Narrow',Arial";

interface Shape { p: number[]; /** Numbers per point. */ n: number; w: number; box: [number, number, number, number] }
const shape = (p: number[], n: number, w = 0): Shape => { const box: Shape["box"] = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i += n) { box[0] = Math.min(box[0], p[i]); box[1] = Math.min(box[1], p[i + 1]); box[2] = Math.max(box[2], p[i]); box[3] = Math.max(box[3], p[i + 1]); } return { p, n, w, box }; };
/** Points every few metres are plenty for a map. The last one is kept so that streets meet. */
const thin = (s: Street, step = 4) => { const p: number[] = []; for (let i = 0; i < s.n - 1; i += step) p.push(s.x[i], s.z[i]); p.push(s.x[s.n - 1], s.z[s.n - 1]); return p; };
const canvas = (w: number, h: number) => el("canvas", { width: w, height: h });

/** A course in full, with north at the top, and how to find a place on it. */
interface Whole { picture: HTMLCanvasElement; k: number; x0: number; z0: number }

/** The map of one place, drawn in tiles as they come into view. */
class Atlas {
  /** False while the land and buildings are still missing. */
  readonly known: boolean;
  private tiles = new Map<string, HTMLCanvasElement>(); private lanes: Shape[]; private streets: Shape[]; private links: { road: Shape; mouth: number; dashed: boolean }[]; private houses: Shape[]; private loops: { shape: Shape; n: number; marks: Mark[] }[]; private hts: Heights | null;
  private rough = canvas(TILE / 2 + 1, TILE / 2 + 1); private pen = this.rough.getContext("2d", { willReadFrequently: true })!;
  private readonly course: Course; private wholes = new Map<Loop, Whole>(); private rest: Whole;
  constructor(readonly net: Network, private readonly files: MapFiles | null, marked: boolean) {
    const course = (this.course = net.loops[0].course); this.known = !!files; this.hts = files && new Heights(files.terrain, course, files.fine);
    this.lanes = (files?.roads ?? []).map((r) => shape(r.p, 3, r.w)); this.houses = (files?.buildings ?? []).map((b) => shape(b.p, 2)); this.loops = net.loops.map(({ course: { d }, course: c }) => ({ shape: shape(d.x.flatMap((x, i) => [x, d.z[i]]), 2, d.roadHalfWidth * 2), n: c.n, marks: marked ? segmentMarks(c) : [] }));
    this.streets = net.streets.filter((s) => !s.on.length && !s.portal).map((s) => shape(thin(s), 2, s.hw * 2));
    this.links = net.portals.map((p) => ({ road: shape(thin(p.street), 2, p.street.hw * 2), mouth: Math.round(p.mouth / 4), dashed: p.kind === "tunnel" }));
    net.loops.forEach((loop, i) => this.wholes.set(loop, this.survey(loop, this.loops[i].shape))); this.rest = this.wholes.get(net.loops[0])!;
  }
  whole(loop: Loop) { return this.wholes.get(loop)!; }
  /** Fits a course, and the roads to other places that leave from it, on one picture. */
  private survey(loop: Loop, road: Shape): Whole {
    const b = [...road.box]; for (const { street: s, mouth } of this.net.portals.filter((p) => this.net.arms[p.street.a].some((a) => runOf(a.street, loop)))) { const i = Math.min(s.n - 1, mouth); b[0] = Math.min(b[0], s.x[i]); b[1] = Math.min(b[1], s.z[i]); b[2] = Math.max(b[2], s.x[i]); b[3] = Math.max(b[3], s.z[i]); }
    const k = Math.min((W * DOT - 60) / (b[2] - b[0]), (H * DOT - 60) / (b[3] - b[1])), x0 = (b[0] + b[2]) / 2 - (W * DOT) / 2 / k, z0 = (b[1] + b[3]) / 2 - (H * DOT) / 2 / k, picture = canvas(W * DOT, H * DOT);
    this.paint(picture.getContext("2d")!, k, x0, z0, W * DOT, H * DOT); return { picture, k, x0, z0 };
  }
  get drawn() { return this.tiles.size; }
  free() { for (const t of this.tiles.values()) t.width = 0; this.tiles.clear(); for (const w of this.wholes.values()) w.picture.width = 0; }
  /** Draws the tiles around a point, making up to `spare` that are missing. The picture of the whole course stands in for one that is not ready. */
  draw(g: CanvasRenderingContext2D, x: number, z: number, reach: number, level: number, spare: number) {
    const m = TILE / FINE[level], a = Math.floor((x - reach) / m), b = Math.floor((x + reach) / m), c = Math.floor((z - reach) / m), d = Math.floor((z + reach) / m), lack: [number, number, number][] = [];
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) {
      // Corners of the square around the rider that the round reach never gets to are left alone.
      const away = Math.hypot(Math.max(i * m - x, 0, x - (i + 1) * m), Math.max(j * m - z, 0, z - (j + 1) * m)); if (away > reach) continue;
      const key = `${level},${i},${j}`, t = this.tiles.get(key); if (!t) { lack.push([away, i, j]); continue; } this.tiles.delete(key); this.tiles.set(key, t);   // most recently used last
    }
    lack.sort((p, q) => p[0] - q[0]); for (const [, i, j] of lack.splice(0, spare)) this.tiles.set(`${level},${i},${j}`, this.make(i, j, level));
    if (lack.length) { const { picture, k, x0, z0 } = this.rest; g.drawImage(picture, x0, z0, (W * DOT) / k, (H * DOT) / k); }
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const t = this.tiles.get(`${level},${i},${j}`); if (t) g.drawImage(t, i * m, j * m, (TILE + 2) / FINE[level], (TILE + 2) / FINE[level]); }
    for (const [key, t] of this.tiles) { if (this.tiles.size <= MOST) break; t.width = 0; this.tiles.delete(key); }
  }
  /** Tiles overlap by two pixels, so no seams show when the map is turned. */
  private make(i: number, j: number, level: number) { const t = canvas(TILE + 2, TILE + 2), m = TILE / FINE[level]; this.paint(t.getContext("2d")!, FINE[level], i * m, j * m, TILE + 2, TILE + 2); return t; }

  private paint(g: CanvasRenderingContext2D, k: number, x0: number, z0: number, w: number, h: number) {
    this.ground(g, k, x0, z0, w, h); g.setTransform(k, 0, 0, k, -x0 * k, -z0 * k); g.lineJoin = "round"; g.lineCap = "round";
    const x1 = x0 + w / k, z1 = z0 + h / k, near = (list: Shape[]) => list.filter((s) => s.box[0] < x1 + 30 && s.box[2] > x0 - 30 && s.box[1] < z1 + 30 && s.box[3] > z0 - 30);
    const trace = (s: Shape, a = 0, b = Infinity) => { for (let i = a * s.n, end = Math.min(s.p.length, (b + 1) * s.n), first = true; i < end; i += s.n, first = false) if (first) g.moveTo(s.p[i], s.p[i + 1]); else g.lineTo(s.p[i], s.p[i + 1]); };
    const stroke = (list: Shape[], color: string, least: number, more = 0) => { const by = new Map<number, Shape[]>(); for (const s of list) by.set(s.w, [...(by.get(s.w) ?? []), s]); g.strokeStyle = color; for (const [wide, same] of by) { g.beginPath(); for (const s of same) trace(s); g.lineWidth = Math.max(wide, least / k) + more / k; g.stroke(); } };
    const lanes = k > 0.1 ? near(this.lanes) : near(this.lanes.filter((s) => s.w > 8)); g.globalAlpha = k > 0.1 ? 1 : 0.5; stroke(lanes, "#7f9793", k > 0.6 ? 3 : 1.4); g.globalAlpha = 1;
    if (k > 0.1) { g.beginPath(); for (const s of near(this.houses)) { trace(s); g.closePath(); } g.fillStyle = "#b9c6c2"; g.fill(); }
    const streets = near(this.streets); if (k > 0.1) stroke(streets, "rgba(6,43,51,.6)", 5, 3); stroke(streets, "#eef3f1", k > 0.6 ? 6 : k > 0.1 ? 4 : 1.2);
    for (const { road, mouth, dashed } of this.links) {
      const least = k > 0.6 ? 9 : 6, wide = Math.max(road.w, least / k); g.beginPath(); trace(road); g.strokeStyle = INK; g.lineWidth = wide + 4 / k; g.stroke();
      g.strokeStyle = LINK; g.lineWidth = wide; g.beginPath(); trace(road, 0, dashed ? mouth : Infinity); g.stroke(); if (dashed) { g.lineCap = "butt"; g.setLineDash([wide * 1.2, wide * 0.7]); g.beginPath(); trace(road, mouth); g.stroke(); g.setLineDash([]); g.lineCap = "round"; }
    }
    const wide = Math.max(this.loops[0].shape.w + 3, (k > 0.6 ? 14 : k > 0.1 ? 9 : 6) / k), ring = (color: string, more: number) => { g.strokeStyle = color; g.lineWidth = wide + more / k; for (const q of this.loops) { g.beginPath(); trace(q.shape); g.closePath(); g.stroke(); } }; ring(INK, 6); ring("#fff", 0);
    for (const { shape: { p }, n, marks } of this.loops) for (const s of marks) { g.beginPath(); for (let i = Math.floor(s.from * n); i <= s.to * n; i++) { const j = ((i % n) + n) % n; g.lineTo(p[j * 2], p[j * 2 + 1]); } g.strokeStyle = s.c; g.lineWidth = wide; g.stroke(); }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  /** Water, land and greenery at half the detail of the lines on top. */
  private ground(g: CanvasRenderingContext2D, k: number, x0: number, z0: number, w: number, h: number) {
    const { hts, files } = this; g.fillStyle = `rgb(${LAND})`; g.fillRect(0, 0, w, h); if (!hts || !files) return;
    const a = Math.ceil(w / 2), b = Math.ceil(h / 2), q = k / 2, [sx, sz] = this.course.d.size, p = this.pen; this.rough.width = a; this.rough.height = b; p.fillStyle = "#000"; p.fillRect(0, 0, a, b);
    p.setTransform(q, 0, 0, q, -x0 * q, -z0 * q); p.drawImage(files.veg.image as CanvasImageSource, -sx / 2, -sz / 2, sx, sz); p.setTransform(1, 0, 0, 1, 0, 0);
    // Past the edge of the mapped area comes whatever most of that edge is, in darker colors.
    const side = (at: (e: number) => number) => { let wet = 0; for (let e = -20; e <= 20; e++) wet += at(e / 40) > 0 ? -1 : 1; return wet > 0 ? WATER : MEADOW; }, west = side((e) => hts.at(-sx / 2, e * sz)), east = side((e) => hts.at(sx / 2, e * sz)), north = side((e) => hts.at(e * sx, -sz / 2)), south = side((e) => hts.at(e * sx, sz / 2));
    // A bridge leaves over water, whatever the rest of that edge is.
    const over = [west, east, north, south]; for (const p of this.net.portals) if (p.kind === "bridge") { const q = p.street, x = q.x[q.n - 1] / sx, z = q.z[q.n - 1] / sz; over[Math.abs(x) > Math.abs(z) ? (x < 0 ? 0 : 1) : z < 0 ? 2 : 3] = WATER; }
    const img = p.getImageData(0, 0, a, b), o = img.data;
    for (let j = 0, i = 0; j < b; j++) for (let c = 0; c < a; c++, i += 4) {
      const x = x0 + (c + 0.5) / q, z = z0 + (j + 0.5) / q; if (Math.abs(x) > sx / 2 || Math.abs(z) > sz / 2) { const e = x < -sx / 2 ? over[0] : x > sx / 2 ? over[1] : z < 0 ? over[2] : over[3]; for (let f = 0; f < 3; f++) o[i + f] = e[f] * 0.72; continue; }
      const v = o[i] / 255, up = Math.max(0, Math.min(1, hts.at(x, z) * 3)); for (let e = 0; e < 3; e++) o[i + e] = WATER[e] + (LAND[e] + (GREEN[e] - LAND[e]) * v - WATER[e]) * up;
    }
    p.putImageData(img, 0, 0); g.drawImage(this.rough, 0, 0, a * 2, b * 2);
  }
}

/** The free ride map: it follows the rider, with the way they are going at the top. */
export class RoamMap {
  readonly node = canvas(W * DOT, H * DOT); view = 0;
  private g = this.node.getContext("2d")!; private atlas: Atlas | null = null; private last = 0; private x = 0; private z = 0; private a = 0; private k = ZOOM[0]; private dark = 0; private taken: Shape["box"][] = []; private pose = {} as ReturnType<Roam["pose"]>;
  /** `files` gives whatever world is on show now. Until it matches the place being ridden, the map does without its land and buildings. */
  constructor(private readonly ride: Ride, private readonly roam: Roam, private readonly files: () => MapFiles) { this.node.setAttribute("role", "img"); this.node.setAttribute("aria-label", "Map of the roads around you"); this.draw(0, true); }
  next() { this.view = (this.view + 1) % VIEWS.length; this.draw(this.last, true); return VIEWS[this.view]; }

  draw(now: number, must = false) {
    if (!must && now - this.last < FRAME) return; const dt = Math.min(0.25, Math.max(0, now - this.last) / 1000); this.last = now;
    const { g, roam, ride } = this, p = ride.player, files = this.files(), known = files.course === roam.net.loops[0].course, old = this.atlas, fresh = !old || old.net !== roam.net;
    if (fresh || (known && !old.known)) { old?.free(); this.atlas = new Atlas(roam.net, known ? files : null, ride.opt.segments); }
    const atlas = this.atlas!, full = atlas.whole(roam.loop), way = Math.atan2(p.pose.tz, p.pose.tx), whole = this.view === 2, turn = Math.atan2(Math.sin(way - this.a), Math.cos(way - this.a)), soft = (rate: number) => 1 - Math.exp(-rate * dt);
    if (fresh || Math.hypot(p.x - this.x, p.z - this.z) > 60) { this.x = p.x; this.z = p.z; this.a = way; } else { this.x += (p.x - this.x) * soft(9); this.z += (p.z - this.z) * soft(9); this.a += turn * soft(3.5); }
    if (!whole) this.k *= Math.pow(ZOOM[this.view] / this.k, must && !dt ? 1 : soft(6));
    const w = W * DOT, h = H * DOT, k = whole ? full.k : this.k, cx = whole ? 0 : w / 2, cy = whole ? 0 : h * 0.66, x = whole ? full.x0 : this.x, z = whole ? full.z0 : this.z, spin = whole ? 0 : -Math.PI / 2 - this.a, c = Math.cos(spin) * k, s = Math.sin(spin) * k;
    const X = (px: number, pz: number) => (px - x) * c - (pz - z) * s + cx, Y = (px: number, pz: number) => (px - x) * s + (pz - z) * c + cy;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = DEEP; g.fillRect(0, 0, w, h);
    if (whole) g.drawImage(full.picture, 0, 0);
    else { g.setTransform(c, s, -s, c, cx - x * c + z * s, cy - x * s - z * c); atlas.draw(g, x, z, Math.hypot(w / 2, h * 0.66) / k, k > 0.7 ? 0 : 1, fresh ? 12 : 1); g.setTransform(1, 0, 0, 1, 0, 0); }

    // Under the ground there is only the tunnel to see.
    const out = roam.leaving(p.s), back = out ? null : roam.arriving(p.s), link = out ?? back, under = !!link && link.portal.kind === "tunnel" && link.along > link.portal.mouth; this.dark += ((under ? 1 : 0) - this.dark) * (must && !dt ? 1 : soft(3));
    g.lineJoin = "round"; g.lineCap = "round"; const q = this.pose, line = (from: number, to: number, step: number) => { g.beginPath(); for (let d = from; d <= to; d += step) { roam.pose(d, q); g.lineTo(X(q.x, q.z), Y(q.x, q.z)); } }, wide = whole ? 5 : Math.max(8, 7 * k);
    if (this.dark > 0.01) { g.fillStyle = `rgba(3,18,24,${0.8 * this.dark})`; g.fillRect(0, 0, w, h); }
    if (link && !whole) { line(p.s - 150, p.s + 350, 6); g.strokeStyle = INK; g.lineWidth = wide + 14; g.stroke(); g.strokeStyle = LINK; g.lineWidth = wide + 7; g.stroke(); }
    line(p.s, p.s + 350, 5); g.strokeStyle = INK; g.lineWidth = wide + 5; g.stroke(); g.strokeStyle = YOU; g.lineWidth = wide; g.stroke();

    this.taken = [[0, 0, whole ? 220 : 90, 58], [w - 62, 0, w, 62], [X(p.x, p.z) - 20, Y(p.x, p.z) - 24, X(p.x, p.z) + 20, Y(p.x, p.z) + 24]];
    const j = roam.next; if (j && j.options.length > 1 && !whole && j.s - p.s < 330) {
      const n = j.options[j.chosen].arm, at = n.out ? 0 : n.street.n - 1, u = X(n.street.x[at], n.street.z[at]), v = Y(n.street.x[at], n.street.z[at]), size = 34 + 12 * Math.min(1, k);
      j.options.forEach(({ arm, to, other }, i) => { const on = i === j.chosen, ax = (arm.tx * c - arm.tz * s) / k, ay = (arm.tx * s + arm.tz * c) / k, mx = u + ax * (size + 5), my = v + ay * (size + 5); this.taken.push([mx - 14, my - 14, mx + 14, my + 14]); g.beginPath(); g.moveTo(u + ax * (size + 16), v + ay * (size + 16)); g.lineTo(u + ax * size - ay * 13, v + ay * size + ax * 13); g.lineTo(u + ax * size + ay * 13, v + ay * size - ax * 13); g.closePath(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke(); g.fillStyle = on ? YOU : to || other ? LINK : "#fff"; g.fill(); });
    }
    const start = roam.loop.course.pose(0, q), fx = X(start.x, start.z), fy = Y(start.x, start.z), away = (u: number, v: number, by = 30) => u < -by || v < -by || u > w + by || v > h + by;
    if (!away(fx, fy)) { g.save(); g.translate(fx, fy); g.rotate(Math.atan2(start.tz, start.tx) + spin); for (let i = 0; i < 2; i++) for (let j = 0; j < 6; j++) { g.fillStyle = (i + j) % 2 ? "#fff" : "#101418"; g.fillRect(i * 6 - 6, j * 6 - 18, 6, 6); } g.restore(); if (!under) this.label("FINISH", fx, fy, "#fff"); }
    if (!under) for (const { street, mouth, sign } of roam.net.portals) { const i = Math.min(street.n - 1, Math.round(mouth * 0.7)), u = X(street.x[i], street.z[i]), v = Y(street.x[i], street.z[i]); if (!away(u, v, 0)) this.label(sign, u, v, LINK); }
    for (const r of ride.riders) if (r !== p && !r.gone) { const u = X(r.x, r.z), v = Y(r.x, r.z); if (away(u, v, 0)) continue; g.beginPath(); g.arc(u, v, whole ? 5 : 7, 0, 7); g.lineWidth = 5; g.strokeStyle = INK; g.stroke(); g.fillStyle = "#fff"; g.fill(); }
    const u = Math.max(14, Math.min(w - 14, X(p.x, p.z))), v = Math.max(14, Math.min(h - 14, Y(p.x, p.z))); g.save(); g.translate(u, v); g.rotate(way + spin + Math.PI / 2); if (whole) g.scale(0.8, 0.8); g.beginPath(); g.moveTo(0, -21); g.lineTo(15, 16); g.lineTo(0, 8); g.lineTo(-15, 16); g.closePath(); g.lineWidth = 8; g.strokeStyle = INK; g.stroke(); g.fillStyle = YOU; g.fill(); g.lineWidth = 2.5; g.strokeStyle = "#fff"; g.stroke(); g.restore();
    g.save(); g.translate(w - 32, 32); g.beginPath(); g.arc(0, 0, 25, 0, 7); g.fillStyle = "rgba(5,28,34,.82)"; g.fill(); g.rotate(spin); g.beginPath(); g.moveTo(0, -23); g.lineTo(7, -12); g.lineTo(-7, -12); g.closePath(); g.fillStyle = "#ff7a6b"; g.fill(); g.font = "900 22px Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#fff"; g.fillText("N", 0, 3); g.restore();
  }
  /** Puts a name above a point, or below it when something is there already. With no room for it, it is left out. */
  private label(text: string, x: number, y: number, color: string) {
    const g = this.g; g.font = FONT; g.textAlign = "center"; g.textBaseline = "middle"; const half = g.measureText(text).width / 2 + 7; x = Math.max(half, Math.min(W * DOT - half, x));
    for (const v of [y - 30, y + 34]) {
      const b: Shape["box"] = [x - half, v - 14, x + half, v + 14]; if (b[1] < 0 || b[3] > H * DOT || this.taken.some((q) => q[0] < b[2] && q[2] > b[0] && q[1] < b[3] && q[3] > b[1])) continue;
      this.taken.push(b); g.lineWidth = 7; g.strokeStyle = INK; g.strokeText(text, x, v); g.fillStyle = color; g.fillText(text, x, v); return;
    }
  }
}
