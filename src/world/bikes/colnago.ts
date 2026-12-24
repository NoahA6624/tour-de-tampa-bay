import type { BikeSpec } from "./build";
import { along, outline, type Section } from "./loft";
import { CASSETTE } from "./parts";
import { INK, ink, text, type Art } from "./skin";
import type { Wheel } from "./wheels";

/**
 * Colnago TT2, the 2026 time trial bike of UAE Team Emirates-XRG, on ENVE wheels.
 * Outlines were read off the side view of a size S on colnago.com and stretched to the size M chart.
 */
const FRAME = ink("frame", "metallic"), BARE = INK.raw, WHITE = "#f1f3f3";
const foil = (w: number, more: Partial<Section> = {}) => ({ w, nose: 0.38, back: 5, taper: 0.65, ...more }), box = { back: 3, front: 3 };

// ---------------------------------------------------------------- lettering
const FACE = "900 100px 'Segoe UI Black', 'Arial Black', sans-serif";
/** Colnago's ace of clubs: three leaves on a foot. Drawn wide, because the sharp nose of the head squeezes it from the front. */
const club: Art = { key: "club", w: 84, h: 34, draw(g, w, h, css) {
  g.fillStyle = css("ink"); for (const [x, y, a, b] of [[0.5, 0.24, 0.2, 0.23], [0.24, 0.56, 0.2, 0.2], [0.76, 0.56, 0.2, 0.2]]) { g.beginPath(); g.ellipse(x * w, y * h, a * w, b * h, 0, 0, Math.PI * 2); g.fill(); }
  g.beginPath(); g.moveTo(0.46 * w, 0.42 * h); g.lineTo(0.54 * w, 0.42 * h); g.quadraticCurveTo(0.55 * w, 0.86 * h, 0.78 * w, 0.98 * h); g.lineTo(0.22 * w, 0.98 * h); g.quadraticCurveTo(0.45 * w, 0.86 * h, 0.46 * w, 0.42 * h); g.fill();
} };
/** The thin speed lines at the seat cluster and on the top tube. Each is [start, end, height] in shares of the art. With `down` they run across the art. */
const streaks = (key: string, w: number, h: number, lines: [number, number, number][], down = false): Art => ({ key, w, h, draw(g, W, H, css) {
  g.fillStyle = css("accent"); for (const [a, b, at] of lines) { g.beginPath(); if (down) { g.moveTo(at * W - 1.1, a * H); g.lineTo(at * W + 1.1, a * H); g.lineTo(at * W + 0.35, b * H); g.lineTo(at * W - 0.35, b * H); } else { g.moveTo(a * W, at * H - 0.9); g.lineTo(a * W, at * H + 0.9); g.lineTo(b * W, at * H + 0.3); g.lineTo(b * W, at * H - 0.3); } g.fill(); }
} });
/** ENVE's mark: two halves that are each other turned by half a circle. Each half is an E whose upper bar runs down to the middle. */
const mark = (g: CanvasRenderingContext2D, w: number, h: number, color: string) => {
  g.save(); g.fillStyle = color; g.lineJoin = "round"; const t = 0.25 * h, X = (k: number) => k * w;
  for (const turn of [0, 1]) { g.save(); if (turn) { g.translate(w, h); g.rotate(Math.PI); }
    const shape = (p: [number, number][]) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
    shape([[X(0.03), 0], [X(0.27), 0], [X(0.405), h * 0.05], [X(0.555), h], [X(0.4), h], [X(0.27), h * 0.33], [X(0.24), t], [X(0.015), t]]);
    shape([[X(0.012), h * 0.375], [X(0.17), h * 0.375], [X(0.19), h * 0.625], [0, h * 0.625]]);
    shape([[0, h * 0.75], [X(0.2), h * 0.75], [X(0.215), h * 0.7], [X(0.2), h * 0.375], [X(0.262), h * 0.42], [X(0.355), h * 0.9], [X(0.33), h], [X(0.01), h]]);
    g.restore(); }
  g.restore();
};

