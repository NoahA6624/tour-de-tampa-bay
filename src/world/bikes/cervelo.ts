import type { BikeSpec, Letter } from "./build";
import { along, outline, type P2, type Section, type Stop, type Tube } from "./loft";
import { CASSETTE } from "./parts";
import { INK, ink, mix, text, type Art, type Color, type Ink } from "./skin";
import type { Wheel } from "./wheels";

/**
 * Cervélo: S5 (the model of 2025, still current for 2027) and P5, on Reserve wheels, as Visma-Lease a Bike rode them in 2026.
 * Outlines were read off the maker's side views on cervelo.com, scaled by the wheelbase. Widths are estimates from views at an angle.
 * Paint after the team's bikes at the 2026 Tour: a dark frame, with a bright nose and fork that break up into dots towards the back.
 * Wheels: the team's own list names Reserve 57|64 for the S5, and 77 in front with a disc behind for the P5. For 2027 only Cervélo is confirmed.
 */
const FRAME = ink("frame", "metallic"), NOSE = ink("accent", "gloss"), BARE = INK.satin;
const foil = (w: number, more: Partial<Section> = {}) => ({ w, nose: 0.38, back: 5, taper: 0.66, ...more });
const box = { front: 3.4, back: 3.4 };
const shell: Tube = { name: "shell", group: "frame", blend: 12, side: [0, 0, 1], paint: FRAME, ends: ["flat", "flat"], stops: along([[-42, 0, 0], [0, 0, 0], [42, 0, 0]], [{ w: 60, d: 58 }, { w: 64, d: 62 }, { w: 60, d: 58 }]) };

// ---------------------------------------------------------------- lettering
const HEAVY = "900 100px 'Arial Black', Arial";
/** The name in its fat small letters, leaning forward. */
const word = (key: string, w: number, h: number, c: Color = "ink") => text(key, "cervélo", w, h, c, { font: HEAVY, slant: 11, gap: -5 });
const sram = (w: number, h: number, c: Color = "ink") => text("sram", "SRAM", w, h, c, { font: HEAVY, slant: 8, gap: 2 });
/** The é on the nose, in a dark oval as on the team's bikes. */
const badge: Art = { key: "badge", w: 23, h: 30, draw(g, w, h, css) {
  g.fillStyle = css("frame"); g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.48, h * 0.48, 0, 0, 7); g.fill(); g.save(); g.translate(w * 0.24, h * 0.17); g.beginPath(); const t = text("e", "é", w * 0.52, h * 0.62, "accent", { font: HEAVY, slant: 8 }); t.draw(g, t.w, t.h, css); g.restore();
} };
/**
 * Rows of dots along a tube, solid at the upper edge of the picture and fainter towards the lower one. `full` is the share
 * at the top that is painted over completely, with a soft edge.
 */
const dots = (key: string, w: number, h: number, step: number, full: number): Art => ({ key, w, h, draw(g, w, h, css) {
  g.fillStyle = css("accent"); const n = full ? 24 : 0; for (let i = 0; i < n; i++) { const a = i / n; g.globalAlpha = a < full * 0.4 ? 1 : Math.max(0, 1 - (a - full * 0.4) / (full * 0.6)); if (g.globalAlpha > 0.01) g.fillRect(0, a * h, w, h / n + 0.4); }
  for (let r = 0, y = step * 0.4; y < h; y += step * 0.72, r++) { g.globalAlpha = Math.min(1, 1.35 - (y / h) ** 2); for (let x = r % 2 ? step * 0.25 : step * 0.75; x < w; x += step) { g.beginPath(); g.arc(x, y, step * 0.27 * (1 - 0.28 * (y / h)), 0, 7); g.fill(); } }
  g.globalAlpha = 1;
} });
/** Loose slanted strokes in the second color: their start, height on the tube and length, mm. */
const strokes = (key: string, w: number, h: number, thick: number, list: [number, number, number][]): Art => ({ key, w, h, draw(g, _w, _h, css) { g.fillStyle = css("accent"); for (const [x, y, l] of list) { g.beginPath(); g.moveTo(x + 5, y); g.lineTo(x + l, y); g.lineTo(x + l - 5, y + thick); g.lineTo(x, y + thick); g.fill(); } } });
/** Three strokes around a tube, for the seat cluster. */
const bands = (w: number, h: number): Art => ({ key: "bands", w, h, draw(g, w, h, css) { g.strokeStyle = css("accent"); g.lineWidth = 5; for (const [x, a, b] of [[0.12, 0.1, 0.8], [0.46, 0.35, 0.98], [0.8, 0.02, 0.62]]) { g.beginPath(); g.moveTo(x * w + 3, a * h); g.lineTo(x * w - 3, b * h); g.stroke(); } } });
/** Fork blades: the second color, running back into the frame color along the rear edge. */
const fade = ({ around, t }: { around: number; t: number }): Ink => mix(NOSE, FRAME, Math.min(1, Math.max(0, (0.31 - Math.abs(around - 0.5)) / 0.15)) * Math.min(1, Math.max(0, (t - 0.04) / 0.2)));
/** Head tube: the same color along its front edge, where it meets the steerer. */
const lead = ({ around, t }: { around: number; t: number }): Ink => (t > 0.27 && Math.abs(around - 0.5) > 0.29 ? NOSE : FRAME);

