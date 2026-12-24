import type { BikeSpec } from "./build";
import { along, outline, type Band, type P2, type Section, type Tube } from "./loft";
import { block, CASSETTE } from "./parts";
import { INK, ink, text, type Art, type Color, type Ink } from "./skin";
import type { RimArt, Wheel } from "./wheels";

/**
 * Trek: Madone SLR Gen 8, Émonda SLR Gen 3 and Speed Concept in its time trial version.
 * Outlines were read off side-view photos, scaled by the wheelbase. Widths and hidden parts are estimates.
 */
const FRAME = ink("frame", "metallic"), REAR = ink("shade", "metallic"), BARE = INK.carbon;
/** Trek's tubes are airfoils with the tail cut off. */
const kamm = (w: number, more: Partial<Section> = {}) => ({ w, nose: 0.34, back: 6, taper: 0.62, ...more });

// ---------------------------------------------------------------- lettering
type Poly = (readonly [number, number])[];
/** The four wide letters, leaning forward. The arrow of the K stands free of its stem. Shares of the word's width and height. */
const WORD: Poly[] = [
  [[0, 0], [0.235, 0], [0.235, 0.3], [0.155, 0.3], [0.155, 1], [0.075, 1], [0.075, 0.3], [0, 0.3]],
  [[0.26, 0], [0.455, 0], [0.485, 0.12], [0.485, 0.5], [0.462, 0.62], [0.432, 0.66], [0.492, 1], [0.4, 1], [0.352, 0.68], [0.34, 0.68], [0.34, 1], [0.26, 1]],
  [[0.515, 0], [0.715, 0], [0.715, 0.26], [0.595, 0.26], [0.595, 0.38], [0.7, 0.38], [0.7, 0.62], [0.595, 0.62], [0.595, 0.74], [0.715, 0.74], [0.715, 1], [0.515, 1]],
  [[0.745, 0], [0.825, 0], [0.825, 1], [0.745, 1]],
  [[0.99, 0], [1, 0], [0.925, 0.5], [1, 1], [0.905, 1], [0.835, 0.5], [0.905, 0]],
];
/** The word TREK. `lines` cuts it into fine stripes that get thinner towards the bottom, as on the Émonda. */
const trek = (key: string, w: number, h: number, c: Color, o: { lines?: number } = {}): Art => ({ key, w, h, draw(g, W, H, css) {
  const lean = H * 0.34, word = (dx: number, dy: number, k: Color) => {
    g.fillStyle = css(k); const X = (x: number, y: number) => x * (W - lean) + (1 - y) * lean + dx;
    for (const p of WORD) { g.beginPath(); for (const [x, y] of p) g.lineTo(X(x, y), y * H + dy); g.closePath(); g.fill(); }
    // The hole of the R.
    g.save(); g.globalCompositeOperation = "destination-out"; g.beginPath(); for (const [x, y] of [[0.34, 0.27], [0.405, 0.27], [0.405, 0.43], [0.34, 0.43]]) g.lineTo(X(x, y), y * H + dy); g.closePath(); g.fill(); g.restore();
  };
  word(0, 0, c);
  if (o.lines) { g.save(); g.globalCompositeOperation = "destination-out"; for (let i = 0; i < o.lines; i++) { const t = (i + 0.5) / o.lines; if (t > 0.3) g.fillRect(0, t * H, W, (H / o.lines) * 0.5 * (t - 0.2)); } g.restore(); }
} });
const S = "900 100px Arial", small = (key: string, word: string, w: number, h: number, c: Color = "ink", slant = 0) => text(key, word, w, h, c, { font: S, slant, gap: 4 });
/** A slanted block of color, with dots of the frame color on it. */
const patch = (key: string, w: number, h: number, c: Color, lean: number, dots = false): Art => ({ key, w, h, draw(g, W, H, css) {
  g.fillStyle = css(c); g.beginPath(); for (const [x, y] of [[lean, 0], [W, 0], [W - lean, H], [0, H]]) g.lineTo(x, y); g.closePath(); g.fill();
  if (dots) for (const [x, y, r, k] of [[0.34, 0.3, 0.09, "shade"], [0.62, 0.24, 0.06, "frame"], [0.52, 0.56, 0.08, "frame"], [0.74, 0.6, 0.09, "shade"], [0.3, 0.72, 0.06, "frame"]] as const) { g.fillStyle = css(k); g.beginPath(); g.arc(x * W, y * H, r * Math.min(W, H) * 1.3, 0, 7); g.fill(); }
} });
/** The shield on the head tube: dark metal with folds. */
const shield: Art = { key: "shield", w: 25, h: 33, draw(g, w, h) {
  g.save(); g.beginPath(); g.moveTo(w * 0.04, h * 0.1); g.quadraticCurveTo(w * 0.5, -h * 0.05, w * 0.96, h * 0.1); g.quadraticCurveTo(w * 1.02, h * 0.66, w * 0.5, h); g.quadraticCurveTo(-w * 0.02, h * 0.66, w * 0.04, h * 0.1); g.closePath(); g.fillStyle = "#c9ccce"; g.fill(); g.clip();
  g.fillStyle = "#4b4e52"; for (const x of [0.14, 0.36, 0.58, 0.8]) { g.beginPath(); g.moveTo(w * x, 0); g.lineTo(w * (x + 0.11), 0); g.lineTo(w * (0.5 + (x - 0.42) * 0.3), h); g.closePath(); g.fill(); } g.restore();
} };

