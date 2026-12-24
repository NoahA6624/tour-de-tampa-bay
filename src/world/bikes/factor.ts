import type { BikeSpec } from "./build";
import { along, outline, type Section, type Stop, type Tube } from "./loft";
import { CASSETTE } from "./parts";
import { INK, ink, text, type Art, type Color, type Ink } from "./skin";
import type { Wheel } from "./wheels";

/**
 * Factor: OSTRO VAM (second model), O2 VAM and HANZØ, on Black Inc wheels.
 * Outlines were read off the side views on factorbikes.com, scaled by the wheelbase, and raised to size 56 where the photo shows a smaller frame. Widths are estimates from front views.
 * Wheels: the 2026 team spec of Human Powered Health lists Black Inc SIXTY TWO. Bahrain Victorious rides Factor from 2027; its wheels were not announced by December 2026.
 */
const FRAME = ink("frame", "metallic"), DEEP = ink("shade", "metallic"), BARE = INK.carbon;
const foil = (w: number, more: Partial<Section> = {}) => ({ w, nose: 0.36, back: 5, taper: 0.62, ...more });
const box = { front: 3.2, back: 3.2 };
const shell = (i: Ink, w = 60, d = 56): Tube => ({ name: "shell", group: "frame", blend: 12, side: [0, 0, 1], paint: i, ends: ["flat", "flat"], stops: along([[-42, 0, 0], [0, 0, 0], [42, 0, 0]], [{ w, d }, { w: w + 4, d: d + 4 }, { w, d }]) });

// ---------------------------------------------------------------- lettering
/** Pen strokes on a field one wide and one high. The A has no crossbar. */
const LETTERS: Record<string, [number, number][][]> = {
  F: [[[0.12, 1], [0.12, 0]], [[0.02, 0.1], [0.92, 0.1]], [[0.12, 0.52], [0.76, 0.52]]],
  A: [[[0.02, 1], [0.52, 0.02], [0.98, 1]]],
  C: [[[0.92, 0.32], [0.92, 0.24], [0.76, 0.1], [0.28, 0.1], [0.12, 0.24], [0.12, 0.76], [0.28, 0.9], [0.76, 0.9], [0.92, 0.76], [0.92, 0.68]]],
  T: [[[0, 0.1], [1, 0.1]], [[0.5, 0.1], [0.5, 1]]],
  O: [[[0.5, 0.1], [0.74, 0.1], [0.9, 0.24], [0.9, 0.76], [0.74, 0.9], [0.26, 0.9], [0.1, 0.76], [0.1, 0.24], [0.26, 0.1], [0.5, 0.1]]],
  R: [[[0.12, 1], [0.12, 0.1], [0.72, 0.1], [0.88, 0.2], [0.88, 0.44], [0.72, 0.55], [0.12, 0.55]], [[0.5, 0.55], [0.92, 1]]],
  S: [[[0.9, 0.26], [0.76, 0.1], [0.26, 0.1], [0.1, 0.22], [0.1, 0.4], [0.24, 0.5], [0.76, 0.5], [0.9, 0.62], [0.9, 0.78], [0.74, 0.9], [0.24, 0.9], [0.1, 0.74]]],
};
/** Factor's rainbow foil, kept to one yellow and one green band. They lie across the letters, the rest is the color that reads best. */
const FOIL: [number, number, Color][] = [[0.2, 0.15, "#f2cf4a"], [0.62, 0.2, "#2fa468"]];
/** A word in Factor's upright, wide-set capitals that lean forward. `down` turns it to be read from top to bottom. */
const word = (key: string, letters: string, w: number, h: number, o: { c?: Color; fat?: number; lean?: number; fill?: number; foil?: boolean; down?: boolean } = {}): Art => ({ key, w: o.down ? h : w, h: o.down ? w : h, draw(g, _w, _h, css) {
  g.save(); if (o.down) { g.translate(h, 0); g.rotate(Math.PI / 2); }
  const lean = h * (o.lean ?? 0.3), each = (w - lean) / letters.length, L = each * (o.fill ?? 0.78), pen = h * (o.fat ?? 0.19), y0 = 0.5, H = h - 1;
  g.strokeStyle = css(o.c ?? "ink"); g.lineWidth = pen; g.lineJoin = "miter"; g.miterLimit = 2; g.lineCap = "butt";
  g.save(); g.transform(1, 0, -lean / h, 1, lean, 0);
  [...letters].forEach((c, i) => { const x0 = i * (w - lean - L) / Math.max(1, letters.length - 1); for (const s of LETTERS[c]) { g.beginPath(); for (const [x, y] of s) g.lineTo(x0 + x * L, y0 + y * H); g.stroke(); } });
  if (o.foil) { g.globalCompositeOperation = "source-atop"; for (const [at, tall, c] of FOIL) { g.fillStyle = css(c); g.fillRect(-lean, at * h, w + lean * 2, tall * h); } }
  g.restore(); g.restore();
} });
/** V·Λ·M in thin strokes. */
const vam: Art = { key: "vam", w: 96, h: 15, draw(g, w, h, css) {
  g.strokeStyle = g.fillStyle = css("ink"); g.lineWidth = 2.6; g.lineJoin = "miter"; const line = (...p: [number, number][]) => { g.beginPath(); for (const [x, y] of p) g.lineTo(x * w, 1.5 + y * (h - 3)); g.stroke(); };
  line([0.02, 0], [0.12, 1], [0.22, 0]); line([0.38, 1], [0.48, 0], [0.58, 1]); line([0.74, 1], [0.77, 0], [0.86, 0.8], [0.95, 0], [0.98, 1]); for (const x of [0.3, 0.66]) { g.beginPath(); g.arc(x * w, h / 2, 1.7, 0, 7); g.fill(); }
} };
/** The number on the chain stay of the O2, and other small words. */
const small = (key: string, s: string, w: number, h: number, c: Color = "ink", slant = 14) => text(key, s, w, h, c, { font: "900 100px Arial", slant, gap: 4 });
/** The mark on the nose of the HANZØ: a fin, cut in two by a rising line. */
const fin: Art = { key: "fin", w: 15, h: 34, draw(g, w, h, css) {
  g.fillStyle = css("ink"); g.beginPath(); g.moveTo(w * 0.62, 0); g.quadraticCurveTo(w * 1.02, h * 0.16, w * 0.98, h * 0.4); g.lineTo(w * 0.12, h * 0.33); g.quadraticCurveTo(w * 0.2, h * 0.1, w * 0.62, 0); g.fill();
  g.fillStyle = "#f2cf4a"; g.beginPath(); g.moveTo(w * 0.1, h * 0.4); g.lineTo(w * 0.8, h * 0.45); g.quadraticCurveTo(w * 1.1, h * 0.66, w * 0.72, h * 0.8); g.quadraticCurveTo(w * 0.5, h * 0.88, 0, h); g.closePath(); g.fill();
} };

