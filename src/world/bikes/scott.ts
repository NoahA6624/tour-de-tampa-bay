import type { BikeSpec } from "./build";
import { along, outline, type Band, type Section, type Stop, type Tube } from "./loft";
import { CASSETTE } from "./parts";
import { INK, ink, text, type Art, type Color } from "./skin";
import type { RimArt, Wheel } from "./wheels";

/**
 * Scott: Foil RC and Addict RC as NSN Cycling Team raced them in 2026, and the Plasma RC TT, all on Zipp wheels.
 * Outlines were read off Scott's own side views of the 2026 Tour de France bikes, scaled by the wheelbase.
 * The team moves to Cube and Newmen for 2027; no WorldTour team has announced Scott for that year so far.
 */
const FRAME = ink("frame", "metallic"), DARK = ink("#2d2f33", "satin"), GOLD: Color = "#f2b632";
const foil = (w: number, more: Partial<Section> = {}) => ({ w, nose: 0.38, back: 5, taper: 0.62, ...more }), box = (w: number): Omit<Section, "d"> => ({ w, front: 3, back: 3 });
/** Share of a tube's length at one of its stops: where the paint changes. */
const share = (s: Stop[], i: number) => { let l = 0, at = 0; for (let k = 1; k < s.length; k++) { l += Math.hypot(...[0, 1, 2].map((j) => s[k].at[j] - s[k - 1].at[j])); if (k === i) at = l; } return at / l; };
/** Two inks that meet at a stop. */
const split = (s: Stop[], i: number, first: Band["ink"], then: Band["ink"], slant = 0): Band[] => [{ to: share(s, i), ink: first, slant }, { to: 1, ink: then }];

// ---------------------------------------------------------------- lettering
type G = CanvasRenderingContext2D;
/** Leaning letters drawn as outlines, one unit high. */
const shapes = (g: G, list: number[][], x0: number, sx: number, sy: number, lean: number) => { for (const p of list) { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo((x0 + p[i] + lean * (1 - p[i + 1])) * sx, p[i + 1] * sy); g.closePath(); g.fill(); } };
/** SCOTT in its wide, squared, leaning letters, in a box at x, y. */
function scott(g: G, x: number, y: number, w: number, h: number) {
  const lean = 0.52, W = 1, gap = 0.13, k = w / (W * 5 + gap * 4 + lean), t = 0.27, e = t / 2, r = 0.2;
  g.save(); g.translate(x, y); g.transform(k, 0, -lean * k, h, lean * k, 0); g.lineWidth = t; g.lineJoin = "miter"; g.lineCap = "butt";
  const run = (at: number, p: [number, number][], shut = false) => { g.beginPath(); g.moveTo(at + p[0][0], p[0][1]); for (let i = 1; i < p.length - 1; i++) g.arcTo(at + p[i][0], p[i][1], at + p[i + 1][0], p[i + 1][1], r); g.lineTo(at + p.at(-1)![0], p.at(-1)![1]); if (shut) g.closePath(); g.stroke(); };
  run(0, [[W, e], [e, e], [e, 0.5], [W - e, 0.5], [W - e, 1 - e], [-0.08, 1 - e]]); run(W + gap, [[W, e], [e, e], [e, 1 - e], [W, 1 - e]]);
  run((W + gap) * 2, [[W / 2, e], [e, e], [e, 1 - e], [W - e, 1 - e], [W - e, e], [W / 2, e]], true);
  for (const n of [3, 4]) { const a = (W + gap) * n; g.beginPath(); g.moveTo(a, e); g.lineTo(a + W, e); g.stroke(); g.beginPath(); g.moveTo(a + W / 2, 0); g.lineTo(a + W / 2, 1); g.stroke(); }
  g.restore();
}
/** A leaning block of color. */
const tile = (g: G, x: number, y: number, w: number, h: number, lean = 0) => { g.beginPath(); g.moveTo(x + lean, y); g.lineTo(x + w + lean, y); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); g.fill(); };
/** Art stays this far from its edge, or it would bleed into its neighbour on the picture. */
const inset = (g: G, w: number, h: number, by = 1.4) => { g.translate(by, by); g.scale(1 - (2 * by) / w, 1 - (2 * by) / h); };
/** The down tube: the name over the scattered blocks of the 2026 Tour paint, here in the team's second color and gold. */
const nameplate = (key: string, w: number, h: number, name: [number, number, number, number], tiles: [Color, number, number, number, number, number][]): Art => ({ key, w, h, draw(g, W, H, css) { inset(g, W, H); for (const [c, x, y, a, b, l] of tiles) { g.fillStyle = css(c); tile(g, x * W, y * H, a * W, b * H, l * H); } g.strokeStyle = css("ink"); scott(g, name[0] * W, name[1] * H, name[2] * W, name[3] * H); } });
const blocks = (key: string, w: number, h: number, tiles: [Color, number, number, number, number, number][], over?: (g: G, w: number, h: number, css: (c: Color) => string) => void): Art => ({ key, w, h, draw(g, W, H, css) { inset(g, W, H); for (const [c, x, y, a, b, l] of tiles) { g.fillStyle = css(c); tile(g, x * W, y * H, a * W, b * H, l * H); } over?.(g, W, H, css); } });
const wide = (key: string, word: string, w: number, h: number, c: Color) => text(key, word, w, h, c, { font: "900 100px Arial", slant: 12, gap: 8 });
/** The mark on the front of the head tube: an S out of two hooked strokes. */
const badge: Art = { key: "badge", w: 26, h: 40, draw(g, w, h, css) { inset(g, w, h, 1); g.fillStyle = css("ink"); for (const f of [0, 1]) { g.save(); if (f) { g.translate(w, h); g.rotate(Math.PI); } g.beginPath(); for (const [x, y] of [[0.98, 0.02], [0.3, 0.1], [0.04, 0.34], [0.2, 0.54], [0.7, 0.62], [0.4, 0.42], [0.42, 0.28]]) g.lineTo(x * w, y * h); g.closePath(); g.fill(); g.restore(); } } };
/** Rubber light panel in the back of the seatpost. */
const lamp: Art = { key: "lamp", w: 104, h: 22, draw(g, w, h) { g.fillStyle = "#101114"; g.strokeStyle = "#4b4e53"; g.lineWidth = 1.4; g.beginPath(); g.roundRect(1, 1, w - 2, h - 2, 9); g.fill(); g.stroke(); } };

