import type { Segment } from "./course";
import { danger, pickCover } from "./director";
import { climbing, engine, hilliness, minders, PLAN_NAME, reach, sprintScore, type Overall, type Plan, type Racer, type Role, type Team } from "./field";
import { HILLY } from "./goals";
import type { Tactics } from "./levels";
import { powerFor } from "./physics";
import { CLIMB_POINTS, FINISH_POINTS, SPRINT_POINTS, type Hunt, type Prize } from "./prizes";
import { gamma, normal, rng } from "./profiles";
import { Radio } from "./radio";
import type { Ride, RiderState } from "./ride";
import { look } from "./scouting";

type Mode = "bunch" | "attack" | "follow" | "sprint" | "done";
/** Orders the player can give to teammates. */
export type Order = "plan" | "chase" | "sit" | "attack" | "leadout";
export const ORDER_NAME: Record<Order, string> = { plan: "Stick to the plan", chase: "Bring them back", sit: "Nobody pull", attack: "Send someone up the road", leadout: "Line it out for me" };

/** One rider's racing head: what they are doing now and how hard they will work. */
export interface Unit extends Racer {
  mode: Mode; until: number; power: number; target: RiderState | null; side: number;
  /** Takes turns on the front, at `effort` times CP. */
  worker: boolean; effort: number; turn: number; restUntil: number;
  /** Fidgeting up and down the bunch. */
  drift: number; cracked: boolean; /** Dropped with energy left, and riding to get back on. */ chasing: boolean; /** Emptied the tank since losing the bunch. */ blown: boolean; /** Left the bunch on purpose. */ away: boolean; /** Metres to the next rider in the formation behind. */ tailGap: number; /** Whoever has just finished a pull and is still in front of this rider. */ over: RiderState | null; sprintAt: number; sprintEnd: number; finish: number | null; /** Laps behind the winner, and how far they had ridden when it ended. */ down: number; covered: number; ahead: RiderState | null; lead: RiderState | null; gap: number; slot: number; col: number; delay: number;
}
export interface Group { label: string; units: Unit[]; head: number; tail: number; /** Seconds behind the first rider on the road. */ behind: number; player: boolean; /** Danger to the player's team, 0 to 100, for groups ahead of the bunch. */ threat: number }
interface Line { at: number; segment: Segment | null; lap: number; taken: Unit[] }
export interface Award { segment: Segment; lap: number; riders: Unit[] }
export interface Standing { place: number; unit: Unit; team: string; time: number; down: number; bonus: number; points: number; climb: number }

const FINISH_BONUS = [10, 6, 4];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * Mass-start race. Each group rides as a loose formation: workers rotate on the front and everyone else holds a wheel.
 * Attacks, chases and sprints are choices made by riders and teams, a second or so apart. Speed always comes from the
 * same physics as the player's.
 */
export class Race {
  readonly units: Unit[]; groups: Group[] = []; readonly radio: Radio; readonly awards: Award[] = []; readonly me: Unit;
  /** Distance of the race. In a criterium it is an estimate until the lap cards come out. */
  total: number;
  /** Lap count is settled, so the laps can be counted down. */
  counting = true;
  /** Where the next bonus sprint of a criterium is, once the bell has rung for it. */
  bell = 0;
  order: Order = "plan"; time = 0;
  /** Counts for tests: attacks made, and the longest lead a group has held. */
  readonly tally = { attacks: 0, caught: 0, bestGap: 0 };
  private R: () => number; private lines: Line[] = []; private passed: Float64Array; private lead = 0; private nextGroup = 0; private nextRider = 0; private nextTeam = 0;
  private think: number[]; private commit: number[]; private patience = 1;
  /** Races go through lively and quiet spells. Attacks come at random moments, and the rate behind them changes, so counts vary more than chance alone would make them. */
  private mood = 1; private moodUntil = -1; private lastCatch = -99; private hadBreak = false; private frontSince = 0; private strain = 0.8;
  /** Effort of the chase, corrected every couple of seconds from how fast the gap is really closing. */
  /** A break gets more room on a hilly course, where the bunch knows the climbs will bring it back. */ private readonly terrain: number;
  private chase = 1; /** How well the teams work together against this break. Some days nobody will commit. */ private unity = 1; private gaps: number[] = []; private reactUntil = 0; private width = 4; /** Moves and followers grow with the field, but slower than it does. */ private readonly scale: number; private typicalPeak: number; private widthSince = 0;

  constructor(readonly ride: Ride, readonly teams: Team[], readonly tactics: Tactics, laps: number, readonly role: Role, seed: number, segments: boolean, /** Race for this long instead of a set number of laps. */ readonly minutes = 0, /** Standings, when this is a stage of a longer race. */ readonly overall: Overall | null = null) {
    this.R = rng(seed ^ 0x5bd1); this.terrain = hilliness(ride.course) > HILLY ? 1.6 : 1; this.scale = Math.sqrt(teams.reduce((a, t) => a + t.riders.length, 0) / 40); const L = ride.course.length; if (minutes) { laps = Math.max(6, Math.round((minutes * 60 * 11.5) / L)); this.counting = false; } this.total = laps * L; this.passed = new Float64Array(Math.ceil((minutes ? minutes * 60 * 18 + 8 * L : this.total) / 10) + 2).fill(-1);
    this.units = teams.flatMap((t) => t.riders).map((q) => ({ ...q, mode: "bunch", until: 0, power: 0, target: null, side: 1, worker: false, effort: 0.75, turn: 0, restUntil: 0, drift: normal(this.R) * 3, cracked: false, chasing: false, blown: false, away: false, tailGap: 0, over: null, sprintAt: tactics.sprintFrom[0] + this.R() * (tactics.sprintFrom[1] - tactics.sprintFrom[0]), sprintEnd: 0, finish: null, down: 0, covered: 0, ahead: null, lead: null, gap: 0, slot: 0, col: 0, delay: 0 }));
    this.typicalPeak = this.units.reduce((a, u) => a + u.energy.peak, 0) / this.units.length; this.me = this.units.find((u) => u.r === ride.player)!; this.think = teams.map(() => this.R() * 8); this.commit = teams.map(() => 0);
    for (let lap = 0; lap < laps; lap++) if (segments && !minutes) for (const segment of ride.course.d.segments) this.lines.push({ at: lap * L + segment.atKm * 1000, segment, lap: lap + 1, taken: [] });
    this.lines.push({ at: this.total, segment: null, lap: laps, taken: [] });
    // Start grid, four across. The player lines up in the second row.
    const grid = this.units.filter((u) => u !== this.me).sort(() => this.R() - 0.5); grid.splice(5, 0, this.me); grid.forEach((u, i) => { u.r.s = 32 - Math.floor(i / 4) * 2.4 - 30; u.r.lateral = u.r.lateralGoal = ((i % 4) - 1.5) * 1.3; });
    for (const u of this.units) if (u.r !== ride.player) ride.riders.push(u.r); ride.place(); ride.driver = this; this.radio = new Radio(role, teams[0], this.R, this.units.length); this.regroup();
  }
  /** Metres the player still has to ride. A lapped rider stops with everybody else, so those laps do not count. */
  get left() { return this.total - this.ride.player.s - this.lapsDown * this.ride.course.length; }
  get lapsDown() { return this.minutes ? Math.max(0, Math.floor((this.lead - this.ride.player.s) / this.ride.course.length)) : 0; }
  /** As the lap cards at the line show it. */
  get lapsToGo() { const n = Math.max(0, Math.ceil(this.left / this.ride.course.length - 1e-6)); return this.minutes && this.counting ? Math.max(this.finished ? 0 : 1, Math.min(this.card, n)) : n; }
  /** Lowest lap card shown so far. It never goes back up, even for a player who rides just about a lap behind the leader. */
  private card = 5;
  get finished() { return this.me.finish !== null; }
  /** Riders sharing the work at the front. A small field cannot spare as many, and a big one needs no more. */
  private crew(n: number) { return Math.max(2, Math.round(n * Math.min(1, this.scale))); }
  private team(u: Unit) { return this.teams[u.team]; }
  private group(u: Unit) { return this.groups.find((g) => g.units.includes(u)); }
  get bunch() { return this.groups.find((g) => g.label === "P")!; }