// ---------------------------------------------------------------- Black Inc wheels
const SILVER = "#c4c8ca";
const inc = (key: string, w: number, h: number, c: Color) => text(key, "BLACK INC", w, h, c, { font: "700 100px Arial", gap: 34 });
/** The square with the sign of an I and a B whose bars run on to the left. */
const sign = (key: string, s: number, back: Color | null, c: Color): Art => ({ key, w: s, h: s, draw(g, w, h) {
  if (back) { g.fillStyle = back; g.fillRect(0, 0, w, h); } const p = (x: number, y: number) => [w * (0.5 + (x - 0.5) * 0.62), h * (0.5 + (y - 0.5) * 0.62)] as const; g.strokeStyle = c; g.lineWidth = s * 0.055; const line = (...q: [number, number][]) => { g.beginPath(); for (const [x, y] of q) g.lineTo(...p(x, y)); g.stroke(); };
  line([0.32, 0], [0.32, 1]); line([0.52, 0], [0.52, 1]); line([0.12, 0.28], [0.8, 0.28], [0.92, 0.36], [0.8, 0.5], [0, 0.5]); line([0.8, 0.5], [1, 0.62], [0.88, 0.76], [0.12, 0.76]);
} });
/** The name up the rear side of the wheel, the square opposite, as in all Factor's photos. */
const spoked = (model: string, depth: number, width: number, letter: number, long: number): Wheel => ({
  maker: "Black Inc", model, depth, width, spokes: { count: 20, blade: [2.7, 1.1], ink: INK.black, lacing: "cross" }, tyre: { wide: 29 }, hub: { body: 12, flange: 20 },
  art: [{ art: inc(`inc${depth}`, long, letter, SILVER), at: [270], up: 0.53 }, { art: sign(`sign${depth}`, depth * 0.86, SILVER, "#17181b"), at: [90], up: 0.52 }, { art: small(`model${depth}`, model, 26, 6, SILVER, 0), at: [180], up: 0.42 }],
});
const SIXTYTWO = spoked("62", 62, 29, 29, 430);
const CLIMB = (rear: boolean) => spoked("28|33", rear ? 33 : 28, 28, 17, 330);
/** Black on black, as on the time trial bike in the photos. */
const EIGHTY: Wheel = { ...SIXTYTWO, model: "EIGHTY", depth: 80, width: 29, tyre: { wide: 28 }, art: [{ art: inc("inc80", 190, 20, "#6b6f73"), at: [0], up: 0.62 }, { art: sign("sign80", 30, null, "#5d6165"), at: [180], up: 0.5 }] };
/** Both faces of the ZERO disc: crackled carbon, the name above and below with its feet to the hub, the sign behind and ZERO ahead. */
const face = (key: string, ahead: 1 | -1): Art => ({ key, w: 626, h: 626, draw(g, w) {
  const m = w / 2; let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  // Creases of the carbon: short broken lines in two tones.
  g.lineWidth = 2; for (let i = 0; i < 900; i++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 296, x = m + Math.cos(a) * d, y = m + Math.sin(a) * d; if (d < 60) continue; g.strokeStyle = i % 3 ? "rgba(4,4,6,.55)" : "rgba(150,154,158,.13)"; g.beginPath(); g.moveTo(x, y); let px = x, py = y, way = a * 2 + rnd() * 1.6; for (let k = 0; k < 4; k++) { way += (rnd() - 0.5) * 1.5; px += Math.cos(way) * 9; py += Math.sin(way) * 9; g.lineTo(px, py); } g.stroke(); }
  g.fillStyle = g.strokeStyle = "#d6d9da"; g.textAlign = "center"; g.textBaseline = "middle"; const put = (s: string, mid: number, step: number, rad: number, size: number) => { g.font = `700 ${size}px Arial`; [...s].forEach((c, i) => { g.save(); g.translate(m, m); g.rotate(((mid + (i - (s.length - 1) / 2) * step) * Math.PI) / 180); g.fillText(c, 0, -rad); g.restore(); }); };
  put("BLACK INC", 0, 4.6, 268, 27); put("BLACK INC", 180, 4.6, 268, 27); put("ZERO", 90 * ahead, 4.4, 262, 20);
  const s = sign("s", 44, null, "#d6d9da"); g.save(); g.translate(m, m); g.rotate((-90 * ahead * Math.PI) / 180); g.translate(-22, -290); s.draw(g, 44, 44, (c) => c); g.restore();
} });
const PROFILE: [number, number][] = [[32, 26], [48, 21], [90, 17], [150, 17.5], [185, 18], [205, 15], [250, 13.5], [313, 13]];
const ZERO: Wheel = { maker: "Black Inc", model: "ZERO disc", depth: 60, width: 26, tyre: { wide: 28 }, valve: null, disc: { left: [[20, 32], ...PROFILE], right: [[20, 26], [40, 22], ...PROFILE.slice(2)], ink: ink("#25272a", "satin"), face: { left: face("zeroL", -1), right: face("zeroR", 1) } } };

