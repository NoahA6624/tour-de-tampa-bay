import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { account, local } from "../src/account/client";
import { baseOf, grow, merge, type Profile, type Saved } from "../src/account/profile";
import { store } from "../src/account/store";
import type { Tour } from "../src/sim/tour";
import { pastRide } from "../src/ui/account";
import { DEFAULTS, loadSettings, saveSettings } from "../src/ui/settings";

const tour = (id: string, stages: number, name = id) => ({ v: 1, id, name, results: Array.from({ length: stages }, () => ({})) }) as unknown as Tour, saved = (more: Partial<Saved>): Saved => ({ rider: {}, settings: {}, tours: [], bests: {}, ...more });
const kept = new Map<string, string>(), ID = "00112233445566ff", KEY = "totb-stage-races"; let hold: Record<string, Promise<void>> = {}, full = false, up = true, session = true, profile: Profile, calls: string[] = [];
beforeEach(() => {
  kept.clear(); hold = {}; full = false; up = true; session = false; calls = []; profile = { v: 1, rev: 1, rider: {}, settings: {}, tours: [], bests: {}, curve: {}, rides: [] }; store.use(""); account.rider = null; account.service = false;
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error("full"); kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } });
  const reply = (v: object, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } }), who = () => ({ rider: session ? { id: ID, name: "Test" } : null, strava: { keys: false, connected: false, auto: false } });
  const answer = (path: string, o: RequestInit = {}) => {
    if (path === "rider.local.json") return reply({ ftp: 111 }); if (!up) throw new TypeError("gone"); calls.push(`${o.method} ${path}`); const b = o.body ? JSON.parse(o.body as string) : {};
    if (/sign(up|in)$/.test(path)) { session = true; return reply(who()); } if (path.endsWith("signout")) { session = false; return reply({}); } if (path.endsWith("session")) return reply(who()); if (path.endsWith("rides")) { profile.rides.unshift(b); return reply({ curve: {}, rides: profile.rides }); }
    if (o.method === "PUT") { if (b.rev !== profile.rev) return reply({ error: "changed", profile }, 409); const { rev, ...rest } = b; profile = { ...profile, ...rest, rev: rev + 1 }; return reply({ rev: rev + 1 }); } return reply(profile);
  };
  vi.stubGlobal("fetch", async (path: string, o: RequestInit = {}) => { const r = answer(path, o); await hold[`${o.method} ${path}`]; return r; });
});
afterEach(() => { vi.unstubAllGlobals(); });
const past = (id: number) => ({ id, name: "", kind: "", seconds: 1, meters: 1, climbed: 0, average: 0, load: null, best: null });

describe("putting two copies together", () => {
  it("keeps every race, and the longer one of the same race", () => { const m = merge(null, saved({ tours: [tour("a", 1, "mine"), tour("b", 0), tour("c", 2, "mine")] }), saved({ tours: [tour("a", 3), tour("c", 2), tour("d", 0)] })); expect(m.tours.map((t) => `${t.name}${t.results.length}`)).toEqual(["a3", "b0", "mine2", "d0"]); });
  it("carries over only what was changed on each side", () => {
    const was = saved({ rider: { ftp: 200, weightKg: 70 }, settings: { bike: "s5", graph: true }, bests: { x: [10, 90] } }), m = merge(baseOf(was, 1), { ...was, settings: { bike: "s5", graph: false }, bests: { x: [10, 90], y: [50] } }, saved({ rider: { ftp: 300, weightKg: 70 }, settings: { bike: "foil-rc", graph: true }, bests: { x: [12, 80] } }));
    expect(m).toEqual({ rider: { ftp: 300, weightKg: 70 }, settings: { bike: "foil-rc", graph: false }, tours: [], bests: { x: [12, 80], y: [50] } });
  });
  it("deletes a race when either side did, unless the other has ridden on", () => {
    const was = baseOf(saved({ tours: ["a", "b", "c", "d"].map((id) => tour(id, 1)) }), 1), m = merge(was, saved({ tours: [tour("a", 1), tour("b", 2)] }), saved({ tours: [tour("c", 1), tour("d", 2)] })); expect(m.tours.map((t) => `${t.id}${t.results.length}`)).toEqual(["b2", "d2"]);
  });
  it("only ever raises the power curve", () => { expect(grow({ 5: 500, 60: 300 }, { 5: 450, 60: 320, 300: 200 })).toEqual({ 5: 500, 60: 320, 300: 200 }); expect(grow({ 5: 500 }, null)).toEqual({ 5: 500 }); });
  it("leaves arrow key watts out of the bests", () => { const samples = Array.from({ length: 90 }, (_, t) => ({ t, lat: 0, lon: 0, alt: 0, dist: t, speed: 1, power: 200, cadence: null, hr: null })), o = { id: 1, name: "", kind: "", seconds: 90, meters: 90, climbed: 0, samples, ftp: 200 }; expect(pastRide({ ...o, real: true }).best).toEqual({ 5: 200, 60: 200 }); expect(pastRide({ ...o, real: false }).best).toBeNull(); });
});

