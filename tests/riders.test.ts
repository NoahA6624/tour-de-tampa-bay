import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveConfig } from "vite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { riders } from "../server/plugin";
import { createService, tidy } from "../server/service";
import type { Keys } from "../server/strava";
import { cleanName, Vault } from "../server/vault";
import { fakeStrava } from "./fakestrava";

const folder = mkdtempSync(join(tmpdir(), "riders-")); let strava: Awaited<ReturnType<typeof fakeStrava>>, now = Date.now(), ip = 0; const servers: Server[] = [];
async function serve(dir: string, keys: Keys | null = { id: "1", secret: "test-secret" }) { const s = createServer((req, res) => createdFor(req, res, () => { res.writeHead(418).end(); })), createdFor = createService({ folder: dir, keys, strava, now: () => now, pause: () => new Promise((r) => setTimeout(r, 1)) }); await new Promise<void>((r) => s.listen(0, "127.0.0.1", r)); servers.push(s); return (s.address() as AddressInfo).port; }
let port = 0; beforeAll(async () => { strava = await fakeStrava(); strava.play.clock = () => now; port = await serve(folder); });
beforeEach(() => { Object.assign(strava.play, { upload: "ok", looks: 2, scope: "read,activity:write", refuse: false, lasts: 6 * 3600 }); strava.seen.length = 0; });
afterAll(async () => { for (const s of servers) await new Promise((r) => { s.closeAllConnections(); s.close(r); }); await strava.close(); rmSync(folder, { recursive: true, force: true }); });

/** A browser with its own cookie. */
class Browser {
  cookie = ""; id = "none"; raw = ""; constructor(readonly at = port) {}
  send(path: string, body?: unknown, headers: Record<string, string | undefined> = {}, method = body === undefined ? "GET" : "POST"): Promise<{ status: number; data: any; headers: Record<string, any> }> {
    const h: Record<string, string | undefined> = { Host: `localhost:${this.at}`, Cookie: this.cookie || undefined, "X-Tour": this.id, ...(body === undefined ? {} : { Origin: `http://localhost:${this.at}`, "Content-Type": "application/json" }), ...headers };
    return new Promise((ok, no) => { const r = request({ host: "127.0.0.1", port: this.at, path, method, headers: Object.fromEntries(Object.entries(h).filter(([, v]) => v !== undefined)) as Record<string, string> }, (res) => { let t = ""; res.on("data", (d) => { t += d; }); res.on("end", () => { const c = res.headers["set-cookie"]?.[0]; if (c) { this.raw = c; this.cookie = c.split(";")[0]; } let data: any = null; try { data = JSON.parse(t); } catch { /* no body */ } if (data?.rider?.id) this.id = data.rider.id; ok({ status: res.statusCode!, data, headers: res.headers }); }); }); r.on("error", no); if (body !== undefined) r.write(typeof body === "string" ? body : JSON.stringify(body)); r.end(); });
  }
}
const PASS = "correct horse", join1 = async (name = `Rider ${++ip}`, at = port) => { const b = new Browser(at), r = await b.send("/api/signup", { name, password: PASS }); expect(r.status, r.data?.error).toBe(200); return b; };
const connect = async (b: Browser) => { const { data } = await b.send("/api/strava/start", {}), asked = new URL(data.url), state = asked.searchParams.get("state")!, back = await fetch(data.url, { redirect: "manual" }), to = new URL(back.headers.get("location")!), landed = await b.send(to.pathname + to.search, undefined, { Cookie: undefined, "Sec-Fetch-Site": "cross-site" }); return { asked, state, landed, done: await b.send("/api/strava/finish", { state }) }; };
const START = 1.75e12, FIT = Buffer.concat([Buffer.from([14, 32, 0, 0, 0, 0, 0, 0]), Buffer.from(".FIT"), Buffer.alloc(20)]).toString("base64"), ride = (id = START, more = {}) => ({ id, name: "North Loop", kind: "Free ride", seconds: 1500, meters: 12000, climbed: 40, average: 180, load: 30, best: { 5: 600, 60: 300, 300: 250, 1200: 220 }, ...more });
const settle = async (b: Browser, id = START) => { for (let i = 0; i < 200; i++) { const { data } = await b.send(`/api/strava/upload?ride=${id}`); if (data.state !== "working") return data; await new Promise((r) => setTimeout(r, 5)); } throw new Error("never settled"); };