// ---------------------------------------------------------------- Bontrager wheels
/** Bontrager letters stand with their feet to the tyre, so the word is upside down at the top of the wheel and upright at the bottom. */
const inward = (a: Art): Art => ({ ...a, draw(g, w, h, css) { g.save(); g.translate(w, h); g.rotate(Math.PI); g.beginPath(); a.draw(g, w, h, css); g.restore(); } });
const bontrager = (key: string, w: number, h: number, c: Color) => inward(text(key, "BONTRAGER", w, h, c, { font: S, slant: 8, gap: 9 }));
const aeolus = (key: string, word: string, c: Color) => inward(text(key, word, 128, 15, c, { font: "500 100px Arial", gap: 12 }));
/** Aeolus RSL: 24 spokes at each end. */
const AEOLUS = (depth: number, width: number, art: RimArt[]): Wheel => ({ maker: "Bontrager", model: `Aeolus RSL ${depth}`, depth, width, spokes: { count: 24, blade: [2.4, 1], ink: INK.black, lacing: "mixed" }, tyre: { wide: 29.5 }, hub: { body: 12, flange: 20 }, art });
const RSL51 = AEOLUS(51, 30, [{ art: bontrager("bontrager", 400, 27, "#f3f4f4"), at: [0], up: 0.52 }, { art: aeolus("aeolus", "AEOLUS RSL 51", "#aeb2b5"), at: [180], up: 0.5 }]);
const RSL37 = AEOLUS(37, 28, [{ art: bontrager("bontrager", 330, 19, "#8b9094"), at: [0], up: 0.52 }, { art: aeolus("aeolus", "AEOLUS RSL 37", "#6f7478"), at: [180], up: 0.5 }]);