  /** Called before each physics step. */
  drive(dt: number) {
    this.time += dt; const t = this.time;
    if (t >= this.nextGroup) { this.nextGroup = t + 0.5; this.regroup(); }
    if (t >= this.nextTeam) { this.nextTeam = t + 2; for (const g of this.groups) this.jobs(g); }
    if (t >= this.nextRider) { this.nextRider = t + 1; this.moves(); this.talk(); }
    for (const u of this.units) { if (u !== this.me) this.control(u, dt); u.energy.step(u.r.power, dt); u.r.fatigue = u.energy.fatigue; }
  }
  /** Called after each physics step with the distances before it. */
  after(before: Float64Array, dt: number) {
    const L = this.ride.course.length, was = this.lead;
    this.units.forEach((u) => {
      const a = before[u.r.id], b = u.r.s; if (b > this.lead) { for (let k = Math.ceil(this.lead / 10); k * 10 <= b && k < this.passed.length; k++) this.passed[k] = this.time - dt * ((b - k * 10) / Math.max(b - a, 1e-6)) + dt; this.lead = b; }
      for (const l of this.lines) if (a < l.at && b >= l.at) this.cross(u, l, this.time - (dt * (b - l.at)) / Math.max(b - a, 1e-6));
      // Once the winner is home, lapped riders stop the next time they reach the line.
      if (this.minutes && this.won && u.finish === null && Math.floor(b / L) > Math.floor(a / L)) { const at = Math.floor(b / L) * L; this.home(u, this.time - (dt * (b - at)) / Math.max(b - a, 1e-6), at); }
    });
    if (this.minutes && this.counting) this.card = this.lapsToGo;
    if (this.minutes && !this.won) { if (Math.floor(this.lead / L) > Math.floor(was / L)) this.lapCards(Math.floor(this.lead / L)); this.officials(); }
  }
  private won = false; private lapAt: number[] = [0]; private lastSprint = 0; private warned = 0;
  private home(u: Unit, when: number, at: number) { u.finish = when; u.mode = "done"; u.covered = at; u.down = Math.max(0, Math.round((this.total - at) / this.ride.course.length)); }
  /** The leader starts another lap: work out how many are left, and whether the next one ends in a bonus sprint. */
  private lapCards(n: number) {
    const L = this.ride.course.length; this.lapAt[n] = this.time; const k = Math.min(6, n), each = (this.time - (this.lapAt[n - k] ?? 0)) / k;
    if (!this.counting) { const left = Math.max(5, Math.round((this.minutes * 60 - this.time) / each)); this.total = (n + left) * L; this.lines.find((l) => !l.segment)!.at = this.total; if (left === 5) this.counting = true; }
    const next = n + 1, segment = this.ride.course.d.segments.find((s) => s.type === "sprint");
    // About every eight minutes, never in the opening laps or the last three.
    if (segment && next > 2 && (next - this.lastSprint) * each > 450 && this.total / L - next >= 3) { this.lastSprint = next; this.bell = next * L; this.lines.push({ at: this.bell, segment, lap: next, taken: [] }); }
  }
  /** Riders about to be lapped are taken off the course, except the player. */
  private officials() {
    const L = this.ride.course.length, me = this.me.r;
    for (const u of this.units) if (u !== this.me && u.finish === null && !this.bunch?.units.includes(u)) { const behind = this.lead - u.r.s; if (behind < L * 0.8 || (behind < L - 60 && Math.abs(this.ride.course.delta(me.s, u.r.s)) < 130)) continue; this.home(u, this.time, u.r.s); u.down = Math.max(1, Math.ceil((this.total - u.r.s) / L)); u.r.gone = true; }
    const down = this.lapsDown; if (down > this.warned) this.radio.lapped(); this.warned = down;
  }
  private cross(u: Unit, l: Line, when: number) {
    l.taken.push(u); if (u.mode === "sprint" && l.segment) { u.mode = "bunch"; u.restUntil = this.time + 60; }
    if (!l.segment) { if (u.finish === null) this.home(u, when, l.at); this.won = true; return; }
    if (l.taken.length === 3) { const award = { segment: l.segment, lap: l.lap, riders: [...l.taken] }; this.awards.push(award); this.radio.award(award, this.me, this.teams[0].hunt ?? null, this.standsFor(award.segment)); }
  }

  private gapAt(s: number) { const k = clamp(Math.floor(s / 10), 0, this.passed.length - 1), v = this.passed[k]; return v < 0 ? 0 : Math.max(0, this.time - v); }

