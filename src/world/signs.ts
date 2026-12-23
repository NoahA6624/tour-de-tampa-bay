import * as THREE from "three";
import type { Course } from "../sim/course";
import type { Heights } from "./ground";
import { at, Shape } from "./instances";
import { waveNormals } from "./noise";
import type { Farm } from "./farm";
import { fitLogo, logo } from "./logos";
import { sponsorsFor } from "./sponsors";
import { type Prop, propTile } from "./props";
import type { Piece } from "./stream";

export interface Sign { /** Name, board color and lettering color. */ t: string; b: string; f: string; /** 0 on a wall, 1 on a tall pole, 2 low by the ground, 3 letters on a masonry entrance wall, 4 a street name on a post, 5 a traffic sign on a post. */ k: 0 | 1 | 2 | 3 | 4 | 5; /** Second line, wall color and cap color of an entrance wall. */ u?: string; m?: string; q?: string; x: number; y: number; z: number; /** Which way it faces. */ a: number; w: number; h: number }
export interface Canopy { p: number[]; y: number; h: number; c: string; n: string }
export interface Ground { t: string; p: number[]; y: number; /** Color of a plain surface or a lot. */ c?: string; /** Triangles of a lot, laid over the ground. */ m?: number[] }
export interface Scenery extends Farm {
  signs: Sign[]; canopies: Canopy[]; grounds: Ground[]; towers: [number, number, number, string][];
  surfaces: [number, number, "brick" | "trail"][]; /** Stretches on a one-way carriageway: from km, to km, with (1) or against (-1) its traffic. */ oneWay?: [number, number, 1 | -1][]; /** Drives the map runs through a newer building: road, first and last point to leave out. */ cuts?: [number, number, number][]; lights: [number, number, Light][]; billboards: [number, number][]; landmarks: string[]; props?: Prop[];
}
export type Light = "globe" | "mast" | "wood" | "wild";

const TILE = 200, std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o), CELL_W = 512, CELL_H = 160, SCRIPT = ["900 'Arial Narrow', Arial, sans-serif", "800 Georgia, serif", "italic 800 Georgia, serif", "800 'Trebuchet MS', sans-serif", "900 Arial, sans-serif"];
export const painted = () => std({ vertexColors: true, roughness: 0.7 });
const luma = (h: string) => { const c = new THREE.Color(h); return c.r * 0.3 + c.g * 0.6 + c.b * 0.1; };

/** Corners of a stop sign on a board of width 1, going round from the right. */
const OCTAGON = Array.from({ length: 8 }, (_, i) => { const t = ((i + 0.5) * Math.PI) / 4, r = 0.5 / Math.cos(Math.PI / 8); return [Math.cos(t) * r, Math.sin(t) * r]; }), isStop = (s: Sign) => s.k === 5 && s.t === "STOP";

/** Fills one cell of the sheet: the name, or the real logo when there is a file for it. */
function letter(g: CanvasRenderingContext2D, s: Sign, x: number, y: number) {
  if (s.k === 3) {                                         // raised letters on stucco, with an optional line below
    const k = CELL_W / CELL_H / (s.w / s.h); g.fillStyle = s.b; g.fillRect(x, y, CELL_W, CELL_H); g.save(); g.translate(x + CELL_W / 2, y + CELL_H / 2); g.scale(k, 1);
    const line = (t: string, px0: number, dy: number, font: string) => { let px = px0; do { g.font = font.replace("#", String(px)); px -= 2; } while (px > 12 && g.measureText(t).width > (CELL_W * 0.86) / k); g.fillStyle = "rgba(0,0,0,.28)"; g.fillText(t, 2, dy + 3); g.fillStyle = s.f; g.fillText(t, 0, dy); };
    line(s.t, s.u ? 74 : 92, s.u ? -26 : 2, "600 #px Georgia, 'Times New Roman', serif"); if (s.u) line(s.u, 34, 44, "500 #px Georgia, 'Times New Roman', serif"); g.restore(); return;
  }
  if (isStop(s)) {
    g.fillStyle = "#b3202a"; g.fillRect(x, y, CELL_W, CELL_H); g.save(); g.translate(x + CELL_W / 2, y + CELL_H / 2); g.scale(CELL_W / CELL_H, 1); g.beginPath(); for (const [a, b] of OCTAGON) g.lineTo(a * CELL_H * 0.93, b * CELL_H * 0.93); g.closePath(); g.strokeStyle = "#f6f5f1"; g.lineWidth = 5; g.stroke();
    g.fillStyle = "#f6f5f1"; g.font = "900 58px 'Arial Narrow', Arial, sans-serif"; g.fillText("STOP", 0, 3, CELL_H * 0.76); g.restore(); return;
  }
  const pad = 10, seed = [...s.t].reduce((a, c) => a + c.charCodeAt(0), 0), font = SCRIPT[seed % SCRIPT.length], k = CELL_W / CELL_H / (s.w / s.h);    // undo the stretch of the panel
  g.fillStyle = s.b; g.fillRect(x, y, CELL_W, CELL_H); g.strokeStyle = s.f; g.globalAlpha = 0.5; g.lineWidth = 3; g.strokeRect(x + 6, y + 6, CELL_W - 12, CELL_H - 12); g.globalAlpha = 1; g.fillStyle = s.f;
  const words = s.t.split(" "), wide = s.w / s.h > 4.5 || words.length < 2; let lines = [s.t];
  if (!wide) { let best = 1e9; for (let i = 1; i < words.length; i++) { const l = [words.slice(0, i).join(" "), words.slice(i).join(" ")], m = Math.max(l[0].length, l[1].length); if (m < best) { best = m; lines = l; } } }
  g.save(); g.translate(x + CELL_W / 2, y + CELL_H / 2); g.scale(k, 1); const max = (CELL_W - pad * 4) / k; let px = lines.length > 1 ? 66 : 104;
  do { g.font = font.replace(/(\d+) /, `$1 ${px}px `); px -= 3; } while (px > 14 && Math.max(...lines.map((l) => g.measureText(l).width)) > max);
  lines.forEach((l, i) => g.fillText(l, 0, (i - (lines.length - 1) / 2) * 68 + 4)); g.restore();
}