// ---------------------------------------------------------------- Princeton wheels for time trials
/** Thin letters in a ring, tops to the tyre: PRINCETON down the right side, CARBONWORKS up the left. */
const ring: Art = { key: "ring", w: 626, h: 626, draw(g, w) {
  g.font = "400 45px Arial"; g.fillStyle = "#e9ebec"; g.strokeStyle = "#e9ebec"; g.lineWidth = 1; g.textAlign = "center"; g.textBaseline = "middle";
  const put = (word: string, from: number, to: number) => [...word].forEach((c, i) => { g.save(); g.translate(w / 2, w / 2); g.rotate(((from + ((to - from) * i) / (word.length - 1)) * Math.PI) / 180); g.fillText(c, 0, -270); g.strokeText(c, 0, -270); g.restore(); });
  put("PRINCETON", 58, 156); put("CARBONWORKS", 172, 308);
  // The small mark: a row of rising bars.
  g.save(); g.translate(w / 2, w / 2); g.rotate((324 * Math.PI) / 180); [8, 13, 17, 13, 8].forEach((h, i) => g.fillRect(-20 + i * 9, -262 - h, 4.5, h)); g.restore();
} };
/** The disc: smooth carbon in wide sectors, nearly flat, thinner outside a soft step at two thirds of the way. */
const BLUR: Wheel = {
  maker: "Princeton CarbonWorks", model: "Blur 633", depth: 60, width: 27, tyre: { wide: 28 }, valve: null,
  disc: { left: [[20, 32], [32, 29], [48, 22], [90, 18.5], [175, 17.5], [205, 15], [250, 13.5], [313, 13]], right: [[20, 26], [40, 22], [60, 19.5], [120, 18.5], [175, 17.5], [205, 15], [250, 13.5], [313, 13]], ink: ({ turn }) => (Math.floor((turn + 12) / 60) % 2 ? ink("#2b2d30", "satin") : ink("#1f2023", "satin")), face: { left: ring, right: ring } },
};
const thin = (key: string, word: string, w: number) => text(key, word, w, 25, "#e9ebec", { font: "400 100px Arial", gap: 46 });
/** The front wheel: three broad blades in a rim that waves between 75 and 80 mm deep. */
const MACH: Wheel = {
  maker: "Princeton CarbonWorks", model: "Mach 7580 TS", depth: 80, width: 31, wave: { count: 24, mm: 5 }, rim: [[0, 0], [0.06, 0.66], [0.42, 1], [1, 0.88]], ink: INK.raw, blades: { count: 3, wide: [58, 56, 116], thick: 17, ink: INK.raw }, tyre: { wide: 28 }, hub: { body: 17, flange: 22 },
  art: [{ art: thin("princeton", "PRINCETON", 330), at: [62], up: 0.56 }, { art: thin("carbonworks", "CARBONWORKS", 410), at: [222], up: 0.56 }],
};

const shell = (w: number, d: number, i: Ink): Tube => ({ name: "shell", group: "frame", blend: 12, side: [0, 0, 1], paint: i, ends: ["flat", "flat"], stops: along([[-42, 2, 0], [0, 2, 0], [42, 2, 0]], [{ w, d }, { w: w + 5, d: d + 5 }, { w, d }]) });

// ---------------------------------------------------------------- Madone SLR Gen 8
/**
 * IsoFlow: behind the top tube two rails swing out and run on as the seat stays. The seat tube forks below them and joins one
 * with each arm, so air passes through the middle, under the mast that stands on a thin deck.
 */
