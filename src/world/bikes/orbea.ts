import type { BikeSpec } from "./build";
import { along, outline, type P2, type Section, type Tube } from "./loft";
import { CASSETTE, stem } from "./parts";
import { INK, ink, type Art, type Color, type Ink } from "./skin";
import type { RimArt, Wheel } from "./wheels";

/**
 * Orbea: the light Orca, the 2027 Orca Aero (shown in July 2026) and the Ordu time trial bike, on Oquo wheels.
 * Outlines were read off the side views on orbea.com (December 2026), scaled by the wheelbase.
 */
const FRAME = ink("frame", "metallic"), ACCENT = ink("accent", "metallic"), BARE = INK.raw;
const foil = (w: number, more: Partial<Section> = {}) => ({ w, nose: 0.38, back: 5, taper: 0.65, ...more });

// ---------------------------------------------------------------- lettering
/** Wide letters drawn as one broad line with round corners, the way Orbea and Oquo write their names. Each path is in shares of the letter's box. */
const GLYPH: Record<string, [number, number][][]> = {
  O: [[[0.5, 0], [1, 0], [1, 1], [0, 1], [0, 0], [0.5, 0]]],
  Q: [[[0.5, 0], [1, 0], [1, 1], [0, 1], [0, 0], [0.5, 0]], [[0.62, 0.62], [1.04, 1.12]]],
  U: [[[0, -0.13], [0, 1], [1, 1], [1, -0.13]]],
  R: [[[0, 1.13], [0, 0], [1, 0], [1, 0.6], [0.1, 0.6]], [[0.52, 0.6], [1, 1.13]]],
  B: [[[0.5, 0], [0.94, 0], [0.94, 0.5], [0.1, 0.5]], [[0.5, 0.5], [1, 0.5], [1, 1], [0, 1], [0, 0], [0.55, 0]]],
  E: [[[1.05, 0], [0, 0], [0, 1], [1.05, 1]], [[0, 0.5], [0.98, 0.5]]],
  A: [[[0, 1.13], [0, 0], [1, 0], [1, 1.13]], [[0, 0.62], [1, 0.62]]],
};
const wordmark = (key: string, word: string, w: number, h: number, color: Color = "ink", slant = 14, line = 0.22): Art => ({ key, w, h, draw(g, W, H, css) {
  const lean = Math.tan((slant * Math.PI) / 180) * H, n = word.length, gap = H * 0.2, box = (W - lean - gap * (n - 1)) / n, t = H * line, bx = box - t, by = H - t;
  g.save(); g.transform(1, 0, -lean / H, 1, lean, 0); g.strokeStyle = css(color); g.lineWidth = t; g.lineJoin = "round"; g.lineCap = "butt";
  [...word].forEach((c, k) => { for (const path of GLYPH[c]) { const P = path.map(([x, y]): [number, number] => [k * (box + gap) + t / 2 + x * bx, t / 2 + y * by]); g.beginPath(); g.moveTo(...P[0]); for (let i = 1; i < P.length - 1; i++) g.arcTo(...P[i], ...P[i + 1], Math.min(bx, by) * 0.32); g.lineTo(...P[P.length - 1]); g.stroke(); } });
  g.restore();
} });