describe("logins", () => {
  it("signs up, remembers the rider, signs out and in again", async () => {
    const b = await join1("Ana"); expect(b.raw).toMatch(/HttpOnly; SameSite=Strict/); expect((await b.send("/api/session")).data.rider.name).toBe("Ana");
    const cookie = b.cookie; await b.send("/api/signout", {}); b.cookie = cookie; expect((await b.send("/api/session")).data.rider).toBeNull();
    expect((await b.send("/api/signin", { name: " ana ", password: PASS })).data.rider.name).toBe("Ana"); expect((await b.send("/api/profile")).data).toMatchObject({ v: 1, rev: 1, tours: [], rides: [] });
  });
  it("keeps neither the password nor the session where anybody could read it", async () => {
    const b = await join1(), text = readFileSync(join(folder, b.id, "login.json"), "utf8"); expect(text).not.toContain(PASS); expect(text).not.toContain(b.cookie.split(".")[1]); expect(readdirSync(join(folder, b.id)).sort()).toEqual(["login.json", "profile.json"]);
  });
  it("answers a wrong password and an unknown name alike, and slows down guessing", async () => {
    await join1("Bo"); const b = new Browser(), wrong = await b.send("/api/signin", { name: "Bo", password: "wrong wrong" }), unknown = await b.send("/api/signin", { name: "Nobody", password: "wrong wrong" }); expect(wrong.status).toBe(403); expect(unknown.data.error).toBe(wrong.data.error);
    const more = await Promise.all(Array.from({ length: 5 }, () => b.send("/api/signin", { name: "Bo", password: "wrong wrong" }))); expect(more.filter((r) => r.status === 429).length).toBe(3);
    expect((await b.send("/api/signin", { name: "Bo", password: PASS })).status).toBe(429); now += 61e3; expect((await b.send("/api/signin", { name: "Bo", password: PASS })).status).toBe(200);
  });
  it("turns away names that are taken, empty or shaped like paths, and short passwords", async () => {
    await join1("Cleo"); const b = new Browser(); expect((await b.send("/api/signup", { name: "CLEO", password: PASS })).status).toBe(409); const before = readdirSync(folder).length;
    for (const name of ["", "..", "../x", "a/b", "a\\b", "C:\\x", "a\0b", "<b>x", "x".repeat(25), 7, null]) expect((await b.send("/api/signup", { name, password: PASS })).status, String(name)).toBe(400);
    expect((await b.send("/api/signup", { name: "Dee", password: "short" })).status).toBe(400); expect(readdirSync(folder).length).toBe(before); expect(readdirSync(folder).every((n) => /^[0-9a-f]{16}$/.test(n))).toBe(true); expect(cleanName("  José  O'Neil-Smith ")).toBe("José O'Neil-Smith");
  });
  it("lets only one of two sign-ups for the same name through", async () => { const all = await Promise.all([0, 1].map(() => new Browser().send("/api/signup", { name: "Twin", password: PASS }))); expect(all.map((r) => r.status).sort()).toEqual([200, 409]); });
  it("changes the password and signs other browsers out", async () => {
    const a = await join1("Eli"), b = new Browser(); await b.send("/api/signin", { name: "Eli", password: PASS }); expect((await a.send("/api/password", { old: "not this one", password: "another pass" })).status).toBe(403); expect((await a.send("/api/password", { old: PASS, password: "another pass" })).status).toBe(200);
    expect((await b.send("/api/session")).data.rider).toBeNull(); expect((await a.send("/api/session")).data.rider.name).toBe("Eli"); expect((await b.send("/api/signin", { name: "Eli", password: "another pass" })).status).toBe(200);
  });
  it("deletes a login only with its password, and leaves nothing behind", async () => {
    const b = await join1("Flo"), id = b.id; expect((await b.send("/api/delete", { password: "wrong wrong" })).status).toBe(403); expect(readdirSync(folder)).toContain(id); expect((await b.send("/api/delete", { password: PASS })).status).toBe(200); expect(readdirSync(folder).some((n) => n.includes(id) || n.startsWith("deleted"))).toBe(false); expect((await b.send("/api/profile")).status).toBe(401);
  });
  it("forgets a session after two months", async () => { const b = await join1(); now += 61 * 864e5; expect((await b.send("/api/session")).data.rider).toBeNull(); });
});

