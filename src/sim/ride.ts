import { bikeById, type Bike } from "./bikes";
import type { Course, Pose, Segment } from "./course";
import { draftFor, type Wake } from "./draft";
import { cornerGrip, powerFor, RACE_POSITION, riderCdA, stepSpeed, tuckTarget, type Env, type Fit, type RiderSpec } from "./physics";

export interface RiderState extends RiderSpec {
  id: number; name: string; bike: Bike;
  /** Threshold power, used to judge how hard the rider is working. */
  ftp: number;
  /** The player's best average watts by seconds, from finished rides. Empty or missing without a login. */
  best?: Record<string, number>;
  /** Drag area right now, and in the relaxed (or fixed TT) position. */
  cda: number; baseCda: number;
  /** 0 = sitting up, 1 = low racing position. */
  tuck: number;
  /** Speed this rider will not exceed right now, to keep off the wheel ahead. */
  cap?: number;
  /** 0 at the front of a bunch, 1 deep inside it. Riders further back get squeezed in corners. */
  depth?: number;
  /** 0 = fresh, 1 = finished. Only affects how the rider looks. */
  fatigue?: number;
  /** Off the course and out of sight. */
  gone?: boolean;
  /** Cornering grip this rider uses, in g. */
  grip: number;
  /** Total distance since the start, metres. */
  s: number; v: number; power: number; cadence: number;
  /** Offset from the road centre in metres, positive to the right. */
  lateral: number; lateralGoal: number;
  draft: number; grade: number; pose: Pose; x: number; z: number;
  /** A corner is setting the speed, so there is nothing to gain from pedalling. */
  braking: boolean;
}
export interface RideOptions {
  /** Riders slow down for bends, as on a real road. Off, everybody takes them at full speed. */
  cornerBraking: boolean;
  /** The clock stands still while the player does. For free rides; a race clock never waits. */
  stops?: boolean;
  /** Off where sprint and KOM points do not belong, as in a prologue. */
  segments: boolean;
  /** Finds its own way round slower riders and back to a wheel. On unless switched off; then the bike stays where the rider steers it. */
  autoSteer?: boolean;
}
export interface SegmentResult { segment: Segment; seconds: number; lap: number }

export function makeRider(id: number, name: string, spec: RiderSpec, bikeId: string, fit: Fit = "amateur", ftp = spec.massKg * 3.5): RiderState {
  const bike = bikeById(bikeId);
  return {
    id, name, ...spec, bike, ftp, cda: riderCdA(spec, bike, fit), baseCda: riderCdA(spec, bike, fit), tuck: 0, grip: cornerGrip(fit, bike), s: 0, v: 0, power: 0, cadence: 0, lateral: 0, lateralGoal: 0,
    draft: 0, grade: 0, pose: {} as Pose, x: 0, z: 0, braking: false,
  };
}

/** Speed lost to the traffic in a tight corner at the back of a bunch. Bends taken at 45 km/h or more cost nothing. Estimate, set so that the back of a criterium is hard work. */
const SQUEEZE = 0.19, TIGHT = 25 / 3.6, WIDE = 45 / 3.6;
const COMFORT_GAP = 2.3;      // centre to centre: about 60 cm between wheels

/** Pace partners take turns on the front at a target power and otherwise hold the wheel ahead. */
class Partner {
  constructor(readonly r: RiderState, readonly slot: number) {}
}

export class Ride {
  readonly riders: RiderState[] = [];
  readonly player: RiderState;
  time = 0;
  elevationGain = 0;
  readonly laps: number[] = [];
  readonly results: SegmentResult[] = [];
  /** Player's manual steering, -1 to 1. */
  steer = 0;
  /** Runs the other riders in a mass-start race. */
  driver: { drive(dt: number): void; after(before: Float64Array, dt: number): void } | null = null;
  private before = new Float64Array(0);
  private partners: Partner[] = [];
  private order: number[] = [];
  private pull = 0;
  private lapStart = 0;
  /** Distance ridden at the last pass of the line, so a part of a lap is not taken for a whole one. */
  private lapFrom: number | null = null;
  /** False until the start line is crossed again, after leaving the course. */
  private lapWhole = true;
  private segStart = new Map<number, number>();
  private manualUntil = 0;
  private steered = 0;
  /** The way round slower riders the player is on, and when to look again. */
  private pass: { lane: number; until: number; look: number } | null = null;
  private near: Wake[] = [];

