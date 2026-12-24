import * as THREE from "three";
import type { Bike } from "../../sim/bikes";
import type { P3 } from "../sdf";
import { simplify } from "../detail";
import { BB, Frame, mm, type P2, type Tube } from "./loft";
import { bottle, caliper, clamp, computer, crankset, gears, pedal, roadBar, saddle, ttBar, type Bottle, type Contacts, type Drivetrain, type RoadBar, type Saddle, type TTBar, racked } from "./parts";
import { Sheet, Skin, type Art, type Ink, type Palette } from "./skin";
import { buildWheel, TYRE, wheelArt, type Wheel } from "./wheels";

/** Lettering or a sticker on a tube, wrapped onto its skin. */
export interface Letter {
  on: string; art: Art; /** Middle of the art: share of the tube's length. */ at: number;
  /** Middle of the art across the tube as seen from the side: -0.5 at the back edge, 0.5 at the front edge. */ high?: number;
  /** Which edge of the tube the tops of the letters point to. Default: the back, which is the upper edge of a down tube. */ up?: "back" | "front";
  /** Default: both sides, and for mirrored tubes the outside. "front" is for a head badge: it stands upright, facing the road. */ side?: "both" | "left" | "right" | "inside" | "front";
}
/**
 * A complete bike. Side views use [forward, up] in mm from the middle of the bottom bracket, so stack and reach from a
 * geometry chart are simply the point [reach, stack]. Wheels always stand on the ground: both axles are 65 mm above the bottom bracket.
 */
export interface BikeSpec {
  /** Published geometry of the size the shape was made from, in mm and degrees. Checked by a test. */
  chart: { size: string; stack: number; reach: number; wheelbase: number; chainstay: number; drop: number; head?: number; rake?: number; source: string };
  frame: Tube[]; letters?: Letter[];
  cockpit: RoadBar | TTBar; saddle: Saddle; /** Top of the seatpost under the rails, forward and up. */ post: P2;
  wheels: { front: Wheel; rear: Wheel }; gears: Drivetrain; bottles?: Bottle[]; computer?: P2 | null;
  /** Middles of the calipers, left, up and forward, and their lean in degrees. */ brakes?: { front?: P3; rear?: P3; lean?: [number, number] };
  /** Anything else, drawn straight on to the bike: `level` 0 is close by, 2 far away. */ extra?: (s: Skin, level: number) => void;
}
/** The place the rider's body was modelled for. A bike may differ a little; the arms and hips follow. */
export const MODEL = { hood: [198, 640, 600], drop: [208, 514, 569], pad: [112, 672, 455], grip: [43, 725, 712], saddle: [0, 731, -240] } as const satisfies Record<string, P3>;
/** Height of the axles above the bottom bracket, mm. */
export const AXLE = Math.round((TYRE - BB) * 1000);
/** Most triangles per level: close, middle, far. What does not fit is made coarser. A bike is everything that does not turn. */
export const BUDGET = { bike: [46000, 16000, 5600], wheel: [9800, 2500, 800], crank: [9000, 1600, 420] } as const;

export const axles = (s: BikeSpec) => { const rear = -Math.sqrt(s.chart.chainstay ** 2 - AXLE ** 2); return { rear, front: rear + s.chart.wheelbase }; };
/** Makes a shape coarser until it fits its budget. Lettering keeps its own points, and every point keeps its ink. */
const cut = (g: THREE.BufferGeometry, most: number) => {
  let out = g; for (let cell = 0.002; out.index!.count / 3 > most && cell < 0.05; cell *= 1.25) { const uv = g.attributes.uv, inks = g.userData.inks as Ink[], kept: Ink[] = []; out = simplify(g, cell, (i) => (uv.getX(i) >= 0 ? 1 : 0), (i) => kept.push(inks[i])); out.userData.inks = kept; } return out;
};

export interface Built { /** The part that stands still, by level. */ bike: THREE.BufferGeometry[]; front: THREE.BufferGeometry[]; rear: THREE.BufferGeometry[]; crank: THREE.BufferGeometry[]; pedal: THREE.BufferGeometry[]; sheet: Sheet; axles: { front: number; rear: number }; contacts: Contacts; /** Triangles made before anything was cut to its budget. */ raw: Record<"bike" | "front" | "rear" | "crank", number[]> }