describe("who may ask", () => {
  it("refuses other sites, other computers' names and requests without the header", async () => {
    const b = await join1(), save = { rev: 1, rider: { ftp: 300 } }, put = (h: Record<string, string | undefined>) => b.send("/api/profile", save, h, "PUT").then((r) => r.status);
    expect(await put({ Origin: "http://evil.example" })).toBe(403); expect(await put({ Origin: "http://localhost:3000" })).toBe(403); expect(await put({ Origin: undefined })).toBe(403); expect(await put({ "X-Tour": undefined })).toBe(403); expect(await put({ Host: "evil.example" })).toBe(403); expect(await put({ Host: `evil.localhost:${port}` })).toBe(403); expect(await put({ "Content-Type": "text/plain" })).toBe(415);
    expect((await b.send("/api/profile", undefined, { "Sec-Fetch-Site": "same-site" })).status).toBe(403); expect((await b.send("/api/profile")).data.rev).toBe(1); expect(await put({})).toBe(200);
    const r = await b.send("/api/session", undefined, { Origin: "http://localhost:3000" }); expect(Object.keys(r.headers).some((k) => k.startsWith("access-control"))).toBe(false); expect(r.headers["cache-control"]).toBe("no-store");
  });
  it("stops at large requests, unknown addresses and pages that think somebody else is riding", async () => {
    const b = await join1(); expect((await b.send("/api/signin", { name: "x".repeat(20000) })).status).toBe(413); expect((await b.send("/api/nothing")).status).toBe(404); expect((await b.send("/index.html")).status).toBe(418); expect((await b.send("/api/rides", ride(), { "X-Tour": "0123456789abcdef" })).status).toBe(401); expect((await new Browser().send("/api/profile")).status).toBe(401);
    const c = new Browser(); c.cookie = `tour-session-${port}=../../x.${"0".repeat(64)}`; expect((await c.send("/api/session")).data.rider).toBeNull();
  });
});

describe("private files", () => {
  it("stay off the development server, along with everything Vite hides by itself", async () => { const deny = async (plugins: ReturnType<typeof riders>[]) => (await resolveConfig({ configFile: false, envFile: false, plugins }, "serve")).server.fs.deny; const ours = await deny([riders()]); expect(ours).toEqual([...(await deny([])), "**/accounts/**"]); });
  it("are written by one copy of the game at a time, and a lock left by a crash is cleared", async () => {
    const b = await join1(), id = b.id, a = [new Vault(folder), new Vault(folder)]; let n = 0; await Promise.all(Array.from({ length: 12 }, (_, i) => a[i % 2].lock(`${id}/profile`, async () => { const p = (await a[i % 2].read<Record<string, number>>(id, "profile"))!; await new Promise((r) => setTimeout(r, 2)); await a[i % 2].write(id, "profile", { ...p, n: (p.n ?? 0) + 1 }); n++; }))); expect(n).toBe(12); expect((await a[0].read<Record<string, number>>(id, "profile"))!.n).toBe(12);
    writeFileSync(join(folder, id, "profile.lock"), "999999999 left"); expect(await a[0].lock(`${id}/profile`, async () => "in")).toBe("in"); expect(readdirSync(join(folder, id))).not.toContain("profile.lock");
  });
  it("survive a request with an impossible Host", async () => { const b = new Browser(); expect((await b.send("/api/session", undefined, { Host: "localhost:99999" })).status).toBe(400); expect((await b.send("/api/session")).status).toBe(200); });
});