function signTile(list: Sign[]): THREE.Object3D {
  const cols = 2, rows = Math.ceil(list.length / cols), c = document.createElement("canvas"); c.width = CELL_W * cols; c.height = CELL_H * rows; const g = c.getContext("2d")!; g.textAlign = "center"; g.textBaseline = "middle";
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], frame = new Shape(); let bones = 0;
  const box = (w: number, h: number, d: number, col: string | number, m: THREE.Matrix4) => { frame.add(new THREE.BoxGeometry(w, h, d), col, m); bones++; };
  list.forEach((s, i) => {
    const cx = (i % cols) * CELL_W, cy = Math.floor(i / cols) * CELL_H; letter(g, s, cx, cy);
    void logo(s.t).then((p) => { if (!p) return; g.fillStyle = luma(s.b) > 0.5 ? s.b : "#ffffff"; g.fillRect(cx, cy, CELL_W, CELL_H); g.save(); const k = CELL_W / CELL_H / (s.w / s.h); g.translate(cx + CELL_W / 2, cy + CELL_H / 2); g.scale(k, 1); fitLogo(g, p, 0, 0, (CELL_W * 0.9) / k, CELL_H * 0.84); g.restore(); tex.needsUpdate = true; });
    const y = s.k === 0 ? s.y : s.y + (s.k === 1 ? 5.6 + (s.x * 13 % 1.6 + 1.6) % 1.6 : s.k === 3 ? 0.55 + s.h / 2 : s.k === 4 ? 2.9 : s.k === 5 ? 2.2 + s.h / 2 : 0.45 + s.h / 2), nx = Math.sin(s.a), nz = Math.cos(s.a), rx = nz, rz = -nx, D = s.k === 0 ? 0.11 : s.k === 3 ? 0.26 : s.k > 3 ? 0.03 : 0.19;
    const spin = at(s.x, y, s.z, 0, s.a);
    if (isStop(s)) {                                       // the back is bare metal, as on a real one
      const o = pos.length / 3; for (const [a, b] of OCTAGON) { pos.push(s.x + rx * a * s.w + nx * D, y + b * s.h, s.z + rz * a * s.w + nz * D); nor.push(nx, 0, nz); uv.push((cx + (a + 0.5) * CELL_W) / c.width, 1 - (cy + (0.5 - b) * CELL_H) / c.height); }
      for (let j = 1; j < 7; j++) idx.push(o, o + j, o + j + 1);
      frame.add(new THREE.CylinderGeometry(0.54 * s.w, 0.54 * s.w, D * 2 - 0.02, 8).rotateY(Math.PI / 8).rotateX(Math.PI / 2), "#a9adad", spin.clone().multiply(at(0, 0, 0))); bones++;
    } else for (const side of s.k === 0 ? [1] : [1, -1]) {
      const o = pos.length / 3; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { pos.push(s.x + rx * a * side * s.w / 2 + nx * D * side, y + b * s.h / 2, s.z + rz * a * side * s.w / 2 + nz * D * side); nor.push(nx * side, 0, nz * side); uv.push((cx + (a > 0 ? CELL_W - 1 : 1)) / c.width, 1 - (cy + (b < 0 ? CELL_H - 1 : 1)) / c.height); }
      idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
    }
    const part = (w: number, h: number, d: number, col: string | number, px: number, py: number) => box(w, h, d, col, spin.clone().multiply(at(px, py, 0)));
    if (!isStop(s)) part(s.w + 0.1, s.h + 0.1, D * 2 - 0.02, luma(s.b) > 0.7 ? "#8a8d8f" : "#26292b", 0, 0);
    if (s.k === 1) { const H = y - s.y - s.h / 2; if (s.w > 2.8) for (const u of [-0.32, 0.32]) part(0.16, H + 0.4, 0.16, "#d5d6d3", u * s.w, -s.h / 2 - H / 2); else part(0.24, H + 0.4, 0.24, "#c9cac6", 0, -s.h / 2 - H / 2); part(s.w * 0.86, 0.5, 0.2, "#eceae2", 0, -s.h / 2 - 0.45); }
    if (s.k > 3) part(0.07, y - s.y + s.h / 2, 0.05, "#a9adad", 0, (s.y - y - s.h / 2) / 2 + s.h / 2);
    if (s.k === 3) {                                       // wall, base course, cap and a pier at each end
      const wall = s.m ?? s.b, cap = s.q ?? "#f4f2ec", low = -s.h / 2 - 0.55; part(s.w + 0.6, s.h + 0.75, 0.48, wall, 0, -0.15); part(s.w + 0.9, 0.5, 0.75, cap, 0, low + 0.2); part(s.w + 0.8, 0.14, 0.7, cap, 0, s.h / 2 + 0.3);
      for (const u of [-1, 1]) { const px = u * (s.w / 2 + 0.6), H = s.h + 1.25; part(0.8, H, 0.8, wall, px, low + H / 2); part(1.02, 0.18, 1.02, cap, px, low + H + 0.09); part(0.62, 0.2, 0.62, cap, px, low + H + 0.28); }
    }
    if (s.k === 2) { part(s.w + 0.5, 0.75, 0.7, "#a8927a", 0, -s.h / 2 - 0.2); for (const u of [-1, 1]) part(0.42, s.h + 0.7, 0.6, "#cdbb9c", (u * (s.w + 0.4)) / 2, 0); }
  });
  const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); q.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); q.setIndex(idx);
  // Lit from inside, so names stay readable on the shaded side of the street.
  const o = new THREE.Group(), face = new THREE.Mesh(q, std({ map: tex, roughness: 0.5, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.16 })); o.add(face);
  if (bones) { const f = new THREE.Mesh(frame.build(), painted()); f.castShadow = true; f.receiveShadow = true; o.add(f); } return o;
}