// ---------------------------------------------------------------- Zipp wheels
const Z = [0, 0, 1.22, 0, 1.22, 0.24, 0.6, 0.71, 1.2, 0.71, 1.2, 1, -0.06, 1, -0.06, 0.76, 0.56, 0.29, 0, 0.29], I = [1.36, 0, 1.72, 0, 1.72, 1, 1.36, 1], P = (x: number) => [0, 0, 1.2, 0, 1.2, 0.56, 1.02, 0.75, 0.5, 0.75, 0.5, 0.52, 0.84, 0.52, 0.84, 0.27, 0.36, 0.27, 0.36, 1, 0, 1].map((v, i) => (i % 2 ? v : v + x));
const zippWord = (g: G, w: number, h: number) => { const lean = 0.42; g.save(); shapes(g, [Z, I, P(1.86), P(3.18)], 0.07, w / (4.36 + 0.07 + lean), h, lean); g.restore(); };
const PEARL = "#d5cfc2";
/** The big word on the rim. `turned` gives the second copy, whose letters stand with their tops to the hub. */
const zipp = (key: string, w: number, h: number, turned = false): Art => ({ key, w, h, draw(g, W, H) { inset(g, W, H); g.fillStyle = PEARL; if (turned) { g.translate(W, H); g.rotate(Math.PI); } zippWord(g, W, H); } });
/** Name and model at the valve. */
const small = (model: string): Art => ({ key: `zipp${model}`, w: 66, h: 21, draw(g, w, h, css) { inset(g, w, h, 1); g.fillStyle = "#c3c7ca"; g.save(); g.translate(8, 0); zippWord(g, w - 8, h * 0.6); g.restore(); g.save(); g.translate(0, h * 0.67); g.beginPath(); text("m", model, 46, h * 0.33, "#c3c7ca", { slant: 14, gap: 6 }).draw(g, 46, h * 0.33, css); g.restore(); } });
const lettered = (model: string, w: number, h: number, up: number): RimArt[] => [{ art: zipp("zipp", w, h), at: [310], up }, { art: zipp("zippTurned", w, h, true), at: [131], up }, { art: small(model), at: [2], up: 0.56 }];
/** NSW rims: the inner edge runs in saw teeth, as on the real rim, which has one to a spoke: 24, here 18 to save points. */
const nsw = (model: string, depth: number, width: number, teeth: number, art: RimArt[]): Wheel => ({ maker: "Zipp", model, depth, width, rim: [[0, 0], [0.09, 0.62], [0.36, 0.95], [1, 0.92]], wave: { count: 18, mm: teeth, sharp: 0.45 }, ink: ink("#1f2023", "raw"), spokes: { count: 24, blade: [2.3, 1], ink: INK.black }, hub: { flange: 20, body: 12 }, tyre: { wide: 28 }, valve: 0, art });
/** 454 NSW, 58 mm. On Biniam Girmay's Foil and the Team Replica at the 2026 Tour de France. */
const Z454 = nsw("454 NSW", 58, 28, 5, lettered("454 NSW", 400, 41, 0.5));
/** 353 NSW, 45 mm. On the team's Foil in Scott's winter pictures and on the Addict RC Ultimate. */
const Z353 = nsw("353 NSW", 45, 30.5, 4, lettered("353 NSW", 350, 31, 0.5));
/** 858 NSW, 82 mm. For time trials; that the team uses this model is a guess. */
const Z858 = nsw("858 NSW", 82, 27, 6, lettered("858 NSW", 420, 50, 0.55));
/** The word bent around the edge of a disc, twice, like on the rims. */
const discFace = (key: string): Art => ({ key, w: 626, h: 626, draw(g, w, _, css) {
  g.translate(w / 2, w / 2); const lean = 0.42, all = 4.38 + lean, span = 1.62;
  for (const turned of [false, true]) {
    const mid = turned ? 0.72 : 0.72 + Math.PI; g.fillStyle = PEARL;
    for (const p of [Z, I, P(1.86), P(3.18)]) { g.beginPath(); for (let i = 0; i < p.length; i += 2) for (let k = 0; k < 10; k++) { const j = (i + 2) % p.length, x = p[i] + ((p[j] - p[i]) * k) / 10, y = p[i + 1] + ((p[j + 1] - p[i + 1]) * k) / 10, f = ((x + lean * (1 - y)) / all - 0.5) * span, a = turned ? mid - f : mid + f, rad = turned ? 212 + y * 68 : 280 - y * 68; g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); } g.closePath(); g.fill(); }
  }
  const s = small("SUPER-9"); g.translate(-s.w * 0.75 + 60, -262); g.scale(1.5, 1.5); s.draw(g, s.w, s.h, css);
} });
/** Super-9 Disc. The maker is confirmed for the team, the model is a guess. */
const SUPER9: Wheel = { maker: "Zipp", model: "Super-9 Disc", depth: 60, width: 27, tyre: { wide: 28 }, valve: null, disc: { left: [[20, 32], [34, 28], [60, 21], [140, 16], [240, 13.5], [313, 13]], right: [[20, 26], [40, 22], [60, 18], [140, 15], [240, 13.5], [313, 13]], ink: ink("#202124", "raw"), face: { left: discFace("discL"), right: discFace("discR") } } };

