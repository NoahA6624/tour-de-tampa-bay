import type { BikeSpec, Letter } from "./build";
import { along, outline, type Section, type Tube } from "./loft";
import { stem } from "./parts";
import { INK, ink, text, type Art, type Color } from "./skin";
import type { Wheel } from "./wheels";

/**
 * Canyon as the Movistar team rides it: SRAM Red AXS, Zipp NSW wheels, Continental tyres, white on dark blue.
 * Aeroad CFR: outlines read off the team's own side view, scaled by the wheelbase.
 * Speedmax CFR TT: the new one with the wide two-crown fork that won the 2026 world championship on 20 September 2026.
 * Canyon has not published its geometry (sale starts in spring 2027), so the chart is that of the model before it.
 */
const FRAME = ink("frame", "metallic"), BLACK = ink("#17181b", "satin");
const airfoil = (w: number, more: Partial<Section> = {}) => ({ w, nose: 0.36, back: 5, taper: 0.6, ...more });

// ---------------------------------------------------------------- lettering
type Pen = CanvasRenderingContext2D;
/** Draws in units of the letter height, leaning by `slant` degrees, filled out to the box. `wide` is the width of the word. */
const lean = (g: Pen, w: number, h: number, wide: number, slant: number, draw: () => void) => { const s = Math.tan((slant * Math.PI) / 180) * h; g.save(); g.transform((w - 2 - Math.abs(s)) / wide, 0, -s, h - 2, 1 + Math.max(0, s), 1); draw(); g.restore(); };
const shape = (g: Pen, ...rings: [number, number][][]) => { g.beginPath(); for (const r of rings) { r.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); } g.fill("evenodd"); };
/** The Canyon name: narrow capitals, an A without its bar and with a cut in the left foot. */
const canyon = (key: string, w: number, h: number, slant: number, c: Color = "ink"): Art => ({ key, w, h, draw(g, W, H, css) {
  g.fillStyle = g.strokeStyle = css(c); lean(g, W, H, 4.18, slant, () => {
    const at = (x: number, f: () => void) => { g.save(); g.translate(x, 0); f(); g.restore(); }, t = 0.2;
    const N = () => { shape(g, [[0, 0], [t, 0], [t, 1], [0, 1]]); shape(g, [[0.38, 0], [0.58, 0], [0.58, 1], [0.38, 1]]); shape(g, [[0, 0], [0.21, 0], [0.58, 1], [0.37, 1]]); };
    g.lineWidth = t; g.lineJoin = "round";
    at(0, () => { g.beginPath(); g.moveTo(0.5, 0.36); g.lineTo(0.5, 0.27); g.quadraticCurveTo(0.5, 0.1, 0.3, 0.1); g.quadraticCurveTo(0.1, 0.1, 0.1, 0.27); g.lineTo(0.1, 0.73); g.quadraticCurveTo(0.1, 0.9, 0.3, 0.9); g.quadraticCurveTo(0.5, 0.9, 0.5, 0.73); g.lineTo(0.5, 0.64); g.stroke(); });
    at(0.66, () => { shape(g, [[0.24, 0], [0.46, 0], [0.7, 1], [0.49, 1], [0.345, 0.34], [0.265, 0.7], [0.075, 0.7]]); shape(g, [[0.055, 0.8], [0.245, 0.8], [0.2, 1], [0, 1]]); });
    at(1.46, N); at(2.1, () => shape(g, [[0, 0], [0.22, 0], [0.33, 0.36], [0.44, 0], [0.66, 0], [0.43, 0.62], [0.43, 1], [0.23, 1], [0.23, 0.62]]));
    at(2.86, () => { g.beginPath(); g.moveTo(0.1, 0.3); g.quadraticCurveTo(0.1, 0.1, 0.3, 0.1); g.quadraticCurveTo(0.5, 0.1, 0.5, 0.3); g.lineTo(0.5, 0.7); g.quadraticCurveTo(0.5, 0.9, 0.3, 0.9); g.quadraticCurveTo(0.1, 0.9, 0.1, 0.7); g.closePath(); g.stroke(); });
    at(3.58, N);
  });
} });
/** On the tubes the strokes lie level with the ground, so the two sides of the bike lean opposite ways. */
const name = (on: string, w: number, h: number, slant: number, at: number, more: Partial<Letter> = {}, c: Color = "ink"): Letter[] => (["right", "left"] as const).map((side) => ({ on, art: canyon(`${on}-${side}`, w, h, side === "right" ? slant : -slant, c), at, side, ...more }));
/** The three bars across the seat stays. */
const bars: Art = { key: "bars", w: 96, h: 25, draw(g, w, h, css) { g.fillStyle = css("ink"); for (const [a, b] of [[0, 15], [27, 53], [65, 84]]) shape(g, [[a + 12, 0], [b + 12, 0], [b, h], [a, h]]); } };
const plain = (key: string, word: string, w: number, h: number, c: Color = "ink") => text(key, word, w, h, c, { font: "900 100px 'Arial Narrow', Arial", slant: 10, gap: 5 });