// ---------------------------------------------------------------- Oquo wheels
const WHITE = "#eef0f0", oquo = (key: string, w: number, h: number, up: number, at = [0, 180]): RimArt[] => [{ art: wordmark(key, "OQUO", w, h, WHITE, 10, 0.24), at, up }];
/** RA57LTD CS: 57 mm deep, 32 wide, 20 flat carbon spokes. The stock wheel of the new Orca Aero; the team lists the RA57. */
const RA57: Wheel = { maker: "Oquo", model: "RA57LTD CS", depth: 57, width: 32, spokes: { count: 20, blade: [4.2, 1.6], ink: INK.black }, tyre: { wide: 29 }, art: oquo("ra57", 150, 25, 0.52), hub: { body: 13, flange: 20 } };
/** RP50LTD: the shallower wheel for the mountains. Its width of 30 mm outside is an estimate. */
const RP50: Wheel = { maker: "Oquo", model: "RP50LTD", depth: 50, width: 30, spokes: { count: 24, blade: [2.4, 1] }, tyre: { wide: 29 }, art: oquo("rp50", 118, 19, 0.52), hub: { body: 12, flange: 20 } };
/** RA80LTD: 80 mm deep, 24 bladed steel spokes. */
const RA80: Wheel = { maker: "Oquo", model: "RA80LTD", depth: 80, width: 32, spokes: { count: 24, blade: [2.6, 1] }, tyre: { wide: 28 }, /* Turned forward, clear of the fork. */ art: [{ ...oquo("ra80", 190, 34, 0.5, [28, 208])[0], side: "right" }, { ...oquo("ra80", 190, 34, 0.5, [-28, 152])[0], side: "left" }], hub: { body: 13, flange: 20 } };
/** Full disc for the team's time trials. Oquo sells none and the maker of the team's is not confirmed: lettering and shape are a guess. */
const discFace = (key: string, by: number): Art => ({ key, w: 626, h: 626, draw(g, w, _, css) {
  const m = w / 2, a = wordmark("o", "OQUO", 270, 48, WHITE, 10, 0.24); g.save(); g.translate(m - 135 + by, 104); a.draw(g, a.w, a.h, css); g.restore();
  g.lineWidth = 9; for (const [from, to, c] of [[0.18, 0.82, "accent"], [1.18, 1.82, "frame"]] as [number, number, Color][]) { g.strokeStyle = css(c); g.beginPath(); g.arc(m, m, 292, from * Math.PI, to * Math.PI); g.stroke(); }
} });
const DISC: Wheel = { maker: "Oquo", model: "disc", depth: 60, width: 27, tyre: { wide: 28 }, valve: null, disc: { left: [[20, 32], [34, 28], [60, 19], [140, 14.5], [240, 13.5], [313, 13]], right: [[20, 26], [40, 22], [60, 18], [140, 14.5], [240, 13.5], [313, 13]], ink: INK.raw, face: { left: discFace("discL", 48), right: discFace("discR", -48) } } };

const shell = (paint: Ink): Tube => ({ name: "shell", group: "frame", blend: 14, side: [0, 0, 1], paint, ends: ["flat", "flat"], stops: along([[-42, 2, 0], [0, 2, 0], [42, 2, 0]], [{ w: 60, d: 58 }, { w: 66, d: 64 }, { w: 60, d: 58 }]) });
const box = { back: 3, front: 3 };