// ---------------------------------------------------------------- parts shared by the road bikes
const shell: Tube = { name: "shell", group: "frame", blend: 12, side: [0, 0, 1], paint: FRAME, ends: ["flat", "flat"], stops: along([[-42, 2, 0], [0, 2, 0], [42, 2, 0]], [{ w: 60, d: 58 }, { w: 64, d: 62 }, { w: 60, d: 58 }]) };
/** Syncros Creston iC: a wedge on top of the head, sloping up to a flat stem that is one piece with the bar. */
const wedge = (front: [number, number][], back: [number, number][], seams: [number, number][][] = []): Tube[] => [
  { name: "wedge", group: "cockpit", blend: 7, paint: INK.matte, ends: ["flat", "flat"], stops: outline(front, back, [{ w: 43, back: 3 }, { w: 41, back: 3 }, { w: 37, back: 3 }]) },
  { name: "stem", group: "cockpit", blend: 10, paint: INK.matte, ends: ["flat", "open"], stops: along([[368, 591], [420, 597], [464, 607], [484, 611], [496, 612]], [{ w: 36, d: 28, back: 4, front: 4 }, { w: 38, d: 27, back: 4, front: 4 }, { w: 44, d: 22, back: 4, front: 4 }, { w: 64, d: 18, back: 3, front: 3 }, { w: 84, d: 16, back: 3, front: 3 }]) },
  ...seams.map(([b, f]): Tube => ({ name: "seam", paint: INK.dark, ends: ["flat", "flat"], detail: 0.7, stops: outline([[f[0] + 0.6, f[1]], [f[0] + 0.4, f[1] + 1.4]], [[b[0] - 0.8, b[1]], [b[0] - 1, b[1] + 1.4]], [{ w: 44, back: 3 }]) })),
];
/** Solid middle of the fork under the head tube, and the dark line between the two. */
const crown = (front: [number, number][], back: [number, number][], w: number): Tube[] => [
  { name: "crown", group: "fork", blend: 9, ends: ["flat", "flat"], paint: FRAME, stops: outline(front, back, [{ w, nose: 0.5, back: 3 }]) },
  { name: "race", paint: INK.matte, stops: outline([[front[0][0] - 2, front[0][1] - 10], [front[0][0] - 6, front[0][1] + 5]], [[back[0][0] + 5, back[0][1] - 10], [back[0][0] + 1, back[0][1] + 5]], [{ w: w - 5, nose: 0.5, back: 3 }]) },
];
const RED = { maker: "sram", rings: [54, 41], cassette: CASSETTE.sram } as const;