// ---------------------------------------------------------------- Zipp wheels
/** ZIPP in heavy leaning capitals. */
const zipp = (g: Pen, w: number, h: number, slant = 26) => lean(g, w, h, 3.74, slant, () => {
  shape(g, [[0, 0], [1.05, 0], [1.05, 0.28], [0.5, 0.72], [1.05, 0.72], [1.05, 1], [0, 1], [0, 0.72], [0.55, 0.28], [0, 0.28]]); shape(g, [[1.17, 0], [1.5, 0], [1.5, 1], [1.17, 1]]);
  for (const x of [1.62, 2.72]) shape(g, [[x, 0], [x + 0.84, 0], [x + 1, 0.14], [x + 1, 0.56], [x + 0.84, 0.7], [x + 0.34, 0.7], [x + 0.34, 1], [x, 1]], [[x + 0.34, 0.24], [x + 0.7, 0.24], [x + 0.7, 0.47], [x + 0.34, 0.47]]);
});
/** Rows of short slanted dashes, darker than the carbon: the printed shark-skin pattern of the NSW rims. */
const hatch = (g: Pen, w: number, h: number) => { g.strokeStyle = "rgba(92,96,102,0.42)"; g.lineWidth = 1.5; for (let x = -8; x < w + 8; x += 9) for (let r = 0; r < 4; r++) { const y = (r + 0.12) * (h / 4), a = x + (r % 2) * 4.5; g.beginPath(); g.moveTo(a, y + h / 5); g.lineTo(a + 6, y); g.stroke(); } };
const rimName = (key: string, w: number, h: number, c: string): Art => ({ key, w, h, draw(g, W, H) { hatch(g, W, H); g.fillStyle = c; zipp(g, W, H); } });
/** Small maker's name with the model beside it. */
const rimTag = (key: string, model: string, c: string): Art => ({ key, w: 108, h: 23, draw(g, w, h, css) { g.fillStyle = c; g.save(); g.translate(0, 3); zipp(g, w * 0.55, h - 4, 18); g.restore(); g.save(); g.translate(w * 0.6, 3); g.beginPath(); const t = text("m", model, w * 0.38, h - 4, c as Color, { slant: 12 }); t.draw(g, t.w, t.h, css); g.restore(); } });
/** Inner edge in shallow teeth, one to a spoke. */
const NSW = { rim: [[0, 0], [0.05, 0.56], [0.3, 0.9], [0.62, 1], [1, 0.9]] as [number, number][], spokes: { count: 24, blade: [2.3, 0.95] as [number, number], ink: INK.black }, hub: { body: 12, ink: ink("#1b1c1f", "anodized") }, tyre: { wide: 29 } };
/** 454 NSW: 53 to 58 mm deep, 28 mm wide outside. Letters in dull silver. */
const Z454: Wheel = { ...NSW, maker: "Zipp", model: "454 NSW", depth: 58, width: 28, wave: { count: 24, mm: 5, sharp: 0.45 }, art: [{ art: rimName("z454", 330, 34, "#7f8489"), at: [-38, 142], up: 0.55 }, { art: rimTag("tag", "454 NSW", "#a4a9ae"), at: [198], up: 0.52 }] };
/** Behind, a leaner copy: with the sprockets it would not fit the triangle budget otherwise. */
const Z454R: Wheel = { ...Z454, rim: [[0, 0], [0.08, 0.64], [0.5, 1], [1, 0.9]], wave: { count: 22, mm: 5, sharp: 0.45 }, spokes: { ...NSW.spokes, count: 22 }, art: Z454.art!.slice(0, 1) };
/** 858 NSW, front: 82 to 85 mm deep. White letters, twice around. */
const Z858: Wheel = { ...NSW, maker: "Zipp", model: "858 NSW", depth: 85, width: 28, wave: { count: 24, mm: 3, sharp: 0.45 }, tyre: { wide: 28 }, art: [{ art: rimName("z858", 385, 58, "#f1f2f2"), at: [-50, 130], up: 0.53 }, { art: rimTag("tag", "858 NSW", "#f1f2f2"), at: [198], up: 0.5 }] };
/** Super-9: ZIPP twice, the second one upside down, over fans of small dashes. The same picture fits both sides. */
const discFace: Art = { key: "disc", w: 500, h: 500, draw(g, w) {
  g.save(); g.scale(w / 626, w / 626); g.translate(313, 313);
  for (let r = 74; r < 300; r += 15) { const n = Math.round(r / 5.2); for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + r * 0.013, fan = Math.sin(a * 3 + 0.6); if (fan < -0.35) continue; g.save(); g.rotate(a); g.translate(r, 0); g.rotate(0.95); g.fillStyle = fan > 0.45 ? "rgba(70,73,78,0.6)" : "rgba(52,55,59,0.6)"; g.fillRect(-2.6, -12, 5.2, 24); g.restore(); } }
  g.rotate(0.62); for (const turn of [0, Math.PI]) { g.save(); g.rotate(turn); g.fillStyle = "#f1f2f2"; g.save(); g.translate(-252, -158); zipp(g, 500, 90, 30); g.restore(); g.save(); g.translate(40, -54); g.beginPath(); const t = text("s", "SUPER-9", 92, 17, "#c6c9cc", { slant: 14 }); t.draw(g, t.w, t.h, (c) => c); g.restore(); g.restore(); }
  g.restore();
} };
const SUPER9: Wheel = { maker: "Zipp", model: "Super-9", depth: 60, width: 28, tyre: { wide: 28 }, valve: null, disc: { left: [[20, 31], [34, 28], [52, 21], [90, 16.5], [160, 14.5], [313, 13]], right: [[20, 25], [40, 22], [60, 18], [140, 15], [313, 13]], ink: ink("#1c1d20", "raw"), face: { left: discFace, right: discFace } } };

