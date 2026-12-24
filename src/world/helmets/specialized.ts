import { both, behind, below, not, strip, pane, type Brand } from "./brand";
import { word } from "./paint";

/**
 * Road: S-Works Evade 4. A long egg with slots that sweep back from the brow, a dark wedge with the emblem in front, and a
 * tail in three points: two fins at the sides and one in the middle.
 * Time trial: S-Works TT 5. A smooth bowl over a deep visor, with sides that run down to a point behind the ears like a shark's fin.
 */
export const specialized: Brand = {
  road: {
    form: {
      top: [[133, 44], [131, 66], [120, 90], [95, 116], [55, 137], [10, 147], [-40, 145], [-90, 131], [-135, 110], [-168, 92]],
      half: [[133, 0], [130, 26], [118, 52], [90, 79], [50, 97], [5, 104], [-45, 102], [-95, 90], [-135, 74], [-168, 58]],
      mid: [[133, 44], [60, 42], [-60, 44], [-168, 62]], round: 2.2,
    },
    rim: [[133, 40], [90, 36], [50, 24], [10, 14], [-40, 14], [-80, 20], [-120, 30], [-168, 56]],
    // Gaps between the middle of the tail and the fins.
    cut: (x, y, z) => Math.max(z + 128 - Math.max(0, 14 - Math.abs(Math.abs(x) - 34)) * 1.2, Math.abs(Math.abs(x) - 36) - 12, y - 112),
    vents: [
      { at: [[122, 32], [96, 27], [60, 25]], r: [6, 6.5, 4] },
      { at: [[108, 58], [78, 46], [30, 41], [-20, 41]], r: [5, 7.5, 6.5, 3.5] },
      { at: [[86, 76], [58, 66], [18, 61], [-30, 60]], r: [5, 7, 6, 3] },
      { at: [[112, 84], [96, 88]], r: [7, 5] },
      { at: [[-42, 62], [-85, 60], [-122, 62]], r: [3, 5.5, 5] },
    ],
    a: both(strip(20), not(behind([58, 200], [58, 0])), (x, _y, z) => Math.abs(x) - 11 - (z - 58) * 0.13),
    b: both(below([[133, 47], [90, 42], [60, 26], [40, 0], [-168, 0]]), (_x, _y, z) => 50 - z),
    marks: [{ on: "side", at: [72, 62], size: [112, 21], tilt: -9 }, { on: "top", at: [0, 96], size: [30, 48], tilt: 180 }],
  },
  trial: {
    form: {
      top: [[142, 20], [140, 50], [128, 82], [100, 115], [60, 137], [10, 147], [-50, 143], [-110, 122], [-165, 92], [-212, 56], [-222, 44]],
      half: [[142, 0], [139, 30], [124, 60], [92, 87], [50, 104], [0, 112], [-50, 115], [-110, 110], [-165, 92], [-205, 70], [-222, 56]],
      mid: [[142, 10], [40, 8], [-80, 2], [-222, 20]], round: 2.3, tuck: 0.02,
    },
    rim: [[142, -52], [80, -56], [34, -54], [24, -34], [8, -26], [-20, -36], [-60, -56], [-96, -72], [-112, -74], [-222, 34]],
    vents: [],
    visor: pane(below([[142, 34], [40, 31], [-222, 22]]), (_x, y, z) => 26 + (y + 50) * -0.06 - z),
    a: both(strip(34), not(behind([-10, 200], [-10, 0]))),
    marks: [{ on: "side", at: [62, 58], size: [118, 23], tilt: -8 }, { on: "front", at: [0, 92], size: [34, 44] }],
  },
  paint: (k, trial) => {
    const dark = k.id === "tampa", shell = dark ? k.base : k.base, text = dark ? "#f2b632" : "#ffffff", s = word("S", trial && !dark ? "#ffffff" : dark ? "#f2b632" : "#ffffff", { font: "italic 900", lean: 0.15 });
    return { shell, a: dark ? "#c4142c" : "#10244a", b: k.trim ?? k.accent, matte: dark, visor: dark ? "#7a5a26" : "#27455f", art: [word("S-WORKS", text, { lean: 0.22 }), s] };
  },
};
