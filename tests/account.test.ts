import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { account, local } from "../src/account/client";
import { grow, merge, type Profile, type Saved } from "../src/account/profile";
import { store } from "../src/account/store";
import type { Tour } from "../src/sim/tour";
import { pastRide } from "../src/ui/account";
import { DEFAULTS, loadSettings, saveSettings } from "../src/ui/settings";

const tour = (id: string, stages: number, name = id) => ({ v: 1, id, name, results: Array.from({ length: stages }, () => ({})) }) as unknown as Tour, saved = (more: Partial<Saved>): Saved => ({ rider: {}, settings: {}, tours: [], bests: {}, ...more });
const kept = new Map<string, string>(), ID = "00112233445566ff", KEY = "totb-stage-races"; let full = false, up = true, session = true, profile: Profile, calls: string[] = [];
beforeEach(() => {
  kept.clear(); full = false; up = true; session = false; calls = []; profile = { v: 1, rev: 1, rider: {}, settings: {}, tours: [], bests: {}, curve: {}, rides: [] }; store.use(""); account.rider = null; account.service = false;
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error("full"); kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } });
  const reply = (v: object, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } }), who = () => ({ rider: session ? { id: ID, name: "Test" } : null, strava: { keys: false, connected: false, auto: false } });
  vi.stubGlobal("fetch", async (path: string, o: RequestInit = {}) => {
    if (path === "rider.local.json") return reply({ ftp: 111 }); if (!up) throw new TypeError("gone"); calls.push(`${o.method} ${path}`); const b = o.body ? JSON.parse(o.body as string) : {};
    if (/sign(up|in)$/.test(path)) { session = true; return reply(who()); } if (path.endsWith("signout")) { session = false; return reply({}); } if (path.endsWith("session")) return reply(who()); if (path.endsWith("rides")) { profile.rides.unshift(b); profile.rev++; return reply({ curve: {}, rides: profile.rides }); }
    if (o.method === "PUT") { if (b.rev !== profile.rev) return reply({ error: "changed", profile }, 409); const { rev, ...rest } = b; profile = { ...profile, ...rest, rev: rev + 1 }; return reply({ rev: rev + 1 }); } return reply(profile);
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("putting two copies together", () => {
  it("keeps every race, and the longer one of the same race", () => { const m = merge(saved({ tours: [tour("a", 1, "mine"), tour("b", 0), tour("c", 2, "mine")] }), saved({ tours: [tour("a", 3), tour("c", 2), tour("d", 0)] })); expect(m.tours.map((t) => `${t.name}${t.results.length}`)).toEqual(["a3", "b0", "mine2", "d0"]); });
  it("prefers choices made here and the faster time", () => { const m = merge(saved({ rider: { ftp: 250 }, bests: { x: [10, 90], y: [50] } }), saved({ rider: { ftp: 200, weightKg: 70 }, bests: { x: [12, 80], z: [5] } })); expect(m.rider).toEqual({ ftp: 250, weightKg: 70 }); expect(m.bests).toEqual({ x: [12, 80], y: [50], z: [5] }); });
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
    session = true; await account.begin(); up = false; store.set(KEY, JSON.stringify([tour("a", 2)])); await account.sync(); expect(account.problem).toMatch(/did not answer/); await account.finished({ id: 5, name: "", kind: "", seconds: 1, meters: 1, climbed: 0, average: 0, load: null, best: null });
    profile.tours = [tour("a", 1), tour("b", 0)]; profile.rev = 9; up = true; await account.begin(); await account.sync(); expect(profile.tours.map((t) => `${t.id}${t.results.length}`)).toEqual(["a2", "b0"]); expect(profile.rides.map((r) => r.id)).toEqual([5]); expect(account.problem).toBe("");
  });
  it("takes the login's copy when nothing changed here", async () => { session = true; profile.rider = { ftp: 222 }; await account.begin(); profile.rider = { ftp: 333 }; profile.rev = 4; await account.begin(); expect((await loadSettings()).ftp).toBe(333); await account.sync(); expect(calls.some((c) => c.startsWith("PUT"))).toBe(false); });
  it("rides on from memory when the browser is full", async () => { session = true; profile.tours = [tour("a", 1)]; full = true; await account.begin(); expect(local().tours.length).toBe(1); expect(() => store.set(KEY, "[]")).toThrow(); });
});