// ---------------------------------------------------------------- Foil RC
const foilSeat = outline([[26, 0], [0, 122], [-38, 196], [-62, 245], [-97, 318], [-106, 345], [-117, 400], [-124, 455], [-130, 480], [-133, 496]], [[-30, 0], [-62, 122], [-81, 196], [-106, 245], [-150, 318], [-163, 345], [-173, 400], [-184, 455], [-189, 480], [-191, 491]], [foil(46), foil(38), foil(32), foil(30), foil(30), foil(30), foil(30), foil(30), foil(31), foil(31)]);
const foilTop = outline([[-164, 462], [-80, 487], [-40, 494], [60, 501], [140, 505], [200, 509], [290, 507], [372, 500]], [[-166, 499], [-95, 503], [-40, 508], [60, 520], [140, 527], [200, 533], [290, 541], [372, 548]], [box(30), box(32), box(33), box(35), box(37), box(38), box(40), box(42)]);
const foilFork = outline([[465, 418], [479, 387], [500, 340], [543, 248], [582, 150], [606, 84], [609, 56]], [[400, 401], [413, 383], [434, 338], [478, 248], [529, 150], [562, 84], [574, 53]], [{ ...foil(31), x: 12, front: 3 }, { ...foil(26), x: 23 }, { ...foil(20), x: 34 }, { ...foil(16), x: 42 }, { ...foil(14), x: 51 }, { ...foil(13), x: 56 }, { ...foil(13), x: 57 }]);
const foilStay = along([[69, -404, 70], [64, -372, 102], [49, -278, 195], [32, -189, 281], [18, -142, 322], [6, -120, 340]], [{ w: 11, d: 27, back: 3 }, { w: 11, d: 28, back: 3 }, { w: 10, d: 29, back: 3 }, { w: 11, d: 31, back: 3 }, { w: 14, d: 33 }, { w: 15, d: 34 }]);
const FOIL: BikeSpec = {
  chart: { size: "M/54", stack: 548, reach: 389, wheelbase: 992.6, chainstay: 412, drop: 70, head: 72.5, rake: 44.7, source: "bikeinsights.com, Foil RC Pro 54 of 2023, the frame still raced in 2026" },
  frame: [
    shell,
    { name: "down", group: "frame", blend: 24, paint: FRAME, clear: { wheel: "front", gap: 12 }, stops: outline([[30, -25], [92, 60], [190, 174], [300, 294], [396, 401], [418, 430]], [[-36, 32], [30, 116], [134, 228], [244, 348], [345, 455], [366, 478]], [foil(52, { taper: 0.85 }), foil(46, { taper: 0.8 }), foil(43, { taper: 0.78 }), foil(43, { taper: 0.78 }), foil(44, { taper: 0.8 }), foil(38, { taper: 0.8 })]) },
    // A very deep, narrow head with a straight front.
    { name: "head", group: "frame", blend: 22, ends: ["flat", "flat"], paint: FRAME, stops: outline([[465, 421], [450, 455], [437, 486], [425, 520], [415, 556]], [[396, 403], [346, 448], [345, 480], [340, 514], [338, 549]], [foil(46, { nose: 0.5, back: 3 }), foil(41, { nose: 0.5, back: 3 }), foil(39, { nose: 0.5, back: 3 }), foil(40, { nose: 0.5, back: 3 }), foil(43, { nose: 0.5, back: 3 })]) },
    { name: "top", group: "frame", blend: 22, paint: split(foilTop, 4, DARK, FRAME), stops: foilTop },
    { name: "seat", group: "frame", blend: 18, clear: { wheel: "rear", gap: 11 }, ends: ["open", "flat"], paint: split(foilSeat, 2, FRAME, DARK), stops: foilSeat },
    { name: "seatstay", group: "frame", blend: 13, mirror: true, ends: ["round", "open"], paint: split(foilStay, 2, FRAME, DARK, 24), stops: foilStay },
    { name: "chainstay", group: "frame", blend: 13, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -417, 67], [67, -384, 62], [53, -260, 43], [34.5, -120, 23], [26, -30, 6]], [{ w: 12, d: 28 }, { w: 12, d: 29, back: 3, front: 3 }, { w: 14, d: 37, back: 3, front: 3 }, { w: 17, d: 50, back: 3, front: 3 }, { w: 22, d: 54 }]) },
    { name: "fork", group: "fork", blend: 9, mirror: true, ends: ["open", "round"], paint: split(foilFork, 3, FRAME, DARK), stops: foilFork },
    ...crown([[465, 418], [476, 393]], [[400, 401], [411, 382]], 44),
    { name: "post", paint: DARK, ends: ["open", "flat"], stops: outline([[-128, 465], [-139, 502], [-168, 650], [-175, 692]], [[-179, 460], [-187, 494], [-217, 650], [-225, 690]], [foil(25)]) },
      ],
  letters: [
    { on: "down", art: nameplate("scott", 352, 74, [0.03, 0.13, 0.94, 0.56], [["shade", 0.02, 0.4, 0.17, 0.4, 0.3], [GOLD, 0.05, 0.78, 0.2, 0.2, 0.15], ["accent", 0.27, 0.84, 0.23, 0.14, 0.1], ["shade", 0.46, 0.1, 0.16, 0.5, 0.36], [GOLD, 0.58, 0.78, 0.22, 0.2, 0.15], ["accent", 0.83, 0.78, 0.07, 0.12, 0.1]]), at: 0.585 },
    // Four slashes over a gold block.
    { on: "head", art: blocks("slashes", 40, 74, [[GOLD, 0.04, 0.46, 0.48, 0.44, 0]], (g, w, h, css) => { g.fillStyle = css("ink"); for (let i = 0; i < 4; i++) { const y = h * (0.04 + i * 0.19); g.beginPath(); g.moveTo(w * 0.42, y); g.lineTo(w * 0.97, y + h * 0.27); g.lineTo(w * 0.97, y + h * 0.36); g.lineTo(w * 0.42, y + h * 0.09); g.closePath(); g.fill(); } }), at: 0.27, high: 0.04 },
    { on: "head", art: badge, at: 0.6, side: "front" },
    { on: "fork", art: blocks("forkTiles", 118, 50, [["accent", 0.02, 0.02, 0.34, 0.62, 0], [GOLD, 0.3, 0.46, 0.5, 0.5, 0.1], ["accent", 0.8, 0.06, 0.14, 0.3, 0]], (g, w, h, css) => { g.fillStyle = css("ink"); for (const i of [0, 1, 2]) { g.beginPath(); g.moveTo(w * (0.62 + i * 0.12), h * 0.62); g.lineTo(w * (0.73 + i * 0.12), h * 0.62); g.lineTo(w * (0.73 + i * 0.12), h * 0.94); g.closePath(); g.fill(); } }), at: 0.27, high: 0.02, up: "back" },
    { on: "top", art: blocks("topTiles", 150, 19, [[GOLD, 0, 0.2, 0.1, 0.8, 0], ["accent", 0.1, 0, 0.12, 0.45, 0], ["accent", 0.72, 0.1, 0.24, 0.7, 0]]), at: 0.72 },
    { on: "chainstay", art: wide("sram", "SRAM", 52, 11, "ink"), at: 0.42 }, { on: "seat", art: wide("foil", "FOIL RC", 62, 11, "#c9ccce"), at: 0.79, high: 0.02, up: "front" }, { on: "post", art: lamp, at: 0.6, high: -0.2 }, { on: "post", art: wide("syncros", "SYNCROS", 64, 9, "#85898e"), at: 0.55, high: 0.25, up: "front" },
  ],
  post: [-200, 690], saddle: { at: [-240, 731], long: 246, wide: 142 },
  cockpit: { kind: "road", maker: "sram", at: [492, 612], width: 390, reach: 80, drop: 124, top: { w: 17, d: 46, back: 3, nose: 0.36 }, sweep: 3, bare: 0.3, stem: wedge([[414, 557], [410, 581], [399, 610]], [[338, 551], [344, 585], [354, 603]]) },
  wheels: { front: Z454, rear: Z454 }, gears: { ...RED, rings: [...RED.rings] },
  bottles: [{ from: [91, 237], to: [217, 375] }, { from: [10, 176], to: [-50, 302] }],
};