// ---------------------------------------------------------------- Reserve wheels
const WHITE = "#eceeee";
/** Widely spaced capitals up the rear side of the wheel and down the front. */
const reserve = (key: string, w: number, h: number) => text(key, "RESERVE", w, h, WHITE, { font: "900 100px Arial", gap: 58 });
/** Dark patch between two red lines at the valve, with the depth of the rim. */
const patch = (depth: number): Art => ({ key: `patch${depth}`, w: 26, h: depth - 12, draw(g, w, h) {
  g.fillStyle = "#101113"; g.fillRect(1, 0, w - 2, h); g.fillStyle = "#b3202a"; g.fillRect(0, 0, 1.3, h); g.fillRect(w - 1.3, 0, 1.3, h);
  g.fillStyle = "#d7d9da"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "italic 700 12px Arial"; g.fillText(String(depth), w / 2, h * 0.5); g.font = "700 3.6px Arial"; g.fillText("RESERVE", w / 2, h * 0.5 + 9);
} });
const COTTON = INK.tan;
const spoked = (depth: number, width: number, wide: number, long: number, tall: number, count: number): Wheel => ({
  maker: "Reserve", model: `${depth} Turbulent Aero`, depth, width, spokes: { count, blade: [2.3, 1], ink: INK.black, lacing: "cross" }, tyre: { wide, wall: COTTON }, hub: { body: 11, flange: 20 }, valve: 0,
  art: [{ art: reserve(`reserve${depth}`, long, tall), at: [-50, 130], up: 0.52 }, { art: patch(depth), at: [0, 180], up: 0.5 }],
});
/** The mark on the disc: two peaks, one above the other, in level gold stripes. */
const peaks: Art = { key: "peaks", w: 626, h: 626, draw(g, w) {
  g.save(); g.translate(w / 2, w / 2); g.fillStyle = "#b58a45"; const fat = 8.5, bar = (y: number, a: number, b: number) => { const rim = Math.sqrt(Math.max(0, 301 ** 2 - Math.max(Math.abs(y), Math.abs(y + fat)) ** 2)), x1 = Math.min(b, rim); if (x1 <= a) return; for (const s of [1, -1]) g.fillRect(s > 0 ? a : -x1, y, x1 - a, fat); };
  for (let y = -290; y < 45; y += 21) bar(y, y < -150 ? 0 : 152 + 0.48 * (y - 40), 400);
  for (let y = 74; y < 300; y += 21) bar(y, 8 + (y - 72) * 0.53, 185 + (y - 72) * 0.46);
  g.restore();
} };
const DISC: Wheel = { maker: "Reserve", model: "Infinity Disc", depth: 60, width: 27, tyre: { wide: 29, wall: COTTON }, valve: null, disc: { left: [[20, 32], [32, 29], [55, 22], [100, 18.5], [200, 16], [313, 13]], right: [[20, 26], [40, 22], [70, 19.5], [120, 18], [200, 16], [313, 13]], ink: ink("#1d1e21", "satin"), face: { left: peaks, right: peaks } } };

