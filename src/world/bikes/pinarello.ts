import * as THREE from "three";
import type { BikeSpec, Letter } from "./build";
import { along, mm, type Band, type P2, type Section, type Stop } from "./loft";
import { CASSETTE } from "./parts";
import { INK, ink, text, type Art, type Color, type Skin } from "./skin";
import type { RimArt, Wheel } from "./wheels";

/**
 * Pinarello: Dogma F and Bolide F TT, on the Scope wheels of Netcompany Ineos.
 * Geometry: charts on pinarello.com, December 2026. Outlines were read off the maker's side views, scaled by the wheelbase:
 * the Dogma from a 53, moved to a 55; the Bolide from a 550, moved to a 520. Widths across the bike are estimates.
 */
const FRAME = ink("frame"), BLACK = INK.black;
/** The second colors are fixed: of the ten teams only Ybor City rides Pinarello, and the accent it hands over for a cream frame is black. Both also suit the catalogue's wine red and navy. */
const RED = ink("#c8202f"), BLUE = ink("#17479e"), CREAM = "#f6f1e4";
const foil = (w: number, more: Partial<Section> = {}) => ({ w, nose: 0.36, back: 5, taper: 0.62, ...more });
/** A tube between a front and a back edge. Unlike `outline` it allows for the widest point, so both edges lie exactly where they were measured. */
const edges = (front: P2[], back: P2[], s: (Omit<Section, "d"> & { x?: number })[]): Stop[] => front.map((f, i) => {
  const b = back[i], q = s[Math.min(i, s.length - 1)], d = Math.hypot(f[0] - b[0], f[1] - b[1]), k = q.nose ?? 0.5;
  return { ...q, d, at: [q.x ?? 0, f[1] + (b[1] - f[1]) * k, f[0] + (b[0] - f[0]) * k], face: [0, (f[1] - b[1]) / d, (f[0] - b[0]) / d] };
});

// ---------------------------------------------------------------- lettering
/** Square, rounded letters drawn with one pen, for DOGMA and SCOPE. Each fills a box of 1 by 1. */
const PEN: Record<string, string> = {
  D: "M.16 0H.66Q1 0 1 .36V.64Q1 1 .66 1H0V.42", O: "M.32 0H.68Q1 0 1 .34V.66Q1 1 .68 1H.32Q0 1 0 .66V.34Q0 0 .32 0Z", G: "M1 0H.32Q0 0 0 .34V.66Q0 1 .32 1H1V.52H.5", M: "M0 1V0L.5 .72L1 0V1", A: "M0 0H.66Q1 0 1 .34V1M1 .58H0V1",
  S: "M1 0H.26Q0 0 0 .25T.26 .5H.74Q1 .5 1 .75T.74 1H0", C: "M1 0H.34Q0 0 0 .34V.66Q0 1 .34 1H1", P: "M0 1V0H.7Q1 0 1 .28T.7 .56H.24", E: "M1 0H0V1H1M0 .5H.84",
};
const penned = (g: CanvasRenderingContext2D, word: string, x: number, y: number, w: number, h: number, o: { line: number; slant: number; gap: number; color: string }) => {
  const lean = Math.tan((o.slant * Math.PI) / 180) * h, n = word.length, box = (w - lean - o.gap * (n - 1)) / n, t = o.line, all = new Path2D(); g.save(); g.translate(x, y); g.transform(1, 0, -lean / h, 1, lean, 0); g.strokeStyle = o.color; g.lineWidth = t; g.lineJoin = "round"; g.lineCap = "butt";
  [...word].forEach((c, i) => all.addPath(new Path2D(PEN[c]), new DOMMatrix([box - t, 0, 0, h - t, i * (box + o.gap) + t / 2, t / 2]))); g.stroke(all); g.restore();
};
const dogma = (key: string, w: number, h: number, c: Color): Art => ({ key, w, h, draw: (g, W, H, css) => penned(g, "DOGMA", 0, 0, W, H, { line: H * 0.25, slant: 14, gap: H * 0.2, color: css(c) }) });
/** The wide PiNARELLO with its small i. */
const name = (key: string, w: number, h: number, c: Color) => text(key, "PiNARELLO", w, h, c, { font: "900 100px Arial", slant: 9, gap: 1 });
/** `turn` stands a mark upright on a tube whose lettering runs along it. */
const sign = (key: string, w: number, h: number, c: Color, d: string, turn = 0): Art => ({ key, w, h, draw(g, W, H, css) { g.scale(W / 100, H / 100); g.translate(50, 50); g.rotate((turn * Math.PI) / 2); g.translate(-50, -50); g.fillStyle = css(c); g.fill(new Path2D(d), "evenodd"); } });
/** The P with its torn flag, on the nose and the fork tips. */
const flagP = (key: string, w: number, h: number, c: Color, turn = 0) => sign(key, w, h, c, "M0 26Q36 -2 74 2Q102 6 99 28Q95 50 60 60L66 48Q82 40 82 27Q81 15 60 14Q30 13 0 26ZM44 24L60 26L54 44L62 42L52 58L60 58L42 100L46 70L36 72L43 54L34 54Z", turn);
/** Slanted flag at the top of the seat tube with the F cut out. */
const flagF = (key: string, w: number, h: number, c: Color, turn = 0) => sign(key, w, h, c, "M0 26L100 0L62 78L10 100ZM34 36L30 48L46 45L38 74L48 72L54 56L66 53L70 42L58 44L61 36L78 31L82 23Z", turn);