/** Filling-station roofs and other roofs on columns, with pumps underneath. */
function canopyTile(list: Canopy[]): THREE.Object3D {
  const s = new Shape();
  for (const c of list) {
    const v: THREE.Vector2[] = []; for (let i = 0; i < c.p.length; i += 2) v.push(new THREE.Vector2(c.p[i], c.p[i + 1])); slab(s, v, c.y + c.h, c.y + c.h + (c.n ? 0.95 : 0.3), c.n ? `#${c.c}` : "#e9e7e0", "#dcdad3");
    if (c.n) slab(s, grow(v, 0.03), c.y + c.h + 0.3, c.y + c.h + 0.62, "#ffffff", "#dcdad3");
    let ux = 1, uz = 0, L = 0; v.forEach((p, i) => { const q = v[(i + 1) % v.length], l = p.distanceTo(q); if (l > L) { L = l; ux = (q.x - p.x) / l; uz = (q.y - p.y) / l; } });
    const a = v.map((p) => p.x * ux + p.y * uz), b = v.map((p) => -p.x * uz + p.y * ux), a0 = Math.min(...a), a1 = Math.max(...a), b0 = Math.min(...b), b1 = Math.max(...b), n = Math.max(2, Math.round((a1 - a0) / 8)), rows = b1 - b0 > 9 ? [0.25, 0.75] : [0.5];
    for (let i = 0; i < n; i++) for (const r of rows) { const u = a0 + ((i + 0.5) / n) * (a1 - a0), w = b0 + r * (b1 - b0), x = u * ux - w * uz, z = u * uz + w * ux; s.add(new THREE.BoxGeometry(0.34, c.h, 0.34), 0xf0efea, at(x, c.y + c.h / 2, z)); if (c.n) s.add(new THREE.BoxGeometry(0.7, 1.7, 0.5), `#${c.c}`, at(x + ux * 1.3, c.y + 1, z + uz * 1.3, 0, -Math.atan2(uz, ux))).add(new THREE.BoxGeometry(2.6, 0.18, 1.2), 0xbdbab2, at(x + ux * 0.6, c.y + 0.1, z + uz * 0.6, 0, -Math.atan2(uz, ux))); }
  }
  const m = new THREE.Mesh(s.build(), painted()); m.castShadow = m.receiveShadow = true; return m;
}