// ---------------------------------------------------------------- shared shapes
const blades = (f: P2[], b: P2[], at: [number, number][]): Stop[] => outline(f, b, at.map(([x, w], i) => ({ ...foil(w), ...(i < 2 ? { front: 2.8 } : {}), x })));
const chainstay: Tube = { name: "chainstay", group: "frame", blend: 13, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -410, 65], [68, -376, 62], [60, -320, 54], [49, -235, 39], [34, -98, 17], [26, -30, 3]], [{ w: 12, d: 28 }, { w: 12, d: 27, ...box }, { w: 13, d: 29, ...box }, { w: 15, d: 33, ...box }, { w: 19, d: 40, ...box }, { w: 22, d: 48 }]) };
/** Outer steerer: flat where it meets the head tube, round in front. */
const steer = (w: number) => ({ w, nose: 0.55, front: 2.1, back: 6 });
/** Moves an edge forward, mm. The seam in front of the head tube is one line, with the two parts a little to each side of it. */
const shift = (p: P2[], by: number): P2[] => p.map(([z, y]) => [z + by, y]);
/** Head tube, flat in front where the outer steerer lies against it. */
const block = (w: number, more: Partial<Section> = {}) => ({ w, nose: 0.42, front: 6, back: 2.3, ...more });

// ---------------------------------------------------------------- S5
const SEAM: P2[] = [[412, 397], [434, 418], [458, 430], [457, 446], [450, 475], [438, 508], [423, 546]];
const S5: BikeSpec = {
  chart: { size: "56", stack: 565, reach: 392, wheelbase: 982, chainstay: 405, drop: 70, head: 73.5, rake: 43, source: "bikeinsights.com, S5 2026 size 56, from Cervélo's chart" },
  frame: [
    shell,
    { name: "down", group: "frame", blend: 20, detail: 1.4, paint: FRAME, stops: outline([[38, -20], [103, 38], [205, 152], [275, 230], [308, 284], [358, 350], [402, 388], [410, 402]], [[-16, 34], [43, 107], [146, 216], [222, 296], [266, 343], [306, 386], [340, 430], [364, 454]], [foil(54, { taper: 0.9 }), foil(46, { taper: 0.8 }), foil(43, { taper: 0.78 }), foil(42, { taper: 0.78 }), foil(42, { taper: 0.8 }), foil(42, { taper: 0.85 }), foil(41, { taper: 0.9 }), foil(38)]) },
    { name: "head", group: "frame", blend: 24, ends: ["flat", "flat"], paint: lead, stops: outline(shift(SEAM, -1.5), [[332, 402], [337, 420], [341, 435], [341, 450], [338, 472], [333, 497], [322, 536]], [block(44), block(44), block(43), block(42), block(41), block(41), block(42)]) },
    { name: "top", group: "frame", blend: 22, paint: FRAME, stops: outline([[-156, 436], [-124, 450], [-94, 472], [0, 486], [100, 500], [200, 514], [285, 521], [345, 512], [384, 540]], [[-168, 481], [-130, 487], [-96, 493], [0, 506], [100, 523], [200, 541], [300, 557], [350, 565], [384, 568]], [{ w: 33, ...box }, { w: 34, ...box }, { w: 36, ...box }, { w: 38, ...box }, { w: 39, ...box }, { w: 40, ...box }, { w: 41, ...box }, { w: 42, ...box }]) },
    // Cut close around the wheel below, a slab above.
    { name: "seat", group: "frame", blend: 14, clear: { wheel: "rear", gap: 11 }, ends: ["open", "flat"], paint: FRAME, stops: outline([[16, 0], [-14, 90], [-39, 175], [-62, 230], [-88, 281], [-108, 316], [-124, 350], [-136, 395], [-141, 425], [-146, 455], [-150, 484]], [[-32, 0], [-60, 90], [-84, 175], [-106, 230], [-134, 281], [-160, 314], [-184, 345], [-189, 395], [-195, 425], [-201, 455], [-207, 477]], [foil(44), foil(36), foil(33), foil(32), foil(31), foil(31), foil(30), foil(29), foil(29), foil(30), foil(31)]) },
    { name: "seatstay", group: "frame", blend: 10, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -406, 64], [69, -406, 92], [67, -392, 123], [62, -363, 153], [55, -322, 187], [39, -240, 259], [27, -190, 303], [18, -162, 326], [9, -146, 336]], [{ w: 12, d: 28, back: 3 }, { w: 12, d: 27, back: 3 }, { w: 11, d: 26, back: 3 }, { w: 11, d: 26, back: 3 }, { w: 10, d: 27, back: 3 }, { w: 10, d: 27, back: 3 }, { w: 11, d: 28, back: 3 }, { w: 13, d: 29, back: 3 }, { w: 14, d: 28 }]) },
    chainstay,
    { name: "nose", group: "fork", blend: 16, ends: ["open", "flat"], paint: NOSE, stops: outline([[497, 398], [498, 414], [501, 431], [496, 448], [486, 474], [473, 505], [457, 541], [449, 558]], [[428, 403], ...shift(SEAM.slice(1), 1.5), [392, 554]], [steer(48), steer(46), steer(44), steer(42.5), steer(41.5), steer(41.5), steer(42.5), steer(42.5)]) },
    { name: "crown", group: "fork", blend: 7, ends: ["flat", "flat"], paint: NOSE, stops: outline([[498, 416], [501, 397]], [[428, 409], [430, 389]], [{ w: 48, nose: 0.5 }, { w: 50, nose: 0.5 }]) },
    { name: "fork", group: "fork", blend: 8, mirror: true, ends: ["open", "round"], paint: fade, stops: blades([[498, 416], [500, 399], [506, 372], [512, 345], [531, 296], [556, 222], [587, 132], [600, 95], [611, 55]], [[424, 409], [424, 392], [432, 370], [443, 352], [466, 298], [500, 221], [533, 131], [549, 91], [565, 50]], [[11, 25], [23, 25], [30, 23], [33, 21], [40, 17], [47, 15], [53, 13], [56, 12.5], [57, 12]]) },
    // What shows in the seam between head tube and steerer.
    { name: "race", paint: INK.matte, stops: outline(shift(SEAM, 9), shift(SEAM, -9), [{ w: 37, ...box }, { w: 36, ...box }, { w: 35, ...box }]) },
    { name: "post", paint: BARE, ends: ["open", "round"], stops: outline([[-150, 455], [-158, 484], [-179, 600], [-191, 672], [-190, 690]], [[-200, 455], [-206, 484], [-228, 600], [-243, 668], [-251, 690]], [foil(22), foil(22), foil(21), foil(24), foil(26)]) },
  ],
  letters: [
    { on: "down", art: word("cervelo", 380, 62), at: 0.53, high: -0.07 }, { on: "head", art: dots("headdots", 112, 72, 11, 0.42), at: 0.58, high: 0.17, up: "front" }, { on: "nose", art: badge, at: 0.56, side: "front" },
    { on: "fork", art: dots("forkdots", 300, 25, 10, 0), at: 0.54, high: -0.16, up: "front" }, { on: "chainstay", art: sram(78, 17), at: 0.52, up: "back" }, { on: "seat", art: bands(66, 46), at: 0.86, up: "front" },
    { on: "top", art: strokes("dashes", 330, 17, 5.5, [[4, 2, 46], [66, 11, 50], [142, 3, 54], [214, 11, 48], [276, 2, 50]]), at: 0.52, up: "back" }, { on: "post", art: word("post", 62, 12, "#8d9196"), at: 0.55, up: "front" },
  ],
  post: [-222, 692], saddle: { at: [-240, 731], rails: BARE },
  // One piece: a block on the head tube that splits into two arms, with open air between them and the bar.
  cockpit: { kind: "road", maker: "sram", at: [510, 617], width: 384, reach: 72, drop: 124, flare: 20, bare: 0.34, top: { w: 19, d: 35, back: 2.8, nose: 0.4 }, sweep: 20, ink: BARE, stem: [
    { name: "stem", group: "cockpit", blend: 12, ends: ["flat", "round"], paint: BARE, stops: outline([[372, 553], [398, 552], [434, 553], [447, 558]], [[367, 569], [396, 576], [422, 587], [438, 594]], [{ w: 41, ...box }, { w: 44, ...box }, { w: 46, ...box }, { w: 34, ...box }]) },
    { name: "arm", group: "cockpit", blend: 9, mirror: true, paint: BARE, stops: along([[11, 412, 572], [17, 432, 580], [32, 459, 595], [47, 484, 609], [57, 503, 617]], [{ w: 24, d: 26, ...box }, { w: 24, d: 27, ...box }, { w: 21, d: 25, back: 3 }, { w: 21, d: 21, back: 3 }, { w: 25, d: 17, back: 3 }]) },
  ] },
  computer: [578, 630],
  wheels: { front: spoked(57, 34, 30, 168, 24, 20), rear: spoked(64, 31, 29, 168, 25, 24) }, gears: { maker: "sram", rings: [54, 41], cassette: CASSETTE.sram },
  bottles: [{ from: [65, 192], to: [192, 326], ink: ink("accent", "satin") }, { from: [22, 126], to: [-42, 304], ink: ink("accent", "satin") }],
};