// ---------------------------------------------------------------- Aeroad CFR
const AEROAD: BikeSpec = {
  chart: { size: "M", stack: 560, reach: 393, wheelbase: 988, chainstay: 410, drop: 70, head: 73.25, source: "Canyon geometry chart, Aeroad CFR size M; the frame kept it in the 2026 update. Drop estimated" },
  frame: [
    { name: "shell", group: "frame", blend: 12, side: [0, 0, 1], paint: FRAME, ends: ["flat", "flat"], stops: along([[-42, 2, 0], [0, 2, 0], [42, 2, 0]], [{ w: 58, d: 60 }, { w: 64, d: 66 }, { w: 58, d: 60 }]) },
    // One deep, straight tube with flat sides, wider still where it meets the head.
    { name: "down", group: "frame", blend: 20, paint: FRAME, clear: { wheel: "front", gap: 11 }, stops: outline([[38, -16], [98, 58], [172, 150], [250, 246], [322, 334], [374, 396], [444, 472]], [[-14, 34], [44, 106], [118, 198], [196, 292], [262, 372], [309, 429], [378, 506]], [airfoil(54, { taper: 0.85 }), airfoil(48, { taper: 0.75 }), airfoil(44, { taper: 0.75 }), airfoil(42, { taper: 0.75 }), airfoil(41, { taper: 0.75 }), airfoil(40, { taper: 0.8 }), airfoil(38, { taper: 0.8 })]) },
    { name: "head", group: "frame", blend: 26, ends: ["flat", "flat"], paint: FRAME, stops: outline([[455, 420], [446, 448], [432, 492], [418, 536], [411, 562]], [[374, 414], [360, 448], [350, 492], [342, 536], [338, 561]], [{ w: 44, nose: 0.56, front: 1.8 }, { w: 38, nose: 0.56, front: 1.8 }, { w: 36, nose: 0.56, front: 1.8 }, { w: 39, nose: 0.52, front: 1.9 }, { w: 42, nose: 0.5 }]) },
    // Slim, flat top tube falling gently to the seat.
    { name: "top", group: "frame", blend: 20, paint: FRAME, stops: outline([[-140, 480], [-60, 485], [60, 495], [220, 511], [330, 520], [392, 520]], [[-152, 502], [-60, 508], [60, 519], [220, 537], [330, 551], [392, 560]], [{ w: 34, back: 4, front: 3 }, { w: 35, back: 4, front: 3 }, { w: 37, back: 4, front: 3 }, { w: 40, back: 4, front: 3 }, { w: 41, back: 4, front: 3 }, { w: 40, back: 4, front: 3 }]) },
    // The seat tube swells where the stays come in, then hugs the wheel down to the bottom bracket.
    { name: "seat", group: "frame", blend: 15, clear: { wheel: "rear", gap: 10 }, ends: ["open", "flat"], paint: FRAME, stops: outline([[18, 0], [-14, 130], [-30, 200], [-46, 270], [-60, 330], [-84, 415], [-102, 470], [-109, 498]], [[-34, 0], [-66, 130], [-96, 200], [-124, 270], [-134, 330], [-140, 415], [-154, 470], [-162, 500]], [airfoil(44), airfoil(32), airfoil(30), airfoil(29), airfoil(29), airfoil(28), airfoil(31), airfoil(33)]) },
    { name: "seatstay", group: "frame", blend: 11, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -400, 70], [64, -366, 102], [50, -270, 198], [34, -178, 288], [18, -122, 336], [6, -98, 350]], [{ w: 12, d: 28, back: 3 }, { w: 11, d: 27, back: 4, front: 3 }, { w: 10, d: 27, back: 4, front: 3 }, { w: 10, d: 28, back: 4, front: 3 }, { w: 13, d: 31, back: 3 }, { w: 14, d: 32 }]) },
    { name: "chainstay", group: "frame", blend: 13, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -414, 67], [67, -380, 58], [53, -276, 40], [35, -120, 14], [26, -30, 0]], [{ w: 12, d: 28 }, { w: 12, d: 30, back: 3, front: 3 }, { w: 13, d: 31, back: 3, front: 3 }, { w: 17, d: 38, back: 3, front: 3 }, { w: 22, d: 44 }]) },
    // Broad blades with a squared shoulder at the crown.
    { name: "fork", group: "fork", blend: 9, mirror: true, ends: ["open", "round"], paint: FRAME, stops: outline([[457, 419], [472, 402], [492, 350], [529, 268], [568, 176], [599, 90], [607, 52]], [[372, 412], [402, 388], [440, 330], [478, 246], [516, 160], [550, 78], [565, 44]], [{ ...airfoil(34), x: 12, front: 3 }, { ...airfoil(30), x: 24, front: 3 }, { ...airfoil(20), x: 34 }, { ...airfoil(16), x: 42 }, { ...airfoil(14), x: 50 }, { ...airfoil(13), x: 57 }, { ...airfoil(13), x: 58 }]) },
    // The dark line between head and fork.
    { name: "race", paint: INK.matte, stops: along([[414, 402], [410, 426]], [{ w: 34, d: 70, nose: 0.55 }]) },
    { name: "post", paint: BLACK, ends: ["open", "round"], stops: outline([[-110, 470], [-117, 505], [-146, 600], [-174, 690]], [[-154, 470], [-161, 505], [-189, 600], [-216, 690]], [airfoil(24)]) },
  ],
  letters: [
    ...name("down", 376, 48, -41, 0.525), ...name("fork", 178, 25, 22, 0.66, { up: "front" }), ...name("post", 74, 15, 14, 0.62, { up: "front", high: 0.12 }, "#eceeee"), { on: "chainstay", art: canyon("stay", 92, 19, 0), at: 0.33, up: "back" }, { on: "seatstay", art: bars, at: 0.68 },
    { on: "top", art: plain("aeroad", "AEROAD", 62, 11), at: 0.76, up: "back", high: 0.05 },
  ],
  post: [-195, 690], saddle: { at: [-240, 731], long: 246, rails: INK.raw },
  // The Race bar of 2026: narrow at the hoods, 14 degrees of flare in the drops.
  cockpit: { kind: "road", maker: "sram", at: [492, 616], width: 378, reach: 78, drop: 124, flare: 26, top: { w: 20, d: 50, back: 3, nose: 0.4 }, sweep: 3, stem: [stem([377, 556], [492, 616], { w: 41, d: 66 }, { w: 44, d: 30, back: 4, front: 4 }, BLACK, 90)] },
  wheels: { front: Z454, rear: Z454R }, gears: { maker: "sram", rings: [54, 41], cassette: [10, 11, 12, 13, 15, 17, 19, 21, 24, 28, 32, 36] },
  brakes: { front: [48, 142, 516] },
  bottles: [{ from: [92, 164], to: [220, 312] }, { from: [-14, 140], to: [-60, 318] }],
};

