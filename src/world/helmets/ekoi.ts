import { both, behind, below, either, not, patch, strip, pane, type Brand } from "./brand";
import { word } from "./paint";

/**
 * Road: Racing R-Aero. A plain bowl with one wedge low on each side and two slits on top, all set in shimmering foil.
 * Time trial: Pure Aero. The top runs almost level to a high tail, with everything below it cut away, over a huge mirror visor.
 */
export const ekoi: Brand = {
  road: {
    form: {
      top: [[134, 46], [132, 70], [120, 96], [92, 122], [50, 141], [0, 148], [-50, 144], [-100, 128], [-138, 104], [-158, 84]],
      half: [[134, 0], [131, 28], [118, 56], [88, 82], [48, 99], [0, 105], [-50, 101], [-100, 86], [-138, 66], [-158, 48]],
      mid: [[134, 46], [60, 42], [-60, 44], [-158, 60]], round: 2.2,
    },
    rim: [[134, 41], [90, 37], [50, 25], [10, 15], [-40, 13], [-85, 20], [-125, 36], [-158, 56]],
    vents: [{ at: [[108, 78], [84, 82], [44, 80]], r: [8, 9.5, 3] }, { at: [[116, 28], [84, 24], [40, 20]], r: [4.5, 4.5, 3] }, { at: [[-118, 34], [-150, 36]], r: [6, 9] }, { at: [[-158, 0]], r: 13 }],
    b: either(both(patch(62, 58, [54, 17], 8, 14)), both(strip(9, 41), not(behind([20, 200], [20, 0]))), both(patch(-132, 78, [24, 14], -30, 8))),
    marks: [{ on: "side", at: [12, 86], size: [98, 26], tilt: -3 }, { on: "front", at: [0, 74], size: [44, 14] }],
  },
  trial: {
    form: {
      top: [[146, 14], [144, 48], [130, 86], [100, 118], [56, 138], [5, 146], [-60, 144], [-120, 136], [-180, 124], [-236, 113]],
      half: [[146, 0], [143, 34], [128, 66], [96, 92], [50, 110], [0, 117], [-50, 112], [-110, 90], [-170, 54], [-236, 14]],
      mid: [[146, 6], [40, 2], [-40, 4], [-120, 60], [-236, 102]], round: 2.4, tuck: 0,
    },
    rim: [[146, -50], [90, -58], [36, -60], [10, -64], [-24, -62], [-60, -54], [-100, -46], [-124, -44], [-236, -44]],
    under: [[-120, -70], [-127, -20], [-137, 20], [-160, 60], [-200, 88], [-236, 101]],
    vents: [],
    visor: pane(below([[146, 40], [80, 38], [38, 24], [16, -20], [2, -70], [-236, -70]]), (_x, _y, z) => 0 - z),
    b: both((x, y, z) => Math.abs(Math.abs(x) - 44 - (60 - z) * 0.06) - 8, (_x, _y, z) => -150 - z, not(below([[146, 46], [0, 46], [-100, 80], [-236, 100]]))),
    marks: [{ on: "side", at: [22, 18], size: [92, 28], tilt: 10 }, { on: "front", at: [0, 92], size: [48, 16] }],
  },
  paint: (k, trial) => ({ shell: k.base, b: trial ? "#ffd84a" : k.accent, foil: true, visor: "#8d8f93", art: [word("EKOÏ", "#ffffff", { lean: 0.3 }), word("EKOÏ", "#ffffff", { lean: 0.3 })] }),
};