const RAIL: Tube = { name: "rail", group: "frame", blend: 10, mirror: true, ends: ["open", "round"], paint: REAR, stops: along([[7, 44, 498], [13, 0, 487], [20, -42, 481], [27, -88, 463], [29, -122, 424], [31, -155, 375], [44, -255, 252], [58, -344, 145], [69, -404, 72]], [{ w: 20, d: 16 }, { w: 22, d: 25 }, { w: 20, d: 31, back: 3 }, { w: 15, d: 35, back: 3 }, { w: 13, d: 33, back: 3 }, { w: 11, d: 24, back: 3 }, { w: 10, d: 18, back: 3 }, { w: 10, d: 18, back: 3 }, { w: 11, d: 24, back: 3 }]) };
const topTube: Band[] = [{ to: 0.37, ink: REAR, slant: 22 }, { to: 1, ink: FRAME }];
const MADONE: BikeSpec = {
  chart: { size: "ML", stack: 562, reach: 389, wheelbase: 980.4, chainstay: 410, drop: 70, head: 73.5, rake: 40, source: "bikeinsights.com, Madone SLR Gen 8 ML, 2025, from Trek's chart" },
  frame: [
    shell(60, 58, FRAME),
    { name: "down", group: "frame", blend: 20, paint: FRAME, stops: outline([[36, -12], [94, 59], [252, 235], [396, 396], [430, 430]], [[-16, 30], [48, 101], [208, 279], [340, 425], [378, 452]], [kamm(50, { taper: 0.85 }), kamm(42, { taper: 0.75 }), kamm(38, { taper: 0.72 }), kamm(40, { taper: 0.75 }), kamm(38, { taper: 0.8 })]) },
    // Broad shoulders at the top, a waist below them, and wide again at the crown.
    { name: "head", group: "frame", blend: 24, ends: ["flat", "flat"], paint: FRAME, stops: outline([[457, 414], [451, 440], [438, 484], [429, 516], [418, 556]], [[391, 410], [384, 440], [370, 484], [361, 520], [350, 562]], [{ w: 51, nose: 0.5 }, { w: 45, nose: 0.5 }, { w: 40, nose: 0.48 }, { w: 48, nose: 0.44, front: 2.6 }, { w: 48, nose: 0.44, front: 2.6 }]) },
    { name: "top", group: "frame", blend: 20, paint: topTube, stops: outline([[-62, 474], [-14, 470], [65, 487], [173, 498], [291, 503], [350, 494], [395, 480]], [[-62, 490], [-14, 501], [65, 515], [173, 528], [291, 543], [350, 553], [395, 560]], [{ w: 36, back: 3, front: 3 }, { w: 48, back: 3, front: 3 }, { w: 42, back: 3, front: 3 }, { w: 37, back: 3, front: 3 }, { w: 38, back: 3, front: 3 }, { w: 42, back: 3 }, { w: 44, back: 3 }]) },
    RAIL,
    { name: "deck", group: "frame", blend: 10, paint: REAR, ends: ["open", "flat"], stops: along([[6, 490], [-45, 487], [-100, 483], [-132, 480]], [{ w: 46, d: 20, back: 3, front: 3 }, { w: 48, d: 16, back: 3, front: 3 }, { w: 44, d: 16, back: 3, front: 3 }, { w: 30, d: 14, back: 3, front: 3 }]) },
    // The mast ends in a heel behind the stays.
    { name: "mast", group: "frame", blend: 16, ends: ["flat", "flat"], paint: REAR, stops: outline([[-108, 478], [-124, 508], [-138, 545], [-153, 589]], [[-156, 474], [-166, 506], [-178, 545], [-192, 589]], [kamm(33), kamm(30), kamm(28), kamm(28)]) },
    { name: "seat", group: "frame", blend: 13, clear: { wheel: "rear", gap: 9 }, ends: ["open", "round"], paint: REAR, stops: outline([[14, 0], [-14, 150], [-46, 290], [-62, 350], [-74, 398]], [[-36, 0], [-62, 150], [-94, 290], [-109, 350], [-119, 398]], [kamm(44), kamm(32), kamm(32), kamm(37), kamm(41)]) },
    { name: "arm", group: "frame", blend: 10, mirror: true, ends: ["round", "open"], paint: REAR, stops: along([[8, -84, 350], [15, -95, 392], [23, -100, 422], [27, -94, 452]], [{ w: 12, d: 24 }, { w: 14, d: 41 }, { w: 12, d: 44 }, { w: 10, d: 34 }]) },
    { name: "chainstay", group: "frame", blend: 13, mirror: true, ends: ["round", "open"], paint: REAR, stops: along([[69, -416, 68], [67, -384, 62], [52, -280, 47], [35, -120, 16], [26, -30, 0]], [{ w: 12, d: 28 }, { w: 12, d: 29, back: 3, front: 3 }, { w: 14, d: 27, back: 3, front: 3 }, { w: 17, d: 34, back: 3, front: 3 }, { w: 22, d: 42 }]) },
    { name: "fork", group: "fork", blend: 9, mirror: true, ends: ["open", "round"], paint: FRAME, stops: outline([[460, 411], [470, 380], [507, 278], [558, 145], [589, 58]], [[396, 406], [416, 374], [459, 278], [522, 145], [558, 54]], [{ ...kamm(32), x: 11.5, front: 3 }, { ...kamm(23), x: 25 }, { ...kamm(16), x: 37 }, { ...kamm(13), x: 51 }, { ...kamm(12), x: 57 }]) },
    { name: "race", paint: INK.matte, stops: along([[425, 405], [422, 420]], [{ w: 42, d: 56, nose: 0.5 }]) },
    { name: "post", paint: INK.raw, ends: ["open", "round"], stops: outline([[-146, 560], [-156, 592], [-190, 690]], [[-178, 560], [-188, 592], [-222, 690]], [kamm(23)]) },
  ],
  letters: [
    { on: "down", art: trek("trek", 392, 53, "ink"), at: 0.56 }, { on: "head", art: shield, at: 0.74, side: "front" },
    { on: "down", art: patch("flash", 190, 8, "accent", 10), at: 0.26, high: 0.4 }, { on: "fork", art: patch("block", 62, 30, "accent", 5, true), at: 0.34, high: 0.02 }, { on: "seat", art: patch("block2", 58, 27, "accent", 5, true), at: 0.68, high: 0.08 },
    { on: "top", art: patch("band", 74, 10, "accent", 12), at: 0.42, high: -0.36 }, { on: "chainstay", art: patch("line", 150, 6, "accent", 6), at: 0.56, high: -0.4, up: "front" },
    { on: "top", art: small("one", "PROJECT ONE", 84, 8), at: 0.68, high: -0.08, up: "back" }, { on: "chainstay", art: small("sram", "SRAM", 54, 13, "#f1f2f2", 10), at: 0.24, up: "back" }, { on: "fork", art: small("tyres", "PIRELLI", 40, 9), at: 0.16, high: 0.04, up: "front" },
  ],
  post: [-206, 690], saddle: { at: [-240, 731], rails: INK.raw },
  // One piece: a tall block over the head tube that thins out towards a flat bar.
  cockpit: { kind: "road", maker: "sram", at: [494, 616], width: 392, reach: 80, drop: 124, flare: 16, bare: 0.34, top: { w: 21, d: 46, back: 2.8, nose: 0.38 }, sweep: 6, stem: [
    { name: "stem", group: "cockpit", blend: 18, ends: ["flat", "open"], paint: INK.raw, stops: outline([[352, 559], [400, 556], [428, 566], [462, 596], [496, 604]], [[346, 610], [390, 621], [428, 627], [462, 627], [496, 626]], [{ w: 36, front: 3, back: 3 }, { w: 42, front: 3, back: 3 }, { w: 40, front: 3, back: 3 }, { w: 46, front: 3, back: 3 }, { w: 78, front: 3, back: 3 }]) },
  ] },
  wheels: { front: RSL51, rear: RSL51 }, gears: { maker: "sram", rings: [54, 41], cassette: CASSETTE.sram },
  // Flat aero bottles that fill the frame.
  bottles: [{ from: [82, 203], to: [203, 338], aero: [58, 77], ink: ink("accent", "satin") }, { from: [31, 128], to: [-7, 306], aero: [58, 77], ink: ink("accent", "satin") }],
};