// ---------------------------------------------------------------- Orca
/** Slim, nearly round tubes, thin straight stays that run up to the top tube, and a top tube that falls to the seat. */
const ORCA: BikeSpec = {
  chart: { size: "55", stack: 572, reach: 391, wheelbase: 991.4, chainstay: 408, drop: 70, head: 73, rake: 43, source: "bikeinsights.com, Orca OMX size 55, 2024 frame, still raced in 2026" },
  frame: [
    shell(BARE),
    { name: "down", group: "frame", blend: 18, paint: [{ to: 0.2, ink: BARE, fade: 0.18 }, { to: 1, ink: FRAME }], stops: outline([[26, -15], [103, 84], [190, 181], [244, 241], [298, 301], [334, 342], [412, 424]], [[-15, 28], [72, 111], [159, 208], [213, 268], [266, 328], [302, 370], [384, 450]], [{ w: 48, back: 2.5 }, { w: 44, back: 2.5, nose: 0.46 }, { w: 42, back: 2.5, nose: 0.46 }, { w: 40, back: 2.5, nose: 0.46 }, { w: 38 }]) },
    { name: "head", group: "frame", blend: 22, ends: ["flat", "flat"], paint: FRAME, stops: outline([[458, 408], [445, 428], [436, 456], [427, 500], [413, 566]], [[368, 404], [372, 428], [377, 456], [376, 500], [366, 564]], [{ w: 48, nose: 0.5 }, { w: 44, nose: 0.5 }, { w: 41, nose: 0.52 }, { w: 40, nose: 0.52 }, { w: 44, nose: 0.5 }]) },
    { name: "top", group: "frame", blend: 18, paint: FRAME, stops: outline([[-150, 470], [-90, 475], [0, 487], [103, 501], [206, 520], [309, 534], [392, 530]], [[-158, 490], [-90, 495], [0, 507], [103, 522], [206, 542], [309, 557], [392, 564]], [{ w: 34, ...box }, { w: 36, ...box }, { w: 38, ...box }, { w: 39, ...box }, { w: 39, ...box }, { w: 39, ...box }, { w: 38 }]) },
    { name: "seat", group: "frame", blend: 14, clear: { wheel: "rear", gap: 5 }, ends: ["open", "flat"], paint: [{ to: 0.42, ink: BARE, fade: 0.2 }, { to: 1, ink: FRAME }], stops: outline([[14, 0], [-45, 120], [-62, 180], [-81, 240], [-104, 320], [-129, 400], [-154, 490]], [[-24, 0], [-78, 120], [-93, 180], [-112, 240], [-136, 320], [-161, 400], [-186, 490]], [{ w: 42 }, { w: 34, back: 3 }, { w: 31, back: 3 }, { w: 30, back: 3 }]) },
    { name: "seatstay", group: "frame", blend: 9, mirror: true, ends: ["round", "open"], paint: [{ to: 0.68, ink: BARE, fade: 0.25 }, { to: 1, ink: FRAME }], stops: along([[69, -404, 70], [66, -391, 120], [58, -360, 174], [51, -330, 222], [43, -300, 270], [29, -240, 358], [18, -190, 434], [8, -166, 474]], [{ w: 11, d: 26, back: 3 }, { w: 11, d: 18, back: 3 }, { w: 10, d: 14, back: 3 }, { w: 10, d: 13, back: 3 }, { w: 10, d: 13, back: 3 }, { w: 10, d: 13, back: 3 }, { w: 11, d: 14 }, { w: 13, d: 16 }]) },
    { name: "chainstay", group: "frame", blend: 12, mirror: true, ends: ["round", "open"], paint: BARE, stops: along([[69, -414, 66], [68, -384, 44], [63, -350, 30], [50, -270, 20], [35, -130, 9], [26, -30, 1]], [{ w: 12, d: 28 }, { w: 12, d: 28, ...box }, { w: 13, d: 25, ...box }, { w: 15, d: 26, ...box }, { w: 18, d: 33, ...box }, { w: 22, d: 40 }]) },
    { name: "fork", group: "fork", blend: 9, mirror: true, ends: ["open", "round"], paint: [{ to: 0.5, ink: FRAME }, { to: 0.8, ink: FRAME, fade: 0.3 }, { to: 1, ink: BARE }], stops: outline([[458, 406], [462, 388], [486, 340], [505, 290], [540, 210], [568, 150], [592, 90], [602, 58]], [[368, 402], [396, 382], [448, 338], [474, 288], [511, 208], [540, 148], [566, 88], [576, 55]], [{ ...foil(33), x: 12 }, { ...foil(27), x: 23 }, { ...foil(20), x: 34 }, { ...foil(17), x: 40 }, { ...foil(15), x: 47 }, { ...foil(14), x: 52 }, { ...foil(13), x: 56 }, { ...foil(13), x: 57 }]) },
    { name: "crown", group: "fork", blend: 9, ends: ["flat", "flat"], paint: FRAME, stops: outline([[458, 408], [462, 394]], [[376, 405], [394, 389]], [{ w: 40, nose: 0.5 }, { w: 34, nose: 0.5 }]) },
    { name: "race", paint: INK.matte, stops: along([[414, 392], [410, 416]], [{ w: 40, d: 76, nose: 0.5 }]) },
    { name: "post", paint: BARE, ends: ["open", "round"], stops: outline([[-148, 466], [-168, 530], [-186, 590], [-216, 690]], [[-176, 474], [-196, 536], [-214, 596], [-243, 690]], [{ w: 25, back: 3.5 }]) },
    { name: "collar", group: "frame", blend: 1, paint: INK.matte, ends: ["flat", "flat"], stops: along([[390, 564], [387, 582]], [{ w: 45, d: 50 }, { w: 40, d: 50 }]) },
  ],
  letters: [
    { on: "down", art: wordmark("orbea", "ORBEA", 262, 27), at: 0.62 }, { on: "head", art: wordmark("badge", "O", 24, 17, "ink", 8, 0.26), at: 0.62, side: "front" }, { on: "top", art: wordmark("orca", "ORBEA", 74, 9, "ink"), at: 0.78, up: "back" },
  ],
  post: [-229, 690], saddle: { at: [-240, 731], rails: BARE },
  cockpit: { kind: "road", maker: "shimano", at: [494, 616], width: 392, reach: 76, drop: 125, top: { w: 20, d: 44, back: 2.8, nose: 0.4 }, sweep: 4, stem: [stem([388, 570], [494, 616], { w: 38, d: 50 }, { w: 36, d: 27, ...box }, BARE)] },
  wheels: { front: RP50, rear: RP50 }, gears: { maker: "shimano", rings: [54, 40], cassette: CASSETTE.shimano },
  bottles: [{ from: [80, 176], to: [205, 316] }, { from: [-10, 148], to: [-64, 326] }],
};