describe("the browser's own data", () => {
  it("is copied into a new login and never touched", async () => {
    saveSettings({ ...DEFAULTS, ftp: 260, bike: "s5" }); store.set(KEY, JSON.stringify([tour("a", 1)])); const before = new Map(kept); await account.begin(); expect(account.service).toBe(true); await account.signUp("Test", "password", local());
    expect(profile.rider.ftp).toBe(260); expect(profile.tours.length).toBe(1); const s = await loadSettings(); expect(s.bike).toBe("s5"); saveSettings({ ...s, ftp: 300 }); store.set(KEY, "[]"); await account.sync(); expect(profile.rider.ftp).toBe(300); expect(profile.tours).toEqual([]); for (const [k, v] of before) expect(kept.get(k)).toBe(v);
    await account.signOut(); expect([...kept.keys()].some((k) => k.includes(ID))).toBe(false); expect((await loadSettings()).ftp).toBe(260); expect(account.takenOver).toBe(true);
  });
  it("starts fresh when asked, without the private file's numbers", async () => { saveSettings({ ...DEFAULTS, ftp: 260 }); await account.begin(); await account.signUp("Test", "password", null); expect((await loadSettings()).ftp).toBe(DEFAULTS.ftp); await account.signOut(); expect((await loadSettings()).ftp).toBe(260); });
  it("plays on exactly as before without the service", async () => { up = false; await account.begin(); expect(account.service).toBe(false); expect((await loadSettings()).ftp).toBe(111); saveSettings({ ...DEFAULTS, ftp: 240 }); expect(JSON.parse(kept.get("totb-rider-1")!).ftp).toBe(240); });
});

