import { below, pane, type Brand } from "./brand";
import { word } from "./paint";

type G = CanvasRenderingContext2D;
/** Rows of small holes in a frame. */
const mesh = (color: string) => (g: G, w: number, h: number) => {
  g.strokeStyle = color; g.lineWidth = h * 0.05; g.beginPath(); g.moveTo(w * 0.06, h * 0.24); g.quadraticCurveTo(w * 0.5, h * 0.02, w * 0.95, h * 0.2); g.lineTo(w * 0.86, h * 0.9); g.quadraticCurveTo(w * 0.45, h * 0.98, w * 0.14, h * 0.82); g.closePath(); g.stroke(); g.save(); g.clip(); g.fillStyle = "#07090c";
  for (let j = 0; j < 7; j++) for (let i = 0; i < 13; i++) { g.beginPath(); g.arc(w * (0.12 + (i + (j % 2) / 2) * 0.063), h * (0.24 + j * 0.1), h * 0.036, 0, 7); g.fill(); } g.restore();
};
/** The line around the openings in the forehead. */
const face = (color: string) => (g: G, w: number, h: number) => {
  g.strokeStyle = color; g.lineWidth = h * 0.035; for (const s of [1, -1]) { g.save(); g.translate(w / 2, 0); g.scale(s, 1); g.beginPath(); g.moveTo(0, h * 0.8); g.lineTo(w * 0.13, h * 0.86); g.quadraticCurveTo(w * 0.36, h * 0.82, w * 0.44, h * 0.56); g.lineTo(w * 0.47, h * 0.3); g.quadraticCurveTo(w * 0.3, h * 0.02, w * 0.12, h * 0.05); g.lineTo(0, h * 0.14); g.stroke(); g.restore(); }
};

/**
 * Road: Vento KinetiCore. A tall window in the forehead between curved openings, outlined in color, and a mesh panel framed in the same color at the back of each side.
 * Time trial: Volante. Half an egg, with a visor so flush and so long that it makes up the whole lower half of the front.
 */
export const lazer: Brand = {
  road: {
    form: {
      top: [[134, 48], [132, 74], [119, 102], [90, 128], [48, 144], [0, 149], [-50, 145], [-98, 129], [-136, 103], [-152, 82]],
      half: [[134, 0], [131, 32], [118, 61], [88, 86], [48, 102], [0, 107], [-50, 103], [-98, 89], [-136, 68], [-152, 52]],
      mid: [[134, 48], [60, 42], [-60, 44], [-152, 58]], round: 2.25,
    },
    rim: [[134, 42], [90, 36], [50, 24], [10, 13], [-40, 11], [-85, 18], [-120, 32], [-152, 52]],
    vents: [
      { at: [[126, 0], [112, 0], [92, 0]], r: [9, 10, 8] }, { at: [[118, 42], [98, 34], [66, 29]], r: [7, 10, 4] }, { at: [[104, 74], [84, 66], [50, 58]], r: [8, 10.5, 4] }, { at: [[-112, 24], [-144, 26]], r: [7, 12] },
    ],
    b: below([[134, 46], [90, 41], [50, 29], [10, 18], [-40, 16], [-85, 23], [-152, 57]]),
    marks: [{ on: "side", at: [-6, 90], size: [80, 21], tilt: -7 }, { on: "side", at: [80, 84], size: [80, 38], tilt: -18 }, { on: "front", at: [0, 86], size: [132, 74] }],
  },
  trial: {
    form: {
      top: [[138, 16], [136, 48], [124, 82], [96, 113], [54, 136], [5, 146], [-55, 137], [-110, 110], [-155, 76], [-190, 40], [-202, 24]],
      half: [[138, 0], [135, 32], [121, 63], [90, 90], [48, 108], [0, 115], [-50, 110], [-105, 90], [-150, 62], [-190, 26], [-202, 10]],
      mid: [[138, 8], [40, 6], [-60, 2], [-140, 4], [-202, 14]], round: 2.05, tuck: 0.1,
    },
    rim: [[138, -40], [90, -54], [40, -60], [-8, -58], [-50, -50], [-90, -46], [-122, -42], [-202, -42]],
    under: [[-114, -70], [-125, -30], [-160, -8], [-202, 8]],
    vents: [{ at: [[-120, 40], [-150, 44]], r: [2, 4] }],
    visor: pane(below([[138, 30], [80, 26], [20, 14], [-30, -4], [-202, -4]]), (_x, y, z) => -16 - (y + 20) * 0.7 - z),
    a: (_x, y, z) => 26 - y - (z - 10) * 0.35 + Math.max(0, z) * 0.2,
    marks: [{ on: "side", at: [70, 26], size: [112, 25], tilt: -12 }, { on: "front", at: [0, 94], size: [46, 13] }],
  },
  paint: (k, trial) => ({ shell: trial ? k.accent : k.base, a: trial ? k.base : k.accent, b: k.trim, visor: "#545960", art: [word("LAZER", trial ? k.base : k.accent, { lean: 0.35, air: 4 }), ...(trial ? [word("LAZER", k.accent, { lean: 0.35, air: 4 })] : [mesh(k.accent), face(k.accent)])] }),
};
