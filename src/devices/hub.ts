import { CRR_PAVEMENT } from "../sim/physics";
import { crankCadence, FTMS, parseCsc, parseHeartRate, parseIndoorBike, parsePower, WAHOO, type CrankState } from "./protocol";

export type Role = "trainer" | "power" | "hr" | "cadence";
export interface Terrain { gradePct: number; headwindMs: number; cda: number; rho: number; draft: number; totalKg: number }
/**
 * What the trainer is told about the air, in kg/m: density x drag area. The trainer halves it itself, as in the drag
 * formula; the usual default in other apps is 0.51.
 */
export const windCoefficient = (t: Terrain) => t.rho * t.cda * (1 - t.draft);
interface Slot { name: string; device: BluetoothDevice; connected: boolean }
interface Reading { value: number; at: number }

const STALE_MS = 4000;
const FILTERS: Record<Role, BluetoothServiceUUID[]> = {
  trainer: ["fitness_machine", "cycling_power"], power: ["cycling_power"], hr: ["heart_rate"], cadence: ["cycling_speed_and_cadence"],
};

/**
 * Everything Bluetooth. Readings expire after a few seconds, so a dropped sensor shows as missing instead of
 * freezing at its last value and riding on for free.
 */
export class DeviceHub {
  readonly slots: Partial<Record<Role, Slot>> = {};
  onChange: () => void = () => {};
  /** 0-1: share of the real gradient sent to the trainer, like Zwift's trainer difficulty. */
  difficulty = 1;
  /** Ease the trainer's air resistance while drafting, so the shelter can be felt in the legs. */
  feelDraft = false;
  private read: Partial<Record<"power" | "meter" | "hr" | "cadence" | "crank", Reading>> = {};
  private cranks: Partial<Record<Role, CrankState>> = {};
  private send: ((t: Terrain) => Promise<void>) | null = null;
  private busy = false;
  private last = { at: 0, grade: 99, cw: 99, wind: 99 };

  static get supported() { return typeof navigator !== "undefined" && "bluetooth" in navigator; }

  private set(k: keyof DeviceHub["read"], value: number) { this.read[k] = { value, at: performance.now() }; }
  private fresh(k: keyof DeviceHub["read"]) { const r = this.read[k]; return r && performance.now() - r.at < STALE_MS ? r.value : null; }
  /** A dedicated power meter wins over the trainer when both are paired. */
  get power() { return this.fresh("meter") ?? this.fresh("power"); }
  get hr() { return this.fresh("hr"); }
  get cadence() { return this.fresh("crank") ?? this.fresh("cadence"); }
  get controllable() { return !!this.send && !!this.slots.trainer?.connected; }

  async pair(role: Role) {
    const device = await navigator.bluetooth.requestDevice({
      filters: FILTERS[role].map((s) => ({ services: [s] })),
      optionalServices: ["fitness_machine", "cycling_power", "cycling_speed_and_cadence", "heart_rate", "device_information"],
    });
    this.slots[role]?.device.gatt?.disconnect();
    const slot: Slot = (this.slots[role] = { name: device.name ?? "Sensor", device, connected: false });
    device.addEventListener("gattserverdisconnected", () => this.dropped(role, slot));
    await this.connect(role, slot);
  }

  private async dropped(role: Role, slot: Slot) {
    slot.connected = false;
    if (role === "trainer") this.send = null;
    delete this.cranks[role];
    this.onChange();
    for (let wait = 1000; this.slots[role] === slot && !slot.connected; wait = Math.min(wait * 1.6, 15000)) {
      await new Promise((r) => setTimeout(r, wait));
      if (this.slots[role] !== slot) return;
      try { await this.connect(role, slot); } catch { /* keep trying until it is back or replaced */ }
    }
  }
  forget(role: Role) { const s = this.slots[role]; delete this.slots[role]; s?.device.gatt?.disconnect(); this.onChange(); }