// ---------------------------------------------------------------- Émonda SLR Gen 3
const low = (w: number, d: number) => ({ w, d, front: 2.8, back: 2.8 });
const EMONDA: BikeSpec = {
  chart: { size: "56", stack: 563, reach: 391, wheelbase: 983, chainstay: 410, drop: 70, head: 73.5, rake: 40, source: "Trek chart of the 2024 Émonda SLR at balfesbikes.co.uk" },
  frame: [
    shell(58, 54, FRAME),
    { name: "down", group: "frame", blend: 18, paint: FRAME, stops: outline([[32, -14], [104, 86], [262, 263], [398, 418], [432, 450]], [[-14, 26], [66, 121], [222, 298], [356, 452], [384, 482]], [kamm(48, { taper: 0.9 }), kamm(44, { taper: 0.75 }), kamm(41, { taper: 0.72 }), kamm(40, { taper: 0.75 }), kamm(38, { taper: 0.8 })]) },
    { name: "head", group: "frame", blend: 22, ends: ["flat", "flat"], paint: FRAME, stops: outline([[457, 412], [450, 444], [440, 490], [435, 518], [425, 556]], [[395, 408], [388, 444], [376, 488], [367, 520], [356, 562]], [{ w: 50 }, { w: 43 }, { w: 40 }, { w: 45, front: 2.5 }, { w: 45, front: 2.5 }]) },
    // A slim top tube with a long, gentle arch.
    { name: "top", group: "frame", blend: 20, paint: FRAME, stops: outline([[-122, 454], [-41, 476], [133, 505], [288, 523], [350, 512], [395, 496]], [[-128, 480], [-41, 507], [133, 543], [288, 562], [350, 565], [395, 564]], [low(33, 0), low(34, 0), low(35, 0), low(37, 0), low(40, 0), low(42, 0)]) },
    { name: "seat", group: "frame", blend: 13, clear: { wheel: "rear", gap: 12 }, ends: ["open", "flat"], paint: [{ to: 0.93, ink: FRAME }, { to: 1, ink: BARE }], stops: outline([[12, 0], [-14, 112], [-38, 190], [-71, 306], [-100, 427], [-116, 490], [-126, 522]], [[-30, 0], [-55, 112], [-77, 190], [-110, 306], [-138, 427], [-153, 490], [-162, 522]], [kamm(40), kamm(33), kamm(31), kamm(30), kamm(30), kamm(30), kamm(29)]) },
    // Thin, straight stays that run right up to the top tube.
    { name: "seatstay", group: "frame", blend: 11, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -406, 72], [60, -350, 146], [46, -258, 267], [30, -176, 376], [18, -141, 422], [9, -128, 440]], [{ w: 11, d: 23, back: 3 }, { w: 10, d: 16, back: 3 }, { w: 9, d: 14, back: 3 }, { w: 9, d: 14, back: 3 }, { w: 10, d: 16 }, { w: 11, d: 18 }]) },
    { name: "chainstay", group: "frame", blend: 12, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -416, 68], [67, -384, 61], [52, -280, 46], [35, -120, 15], [26, -30, 0]], [{ w: 12, d: 26 }, { w: 12, d: 26, back: 3, front: 3 }, { w: 14, d: 25, back: 3, front: 3 }, { w: 17, d: 32, back: 3, front: 3 }, { w: 22, d: 40 }]) },
    { name: "fork", group: "fork", blend: 9, mirror: true, ends: ["open", "round"], paint: FRAME, stops: outline([[460, 409], [469, 380], [501, 300], [556, 162], [589, 58]], [[400, 404], [417, 374], [456, 300], [524, 160], [562, 54]], [{ ...kamm(31), x: 11.5, front: 3 }, { ...kamm(22), x: 25 }, { ...kamm(16), x: 36 }, { ...kamm(13), x: 50 }, { ...kamm(12), x: 57 }]) },
    { name: "race", paint: INK.matte, stops: along([[428, 403], [425, 418]], [{ w: 41, d: 53, nose: 0.5 }]) },
    // The cap slides over the mast, with a collar and a bolt at its lower edge.
    { name: "post", paint: INK.raw, ends: ["flat", "round"], stops: outline([[-120, 506], [-133, 548], [-176, 690]], [[-161, 506], [-173, 548], [-211, 690]], [kamm(34), kamm(33), kamm(28)]) },
    { name: "cuff", paint: INK.matte, ends: ["flat", "flat"], stops: outline([[-126, 530], [-131, 548]], [[-170, 530], [-176, 548]], [kamm(38)]) },
    // Spacer cover, split from the head tube by a dark line.
    { name: "seam", paint: INK.matte, stops: along([[389, 556], [387, 570]], [{ w: 41, d: 64 }]) },
    { name: "cover", paint: BARE, ends: ["flat", "flat"], stops: along([[388, 566], [385, 577]], [{ w: 44, d: 70 }, { w: 42, d: 64 }]) },
  ],
  letters: [
    { on: "down", art: trek("trek", 400, 46, "ink", { lines: 13 }), at: 0.55 }, { on: "head", art: shield, at: 0.76, side: "front" },
    { on: "seat", art: trek("tag", 78, 15, "ink"), at: 0.6, high: 0.02, up: "front" }, { on: "top", art: small("name", "ÉMONDA", 78, 11), at: 0.32, up: "back" }, { on: "chainstay", art: small("sram", "SRAM", 46, 11, "ink", 10), at: 0.3, up: "back" },
  ],
  post: [-193, 690], saddle: { at: [-240, 731], long: 242, rails: INK.raw },
  cockpit: { kind: "road", maker: "sram", at: [494, 616], width: 396, reach: 80, drop: 124, bare: 0.3, top: { w: 20, d: 42, back: 2.8, nose: 0.38 }, sweep: 3, stem: [
    { name: "stem", group: "cockpit", blend: 16, ends: ["flat", "open"], paint: INK.raw, stops: outline([[354, 574], [400, 574], [440, 588], [478, 604], [498, 606]], [[350, 604], [396, 612], [440, 620], [478, 626], [498, 626]], [{ w: 34, front: 3, back: 3 }, { w: 40, front: 3, back: 3 }, { w: 36, front: 3, back: 3 }, { w: 42, front: 3, back: 3 }, { w: 66, front: 3, back: 3 }]) },
  ] },
  wheels: { front: RSL37, rear: RSL37 }, gears: { maker: "sram", rings: [50, 37], cassette: CASSETTE.sram },
  bottles: [{ from: [92, 206], to: [212, 340] }, { from: [30, 132], to: [-9, 312] }],
};