  /** Work out who is with whom, name the groups the way race radio does, and give everybody a wheel to follow. */
  private regroup() {
    const on = this.units.filter((u) => u.finish === null).sort((a, b) => b.r.s - a.r.s), sets: Unit[][] = [];
    for (const u of on) { const last = sets.at(-1)?.at(-1); if (last && last.r.s - u.r.s < Math.max(14, 1.6 * u.r.v)) sets.at(-1)!.push(u); else sets.push([u]); }
    let p = 0; sets.forEach((s, i) => { if (s.length > sets[p].length) p = i; });
    this.groups = sets.map((units, i) => ({ label: i === p ? "P" : i < p ? `E${i + 1}` : `A${i - p}`, units, head: units[0].r.s, tail: units.at(-1)!.r.s, behind: i ? this.gapAt(units[0].r.s) : 0, player: units.includes(this.me), threat: 0 }));
    const P = this.groups[p]; if (P) for (const g of this.groups.slice(0, p)) g.threat = g.units.some((u) => u.team === 0) ? 0 : this.threat(g.units, P.behind - g.behind, this.total - g.head);
    for (const u of this.groups[p]?.units ?? []) if (u.mode === "bunch") { u.away = false; if (this.minds(u)) u.worker = false; }
    for (const g of this.groups) { g.units.forEach((u, i) => { u.r.depth = clamp((i - 4) / 26, 0, 1) ** 1.6; }); this.formation(g); }
  }
  private average = 0;
  /** The other riders as our director judges them: strength against the average, how tired they look against how tired they are, and who their team rides for. */
  private readonly judged = new Map<number, { strength: number; off: number; leads: boolean }>();
  private judge() {
    this.average = this.units.reduce((a, u) => a + u.energy.cp0, 0) / this.units.length;
    const seen = look(this.teams, 0), all = seen.flatMap((t) => t.riders), mean = all.reduce((a, q) => a + engine(q), 0) / all.length, best = hilliness(this.ride.course) > HILLY ? climbing : sprintScore, own = this.teams[0].scout;
    for (const t of seen) { const top = [...t.riders].sort((a, b) => best(b) - best(a))[0]; for (const q of t.riders) this.judged.set(q.r.id, { strength: engine(q) / mean, off: own ? normal(rng(own.seed + q.r.id * 31)) * 0.2 * (1 - own.eye) : 0, leads: own ? q === top : t.leader.r === q.r }); }
  }
  /** Danger of a set of riders, seen from the player's team. */
  private threat(units: Unit[], gap: number, left: number) {
    if (!this.judged.size) this.judge(); const mean = (f: (u: Unit) => number) => units.reduce((a, u) => a + f(u), 0) / units.length, of = (u: Unit) => this.judged.get(u.r.id)!;
    return danger({ size: units.length, strength: mean((u) => of(u).strength), reserve: mean((u) => Math.max(0, Math.min(1, u.energy.left + of(u).off))), gap, left, leaders: units.filter((u) => of(u).leads).length, overall: this.overall ? this.margin(units, this.teams[0]) ?? 1e9 : undefined });
  }
  /** The team's best-placed rider in a stage race, who is spared the work. */
  private saved(u: Unit) { return this.team(u).guard?.r === u.r; }
  /** The helper who stays with the rider for the overall while the rest of the team rides for the sprint. */
  private minds(u: Unit) { return minders(this.team(u)).some((q) => q.r === u.r); }
  /** Set in a stage race, where teams have goals and points carry over. */
  private get staged() { return this.teams.some((t) => t.goal); }
  /** This rider's jersey to race for today, if they have one. */
  private hunts(u: Unit): Hunt | null { const h = this.team(u).hunt; return h && h.rider.r === u.r ? h : null; }
  private readonly kind = (p: Prize) => (p === "points" ? "sprint" : "kom");
  /** Points for this jersey are still to come on the road. The later sprints of a criterium are not on the list yet. */
  private toCome(u: Unit, p: Prize) { return (p === "points" && !!this.minutes && this.time < this.minutes * 60 - 420) || this.lines.some((l) => l.segment?.type === this.kind(p) && l.at > u.r.s); }
  /** After a line: how our rider stands for the jersey, counting today. Above zero is a lead. */
  private standsFor(s: Segment): number | null {
    const h = this.teams[0].hunt; if (!h || this.kind(h.prize) !== s.type) return null; const pts = h.prize === "points" ? SPRINT_POINTS : CLIMB_POINTS;
    const sum = new Map(this.units.map((u) => [u.r.id, this.overall?.[h.prize]?.get(u.r.id) ?? 0])); for (const l of this.lines) if (l.segment?.type === s.type) l.taken.forEach((u, i) => sum.set(u.r.id, sum.get(u.r.id)! + (pts[i] ?? 0)));
    return sum.get(h.rider.r.id)! - Math.max(...[...sum].filter(([id]) => id !== h.rider.r.id).map(([, n]) => n));
  }
  /** Whether our rider for a jersey is with the player, up the road or behind. */
  private whereIs(h: Hunt | null | undefined, mine: Group) { const at = h ? this.groups.findIndex((g) => g.units.some((u) => u.r === h.rider.r)) : -1, own = this.groups.indexOf(mine); return at < 0 || at > own ? "behind" : at === own ? "here" : "ahead"; }
  /** Who has already made up their mind about a line. */
  private asked = new Set<string>();
  /** Stage races: sprints and climbs on the way are for riders after a jersey, or after seconds. The rest mostly save their legs. */
  private contest() {
    const T = this.tactics;
    for (const q of this.groups.slice(0, 4)) {
      const line = this.lines.find((l) => l.segment && l.at > q.head); if (!line || line.at - q.head > 420) continue; const sprint = line.segment!.type === "sprint"; if (line.taken.length >= (sprint ? 5 : 3)) continue;
      this.teams.forEach((team, k) => {
        const mine = q.units.filter((u) => u.team === k), h = team.hunt && this.kind(team.hunt.prize) === line.segment!.type ? mine.find((u) => u.r === team.hunt!.rider.r) : undefined, start = (u: Unit) => { u.mode = "sprint"; u.worker = false; u.sprintEnd = line.at; u.side = this.R() < 0.5 ? -1 : 1; };
        // The team's own rider for the jersey goes from where a sprint can be held, and teammates leave it to them.
        if (h) { if (h !== this.me && (h.mode === "bunch" || h.mode === "attack" || h.mode === "follow") && h.energy.left > 0.3 && line.at - h.r.s < (sprint ? h.sprintAt + 60 : 420)) start(h); return; }
        const key = `${line.at}:${k}`; if (this.asked.has(key)) return; const tight = (u: Unit) => sprint && !!line.segment!.bonusSeconds && this.saved(u) && this.placed(u) < 12;
        const c = mine.filter((u) => u !== this.me && u.mode === "bunch" && u.energy.left > 0.6 && (!this.saved(u) || tight(u))).sort((a, b) => +tight(b) - +tight(a) || (sprint ? b.energy.peak - a.energy.peak : b.energy.cp / b.r.massKg - a.energy.cp / a.r.massKg))[0]; if (!c) return; this.asked.add(key);
        // Points taken off a rival help our own rider too, even when they are not here.
        if (this.R() < (tight(c) ? 0.85 : team.hunt && this.kind(team.hunt.prize) === line.segment!.type ? 0.5 : 0.1 + 0.35 * T.temperature)) start(c);
      });
    }
    // A climb is won before the last few hundred metres: riders after polka dots try to reach the top alone.
    const g = this.bunch, front = this.groups[0], top = this.lines.find((l) => l.segment && l.at > g.head); if (!top || top.segment!.type !== "kom" || top.at - g.head > 1500 || top.at - g.head < 450 || (front !== g && front.units.length > 2)) return;
    for (const u of g.units) { const h = this.hunts(u), key = `${top.at}:go:${u.r.id}`; if (u === this.me || h?.prize !== "climb" || u.mode !== "bunch" || u.energy.left < 0.6 || this.asked.has(key)) continue; if (this.R() < 0.06) { this.asked.add(key); this.launch(u); return; } }
  }
  /** Rides for the rider in yellow. Never true in a one-day race. */
  private holds(team: Team) { return !!this.overall && !team.free && team.guard?.r.id === this.overall.leader; }
  private placed(u: { r: RiderState }) { return this.overall?.gaps.get(u.r.id) ?? 1e9; }
  /** Seconds the best-placed of these riders has to gain on this team's own best before passing them, or null when that is no concern. */
  private margin(units: Unit[], team: Team) {
    if (!this.overall || !team.guard || team.free) return null; const own = this.placed(team.guard);   // no guard: the team is not riding for the overall
    const m = Math.min(...units.filter((u) => this.team(u) !== team).map((u) => this.placed(u) - own).filter((d) => d >= 0)); return Number.isFinite(m) ? m : null;
  }
  /** The gap to the front a team will put up with, judging every group ahead by its own lead: in a stage race a harmless break gets more, one that threatens its place gets less. */
  private room(k: number, ahead: Group[], allowed: number) { return Math.min(...ahead.map((g) => g.behind + this.roomFor(k, g.units, allowed))); }
  private roomFor(k: number, ahead: Unit[], allowed: number) {
    const m = this.margin(ahead, this.teams[k]), yellow = this.holds(this.teams[k]); if (m === null) return yellow ? 1e6 : allowed;   // only teammates: no reason to chase
    if (yellow) return clamp(m * 0.75, 4, this.teams[k].leader === this.teams[k].guard ? allowed * 4 : allowed * 1.5);   // with minutes in hand, nobody up the road worries the leader
    return m < allowed ? Math.max(4, (m + allowed) / 2) : this.teams[k].goal?.aim !== "stages" && m > allowed * 4 ? allowed * 1.5 : allowed;
  }
  private push(u: Unit, finale: boolean) {
    if (u.cracked) return -16; if (u.chasing) return u.restUntil > this.time ? 2 : 20 + 12 * u.energy.left; if (u.worker) return u.restUntil > this.time ? 2 : u.turn ? 26 : 20;
    const T = this.tactics, team = this.team(u), leader = team.leader.r === u.r, fast = (leader && team.plan === "sprint") || this.saved(u);
    // A sprint team keeps its sprinter near the front all day and moves up for good about 12 km out.
    if (fast) return u.drift * 0.4 + (4 + 4 * T.order) + (this.total - u.r.s < 12000 ? 10 * T.order : 0);
    return u.drift * (0.4 + 0.4 * T.temperature) + (leader ? 4 : 0) + (finale ? clamp((u.energy.peak / this.typicalPeak - 1) * 45, -5, 11) * (0.35 + 0.65 * T.order) : 0) + (finale ? 3 * (1 - T.order) * (u.side > 0 ? 1 : 0) : 0);
  }
  private formation(g: Group) {
    const finale = this.total - g.head < 5000, line = g.units.filter((u) => u.mode === "bunch" && u !== this.me).map((u) => ({ u, k: u.r.s + this.push(u, finale) })).sort((a, b) => b.k - a.k).map((q) => q.u); if (!line.length) return;
    const first = line[0]; if (first.worker && !first.turn) first.turn = this.time;
    for (const u of line) if (u !== first) u.turn = 0;
    if (g.label === "P") this.strain += ((first.worker ? first.effort : 0.76) - this.strain) * (first.worker ? 0.08 : 0.03);
    const strain = this.strain, single = clamp(line.filter((u) => u.worker && u.restUntil <= this.time).length, 1, 6), want = strain < 1.08 ? 4 : strain < 1.28 ? 3 : strain < 1.42 || this.minutes ? 2 : 1;
    // The bunch strings out quickly and only bunches up again after the pace has been off for a while.
    if (g.label === "P") { if (want === this.width) this.widthSince = this.time; else if (this.time - this.widthSince > (want > this.width ? 20 : 6)) { this.width += Math.sign(want - this.width); this.widthSince = this.time; } }
    const wide = line.length < 7 ? 1 : g.label === "P" ? this.width : 2;
    const near = line.filter((u) => u.r.s < first.r.s - 0.5).map((u) => u.r.s).sort((a, b) => b - a), nth = Math.min(3, near.length); first.tailGap = nth ? Math.max(0, first.r.s - near[nth - 1] - nth * 2.4) : 0;
    for (const u of line) { u.lead = first.r; u.over = null; } const over = line.reduce((a, b) => (b.r.s > a.r.s ? b : a)); if (over !== first && over.r.s - first.r.s < 25) first.over = over.r;
    line.forEach((u, i) => { u.slot = i; if (i < single || wide === 1) { u.ahead = i ? line[i - 1].r : null; u.gap = 2.3; u.col = 0; } else { const q = i - single, row = Math.floor(q / wide), col = q % wide; u.ahead = (row ? line[i - wide] : line[single - 1]).r; u.gap = 2.5; u.col = (col - (wide - 1) / 2) * 0.95 + (row % 2 ? 0.14 : -0.14); } });
  }