  constructor(readonly course: Course, readonly env: Env, player: RiderState, readonly opt: RideOptions) {
    this.player = player;
    this.riders.push(player);
    this.place();
  }

  addPartners(list: RiderState[]) {
    list.forEach((r, i) => {
      r.s = this.player.s + 6 + (list.length - 1 - i) * COMFORT_GAP;
      this.riders.push(r);
      this.partners.push(new Partner(r, i));
      this.order.push(i);
    });
    this.place();
  }
  /** Group pace the partners share, in watts on the front. */
  partnerPower = 200;

  get lap() { const L = this.course.length; return L < Infinity ? Math.floor(this.player.s / L) : this.laps.length; }
  get lapTime() { return this.time - this.lapStart; }
  get activeSegments(): { segment: Segment; index: number }[] {
    return !this.opt.segments ? [] : this.course.d.segments.map((segment, index) => ({ segment, index }));
  }
  segmentRunning(i: number) { const t = this.segStart.get(i); return t === undefined ? null : this.time - t; }

  step(dt: number) {
    if (this.driver) { this.driver.drive(dt); if (this.before.length !== this.riders.length) this.before = new Float64Array(this.riders.length); this.riders.forEach((r, i) => { this.before[i] = r.s; }); }
    else this.drivePartners(dt);
    const before = this.player.s, y0 = this.player.pose.y;
    for (const r of this.riders) this.advance(r, dt);
    this.place();
    if (!this.opt.stops || this.player.v > 0.05 || this.player.power > 1) this.time += dt;
    this.elevationGain += Math.max(0, this.player.pose.y - y0);
    this.driver?.after(this.before, dt);
    this.checkLines(before, this.player.s, dt);
  }

  /** Metres from one rider to another along the road, counting riders on a different lap as where they are. */
  private ahead(r: RiderState, o: RiderState) { const d = o.s - r.s; return Math.abs(d) > this.course.length / 2 ? this.course.delta(r.s, o.s) : d; }

  private advance(r: RiderState, dt: number) {
    if (r.gone) return;
    const p = r.pose;
    const air = this.course.air(r.s), windX = this.env.windX * air, windZ = this.env.windZ * air, along = windX * p.tx + windZ * p.tz;
    const across = -windX * p.tz + windZ * p.tx;
    this.near.length = 0;
    if (r.bike.drafts && !r.ttKit) for (const o of this.riders) if (o !== r && !o.gone && Math.abs(this.ahead(r, o)) < 20) this.near.push(o);
    const target = this.near.length ? draftFor(r.x, r.z, r.v, p.tx, p.tz, windX, windZ, this.near) : 0;
    r.draft += (target - r.draft) * Math.min(1, dt * 4);
    if (r.bike.kind === "tt" || r.ttKit) r.tuck = 1;
    else {
      r.tuck += (tuckTarget(r.v, r.power / r.ftp, r.draft, p.grade) - r.tuck) * Math.min(1, dt * 0.8);
      r.cda = r.baseCda * (1 - (1 - RACE_POSITION) * r.tuck);
    }
    // Away from the racing line the available radius is tighter, so the corner has to be taken slower.
    const offLine = 1 - Math.min(0.15, 0.03 * Math.max(0, Math.abs(r.lateral - p.line) - 0.8));
    const free = this.opt.cornerBraking ? this.course.limit(r.s, r.grip * (this.env.grip ?? 1)) * offLine : this.course.turning(r.s);
    const corner = r.depth && free < WIDE ? free * (1 - SQUEEZE * r.depth * Math.min(1, (WIDE - free) / (WIDE - TIGHT))) : free, limit = Math.min(corner, r.cap ?? Infinity);
    r.braking = r.v > corner - 0.1;
    r.v = stepSpeed(r.v, { powerW: r.power, grade: p.grade, cda: r.cda, bike: r.bike, massKg: r.massKg, rho: this.env.rho, along, across, draft: r.draft, limit, curv: this.opt.cornerBraking ? p.curv : 0 }, dt);
    r.s += r.v * dt * this.course.gain(r.s, r.lateral);
    r.grade = p.grade;
    this.steerRider(r, dt);
  }