// ---------------------------------------------------------------- shared by the road bikes
const boxy = { front: 4, back: 4 };
/** Black Inc's one-piece bar and stem: a deep block that cuts straight down at the back, over a cone that narrows upwards. */
const barStem: Tube[] = [
  { name: "stem", group: "cockpit", blend: 16, ends: ["flat", "open"], paint: INK.raw, stops: outline([[354, 571], [388, 577], [430, 591], [476, 600], [502, 607]], [[346, 612], [388, 621], [430, 626], [476, 629], [502, 627]], [{ w: 36, ...boxy }, { w: 38, ...boxy }, { w: 37, ...boxy }, { w: 46, ...box }, { w: 82, ...box }]) },
];
const front = (p: [number, number][], dz: number, dy = 0): [number, number][] => p.map(([z, y]) => [z + dz, y + dy]);
/** At the crown the blades are still full and round in front. */
const round = { front: 2.7, nose: 0.44 };
const blades = (f: [number, number][], b: [number, number][], at: [number, number][], more: Partial<Section> = {}): Stop[] => outline(f, b, at.map(([x, w]) => ({ ...foil(w, more), ...(w > 18 ? round : {}), x })));

// ---------------------------------------------------------------- OSTRO VAM
/** Broad down tube and fork, a top tube as thin as a board, bare carbon seat tube, and stays that flick level where they meet it. */
const OSTRO: BikeSpec = {
  chart: { size: "56", stack: 565, reach: 392, wheelbase: 987, chainstay: 405, drop: 70, head: 73.3, rake: 43, source: "bikeinsights.com, OSTRO VAM 2026 size 56, from Factor's chart" },
  frame: [
    shell(FRAME, 62, 58),
    { name: "down", group: "frame", blend: 20, paint: FRAME, stops: outline([[34, -24], [112, 74], [208, 177], [294, 270], [350, 334], [396, 377], [424, 406]], [[-18, 32], [58, 104], [160, 217], [249, 310], [305, 374], [350, 422], [382, 456]], [foil(56, { taper: 0.9 }), foil(48, { taper: 0.8 }), foil(46, { taper: 0.78 }), foil(46, { taper: 0.78 }), foil(46, { taper: 0.8 }), foil(42, { taper: 0.85 }), foil(34, { taper: 0.9 })]) },
    // An hourglass from the front: broad at the top, a waist, and widest at the crown.
    { name: "head", group: "frame", blend: 26, ends: ["flat", "flat"], paint: FRAME, stops: outline([[467, 410], [459, 438], [446, 478], [434, 520], [421, 563]], [[404, 389], [388, 424], [372, 466], [360, 512], [352, 544]], [{ w: 57, nose: 0.5, front: 2.1 }, { w: 46, nose: 0.5, front: 2.1 }, { w: 39, nose: 0.46, front: 2.2 }, { w: 41, nose: 0.44, front: 2.3 }, { w: 48, nose: 0.46, front: 2.4 }]) },
    { name: "top", group: "frame", blend: 20, paint: ({ around, t }) => (t < 0.8 && Math.abs(around - 0.5) > 0.31 ? BARE : FRAME), stops: outline([[-146, 476], [0, 485], [140, 499], [250, 509], [330, 512], [385, 508]], [[-147, 491], [0, 500], [140, 517], [250, 532], [330, 543], [385, 550]], [{ w: 36, ...box }, { w: 40, ...box }, { w: 40, ...box }, { w: 40, ...box }, { w: 41, ...box }, { w: 42 }]) },
    { name: "seat", group: "frame", blend: 13, clear: { wheel: "rear", gap: 15 }, ends: ["open", "flat"], paint: BARE, stops: outline([[20, 0], [-12, 95], [-42, 200], [-60, 265], [-77, 330], [-98, 402], [-116, 474], [-119, 486]], [[-30, 0], [-55, 95], [-75, 200], [-100, 265], [-122, 330], [-144, 402], [-168, 480], [-171, 492]], [foil(44), foil(36), foil(31), foil(29), foil(28), foil(28), foil(30), foil(31)]) },
    { name: "seatstay", group: "frame", blend: 9, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -398, 68], [66, -381, 97], [56, -340, 152], [44, -282, 221], [32, -222, 289], [24, -186, 331], [20, -158, 362], [16, -138, 376], [10, -108, 381]], [{ w: 11, d: 26, back: 3 }, { w: 11, d: 21, back: 3 }, { w: 10, d: 17, back: 3 }, { w: 10, d: 16, back: 3 }, { w: 10, d: 16, back: 3 }, { w: 11, d: 16, back: 3 }, { w: 12, d: 18 }, { w: 13, d: 17 }, { w: 12, d: 12 }]) },
    { name: "chainstay", group: "frame", blend: 13, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -406, 62], [68, -380, 52], [59, -320, 40], [47, -210, 21], [33, -100, 5], [26, -30, 0]], [{ w: 12, d: 28 }, { w: 12, d: 26, ...box }, { w: 13, d: 29, ...box }, { w: 15, d: 37, ...box }, { w: 19, d: 45, ...box }, { w: 22, d: 48 }]) },
    { name: "fork", group: "fork", blend: 10, mirror: true, ends: ["open", "round"], paint: FRAME, stops: blades(front([[464, 405], [477, 383], [500, 325], [529, 252], [558, 180], [584, 118], [604, 66]], 4), front([[402, 384], [416, 356], [444, 296], [475, 227], [506, 158], [534, 97], [561, 51]], 4), [[13, 31], [27, 22], [36, 17], [43, 15], [49, 14], [54, 13], [57, 12]]) },
    { name: "crown", group: "fork", blend: 10, ends: ["flat", "flat"], paint: FRAME, stops: outline([[468, 407], [472, 396]], [[405, 386], [409, 374]], [{ w: 56, nose: 0.5, front: 2.1 }, { w: 57, nose: 0.5, front: 2.1 }]) },
    { name: "race", paint: INK.matte, stops: along([[438, 390], [434, 406]], [{ w: 50, d: 58, nose: 0.5 }]) },
    { name: "cone", paint: INK.satin, ends: ["flat", "flat"], stops: outline([[416, 560], [404, 581]], [[354, 541], [354, 574]], [{ w: 45, nose: 0.5 }, { w: 38, nose: 0.5 }]) },
    { name: "post", paint: BARE, ends: ["open", "round"], stops: outline([[-125, 474], [-131, 500], [-162, 600], [-186, 690]], [[-160, 478], [-167, 505], [-198, 606], [-222, 690]], [foil(22)]) },
    { name: "cuff", paint: INK.matte, ends: ["flat", "flat"], stops: outline([[-116, 484], [-126, 500]], [[-168, 488], [-172, 502]], [{ w: 31, back: 4 }, { w: 27, back: 4 }]) },
  ],
  letters: [
    { on: "down", art: word("factor", "FACTOR", 368, 45, { foil: true }), at: 0.54 }, { on: "head", art: word("head", "FACTOR", 104, 19, { down: true, lean: 0.24, foil: true }), at: 0.56, side: "front" },
    { on: "top", art: vam, at: 0.74, up: "back" }, { on: "fork", art: word("ostro", "OSTRO", 98, 23), at: 0.68, up: "front" }, { on: "post", art: word("post", "FACTOR", 66, 13, { c: "#cfd3d4" }), at: 0.6, up: "front" },
    { on: "chainstay", art: { key: "quo", w: 40, h: 26, draw(g, w, h, css) { g.fillStyle = css("ink"); g.font = `600 ${h * 0.34}px Arial`; ["Never", "Status", "Quo"].forEach((s, i) => g.fillText(s, 1, h * (0.3 + i * 0.32), w)); } }, at: 0.6, up: "back" },
  ],
  post: [-204, 690], saddle: { at: [-240, 731], rails: BARE },
  cockpit: { kind: "road", maker: "sram", at: [494, 616], width: 388, reach: 78, drop: 124, bare: 0.3, top: { w: 20, d: 46, back: 2.8, nose: 0.38 }, sweep: 4, stem: barStem },
  wheels: { front: SIXTYTWO, rear: SIXTYTWO }, gears: { maker: "sram", rings: [54, 41], cassette: CASSETTE.sram },
  bottles: [{ from: [78, 189], to: [204, 331] }, { from: [0, 153], to: [-50, 333] }],
};

