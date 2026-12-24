import { courseInfo } from "../courses";
import type { Course } from "../sim/course";
import { Loop, Network, type NetworkData, type Portal } from "../sim/network";
import type { Ride } from "../sim/ride";
import type { Goal, Junction, Option, Roam } from "../sim/roam";
import { button, el } from "./dom";
import { RoamMap, VIEWS, type MapFiles } from "./roammap";

/** A press shorter than this picks a turn; a longer one steers. */
const HOLD = 260;

/** The roads of a place, or null when nobody has mapped them. A dev server answers with a web page when the file is missing. */
export async function loadNetwork(id: string, courses: Course[]): Promise<Network | null> {
  try { const r = await fetch(`courses/${id}/network.json`); return r.ok && !r.headers.get("content-type")?.includes("html") ? new Network((await r.json()) as NetworkData, courses) : null; } catch (e) { console.warn(e); return null; }
}
/** Distance of the first and the last rider, for `Roam.follow`. */
export function ends(ride: Ride): [number, number] { let a = -Infinity, b = Infinity; for (const r of ride.riders) if (!r.gone) { a = Math.max(a, r.s); b = Math.min(b, r.s); } return [a, b]; }

/** Metres before a junction at which the turns are offered: 15 seconds, but never under 220 m. */
export const notice = (v: number) => Math.max(220, v * 15);
export const offered = (j: Junction | null, s: number, v: number): j is Junction => !!j && j.options.length > 1 && j.s - s <= notice(v);
/** The choice one place to the left or right, stopping at the ends. */
export const shifted = (j: Junction, by: number) => Math.max(0, Math.min(j.options.length - 1, j.chosen + by));
/** Nothing to decide unless the rider wants to: the course carries on, and nothing else leads anywhere new. */
export const quiet = (j: Junction) => j.options[j.chosen].course && !j.options.some((o) => o.to || o.other);
const title = (loop: Loop) => courseInfo(loop.id)?.title ?? loop.course.d.name;
export const wayName = (o: Option) => (o.to ? `to ${o.to}` : o.name || "Unnamed road");
/** The small line under a turn: the road that leads to another place, or the course that goes this way. `loop` is the one being followed. */
export const wayNote = (o: Option, loop: Loop) => (o.to ? o.name : o.other ? title(o.other) : o.arm.street.on.length ? title(loop) : "");
export const distance = (m: number, imperial: boolean) => { const d = Math.max(0, m); return imperial ? `${Math.round((d * 3.281) / 50) * 50} ft` : `${Math.round(d / 10) * 10} m`; };
/** `one`: there is only one course here, so it needs no name. */
export const goalName = (g: Goal, one = true) => (g instanceof Loop ? (one ? "Follow the course" : title(g)) : g ? g.sign : "Go straight on");
/**
 * Where to head after picking a turn by hand. Taking the road to another place, or the one another course takes, means
 * going there. Leaving the course on purpose any other way means not being led straight back to it.
 */
export const goalAfter = (goal: Goal, j: Junction, k: number, leads: (o: Option) => Portal | null): Goal => { const o = j.options[k]; return (o.to && leads(o)) || o.other || (goal instanceof Loop && !o.course && j.options.some((q) => q.course) ? null : goal); };
/** Metres to the finish line the way the rider is going, or null off the course. */
export function toLine(roam: Roam, s: number) { const at = roam.station(s); return at === null ? null : roam.way(s) > 0 ? roam.loop.course.length - at : at; }
export function streetName(roam: Roam, s: number) {
  const out = roam.leaving(s), link = out ?? roam.arriving(s); if (!link) return roam.name(s) || "Unnamed road";
  return out || link.portal.kind === "bridge" ? link.portal.name : "Tunnel";     // coming in, the name would be of where the rider has just been
}