  private hold(u: Unit, v: number) { const r = u.r, p = r.pose, e = this.ride.env, along = e.windX * p.tx + e.windZ * p.tz, across = -e.windX * p.tz + e.windZ * p.tx; return powerFor(Math.max(3, v), r.grade, r.cda, r.massKg + r.bike.massKg, e.rho, r.draft, along, across); }
  private control(u: Unit, dt: number) {
    const r = u.r, e = u.energy, t = this.time, cp = e.cp, slope = clamp(1 + r.grade * 5, 0.35, 1.25); let want: number, quick = 2.5; r.cap = Infinity;
    // Empty riders lose their place at the front, but in the shelter of the bunch they come round in a minute or two.
    if (e.left < 0.03) u.cracked = true; else if (e.left > 0.2) u.cracked = false;
    const limp = cp * (0.98 + 6 * e.left);                  // a short surge to stay on a wheel is still there, a long one is not
    const wheel = (o: RiderState, space: number, stiff: number) => { const gap = o.s - r.s - space; if (gap < -0.9) r.cap = Math.max(2, o.v + clamp((gap + 0.9) * 0.5, -0.8, 0) + 0.25);   // drift back past the wheel, never brake in front of the bunch
      const v = u.mode === "bunch" && u.lead && Math.abs(gap) < 4 ? o.v + (u.lead.v - o.v) * 0.4 * (1 - 0.6 * (r.depth ?? 0)) : o.v;   // riders far back see the pace change later
      return this.hold(u, v) + (clamp(gap, -4, 10) * 0.05 * stiff + (v - r.v) * 0.55) * (r.massKg + r.bike.massKg) * Math.max(4, r.v); };
    const line = r.pose.line * 0.8;
    if (u.mode === "done") { want = cp * 0.35; r.lateralGoal = line + u.col; }
    else if (u.mode === "sprint") { want = e.max; quick = 5; r.lateralGoal = line * 0.3 + u.side * (1 + Math.abs(u.drift) * 0.35); if (u.sprintEnd && r.s > u.sprintEnd) u.mode = "bunch"; }
    else if (u.mode === "attack") { want = Math.min(e.max, u.power * slope); quick = 4; r.lateralGoal = line + u.side * 1.9; if (t > u.until || e.left < 0.28) this.settle(u); }
    else if (u.mode === "follow") { const o = u.target!, near = o.s - r.s < 3.4; want = t < u.delay ? r.power : Math.min(e.max, wheel(o, 2.2, 1.5)); quick = 4; r.lateralGoal = o.lateral; if (t > u.until || e.left < 0.22 || (near && this.units.find((q) => q.r === o)!.mode !== "attack")) this.settle(u); }
    else if (!u.ahead) {                                   // on the front
      want = (u.worker ? u.effort : this.bunch?.units.includes(u) ? clamp(this.strain - 0.04, this.total - r.s < 6000 ? 0.83 + 0.23 * this.tactics.order : 0.72, 1.2) : 0.8) * cp * slope; r.lateralGoal = line;
      // Changing turns must not cost speed: the next rider comes through a little faster than the one who swings off.
      if (u.over && u.over.s > r.s + 0.3) want = Math.max(want, Math.min(cp * 1.7, this.hold(u, u.over.v + 0.5) + (u.over.v + 0.5 - r.v) * 0.8 * (r.massKg + r.bike.massKg) * Math.max(4, r.v)));
      // Pulling is not attacking: ease when the wheel behind lets go.
      const slack = this.minutes ? 12 : 4; if (u.tailGap > slack && !u.chasing) want *= clamp(1 - (u.tailGap - slack) / 16, 0.55, 1);   // corners always stretch the line in a criterium
      const me = this.me.r, d = me.s - r.s;
      // Nobody gets a free gap by just riding a bit harder: the front rider takes the wheel. It takes a real attack to get clear.
      if (this.me.finish === null && d > 0.8 && d < 45 && !(this.order !== "plan" && u.team === 0)) { const sit = wheel(me, 2.3, 1); if (sit > want * 0.85) want = Math.min(sit, Math.max(want, cp * (d > 6 ? 1.3 : 1.15))); else { r.cap = Infinity; if (d < 6) r.lateralGoal = me.lateral + (me.lateral > 0 ? -1.2 : 1.2); } }
      if (u.worker && t - u.turn > (u.effort > 1.1 ? 14 : 28) + (u.r.id % 5) * 3) { u.restUntil = t + 25; u.turn = 0; }
    } else {
      want = wheel(u.ahead, u.gap, 1); const p = r.pose, w = this.ride.env, across = -w.windX * p.tz + w.windZ * p.tx, shift = clamp((u.gap * across) / Math.max(4, r.v), -0.5, 0.5); r.lateralGoal = u.col ? line + u.col + shift : u.ahead.lateral + shift + (u.ahead.s < r.s ? 1.1 : 0);
      // Nobody burns a match to close every small gap, unless the race is being decided.
      const cap = u.blown ? cp * 0.88 * Math.max(1, slope) :   /* let them go, and recover */ u.cracked ? limp : cp * (this.total - r.s < 6000 ? 2.4 : this.minutes && e.left > 0.2 ? 3 :   /* short, hard and sheltered: how you leave every corner */ e.left > 0.35 && u.ahead.s - r.s > 5 && u.ahead.s - r.s < 40 ? 2.1 : 1.7); want = Math.min(want, cap);
    }
    if (r.braking) want = 0;                                // nobody pedals through a corner
    r.power += (clamp(want, 0, u.cracked ? limp : e.max) - r.power) * Math.min(1, dt * quick); r.cadence = r.power < 5 ? 0 : (u.mode === "sprint" ? 112 : 88 + (r.id % 7)) - clamp(r.grade * 200, 0, 14);
  }
  /** End of an attack or a chase after one: carry on together if it worked, drop back in if not. */
  private settle(u: Unit) { u.mode = "bunch"; u.target = null; u.turn = 0; const g = this.group(u); if (g && g.label.startsWith("E")) { u.worker = true; u.away = true; u.effort = 1; } else { u.worker = false; u.drift = -4; } }