  private async connect(role: Role, slot: Slot) {
    const gatt = await slot.device.gatt!.connect();
    const listen = async (service: BluetoothServiceUUID, char: BluetoothCharacteristicUUID, fn: (d: DataView) => void) => {
      const c = await (await gatt.getPrimaryService(service)).getCharacteristic(char);
      c.addEventListener("characteristicvaluechanged", (e) => { const v = (e.target as BluetoothRemoteGATTCharacteristic).value; if (v) fn(v); });
      await c.startNotifications();
    };
    const crank = (c?: CrankState) => {
      if (!c) return;
      const rpm = crankCadence(this.cranks[role] ?? null, c);
      this.cranks[role] = c;
      if (rpm !== null) this.set("crank", rpm);
    };
    if (role === "hr") await listen("heart_rate", "heart_rate_measurement", (d) => this.set("hr", parseHeartRate(d)));
    else if (role === "cadence") await listen("cycling_speed_and_cadence", "csc_measurement", (d) => crank(parseCsc(d).crank));
    else if (role === "power") await listen("cycling_power", "cycling_power_measurement", (d) => { const p = parsePower(d); this.set("meter", p.power); crank(p.crank); });
    else await this.connectTrainer(gatt, listen, crank);
    slot.connected = true;
    this.onChange();
  }

  private async connectTrainer(gatt: BluetoothRemoteGATTServer, listen: (s: BluetoothServiceUUID, c: BluetoothCharacteristicUUID, f: (d: DataView) => void) => Promise<void>, crank: (c?: CrankState) => void) {
    const ftms = await gatt.getPrimaryService("fitness_machine").catch(() => null);
    if (ftms) {
      await listen("fitness_machine", "indoor_bike_data", (d) => {
        const s = parseIndoorBike(d);
        if (s.power !== undefined) this.set("power", s.power);
        if (s.cadence) this.set("cadence", s.cadence);
        if (s.hr && !this.slots.hr) this.set("hr", s.hr);
      });
      const cp = await ftms.getCharacteristic("fitness_machine_control_point");
      await cp.startNotifications();                       // the spec wants indications on before the first command
      await cp.writeValueWithResponse(FTMS.requestControl());
      await cp.writeValueWithResponse(FTMS.start());
      this.send = (t) => cp.writeValueWithResponse(FTMS.simulate(t.headwindMs, t.gradePct, CRR_PAVEMENT, windCoefficient(t)));
      return;
    }
    await listen("cycling_power", "cycling_power_measurement", (d) => { const p = parsePower(d); this.set("power", p.power); crank(p.crank); });
    const cp = await (await gatt.getPrimaryService(WAHOO.service)).getCharacteristic(WAHOO.control).catch(() => null);
    if (!cp) return;                                        // power only: ride without resistance control
    await cp.startNotifications().catch(() => {});
    await cp.writeValueWithResponse(WAHOO.unlock());
    let ready = false;
    this.send = async (t) => {
      const cw = windCoefficient(t);
      if (!ready) { await cp.writeValueWithResponse(WAHOO.simMode(t.totalKg, CRR_PAVEMENT, cw)); ready = true; }
      else await cp.writeValueWithResponse(WAHOO.windResistance(cw));
      await cp.writeValueWithResponse(WAHOO.grade(t.gradePct));
    };
  }

  /** Call every frame. Writes at most twice a second, one at a time, and only when something changed. */
  update(t: Terrain) {
    if (!this.send || this.busy) return;
    const now = performance.now();
    // A tailwind makes the rider faster on screen. On the trainer it would only take the resistance away and run them out of gears.
    const headwindMs = Math.max(0, t.headwindMs), grade = t.gradePct * this.difficulty, draft = this.feelDraft ? t.draft : 0, cw = windCoefficient({ ...t, draft });
    const changed = Math.abs(grade - this.last.grade) > 0.05 || Math.abs(cw - this.last.cw) > 0.01 || Math.abs(headwindMs - this.last.wind) > 0.3;
    if (now - this.last.at < 500 || (!changed && now - this.last.at < 5000)) return;
    this.last = { at: now, grade, cw, wind: headwindMs };
    this.busy = true;
    this.send({ ...t, gradePct: grade, headwindMs, draft })
      .catch((e) => console.warn("Trainer did not accept the resistance update", e))
      .finally(() => { this.busy = false; });
  }
}