const ICON = { straight: "M12 21V4M5 11l7-7 7 7", right: "M6 21v-7a5 5 0 0 1 5-5h9M14 3l6 6-6 6", left: "M18 21v-7a5 5 0 0 0-5-5H4M10 3 4 9l6 6" };
const icon = (path: string) => el("span", { className: "arrow", innerHTML: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>` });

/** Everything on screen that belongs to a free ride: the map, the turns ahead, turning round and where to ride to. */
export class RoamHud {
  readonly map: RoamMap; private far = el("span", { className: "num" }); private list = el("div", { className: "ways" }); readonly turns = el("div", { className: "panel turns", hidden: true }, el("small", {}, "Next junction in ", this.far), this.list);
  readonly street = el("div", { className: "street" }); private size = button(VIEWS[0], () => this.zoom(), "size"); private back = button("Turn around", () => this.turnBack()); private goals = el("div", { className: "goals", hidden: true }); private open = button("", () => this.menu(!!this.goals.hidden), "goal");
  readonly mapBox: HTMLElement; readonly box = el("div", { className: "panel way" }, el("small", { textContent: "Ride to" }), this.open, this.goals, this.back);
  private shown: Junction | null = null; private ways: Option[] | null = null; private net: Network; private was: { j: Junction; goal: Goal } | null = null; private turned = -Infinity; private told: Junction | null = null; private press: { by: number; at: number } | null = null;
  constructor(private readonly ride: Ride, readonly roam: Roam, private readonly imperial: boolean, files: () => MapFiles, private readonly toast: (big: string, small: string, secs?: number) => void) {
    this.net = roam.net; roam.head(roam.loop); this.map = new RoamMap(ride, roam, files); this.size.title = "Change the map view (M)"; this.back.title = "Turn around (U)"; this.mapBox = el("div", { className: "view" }, this.map.node, this.size); this.fill(); this.update();
  }
  zoom() { this.size.textContent = this.map.next(); }

  /** Set while the ride is paused or has not begun. */
  still = false;
  /** Turns the whole group round. Pressing again does nothing until the turn is done. */
  turnBack(spot?: number) {
    const { ride, roam } = this, p = ride.player; if (this.still || p.s < this.turned) return;
    const out = roam.leaving(p.s); if (out && (!roam.goal || roam.goal === out.portal)) roam.goal = roam.loop;   // turning back on the way to another place means staying here
    const at = roam.turnBack(p.s, p.v, ends(ride)[0], spot); this.turned = at + 10; this.toast("Turning around", `In ${distance(at - p.s, this.imperial)}`, 3); this.update();
  }
  private menu(on: boolean) { this.goals.hidden = !on; this.open.classList.toggle("up", on); }
  private get choices(): Goal[] { const { loops, portals } = this.roam.net; return [...loops, null, ...portals]; }
  private name(g: Goal) { return goalName(g, this.roam.net.loops.length === 1); }
  private fill() { this.goals.replaceChildren(...this.choices.map((g) => button(this.name(g), () => this.go(g)))); }
  /** Heads for somewhere else, turning round first when it is much nearer that way. */
  private go(g: Goal) {
    const { roam, ride } = this, p = ride.player, on = g === roam.loop && roam.station(p.s) !== null; roam.head(g); this.was = null; this.menu(false);
    // On the course already: whoever rides it backwards means to.
    const spot = this.still || on ? null : roam.behind(p.s, p.v, ends(ride)[0]); if (spot !== null) this.turnBack(spot); this.update();
  }

  /** An arrow key going down. True when it is about the turns, and not steering yet. */
  arrow(by: number, at: number) { if (this.turns.hidden || document.body.classList.contains("bare")) return false; this.press = { by, at }; return true; }
  /** An arrow key coming up: a short press moves the choice. */
  lift(by: number, at: number) { const q = this.press; if (!q || q.by !== by) return; this.press = null; if (at - q.at < HOLD && this.shown) this.take(shifted(this.shown, by)); }
  drop() { this.press = null; }
  /** True while a press could still turn out to be a tap. */
  get waiting() { return !!this.press && performance.now() - this.press.at < HOLD; }
  private take(k: number) {
    const { roam } = this, j = roam.next; if (!j || j !== this.shown || k === j.chosen) return;
    // Trying one turn after another starts from the same place each time.
    if (this.was?.j !== j) this.was = { j, goal: roam.goal }; roam.goal = goalAfter(this.was.goal, j, k, (o) => roam.net.leads(o.arm)); roam.choose(k); this.update();
  }

  update() {
    const { roam, ride } = this, p = ride.player, j = roam.next, on = offered(j, p.s, p.v);
    if (roam.net !== this.net) { this.net = roam.net; roam.head(roam.loop); this.was = null; this.menu(false); this.fill(); }
    const name = streetName(roam, p.s); if (this.street.textContent !== name) this.street.textContent = name;
    const goal = this.name(roam.goal); if (this.open.textContent !== goal) this.open.textContent = goal; this.choices.forEach((g, i) => this.goals.children[i].classList.toggle("on", roam.goal === g)); this.back.disabled = this.still || p.s < this.turned;
    if (on && j !== this.told && roam.reverses(j)) { this.told = j; this.toast("Turning around", "Just after the junction", 4); }
    this.turns.hidden = !on; if (!on) { this.shown = null; this.ways = null; this.press = null; return; }
    if (j !== this.shown) { this.shown = j; this.press = null; }
    if (j.options !== this.ways) { this.ways = j.options; this.list.replaceChildren(...j.options.map((o, k) => { const b = button("", () => this.take(k)), note = wayNote(o, roam.loop); b.append(icon(ICON[o.turn]), el("span", { className: "say" }, el("b", { textContent: wayName(o) }), ...(note ? [el("small", { textContent: note })] : []))); return b; })); }
    this.far.textContent = distance(j.s - p.s, this.imperial); this.turns.classList.toggle("calm", quiet(j)); [...this.list.children].forEach((b, k) => { b.classList.toggle("on", k === j.chosen); b.setAttribute("aria-pressed", `${k === j.chosen}`); b.classList.toggle("link", !!(j.options[k].to || j.options[k].other)); });
  }
}