  /** Which riders in this group pull, and how hard. */
  private jobs(g: Group) {
    const T = this.tactics, t = this.time, i = this.groups.indexOf(g), rest = this.total - g.head, us = g.units.filter((u) => u !== this.me && u.mode === "bunch"), kind = g.label[0]; if (!us.length) return;
    for (const u of us) { u.chasing = u.blown = false; u.drift = clamp(u.drift * 0.985 + normal(this.R) * 0.4, -7, 7); }
    if (kind === "E") {
      const behind = this.groups[i + 1], margin = behind ? this.gapAt(behind.head) - this.gapAt(g.tail) : 99, n = us.length + (g.player ? 1 : 0), secs = rest / 12;
      for (const u of us) {
        if (us.filter((q) => q.away).length < us.length * 0.34 && !g.player) { u.worker = true; u.effort = 0.62; continue; }                     // drifted off the front by accident
        const e = u.energy, mate = this.team(u).leader, sit = this.team(u).plan === "sprint" && mate.r !== u.r && this.bunch.units.some((q) => q.r === mate.r) && T.order > 0.6 && n > 2 && u.r.id % 3 === 0;
        u.worker = !sit && e.left > 0.12; const spare = Math.max(0, e.balance - 0.25 * e.wPrime) / (secs * e.cp);
        u.effort = clamp((n === 1 ? 0.83 : 0.85 + 0.023 * Math.min(n, 9) /* shorter pulls and longer rests */) - 0.05 * (1 - T.order) + (rest < 6000 ? Math.min(0.1, spare * Math.min(n, 4)) : 0) - (e.left < 0.3 ? 0.08 : 0), 0.7, 1.35);
        // Too many passengers: very big groups never work together well.
        if (n > 10) { u.worker &&= u.r.id % 3 > 0; u.effort -= 0.007 * Math.min(12, n - 10); }
        // Caught in sight and empty: most riders know it is over.
        if (margin < 4 && e.left < 0.25) { u.worker = n > 1 && this.R() > 0.5; u.effort = 0.75; }
      }
      return;
    }
    if (kind === "A") { const near = g.behind - this.groups[i - 1].behind < 50 && rest > 800; 
      // Nobody accepts being dropped with something left: whoever still has a reserve spends it getting back on. Empty riders sit up, and need half their reserve back before they try again.
      for (const u of us) { const e = u.energy; if (u.cracked) u.blown = true; else if (e.left > 0.5) u.blown = false; u.chasing = near && !u.cracked && !u.blown; u.worker = u.chasing || e.left > 0.2; u.effort = u.chasing ? clamp(1 + e.balance / (e.cp * 50), 1.04, 1.6) : 0.82; } return; }

    // The bunch.
    const away = this.groups[0] !== g ? this.groups[0] : null, gap = away ? g.behind : 0, big = away ? away.units.length / this.units.length : 0;
    // On short laps a break has to stay close: half a lap and it is out of sight, a whole one and it has lapped the field.
    const allowed = Math.min(Math.max(4, (T.leash * this.terrain * (rest - 3000)) / 10000), this.minutes ? 28 : Infinity) * this.patience * (big > 0.25 ? 0.4 : 1), finale = rest < 5000; for (const u of us) { u.worker = false; u.effort = 0.76; }
    this.gaps.push(gap); if (this.gaps.length > 16) this.gaps.shift(); const closing = away && this.gaps[0] > 0 ? (this.gaps[0] - gap) / (2 * this.gaps.length) : 0, ahead = this.groups[i - 1], reacting = t < this.reactUntil && (!ahead || gap - ahead.behind < 20);
    /** The rider in yellow is not with the bunch: dropped, up the road, or out of the race. */
    const at = this.overall ? this.groups.find((q) => q.units.some((u) => u.r.id === this.overall!.leader)) : g, lost = !at || Math.abs(at.behind - g.behind) > 8;
    const upRoad = this.groups.slice(0, i);
    /** Yellow is riding away from this team. Everybody works then, near the end even the leader. */
    const slipping = (k: number) => !!away && this.holds(this.teams[k]) && !lost && gap > this.room(k, upRoad.filter((q) => q !== at), allowed);
    const pickers = (team: number, n: number, keep = away ? 0.18 : 0.35) => us.filter((u) => u.team === team && !this.minds(u) && ((!this.saved(u) && this.team(u).leader.r !== u.r) || (this.saved(u) && slipping(team) && rest < 12000)) && u.energy.left > keep && !u.cracked).sort((a, b) => b.energy.cp - a.energy.cp).slice(0, n);
    let chasing = 0; const blockers = new Set<number>();
    // Never chase a teammate, unless a big group has gone with only one of ours in it and not the one we ride for.
    for (const q of this.groups.slice(0, Math.min(i, 2))) this.teams.forEach((team, k) => { const there = q.units.filter((u) => u.team === k && (u.away || u === this.me)); if (there.length && (q.units.length < 8 || there.length > 1 || there.some((u) => u.r === team.leader.r || u === this.me)) && !slipping(k)) blockers.add(k); });
    // With only a few teams everybody can have a rider in the move, and then nobody would ever ride. The team with the slowest finisher up there has the least to lose.
    if (gap > allowed && this.teams.length < 5 && blockers.size === this.teams.length) {
      const kick = (k: number) => Math.max(...this.groups.slice(0, i).flatMap((q) => q.units).filter((u) => u.team === k).map((u) => (u === this.me ? Infinity : u.energy.peak))); blockers.delete([...blockers].sort((a, b) => kick(a) - kick(b))[0]);
    }
    // Nor pull for a leader in yellow who is not here.
    if (lost) this.teams.forEach((team, k) => { if (this.holds(team)) blockers.add(k); });
    this.teams.forEach((team, k) => {
      const ours = k === 0 && this.order !== "plan"; if (blockers.has(k) && !ours) { this.commit[k] = 0; return; }        // never chase a teammate
      if (t > this.think[k]) {
        this.think[k] = t + 8 + this.R() * 12; const room = away ? this.room(k, upRoad, allowed) : allowed, care = Math.min(1, { sprint: 1, climb: 0.8, late: 0.55, break: 0.65, save: 0.35 }[team.plan] + (room < allowed ? 0.4 : 0)), late = (gap - room) / Math.max(12, room), noise = normal(this.R) * T.temperature * 0.8;
        // A tidy team waits for the right moment; an impulsive one chases because somebody moved.
        const want = away ? late * 2 + (care - 0.6) + noise > 0 && this.R() < care * (0.62 + 0.38 * T.order) * (1 - 0.6 * (blockers.size / this.teams.length) ** 2 /* why ride for teams that are sitting on? */) + (gap < 12 ? 0.25 * T.temperature : 0) : false; const must = slipping(k), on = this.commit[k] > 0 && team.plan !== "save" && !!away && gap > Math.max(6, room * 0.4) && this.R() > 0.3 * T.temperature;
        // Whoever holds yellow has to answer. A team that has started chasing carries on until the job is nearly done, though impulsive ones lose heart.
        this.commit[k] = must ? 1 : want || on ? clamp(0.5 + late, 0.35, 1) : 0;
      }
      let c = this.commit[k]; if (k === 0 && this.order === "chase") c = 1; if (k === 0 && (this.order === "sit" || this.order === "attack")) c = 0;
      if (c > 0 && away) { const w = pickers(k, 3); for (const u of w) { u.worker = true; } chasing += w.length; }
      const lead = k === 0 && this.order === "leadout"; if ((finale && (team.plan === "sprint" || (T.order < 0.5 && this.R() < 0.3)) && !(k === 0 && this.order === "sit")) || lead) {
        const x = clamp((2600 - rest) / 2200, 0, 1), w = pickers(k, 1 + Math.round(T.order * 3), 0.2); for (const u of w) { u.worker = true; u.effort = Math.max(u.effort, lead && !finale ? 1.05 : 0.96 + (0.2 * x + 0.36 * x ** 4) * (0.45 + 0.55 * T.order)); } chasing += w.length;
      }
    });
    if (away && chasing) {
      // Aim to make the catch a few kilometres out, on no more riders than the job needs.
      const time = Math.min(Math.max(90, (rest - 3000 - 4000 * T.order) / 12), this.minutes ? 420 : Infinity), need = gap / time; this.chase = clamp(this.chase + clamp((need - closing) * 0.6, -0.03, 0.04), 0.82, 0.98 + 0.036 * Math.min(chasing, 10) * this.unity);   // more riders sharing the work means shorter, harder pulls
      for (const u of us) if (u.worker) u.effort = Math.max(this.chase * (1 + normal(this.R) * 0.05 * T.temperature), finale ? u.effort : 0);
    } else this.chase = 1.1;
    // Teams that want a hard race lift the pace as soon as the road goes up. A break that is no danger yet is left alone until the last 12 km.
    if (g.units[0].r.grade > 0.02 && (!away || gap > allowed || rest < 12000)) this.teams.forEach((team, k) => { if (team.plan === "climb" && !(k === 0 && this.order === "sit") && !blockers.has(k)) { const w = pickers(k, 2, 0.45); for (const u of w) { u.worker = true; u.effort = Math.max(u.effort, 1.06 + 0.1 * T.order); } chasing += w.length; } });
    if (reacting) { const w = us.filter((u) => !blockers.has(u.team) && this.team(u).plan !== "save" && !this.minds(u) && u.energy.left > 0.45 && this.team(u).leader.r !== u.r && !this.saved(u)).sort((a, b) => b.r.s - a.r.s).slice(0, this.crew(5)); for (const u of w) { u.worker = true; u.effort = 1.05 + 0.2 * T.order; } chasing += w.length; }
    // A chase of one or two gets help from whoever else is tired of waiting.
    // Against a break, each team with nobody in it spares one at most: the more teams up the road, the fewer are left to ride.
    const open = this.teams.length - blockers.size, crew = away ? Math.min(6, open) : 4, extra = away && chasing ? Math.min(Math.round(T.order * 2), Math.max(0, open - 6)) : Math.round(T.order * 2);
    if (chasing < this.crew(crew)) {
      // Tempo: at pro level the teams with a sprinter share it, lower down whoever feels like it.
      const can = us.filter((u) => u.energy.left > (chasing ? 0.25 : 0.5) && !u.cracked && !this.saved(u) && !this.minds(u) && !(u.team === 0 && this.order === "sit")), free = can.filter((u) => !blockers.has(u.team)), idle = free.filter((u) => this.team(u).plan !== "save"), fresh = idle.length ? idle : free.length ? free : can, duty = T.order > 0.6 ? fresh.filter((u) => (this.team(u).plan === "sprint" || this.holds(this.team(u))) && this.team(u).leader.r !== u.r) : fresh;
      const slot = Math.floor(t / 75), P = this.units.length > 41 ? 83 : 41 /* a prime above every number in the race, so all get a turn */, pool = (duty.length ? duty : fresh).sort((a, b) => ((a.r.id * 7 + slot * 5) % P) - ((b.r.id * 7 + slot * 5) % P)); for (const u of pool.filter((q) => !q.worker).slice(0, this.crew(crew + extra) - chasing)) { u.worker = true; u.effort = blockers.has(u.team) ? 0.82 : clamp((chasing ? this.chase : away && gap > 5 ? 0.7 + 0.08 * T.order /* the move has gone: everyone sits up and looks around */ : 0.84 + 0.08 * T.order) + normal(this.R) * 0.06 * (1 + T.temperature) + (rest < 12000 ? 0.05 : 0) + (away ? 0.02 : 0), 0.7, 1.4); }
    }
  }

