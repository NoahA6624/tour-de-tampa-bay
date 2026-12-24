import { both, behind, below, strip, pane, type Brand } from "./brand";
import { word } from "./paint";
import type { Mark, Vent } from "./shell";

const front: Vent[] = [{ at: [[128, 0], [112, 0]], r: [9, 8.5], through: true }, { at: [[42, 0], [24, 0]], r: [8.5, 7.5] }, { at: [[104, 72], [82, 72]], r: [8.5, 7.5] }], name: Mark = { on: "side", at: [-44, 106], size: [96, 25], tilt: -24 };

/**
 * Road: Ballista. A big smooth dome with only four openings in front, a dark channel from brow to crown, and a tail in its
 * own color that kicks out behind the neck.
 * Trek makes no time trial helmet, and its team borrows other makers'. Here its riders wear a Ballista with ear covers and a visor.
 */
export const trek: Brand = {
  road: {
    form: {
      top: [[136, 48], [134, 72], [122, 98], [94, 124], [52, 143], [5, 150], [-45, 143], [-95, 124], [-140, 103], [-172, 91]],
      half: [[136, 0], [133, 30], [119, 58], [90, 82], [48, 100], [0, 106], [-50, 101], [-100, 80], [-140, 54], [-172, 34]],
      mid: [[136, 48], [60, 42], [-60, 44], [-120, 62], [-172, 80]], round: 2.15,
    },
    rim: [[136, 42], [90, 37], [50, 24], [10, 14], [-35, 12], [-75, 20], [-110, 38], [-140, 60], [-172, 78]],
    vents: [...front, { at: [[-150, 20], [-170, 20]], r: 7 }],
    a: both(strip(12.5), (_x, _y, z) => 8 - z), b: behind([-92, 0], [-22, 150]),
    marks: [name],
  },
  trial: {
    form: {
      top: [[144, 20], [142, 52], [128, 88], [98, 120], [54, 142], [5, 150], [-50, 144], [-110, 125], [-170, 102], [-226, 86]],
      half: [[144, 0], [141, 32], [126, 62], [94, 88], [50, 105], [0, 113], [-50, 111], [-110, 90], [-170, 56], [-226, 26]],
      mid: [[144, 10], [40, 6], [-60, 4], [-140, 40], [-226, 74]], round: 2.2, tuck: 0.04,
    },
    rim: [[144, -46], [90, -52], [40, -50], [22, -34], [0, -44], [-40, -52], [-80, -50], [-124, -44], [-226, -44]],
    under: [[-114, -70], [-124, -20], [-142, 16], [-175, 48], [-226, 72]],
    vents: [front[1], { at: [[134, 0], [110, 0], [82, 0]], r: [7, 8.5, 8] }],
    visor: pane(below([[144, 36], [30, 32], [-226, 24]]), (_x, y, z) => 22 - (y + 40) * 0.05 - z),
    a: both(strip(12.5), (_x, _y, z) => 8 - z), b: behind([-92, 0], [-22, 150]),
    marks: [{ ...name, at: [-44, 92], size: [92, 25] }],
  },
  paint: (k) => ({ shell: k.base, a: k.accent, b: k.trim ?? k.accent, visor: "#6b5422", art: [word("TREK", k.text, { lean: 0.25, air: 8 })] }),
};