// ---------------------------------------------------------------- Scope wheels
const SHELL = ink("#26272b", "raw");
/** Scope's fish scales, in rows across a strip that follows the rim. */
const scales = (g: CanvasRenderingContext2D, w: number, from: number, to: number) => { g.lineWidth = 0.9; for (let r = 0, y = from; y <= to; r++, y += 5.6) { for (let x = (r % 2) * 5; x <= w; x += 10) { g.strokeStyle = "rgba(0,0,0,.55)"; g.beginPath(); g.arc(x, y, 5.2, 0.15, Math.PI - 0.15); g.stroke(); g.strokeStyle = "rgba(205,212,220,.17)"; g.beginPath(); g.arc(x, y - 1, 5.2, 0.25, Math.PI - 0.25); g.stroke(); } } };
const scope = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color = "#f4f5f5") => penned(g, "SCOPE", x, y, w, h, { line: h * 0.24, slant: 24, gap: h * 0.22, color });
const ARTECH = text("artech", "ARTECH", 44, 9, "#8a8d91", { font: "900 100px Arial", slant: 12, gap: 6 }), SMALL = text("artechS", "ARTECH", 60, 12.5, "#d5d8da", { font: "900 100px Arial", slant: 12, gap: 3 }), WHITE = text("artechW", "ARTECH", 80, 16, "#d5d8da", { font: "900 100px Arial", slant: 12, gap: 4 });
const at = (g: CanvasRenderingContext2D, a: Art, x: number, y: number, turn = 0) => { g.save(); g.translate(x, y); g.rotate(turn); g.beginPath(); a.draw(g, a.w, a.h, (c) => c); g.restore(); };
/** A sixth of the rim: only scales, or scales with the big SCOPE, or with the glossy patch at the top. */
const strip = (key: string, depth: number, kind: "plain" | "word" | "patch"): Art => ({ key, w: (Math.PI / 3) * (313 - depth / 2), h: depth - 5, draw(g, w, h) {
  scales(g, w, 6, h - 5); if (kind === "word") scope(g, w / 2 - 84, h * 0.24, 168, 27);
  if (kind === "patch" && depth < 80) { g.fillStyle = "#08090a"; g.fillRect(w / 2 - 30, 0, 60, h); g.save(); g.beginPath(); g.rect(w / 2 - 30, h * 0.3, 60, h * 0.7); g.clip(); scales(g, w, h * 0.36, h); g.restore(); scope(g, w / 2 - 23, 8, 47, 7.5); at(g, ARTECH, w / 2 - 22, h * 0.62); }
  if (kind === "patch" && depth >= 80) { g.fillStyle = "#08090a"; g.fillRect(w / 2 - 31, 0, 62, h); at(g, SMALL, w / 2 - 6, h - 17, -Math.PI / 2); }
} });
const round = (id: string, depth: number): RimArt[] => [{ art: strip(`${id}word`, depth, "word"), at: [120, 300], up: 0.5 }, { art: strip(`${id}patch`, depth, "patch"), at: [0], up: 0.5 }, { art: strip(`${id}plain`, depth, "plain"), at: [60, 180, 240], up: 0.5 }];
/** Artech 6: 65 mm deep, 31 wide, 18 and 24 carbon spokes (scopecycling.com, December 2026). Continental GP5000 S TR in 28, Pirelli from January 2027. */
const ARTECH6 = (rear: boolean): Wheel => ({ maker: "Scope", model: "Artech 6", depth: 65, width: 31, ink: SHELL, spokes: { count: rear ? 24 : 18, blade: [3, 1.1], ink: BLACK, lacing: "mixed" }, hub: { body: 13, flange: 22 }, tyre: { wide: 28 }, valve: 180, rim: [[0, 0], [0.035, 0.52], [0.22, 0.9], [0.6, 1], [1, 0.9]],
  // Behind, the cassette needs the triangles: the lower left of the rim stays smooth.
  art: rear ? round("a6", 65).map((a, i) => (i < 2 ? a : { ...a, at: [60], side: undefined })).concat({ ...round("a6", 65)[2], at: [180, 240], side: "right" }) : round("a6", 65) });