  private launch(u: Unit, forced = false) {
    const T = this.tactics, t = this.time; this.tally.attacks++; u.mode = "attack"; u.worker = false; u.side = this.R() < 0.5 ? -1 : 1; u.until = t + clamp(((T.attackFor[0] + T.attackFor[1]) / 2) * gamma(this.R, 0.3), T.attackFor[0] * 0.6, T.attackFor[1] * 1.15); u.power = u.energy.cp * T.attackAt * (0.94 + 0.12 * this.R());
    this.patience = clamp(gamma(this.R, 0.15 + 0.6 * T.temperature), 0.2, 3);
    // Most moves are closed down at once. Some go in a lull, when everyone looks at somebody else, and those are the ones that stick.
    const g = this.group(u); if (g?.label === "P") { const rest = this.total - g.head, sure = clamp(T.shut + (rest < 9000 ? 0.15 : 0) - (this.R() < 0.5 ? 0.1 * T.temperature : 0), 0, 0.95); this.reactUntil = this.R() < sure ? u.until + 12 : 0; }
    this.answer(u, forced); if (u.team === 0) this.radio.mate(u); else this.cover(u);
  }
  /** Teams with nobody in the move decide whether to send someone after it. */
  private answer(move: Unit, quiet = false) {
    const g = this.group(move); if (!g) return; const T = this.tactics, rest = this.total - move.r.s; let sent = 0;
    this.teams.forEach((team, k) => {
      if ((k === 0 && (this.order !== "plan" || !team.hunt?.away)) || k === move.team || sent >= Math.max(1, Math.round(3 * this.scale))) return; const h = team.hunt, own = h?.away ? g.units.find((u) => u.r === h.rider.r) : undefined, keen = own && own !== this.me && !this.saved(own) && own.mode === "bunch" && own.energy.left > 0.55 && move.r.s - own.r.s < 22 && this.toCome(own, h!.prize) ? own : null; if (k === 0 && !keen) return; const p = { break: 0.5, late: rest < 12000 ? 0.45 : 0.18, climb: 0.25, sprint: 0.12 + 0.15 * T.temperature, save: 0.06 }[team.plan] * (quiet ? 0.7 : 1) + ((this.margin([move], team) ?? 1e9) < 60 ? 0.35 : 0) + (keen ? 0.25 : 0); if (this.R() > p) return;
      const c = keen ?? g.units.filter((u) => u.team === k && u !== this.me && u.mode === "bunch" && u.energy.left > 0.55 && move.r.s - u.r.s < 22 && (team.leader.r !== u.r || team.plan !== "sprint") && (!this.saved(u) || rest < 12000)).sort((a, b) => b.r.s - a.r.s)[0];
      if (c) { c.mode = "follow"; c.target = move.r; c.until = this.time + 45; c.delay = this.time + 0.4 + this.R() * (1 + T.temperature); c.worker = false; sent++; }
    });
  }

