import * as THREE from "three";
import { kitById, TEAM_KITS } from "../kits";
import { teamInfo } from "../teams";
import { abus } from "./abus";
import type { Brand } from "./brand";
import { ekoi } from "./ekoi";
import { giro } from "./giro";
import { kask } from "./kask";
import { lazer } from "./lazer";
import { met } from "./met";
import { helmetMaterial, sheet } from "./paint";
import { poc } from "./poc";
import { glasses, levels, sculptShell, straps } from "./shell";
import { specialized } from "./specialized";
import { trek } from "./trek";

export const HELMETS: Record<string, Brand> = { Specialized: specialized, Trek: trek, Ekoi: ekoi, MET: met, POC: poc, Kask: kask, Abus: abus, Lazer: lazer, Giro: giro };
const cache = new Map<string, unknown>(), once = <T,>(k: string, f: () => T): T => (cache.has(k) ? cache.get(k) : cache.set(k, f()).get(k)) as T;
const LENSES = ["#1c3550", "#5a2414", "#1b1c20"];

export interface Headgear { levels: THREE.BufferGeometry[]; shade: THREE.BufferGeometry; material: THREE.Material }
/** What a rider of a team wears on the head: helmet with straps, and glasses on the road. `index` varies the glasses. */
export function headgear(team: string, trial: boolean, index: number): Headgear {
  // Whoever has no team, such as a stranger on a free ride, borrows a helmet from one.
  const id = TEAM_KITS.some((k) => k.id === team) ? team : TEAM_KITS[index % TEAM_KITS.length].id, name = teamInfo(id)!.helmet, brand = HELMETS[name], kind = trial ? "trial" : "road", eyes = !trial && index % 3 !== 1, lens = LENSES[index % 3], key = `${name}/${kind}`;
  const shell = once(key, () => sculptShell(brand[kind], trial)), parts = once(`${key}/${eyes}`, () => levels(shell, once(`straps/${kind}`, () => straps(trial)), eyes ? once("glasses", glasses) : null, trial));
  return { levels: parts.slice(0, 3), shade: parts[3], material: once(`${id}/${kind}/${eyes ? lens : ""}`, () => { const coat = brand.paint(kitById(id), trial); return helmetMaterial(brand[kind], coat, once(`${id}/${kind}/art`, () => sheet(coat)), lens, trial); }) };
}