/** Artech Tri Spoke, a prototype raced by the team since June 2026: 85 mm deep, 34 wide. The rim swells into the back of each blade. */
const TRI: Wheel = { maker: "Scope", model: "Artech Tri Spoke", depth: 87, width: 34, ink: SHELL, rim: [[0, 0], [0.01, 0.24], [0.06, 0.52], [0.2, 0.82], [0.48, 1], [0.78, 0.95], [1, 0.8]], wave: { count: -3, mm: 5, sharp: 1 }, blades: { count: 3, wide: [122, 62, 132], thick: 24, ink: SHELL }, hub: { flange: 44, body: 14 }, tyre: { wide: 28 }, valve: 116, art: round("tri", 87) };
/** Both faces of the Artech Disc read the same way: scales on the outer 80 mm, a glossy band from the hub to the top. */
const DISCFACE: Art = { key: "disc", w: 626, h: 626, draw(g, w) {
  const m = w / 2, turned = (deg: number, f: () => void) => { g.save(); g.translate(m, m); g.rotate((deg * Math.PI) / 180); f(); g.restore(); };
  for (let r = 0; r < 13; r++) { const rad = 306 - r * 6, n = 180; for (let i = 0; i < n; i++) turned(((i + (r % 2) / 2) / n) * 360, () => { g.lineWidth = 1; g.strokeStyle = "rgba(0,0,0,.5)"; g.beginPath(); g.arc(0, -rad, 5.2, 0.15, Math.PI - 0.15); g.stroke(); g.strokeStyle = "rgba(205,212,220,.16)"; g.beginPath(); g.arc(0, -rad - 1, 5.2, 0.25, Math.PI - 0.25); g.stroke(); }); }
  turned(0, () => { g.fillStyle = "#070809"; g.fillRect(-31, -300, 62, 300); at(g, WHITE, -8, -190, -Math.PI / 2); });
  // Bent around the wheel, letter by letter.
  for (const mid of [-59, 118]) for (let i = 0; i < 5; i++) turned(mid + (i - 2) * 7.1, () => penned(g, "SCOPE"[i], -20, -296, 41, 28, { line: 7, slant: 24, gap: 0, color: "#f4f5f5" }));
} };
const DISC: Wheel = { maker: "Scope", model: "Artech Disc", depth: 60, width: 28, tyre: { wide: 28 }, valve: null, disc: { left: [[20, 32], [32, 29], [48, 22], [80, 17], [150, 15], [240, 14], [313, 12.5]], right: [[20, 26], [40, 22], [60, 18], [150, 15], [240, 14], [313, 12.5]], ink: ({ turn, up }) => (up < 0.7 && Math.floor((turn + 45) / 90) % 2 ? ink("#1e1f23", "raw") : SHELL), face: { left: DISCFACE, right: DISCFACE } } };

