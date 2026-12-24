import type { BikeSpec, Letter } from "./build";
import { along, outline, type Band, type P2, type Section, type Tube } from "./loft";
import { CASSETTE, stem } from "./parts";
import { INK, ink, text, type Art, type Color, type Ink } from "./skin";
import type { RimArt, Wheel } from "./wheels";

/**
 * Specialized: Tarmac SL9 and SL8 and the Shiv TT, on Roval wheels.
 * This file is the pattern for the other makers. Outlines were read off side-view photos, scaled by the wheelbase.
 */
const FRAME = ink("frame", "metallic"), ACCENT = ink("accent", "metallic"), BARE = INK.carbon;
const airfoil = (w: number, more: Partial<Section> = {}) => ({ w, nose: 0.36, back: 5, taper: 0.6, ...more });

// ---------------------------------------------------------------- Roval wheels
/** The wide, rounded Roval lettering, leaning forward. */
const roval = (key: string, w: number, h: number, c: Color, hollow = false) => text(key, "roval", w, h, c, { font: "900 100px Arial", slant: 14, gap: 9, hollow, edgeWidth: 5 });
const lettered: RimArt[] = [{ art: roval("roval", 175, 29, "#f3f4f4"), at: [0, 180], up: 0.52 }];
/** Rapide CLX III: 51 mm and 35 wide in front, 48 mm and 31 behind, carbon spokes. */
const RAPIDE = (rear: boolean): Wheel => ({ maker: "Roval", model: "Rapide CLX III", depth: rear ? 48 : 51, width: rear ? 31.5 : 35, spokes: { count: rear ? 24 : 18, blade: [2.8, 1.2], ink: INK.black }, tyre: { wide: 30, wall: INK.tan }, art: lettered, hub: { body: 12 } });
/** Rapide CLX Sprint: the deep one, also the front wheel for time trials. */
const SPRINT: Wheel = { ...RAPIDE(false), model: "Rapide CLX Sprint", depth: 63, width: 34, spokes: { count: 18, blade: [3, 1.1], ink: INK.black }, tyre: { wide: 28, wall: INK.tan }, art: [{ art: roval("rovalTT", 190, 36, "#f3f4f4"), at: [8, 188], up: 0.5 }] };
/**
 * The team's disc: rounded gold dashes in rings around the hub, OUTRIDE in white with colored strokes through it, and a
 * thin outlined "roval". Both faces read the right way round. 626 mm across, the middle of the wheel at 313.
 */
const discFace = (key: string): Art => ({ key, w: 626, h: 626, draw(g, w) {
  const m = w / 2, dash = (r: number, from: number, to: number) => { g.beginPath(); g.arc(m, m, r, (from * Math.PI) / 180, (to * Math.PI) / 180); g.stroke(); };
  g.strokeStyle = "#b48a4a"; g.lineWidth = 15; g.lineCap = "round";
  // Degrees from the right-hand side, turning down: a fan below and behind the hub, and two short ones at the top.
  for (const [r, a, b] of [[72, 28, 150], [104, -8, 128], [136, 8, 168], [168, -20, 118], [200, 14, 152], [232, -12, 96], [264, 28, 122]]) dash(r, a, b);
  dash(238, -122, -68); dash(276, -90, -36); dash(206, -58, -34);
  const put = (a: Art, x: number, y: number) => { g.save(); g.translate(x, y); g.beginPath(); a.draw(g, a.w, a.h, (c) => c); g.restore(); };
  put(text("o", "OUT", 104, 56, "#f4f4f2", { font: "900 100px 'Arial Narrow', Arial" }), 70, 178); put(text("r", "RIDE", 178, 84, "#f4f4f2", { font: "900 100px 'Arial Narrow', Arial" }), 176, 152);
  g.lineWidth = 5; for (const [c, x, y, l] of [["#3fb7c9", 82, 204, 66], ["#e8b02c", 168, 212, 74], ["#e0472e", 262, 178, 70]] as const) { g.strokeStyle = c; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y - 4); g.stroke(); }
  put(roval("s", 196, 30, "#c9ccce", true), 44, 292);
} });
/** Roval 321 Disc: flat carbon faces in wide sectors, swelling around the hub. */
const DISC: Wheel = {
  maker: "Roval", model: "321 Disc", depth: 60, width: 26, tyre: { wide: 28, wall: INK.tan }, valve: null,
  disc: { left: [[20, 32], [32, 29], [48, 22], [80, 17], [140, 14.5], [240, 13], [313, 12.5]], right: [[20, 26], [40, 22], [60, 18], [140, 14.5], [240, 13], [313, 12.5]], ink: ({ turn }) => (Math.floor(turn / 40) % 2 ? INK.raw : ink("#202125", "raw")), face: { left: discFace("discL"), right: discFace("discR") } },
};