export const grow = (v: THREE.Vector2[], d: number) => { const c = v.reduce((a, p) => a.add(p), new THREE.Vector2()).divideScalar(v.length); return v.map((p) => { const q = p.clone().sub(c), l = q.length() || 1; return p.clone().addScaledVector(q, d / l); }); };
/** A flat slab over an outline, with sides. */
export function slab(s: Shape, v: THREE.Vector2[], y0: number, y1: number, side: THREE.ColorRepresentation, top: THREE.ColorRepresentation = side) {
  if (v.length < 3) return; const cw = THREE.ShapeUtils.isClockWise(v), w = cw ? v.slice().reverse() : v, tri = THREE.ShapeUtils.triangulateShape(w, []);
  for (const [y, up] of [[y1, 1], [y0, -1]] as const) { const p: number[] = []; for (const [a, b, c] of tri) for (const i of up > 0 ? [a, c, b] : [a, b, c]) p.push(w[i].x, y, w[i].y); const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); s.add(g, up > 0 ? top : side); }
  const p: number[] = []; for (let i = 0; i < w.length; i++) { const a = w[i], b = w[(i + 1) % w.length]; p.push(a.x, y0, a.y, a.x, y1, a.y, b.x, y1, b.y, a.x, y0, a.y, b.x, y1, b.y, b.x, y0, b.y); } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); s.add(g, side);
}