  private steerRider(r: RiderState, dt: number) {
    const max = this.course.d.roadHalfWidth - 0.7;
    if (r === this.player) {
      // Even a quick tap shifts the rider about half a metre. Presses the same way add up; one the other way starts from where the rider is.
      if (this.steer !== 0 && this.steer !== this.steered) r.lateralGoal = (this.time < this.manualUntil && (r.lateralGoal - r.lateral) * this.steer > 0 ? r.lateralGoal : r.lateral) + this.steer * 0.6;
      this.steered = this.steer;
      if (this.steer !== 0) { r.lateralGoal += this.steer * 2.6 * dt; this.manualUntil = this.time + 6; this.pass = null; }
      else if (this.time > this.manualUntil && this.opt.autoSteer !== false) {
        // Go round a slower rider. Otherwise, like Zwift, drift onto the wheel ahead when there is one, or ride the racing line.
        const lane = this.wayRound(r, max), w = this.wheelAhead(r, 9);
        r.lateralGoal = lane ?? (w ? w.lateral + this.wakeOffset(r, this.ahead(r, w)) : r.pose.line);
      }
    }
    r.lateralGoal = Math.max(-max, Math.min(max, r.lateralGoal));
    const rate = Math.min(2.2, 0.25 * r.v);
    const d = r.lateralGoal - r.lateral;
    r.lateral += Math.sign(d) * Math.min(Math.abs(d) * Math.min(1, dt * 1.8), rate * dt);
    if (r !== this.player || !this.steer) this.keepApart(r, dt);
  }

  /** Where to ride to get past someone slower, or null when nobody is in the way or there is no room. */
  private wayRound(r: RiderState, max: number): number | null {
    const now = this.time, going = this.pass;
    if (going && now < going.look) return going.lane;
    // Riders alongside or coming back to us within a few seconds.
    const slow = this.riders.filter((o) => { if (o === r || o.gone) return false; const g = this.ahead(r, o), closing = r.v - o.v; return g > -1.9 && g < 25 && closing > (going ? 0.3 : 0.7) && g - 1.9 < closing * 4; });
    if (!slow.some((o) => Math.abs(o.lateral - (going?.lane ?? r.lateral)) < 0.85 || (going && this.ahead(r, o) < 3))) { if (going && now < going.until) return going.lane; this.pass = null; return null; }
    const beside = this.riders.filter((o) => o !== r && !o.gone && Math.abs(this.ahead(r, o)) < 1.9); let lane = 0, best = Infinity;
    for (let x = -max; x <= max; x += 0.3) {
      let cost = Math.abs(x - r.lateral) * 0.4 + Math.abs(x - r.pose.line) * 0.12 + (going ? Math.abs(x - going.lane) * 0.5 : 0);
      for (const o of slow) if (Math.abs(o.lateral - x) < 0.95) cost += 6;
      for (const o of beside) if (Math.abs(o.lateral - x) < 0.8 || (o.lateral - r.lateral) * (o.lateral - x) < 0) cost += 6;
      if (cost < best) { best = cost; lane = x; }
    }
    if (best >= 6) { this.pass = null; return null; }
    this.pass = { lane, until: now + 1.2, look: now + 0.4 }; return lane;
  }

  /** Riders are about 45 cm wide: ease apart when overlapping side by side. The player's own steering always wins. */
  private keepApart(r: RiderState, dt: number) {
    const max = this.course.d.roadHalfWidth - 0.7;
    for (const o of this.riders) {
      if (o === r || o.gone || Math.abs(this.ahead(r, o)) > 1.75) continue;
      const d = r.lateral - o.lateral, need = 0.62 - Math.abs(d);
      if (need > 0) r.lateral = Math.max(-max, Math.min(max, r.lateral + (d || r.id - o.id > 0 ? Math.sign(d || r.id - o.id) : -1) * Math.min(need, 1.6 * dt)));
    }
  }

