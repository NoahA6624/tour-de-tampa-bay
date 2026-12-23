/**
 * How a rider tires and recovers. Sources are in docs/RACING.md.
 *
 *  - Above critical power (CP) the reserve W′ drains by the difference, joule for joule.
 *  - Below CP it refills. Skiba's 2015 model gives a time constant of W′ / (CP − power); Bartram's 2018 fit to elite
 *    riders gives 2287·(CP − power)^−0.688, which is quicker.
 *  - Work done lowers CP for the rest of the race, and work above CP costs several times more than steady riding.
 */
export interface Durability {
  /** Multiplies Skiba's recovery time; "elite" uses Bartram's. */
  recovery: number | "elite";
  /** Share of CP lost after 30 kJ per kilo of steady work. */
  fade: number;
}
const HARD_WORK = 3;
const MAX_FADE = 0.22;

export class Energy {
  balance: number;
  /** Fatiguing work so far, J/kg. */
  load = 0;
  constructor(readonly cp0: number, readonly wPrime0: number, readonly peak: number, readonly massKg: number, readonly d: Durability) { this.balance = wPrime0; }
  private get lost() { return Math.min(MAX_FADE, (this.d.fade * this.load) / 30000); }
  get cp() { return this.cp0 * (1 - this.lost); }
  get wPrime() { return this.wPrime0 * (1 - 1.5 * this.lost); }
  /** Share of the reserve left, 0 to 1. */
  get left() { return Math.max(0, Math.min(1, this.balance / this.wPrime)); }
  /**
   * The most a rider can push right now. It falls to CP as the reserve empties, which is what makes a sprint fade. A few
   * seconds of sprint power come back sooner than the whole reserve, so a tired sprinter still has a kick. The square
   * root is our estimate of that.
   */
  get max() { return this.cp + (this.peak - this.cp0) * (1 - this.lost) * Math.sqrt(this.left); }
  /** 0 = fresh, 1 = finished: an empty tank shows at once, a long race shows more slowly. */
  get fatigue() { return Math.min(1, 0.75 * (1 - this.left) ** 2 + 2.4 * this.lost); }

  step(power: number, dt: number) {
    const over = power - this.cp;
    this.load += ((Math.min(power, this.cp) + HARD_WORK * Math.max(0, over)) * dt) / this.massKg;
    if (over >= 0) this.balance = Math.max(0, this.balance - over * dt);
    else {
      const gap = Math.max(5, -over), tau = this.d.recovery === "elite" ? 2287.2 * gap ** -0.688 : (this.wPrime / gap) * this.d.recovery;
      this.balance = this.wPrime - (this.wPrime - this.balance) * Math.exp(-dt / Math.max(20, tau));
    }
  }
}