describe("profiles", () => {
  const tour = { v: 1, id: "7", stages: [{}], teams: [{ riders: [] }], results: [], tired: [] };
  it("saves what the game sends and notices a change from another browser", async () => {
    const b = await join1("Gus"); expect((await b.send("/api/profile", { rev: 1, rider: { ftp: 260, weightKg: 70 }, settings: { bike: "s5", graph: true }, tours: [tour], bests: { "north-loop/1": [10, 20] } }, {}, "PUT")).data.rev).toBe(2);
    const c = new Browser(); await c.send("/api/signin", { name: "Gus", password: PASS }); expect((await c.send("/api/profile")).data).toMatchObject({ rev: 2, rider: { ftp: 260 }, settings: { bike: "s5" }, tours: [tour], bests: { "north-loop/1": [10, 20] } }); const clash = await c.send("/api/profile", { rev: 1 }, {}, "PUT"); expect(clash.status).toBe(409); expect(clash.data.profile.rider.ftp).toBe(260);
  });
  it("never swaps a stage race for a shorter copy", async () => { const b = await join1(), race = (n: number) => ({ ...tour, results: Array.from({ length: n }, () => ({ rows: [{}] })) }); await b.send("/api/profile", { rev: 1, tours: [race(2)] }, {}, "PUT"); await b.send("/api/profile", { rev: 2, tours: [race(1)] }, {}, "PUT"); expect((await b.send("/api/profile")).data.tours).toEqual([race(2)]); });
  it("drops what does not belong and holds numbers within limits", () => { const p = tidy({ rider: { ftp: 9999, weightKg: "70", other: 1, name: "You" }, settings: { bike: "s5", deep: { a: 1 }, __proto__: 1, constructor: "x" }, tours: [tour, 5, { id: 3 }], bests: { "a/1": [1], "../x": [1], "b/1": ["x"] } }); expect(p).toEqual({ rider: { ftp: 700, name: "You" }, settings: { bike: "s5" }, tours: [tour], bests: { "a/1": [1] } }); });
  it("keeps a history once per ride and grows the best power, but not from the arrow keys", async () => {
    const b = await join1(); await b.send("/api/rides", ride()); await b.send("/api/rides", ride()); await b.send("/api/rides", ride(START + 1, { best: { 5: 500, 60: 350 } })); const { data } = await b.send("/api/rides", ride(START + 2, { best: null, average: 900 })); expect(data.rides.map((r: { id: number }) => r.id - START)).toEqual([2, 1, 0]); expect(data.curve).toEqual({ 5: 600, 60: 350, 300: 250, 1200: 220 });
    await Promise.all(Array.from({ length: 12 }, (_, i) => b.send("/api/rides", ride(START + 10 + i)))); expect((await b.send("/api/profile")).data.rides.length).toBe(15); expect((await b.send("/api/profile")).data.rev).toBe(1);
  });
});