// ---------------------------------------------------------------- Dogma F
/** The white team bike: second color on the nose, the fork and the rear ends, all with slanted edges. */
const tip: Band[] = [{ to: 0.33, ink: BLUE, slant: 24 }, { to: 0.38, ink: RED, slant: 24 }, { to: 1, ink: FRAME }], foot = (to: number): Band[] => [{ to: to - 0.05, ink: BLUE, slant: -44 }, { to, ink: RED, slant: -44 }, { to: 1, ink: FRAME }];
/** Stays and chain stays differ from side to side, as the chain only pulls on the right: that one sits lower, the left one is taller and stiffer. */
const DOGMA: BikeSpec = {
  chart: { size: "55", stack: 561.5, reach: 389.2, wheelbase: 991.5, chainstay: 408, drop: 72, head: 72.8, rake: 47, source: "pinarello.com, December 2026; wheelbase worked out from the chart" },
  frame: [
    { name: "shell", group: "frame", blend: 14, side: [0, 0, 1], paint: FRAME, ends: ["flat", "flat"], stops: along([[-41, 0, 0], [0, 0, -2], [43, 0, 0]], [{ w: 60, d: 58 }, { w: 72, d: 70 }, { w: 62, d: 60 }]) },
    // Aero-Keel: the belly that carries the down tube past the bottom bracket.
    { name: "keel", group: "frame", blend: 18, paint: FRAME, ends: ["open", "round"], stops: edges([[96, 6], [66, -26], [30, -42], [-10, -42], [-46, -30]], [[52, 48], [30, 24], [10, 8], [-14, 4], [-40, 10]], [{ w: 46, front: 2.4 }, { w: 50, front: 2.6 }, { w: 54, front: 2.8 }, { w: 50, front: 2.6 }, { w: 40 }]) },
    // The step in the upper edge hides the bottle; above it the tube is full again.
    { name: "down", group: "frame", blend: 20, paint: [{ to: 0.87, ink: FRAME, slant: -46 }, { to: 0.905, ink: BLUE, slant: -46 }, { to: 1, ink: RED }], stops: edges([[62, -28], [112, 24], [160, 88], [180, 114], [198, 138], [257, 216], [299, 272], [327, 310], [352, 343], [384, 384], [412, 424]], [[4, 28], [60, 72], [103, 131], [122, 157], [149, 175], [206, 254], [246, 311], [269, 354], [298, 384], [340, 440], [366, 476]], [foil(52, { taper: 0.86 }), foil(48, { taper: 0.84 }), foil(46, { taper: 0.8 }), foil(45, { taper: 0.74 }), foil(43, { taper: 0.6 }), foil(42, { taper: 0.6 }), foil(42, { taper: 0.6 }), foil(43, { taper: 0.72 }), foil(43, { taper: 0.74 }), foil(42, { taper: 0.8 }), foil(38)]) },
    // Narrow nose ahead of the steerer; its top slopes up to the front.
    { name: "head", group: "frame", blend: 26, ends: ["flat", "flat"], paint: RED, stops: edges([[468, 425], [462, 449], [456, 482], [443, 520], [425, 564]], [[398, 402], [380, 440], [372, 478], [366, 512], [356, 547]], [{ w: 49, nose: 0.6, front: 1.9 }, { w: 43, nose: 0.62, front: 1.8 }, { w: 38, nose: 0.62, front: 1.8 }, { w: 39, nose: 0.58, front: 1.85 }, { w: 44, nose: 0.5, front: 2 }]) },
    { name: "top", group: "frame", blend: 20, paint: [{ to: 0.57, ink: FRAME, slant: 74 }, { to: 0.61, ink: BLUE, slant: 74 }, { to: 1, ink: RED }], stops: edges([[-128, 466], [-60, 475], [50, 491], [164, 505], [262, 508], [330, 500], [400, 486]], [[-138, 498], [-62, 508], [46, 523], [164, 539], [262, 545], [345, 547], [414, 558]], [{ w: 33, nose: 0.5, back: 3.4, front: 3 }, { w: 34, back: 3.4, front: 3 }, { w: 36, back: 3.4, front: 3 }, { w: 39, back: 3.2, front: 3 }, { w: 41, back: 3, front: 3 }, { w: 42, back: 3, front: 2.6 }, { w: 40 }]) },
    { name: "seat", group: "frame", blend: 15, clear: { wheel: "rear", gap: 8 }, ends: ["open", "flat"], paint: FRAME, stops: edges([[28, 0], [10, 100], [-16, 180], [-42, 260], [-65, 330], [-85, 390], [-107, 455], [-121, 501]], [[-44, 0], [-54, 100], [-70, 180], [-93, 260], [-118, 330], [-139, 396], [-158, 446], [-176, 491]], [foil(46), foil(36), foil(31), foil(29), foil(29), foil(29), foil(32, { taper: 0.7 }), foil(35, { taper: 0.75 })]) },
    { name: "stayR", group: "frame", blend: 11, ends: ["round", "open"], paint: tip, stops: along([[-69, -404, 72], [-68, -386, 92], [-60, -336, 144], [-47, -276, 206], [-34, -194, 277], [-24, -152, 314], [-12, -114, 340], [-4, -92, 352]], [{ w: 11, d: 30, back: 3 }, { w: 11, d: 27, back: 3 }, { w: 10, d: 26, back: 3 }, { w: 10, d: 27, back: 3 }, { w: 11, d: 26, back: 3 }, { w: 14, d: 27 }, { w: 17, d: 32 }, { w: 17, d: 34 }]) },
    { name: "stayL", group: "frame", blend: 11, ends: ["round", "open"], paint: tip, stops: along([[69, -404, 72], [67, -386, 90], [58, -336, 141], [46, -276, 201], [32, -194, 270], [22, -152, 306], [11, -114, 332], [4, -92, 344]], [{ w: 11, d: 28, back: 3 }, { w: 10, d: 25, back: 3 }, { w: 10, d: 23, back: 3 }, { w: 10, d: 23, back: 3 }, { w: 11, d: 23, back: 3 }, { w: 14, d: 25 }, { w: 16, d: 29 }, { w: 16, d: 30 }]) },
    { name: "chainR", group: "frame", blend: 13, ends: ["round", "open"], paint: foot(0.56), stops: along([[-69, -417, 63], [-68, -384, 58], [-59, -296, 43], [-46, -190, 29], [-35, -105, 14], [-24, -34, -4]], [{ w: 12, d: 26 }, { w: 12, d: 28, back: 3, front: 3 }, { w: 13, d: 30, back: 3, front: 3 }, { w: 14, d: 38, back: 3, front: 3 }, { w: 16, d: 44, back: 3, front: 3 }, { w: 22, d: 54 }]) },
    { name: "chainL", group: "frame", blend: 14, ends: ["round", "open"], paint: foot(0.52), stops: along([[69, -417, 64], [67, -384, 60], [58, -296, 49], [46, -190, 41], [37, -105, 30], [26, -34, 10]], [{ w: 12, d: 26 }, { w: 13, d: 28, back: 3, front: 3 }, { w: 14, d: 32, back: 3, front: 3 }, { w: 16, d: 41, back: 3, front: 3 }, { w: 20, d: 50, back: 3, front: 3 }, { w: 26, d: 60 }]) },
    // ONDA: the blades swing forward below the crown, run straight, and turn down again at the axle. Seen from the front they bow out first.
    { name: "fork", group: "fork", blend: 9, mirror: true, ends: ["open", "round"], paint: RED, stops: edges([[469, 420], [473, 397], [488, 352], [508, 306], [540, 241], [571, 185], [595, 136], [608, 100], [611, 74], [604, 52]], [[401, 397], [408, 383], [425, 346], [443, 300], [481, 228], [523, 165], [553, 121], [566, 98], [563, 74], [570, 54]], [{ ...foil(34), x: 11.5, front: 3 }, { ...foil(27), x: 25.5, front: 2.6 }, { ...foil(21), x: 39 }, { ...foil(18), x: 47 }, { ...foil(16), x: 50 }, { ...foil(14), x: 50.5 }, { ...foil(13), x: 53.5 }, { ...foil(13, { taper: 0.9 }), x: 57 }, { ...foil(13, { taper: 1, nose: 0.5, back: 2 }), x: 58 }, { ...foil(12, { taper: 1, nose: 0.5, back: 2 }), x: 58 }]) },
    // Closes the arch between the two blades.
    { name: "crown", group: "fork", blend: 9, ends: ["flat", "round"], paint: RED, stops: edges([[467, 420], [469, 406], [470, 393]], [[403, 399], [411, 391], [420, 383]], [{ w: 34, front: 2.6, back: 2.6 }, { w: 34, front: 2.6, back: 2.6 }, { w: 26, front: 2.6, back: 2.6 }]) },
    // Fork flap: shields the caliper, on the left only.
    { name: "flap", group: "fork", blend: 8, ends: ["round", "round"], paint: RED, stops: along([[44, 466, 266], [49, 500, 208], [54, 538, 150], [56, 556, 118]], [{ w: 9, d: 20 }, { w: 11, d: 32 }, { w: 10, d: 30 }, { w: 9, d: 16 }]) },
    { name: "race", paint: INK.matte, stops: along([[437, 402], [431, 424]], [{ w: 43, d: 62 }]) },
    // The post bends back under the saddle.
    { name: "post", paint: BLACK, ends: ["open", "round"], stops: edges([[-110, 460], [-120, 497], [-133, 545], [-146, 588], [-158, 621], [-172, 652], [-190, 690]], [[-154, 462], [-163, 491], [-176, 536], [-189, 581], [-202, 614], [-222, 646], [-250, 682]], [foil(24, { taper: 0.7 }), foil(24, { taper: 0.7 }), foil(24, { taper: 0.7 }), foil(24, { taper: 0.7 }), foil(24, { taper: 0.75 }), foil(25, { taper: 0.85 }), foil(28, { taper: 0.9, nose: 0.5, back: 3 })]) },
    // MOST Talon: a tall block on the head tube that thins out into the bar.
    { name: "block", paint: INK.satin, ends: ["flat", "open"], stops: edges([[361, 551], [396, 559], [426, 567]], [[346, 591], [384, 603], [420, 611]], [{ w: 44, back: 3.4, front: 3.4 }, { w: 43, back: 3.2, front: 3.2 }, { w: 41, back: 3, front: 3 }]) },
  ],
  letters: [
    { on: "down", art: name("name", 372, 42, "ink"), at: 0.525, high: 0.02, side: "right" }, { on: "down", art: dogma("dogma", 372, 42, "ink"), at: 0.525, high: 0.02, side: "left" },
    { on: "head", art: flagP("badge", 27, 46, CREAM), at: 0.6, side: "front" }, { on: "seat", art: flagF("lugR", 40, 44, "#c8202f", 1), at: 0.935, up: "back", side: "right" }, { on: "seat", art: flagF("lugL", 40, 44, "#c8202f", -1), at: 0.935, up: "back", side: "left" },
    { on: "chainR", art: dogma("dogmaS", 122, 18, CREAM), at: 0.2, up: "back" , side: "right" }, { on: "chainR", art: text("shimano", "SHIMANO", 74, 12, CREAM, { font: "900 100px Arial", gap: 2 }), at: 0.45, up: "back", side: "right" },
    { on: "chainL", art: name("nameS", 150, 16, CREAM), at: 0.27, up: "back", side: "left" }, { on: "fork", art: flagP("tipR", 24, 20, CREAM, -1), at: 0.93, up: "front", side: "right" }, { on: "fork", art: flagP("tipL", 24, 20, CREAM, 1), at: 0.93, up: "front", side: "left" }, { on: "block", art: text("most", "MØST", 27, 9, "#f2f3f3", { font: "italic 900 100px Arial", gap: 4 }), at: 0.24, high: -0.02, up: "back" },
  ] satisfies Letter[],
  post: [-222, 690], saddle: { at: [-240, 731], long: 245, rails: INK.raw },
  cockpit: { kind: "road", maker: "shimano", at: [488, 616], width: 396, reach: 80, drop: 125, flare: 15, sweep: 6, top: { w: 20, d: 48, back: 2.8, nose: 0.4 }, ink: INK.satin, bare: 0.24, stem: [{ name: "stem", group: "cockpit", blend: 24, paint: INK.satin, ends: ["open", "open"], stops: edges([[404, 566], [428, 569], [452, 579], [476, 602], [492, 608]], [[402, 600], [422, 611], [448, 618], [476, 624], [492, 624]], [{ w: 34, back: 3, front: 3 }, { w: 40.6, back: 3, front: 3 }, { w: 40, back: 3, front: 3 }, { w: 54, back: 3, front: 3 }, { w: 70 }]) }] },
  wheels: { front: ARTECH6(false), rear: ARTECH6(true) }, gears: { maker: "shimano", rings: [54, 40], cassette: CASSETTE.shimano },
  bottles: [{ from: [98, 172], to: [222, 342], cage: BLACK }, { from: [-4, 140], to: [-60, 316], cage: BLACK }],
};