// ---------------------------------------------------------------- Addict RC
const addictSeat = outline([[22, 0], [0, 75], [-25, 155], [-50, 245], [-75, 330], [-98, 416], [-106, 447], [-114, 465]], [[-26, 0], [-41, 75], [-63, 155], [-88, 245], [-114, 330], [-135, 410], [-146, 448], [-148, 456]], [foil(44, { back: 3.5 }), foil(36, { back: 3.5 }), foil(32, { back: 3.5 }), foil(31, { back: 3.5 }), foil(31, { back: 3.5 }), foil(31, { back: 3.5 }), foil(32, { back: 3.5 }), foil(33, { back: 3.5 })]);
const addictDown = outline([[24, -26], [97, 67], [194, 173], [300, 295], [396, 400], [424, 430]], [[-24, 30], [56, 104], [150, 208], [256, 331], [350, 440], [392, 476]], [foil(50, { taper: 0.9, back: 3.5 }), foil(46, { taper: 0.85, back: 3.5 }), foil(43, { taper: 0.82, back: 3.5 }), foil(42, { taper: 0.82, back: 3.5 }), foil(42, { taper: 0.82, back: 3.5 }), foil(38, { taper: 0.82, back: 3.5 })]);
const ADDICT: BikeSpec = {
  chart: { size: "M/54", stack: 543.3, reach: 395.2, wheelbase: 990.8, chainstay: 410, drop: 72, head: 72.8, rake: 44, source: "bikeinsights.com, Addict RC 54 of 2025; the drop from Scott's chart" },
  frame: [
    { ...shell, paint: DARK },
    { name: "down", group: "frame", blend: 18, clear: { wheel: "front", gap: 12 }, paint: split(addictDown, 2, DARK, FRAME), stops: addictDown },
    { name: "head", group: "frame", blend: 28, ends: ["flat", "flat"], paint: FRAME, stops: outline([[457, 421], [444, 458], [430, 500], [414, 549]], [[400, 405], [381, 452], [377, 490], [362, 543]], [{ w: 47, nose: 0.5, back: 2.4 }, { w: 41, nose: 0.5, back: 2.4 }, { w: 40, nose: 0.5, back: 2.4 }, { w: 43, nose: 0.5, back: 2.4 }]) },
    { name: "top", group: "frame", blend: 22, paint: FRAME, stops: outline([[-122, 436], [-50, 451], [100, 474], [200, 490], [290, 500], [384, 498]], [[-130, 460], [-50, 473], [100, 498], [200, 512], [290, 525], [384, 540]], [box(30), box(33), box(35), box(37), box(39), box(40)]) },
    { name: "seat", group: "frame", blend: 14, clear: { wheel: "rear", gap: 9 }, ends: ["open", "flat"], paint: split(addictSeat, 5, DARK, FRAME), stops: addictSeat },
    // Thin, straight stays that meet the seat tube well below the top tube.
    { name: "seatstay", group: "frame", blend: 11, mirror: true, ends: ["round", "open"], paint: DARK, stops: along([[69, -404, 70], [63, -374, 103], [49, -294, 184], [32, -194, 285], [18, -140, 338], [6, -112, 360]], [{ w: 11, d: 21, back: 3 }, { w: 10, d: 18, back: 3 }, { w: 9.5, d: 16.5, back: 3 }, { w: 10, d: 17, back: 3 }, { w: 13, d: 19 }, { w: 14, d: 21 }]) },
    { name: "chainstay", group: "frame", blend: 13, mirror: true, ends: ["round", "open"], paint: DARK, stops: along([[69, -416, 67], [67, -384, 62], [52, -260, 42], [34.5, -120, 16], [26, -30, 2]], [{ w: 12, d: 25 }, { w: 12, d: 26, back: 3, front: 3 }, { w: 14, d: 32, back: 3, front: 3 }, { w: 17, d: 38, back: 3, front: 3 }, { w: 22, d: 46 }]) },
    { name: "fork", group: "fork", blend: 9, mirror: true, ends: ["open", "round"], paint: FRAME, stops: outline([[457, 418], [467, 392], [481, 350], [505, 290], [540, 200], [570, 126], [595, 76], [597, 56]], [[402, 402], [414, 386], [436, 346], [462, 288], [504, 196], [538, 120], [562, 72], [570, 53]], [{ ...foil(31), x: 12, front: 3 }, { ...foil(26), x: 22 }, { ...foil(20), x: 32 }, { ...foil(16), x: 39 }, { ...foil(14), x: 47 }, { ...foil(13), x: 53 }, { ...foil(13), x: 56 }, { ...foil(13), x: 57 }]) },
    ...crown([[457, 418], [467, 393]], [[402, 402], [413, 383]], 45),
    // The post kinks back under the saddle.
    { name: "post", paint: DARK, ends: ["open", "flat"], stops: outline([[-104, 432], [-116, 468], [-159, 614], [-172, 656], [-194, 692]], [[-137, 428], [-147, 459], [-194, 614], [-209, 648], [-234, 678]], [foil(26, { back: 3.5 })]) },
  ],
  letters: [
    { on: "down", art: nameplate("scott", 268, 54, [0.03, 0.18, 0.94, 0.6], [["shade", 0.04, 0.4, 0.2, 0.4, 0.3], [GOLD, 0.03, 0.82, 0.25, 0.17, 0.1], ["accent", 0.29, 0.86, 0.32, 0.13, 0.1], ["shade", 0.5, 0.1, 0.16, 0.5, 0.36], ["accent", 0.62, 0.01, 0.2, 0.1, 0.08], [GOLD, 0.3, 0.01, 0.2, 0.1, 0.08]]), at: 0.6 },
    { on: "down", art: wide("addict", "ADDICT RC", 66, 10, "#d8dadb"), at: 0.315, high: -0.05 },
    { on: "top", art: blocks("topTiles", 300, 21, [["accent", 0.14, 0, 0.4, 0.36, 0], [GOLD, 0.54, 0.02, 0.3, 0.94, 0.1], ["accent", 0, 0.05, 0.13, 0.9, 0.1]], (g, w, h, css) => { g.strokeStyle = css("ink"); g.lineWidth = 1; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(w * 0.04 + i * 4, h * 0.95); g.lineTo(w * 0.1 + i * 4, h * 0.1); g.stroke(); } }), at: 0.5 },
    { on: "head", art: badge, at: 0.55, side: "front" }, { on: "fork", art: blocks("forkTiles", 214, 30, [["accent", 0.02, 0.1, 0.13, 0.7, 0], [GOLD, 0.2, 0.42, 0.18, 0.56, 0.1], ["accent", 0.34, 0.02, 0.46, 0.56, 0.2], [GOLD, 0.86, 0.1, 0.13, 0.6, 0.2]], (g, w, h, css) => { g.strokeStyle = css("ink"); g.lineWidth = 1; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(w * 0.74 + i * 4, h * 0.04); g.lineTo(w * 0.8 + i * 4, h * 0.5); g.lineTo(w * 0.74 + i * 4, h * 0.96); g.stroke(); } }), at: 0.47, up: "back" },
    { on: "post", art: { ...lamp, w: 96, h: 17 }, at: 0.55, high: -0.22 },
  ],
  post: [-208, 687], saddle: { at: [-240, 731], long: 246, wide: 142 },
  cockpit: { kind: "road", maker: "sram", at: [492, 612], width: 390, reach: 80, drop: 124, top: { w: 19, d: 42, back: 2.8, nose: 0.38 }, sweep: 3, bare: 0.3, stem: wedge([[413, 550], [406, 579], [396, 611]], [[363, 544], [353, 576], [352, 603]], [[[363, 543], [413, 549]], [[358, 559], [410, 565]], [[353, 574], [406, 580]]]) },
  wheels: { front: Z353, rear: Z353 }, gears: { ...RED, rings: [...RED.rings] },
  bottles: [{ from: [101, 209], to: [225, 353] }, { from: [7, 172], to: [-31, 306] }],
};