  /** A move the player has been told to go with. */
  private nextProbe = 150; private calledAt = -999;
  private called: { target: Unit; from: number; until: number } | null = null;
  /** The director weighs up a rival's attack: let it go, send a teammate, or send you. */
  private cover(move: Unit) {
    const g = this.group(move), me = this.me, team = this.teams[0]; if (!g || me.finish !== null) return; const inBunch = g.units.includes(me), rest = this.total - move.r.s, risk = this.threat([move], 0, rest), name = move.r.name, from = this.team(move).name;
    const gone = this.staged && g.units.find((u) => u.team === 0 && u.mode === "follow" && u.target === move.r); if (gone) { if (inBunch) this.radio.covered(gone.r.name, name, team.leader.r === me.r); return; }
    if (this.order === "sit") return; if (risk < (team.plan === "sprint" ? 46 : 38)) { if (inBunch) this.radio.letGo(name, from); return; }
    const { best, able } = pickCover(g.units.filter((u) => u.team === 0 && (!this.saved(u) || team.leader.r === u.r || rest < 12000 || risk >= 65)).map((u) => ({ racer: u, behind: Math.max(0, move.r.s - u.r.s), you: u === me, cracked: u.cracked, free: u.mode === "bunch", onDuty: u === me ? this.role === "attacker" || this.role === "helper" : u.specialty === "puncheur" || u.specialty === "rouleur" })), team.leader.r.id, rest, this.average);
    // Early on, the rider we are saving only goes if the move could decide the race.
    if (!best || (best.you && team.leader.r === me.r && rest > 12000 && risk < 65)) { if (inBunch) this.radio.nobody(name, risk); return; }
    if (best.you && this.minutes && this.time - this.calledAt < 150) return;               // moves go every couple of minutes; nobody can cover them all
    if (best.you) { this.calledAt = this.time; this.called = { target: move, from: this.time, until: this.time + 18 }; this.radio.go(name, able.length === 1, team.leader.r === me.r); return; }
    const c = this.units.find((u) => u.r === best.racer.r)!; c.mode = "follow"; c.target = move.r; c.until = this.time + 45; c.delay = this.time + 0.4 + this.R(); c.worker = false; if (inBunch) this.radio.covered(c.r.name, name, team.leader.r === me.r);
  }

  /** Attacks, intermediate sprints and the final sprint. */
  private moves() {
    const T = this.tactics, g = this.bunch, t = this.time, front = this.groups[0], rest = this.total - front.head, breakGap = front === g ? 0 : g.behind; if (!g) return;
    this.tally.bestGap = Math.max(this.tally.bestGap, breakGap); if (breakGap > 12) { if (!this.hadBreak) this.unity = clamp(gamma(this.R, 0.6 + 0.3 * T.temperature), 0, 1.5); this.hadBreak = true; } else if (front === g && this.hadBreak) { this.hadBreak = false; this.lastCatch = t; this.tally.caught++; this.radio.caught(this.group(this.me)?.label ?? ""); }
    // Finish: everyone opens up from where they think they can hold it.
    for (const q of this.groups) if (q.head > this.total - 450) for (const u of q.units) if (u !== this.me && u.mode !== "sprint" && u.finish === null && this.total - u.r.s < (u.worker && T.order > 0.5 ? 130 : u.sprintAt) && u.energy.left > 0.08) { u.mode = "sprint"; u.sprintEnd = 0; u.side = u.r.lateral >= 0 ? 1 : -1; }
    // Points and seconds on the road.
    if (this.staged) this.contest();
    else { const line = this.lines.find((l) => l.segment && l.at > front.head && l.taken.length < 3); if (line && line.at - front.head < 420) for (const q of this.groups.slice(0, 2)) if (line.at - q.head < 420) {
      if (q.units.some((u) => u.sprintEnd === line.at)) continue; const seconds = line.segment!.type === "sprint";
      this.teams.forEach((_, k) => { const tight = (u: Unit) => +(seconds && this.saved(u) && this.placed(u) < 12); const c = q.units.filter((u) => u.team === k && u !== this.me && u.mode === "bunch" && u.energy.left > 0.6).sort((a, b) => tight(b) - tight(a) || (seconds ? b.energy.peak - a.energy.peak : b.energy.cp / b.r.massKg - a.energy.cp / a.r.massKg))[0]; if (c && this.R() < 0.4 + 0.15 * T.temperature) { c.mode = "sprint"; c.worker = false; c.sprintEnd = line.at; c.side = this.R() < 0.5 ? -1 : 1; } });
    } }
    if (front.head < 700 || rest < 1200) return;
    const pace = g.units.find((u) => u.mode === "bunch" && !u.ahead), hard = pace?.worker ? pace.effort : 0.7, late = rest < 9000 ? 1.8 - T.order : 1, rate = this.scale * (breakGap > 8 ? T.attacksAfterBreak : T.attacks) * (hard < 0.82 ? 1.6 : hard > 1.04 ? 0.35 : 1) * late * (t - this.lastCatch < 40 ? 2.2 : 1) * (g.units[0].r.grade > 0.025 ? 1.6 : 1);
    if (t > this.moodUntil) { this.mood = clamp(gamma(this.R, 0.45), 0.2, 3); this.moodUntil = t + 360 + this.R() * 480; }
    if (this.R() < (rate * this.mood) / 3600) { const u = this.choose(g, rest); if (u) this.launch(u); }
    // Riding for a late move means softening everybody up first: our riders attack one after another.
    const ours = this.teams[0]; if (ours.plan === "late" && this.order === "plan" && rest > 11000 && front === g && t > this.nextProbe) {
      this.nextProbe = t + 200 + this.R() * 140; const u = g.units.filter((q) => q.team === 0 && q !== this.me && q.r !== ours.leader.r && !this.saved(q) && q.mode === "bunch" && q.energy.left > 0.6).sort((a, b) => b.energy.left - a.energy.left)[0]; if (u) this.launch(u);
    }
    // The break races itself once it looks like staying away.
    if (front !== g && front.units.length > 1 && rest < 4000 && breakGap > 12 && this.R() < 1 / 60) { const u = this.choose(front, rest); if (u) this.launch(u); }
    if (this.order === "attack") { const u = g.units.filter((q) => q.team === 0 && q !== this.me && !this.saved(q) && q.mode === "bunch" && q.energy.left > 0.6).sort((a, b) => b.energy.cp - a.energy.cp)[0]; if (u) this.launch(u, true); this.order = "plan"; }
    // A move by the player gets the same answer as anybody else's.
    const me = this.me; if (me.finish === null && me.r.power > me.energy.cp * 1.45 && me.r.s > g.head - 4 && me.r.v > (pace?.r.v ?? 0) + 0.8 && t > me.delay) { me.delay = t + 40; this.answer(me); }
  }
  /** What the standings do to a rider's urge to attack: yellow sits tight, a rider close behind has to try something. */
  private standing(u: Unit, rest: number) {
    const o = this.overall; if (!o) return this.saved(u) ? -1 : 0; const guard = this.team(u).guard; if (guard?.r.id === o.leader) return guard.r === u.r ? -1.6 : this.team(u).free ? 0 : -0.6;
    return this.saved(u) ? (u.r.grade > 0.02 || rest < 11000 ? 0.4 : -1) : this.placed(u) > reach(o) ? 0.2 : 0;   // riders far down get more room, and know it
  }
  /** A rider after a jersey has a reason to be up the road while points are still to come there, sprinter or not. */
  private reward(u: Unit) { const h = this.hunts(u), p = this.team(u); return h?.away && !this.saved(u) && this.toCome(u, h.prize) ? 1.1 + (p.plan === "sprint" ? (p.leader.r === u.r ? 1.6 : 0.35) : 0) + (u.specialty === "sprinter" ? 0.5 : 0) : 0; }
  private choose(g: Group, rest: number): Unit | null {
    const T = this.tactics, ahead = new Set(this.groups.slice(0, this.groups.indexOf(g)).flatMap((q) => q.units.filter((u) => u.away || u === this.me).map((u) => u.team))), c = g.units.filter((u) => u !== this.me && u.mode === "bunch" && u.energy.left > 0.6 - 0.2 * T.temperature && !ahead.has(u.team) && !this.minds(u) && !(u.team === 0 && this.order === "sit")); if (!c.length) return null;
    const value = (u: Unit) => { const p = this.team(u), lead = p.leader.r === u.r; return u.energy.left + { break: 0.7, late: rest < 11000 ? 1.1 : lead ? -0.3 : 0.3, climb: u.r.grade > 0.02 ? 1 : 0, sprint: lead ? -1.6 : -0.35, save: -1 }[p.plan] + (lead && p.plan === "late" && rest > 11000 ? -1 : 0) + { puncheur: 0.35, rouleur: 0.2, tt: 0.2, climber: 0, gc: -0.1, sprinter: -0.5 }[u.specialty] + this.standing(u, rest) + this.reward(u) + (g.head - u.r.s > 25 ? -0.5 : 0); };
    const temp = 0.12 + 0.7 * T.temperature, w = c.map((u) => Math.exp(value(u) / temp)), sum = w.reduce((a, b) => a + b, 0); let x = this.R() * sum; for (let i = 0; i < c.length; i++) if ((x -= w[i]) <= 0) return c[i]; return c[0];
  }