/** The tubes that carry bottles. */
export const CARRIERS = ["down", "seat"];
/** Models a bike in all levels of detail. */
export function buildBike(spec: BikeSpec, colors: Palette): Built {
  const ax = axles(spec), Z = { front: ax.front / 1000, rear: ax.rear / 1000, radius: TYRE }, cock = spec.cockpit.kind === "road" ? roadBar(spec.cockpit) : ttBar(spec.cockpit), sit = saddle(spec.saddle), drive = gears(spec.gears, [ax.rear, AXLE]), crank = crankset(spec.gears), letters = spec.letters ?? [];
  const sheet = new Sheet([...letters.map((l) => l.art), ...wheelArt(spec.wheels.front), ...wheelArt(spec.wheels.rear)], 1024), frame = new Frame(spec.frame, Z), fit = new Frame([...cock.tubes, ...sit.tubes, ...drive.tubes, ...racked(spec.bottles ?? [], frame.lofts, CARRIERS).flatMap(bottle)], Z), arms = new Frame(crank.tubes, Z);
  const out: Built = { bike: [], front: [], rear: [], crank: [], pedal: [], sheet, axles: { front: Z.front, rear: Z.rear }, contacts: { saddle: [0, spec.saddle.at[1], spec.saddle.at[0]], ...("hood" in cock ? { hood: cock.hood, drop: cock.drop } : { pad: cock.pad, grip: cock.grip }) }, raw: { bike: [], front: [], rear: [], crank: [] } };
  const keep = (k: "bike" | "front" | "rear" | "crank", s: Skin, most: number) => { out.raw[k].push(s.triangles); out[k].push(cut(s.build(colors), most)); };
  for (const level of [0, 1, 2]) {
    const s = new Skin(); frame.cover(s, level); fit.cover(s, level); if ("more" in cock) cock.more(s, level); sit.more(s, level); drive.more(s, level); clamp(s, spec.post[0], spec.post[1], level); if (spec.computer !== null) computer(s, ...(spec.computer ?? [(spec.cockpit.kind === "road" ? spec.cockpit.at[0] : spec.cockpit.pad[2]) + 82, (spec.cockpit.kind === "road" ? spec.cockpit.at[1] : spec.cockpit.pad[1] + 26) + 18]) as [number, number], level);
    if (level < 2) { const b = spec.brakes ?? {}, [lf, lr] = b.lean ?? [-14, 28]; caliper(s, b.front ?? [47, AXLE + 74, ax.front - 42], lf + 90, spec.gears.maker, level); caliper(s, b.rear ?? [52, AXLE + 38, ax.rear + 86], lr, spec.gears.maker, level);  }
    // The big words stay to the far level, where they still color the bike.
    for (const l of letters) if (level < 2 || (l.art.w >= 150 && l.side !== "front")) put(s, frame, l, sheet, level);
    spec.extra?.(s, level); keep("bike", s, BUDGET.bike[level]);
    const [rf, rr] = spec.gears.rotor ?? [160, 140], look = spec.gears.maker; for (const [k, w, rear, mmR] of [["front", spec.wheels.front, false, rf], ["rear", spec.wheels.rear, true, rr]] as const) { const q = new Skin(); buildWheel(q, w, { rear, level, sheet, rotor: { mm: mmR, look }, cassette: rear ? spec.gears.cassette : null }); keep(k, q, BUDGET.wheel[level]); }
    const c = new Skin(); arms.cover(c, level); c.move(new THREE.Matrix4().setPosition(0, -BB, 0)); crank.more(c, level); keep("crank", c, BUDGET.crank[level]); const p = new Skin(); pedal(p, level); out.pedal.push(p.build(colors));
  }
  return out;
}
/** Lays a piece of art on a tube. */
function put(s: Skin, f: Frame, l: Letter, sheet: Sheet, level: number) {
  const lofts = f.find(l.on), side = l.side ?? "both", up = l.up === "front" ? 1 : -1, V = THREE.Vector3;
  if (side === "front") for (const t of lofts) { const nu = level ? 3 : 8, nv = level ? 3 : 10, base = s.count, way = t.tangent[Math.round(l.at * t.n)].y > 0 ? 1 : -1, round = t.around(l.at); for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = i / nu, v = j / nv, at = l.at + ((v - 0.5) * way * l.art.h) / 1000 / t.length, around = ((u - 0.5) * l.art.w) / 1000 / round, { p, n } = f.skin(t, at, around), paint = t.ink(at, around, p); s.vertex(p.addScaledVector(n, level ? 0.0011 : 0.00035), n, paint, ...sheet.uv(l.art.key, u, v)); } for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = base + i * (nv + 1) + j; s.face(a, a + nv + 1, a + 1); s.face(a + 1, a + nv + 1, a + nv + 2); } }
  else for (const t of lofts) for (const left of [true, false]) {
    const middle = lofts.length === 1, outer = t.box.getCenter(new V()).x > 0 === left; if (side === "left" ? !left : side === "right" ? left : middle ? false : side === "inside" ? outer : !outer) continue;
    // Reading direction: with the tops towards `up`, letters run from left to right for whoever stands on that side.
    const k = Math.round(l.at * t.n), T = t.tangent[k], face = new V(left ? 1 : -1, 0, 0), front = t.front[k].clone().multiplyScalar(up); const forward = Math.sign(front.cross(face).dot(T)) || 1, len = l.art.w / 1000 / t.length, a0 = t.point(l.at, t.aroundAt(l.at, -0.5, left)), depth = a0.distanceTo(t.point(l.at, t.aroundAt(l.at, 0.5, left))) || 0.01, tall = l.art.h / 1000 / depth, nu = Math.max(level > 1 ? 2 : 4, Math.ceil(l.art.w / [12, 40, 120][level])), nv = [7, 3, 2][level], base = s.count, lift = [0.00035, 0.0011, 0.003][level];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = i / nu, v = j / nv, at = Math.min(0.999, Math.max(0.001, l.at + (u - 0.5) * len * forward)), around = t.aroundAt(at, Math.max(-0.49, Math.min(0.49, (l.high ?? 0) + (v - 0.5) * tall * up)), left), { p, n } = f.skin(t, at, around); const paint = t.ink(at, around, p); s.vertex(p.addScaledVector(n, lift), n, paint, ...sheet.uv(l.art.key, u, v)); }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = base + i * (nv + 1) + j; s.face(a, a + nv + 1, a + 1); s.face(a + 1, a + nv + 1, a + nv + 2); }
  }
}
/** Colors of a bike as the catalogue lists them. */
export const palette = (b: Pick<Bike, "frame" | "accent">): Palette => ({ frame: b.frame, accent: b.accent });
export { mm };