/** The outline with its corners cut, so a few noted points make a natural shore. */
const rounded = (v: THREE.Vector2[]) => v.flatMap((p, i) => { const n = v[(i + 1) % v.length]; return [p.clone().lerp(n, 0.25), p.clone().lerp(n, 0.75)]; });
/** Still fresh water: dark, and mirroring the sky at a low angle. */
let still: THREE.MeshStandardMaterial | null = null;
const pondWater = () => {
  if (still) return still;
  const waves = waveNormals(); waves.wrapS = waves.wrapT = THREE.RepeatWrapping;
  return (still = std({ color: 0x26352f, roughness: 0.07, metalness: 0, normalMap: waves, normalScale: new THREE.Vector2(0.05, 0.05), envMapIntensity: 1.25 }));
};
/** Tennis and basketball courts, diamonds, pools, playgrounds, putting greens and bunkers. */
function groundTile(list: Ground[]): THREE.Object3D {
  const water = new Shape();
  const s = new Shape(), COLOR: Record<string, number> = { tennis: 0x6a9468, pickleball: 0x35718f, basketball: 0x8b4a3a, shuffleboard: 0x3e7a5a, pool: 0x3fb6cf, playground: 0xc9a77c, green: 0x6a9147, tee: 0x5c7f3e, bunker: 0xe2d3ab, sand: 0xe6d9b6, beachvolleyball: 0xe2d3ab, baseball: 0x5b733b, softball: 0x5b733b, soccer: 0x5b793c, skateboard: 0xb7b4ac };
  for (const q of list) {
    const v: THREE.Vector2[] = []; for (let i = 0; i < q.p.length; i += 2) v.push(new THREE.Vector2(q.p[i], q.p[i + 1]));
    let ux = 1, uz = 0, L = 0; v.forEach((p, i) => { const n = v[(i + 1) % v.length], l = p.distanceTo(n); if (l > L) { L = l; ux = (n.x - p.x) / l; uz = (n.y - p.y) / l; } });
    const a = v.map((p) => p.x * ux + p.y * uz), b = v.map((p) => -p.x * uz + p.y * ux), A = [Math.min(...a), Math.max(...a)], B = [Math.min(...b), Math.max(...b)], y = q.y + 0.07, rot = -Math.atan2(uz, ux), W = A[1] - A[0], D = B[1] - B[0];
    const P = (u: number, w: number, h: number, ry = 0) => at(u * ux - w * uz, y + h, u * uz + w * ux, 0, rot + ry), box = (u: number, w: number, h: number, sx: number, sy: number, sz: number, c: number) => s.add(new THREE.BoxGeometry(sx, sy, sz), c, P(u, w, h)), base = COLOR[q.t] ?? 0x5b733b;
    const mid = [(A[0] + A[1]) / 2, (B[0] + B[1]) / 2], fence = (c: number, h: number) => { for (let i = 0; i < v.length; i++) { const p = v[i], n = v[(i + 1) % v.length], l = p.distanceTo(n), k = Math.max(1, Math.round(l / 3)); for (const e of [0.05, h]) s.add(new THREE.BoxGeometry(l, 0.05, 0.05), c, at((p.x + n.x) / 2, y + e, (p.y + n.y) / 2, 0, -Math.atan2(n.y - p.y, n.x - p.x))); for (let j = 0; j < k; j++) s.add(new THREE.BoxGeometry(0.06, h, 0.06), c, at(p.x + ((n.x - p.x) * j) / k, y + h / 2, p.y + ((n.y - p.y) * j) / k)); } };
    if (q.m) {
      // Edges used by one tile only are the outline: a short slope runs from there to the ground. Painted lines are too thin to need one.
      const m = q.m, key = (i: number, j: number) => `${m[i]},${m[i + 2]},${m[j]},${m[j + 2]}`, edges = new Map<string, [number, number]>(), all = [...m];
      for (let i = 0; i < m.length; i += 9) for (const [a, b] of [[i, i + 3], [i + 3, i + 6], [i + 6, i]]) if (!edges.delete(key(b, a))) edges.set(key(a, b), [a, b]);
      if (Math.min(W, D) > 6) {
        const out = new Map<string, THREE.Vector2>(), id = (i: number) => `${m[i]},${m[i + 2]}`;
        for (const [a, b] of edges.values()) { const n = new THREE.Vector2(m[a + 2] - m[b + 2], m[b] - m[a]).normalize(); for (const i of [a, b]) out.set(id(i), (out.get(id(i)) ?? new THREE.Vector2()).add(n)); }
        const low = (i: number) => { const n = out.get(id(i))!.clone().normalize(); return [m[i] + n.x * 1.4, m[i + 1] - 0.36, m[i + 2] + n.y * 1.4]; };
        for (const [a, b] of edges.values()) { const A = m.slice(a, a + 3), B = m.slice(b, b + 3); all.push(...A, ...low(a), ...low(b), ...A, ...low(b), ...B); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(all, 3)); g.computeVertexNormals(); s.add(g, `#${q.c}`); continue; }
    if (q.t === "plain") { slab(s, v, q.y - 0.5, y - 0.035, `#${q.c ?? "d9d4c6"}`); continue; }
    if (q.t === "pond") { const bank = rounded(rounded(v)); slab(s, grow(bank, 0.8), q.y - 1.5, q.y + 0.03, 0x5b6a3e); slab(water, bank, q.y - 1.5, q.y + 0.08, 0xffffff); continue; }
    if (q.t === "sand") { slab(s, v, q.y - 1.2, y - 0.02, base); continue; }
    slab(s, v, q.y - 0.7, y, q.t === "pool" ? 0xe8e4da : base, base);
    if (q.t === "pool") { slab(s, grow(v, 0.6), q.y - 0.5, y - 0.03, 0xe1dccf); continue; }
    if (q.t === "tennis" || q.t === "pickleball") {
      const cl = q.t === "tennis" ? 23.8 : 13.4, cw = q.t === "tennis" ? 11 : 6.1, swap = !(W >= cl) || (Math.round(W / (cw + 6)) > 1 && D >= cl), nU = Math.max(1, Math.floor(W / ((swap ? cw : cl) + 5))), nW = Math.max(1, Math.floor(D / ((swap ? cl : cw) + 5)));
      for (let i = 0; i < nU; i++) for (let j = 0; j < nW; j++) {
        const u = A[0] + ((i + 0.5) / nU) * W, w = B[0] + ((j + 0.5) / nW) * D, line = (x: number, z: number, l: number, t: number, c = 0xf2f2ee, h = 0.012, sy = 0.02) => (swap ? box(u + z, w + x, h, t, sy, l, c) : box(u + x, w + z, h, l, sy, t, c));
        line(0, 0, cl, cw, q.t === "tennis" ? 0x2f64ad : 0x6b4f8a, 0, 0.02); for (const z of [-cw / 2, cw / 2, -cw * 0.375, cw * 0.375]) line(0, z, cl, 0.07); for (const x of [-cl / 2, cl / 2, -cl * 0.27, cl * 0.27]) line(x, 0, 0.07, cw * (Math.abs(x) < cl * 0.4 ? 0.75 : 1)); line(0, 0, cl * 0.54, 0.07);
        line(0, 0, 0.03, cw + 1.6, 0x4a5357, 0.5, 0.86); line(0, 0, 0.05, cw + 1.6, 0xffffff, 0.95, 0.07);
      }
      fence(0x1f3b2c, 3);
    } else if (q.t === "basketball") {
      const l = Math.max(W, D), side = W >= D; for (const e of [-1, 1]) { const o = e * (l / 2 - 1), X = (r: number, t: number) => (side ? [mid[0] + r, mid[1] + t] : [mid[0] + t, mid[1] + r]), b1 = X(o, 0), b2 = X(o - e * 1.1, 0), b3 = X(o - e * 1.5, 0), k = X(o - e * 3, 0); box(b1[0], b1[1], 1.6, 0.14, 3.2, 0.14, 0x3a3f42); box(b2[0], b2[1], 3.4, side ? 0.06 : 1.8, 1.05, side ? 1.8 : 0.06, 0xf4f4f0); s.add(new THREE.TorusGeometry(0.23, 0.025, 6, 14).rotateX(Math.PI / 2), 0xe2571e, P(b3[0], b3[1], 3.05)); box(k[0], k[1], 0.012, side ? 5.8 : 4.9, 0.02, side ? 4.9 : 5.8, 0x355a7c); } box(mid[0], mid[1], 0.014, side ? 0.07 : W, 0.02, side ? D : 0.07, 0xf2f2ee);
    } else if (q.t === "baseball" || q.t === "softball") {
      // The home plate corner is the sharpest one; dirt infield, foul lines and a backstop.
      let best = 0, bi = 0; v.forEach((p, i) => { const e = v[(i + v.length - 1) % v.length].clone().sub(p), f = v[(i + 1) % v.length].clone().sub(p), g = Math.min(e.length(), f.length()) * (e.normalize().dot(f.normalize()) > -0.5 ? 1 : 0); if (g > best) { best = g; bi = i; } });
      const h = v[bi], c = v.reduce((o, p) => o.add(p), new THREE.Vector2()).divideScalar(v.length), d = c.clone().sub(h).normalize(), size = Math.min(29, best * 0.5), infield = Array.from({ length: 15 }, (_, i) => { const t = (i / 14 - 0.5) * 1.6; return new THREE.Vector2(h.x + (d.x * Math.cos(t) - d.y * Math.sin(t)) * size * 1.35, h.y + (d.x * Math.sin(t) + d.y * Math.cos(t)) * size * 1.35); });
      slab(s, [h, ...infield], q.y - 0.4, y + 0.02, 0xb98256); for (const t of [-1, 0, 1]) { const a2 = Math.atan2(d.y, d.x) + t * 0.9 + Math.PI, x = h.x + Math.cos(a2) * 4, z = h.y + Math.sin(a2) * 4; s.add(new THREE.BoxGeometry(5, 0.07, 0.07), 0x5a6166, at(x, y + 5, z, 0, -a2 + Math.PI / 2)); for (const o of [-2.4, 2.4]) s.add(new THREE.BoxGeometry(0.09, 5, 0.09), 0x5a6166, at(x - Math.sin(a2) * o, y + 2.5, z + Math.cos(a2) * o)); }
      for (const t of [-0.75, 0.75]) for (const r of [size * 0.6, size * 2.1]) lights(s, h.x + (d.x * Math.cos(t * 1.25) - d.y * Math.sin(t * 1.25)) * r, y, h.y + (d.x * Math.sin(t * 1.25) + d.y * Math.cos(t * 1.25)) * r, 20, Math.atan2(d.x, d.y));
    } else if (q.t === "soccer") { const side = W >= D, l = Math.max(W, D); for (const e of [-1, 1]) { const u = side ? mid[0] + (e * l) / 2 - e : mid[0], w = side ? mid[1] : mid[1] + (e * l) / 2 - e; box(u, w, 2.4, side ? 0.12 : 7.3, 0.12, side ? 7.3 : 0.12, 0xffffff); for (const t of [-3.65, 3.65]) box(side ? u : u + t, side ? w + t : w, 1.2, 0.12, 2.4, 0.12, 0xffffff); } }
    else if (q.t === "beachvolleyball") { box(mid[0], mid[1], 2, 0.03, 0.9, 9, 0x2a2f33); for (const t of [-4.6, 4.6]) box(mid[0], mid[1] + t, 1.25, 0.12, 2.5, 0.12, 0xd8d8d2); }
    else if (q.t === "playground") {
      const c = [0xd8432e, 0x2b76b9, 0xf2b632, 0x3b9a58]; for (let i = 0; i < 2; i++) { const u = mid[0] + (i - 0.5) * Math.min(6, W * 0.4), w = mid[1]; for (const x of [-1, 1]) for (const z of [-1, 1]) box(u + x, w + z, 1.6, 0.12, 3.2, 0.12, c[(i + 1) % 4]); box(u, w, 1.4, 2.1, 0.12, 2.1, 0xb9b4a8); s.add(new THREE.ConeGeometry(1.8, 1.1, 4).rotateY(Math.PI / 4), c[i * 2], P(u, w, 3.7)); s.add(new THREE.BoxGeometry(0.7, 0.08, 3.4), c[(i + 2) % 4], P(u, w + 2.5, 0.75).multiply(at(0, 0, 0, 0.42))); }
      for (const x of [-1.9, 1.9]) box(mid[0] + x, mid[1] - Math.min(5, D * 0.35), 1.2, 0.1, 2.4, 0.1, 0x2b76b9); box(mid[0], mid[1] - Math.min(5, D * 0.35), 2.4, 4, 0.1, 0.1, 0x2b76b9); for (const x of [-0.8, 0.8]) box(mid[0] + x, mid[1] - Math.min(5, D * 0.35), 0.55, 0.45, 0.05, 0.2, 0x202020);
    } else if (q.t === "green") { s.add(new THREE.CylinderGeometry(0.02, 0.02, 2.3, 5), 0xf4f4ee, P(mid[0], mid[1], 1.15)); s.add(new THREE.BoxGeometry(0.62, 0.4, 0.02), 0xd8342a, P(mid[0] + 0.32, mid[1], 2.1)); }
  }
  const m = new THREE.Mesh(s.build(), painted()); m.receiveShadow = true; m.castShadow = true;
  if (list.some((q) => q.t === "pond")) {
    const g = water.build(), p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / 19; uv[i * 2 + 1] = -p.getZ(i) / 19; }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); const w = new THREE.Mesh(g, pondWater()); w.receiveShadow = true; m.add(w);
  }
  return m;
}
/** A floodlight mast facing along `a`. */
export function lights(s: Shape, x: number, y: number, z: number, h: number, a: number) { s.add(new THREE.CylinderGeometry(0.16, 0.34, h, 7), 0x9aa0a3, at(x, y + h / 2, z)); const o = at(x, y + h, z, 0, a); for (let r = 0; r < 3; r++) { s.add(new THREE.BoxGeometry(4.4, 0.1, 0.12), 0x6d7376, o.clone().multiply(at(0, r * 0.9 - 0.9, 0.1))); for (let i = -3; i <= 3; i++) s.add(new THREE.BoxGeometry(0.5, 0.55, 0.3), 0xf3f1e6, o.clone().multiply(at(i * 0.62, r * 0.9 - 0.9, 0.3))); } }