// ---------------------------------------------------------------- Bolide F TT
/** Front edge of the seat tube and of the post, straight lines with scales on them: forward at a given height. */
const seatEdge = (y: number) => -15 - 0.226 * (y - 190), postEdge = (y: number) => -92 - 0.238 * (y - 488);
/** AeroNodes: a row of rounded knobs, 10 mm apart, wrapped around the leading edge of the seat tube and the post. */
function nodes(s: Skin, level: number) {
  if (level > 1) return; const V = THREE.Vector3;
  const red = (y: number) => y > 334 && y < 459; for (const [edge, lean, from, to, half, nose] of [[seatEdge, 0.226, 194, 444, 14, 25], [postEdge, 0.238, 496, 668, 12, 18]] as const) {
    const l = Math.hypot(1, lean), T = new V(0, 1 / l, -lean / l), F = new V(0, lean / l, 1 / l), reach = nose * 0.82;
    for (let y = from; y < to; y += level ? 20 : 10) s.sheet(level ? 4 : 8, level ? 2 : 4, (u, v) => {
      const a = u * 2 - 1, back = reach * a * a, x = Math.sign(a) * half * Math.sqrt(1 - (1 - back / nose) ** 2), out = Math.sin(v * Math.PI) * 2 * (1 - a * a) ** 0.6 - 0.3, side = new V(Math.sign(a) * Math.min(1, 1.4 * Math.abs(a)), 0, 0).addScaledVector(F, 1 - a * a).normalize();
      return new V(...mm(x, y, edge(y))).addScaledVector(F, -back * 0.001).addScaledVector(T, (v - 0.5) * (level ? 0.019 : 0.0098)).addScaledVector(side, out * 0.001);
    }, red(y) ? RED : FRAME, (p) => new V(p.x * 3, 0, 0).addScaledVector(F, 0.02));
  }
}
const BOLIDE: BikeSpec = {
  chart: { size: "520", stack: 494, reach: 413, wheelbase: 980, chainstay: 395, drop: 62, head: 73, rake: 43, source: "pinarello.com, December 2026; wheelbase worked out from the chart" },
  frame: [
    { name: "shell", group: "frame", blend: 13, side: [0, 0, 1], paint: FRAME, ends: ["flat", "flat"], stops: along([[-41, 0, 0], [0, 0, 0], [42, 0, 0]], [{ w: 60, d: 58 }, { w: 68, d: 68 }, { w: 60, d: 58 }]) },
    { name: "keel", group: "frame", blend: 16, paint: FRAME, ends: ["open", "round"], stops: edges([[88, 22], [56, -16], [22, -36], [-10, -38], [-44, -27]], [[46, 54], [26, 26], [8, 6], [-12, 4], [-38, 12]], [{ w: 42, front: 2.4 }, { w: 46, front: 2.6 }, { w: 48, front: 2.8 }, { w: 46, front: 2.6 }, { w: 38 }]) },
    // Wide above the bottle, thin beside it, and cut along the wheel.
    { name: "down", group: "frame", blend: 20, paint: FRAME, clear: { wheel: "front", gap: 9 }, stops: edges([[44, -26], [98, 36], [140, 77], [184, 114], [227, 156], [252, 180], [281, 216], [304, 249], [353, 312], [378, 344], [420, 374], [452, 402]], [[-22, 28], [46, 96], [95, 139], [143, 172], [191, 207], [212, 230], [229, 264], [257, 292], [314, 348], [343, 380], [370, 420], [388, 462]], [foil(50, { taper: 0.85 }), foil(42, { taper: 0.8 }), foil(39, { taper: 0.7 }), foil(37), foil(36), foil(36), foil(38), foil(38), foil(38), foil(38), foil(37), foil(33)]) },
    { name: "head", group: "frame", blend: 28, ends: ["flat", "flat"], paint: FRAME, stops: edges([[495, 404], [492, 424], [486, 452], [476, 497]], [[414, 390], [384, 414], [372, 444], [352, 488]], [{ w: 43, nose: 0.42, front: 2, back: 3 }, { w: 40, nose: 0.32, front: 2.1, back: 3 }, { w: 38, nose: 0.3, front: 2.1, back: 3 }, { w: 38, nose: 0.28, front: 2.1, back: 3 }]) },
    { name: "top", group: "frame", blend: 26, paint: FRAME, stops: edges([[-116, 452], [-50, 465], [40, 471], [140, 478], [225, 481], [292, 473], [342, 460], [392, 440]], [[-126, 487], [-54, 494], [38, 500], [140, 508], [225, 511], [296, 512], [362, 517], [408, 488]], [{ w: 30, back: 3, front: 3 }, { w: 30, back: 3, front: 3 }, { w: 31, back: 3, front: 3 }, { w: 33, back: 3, front: 3 }, { w: 35, back: 3, front: 3 }, { w: 37, back: 3, front: 3 }, { w: 38, back: 3, front: 3 }, { w: 34, back: 3, front: 3 }]) },
    { name: "seat", group: "frame", blend: 14, clear: { wheel: "rear", gap: 9 }, ends: ["open", "flat"], paint: [{ to: 0.68, ink: FRAME, slant: 14 }, { to: 0.93, ink: RED, slant: 14 }, { to: 1, ink: FRAME }], stops: edges([[30, 0], [4, 100], [seatEdge(190), 190], [seatEdge(260), 260], [seatEdge(335), 335], [seatEdge(405), 405], [seatEdge(446), 446], [-92, 488]], [[-44, 0], [-58, 110], [-82, 205], [-106, 262], [-128, 337], [-143, 402], [-152, 442], [-163, 482]], [foil(44), foil(32), foil(28), foil(28), foil(28), foil(28), foil(29), foil(30)]) },
    // The stays leave the seat tube level, then fold down to the axle.
    { name: "seatstay", group: "frame", blend: 12, mirror: true, ends: ["round", "open"], paint: [{ to: 0.3, ink: BLUE, slant: 26 }, { to: 0.34, ink: RED, slant: 26 }, { to: 1, ink: FRAME }], stops: along([[69, -406, 68], [67, -374, 96], [61, -331, 131], [54, -290, 169], [45, -231, 217], [39, -190, 246], [36, -162, 256], [32, -128, 261], [25, -100, 264], [10, -62, 266]], [{ w: 11, d: 30, back: 3 }, { w: 11, d: 27, back: 3 }, { w: 10, d: 25, back: 3 }, { w: 10, d: 24, back: 3 }, { w: 10, d: 26, back: 3 }, { w: 11, d: 31, back: 3 }, { w: 12, d: 35, back: 3 }, { w: 13, d: 39, back: 3 }, { w: 15, d: 41 }, { w: 16, d: 42 }]) },
    { name: "chainstay", group: "frame", blend: 13, mirror: true, ends: ["round", "open"], paint: [{ to: 0.3, ink: BLUE, slant: -26 }, { to: 0.34, ink: RED, slant: -26 }, { to: 1, ink: FRAME }], stops: along([[69, -404, 62], [67, -372, 55], [58, -296, 42], [45, -190, 27], [35, -105, 14], [25, -30, 0]], [{ w: 12, d: 27 }, { w: 12, d: 27, back: 3, front: 3 }, { w: 13, d: 28, back: 3, front: 3 }, { w: 14, d: 33, back: 3, front: 3 }, { w: 16, d: 39, back: 3, front: 3 }, { w: 22, d: 52 }]) },
    // Broad ONDA blades: nearly 60 mm deep, with the wave in both edges.
    { name: "fork", group: "fork", blend: 9, mirror: true, ends: ["open", "round"], paint: RED, stops: edges([[495, 403], [500, 386], [508, 353], [521, 313], [541, 268], [566, 226], [586, 192], [602, 153], [611, 123], [616, 93], [617, 66], [610, 45]], [[425, 398], [427, 379], [437, 350], [454, 312], [478, 262], [503, 212], [523, 169], [542, 131], [553, 106], [562, 82], [570, 62], [578, 46]], [{ ...foil(28), x: 12, front: 3 }, { ...foil(22), x: 26, front: 2.6 }, { ...foil(17), x: 35 }, { ...foil(15), x: 41 }, { ...foil(13), x: 46 }, { ...foil(12), x: 50 }, { ...foil(12), x: 53 }, { ...foil(12), x: 55 }, { ...foil(12), x: 57 }, { ...foil(12), x: 58 }, { ...foil(12), x: 58 }, { ...foil(11), x: 58 }]) },
    // Closes the arch between the two blades.
    { name: "crown", group: "fork", blend: 9, ends: ["flat", "round"], paint: RED, stops: edges([[494, 403], [495, 401], [495, 399]], [[427, 398], [432, 389], [438, 381]], [{ w: 34, front: 2.6, back: 2.6 }, { w: 34, front: 2.6, back: 2.6 }, { w: 26, front: 2.6, back: 2.6 }]) },
    { name: "race", paint: INK.matte, stops: along([[461, 392], [456, 414]], [{ w: 38, d: 62 }]) },
    { name: "post", paint: FRAME, ends: ["open", "round"], stops: edges([[postEdge(452), 452], [postEdge(500), 500], [postEdge(560), 560], [postEdge(620), 620], [postEdge(655), 655], [postEdge(672), 672], [-139, 688]], [[-140, 456], [-151, 503], [-165, 563], [-180, 624], [-190, 655], [-189, 670], [-194, 687]], [foil(24, { taper: 0.7 }), foil(24, { taper: 0.7 }), foil(24, { taper: 0.7 }), foil(24, { taper: 0.7 }), foil(24, { taper: 0.75 }), foil(25, { taper: 0.8 }), foil(27, { taper: 0.9 })]) },
    // Cover of the base bar, laid into the top of the head.
    { name: "cover", paint: INK.satin, ends: ["round", "open"], stops: edges([[374, 498], [398, 487], [440, 490], [474, 496], [494, 504]], [[370, 517], [392, 530], [434, 540], [476, 541], [500, 528]], [{ w: 34, front: 3 }, { w: 38, front: 3 }, { w: 40, front: 3 }, { w: 46, front: 3 }, { w: 70 }]) },
  ],
  letters: [
    { on: "down", art: name("name", 318, 47, "ink"), at: 0.515, high: 0.02 }, { on: "head", art: flagP("badge", 20, 38, "ink"), at: 0.55, side: "front" }, { on: "top", art: name("nameS", 118, 15, "ink"), at: 0.68, up: "back" },
    { on: "seat", art: flagF("lugR", 44, 44, CREAM, 1), at: 0.8, up: "back", side: "right" }, { on: "seat", art: flagF("lugL", 44, 44, CREAM, -1), at: 0.8, up: "back", side: "left" }, { on: "fork", art: name("nameF", 96, 14, CREAM), at: 0.72, high: -0.12, up: "front" }, { on: "chainstay", art: name("nameC", 112, 13, "ink"), at: 0.55, up: "back" },
  ],
  post: [-180, 690], saddle: { at: [-236, 731], long: 236 },
  cockpit: { kind: "tt", maker: "shimano", base: [494, 514], width: 390, fall: 26, wing: { w: 15, d: 58, nose: 0.35, back: 3 }, pad: [108, 676, 474], grip: [42, 722, 726], style: "tray", ink: INK.satin, riser: [
    // Two separate columns, and deep arms that run from the elbows to the grips.
    { name: "column", group: "aero", blend: 16, mirror: true, paint: INK.satin, ends: ["open", "open"], stops: along([[72, 496, 508], [74, 496, 540], [82, 494, 606], [94, 496, 658]], [{ w: 30, d: 60, nose: 0.36, back: 3, taper: 0.7 }, { w: 27, d: 56, nose: 0.36, back: 3, taper: 0.7 }, { w: 27, d: 56, nose: 0.36, back: 3, taper: 0.7 }, { w: 30, d: 52, nose: 0.4, back: 3 }]) },
    { name: "arm", group: "aero", blend: 14, mirror: true, paint: INK.black, ends: ["round", "open"], stops: along([[106, 440, 660], [100, 500, 660], [84, 566, 670], [66, 632, 682], [50, 690, 696]], [{ w: 44, d: 16, front: 3, back: 3 }, { w: 40, d: 42, front: 3, back: 3 }, { w: 33, d: 42, front: 3, back: 3 }, { w: 29, d: 34, front: 3, back: 3 }, { w: 25, d: 26 }]) },
  ] }, computer: [578, 530],
  wheels: { front: TRI, rear: DISC }, gears: { maker: "shimano", rings: [60], cassette: CASSETTE.shimano, solid: true },
  bottles: [{ from: [29, 154], to: [186, 247], aero: [50, 82], ink: ink("#15161a", "satin") }],
  extra: nodes,
};

export const PINARELLO: Record<string, BikeSpec> = { "dogma-f": DOGMA, "bolide-f": BOLIDE };