// ---------------------------------------------------------------- lettering
const S = "italic 900 100px 'Arial Narrow', Arial";
const words = (key: string, word: string, w: number, h: number, c: Color) => text(key, word, w, h, c, { font: S, slant: 6, gap: 3 });
/** The lightning S on the head tube, drawn as two strokes. */
const badge = (c: Color): Art => ({ key: "badge", w: 30, h: 64, draw(g, w, h, css) { g.fillStyle = css(c); g.beginPath(); for (const [x, y] of [[0.95, 0], [0.12, 0.36], [0.1, 0.5], [0.56, 0.44], [0.3, 1], [0.98, 0.34], [0.94, 0.22], [0.46, 0.3], [0.96, 0.08]]) g.lineTo(x * w, y * h); g.closePath(); g.fill(); } });

// ---------------------------------------------------------------- Tarmac
/** What tells the SL9 from the SL8: the lower down tube, the fin behind the seat tube, the narrower nose and the deeper fork. */
interface Tarmac { sl9: boolean; layout: { rear: Ink; tip: Ink } }
function tarmac({ sl9, layout }: Tarmac): BikeSpec {
  const deep = (a: P2[], by: number): P2[] => a.map(([z, y]) => [z + by, y]);
  // From the seat tube forward the second color runs out in a slanted edge, as on the red and white team bike.
  const top: Band[] = [{ to: 0.4, ink: layout.rear, slant: 26 }, { to: 1, ink: FRAME }], stay: Band[] = [{ to: 0.52, ink: FRAME, fade: 0.2 }, { to: 1, ink: layout.rear }], blade: Band[] = [{ to: 0.56, ink: FRAME, slant: 34 }, { to: 1, ink: layout.tip }];
  const frame: Tube[] = [
    { name: "shell", group: "frame", blend: 12, side: [0, 0, 1], paint: FRAME, ends: ["flat", "flat"], stops: along([[-42, 2, 0], [0, 2, 0], [42, 2, 0]], [{ w: 60, d: 58 }, { w: 64, d: 62 }, { w: 60, d: 58 }]) },
    { name: "down", group: "frame", blend: 20, paint: FRAME, stops: outline([[30, -13], [146, 121], [272, 256], [364, 352], [sl9 ? 424 : 420, 408], [452, 436]], [[-16, 30], [104, 164], [sl9 ? 232 : 226, sl9 ? 298 : 304], [318, 398], [372, 456], [400, 486]], [{ ...airfoil(52, { taper: 0.85 }) }, airfoil(sl9 ? 42 : 46, { taper: 0.8 }), airfoil(sl9 ? 40 : 45, { taper: 0.8 }), airfoil(42, { taper: 0.8 }), airfoil(38, { taper: 0.8 })]) },
    // The nose cone: the tube runs to a narrow front edge well ahead of the steerer.
    { name: "head", group: "frame", blend: 26, ends: ["flat", "flat"], paint: FRAME, stops: outline([[sl9 ? 484 : 478, 419], [sl9 ? 480 : 476, 450], [470, 500], [456, 552], [448, 568]], [[390, 412], [388, 450], [381, 500], [368, 548], [364, 566]], [{ w: sl9 ? 46 : 50, nose: 0.62, front: 1.9 }, { w: sl9 ? 41 : 46, nose: 0.62, front: 1.85 }, { w: sl9 ? 38 : 44, nose: 0.6, front: 1.85 }, { w: 42, nose: 0.55 }, { w: 44, nose: 0.5 }]) },
    { name: "top", group: "frame", blend: 22, paint: top, stops: outline([[-136, 456], [-60, 463], [80, 486], [262, 509], [366, 500], [412, 492]], [[-150, 478], [-60, 494], [80, 520], [262, 543], [366, 560], [412, 563]], [{ w: 36, back: 3, front: 3 }, { w: 36, back: 3, front: 3 }, { w: 38, back: 3, front: 3 }, { w: 40, back: 3, front: 3 }, { w: 40 }]) },
    { name: "seat", group: "frame", blend: 16, clear: { wheel: "rear", gap: sl9 ? 7 : 16 }, ends: ["open", "flat"], paint: layout.rear, stops: outline([[18, 0], [-20, 128], [-50, 230], [-84, 366], [-104, 452], [-110, 480]], sl9 ? [[-34, 0], [-92, 128], [-122, 230], [-142, 352], [-157, 456], [-163, 478]] : [[-30, 0], [-58, 128], [-88, 230], [-126, 352], [-150, 456], [-158, 478]], [airfoil(44), airfoil(33), airfoil(30), airfoil(29), airfoil(34), airfoil(36)]) },
    { name: "seatstay", group: "frame", blend: 11, mirror: true, ends: ["round", "open"], paint: stay, stops: along([[69, -404, 70], [62, -372, 100], [46, -270, 186], [30, -178, 268], [16, -118, sl9 ? 330 : 322], [6, -98, sl9 ? 344 : 336]], [{ w: 11, d: 24, back: 3 }, { w: 11, d: 19, back: 3 }, { w: 10, d: 16, back: 3 }, { w: 10, d: 16, back: 3 }, { w: 13, d: 18 }, { w: 14, d: 20 }]) },
    { name: "chainstay", group: "frame", blend: 13, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -416, 68], [67, -384, 62], [52, -280, 47], [35, -120, 16], [26, -30, 0]], [{ w: 12, d: 26 }, { w: 12, d: 28, back: 3, front: 3 }, { w: 14, d: 27, back: 3, front: 3 }, { w: 17, d: 36, back: 3, front: 3 }, { w: 22, d: 42 }]) },
    { name: "fork", group: "fork", blend: 9, mirror: true, ends: ["open", "round"], paint: blade, stops: outline([[486, 416], [488, 397], [500, 350], [527, 272], [574, 149], [598, 58]], deep([[394, 410], [410, 385], [448, 340], [484, 272], [540, 149], [566, 55]], sl9 ? 0 : 6), [{ ...airfoil(33), x: 11.5, front: 3.4 }, { ...airfoil(28), x: 22.5, front: 2.8 }, { ...airfoil(21), x: 33 }, { ...airfoil(17), x: 41 }, { ...airfoil(14), x: 52 }, { ...airfoil(13), x: 57 }]) },
    // The dark line between head and fork.
    { name: "race", paint: INK.matte, stops: along([[438, 402], [434, 426]], [{ w: 42, d: 86, nose: 0.6 }]) },
    // Post, collar and spacer are bare carbon.
    { name: "post", paint: INK.raw, ends: ["open", "round"], stops: outline([[-108, 440], [-116, 490], [-146, 600], [-172, 690]], sl9 ? [[-154, 450], [-162, 496], [-190, 602], [-213, 690]] : [[-146, 450], [-152, 494], [-180, 602], [-206, 690]], [airfoil(sl9 ? 21 : 24)]) },
    { name: "collar", paint: INK.matte, ends: ["flat", "flat"], stops: along([[406, 564], [404, 584]], [{ w: 45, d: 76, nose: 0.5 }, { w: 40, d: 60 }]) },
  ];
  const letters: Letter[] = [
    { on: "down", art: words("sworks", "S-WORKS", 300, 37, "ink"), at: 0.53 }, { on: "head", art: badge("ink"), at: 0.62, side: "front" },
    { on: "chainstay", art: words("chain", "SPECIALIZED", 118, 14, "ink"), at: 0.4, up: "back" }, { on: "fork", art: words("fork", "SPECIALIZED", 112, 16, "ink"), at: 0.38, high: 0.04, up: "front" }, { on: "top", art: words("top", "SPECIALIZED", 96, 13, "ink"), at: 0.7, up: "back" },
  ];
  return {
    chart: { size: "56", stack: 565, reach: 395, wheelbase: 991, chainstay: 410, drop: 72, head: 73.5, rake: 44, source: sl9 ? "road.cc review of the SL9, 20 December 2026; chainstay, drop and rake as on the SL8" : "Specialized geometry chart" },
    frame, letters, post: [-192, 690], saddle: { at: [-244, 731], rails: INK.raw },
    cockpit: { kind: "road", maker: sl9 ? "sram" : "shimano", at: [494, 616], width: 396, reach: 75, drop: 125, top: { w: 21, d: 44, back: 2.6, nose: 0.4 }, sweep: 4, stem: [stem([403, 570], [494, 616], { w: 40, d: 62 }, { w: 38, d: 26, back: 3, front: 3 })] },
    wheels: { front: RAPIDE(false), rear: RAPIDE(true) }, gears: sl9 ? { maker: "sram", rings: [54, 41], cassette: CASSETTE.sram } : { maker: "shimano", rings: [54, 40], cassette: CASSETTE.shimano },
    bottles: [{ from: [92, 160], to: [222, 298] }, { from: [-20, 136], to: [-66, 318] }],
  };
}