describe("staying in step", () => {
  it("holds on to changes and rides while the service is away, then merges them", async () => {
    session = true; await account.begin(); up = false; store.set(KEY, JSON.stringify([tour("a", 2)])); await account.sync(); expect(account.problem).toMatch(/not answering/); await account.finished({ id: 5, name: "", kind: "", seconds: 1, meters: 1, climbed: 0, average: 0, load: null, best: null });
    profile.tours = [tour("a", 1), tour("b", 0)]; profile.rev = 9; up = true; await account.begin(); await account.sync(); expect(profile.tours.map((t) => `${t.id}${t.results.length}`)).toEqual(["a2", "b0"]); expect(profile.rides.map((r) => r.id)).toEqual([5]); expect(account.problem).toBe("");
  });
  it("takes the login's copy when nothing changed here", async () => { session = true; profile.rider = { ftp: 222 }; await account.begin(); profile.rider = { ftp: 333 }; profile.rev = 4; await account.begin(); expect((await loadSettings()).ftp).toBe(333); await account.sync(); expect(calls.some((c) => c.startsWith("PUT"))).toBe(false); });
  it("rides on from memory when the browser is full", async () => { session = true; profile.tours = [tour("a", 1)]; full = true; await account.begin(); expect(local().tours.length).toBe(1); expect(() => store.set(KEY, "[]")).toThrow(); });
  it("tries a ride again that could not be sent, and only then clears the warning", async () => {
    session = true; await account.begin(); await account.sync(); up = false; await account.finished(past(5)); expect(account.problem).not.toBe(""); up = true; store.set("totb-settings-2", '{"graph":false}'); await account.sync(); expect(profile.rides.map((r) => r.id)).toEqual([5]); expect(account.problem).toBe("");
    vi.useFakeTimers(); try { up = false; await account.finished(past(6)); up = true; await vi.advanceTimersByTimeAsync(31000); expect(profile.rides.map((r) => r.id)).toEqual([6, 5]); expect(account.problem).toBe(""); } finally { vi.useRealTimers(); }
  });
  it("does not bring back a deleted race because of a ride", async () => { session = true; profile.tours = [tour("a", 1)]; await account.begin(); await account.finished(past(5)); profile.rev++; store.set(KEY, "[]"); await account.sync(); expect(profile.tours).toEqual([]); expect(local().tours).toEqual([]); });
  it("leaves a change from another browser alone, also when this tab saves its settings later", async () => {
    session = true; profile.rider = { ftp: 200 }; await account.begin(); const s = await loadSettings(); profile.rider = { ftp: 300 }; profile.rev++; store.set(KEY, JSON.stringify([tour("a", 2)])); await account.sync(); expect(profile.rider.ftp).toBe(300); s.graph = !s.graph; saveSettings(s); await account.sync(); expect(profile.rider.ftp).toBe(300); expect(profile.settings.graph).toBe(s.graph);
  });
  it("does not take damaged races for deleted ones", async () => { session = true; profile.tours = [tour("a", 1)]; await account.begin(); kept.set(`totb-login-${ID}/${KEY}`, "[{"); await account.sync(); expect(profile.tours.length).toBe(1); expect(local().tours.length).toBe(1); expect(kept.get(`totb-login-${ID}/${KEY}-damaged`)).toBe("[{"); });
});

describe("two tabs", () => {
  /** A second tab: its own copy of the code, with the same browser storage. */
  const tab = async () => { vi.resetModules(); const a = await import("../src/account/client"), b = await import("../src/account/store"); return { account: a.account, store: b.store }; }, gate = () => { let open = () => {}; const shut = new Promise<void>((r) => { open = r; }); return { shut, open }; }, stages = () => profile.tours.map((t) => t.results.length);
  beforeEach(() => { session = true; profile.tours = [tour("a", 1)]; });
  it("keeps a stage saved in one while the other is opening", async () => {
    const one = await tab(); await one.account.begin(); await one.account.sync(); const door = gate(); hold["GET /api/profile"] = door.shut; const two = await tab(), opening = two.account.begin(); await new Promise((r) => setTimeout(r, 10));
    one.store.set(KEY, JSON.stringify([tour("a", 2)])); door.open(); await opening; await two.account.sync(); await one.account.sync(); expect(stages()).toEqual([2]); expect(JSON.parse(one.store.get(KEY)!)[0].results.length).toBe(2);
  });
  it("keeps a stage saved in one while the other is sending", async () => {
    const one = await tab(); await one.account.begin(); await one.account.sync(); const two = await tab(); await two.account.begin(); await two.account.sync(); const door = gate(); hold["PUT /api/profile"] = door.shut;
    two.store.set("totb-settings-2", '{"graph":false}'); const sending = two.account.sync(); await new Promise((r) => setTimeout(r, 10)); one.store.set(KEY, JSON.stringify([tour("a", 2)])); door.open(); await sending; await one.account.sync(); expect(stages()).toEqual([2]); expect(profile.settings.graph).toBe(false);
  });
});