// ---------------------------------------------------------------- ENVE wheels
/** SES 100 Pro: 100 mm deep, 29 wide, 24 bladed steel spokes, silver hub. It carries the big mark three times. */
const SES100: Wheel = { maker: "ENVE", model: "SES 100 Pro", depth: 100, width: 29, spokes: { count: 24, blade: [2.4, 1], ink: INK.steel }, tyre: { wide: 28 }, hub: { body: 13, flange: 21, ink: INK.alloy },
  art: [{ art: { key: "enve", w: 218, h: 74, draw: (g, w, h) => mark(g, w, h, WHITE) }, at: [46, 166, 286], up: 0.52 }] };
/** SES Disc Pro. The mark stands on end ahead of the hub and reads downwards; the panels of the carbon show as wedges. */
const face = (key: string, ahead: number): Art => ({ key, w: 626, h: 626, draw(g, w) {
  const m = w / 2; g.save(); g.beginPath(); g.arc(m, m, 300, 0, Math.PI * 2); g.clip();
  for (const [a, b, c] of [[0.86, 1.18, "#3a3a3c"], [1.5, 1.72, "#262628"], [0.3, 0.62, "#1f2022"]] as [number, number, string][]) { g.fillStyle = c; g.beginPath(); g.moveTo(m, m); g.arc(m, m, 272, a * Math.PI, b * Math.PI); g.closePath(); g.fill(); }
  g.translate(m + ahead * 172, m); g.rotate((ahead * Math.PI) / 2 + ahead * 0.06); g.translate(-228, -68); mark(g, 456, 136, WHITE); g.restore();
} });
const DISC: Wheel = { maker: "ENVE", model: "SES Disc Pro", depth: 60, width: 28.8, tyre: { wide: 28 }, valve: null, disc: { left: [[20, 32], [34, 28], [60, 19], [140, 14.5], [240, 14], [313, 14]], right: [[20, 26], [40, 22], [60, 18], [140, 14.5], [240, 14], [313, 14]], ink: INK.raw, face: { left: face("discL", -1), right: face("discR", 1) } } };