function tower([x, z, h, kind]: [number, number, number, string], y: number): THREE.Object3D {
  const s = new Shape();
  if (kind === "control") { s.add(new THREE.BoxGeometry(5, h - 3.5, 5), 0xe8e4da, at(x, y + (h - 3.5) / 2, z)).add(new THREE.CylinderGeometry(4.4, 3.5, 3, 8), 0x2f4a55, at(x, y + h - 2, z)).add(new THREE.CylinderGeometry(4.8, 4.8, 0.4, 8), 0xf2f0ea, at(x, y + h - 0.3, z)); }
  else if (kind === "observation") { for (const a of [-2, 2]) for (const b of [-2, 2]) s.add(new THREE.BoxGeometry(0.3, h, 0.3), 0x8a7355, at(x + a, y + h / 2, z + b)); for (let q = 3; q < h; q += 3) s.add(new THREE.BoxGeometry(4.6, 0.2, 4.6), 0x9b8362, at(x, y + q, z)); s.add(new THREE.ConeGeometry(3.7, 2, 4).rotateY(Math.PI / 4), 0x6b5a45, at(x, y + h + 1, z)); }
  else { const w = Math.min(1.2, h * 0.018), n = Math.ceil(h / 3), col = (i: number) => (Math.floor((i / n) * 7) % 2 ? 0xf0f0ec : 0xc7382c); for (let i = 0; i < n; i++) { const y0 = y + (i * h) / n, H = h / n; for (let k = 0; k < 3; k++) { const a = (k * 2 * Math.PI) / 3, b = a + (2 * Math.PI) / 3, px = Math.cos(a) * w, pz = Math.sin(a) * w, qx = Math.cos(b) * w, qz = Math.sin(b) * w, l = Math.hypot(qx - px, qz - pz); s.add(new THREE.BoxGeometry(0.12, H, 0.12), col(i), at(x + px, y0 + H / 2, z + pz)); s.add(new THREE.BoxGeometry(Math.hypot(l, H), 0.05, 0.05), col(i), at(x + (px + qx) / 2, y0 + H / 2, z + (pz + qz) / 2, 0, -Math.atan2(qz - pz, qx - px)).multiply(at(0, 0, 0, 0, 0, (i % 2 ? 1 : -1) * Math.atan2(H, l)))); } } s.add(new THREE.SphereGeometry(0.3, 6, 5), 0xff3b2a, at(x, y + h + 0.3, z)); }
  const m = new THREE.Mesh(s.build(), painted()); m.castShadow = true; return m;
}

