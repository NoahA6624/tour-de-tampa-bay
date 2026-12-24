import { behind, below, pane, type Brand } from "./brand";
import { word } from "./paint";

/** The crease along the side of the Manta. */
const crease = (g: CanvasRenderingContext2D, w: number, h: number) => { g.lineCap = "round"; for (const [c, y] of [["rgba(255,255,255,0.16)", 0.62], ["rgba(0,10,30,0.75)", 0.5]] as const) { g.strokeStyle = c; g.lineWidth = h * 0.1; g.beginPath(); g.moveTo(w * 0.03, h * y); g.quadraticCurveTo(w * 0.5, h * (y - 0.35), w * 0.97, h * y); g.stroke(); } };

/**
 * Road: Manta 3. Long and lean, with two wedges low on each side of the brow, the name running up from the forehead and a
 * tail of stacked blades.
 * Time trial: Drone Wide Body II. A teardrop that swells over the ears and ends in a long straight point, with a short visor.
 */
export const met: Brand = {
  road: {
    form: {
      top: [[136, 44], [134, 62], [122, 86], [95, 112], [55, 134], [8, 146], [-45, 143], [-95, 126], [-140, 104], [-166, 88]],
      half: [[136, 0], [133, 26], [118, 54], [88, 80], [48, 97], [0, 103], [-50, 99], [-100, 82], [-140, 60], [-166, 42]],
      mid: [[136, 44], [60, 42], [-60, 46], [-166, 62]], round: 2.1,
    },
    rim: [[136, 40], [90, 35], [50, 24], [10, 15], [-40, 14], [-85, 22], [-125, 36], [-166, 54]],
    // The blades: deep gaps one above the other around the tail.
    vents: [
      { at: [[112, 80], [88, 78], [54, 68]], r: [6, 9.5, 3] }, { at: [[84, 98], [62, 92], [30, 84]], r: [4, 7, 2.5] }, { at: [[122, 40], [98, 34]], r: [5.5, 3] },
      { at: [[-120, 62], [-145, 58], [-170, 50]], r: [2, 5, 6] }, { at: [[-112, 88], [-138, 88], [-170, 84]], r: [2, 5, 6] }, { at: [[-128, 30], [-150, 28], [-170, 24]], r: [2, 5, 6] },
    ],
    a: behind([-140, 30], [-118, 150]), 
    marks: [{ on: "side", at: [-46, 100], size: [58, 23], tilt: -24 }, { on: "side", at: [54, 62], size: [150, 12] }],
  },
  trial: {
    form: {
      top: [[142, 18], [140, 50], [126, 84], [96, 114], [54, 136], [5, 145], [-55, 138], [-120, 114], [-180, 86], [-240, 58], [-262, 48]],
      half: [[142, 0], [139, 32], [124, 64], [92, 94], [50, 115], [0, 125], [-50, 121], [-110, 98], [-170, 64], [-230, 28], [-262, 7]],
      mid: [[142, 10], [40, 4], [-60, 4], [-160, 24], [-262, 42]], round: 2.1, tuck: 0.12,
    },
    rim: [[142, -44], [100, -48], [62, -42], [40, -16], [16, -14], [-8, -36], [-40, -56], [-80, -54], [-122, -44], [-262, -44]],
    under: [[-116, -70], [-126, -34], [-150, -14], [-200, 14], [-262, 38]],
    vents: [{ at: [[104, 34], [84, 30]], r: [6, 3.5] }, { at: [[70, 28], [48, 25]], r: [6, 3.5] }],
    visor: pane(below([[142, 36], [90, 34], [50, 27], [0, 12], [-262, 0]]), (_x, y, z) => 42 + (y + 40) * 0.1 - z),
    marks: [{ on: "side", at: [78, 52], size: [118, 36], tilt: -14 }],
  },
  paint: (k, trial) => ({ shell: trial ? "#f4f6f7" : k.base, a: k.trim ?? k.accent, b: k.shorts, matte: !trial, visor: "#3c4249", art: [word("MET", trial ? k.base : "#ffffff", { lean: 0.45, air: 4 }), crease] }),
};