// ---------------------------------------------------------------- O2 VAM
/** The light one: round tubes, a seat mast with a cap over it, hair-thin stays. Color deepens towards the bottom bracket. */
const O2: BikeSpec = {
  chart: { size: "56", stack: 574, reach: 389, wheelbase: 987, chainstay: 405, drop: 70, head: 73.3, rake: 43, source: "bikeinsights.com, O2 VAM size 56, from Factor's chart" },
  frame: [
    shell(DEEP, 58, 52),
    { name: "down", group: "frame", blend: 18, paint: [{ to: 0.3, ink: DEEP, fade: 0.3 }, { to: 1, ink: FRAME }], stops: outline([[28, -20], [112, 74], [207, 176], [294, 273], [356, 341], [398, 380], [424, 408]], [[-14, 26], [80, 102], [176, 205], [263, 302], [325, 370], [368, 416], [394, 442]], [{ w: 48, back: 2.4 }, { w: 46, back: 2.4 }, { w: 45, back: 2.4 }, { w: 45, back: 2.4 }, { w: 44, back: 2.4 }, { w: 40 }, { w: 32 }]) },
    { name: "head", group: "frame", blend: 24, ends: ["flat", "flat"], paint: FRAME, stops: outline([[456, 410], [446, 446], [433, 490], [420, 526], [403, 574]], [[402, 386], [388, 430], [373, 480], [361, 526], [348, 560]], [{ w: 54, nose: 0.5, front: 2.2 }, { w: 45, nose: 0.5, front: 2.3 }, { w: 40, nose: 0.48, front: 2.3 }, { w: 41, nose: 0.48, front: 2.3 }, { w: 47, nose: 0.48, front: 2.4 }]) },
    { name: "top", group: "frame", blend: 18, paint: FRAME, stops: outline([[-148, 477], [-100, 480], [0, 491], [100, 501], [200, 511], [300, 519], [380, 520]], [[-150, 495], [-100, 491], [0, 503], [100, 519], [200, 535], [300, 551], [380, 566]], [{ w: 30, ...box }, { w: 34, ...box }, { w: 36, ...box }, { w: 37, ...box }, { w: 38, ...box }, { w: 39, ...box }, { w: 41 }]) },
    { name: "seat", group: "frame", blend: 16, ends: ["open", "flat"], paint: [{ to: 0.14, ink: DEEP, fade: 0.2 }, { to: 1, ink: FRAME }], stops: outline([[18, 0], [-23, 125], [-47, 200], [-74, 285], [-101, 375], [-124, 452], [-140, 512], [-163, 592]], [[-26, 0], [-54, 115], [-77, 192], [-103, 278], [-129, 367], [-156, 445], [-173, 504], [-195, 584]], [{ w: 40, back: 2.5 }, { w: 34, back: 2.5 }, { w: 32, back: 2.5 }, { w: 31, back: 2.5 }, { w: 31, back: 2.5 }, { w: 31, back: 2.5 }, { w: 30, back: 2.5 }, { w: 29, back: 2.5 }]) },
    { name: "seatstay", group: "frame", blend: 12, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -400, 66], [66, -383, 92], [55, -335, 148], [42, -278, 214], [29, -205, 299], [18, -156, 354], [8, -124, 388]], [{ w: 11, d: 24, back: 3 }, { w: 11, d: 18, back: 3 }, { w: 10, d: 12 }, { w: 10, d: 11 }, { w: 10, d: 11 }, { w: 10, d: 13 }, { w: 12, d: 18 }]) },
    { name: "chainstay", group: "frame", blend: 12, mirror: true, ends: ["round", "open"], paint: [{ to: 0.8, ink: FRAME, fade: 0.35 }, { to: 1, ink: DEEP }], stops: along([[69, -408, 62], [68, -380, 52], [60, -320, 39], [48, -220, 21], [34, -110, 5], [26, -30, 0]], [{ w: 12, d: 26 }, { w: 12, d: 24, ...box }, { w: 13, d: 27, ...box }, { w: 15, d: 33, ...box }, { w: 18, d: 39, ...box }, { w: 21, d: 44 }]) },
    { name: "fork", group: "fork", blend: 10, mirror: true, ends: ["open", "round"], paint: FRAME, stops: blades(front([[454, 404], [464, 383], [491, 318], [530, 228], [563, 150], [592, 90], [602, 64]], 3), front([[402, 383], [426, 361], [458, 303], [497, 214], [531, 136], [558, 74], [570, 52]], 3), [[12, 30], [25, 21], [35, 17], [44, 14], [51, 13], [56, 12], [57, 12]], { back: 3, taper: 0.7 }) },
    { name: "crown", group: "fork", blend: 10, ends: ["flat", "flat"], paint: FRAME, stops: outline([[457, 407], [462, 396]], [[403, 383], [409, 373]], [{ w: 53, nose: 0.5, front: 2.2 }, { w: 54, nose: 0.5, front: 2.2 }]) },
    { name: "race", paint: INK.matte, stops: along([[433, 386], [429, 402]], [{ w: 47, d: 50, nose: 0.5 }]) },
    { name: "cone", paint: INK.satin, ends: ["flat", "flat"], stops: outline([[399, 570], [393, 584]], [[350, 556], [351, 578]], [{ w: 43, nose: 0.5 }, { w: 38, nose: 0.5 }]) },
    { name: "cap", paint: BARE, ends: ["flat", "round"], stops: outline([[-153, 584], [-172, 655], [-184, 690]], [[-201, 578], [-213, 648], [-224, 690]], [{ w: 35, back: 3 }, { w: 34, back: 3 }, { w: 32, back: 3 }]) },
  ],
  letters: [
    { on: "down", art: word("factor", "FACTOR", 336, 34), at: 0.55 }, { on: "head", art: word("head", "FACTOR", 118, 20, { down: true, lean: 0.24 }), at: 0.52, side: "front" },
    { on: "top", art: vam, at: 0.76, up: "back" }, { on: "fork", art: word("fork", "FACTOR", 110, 19), at: 0.7, up: "front" }, { on: "chainstay", art: small("o2", "O2", 36, 19), at: 0.32, up: "back" },
  ],
  post: [-206, 690], saddle: { at: [-240, 731], long: 244, rails: BARE },
  cockpit: { kind: "road", maker: "sram", at: [494, 616], width: 392, reach: 78, drop: 124, bare: 0.3, top: { w: 21, d: 42, back: 2.8, nose: 0.4 }, sweep: 3, stem: barStem },
  wheels: { front: CLIMB(false), rear: CLIMB(true) }, gears: { maker: "sram", rings: [52, 39], cassette: CASSETTE.sram },
  bottles: [{ from: [84, 164], to: [210, 304] }, { from: [-2, 153], to: [-54, 333] }],
};