/** Large hoarding on a single steel post, one picture on each face. */
function hoarding(course: Course, hts: Heights, s: number, side: number, n: number): Piece {
  const p = course.pose(s), u = side * (course.d.roadHalfWidth + 13), x = p.x - p.tz * u, z = p.z + p.tx * u, y = Math.max(hts.at(x, z), 0);
  return { x, z, r: 9, own: true, mirror: true, make: () => {
    const list = sponsorsFor(course.d.city).filter((q) => q.name !== "TOUR OF TAMPA BAY"), o = new THREE.Group(), sh = new Shape(), W = 14.6, H = 4.3, Y = 9.5;
    sh.add(new THREE.CylinderGeometry(0.42, 0.5, Y, 10), 0x7c8285, at(0, Y / 2 - 1, 0)).add(new THREE.BoxGeometry(W * 0.9, 0.3, 0.5), 0x6a7073, at(0, Y - H / 2 - 0.4, 0)).add(new THREE.BoxGeometry(W + 0.3, H + 0.3, 0.7), 0x3a3f42, at(0, Y, 0)).add(new THREE.BoxGeometry(W, 0.08, 1.1), 0x8d9396, at(0, Y - H / 2 - 0.35, 0));
    const f = new THREE.Mesh(sh.build(), painted()); f.castShadow = true; o.add(f);
    [0, 1].forEach((k) => {
      const q = list[(n * 2 + k) % list.length], c = document.createElement("canvas"); c.width = 1024; c.height = 304; const g = c.getContext("2d")!, t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = q.bg; g.fillRect(0, 0, 1024, 304); g.fillStyle = q.fg; let px = 170; const font = q.font ?? "900 Arial, sans-serif"; do { g.font = font.replace(/(\d+) /, `$1 ${px}px `); px -= 4; } while (g.measureText(q.name).width > 900); g.fillText(q.name, 512, 158);
      void logo(q.name).then((i) => { if (!i) return; g.fillStyle = q.logoBg ?? q.bg; g.fillRect(0, 0, 1024, 304); fitLogo(g, i, 512, 152, 900, 250); t.needsUpdate = true; });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), std({ map: t, roughness: 0.6 })); m.position.set(0, Y, k ? -0.37 : 0.37); m.rotation.y = k ? Math.PI : 0; o.add(m);
    });
    o.position.set(x, y, z); o.rotation.y = Math.atan2(-p.tx, -p.tz) + side * 0.18; return o;
  } };
}