// ---------------------------------------------------------------- Plasma RC TT
const plasmaSeat = outline([[30, 0], [-20, 135], [-49, 190], [-62, 217], [-92, 295], [-99, 330], [-108, 420], [-114, 466], [-118, 498]], [[-40, 0], [-70, 135], [-83, 190], [-93, 217], [-138, 295], [-155, 330], [-164, 420], [-171, 466], [-176, 498]], [foil(46), foil(36), foil(31), foil(29), foil(28), foil(27), foil(27), foil(28), foil(29)]);
const plasmaTop = outline([[-148, 468], [-60, 477], [40, 477], [200, 474], [280, 468], [380, 440]], [[-150, 498], [-60, 499], [40, 499], [200, 499], [280, 499], [380, 497]], [box(28), box(31), box(32), box(34), box(35), box(36)]);
const plasmaFork = outline([[464, 407], [471, 389], [480, 366], [505, 302], [552, 200], [585, 130], [604, 78], [607, 56]], [[393, 391], [397, 375], [404, 354], [430, 302], [490, 200], [529, 130], [558, 78], [569, 53]], [{ ...foil(29), x: 12, front: 3 }, { ...foil(24), x: 24, front: 3 }, { ...foil(20), x: 29.5 }, { ...foil(17), x: 35 }, { ...foil(13), x: 44 }, { ...foil(12), x: 51 }, { ...foil(12), x: 56 }, { ...foil(12), x: 57 }]);
const plasmaStay = along([[69, -406, 72], [64, -374, 90], [52, -305, 150], [38, -239, 210], [29, -180, 264], [17, -135, 303], [6, -112, 318]], [{ w: 11, d: 28, back: 3 }, { w: 11, d: 29, back: 3 }, { w: 10, d: 31, back: 3 }, { w: 10, d: 33, back: 3 }, { w: 11, d: 34, back: 3 }, { w: 14, d: 35 }, { w: 15, d: 35 }]);
/**
 * Plasma RC TT. Not in the catalogue, so the game does not show it. Two things switch it on: this bike moves from
 * SCOTT_EXTRA into SCOTT, and `plasma-rc` gets a line at the end of BIKES in src/sim/bikes.ts.
 */