// ---------------------------------------------------------------- Speed Concept
/** Where the arm rests sit on the front part of the bar, forward and up. */
const RISE: P2[] = [[484, 516], [488, 580], [482, 640], [478, 657]];
const SPEED: BikeSpec = {
  chart: { size: "M", stack: 509, reach: 417, wheelbase: 1010, chainstay: 410, drop: 72, head: 72, rake: 45.1, source: "bikeinsights.com, Speed Concept TT M, 2024, from Trek's chart" },
  frame: [
    shell(62, 62, FRAME),
    { name: "down", group: "frame", blend: 24, paint: FRAME, clear: { wheel: "front", gap: 11 }, stops: outline([[36, -16], [150, 90], [300, 262], [404, 382], [440, 424]], [[-22, 34], [104, 138], [248, 300], [346, 410], [368, 446]], [kamm(50, { taper: 0.85 }), kamm(38), kamm(36), kamm(38), kamm(38)]) },
    // The head tube reaches far back; the fork sits under its front half.
    { name: "head", group: "frame", blend: 24, ends: ["flat", "flat"], paint: FRAME, stops: outline([[492, 408], [487, 428], [474, 468], [465, 495]], [[384, 400], [366, 428], [352, 468], [342, 499]], [kamm(40, { nose: 0.42 }), kamm(38, { nose: 0.42 }), kamm(38, { nose: 0.42 }), kamm(40, { nose: 0.4 })]) },
    { name: "top", group: "frame", blend: 20, paint: FRAME, stops: outline([[-96, 440], [-20, 446], [60, 452], [170, 459], [290, 455], [390, 440]], [[-150, 492], [-20, 495], [60, 497], [170, 501], [290, 505], [390, 509]], [low(32, 0), low(33, 0), low(34, 0), low(35, 0), low(37, 0), low(39, 0)]) },
    { name: "seat", group: "frame", blend: 18, clear: { wheel: "rear", gap: 10 }, ends: ["open", "flat"], paint: FRAME, stops: outline([[10, 0], [-10, 140], [-45, 268], [-64, 356], [-92, 460], [-99, 491]], [[-44, 0], [-64, 140], [-97, 248], [-130, 340], [-158, 460], [-165, 491]], [kamm(44), kamm(31), kamm(29), kamm(28), kamm(29), kamm(30)]) },
    // Fills the corner between seat tube and top tube.
    { name: "gusset", group: "frame", blend: 16, paint: FRAME, stops: outline([[-66, 312], [-52, 374], [-12, 419], [66, 456]], [[-92, 318], [-118, 398], [-66, 470], [50, 482]], [low(20, 0), low(26, 0), low(29, 0), low(26, 0)]) },
    // Low stays that leave the seat tube level and then fold down to the axle.
    { name: "seatstay", group: "frame", blend: 10, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -406, 70], [64, -372, 100], [50, -280, 180], [38, -204, 246], [35, -176, 268], [32, -146, 279], [24, -104, 279], [9, -58, 272]], [{ w: 11, d: 28, back: 3 }, { w: 11, d: 25, back: 3 }, { w: 10, d: 25, back: 3 }, { w: 10, d: 27, back: 3 }, { w: 11, d: 28, back: 3 }, { w: 13, d: 27, back: 3 }, { w: 15, d: 24, back: 3 }, { w: 16, d: 20 }]) },
    { name: "chainstay", group: "frame", blend: 13, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -418, 68], [67, -384, 62], [52, -270, 46], [35, -120, 18], [26, -30, 2]], [{ w: 12, d: 30 }, { w: 12, d: 34, back: 3, front: 3 }, { w: 13, d: 36, back: 3, front: 3 }, { w: 17, d: 42, back: 3, front: 3 }, { w: 22, d: 50 }]) },
    { name: "fork", group: "fork", blend: 9, mirror: true, ends: ["open", "round"], paint: FRAME, stops: outline([[494, 406], [502, 382], [530, 312], [572, 206], [606, 116], [622, 58]], [[432, 398], [444, 380], [476, 312], [524, 206], [566, 116], [588, 54]], [{ ...kamm(27), x: 11.5, front: 3 }, { ...kamm(21), x: 24 }, { ...kamm(15), x: 33 }, { ...kamm(13), x: 43 }, { ...kamm(12), x: 52 }, { ...kamm(12), x: 57 }]) },
    { name: "race", paint: INK.matte, stops: along([[457, 399], [455, 410]], [{ w: 33, d: 49, nose: 0.5 }]) },
    { name: "post", paint: FRAME, ends: ["open", "round"], stops: outline([[-101, 470], [-106, 495], [-131, 600], [-154, 690]], [[-152, 470], [-158, 495], [-182, 600], [-204, 690]], [kamm(21)]) },
    // Stem in the color of the frame, with a dark seam behind it and a rubber lid on top.
    { name: "gap", paint: INK.matte, stops: outline([[376, 490], [452, 488]], [[376, 507], [448, 507]], [low(34, 0)]) },
    { name: "nose", group: "cockpit", blend: 18, paint: FRAME, ends: ["flat", "open"], stops: outline([[394, 494], [430, 484], [466, 492], [492, 505]], [[380, 512], [424, 518], [462, 522], [488, 523]], [low(36, 0), low(40, 0), low(46, 0), low(110, 0)]) },
  ],
  letters: [
    { on: "down", art: trek("trek", 366, 55, "ink"), at: 0.56 }, { on: "head", art: shield, at: 0.62, side: "front" }, { on: "chainstay", art: small("sram", "SRAM", 66, 15, "ink", 10), at: 0.34, up: "back" }, { on: "seatstay", art: small("tyres", "PIRELLI", 44, 9), at: 0.8, up: "back" },
    { on: "top", art: text("clock", "00:00:00", 52, 9, "ink", { font: "700 100px 'Courier New', monospace" }), at: 0.09, high: -0.2, up: "back" }, { on: "fork", art: { key: "name", w: 34, h: 20, draw(g, w, h, css) { for (const [k, t] of ["SPEED", "CNCPT"].entries()) { g.save(); g.translate(0, k * h * 0.54); g.beginPath(); text("", t, w, h * 0.42, "ink", { font: "700 100px 'Courier New', monospace", gap: 14 }).draw(g, w, h * 0.42, css); g.restore(); } } }, at: 0.13, high: 0.02, up: "front" },
  ],
  post: [-179, 690], saddle: { at: [-240, 731], long: 236 },
  cockpit: { kind: "tt", maker: "sram", base: [486, 514], width: 384, fall: 0, ink: INK.black, wing: { w: 14, d: 54, nose: 0.35, back: 3 }, pad: [112, 672, 476], grip: [42, 722, 726], style: "tray", riser: [
    { name: "riser", group: "cockpit", blend: 14, paint: INK.raw, stops: along(RISE, [{ w: 30, d: 62, nose: 0.36, back: 4, taper: 0.7 }, { w: 27, d: 58, nose: 0.36, back: 4, taper: 0.7 }, { w: 34, d: 64, nose: 0.4, back: 3 }, { w: 66, d: 84, nose: 0.4, back: 3 }]) },
    { name: "bridge", group: "aero", blend: 12, side: [0, 1, 0], mirror: true, paint: INK.raw, stops: along([[0, 478, 660], [112, 478, 661]], [{ w: 16, d: 96, back: 3 }, { w: 15, d: 110, back: 3 }]) },
  ] }, computer: [580, 668],
  wheels: { front: MACH, rear: BLUR }, gears: { maker: "sram", rings: [62], cassette: CASSETTE.sram, solid: true },
  bottles: [{ from: [100, 164], to: [214, 292], aero: [52, 82], ink: ink("#15161a", "satin") }],
  // Rubber lid over the head tube.
  extra: (s, level) => { if (level < 2) block(s, [0, 514, 408], [30, 5, 40], INK.matte, -8); },
};

export const TREK: Record<string, BikeSpec> = { "madone-g8": MADONE, "emonda-slr": EMONDA, "speed-concept": SPEED };