// ---------------------------------------------------------------- Orca Aero
/** Third model: a head that grows from 72 mm at the top to over 110 at the crown, broad fork blades set wide of the tire, a down tube that follows the wheel, and very low, thin stays. */
const AERO: BikeSpec = {
  chart: { size: "57", stack: 578, reach: 397, wheelbase: 995, chainstay: 408, drop: 76, head: 73.2, rake: 43, source: "BikeRadar test of the 2027 Orca Aero, size 57; drop from tour-magazin.de" },
  frame: [
    shell(FRAME),
    { name: "down", group: "frame", blend: 20, clear: { wheel: "front", gap: 10 }, paint: FRAME, stops: outline([[34, -18], [109, 42], [194, 131], [250, 191], [285, 250], [327, 300], [371, 344], [426, 402]], [[-18, 36], [56, 92], [139, 180], [193, 238], [239, 292], [287, 344], [329, 388], [388, 436]], [foil(60, { taper: 0.9 }), foil(58, { taper: 0.86, nose: 0.44 }), foil(54, { taper: 0.86, nose: 0.44 }), foil(50, { taper: 0.86, nose: 0.42 }), foil(46, { taper: 0.84, nose: 0.42 }), foil(44, { taper: 0.82 }), foil(42, { taper: 0.8 }), foil(38, { taper: 0.8 })]) },
    { name: "head", group: "frame", blend: 26, ends: ["flat", "flat"], paint: FRAME, stops: outline([[482, 411], [474, 432], [464, 460], [455, 490], [446, 522], [435, 566]], [[356, 405], [355, 432], [354, 460], [354, 490], [357, 522], [362, 564]], [{ w: 46, nose: 0.62, front: 1.9 }, { w: 41, nose: 0.64, front: 1.8 }, { w: 38, nose: 0.62, front: 1.75 }, { w: 37, nose: 0.6, front: 1.75 }, { w: 39, nose: 0.56, front: 1.85 }, { w: 43, nose: 0.52, front: 1.95 }]) },
    { name: "top", group: "frame", blend: 22, paint: FRAME, stops: outline([[-140, 500], [-60, 508], [0, 513], [104, 519], [207, 526], [311, 527], [390, 506]], [[-150, 529], [-60, 534], [0, 538], [104, 545], [207, 553], [311, 560], [390, 565]], [{ w: 32, ...box }, { w: 33, ...box }, { w: 34, ...box }, { w: 36, ...box }, { w: 38, ...box }, { w: 39, ...box }, { w: 38 }]) },
    { name: "seat", group: "frame", blend: 15, clear: { wheel: "rear", gap: 8 }, ends: ["open", "flat"], paint: [{ to: 0.6, ink: FRAME }, { to: 0.68, ink: ACCENT, slant: 10 }, { to: 1, ink: FRAME }], stops: outline([[18, 0], [-24, 130], [-41, 190], [-60, 255], [-79, 320], [-103, 400], [-140, 530]], [[-46, 0], [-74, 130], [-92, 190], [-110, 255], [-127, 320], [-149, 400], [-187, 530]], [foil(44), foil(32), foil(29), foil(27), foil(26), foil(26), foil(27)]) },
    { name: "seatstay", group: "frame", blend: 11, mirror: true, ends: ["round", "open"], paint: [{ to: 0.7, ink: BARE, slant: 8 }, { to: 1, ink: FRAME }], stops: along([[69, -404, 70], [64, -376, 96], [51, -300, 154], [38, -240, 203], [26, -180, 254], [14, -128, 298], [6, -104, 317]], [{ w: 11, d: 27, back: 3 }, { w: 11, d: 24, back: 3 }, { w: 10, d: 21, back: 3 }, { w: 10, d: 21, back: 3 }, { w: 10, d: 21, back: 3 }, { w: 12, d: 22 }, { w: 14, d: 23 }]) },
    { name: "chainstay", group: "frame", blend: 13, mirror: true, ends: ["round", "open"], paint: [{ to: 0.42, ink: BARE, slant: 8 }, { to: 1, ink: FRAME }], stops: along([[69, -414, 66], [68, -384, 48], [63, -350, 33], [51, -280, 24], [37, -150, 12], [27, -30, 1]], [{ w: 12, d: 30 }, { w: 12, d: 32, ...box }, { w: 13, d: 31, ...box }, { w: 15, d: 33, ...box }, { w: 18, d: 41, ...box }, { w: 22, d: 50 }]) },
    { name: "fork", group: "fork", blend: 9, mirror: true, ends: ["open", "round"], paint: [{ to: 0.7, ink: FRAME, slant: 30 }, { to: 0.76, ink: ACCENT, slant: 30 }, { to: 1, ink: BARE }], stops: outline([[483, 409], [493, 388], [516, 340], [543, 280], [569, 220], [594, 160], [615, 100], [617, 57]], [[358, 403], [388, 382], [434, 334], [471, 276], [501, 214], [532, 154], [560, 96], [577, 54]], [{ ...foil(36), x: 14 }, { ...foil(27, { front: 2.6 }), x: 28 }, { ...foil(20), x: 40 }, { ...foil(16), x: 46 }, { ...foil(14.5), x: 51 }, { ...foil(13.5), x: 55 }, { ...foil(13), x: 57 }, { ...foil(13), x: 57 }]) },
    { name: "crown", group: "fork", blend: 9, ends: ["flat", "flat"], paint: FRAME, stops: outline([[483, 410], [489, 395]], [[374, 406], [396, 390]], [{ w: 40, nose: 0.6 }, { w: 36, nose: 0.6 }]) },
    { name: "race", paint: INK.matte, stops: along([[426, 395], [421, 420]], [{ w: 38, d: 108, nose: 0.6 }]) },
    { name: "post", paint: BARE, ends: ["open", "round"], stops: outline([[-134, 500], [-155, 560], [-167, 600], [-194, 690]], [[-176, 510], [-197, 566], [-209, 606], [-236, 690]], [foil(19)]) },
    { name: "collar", group: "frame", blend: 1, paint: INK.matte, ends: ["flat", "flat"], stops: along([[398, 563], [395, 586]], [{ w: 43, d: 74, nose: 0.52 }, { w: 40, d: 68 }]) },
  ],
  letters: [
    { on: "down", art: wordmark("orbea", "ORBEA", 292, 36), at: 0.55 }, { on: "head", art: wordmark("badge", "O", 24, 17, "ink", 8, 0.26), at: 0.66, side: "front" },
    { on: "top", art: wordmark("top", "ORBEA", 84, 11), at: 0.72, up: "back" }, { on: "chainstay", art: wordmark("chain", "ORBEA", 92, 12), at: 0.64, up: "back" },
  ],
  post: [-214, 690], saddle: { at: [-240, 731], rails: BARE },
  cockpit: { kind: "road", maker: "shimano", at: [494, 616], width: 380, reach: 78, drop: 125, top: { w: 19, d: 50, back: 3, nose: 0.36 }, sweep: 6, stem: [stem([396, 574], [494, 616], { w: 38, d: 66 }, { w: 40, d: 29, ...box }, BARE, 70)] },
  wheels: { front: RA57, rear: RA57 }, gears: { maker: "shimano", rings: [54, 40], cassette: CASSETTE.shimano },
  bottles: [{ from: [91, 189], to: [215, 328] }, { from: [-4, 165], to: [-58, 343] }],
};