  /** Where the wake of a rider `gap` metres ahead has drifted to, limited to a sensible echelon step. */
  private wakeOffset(r: RiderState, gap: number) {
    const p = r.pose, air = this.course.air(r.s), across = (-this.env.windX * p.tz + this.env.windZ * p.tx) * air;
    const along = (this.env.windX * p.tx + this.env.windZ * p.tz) * air;
    return Math.max(-0.8, Math.min(0.8, (gap * across) / Math.max(4, r.v - along)));
  }

  wheelAhead(r: RiderState, reach: number): RiderState | null {
    let best: RiderState | null = null, d = reach;
    for (const o of this.riders) { if (o.gone) continue; const g = this.ahead(r, o); if (o !== r && g > 0.8 && g < d) { d = g; best = o; } }
    return best;
  }

  private drivePartners(dt: number) {
    if (!this.partners.length) return;
    this.pull += dt;
    if (this.pull > 45 && this.order.length > 1) { this.order.push(this.order.shift()!); this.pull = 0; }
    this.order.forEach((id, pos) => {
      const r = this.partners[id].r;
      const cadence = 86 + (id * 3) % 9;
      if (pos === 0) {
        // Easing for a rider who has been dropped would hide a real gap, so the front simply holds its pace.
        r.power += (this.partnerPower * (1 + r.grade * 6) - r.power) * Math.min(1, dt * 1.2);
        r.lateralGoal = r.pose.line;
      } else {
        const lead = this.partners[this.order[pos - 1]].r;
        const gap = lead.s - r.s;
        const rotating = gap < 0;                          // just finished a pull: drift back along the line
        const along = this.env.windX * r.pose.tx + this.env.windZ * r.pose.tz;
        const across = -this.env.windX * r.pose.tz + this.env.windZ * r.pose.tx;
        const hold = powerFor(Math.max(3, lead.v), r.grade, r.cda, r.massKg + r.bike.massKg, this.env.rho, r.draft, along, across);
        const want = rotating ? hold * 0.72 : hold + (gap - COMFORT_GAP) * 45 + (lead.v - r.v) * 130;
        const max = r.massKg * 7;
        r.power += (Math.max(0, Math.min(max, want)) - r.power) * Math.min(1, dt * 3);
        r.lateralGoal = rotating || gap < 1.2 ? lead.lateral + 1.1 : lead.lateral + this.wakeOffset(r, gap);
      }
      // On open roads the group turns where the player turns, so nobody rides off: they ease up when they are well ahead.
      if (this.course.length === Infinity) { const gap = r.s - this.player.s; r.cap = gap > 30 ? Math.max(0, this.player.v + (60 - gap) * 0.15) : undefined; if (r.cap !== undefined && r.cap < 1) r.power = 0; }
      r.cadence = r.power > 5 ? cadence : 0;
    });
  }

  /** Work out where everybody is on the map. */
  place() {
    for (const r of this.riders) {
      this.course.pose(r.s, r.pose);
      r.x = r.pose.x - r.pose.tz * r.lateral;
      r.z = r.pose.z + r.pose.tx * r.lateral;
    }
  }

  private checkLines(a: number, b: number, dt: number) {
    this.lapFrom ??= a; const ridden = b;
    const way = this.course.trace(a, b); if (!way) { this.segStart.clear(); this.lapWhole = false; return; }
    let L: number; [a, b, L] = way;
    const crossed = (at: number) => { const k = Math.floor((b - at) / L); return k >= 0 && k > Math.floor((a - at) / L); };
    const when = (at: number) => { const k = Math.floor((b - at) / L); return this.time - dt * ((b - (at + k * L)) / Math.max(b - a, 1e-6)); };
    this.activeSegments.forEach(({ segment, index }) => {
      const end = segment.atKm * 1000, start = end - segment.lengthM;
      if (crossed(end) && this.segStart.has(index)) {
        this.results.push({ segment, seconds: when(end) - this.segStart.get(index)!, lap: this.lap + 1 });
        this.segStart.delete(index);
      }
      if (crossed(start)) this.segStart.set(index, when(start));
    });
    if (b >= L && Math.floor(b / L) > Math.floor(a / L)) { const t = when(0); if (this.lapWhole && ridden - this.lapFrom > L * 0.9) this.laps.push(t - this.lapStart); this.lapFrom = ridden; this.lapStart = t; this.lapWhole = true; }
  }
}
