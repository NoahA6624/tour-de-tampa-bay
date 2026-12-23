import { ORDER_NAME, type Order, type Race } from "../sim/race";
import type { Message } from "../sim/radio";
import { Stopwatch, type Check, type Splits } from "../sim/timetrial";
import { kitById } from "../world/kits";
import { button, clock, el, gapText, ordinal } from "./dom";

/** Groups on the road, front to back, with gaps to the front. Nothing about places inside a group. Groups that threaten the team are flagged. */
export class GroupsPanel {
  readonly node = el("div", { className: "panel groups" });
  update(race: Race) {
    const all = race.groups, own = all.findIndex((g) => g.player), bunch = all.findIndex((g) => g.label === "P");
    // Room for eight rows: the front, the bunch and the player's group always stay.
    const keep = new Set([0, own, bunch]); for (let i = 0; i < all.length && keep.size < 8; i++) keep.add(i);
    this.node.replaceChildren(...all.filter((_, i) => keep.has(i)).map((g) => el("div", { className: g.player ? "me" : "" }, el("b", { textContent: g.label }), el("span", { textContent: g.units.length === 1 ? "1 rider" : `${g.units.length} riders` }, ...(race.overall && g.units.some((u) => u.r.id === race.overall!.leader) ? [el("i", { className: "yellow", title: "The overall leader is here" })] : []), ...(g.threat > 40 ? [el("i", { className: g.threat > 62 ? "risk high" : "risk", title: `Danger ${Math.round(g.threat)} of 100`, textContent: g.threat > 62 ? "danger" : "watch" })] : [])), el("span", { className: "num", textContent: g.behind >= 1 ? gapText(g.behind) : "" }))));
  }
}

const ORDERS = Object.keys(ORDER_NAME) as Order[];
/** What the player can ask of the team, on the number keys. */
export class OrdersPanel {
  readonly node: HTMLElement; private buttons: HTMLButtonElement[];
  constructor(private race: Race) { this.buttons = ORDERS.map((o, i) => button(`${i + 1}  ${ORDER_NAME[o]}`, () => this.give(i))); this.node = el("div", { className: "panel orders" }, ...this.buttons); this.mark(); }
  give(i: number) { const o = ORDERS[i]; if (o && !this.race.finished) { this.race.setOrder(o); this.mark(); } }
  mark() { this.buttons.forEach((b, i) => b.classList.toggle("on", ORDERS[i] === this.race.order)); }
}

const JERSEY = (base: string, accent: string) => `<svg viewBox="0 0 40 40"><path d="M13 5 4 10l3 9 5-2v19h16V17l5 2 3-9-9-5q-7 5-14 0z" fill="${base}"/><path d="M12 17h16v6H12z" fill="${accent}"/></svg>`;
const WAVES = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10.5"/><path d="M8 9v6M12 6.5v11M16 9v6" stroke-linecap="round"/></svg>`;
const QUOTE = `<svg viewBox="0 0 44 40"><path d="M8 0h12l-4 40H0zM32 0h12l-4 40H24z"/></svg>`;

/** Team radio, shown one message at a time. */
export class RadioPanel {
  readonly node = el("div", { className: "radio hide" }); private seen = 0; private until = 0;
  update(log: Message[], raceTime: number) {
    const now = performance.now() / 1000, hot = log.reduce((k, m, i) => (m.urgent ? i : k), -1); if (hot >= this.seen) this.seen = hot; else if (now < this.until) return;
    while (this.seen < log.length && raceTime - log[this.seen].at > 20) this.seen++;
    const m = log[this.seen]; if (!m) { this.node.classList.add("hide"); return; }
    this.seen++; this.until = now + 3 + m.text.length * 0.055; const kit = kitById(m.kit);
    this.node.replaceChildren(el("i", { className: "quote", innerHTML: QUOTE }), el("div", { className: "said" }, el("p", { textContent: m.text }), el("small", { textContent: `${m.from}, ${m.team}` })), el("div", { className: "tag" }, el("i", { innerHTML: WAVES }), "Team radio"), el("i", { className: "badge", innerHTML: JERSEY(kit.base, kit.accent) }));
    this.node.classList.remove("hide");
  }
}

/** The player's splits against the rest of the field and their own best ride. */
export class Timing {
  readonly watch: Stopwatch; readonly node = el("div", { className: "panel timing" }); private shown = -1;
  constructor(readonly checks: Check[], readonly field: Splits[], readonly best: number[] | null) { this.watch = new Stopwatch(checks); this.update(); }
  leader(i: number) { return this.field.reduce((a, b) => (b.times[i] < a.times[i] ? b : a)); }
  place(i: number) { return 1 + this.field.filter((f) => f.times[i] < this.watch.times[i]).length; }
  /** What to announce at check `i`. */
  call(i: number): [string, string] { const t = this.watch.times[i], l = this.leader(i), d = t - l.times[i]; return [clock(t, true), `${ordinal(this.place(i))} at ${this.checks[i].name}, ${d > 0 ? `${d.toFixed(1)} s behind ${l.name}` : `${(-d).toFixed(1)} s ahead of ${l.name}`}`]; }
  update() {
    const n = this.watch.times.length; if (n === this.shown) return; this.shown = n;
    this.node.replaceChildren(...this.checks.map((c, i) => {
      const l = this.leader(i), t = this.watch.times[i], done = t !== undefined, own = this.best?.[i];
      return el("div", { className: i === n ? "next" : "" }, el("b", { textContent: c.name }), el("span", { className: "num", textContent: clock(done ? t : l.times[i], true) }), el("span", { textContent: done ? `${ordinal(this.place(i))}, ${gapText(t - l.times[i], true)}` : l.name }), ...(own ? [el("small", { textContent: done ? `${gapText(t - own, true)} on your best` : `Your best ${clock(own, true)}` })] : []));
    }));
  }
}