// ---------------------------------------------------------------- Ordu
/** The fork's nose stands in front of the head, so the front is one deep, dark block. Level top tube, a broad seat tube around the wheel, and a post as deep as the tube. */
const ahead = (p: P2[], by: number): P2[] => p.map(([z, y]) => [z + by, y]);
const NOSE = ink("#1a1b1e", "satin");
const ORDU: BikeSpec = {
  chart: { size: "M", stack: 515, reach: 410, wheelbase: 995.4, chainstay: 405, drop: 72, head: 72.5, source: "tredz.co.uk geometry chart, Ordu 2024, still sold for 2027" },
  frame: [
    shell(FRAME),
    { name: "down", group: "frame", blend: 20, clear: { wheel: "front", gap: 8 }, paint: [{ to: 0.8, ink: FRAME, slant: -30 }, { to: 0.84, ink: ACCENT, slant: -30 }, { to: 1, ink: NOSE }], stops: outline([[38, -18], [131, 60], [193, 120], [255, 180], [305, 240], [348, 300], [388, 342], [424, 392]], [[-22, 34], [84, 108], [144, 168], [206, 229], [262, 284], [314, 335], [341, 375], [360, 432]], [foil(52), foil(42), foil(38), foil(36), foil(35), foil(35), foil(36), foil(34)]) },
    { name: "head", group: "frame", blend: 24, ends: ["flat", "flat"], paint: NOSE, stops: outline([[446, 393], [444, 420], [443, 450], [441, 480], [440, 507]], [[362, 393], [363, 420], [352, 450], [316, 478], [280, 503]], [{ w: 42, ...box }, { w: 40, ...box }, { w: 39, ...box }, { w: 39, ...box }, { w: 40, ...box }]) },
    { name: "top", group: "frame", blend: 22, paint: [{ to: 0.6, ink: FRAME, slant: 26 }, { to: 0.64, ink: ACCENT, slant: 26 }, { to: 1, ink: NOSE }], stops: outline([[-110, 474], [-50, 479], [100, 480], [200, 480], [300, 472], [380, 450]], [[-128, 503], [-50, 504], [100, 505], [200, 505], [300, 506], [380, 507]], [{ w: 32, ...box }, { w: 33, ...box }, { w: 35, ...box }, { w: 37, ...box }, { w: 39, ...box }, { w: 40, ...box }]) },
    { name: "seat", group: "frame", blend: 15, clear: { wheel: "rear", gap: 7 }, ends: ["open", "flat"], paint: FRAME, stops: outline([[16, 0], [-32, 150], [-38, 210], [-45, 280], [-52, 340], [-57, 390], [-64, 450], [-80, 504]], [[-46, 0], [-70, 150], [-96, 210], [-120, 280], [-133, 340], [-138, 390], [-145, 450], [-153, 504]], [foil(42), foil(32), foil(29), foil(28), foil(28), foil(28), foil(28), foil(29)]) },
    { name: "seatstay", group: "frame", blend: 11, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -402, 72], [66, -376, 112], [59, -330, 163], [50, -285, 208], [40, -240, 250], [27, -180, 303], [13, -128, 344], [6, -106, 358]], [{ w: 11, d: 32, back: 3 }, { w: 11, d: 32, back: 3 }, { w: 11, d: 31, back: 3 }, { w: 10, d: 30, back: 3 }, { w: 10, d: 28, back: 3 }, { w: 11, d: 28, back: 3 }, { w: 13, d: 30 }, { w: 14, d: 32 }]) },
    { name: "chainstay", group: "frame", blend: 13, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -414, 67], [68, -384, 46], [62, -340, 30], [51, -270, 22], [36, -130, 11], [27, -30, 2]], [{ w: 12, d: 32 }, { w: 12, d: 38, ...box }, { w: 13, d: 36, ...box }, { w: 14, d: 33, ...box }, { w: 17, d: 40, ...box }, { w: 22, d: 50 }]) },
    // The outer steerer: it hangs in front of the head from bar to crown.
    { name: "nose", group: "nose", blend: 6, ends: ["flat", "flat"], paint: NOSE, stops: outline(ahead([[537, 404], [533, 414], [528, 432], [522, 452], [519, 472], [526, 497]], -6), ahead([[449, 397], [447, 412], [446, 431], [446, 452], [445, 472], [444, 497]], 0), [{ w: 42, nose: 0.6, front: 1.9, back: 4 }, { w: 38, nose: 0.62, front: 1.8, back: 4 }, { w: 36, nose: 0.62, front: 1.8, back: 4 }, { w: 35, nose: 0.62, front: 1.8, back: 4 }]) },
    { name: "crown", group: "fork", blend: 6, ends: ["flat", "flat"], paint: NOSE, stops: outline([[529, 412], [534, 402]], [[447, 404], [464, 390]], [{ w: 42, nose: 0.6 }, { w: 36, nose: 0.6 }]) },
    // Closes the seam between head and nose with a dark line.
    { name: "hinge", paint: INK.matte, stops: along([[446, 400], [443, 503]], [{ w: 33, d: 30, ...box }]) },
    { name: "fork", group: "fork", blend: 10, mirror: true, ends: ["open", "round"], paint: [{ to: 0.2, ink: NOSE, slant: 30 }, { to: 0.24, ink: ACCENT, slant: 30 }, { to: 1, ink: FRAME }], stops: outline(ahead([[541, 408], [546, 386], [554, 344], [572, 280], [585, 240], [597, 180], [605, 120], [607, 57]], -7), ahead([[440, 402], [460, 380], [490, 338], [512, 276], [524, 236], [546, 178], [566, 118], [580, 54]], -7), [{ ...foil(31), x: 13 }, { ...foil(24), x: 30 }, { ...foil(18), x: 39 }, { ...foil(14), x: 45 }, { ...foil(13), x: 49 }, { ...foil(12), x: 54 }, { ...foil(12), x: 57 }, { ...foil(12), x: 57 }]) },
    { name: "post", group: "post", blend: 14, paint: BARE, ends: ["open", "round"], stops: outline([[-87, 480], [-94, 560], [-101, 620], [-110, 662]], [[-150, 480], [-157, 560], [-165, 620], [-180, 672]], [foil(20)]) },
    { name: "yoke", group: "post", blend: 14, paint: BARE, ends: ["open", "round"], stops: along([[-140, 640], [-168, 668], [-206, 688]], [{ w: 20, d: 46 }, { w: 24, d: 34 }, { w: 30, d: 18 }]) },
    { name: "cap", group: "cockpit", blend: 14, paint: NOSE, ends: ["flat", "open"], stops: outline([[442, 491], [484, 492], [518, 498]], [[442, 508], [484, 512], [518, 516]], [{ w: 39, back: 4, front: 4 }, { w: 44, back: 4, front: 4 }, { w: 86, back: 4, front: 4 }]) },
  ],
  letters: [
    { on: "down", art: wordmark("orbea", "ORBEA", 268, 40), at: 0.46 }, { on: "nose", art: wordmark("badge", "O", 22, 16, "#eef0f0", 8, 0.26), at: 0.5, side: "front" }, { on: "chainstay", art: wordmark("chain", "ORBEA", 104, 14), at: 0.55, up: "back" },
    { on: "top", art: wordmark("top", "ORBEA", 96, 11), at: 0.34, up: "back" },
  ],
  post: [-204, 690], saddle: { at: [-226, 731], long: 230, rails: BARE },
  cockpit: { kind: "tt", maker: "shimano", base: [508, 507], width: 384, fall: -8, wing: { w: 14, d: 58, nose: 0.35, back: 3 }, pad: [110, 670, 455], grip: [42, 718, 716], style: "tray",
    riser: [
      { name: "riser", group: "cockpit", blend: 16, paint: BARE, stops: along([[494, 505], [493, 560], [486, 612], [478, 645]], [{ w: 44, d: 42 }, { w: 34, d: 38 }, { w: 38, d: 56 }, { w: 60, d: 90, back: 3 }]) },
      { name: "bridge", group: "aero", blend: 12, side: [0, 1, 0], mirror: true, paint: BARE, stops: along([[0, 474, 648], [110, 470, 657]], [{ w: 18, d: 92, back: 3 }, { w: 12, d: 80, back: 3 }]) },
    ] },
  computer: [566, 664],
  wheels: { front: RA80, rear: DISC }, gears: { maker: "shimano", rings: [58], cassette: CASSETTE.shimano, solid: true }, bottles: [],
};

export const ORBEA: Record<string, BikeSpec> = { "orca": ORCA, "orca-aero": AERO, "ordu": ORDU };