// ---------------------------------------------------------------- Speedmax CFR TT
/** Height of the base bar, where the fork blades, the bar and the towers of the arm rests meet. */
const BAR = 484;
const cross: Section = { w: 17, d: 62, nose: 0.35, back: 3 };
const towers: Tube[] = [
  { name: "tower", group: "cockpit", blend: 7, mirror: true, paint: [{ to: 0.24, ink: BLACK }, { to: 0.25, ink: INK.matte }, { to: 0.5, ink: BLACK }, { to: 0.51, ink: INK.matte }, { to: 1, ink: BLACK }], stops: along([[68, 511, BAR], [70, 514, 540], [80, 519, 638]], [airfoil(21), airfoil(20), airfoil(22)].map((s, i) => ({ ...s, d: [56, 62, 66][i] }))) },
];
const SPEEDMAX: BikeSpec = {
  chart: { size: "M", stack: 496, reach: 435, wheelbase: 1014, chainstay: 420, drop: 75, head: 73, source: "Canyon geometry chart of the Speedmax CFR TT sold until 2026; the new frame's numbers are not published" },
  frame: [
    { name: "shell", group: "frame", blend: 12, side: [0, 0, 1], paint: FRAME, ends: ["flat", "flat"], stops: along([[-42, 0, 0], [0, 0, 0], [42, 0, 0]], [{ w: 62, d: 62 }, { w: 68, d: 70 }, { w: 62, d: 62 }]) },
    { name: "down", group: "frame", blend: 20, paint: FRAME, clear: { wheel: "front", gap: 9 }, stops: outline([[44, -18], [104, 34], [214, 148], [322, 276], [398, 366], [462, 412]], [[-20, 38], [46, 92], [158, 198], [262, 312], [338, 398], [372, 466]], [airfoil(54, { taper: 0.85 }), airfoil(44, { taper: 0.75 }), airfoil(38, { taper: 0.75 }), airfoil(34, { taper: 0.75 }), airfoil(31, { taper: 0.8 }), airfoil(28, { taper: 0.85 })]) },
    // A blade of a head tube, thinner than the tyre, with air passing on both sides of it.
    { name: "head", group: "frame", blend: 18, ends: ["flat", "flat"], paint: FRAME, stops: outline([[494, 420], [485, 450], [478, 480]], [[404, 410], [392, 450], [386, 478]], [{ w: 28, nose: 0.4, back: 3 }, { w: 25, nose: 0.4, back: 3 }, { w: 28, nose: 0.4, back: 3 }]) },
    { name: "top", group: "frame", blend: 22, paint: FRAME, stops: outline([[-130, 462], [-40, 464], [120, 464], [300, 460], [462, 456]], [[-148, 498], [-40, 498], [120, 498], [300, 497], [466, 496]], [{ w: 30, back: 4, front: 3 }, { w: 30, back: 4, front: 3 }, { w: 31, back: 4, front: 3 }, { w: 30, back: 4, front: 3 }, { w: 27, back: 4, front: 3 }]) },
    { name: "seat", group: "frame", blend: 17, clear: { wheel: "rear", gap: 9 }, ends: ["open", "flat"], paint: FRAME, stops: outline([[16, 0], [-10, 110], [-20, 160], [-34, 214], [-50, 262], [-61, 310], [-70, 400], [-82, 470], [-88, 497]], [[-38, 0], [-64, 110], [-78, 160], [-98, 214], [-120, 262], [-131, 310], [-144, 400], [-153, 470], [-158, 498]], [airfoil(44), airfoil(32), airfoil(30), airfoil(28), airfoil(28), airfoil(27), airfoil(26), airfoil(28), airfoil(29)]) },
    // Broad, angular stays that stand away from the disc and fold in to the seat tube.
    { name: "seatstay", group: "frame", blend: 9, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -406, 70], [66, -362, 108], [58, -262, 190], [48, -178, 260], [38, -146, 282], [20, -116, 294], [6, -96, 298]], [{ w: 12, d: 34, back: 3 }, { w: 12, d: 35, back: 4, front: 3 }, { w: 11, d: 35, back: 4, front: 3 }, { w: 11, d: 35, back: 4, front: 3 }, { w: 13, d: 33, back: 3 }, { w: 15, d: 30, back: 3 }, { w: 16, d: 28 }]) },
    // Level from the bottom bracket, then up to the axle.
    { name: "chainstay", group: "frame", blend: 13, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -420, 68], [68, -388, 50], [63, -330, 24], [52, -240, 10], [36, -120, 4], [26, -30, 0]], [{ w: 13, d: 34 }, { w: 13, d: 36, back: 3, front: 3 }, { w: 13, d: 38, back: 3, front: 3 }, { w: 14, d: 40, back: 3, front: 3 }, { w: 18, d: 46, back: 3, front: 3 }, { w: 24, d: 54 }]) },
    // The sign of the new bike: blades far out from the wheel that pass the head and carry the bar, cut off flat at the hub.
    { name: "fork", group: "fork", blend: 8, mirror: true, ends: ["open", "flat"], paint: FRAME, stops: outline([[539, BAR + 4], [549, 430], [554, 404], [572, 380], [580, 330], [593, 260], [606, 190], [622, 100], [633, 22]], [[484, BAR - 4], [494, 424], [499, 396], [503, 366], [512, 312], [526, 240], [538, 170], [553, 90], [566, 20]], [{ ...airfoil(19), x: 67 }, { ...airfoil(20), x: 67 }, { ...airfoil(21), x: 68 }, { ...airfoil(21), x: 69 }, { ...airfoil(20), x: 70 }, { ...airfoil(18), x: 67 }, { ...airfoil(17), x: 61 }, { ...airfoil(17), x: 59 }, { ...airfoil(18), x: 59 }]) },
    { name: "crown", group: "fork", blend: 8, mirror: true, side: [0, 1, 0], paint: FRAME, stops: along([[0, 474, 411], [30, 492, 408], [60, 532, 403]], [{ w: 15, d: 78, nose: 0.35, back: 3 }, { w: 14, d: 56, nose: 0.35, back: 3 }, { w: 15, d: 36, nose: 0.35, back: 3 }]) },
    { name: "race", paint: INK.matte, stops: along([[448, 408], [446, 424]], [{ w: 25, d: 82, nose: 0.4 }]) },
    { name: "post", paint: BLACK, ends: ["open", "round"], stops: outline([[-84, 470], [-90, 502], [-106, 600], [-122, 690]], [[-148, 470], [-152, 502], [-165, 600], [-178, 690]], [airfoil(21)]) },
    // Cover from the top tube to the base bar.
    { name: "nose", group: "cockpit", blend: 10, paint: BLACK, ends: ["flat", "open"], stops: outline([[446, 478], [474, 477], [512, 476]], [[446, 495], [474, 496], [512, 493]], [{ w: 26, back: 4, front: 4 }, { w: 28, back: 4, front: 4 }, { w: 46, back: 4, front: 4 }]) },
    // Deep shells under the forearms, running out to the grips.
    { name: "tray", group: "aero", blend: 10, mirror: true, ends: ["flat", "round"], paint: BLACK, stops: outline([[350, 658], [470, 674], [552, 685], [632, 702], [702, 716]], [[372, 590], [486, 605], [560, 632], [640, 671], [708, 697]], [{ w: 88, back: 3, front: 6, x: 111 }, { w: 82, back: 3, front: 6, x: 89 }, { w: 56, back: 3, front: 4, x: 73 }, { w: 36, back: 3, front: 3, x: 57 }, { w: 27, x: 45 }]) },
    // Drink and storage box that fill the foot of the frame.
    { name: "drink", ends: ["flat", "flat"], paint: BLACK, stops: outline([[-32, 213], [-6, 215], [118, 214], [166, 211]], [[-18, 159], [4, 158], [104, 159], [118, 162]], [{ w: 32, front: 5, back: 6 }, { w: 46, front: 5, back: 6 }, { w: 45, front: 5, back: 6 }, { w: 34, front: 5, back: 6 }]) },
    { name: "box", paint: INK.matte, stops: outline([[-20, 155], [6, 155], [122, 155]], [[-6, 70], [14, 70], [40, 74]], [{ w: 32, front: 6, back: 5 }, { w: 42, front: 6, back: 5 }, { w: 36, front: 6, back: 5 }]) },
  ],
  letters: [
    ...name("down", 352, 51, -41, 0.55), ...name("fork", 176, 30, 14, 0.72, { up: "front", high: 0.1 }), { on: "chainstay", art: canyon("stay", 104, 21, 0), at: 0.5, up: "back" }, { on: "seatstay", art: bars, at: 0.66 }, { on: "seatstay", art: plain("sram", "SRAM", 74, 19), at: 0.32 },
    { on: "top", art: plain("cfr", "CFR", 58, 10), at: 0.68, up: "back", high: 0.1 }, { on: "tray", art: canyon("tray", 86, 18, 8, "#eceeee"), at: 0.62, up: "front" }, { on: "drink", art: plain("fuel", "AEROFUEL TT", 62, 7, "#74787d"), at: 0.42, up: "front" },
  ],
  post: [-150, 690], saddle: { at: [-222, 731], long: 238, rails: INK.raw },
  cockpit: { kind: "tt", maker: "sram", base: [512, BAR], width: 396, fall: 20, wing: cross, ink: BLACK, riser: towers, pad: [92, 672, 455], grip: [43, 720, 712], style: "tray" }, computer: null,
  brakes: { front: [54, 134, 526], rear: [52, 104, -330] },
  wheels: { front: Z858, rear: SUPER9 }, gears: { maker: "sram", rings: [60], cassette: [10, 11, 12, 13, 14, 15, 16, 17, 19, 21, 24, 28], solid: true },
};

export const CANYON: Record<string, BikeSpec> = { "aeroad-cfr": AEROAD, "speedmax-tt": SPEEDMAX };