// ---------------------------------------------------------------- TT2
/** Waisted head, 32 mm across, over a fork with a plain steerer and a broad crown. Low stays, a deep seat tube around the wheel and a filled corner above the cranks. */
const TT2: BikeSpec = {
  chart: { size: "M", stack: 501, reach: 415, wheelbase: 995, chainstay: 408, drop: 75, head: 72.5, rake: 43, source: "colnago.com, TT2 size M" },
  frame: [
    { name: "shell", group: "frame", blend: 14, side: [0, 0, 1], paint: FRAME, ends: ["flat", "flat"], stops: along([[-42, 2, 0], [0, 2, 0], [42, 2, 0]], [{ w: 60, d: 58 }, { w: 66, d: 64 }, { w: 60, d: 58 }]) },
    { name: "corner", group: "frame", blend: 12, paint: FRAME, ends: ["flat", "round"], stops: outline([[-34, 18], [10, 18], [70, 58], [100, 90]], [[-38, 116], [-6, 119], [52, 119], [80, 130]], [{ w: 40, ...box }, { w: 42, ...box }, { w: 42, ...box }, { w: 40, ...box }]) },
    { name: "down", group: "frame", blend: 20, clear: { wheel: "front", gap: 8 }, paint: FRAME, stops: outline([[34, -18], [118, 66], [158, 112], [208, 164], [262, 222], [310, 288], [354, 336], [434, 398]], [[-20, 34], [82, 131], [118, 173], [158, 218], [206, 272], [256, 326], [302, 374], [388, 440]], [foil(58), foil(44), foil(41), foil(39), foil(38), foil(37), foil(37), foil(36)]) },
    { name: "head", group: "frame", blend: 26, ends: ["flat", "flat"], paint: FRAME, stops: outline([[479, 415], [471, 432], [462, 456], [455, 478], [451, 494]], [[372, 398], [352, 420], [346, 446], [344, 470], [330, 492]], [{ w: 48, nose: 0.6, front: 1.9 }, { w: 40, nose: 0.62, front: 1.8 }, { w: 33, nose: 0.62, front: 1.8 }, { w: 33, nose: 0.6, front: 1.8 }, { w: 40, nose: 0.56, front: 1.9 }]) },
    { name: "top", group: "frame", blend: 24, paint: FRAME, ends: ["open", "flat"], stops: outline([[-96, 494], [-30, 505], [100, 504], [200, 498], [272, 487], [330, 474], [384, 476]], [[-112, 521], [-30, 523], [100, 525], [200, 526], [272, 527], [330, 528], [364, 528]], [{ w: 28, ...box }, { w: 31, ...box }, { w: 33, ...box }, { w: 35, ...box }, { w: 37, ...box }, { w: 38, ...box }, { w: 38, ...box }]) },
    { name: "seat", group: "frame", blend: 16, clear: { wheel: "rear", gap: 6 }, ends: ["open", "flat"], paint: FRAME, stops: outline([[16, 0], [-15, 130], [-31, 215], [-46, 290], [-60, 350], [-76, 420], [-80, 462], [-60, 500], [-52, 523]], [[-50, 0], [-70, 130], [-92, 215], [-112, 290], [-123, 350], [-140, 420], [-150, 462], [-159, 500], [-164, 523]], [foil(42), foil(33), foil(30), foil(28), foil(27), foil(27), foil(27), foil(27), foil(28)]) },
    { name: "seatstay", group: "frame", blend: 12, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -404, 70], [66, -384, 107], [60, -344, 136], [52, -300, 164], [42, -250, 195], [32, -200, 227], [21, -150, 259], [10, -108, 288]], [{ w: 12, d: 30, back: 3 }, { w: 11, d: 27, back: 3 }, { w: 11, d: 24, back: 3 }, { w: 10, d: 24, back: 3 }, { w: 10, d: 25, back: 3 }, { w: 10, d: 25, back: 3 }, { w: 12, d: 27 }, { w: 14, d: 32 }]) },
    { name: "chainstay", group: "frame", blend: 13, mirror: true, ends: ["round", "open"], paint: FRAME, stops: along([[69, -415, 66], [68, -384, 60], [63, -345, 53], [52, -290, 44], [42, -200, 30], [34, -110, 17], [27, -30, 4]], [{ w: 12, d: 27 }, { w: 12, d: 27, ...box }, { w: 13, d: 26, ...box }, { w: 14, d: 27, ...box }, { w: 16, d: 31, ...box }, { w: 19, d: 36, ...box }, { w: 22, d: 46 }]) },
    { name: "crown", group: "fork", blend: 9, ends: ["flat", "flat"], paint: FRAME, stops: outline([[479, 413], [485, 399]], [[410, 401], [421, 388]], [{ w: 44, nose: 0.6 }, { w: 40, nose: 0.6 }]) },
    { name: "fork", group: "fork", blend: 10, mirror: true, ends: ["open", "round"], paint: FRAME, stops: outline([[479, 411], [495, 380], [521, 312], [541, 262], [574, 180], [606, 105], [618, 58]], [[402, 399], [432, 376], [458, 322], [482, 268], [520, 180], [552, 105], [574, 55]], [{ ...foil(32), x: 13 }, { ...foil(24, { front: 2.4 }), x: 29 }, { ...foil(18), x: 41 }, { ...foil(15), x: 47 }, { ...foil(13), x: 54 }, { ...foil(12.5), x: 57 }, { ...foil(12.5), x: 57 }]) },
    { name: "race", paint: INK.matte, stops: along([[437, 397], [433, 419]], [{ w: 36, d: 62, nose: 0.6 }]) },
    { name: "post", group: "post", blend: 12, paint: BARE, ends: ["open", "flat"], stops: outline([[-96, 500], [-108, 540], [-124, 600], [-148, 690]], [[-154, 500], [-165, 540], [-181, 600], [-205, 690]], [foil(19)]) },
    { name: "wedge", group: "post", blend: 14, paint: INK.matte, ends: ["flat", "round"], stops: outline([[-60, 519], [-104, 520], [-155, 520]], [[-76, 527], [-108, 534], [-160, 532]], [{ w: 16, ...box }, { w: 24, ...box }, { w: 23, ...box }]) },
    { name: "cradle", paint: INK.matte, ends: ["flat", "round"], stops: outline([[-8, 117], [54, 119], [118, 170]], [[-14, 146], [46, 172], [112, 202]], [{ w: 32, ...box }, { w: 34, ...box }, { w: 28, ...box }]) },
    { name: "cover", group: "cockpit", blend: 12, paint: BARE, ends: ["flat", "open"], stops: outline([[389, 482], [442, 494], [486, 501], [512, 505]], [[367, 528], [425, 528], [470, 521], [502, 517]], [{ w: 39, ...box }, { w: 42, ...box }, { w: 70, ...box }, { w: 110, ...box }]) },
  ],
  letters: [
    { on: "down", art: text("colnago", "COLNAGO", 318, 51, "ink", { font: FACE, slant: 4, gap: 2 }), at: 0.545 }, { on: "head", art: club, at: 0.62, side: "front" },
    { on: "chainstay", art: text("tt2", "TT2", 46, 15, "ink", { font: FACE, slant: 16, gap: 1 }), at: 0.36, up: "back" },
    { on: "seat", art: streaks("lines", 122, 62, [[0.04, 0.92, 0.05], [0.4, 1, 0.13], [0.1, 0.8, 0.22], [0.36, 0.86, 0.3], [0.6, 0.86, 0.37], [0.2, 0.62, 0.46], [0.5, 0.84, 0.54], [0.14, 0.8, 0.68], [0.4, 0.86, 0.76], [0.2, 0.86, 0.87], [0.46, 0.7, 0.96]], true), at: 0.84, up: "front" },
    { on: "top", art: streaks("top", 170, 26, [[0, 0.55, 0.3], [0.12, 0.9, 0.52], [0.3, 1, 0.74]]), at: 0.7, up: "back" },
  ],
  post: [-176, 690], saddle: { at: [-236, 731], long: 226, rails: BARE },
  cockpit: { kind: "tt", maker: "shimano", base: [506, 514], width: 370, fall: 2, wing: { w: 13, d: 52, nose: 0.35, back: 3 }, pad: [112, 670, 455], grip: [42, 720, 716], style: "tray",
    riser: [
      { name: "riser", mirror: true, ends: ["open", "flat"], paint: BARE, stops: along([[53, 492, 512], [53, 492, 600], [58, 490, 656]], [{ w: 26, d: 44, ...box }, { w: 26, d: 44, ...box }, { w: 32, d: 48, ...box }]) },
      { name: "rest", group: "aero", blend: 10, mirror: true, side: [0, 1, 0], ends: ["round", "round"], paint: BARE, stops: along([[114, 408, 655], [92, 470, 652], [66, 545, 655]], [{ w: 9, d: 40, ...box }, { w: 13, d: 52, ...box }, { w: 13, d: 44, ...box }]) },
    ] },
  computer: [580, 672],
  wheels: { front: SES100, rear: DISC }, gears: { maker: "shimano", rings: [64], cassette: CASSETTE.shimano, solid: true },
  bottles: [{ from: [-6, 164], to: [138, 232], aero: [50, 80], cage: INK.raw, cradle: true }],
};

export const COLNAGO: Record<string, BikeSpec> = { "tt2": TT2 };