const PLASMA: BikeSpec = {
  chart: { size: "M/54", stack: 477.5, reach: 412.5, wheelbase: 985, chainstay: 410, drop: 75, head: 72.3, source: "all4cycling.com chart of the Plasma RC TT; the wheelbase measured on Scott's side view" },
  frame: [
    shell,
    { name: "down", group: "frame", blend: 18, paint: FRAME, clear: { wheel: "front", gap: 9 }, stops: outline([[40, -24], [93, 60], [200, 180], [285, 278], [386, 391], [408, 420]], [[-34, 36], [40, 114], [140, 232], [226, 324], [320, 434], [350, 468]], [foil(48), foil(38), foil(35), foil(35), foil(35), foil(33)]) },
    // Behind the chainring the frame is filled in up to a level edge.
    { name: "fill", group: "frame", blend: 6, ends: ["flat", "flat"], paint: FRAME, stops: outline([[56, 0], [70, 70], [92, 131]], [[-46, 0], [-56, 70], [-60, 131]], [box(46), box(40), box(34)]) },
    { name: "head", group: "frame", blend: 18, ends: ["flat", "flat"], paint: FRAME, stops: outline([[464, 410], [459, 424], [452, 443], [446, 461], [435, 495]], [[386, 393], [320, 402], [300, 418], [296, 438], [270, 497]], [foil(40, { nose: 0.5, back: 3 }), foil(39, { nose: 0.48, back: 3 }), foil(37, { nose: 0.45, back: 3 }), foil(36, { nose: 0.45, back: 3 }), foil(37, { nose: 0.4, back: 3 })]) },
    { name: "top", group: "frame", blend: 22, paint: split(plasmaTop, 2, DARK, FRAME), stops: plasmaTop },
    { name: "seat", group: "frame", blend: 15, clear: { wheel: "rear", gap: 8 }, ends: ["open", "flat"], paint: split(plasmaSeat, 2, FRAME, DARK), stops: plasmaSeat },
    { name: "seatstay", group: "frame", blend: 11, mirror: true, ends: ["round", "open"], paint: split(plasmaStay, 2, FRAME, DARK), stops: plasmaStay },
    { name: "chainstay", group: "frame", blend: 13, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -418, 67], [67, -382, 60], [52, -260, 40], [34.5, -120, 14], [26, -30, 2]], [{ w: 12, d: 30 }, { w: 12, d: 35, back: 3, front: 3 }, { w: 13, d: 46, back: 3, front: 3 }, { w: 16, d: 52, back: 3, front: 3 }, { w: 22, d: 54 }]) },
    { name: "fork", group: "fork", blend: 9, mirror: true, ends: ["open", "round"], paint: split(plasmaFork, 3, FRAME, DARK), stops: plasmaFork },
    ...crown([[464, 407], [473, 393]], [[393, 391], [398, 372]], 38),
    { name: "post", paint: DARK, ends: ["open", "flat"], stops: outline([[-116, 470], [-122, 504], [-139, 650], [-144, 692]], [[-168, 470], [-174, 504], [-193, 650], [-198, 690]], [foil(21)]) },
    // Black cover that carries the level line on to the bar.
    { name: "nose", group: "cockpit", blend: 12, paint: DARK, ends: ["flat", "open"], stops: outline([[352, 486], [376, 487], [420, 489], [462, 484], [478, 486]], [[352, 505], [376, 508], [420, 511], [462, 508], [474, 502]], [{ w: 42, back: 4, front: 4 }, { w: 43, back: 4, front: 4 }, { w: 46, back: 4, front: 4 }, { w: 62, back: 4, front: 4 }, { w: 84, back: 4, front: 4 }]) },
  ],
  letters: [
    { on: "down", art: nameplate("scott", 318, 70, [0.03, 0.15, 0.94, 0.56], [["accent", 0.3, 0.8, 0.3, 0.14, 0.1], [GOLD, 0.6, 0.76, 0.2, 0.2, 0.15], [GOLD, 0.05, 0.8, 0.12, 0.14, 0.1]]), at: 0.58 },
    { on: "head", art: badge, at: 0.5, side: "front" }, { on: "chainstay", art: wide("sram", "SRAM", 56, 12, "ink"), at: 0.42 }, { on: "fork", art: wide("plasma", "PLASMA RC", 84, 12, "#d8dadb"), at: 0.55, up: "front" }, { on: "seat", art: wide("tt", "TT", 22, 14, "#d8dadb"), at: 0.82, up: "front" },
  ],
  post: [-171, 690], saddle: { at: [-240, 731], long: 236 },
  cockpit: { kind: "tt", maker: "sram", base: [476, 493], width: 384, fall: 14, wing: { w: 16, d: 46, nose: 0.36, back: 3 }, riser: [{ name: "riser", mirror: true, paint: DARK, ends: ["open", "flat"], stops: along([[70, 474, 492], [84, 472, 580], [97, 462, 660]], [{ w: 24, d: 44, nose: 0.4, back: 4 }]) }], pad: [112, 672, 455], grip: [42, 718, 714], style: "tube" }, computer: [560, 690],
  wheels: { front: Z858, rear: SUPER9 }, gears: { maker: "sram", rings: [60], cassette: CASSETTE.sram, solid: true },
  bottles: [{ from: [86, 236], to: [200, 362], aero: [48, 82], ink: ink("#17181c", "satin") }],
};

export const SCOTT: Record<string, BikeSpec> = { "foil-rc": FOIL, "addict-rc": ADDICT };
/** Finished, but without a line in the catalogue. */
export const SCOTT_EXTRA: Record<string, BikeSpec> = { "plasma-rc": PLASMA };