describe("Strava", () => {
  it("connects with the right scope, and keeps the tokens to itself", async () => {
    const b = await join1(), { asked, state, landed, done } = await connect(b); expect(asked.pathname).toBe("/oauth/authorize"); expect(Object.fromEntries(asked.searchParams)).toMatchObject({ client_id: "1", response_type: "code", scope: "read,activity:write", redirect_uri: `http://localhost:${port}/api/strava/callback` });
    expect(landed.status).toBe(302); expect(landed.headers.location).toBe(`/#strava=${state}`); expect(done.data).toEqual({ keys: true, connected: true, auto: false }); expect(JSON.stringify([(await b.send("/api/session")).data, (await b.send("/api/profile")).data])).not.toMatch(/access-|refresh-|test-secret/);
    expect((await b.send("/api/strava/auto", { on: true })).data.auto).toBe(true);
  });
  it("refuses an answer that belongs to somebody else, is made up, is old or is used twice", async () => {
    const a = await join1(), b = await join1(), { data } = await a.send("/api/strava/start", {}), state = new URL(data.url).searchParams.get("state")!; expect((await a.send("/api/strava/callback?state=made-up&code=x")).headers.location).toBe("/#strava=unknown"); await a.send(`/api/strava/callback?state=${state}&code=code-1&scope=read,activity:write`);
    expect((await b.send("/api/strava/finish", { state })).status).toBe(403); expect((await b.send("/api/strava/finish", { state: "unknown" })).status).toBe(403); expect(strava.seen.length).toBe(0); expect((await a.send("/api/strava/finish", { state })).status).toBe(200); expect((await a.send("/api/strava/finish", { state })).status).toBe(403);
    const late = new URL((await a.send("/api/strava/start", {})).data.url).searchParams.get("state")!; now += 11 * 60e3; expect((await a.send("/api/strava/finish", { state: late })).status).toBe(403);
  });
  it("explains a no, and a yes without permission to upload", async () => {
    const b = await join1(), state = new URL((await b.send("/api/strava/start", {})).data.url).searchParams.get("state")!; await b.send(`/api/strava/callback?state=${state}&error=access_denied`); expect((await b.send("/api/strava/finish", { state })).data.error).toMatch(/did not allow/);
    strava.play.scope = "read"; const { done } = await connect(b); expect(done.data.error).toMatch(/permission/); expect((await b.send("/api/session")).data.strava.connected).toBe(false);
  });
  it("uploads a ride as a virtual ride, waits for the activity and never sends it twice", async () => {
    const b = await join1(); await connect(b); await b.send("/api/rides", ride()); expect((await b.send("/api/strava/upload", { ride: START, name: "Tour of Tampa Bay: North Loop", fit: FIT })).data.state).toBe("working"); await b.send("/api/strava/upload", { ride: START, name: "x", fit: FIT }); expect(await settle(b)).toEqual({ state: "done", activity: "9007199254740993" });
    const sent = strava.seen.filter((q) => q.path === "POST /api/v3/uploads"); expect(sent.length).toBe(1); for (const t of ["VirtualRide", "tour-of-tampa-bay-", "North Loop", "\r\nfit\r\n", ".FIT"]) expect(sent[0].body).toContain(t); expect(sent[0].auth).toMatch(/^Bearer access-/);
    await vi.waitFor(async () => expect((await b.send("/api/profile")).data.rides[0].activity).toBe("9007199254740993"));
  });
  it("says so when a ride is already there, cannot be read, or Strava is busy", async () => {
    const b = await join1(); await connect(b); const go = async (id: number) => { const r = await b.send("/api/strava/upload", { ride: id, name: "x", fit: FIT }); return r.status === 200 ? settle(b, id) : r; };
    strava.play.upload = "duplicate"; expect(await go(START)).toMatchObject({ state: "duplicate", activity: "123" }); strava.play.upload = "bad"; expect(await go(START + 1)).toEqual({ state: "failed", text: "Strava could not use this ride: The file is malformed." }); strava.play.upload = "busy"; expect((await go(START + 1)).data.error).toMatch(/15 minutes/); strava.play.upload = "ok"; expect((await go(START + 1)).state).toBe("done");
    expect((await b.send("/api/strava/upload", { ride: START + 3, name: "x", fit: "aGk=" })).status).toBe(400);
  });
  it("renews old tokens once, saves the new ones, and lets go when Strava says no", async () => {
    const b = await join1(); await connect(b); const read = () => JSON.parse(readFileSync(join(folder, b.id, "strava.json"), "utf8")), before = read(); now += 7 * 3600e3; strava.seen.length = 0;
    await Promise.all([START, START + 1].map((id) => b.send("/api/strava/upload", { ride: id, name: "x", fit: FIT }))); await settle(b); await settle(b, START + 1); expect(strava.seen.filter((q) => q.path === "POST /oauth/token").length).toBe(1); expect(read().refresh).not.toBe(before.refresh);
    now += 7 * 3600e3; strava.play.refuse = true; expect((await b.send("/api/strava/upload", { ride: START + 2, name: "x", fit: FIT })).data.error).toMatch(/no longer accepts/); expect((await b.send("/api/session")).data.strava.connected).toBe(false);
  });
  it("shows as disconnected after Strava refuses", async () => { const b = await join1(); await connect(b); await b.send("/api/strava/auto", { on: true }); strava.play.upload = "forbidden"; expect((await b.send("/api/strava/upload", { ride: START, name: "x", fit: FIT })).data.error).toMatch(/Connect it again/); expect((await b.send("/api/session")).data.strava.connected).toBe(false); strava.play.upload = "ok"; await connect(b); expect((await b.send("/api/session")).data.strava).toEqual({ keys: true, connected: true, auto: true }); });
  it("tells Strava when a rider disconnects", async () => { const b = await join1(); await connect(b); expect((await b.send("/api/strava/disconnect", {})).data).toEqual({ strava: { keys: true, connected: false, auto: false }, note: "" }); const q = strava.seen.at(-1)!; expect(q.path).toBe("POST /oauth/revoke"); expect(q.auth).toBe(`Basic ${Buffer.from("1:test-secret").toString("base64")}`); expect(q.body).toContain("token=refresh-"); expect(readdirSync(join(folder, b.id))).not.toContain("strava.json"); });
  it("does without the two keys, and spots wrong ones", async () => {
    const dir = join(folder, "0".repeat(15) + "x"), none = await join1("Hal", await serve(dir, null)); expect((await none.send("/api/session")).data.strava).toEqual({ keys: false, connected: false, auto: false }); expect((await none.send("/api/strava/start", {})).data.error).toMatch(/not set up/); expect((await none.send("/api/strava/upload", { ride: START, name: "x", fit: FIT })).status).toBe(409);
    const wrong = await join1("Ida", await serve(dir, { id: "1", secret: "nope" })); expect((await connect(wrong)).done.data.error).toMatch(/keys in .env/);
  });
});