function tiles<T>(list: T[], where: (t: T) => [number, number], make: (l: T[]) => THREE.Object3D, reach: number): Piece[] {
  const m = new Map<string, T[]>(); for (const t of list) { const [x, z] = where(t), k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`; (m.get(k) ?? m.set(k, []).get(k)!).push(t); }
  return [...m].map(([k, l]) => { const [a, b] = k.split(",").map(Number); return { x: (a + 0.5) * TILE, z: (b + 0.5) * TILE, r: TILE * 0.7 - reach, own: true, make: () => make(l) }; });
}
/** Everything that gives a street its name: shop signs, station canopies, hoardings, courts, pools and masts. Signs load at 550 m, the rest at the usual distance. */
export function buildScenery(sc: Scenery, course: Course, hts: Heights): Piece[] {
  return [...tiles(sc.signs, (s) => [s.x, s.z], signTile, 250), ...tiles(sc.canopies, (c) => [c.p[0], c.p[1]], canopyTile, 0), ...tiles(sc.props ?? [], (p) => [p.x, p.z], propTile, 250), ...tiles(sc.grounds, (g) => [g.p[0], g.p[1]], groundTile, 200),
    ...sc.towers.map((t): Piece => ({ x: t[0], z: t[1], r: 5, own: true, make: () => tower(t, hts.at(t[0], t[1])) })), ...sc.billboards.map(([km, side], i) => hoarding(course, hts, km * 1000, side, i))];
}