  setPlan(p: Plan) { this.teams[0].plan = p; this.radio.say(`New plan: ${PLAN_NAME[p].toLowerCase()}.`); }
  setOrder(o: Order) { this.order = o; this.radio.order(o); }
  private talk() {
    const me = this.me, mine = this.groups.find((g) => g.player), P = this.bunch; if (!mine || !P || me.finish !== null) return; const front = this.groups[0];
    if (this.called) { const c = this.called, d = c.target.r.s - me.r.s; if (d < 4.5 && this.time - c.from > 4) { this.called = null; this.radio.made(); } else if (this.time > c.until || c.target.finish !== null) { this.called = null; if (d > 12) this.radio.missed(); } }
    const fresh = this.units.filter((u) => u.team === 0 && u !== me && P.units.includes(u)), ours = this.teams[0], lead = ours.leader.r === me.r || ours.guard?.r === me.r, tired = P.units.reduce((a, u) => a + u.energy.left, 0) / P.units.length;
    const onFront = mine.label === "P" && mine.head - me.r.s < 1.5; this.frontSince = onFront ? this.frontSince + 1 : 0;
    const virtual = this.virtual();
    this.radio.tick({ virtual: virtual && { name: virtual.unit.r.name, by: virtual.by, you: virtual.unit === me, mate: virtual.unit.team === 0, own: this.holds(this.team(virtual.unit)), defend: this.holds(ours) }, threat: front === P ? 0 : front.threat, able: fresh.filter((u) => u.energy.left > 0.6 && !u.cracked && u.r !== ours.leader.r).map((u) => u.r.name), spent: fresh.filter((u) => u.energy.left < 0.3).map((u) => u.r.name), protected: lead, plan: ours.plan, edge: me.energy.left - tired, climbing: me.r.grade > 0.02, time: this.time, left: this.left, group: mine.label, gap: mine.behind - P.behind, breakGap: front === P ? 0 : P.behind, breakSize: front === P ? 0 : front.units.length, mates: front === P ? [] : front.units.filter((u) => u.team === 0 && u !== me).map((u) => u.r.name), reserve: me.energy.left, onFront: this.frontSince, position: this.units.length < 30 && P.units.length < 8 ? 0.5 /* nobody hides at the back of a handful of riders */ : P.units.indexOf(me) / P.units.length, laps: this.minutes ? (this.counting ? this.lapsToGo : 99) : null, half: this.time > this.minutes * 30, next: this.lines.find((l) => l.segment && l.at > me.r.s) ?? null, s: me.r.s, hunt: ours.hunt ?? null, hunter: this.whereIs(ours.hunt, mine), tired: this.units.find((u) => u.team === 0 && u !== me && u.cracked)?.r.name ?? null });
  }

  /** A rider up the road who would take yellow if the race stopped here. */
  virtual(): { unit: Unit; by: number } | null {
    const o = this.overall, holder = this.units.find((u) => u.r.id === o?.leader), back = holder && this.group(holder); if (!o || !back) return null; let best: { unit: Unit; by: number } | null = null;
    for (const g of this.groups) { if (g === back) break; for (const unit of g.units) { const by = back.behind - g.behind - this.placed(unit); if (by > (best?.by ?? 1)) best = { unit, by }; } } return best;
  }
  /** Order so far. Riders within a second of the one in front get the same time, as in the UCI rules. */
  standings(): Standing[] {
    const done = this.units.filter((u) => u.finish !== null).sort((a, b) => b.covered - a.covered || a.finish! - b.finish!); let time = 0, prev = -9;
    // A rider who was lapped or taken off gets a time in proportion to how far they went.
    return done.map((unit, i) => { if (unit.down) time = Math.max(time, (done[0].finish! * this.total) / Math.max(unit.covered, 1)); else if (unit.finish! - prev >= 1) time = unit.finish!; prev = unit.finish!; const got = (type: string, pts: number[], secs: (s: Segment) => number[] | undefined) => this.lines.reduce((a, l) => { const k = l.segment?.type === type ? l.taken.indexOf(unit) : -1; return k < 0 ? a : [a[0] + (pts[k] ?? 0), a[1] + (secs(l.segment!)?.[k] ?? 0)]; }, [0, 0]); const s = got("sprint", SPRINT_POINTS, (q) => q.bonusSeconds), c = got("kom", CLIMB_POINTS, () => undefined); return { place: i + 1, unit, team: this.team(unit).name, time, down: unit.down, bonus: s[1] + (FINISH_BONUS[i] ?? 0), points: s[0] + (FINISH_POINTS[i] ?? 0), climb: c[0] }; });
  }
  /** Run on without graphics until the last riders are home. */
  playOut(limit = 1500) { const dt = 0.1; for (let t = 0; t < limit && this.units.some((u) => u.finish === null); t += dt) { if (this.me.finish !== null) this.me.r.power = 60; this.ride.step(dt); } }
}