// ---------------------------------------------------------------- P5
const SEAM5: P2[] = [[428, 390], [440, 412], [461, 424], [459, 446], [446, 480], [431, 507]];
const P5: BikeSpec = {
  chart: { size: "54", stack: 498, reach: 420, wheelbase: 995, chainstay: 405, drop: 75, head: 72.5, rake: 43, source: "bikeinsights.com, P5 2026 size 54, from Cervélo's chart" },
  frame: [
    shell,
    { name: "down", group: "frame", blend: 20, detail: 1.4, paint: FRAME, stops: outline([[40, -22], [105, 22], [180, 100], [240, 172], [284, 226], [338, 304], [390, 364], [420, 384], [426, 398]], [[-14, 36], [41, 82], [116, 161], [178, 227], [228, 280], [288, 346], [334, 394], [362, 434], [386, 460]], [foil(52, { taper: 0.9 }), foil(44, { taper: 0.8 }), foil(39, { taper: 0.76 }), foil(38, { taper: 0.76 }), foil(38, { taper: 0.78 }), foil(37, { taper: 0.8 }), foil(37, { taper: 0.85 }), foil(36, { taper: 0.9 }), foil(33)]) },
    { name: "head", group: "frame", blend: 24, ends: ["flat", "flat"], paint: lead, stops: outline(shift(SEAM5, -1.5), [[360, 400], [362, 420], [368, 436], [367, 452], [360, 474], [346, 506]], [block(38), block(38), block(37), block(36), block(36), block(37)]) },
    { name: "top", group: "frame", blend: 22, paint: FRAME, stops: outline([[-116, 458], [-60, 474], [0, 486], [128, 490], [250, 492], [330, 490], [390, 498]], [[-130, 498], [-60, 505], [0, 509], [128, 518], [250, 526], [330, 530], [390, 532]], [{ w: 30, ...box }, { w: 31, ...box }, { w: 32, ...box }, { w: 34, ...box }, { w: 35, ...box }, { w: 36, ...box }, { w: 37, ...box }]) },
    // Below it follows the wheel; above it leans back and spreads into the stays.
    { name: "seat", group: "frame", blend: 18, clear: { wheel: "rear", gap: 11 }, ends: ["open", "flat"], paint: FRAME, stops: outline([[14, 0], [-8, 105], [-24, 176], [-44, 232], [-64, 301], [-77, 350], [-75, 385], [-58, 414], [-42, 444], [-34, 488]], [[-36, 0], [-58, 105], [-74, 176], [-98, 232], [-134, 292], [-166, 334], [-186, 384], [-186, 430], [-166, 464], [-137, 497]], [foil(44), foil(34), foil(30), foil(28), foil(27), foil(27), foil(27), foil(27), foil(28), foil(29)]) },
    { name: "seatstay", group: "frame", blend: 12, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -405, 64], [68, -400, 98], [65, -384, 130], [60, -357, 171], [55, -330, 207], [42, -278, 281], [27, -227, 353], [16, -206, 381], [7, -188, 400]], [{ w: 12, d: 30, back: 3 }, { w: 12, d: 28, back: 3 }, { w: 11, d: 27, back: 3 }, { w: 11, d: 26, back: 3 }, { w: 10, d: 26, back: 3 }, { w: 10, d: 27, back: 3 }, { w: 11, d: 29, back: 3 }, { w: 13, d: 33, back: 3 }, { w: 13, d: 34 }]) },
    chainstay,
    { name: "nose", group: "fork", blend: 16, ends: ["open", "flat"], paint: NOSE, stops: outline([[515, 400], [516, 412], [519, 426], [520, 446], [508, 482], [496, 510], [491, 517]], [...shift(SEAM5, 1.5), [404, 514]], [steer(44), steer(41), steer(38), steer(36.5), steer(36.5), steer(37.5), steer(37)]) },
    { name: "crown", group: "fork", blend: 7, ends: ["flat", "flat"], paint: NOSE, stops: outline([[515, 414], [516, 402]], [[444, 408], [446, 390]], [{ w: 43, nose: 0.5 }, { w: 45, nose: 0.5 }]) },
    { name: "fork", group: "fork", blend: 8, mirror: true, ends: ["open", "round"], paint: fade, stops: blades([[516, 412], [517, 399], [522, 376], [527, 356], [541, 312], [572, 214], [599, 126], [612, 84], [619, 53]], [[440, 408], [443, 392], [453, 369], [464, 348], [483, 304], [523, 212], [552, 128], [573, 86], [583, 51]], [[10, 22], [22, 22.5], [29, 20], [32.5, 18], [40, 15], [48, 13.5], [54, 12.5], [56, 12], [57, 12]]) },
    { name: "race", paint: INK.matte, stops: outline(shift(SEAM5, 9), shift(SEAM5, -9), [{ w: 32, ...box }, { w: 31, ...box }, { w: 30, ...box }]) },
    { name: "post", paint: BARE, ends: ["open", "round"], stops: outline([[-101, 470], [-104, 505], [-113, 590], [-122, 652], [-114, 676], [-120, 690]], [[-157, 470], [-161, 505], [-174, 590], [-184, 646], [-208, 672], [-222, 690]], [foil(21), foil(21), foil(20), foil(21), foil(24), foil(26)]) },
    // Deep beams that carry the forearms out to the grips.
    { name: "beam", group: "aero", blend: 10, mirror: true, ends: ["flat", "round"], paint: BARE, stops: outline([[358, 661], [462, 672], [552, 686], [632, 703], [702, 717]], [[372, 622], [472, 628], [560, 650], [640, 678], [707, 698]], [{ w: 70, back: 3, front: 6, x: 111 }, { w: 66, back: 3, front: 6, x: 91 }, { w: 50, back: 3, front: 4, x: 74 }, { w: 35, back: 3, front: 3, x: 57 }, { w: 27, x: 45 }]) },
  ],
  letters: [
    { on: "down", art: word("cervelo", 362, 60), at: 0.55, high: -0.07 }, { on: "head", art: dots("headdots", 72, 56, 11, 0.42), at: 0.66, high: 0.18, up: "front" }, { on: "nose", art: badge, at: 0.48, side: "front" },
    { on: "fork", art: dots("forkdots", 290, 21, 10, 0), at: 0.54, high: -0.16, up: "front" }, { on: "chainstay", art: sram(80, 17), at: 0.52, up: "back" }, { on: "seat", art: bands(66, 54), at: 0.84, high: -0.12, up: "front" },
    { on: "top", art: strokes("dashes", 300, 17, 5.5, [[4, 2, 46], [74, 11, 52], [160, 3, 54], [238, 10, 50]]), at: 0.55, up: "back" }, { on: "beam", art: word("beam", 58, 13, WHITE), at: 0.8, up: "front" },
  ] satisfies Letter[],
  post: [-184, 692], saddle: { at: [-224, 731], long: 236, rails: BARE },
  // The bar grows out of the top tube and drops to the grips; one column behind it carries the arm rests.
  cockpit: { kind: "tt", maker: "sram", base: [508, 531], width: 388, fall: 34, wing: { w: 16, d: 60, nose: 0.36, back: 3 }, ink: BARE, pad: [110, 672, 455], grip: [43, 718, 712], style: "tray", riser: [
    { name: "deck", group: "cockpit", blend: 14, ends: ["flat", "open"], paint: BARE, stops: outline([[388, 519], [430, 519], [478, 521], [510, 526]], [[386, 534], [426, 541], [478, 543], [508, 536]], [{ w: 38, ...box }, { w: 42, ...box }, { w: 56, ...box }, { w: 70, ...box }]) },
    { name: "riser", group: "cockpit", blend: 12, paint: INK.black, stops: outline([[491, 534], [480, 576], [470, 616], [476, 642]], [[443, 534], [434, 576], [425, 616], [410, 642]], [foil(23), foil(22), foil(24), { w: 56, ...box }]) },
    { name: "bridge", group: "aero", blend: 12, side: [0, 1, 0], mirror: true, paint: BARE, stops: along([[0, 444, 646], [108, 450, 654]], [{ w: 17, d: 72, back: 3 }, { w: 13, d: 70, back: 3 }]) },
  ] },
  wheels: { front: spoked(77, 32, 30, 205, 30, 24), rear: DISC }, gears: { maker: "sram", rings: [68], cassette: CASSETTE.sram, solid: true },
  bottles: [{ from: [50, 153], to: [177, 288], ink: ink("accent", "satin") }],
};

export const CERVELO: Record<string, BikeSpec> = { "s5": S5, "p5": P5 };