// ---------------------------------------------------------------- HANZØ
/**
 * One piece runs from the arm rests down to the axle: an outer steerer only 21 mm wide in front of the head, which opens into a
 * high arch with the blades far away from the wheel. The seat stays stand just as wide and turn in level to a deep seat tube.
 */
const HANZO: BikeSpec = {
  chart: { size: "M", stack: 516, reach: 405, wheelbase: 991, chainstay: 405, drop: 72, head: 72.5, rake: 45, source: "bikeinsights.com, HANZØ size M, from Factor's chart" },
  frame: [
    shell(FRAME, 64, 60),
    { name: "down", group: "frame", blend: 20, paint: FRAME, stops: outline([[42, -26], [116, 78], [192, 160], [282, 262], [354, 338], [414, 398]], [[-24, 40], [60, 128], [139, 214], [229, 315], [300, 390], [352, 438]], [foil(54, { taper: 0.9 }), foil(42, { taper: 0.8 }), foil(41, { taper: 0.8 }), foil(39, { taper: 0.75 }), foil(36, { taper: 0.75 }), foil(32, { taper: 0.8 })]) },
    { name: "head", group: "frame", blend: 22, ends: ["flat", "flat"], paint: FRAME, stops: outline([[418, 398], [445, 424], [446, 446], [438, 476], [430, 506]], [[352, 428], [346, 440], [341, 456], [332, 476], [318, 502]], [{ w: 32, ...box }, { w: 32, ...box }, { w: 31, ...box }, { w: 32, ...box }, { w: 34, ...box }]) },
    { name: "top", group: "frame", blend: 22, paint: FRAME, stops: outline([[-96, 476], [0, 480], [150, 479], [300, 477], [420, 474]], [[-100, 501], [0, 502], [150, 506], [300, 510], [420, 512]], [{ w: 27, ...box }, { w: 27, ...box }, { w: 29, ...box }, { w: 32, ...box }, { w: 35, ...box }]) },
    { name: "seat", group: "frame", blend: 15, clear: { wheel: "rear", gap: 12 }, ends: ["open", "flat"], paint: FRAME, stops: outline([[14, 0], [-5, 120], [-20, 215], [-42, 345], [-57, 425], [-70, 500]], [[-46, 0], [-72, 120], [-94, 215], [-128, 345], [-137, 425], [-147, 500]], [foil(44), foil(32), foil(29), foil(28), foil(28), foil(28)]) },
    // Wide apart to the last, then round the wheel and level into the seat tube.
    { name: "seatstay", group: "frame", blend: 12, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -404, 70], [68, -402, 110], [65, -366, 163], [59, -300, 211], [53, -200, 280], [47, -150, 315], [35, -112, 339], [20, -88, 349], [8, -76, 351]], [{ w: 12, d: 32, back: 3 }, { w: 12, d: 46, back: 3 }, { w: 12, d: 47, back: 3 }, { w: 12, d: 45, back: 3 }, { w: 12, d: 49, back: 3 }, { w: 13, d: 48, back: 3 }, { w: 17, d: 38, back: 3 }, { w: 20, d: 28, back: 3 }, { w: 20, d: 22 }]) },
    { name: "chainstay", group: "frame", blend: 13, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -412, 66], [68, -380, 60], [60, -310, 49], [48, -200, 30], [34, -90, 12], [27, -30, 4]], [{ w: 12, d: 32 }, { w: 12, d: 30, ...box }, { w: 13, d: 33, ...box }, { w: 15, d: 38, ...box }, { w: 19, d: 44, ...box }, { w: 22, d: 50 }]) },
    { name: "nose", group: "fork", blend: 22, ends: ["open", "flat"], paint: FRAME, stops: outline([[498, 404], [506, 428], [507, 441], [497, 471], [487, 503]], [[446, 398], [449, 428], [448, 441], [439, 471], [430, 503]], [{ w: 24, nose: 0.42, back: 4 }, { w: 21, nose: 0.42, back: 4 }]) },
    { name: "fork", group: "fork", blend: 12, mirror: true, ends: ["open", "round"], paint: FRAME, stops: blades([[500, 414], [502, 411], [506, 402], [512, 381], [526, 332], [555, 251], [588, 168], [609, 110], [622, 62]], [[440, 402], [440, 399], [442, 388], [448, 357], [464, 303], [497, 224], [533, 143], [557, 90], [579, 48]], [[0, 27], [17, 24], [33, 19], [44, 16], [48, 14], [51, 13], [54, 12.5], [57, 12], [57, 12]], { back: 3 }) },
    { name: "race", paint: INK.matte, stops: along([[446, 404], [434, 500]], [{ w: 17, d: 26, ...box }]) },
    { name: "post", paint: BARE, ends: ["open", "round"], stops: outline([[-73, 480], [-82, 580], [-97, 640], [-122, 684]], [[-146, 480], [-161, 580], [-172, 640], [-180, 684]], [foil(22), foil(22), foil(23), foil(26)]) },
    { name: "yoke", paint: BARE, ends: ["open", "round"], stops: along([[-136, 650], [-168, 676], [-206, 690]], [{ w: 24, d: 40 }, { w: 26, d: 26 }, { w: 30, d: 16 }]) },
  ],
  letters: [
    { on: "down", art: word("factor", "FACTOR", 372, 54, { foil: true }), at: 0.53 }, { on: "nose", art: fin, at: 0.5, side: "front" }, { on: "fork", art: word("fork", "FACTOR", 104, 21), at: 0.71, up: "front" },
    { on: "chainstay", art: word("chain", "FACTOR", 92, 17), at: 0.38, up: "back" }, { on: "top", art: small("hanzo", "HANZØ", 72, 18), at: 0.77, up: "back" }, { on: "post", art: { ...fin, key: "postfin", w: 14, h: 22 }, at: 0.62, up: "front" },
  ],
  post: [-200, 690], saddle: { at: [-232, 731], long: 226, rails: BARE },
  cockpit: { kind: "tt", maker: "sram", base: [478, 499], width: 384, fall: 6, wing: { w: 15, d: 66, nose: 0.35, back: 3 }, pad: [110, 670, 455], grip: [42, 716, 714], style: "tray",
    riser: [
      { name: "riser", group: "cockpit", blend: 12, paint: BARE, stops: outline([[487, 500], [473, 560], [462, 606], [470, 640]], [[428, 500], [414, 560], [404, 606], [388, 640]], [{ w: 22, nose: 0.42, back: 4 }, { w: 21, nose: 0.42, back: 4 }, { w: 24, nose: 0.42, back: 4 }, { w: 60, ...box }]) },
      { name: "bridge", group: "aero", blend: 12, side: [0, 1, 0], mirror: true, paint: BARE, stops: along([[0, 440, 647], [110, 444, 656]], [{ w: 20, d: 90, back: 3 }, { w: 12, d: 80, back: 3 }]) },
    ] },
  computer: [566, 664],
  wheels: { front: EIGHTY, rear: ZERO }, gears: { maker: "sram", rings: [58, 45], cassette: CASSETTE.sram }, bottles: [],
};

export const FACTOR: Record<string, BikeSpec> = { "ostro-vam": OSTRO, "o2-vam": O2, "hanzo": HANZO };
