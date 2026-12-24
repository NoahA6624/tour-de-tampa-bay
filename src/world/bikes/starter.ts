import type { BikeSpec } from "./build";
import { along, outline, type Section, type Tube } from "./loft";
import { CASSETTE, stem, type Maker } from "./parts";
import { INK, ink, text } from "./skin";
import type { Wheel } from "./wheels";

/** Plain spoked wheel to begin with. */
export const plainWheel = (maker: string, depth: number): Wheel => ({ maker, model: "starter", depth, width: 30, art: [{ art: text("maker", maker.toUpperCase(), 130, 18, "#e8eaea"), at: [0, 180], up: 0.5 }] });
/**
 * A plain bike for makers whose own shapes are not modelled yet. It has no maker's features, and its numbers are not from
 * a geometry chart. Replace it with a full description, as in specialized.ts.
 */
export function starter(word: string, kind: "aero" | "light" | "tt", o: { maker?: Maker; wheels?: string } = {}): BikeSpec {
  const tt = kind === "tt", k = kind === "light" ? 0.72 : 1, F = ink("frame"), m = o.maker ?? "shimano", foil = (w: number): Section => ({ w, d: 0, nose: 0.38, back: 4, taper: 0.65 }), top = tt ? 500 : 556, wheel = plainWheel(o.wheels ?? word, kind === "light" ? 40 : 58);
  const deep = (pts: [number, number, number][]): [[number, number][], [number, number][]] => [pts.map(([z, y, d]) => [z + d / 2, y]), pts.map(([z, y, d]) => [z - d / 2, y])];
  const frame: Tube[] = [
    { name: "shell", group: "frame", blend: 12, side: [0, 0, 1], paint: F, ends: ["flat", "flat"], stops: along([[-42, 2, 0], [42, 2, 0]], [{ w: 60, d: 58 }]) },
    { name: "down", group: "frame", blend: 18, paint: F, stops: outline([[24, -14], [262, 240], [430, 412], [452, 434]], [[-14 + 8 * (1 - k), 26], [262 - 46 * k, 240 + 46 * k], [380, 458], [402, 480]], [foil(48), foil(40), foil(40)]) },
    { name: "head", group: "frame", blend: 22, ends: ["flat", "flat"], paint: F, stops: outline([[474, 418], [444, top]], [[474 - 82 * (tt ? 1.5 : 1), 412], [444 - 78 * (tt ? 1.7 : 1), top]], [{ w: 46, nose: 0.5 }, { w: 44, nose: 0.5 }]) },
    { name: "top", group: "frame", blend: 20, paint: F, stops: along([[-140, 462], [100, tt ? 484 : 500], [405, top - 30]], [{ w: 34, d: 28, back: 3, front: 3 }, { w: 36, d: 32, back: 3, front: 3 }, { w: 38, d: 44, back: 3, front: 3 }]) },
    { name: "seat", group: "frame", blend: 15, ends: ["open", "flat"], clear: { wheel: "rear", gap: 9 }, paint: F, stops: outline(...deep([[-4, 0, 52 * k], [-62, 200, 60 * k], [-134, 480, 52 * k]]), [foil(40), foil(30), foil(30)]) },
    { name: "seatstay", group: "frame", blend: 10, mirror: true, ends: ["round", "open"], paint: F, stops: along([[69, -404, 70], [46, -262, 190], [16, -112, 334]], [{ w: 11, d: 22 }, { w: 10, d: 16 }, { w: 14, d: 18 }]) },
    { name: "chainstay", group: "frame", blend: 12, mirror: true, ends: ["round", "open"], paint: F, stops: along([[69, -416, 68], [52, -280, 47], [35, -120, 16], [26, -30, 0]], [{ w: 12, d: 28 }, { w: 14, d: 28 }, { w: 17, d: 36 }, { w: 22, d: 42 }]) },
    { name: "fork", group: "fork", blend: 9, mirror: true, ends: ["open", "round"], paint: F, stops: outline([[474, 412], [500, 350], [574, 149], [596, 58]], [[396, 406], [446, 340], [574 - 36 * k, 149], [566, 55]], [{ ...foil(28), x: 14 }, { ...foil(20), x: 38 }, { ...foil(14), x: 52 }, { ...foil(13), x: 57 }]) },
    { name: "post", paint: INK.raw, ends: ["open", "round"], stops: outline(...deep([[-128, 455, 44 * k], [-190, 690, 38 * k]]), [foil(26)]) },
  ];
  if (!tt) frame.push({ name: "collar", paint: INK.matte, ends: ["flat", "flat"], stops: along([[404, 554], [400, 584]], [{ w: 44, d: 74 }, { w: 38, d: 56 }]) });
  else frame.push({ name: "nose", group: "cockpit", blend: 14, paint: INK.raw, ends: ["flat", "open"], stops: outline([[330, 498], [436, 520]], [[330, 522], [426, 540]], [{ w: 36, back: 4, front: 4 }, { w: 80, back: 4, front: 4 }]) });
  return {
    chart: { size: "M", stack: tt ? 500 : 556, reach: tt ? 405 : 390, wheelbase: 990, chainstay: 410, drop: 72, source: "starter" }, frame,
    letters: [{ on: "down", art: text("word", word, Math.min(270, word.length * 38), 38, "ink", { font: "italic 900 100px 'Arial Narrow', Arial" }), at: 0.54 }],
    post: [-190, 690], saddle: { at: [-240, 731] },
    cockpit: tt ? { kind: "tt", maker: m, base: [432, 530], riser: "pair", pad: [112, 672, 455], grip: [42, 718, 714], style: "tube" } : { kind: "road", maker: m, at: [494, 616], width: 396, stem: [stem([402, 572], [494, 616], { w: 38, d: 58 }, { w: 34, d: 28 })] },
    wheels: { front: wheel, rear: tt ? { ...wheel, disc: {} } : wheel }, gears: { maker: m, rings: tt ? [58] : [54, 40], cassette: CASSETTE[m] },
    bottles: tt ? [] : [{ from: [92, 160], to: [222, 298] }, { from: [-20, 136], to: [-66, 318] }],
  };
}