// ---------------------------------------------------------------- Shiv TT
const SHIV: BikeSpec = {
  chart: { size: "M", stack: 495, reach: 405, wheelbase: 993, chainstay: 410, drop: 72, head: 72, rake: 45, source: "Specialized geometry chart, 2020 model, still raced in 2026" },
  frame: [
    { name: "shell", group: "frame", blend: 12, side: [0, 0, 1], paint: FRAME, ends: ["flat", "flat"], stops: along([[-42, 2, 0], [0, 2, 0], [42, 2, 0]], [{ w: 62, d: 60 }, { w: 68, d: 66 }, { w: 62, d: 60 }]) },
    { name: "down", group: "frame", blend: 20, paint: FRAME, clear: { wheel: "front", gap: 10 }, stops: outline([[36, -16], [124, 82], [254, 232], [386, 384], [420, 424]], [[-22, 34], [70, 138], [192, 270], [288, 376], [330, 430]], [airfoil(50), airfoil(36), airfoil(34), airfoil(36), airfoil(34)]) },
    // A tall, very deep head that the base bar grows out of.
    { name: "head", group: "frame", blend: 26, ends: ["flat", "open"], paint: FRAME, stops: outline([[455, 404], [448, 430], [434, 470], [412, 506], [396, 521]], [[338, 410], [326, 432], [318, 466], [290, 500], [250, 519]], [{ w: 40, nose: 0.5, back: 3 }, { w: 38, nose: 0.5, back: 3 }, { w: 38, nose: 0.45, back: 3 }, { w: 40, nose: 0.4, back: 3 }, { w: 40, back: 3 }]) },
    { name: "top", group: "frame", blend: 24, paint: FRAME, stops: outline([[-110, 452], [-60, 462], [42, 478], [180, 484], [330, 440]], [[-128, 488], [-60, 494], [42, 502], [180, 512], [330, 524]], [{ w: 32, back: 3, front: 3 }, { w: 32, back: 3, front: 3 }, { w: 33, back: 3, front: 3 }, { w: 36, back: 3, front: 3 }, { w: 38 }]) },
    { name: "seat", group: "frame", blend: 15, clear: { wheel: "rear", gap: 13 }, ends: ["open", "flat"], paint: [{ to: 0.62, ink: FRAME, slant: 10 }, { to: 0.8, ink: ACCENT, slant: 10 }, { to: 1, ink: FRAME }], stops: outline([[8, 0], [-14, 116], [-36, 268], [-70, 390], [-96, 484], [-98, 492]], [[-44, 0], [-72, 116], [-104, 268], [-128, 390], [-149, 482], [-151, 490]], [airfoil(42), airfoil(30), airfoil(28), airfoil(27), airfoil(28), airfoil(29)]) },
    // The sign of the Shiv: stays that leave the seat tube level, then fold down to the axle.
    { name: "seatstay", group: "frame", blend: 10, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -406, 72], [66, -380, 96], [52, -290, 180], [38, -212, 256], [35, -186, 274], [32, -160, 281], [24, -112, 284], [10, -70, 285]], [{ w: 11, d: 30, back: 3 }, { w: 11, d: 27, back: 3 }, { w: 10, d: 25, back: 3 }, { w: 10, d: 27, back: 3 }, { w: 11, d: 28, back: 3 }, { w: 12, d: 23, back: 3 }, { w: 14, d: 20, back: 3 }, { w: 16, d: 20 }]) },
    { name: "chainstay", group: "frame", blend: 13, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -418, 68], [67, -384, 60], [52, -270, 44], [35, -120, 16], [26, -30, 2]], [{ w: 12, d: 30 }, { w: 12, d: 34, back: 3, front: 3 }, { w: 13, d: 35, back: 3, front: 3 }, { w: 17, d: 42, back: 3, front: 3 }, { w: 22, d: 48 }]) },
    { name: "fork", group: "fork", blend: 9, mirror: true, ends: ["open", "round"], paint: [{ to: 0.42, ink: FRAME }, { to: 0.72, ink: FRAME, fade: 0.3 }, { to: 1, ink: ACCENT }], stops: outline([[458, 401], [466, 384], [490, 330], [527, 236], [586, 94], [598, 58]], [[338, 406], [376, 384], [424, 330], [472, 240], [542, 88], [564, 54]], [{ ...airfoil(28), x: 12 }, { ...airfoil(24), x: 24 }, { ...airfoil(17), x: 35 }, { ...airfoil(13), x: 43 }, { ...airfoil(12), x: 55 }, { ...airfoil(12), x: 57 }]) },
    // The dark line between head and fork.
    { name: "race", paint: INK.matte, stops: along([[398, 392], [392, 414]], [{ w: 36, d: 104, nose: 0.6 }]) },
    { name: "post", paint: INK.raw, ends: ["open", "round"], stops: outline([[-92, 460], [-101, 500], [-128, 600], [-153, 690]], [[-144, 460], [-154, 500], [-181, 602], [-206, 690]], [airfoil(20)]) },
    // Level top of the head, carried on in carbon to the bar.
    { name: "nose", group: "cockpit", blend: 14, paint: BARE, ends: ["flat", "open"], stops: outline([[300, 511], [360, 507], [414, 510], [436, 524]], [[300, 527], [360, 534], [414, 541], [428, 542]], [{ w: 34, back: 4, front: 4 }, { w: 37, back: 4, front: 4 }, { w: 44, back: 4, front: 4 }, { w: 80, back: 4, front: 4 }]) },
  ],
  letters: [
    { on: "down", art: words("sworks", "S-WORKS", 318, 45, "ink"), at: 0.56 }, { on: "head", art: badge("ink"), at: 0.5, side: "front" }, { on: "chainstay", art: words("chain", "SPECIALIZED", 150, 17, "ink"), at: 0.44, up: "back" }, { on: "fork", art: words("fork", "SPECIALIZED", 150, 17, "ink"), at: 0.55, up: "front" },
    { on: "top", art: words("top", "SPECIALIZED", 110, 14, "ink"), at: 0.68, up: "back" }, { on: "seatstay", art: words("shiv", "SHIV", 40, 11, "ink"), at: 0.86, up: "back" },
  ],
  post: [-176, 690], saddle: { at: [-240, 731], long: 236 },
  cockpit: { kind: "tt", maker: "sram", base: [432, 532], width: 384, fall: 6, wing: { w: 13, d: 56, nose: 0.35, back: 3 }, riser: "mono", pad: [112, 672, 455], grip: [40, 716, 716], style: "tray" }, computer: [560, 668],
  wheels: { front: SPRINT, rear: DISC }, gears: { maker: "sram", rings: [60], cassette: CASSETTE.sram, solid: true },
  bottles: [{ from: [96, 158], to: [212, 292], aero: [52, 84], ink: ink("#15161a", "satin") }],
};

export const SPECIALIZED: Record<string, BikeSpec> = { "tarmac-sl9": tarmac({ sl9: true, layout: { rear: ACCENT, tip: ACCENT } }), "tarmac-sl8": tarmac({ sl9: false, layout: { rear: FRAME, tip: FRAME } }), "shiv-tt": SHIV };
