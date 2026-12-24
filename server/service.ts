import type { IncomingMessage, ServerResponse } from "node:http";
import { CURVE, grow, RIDES_KEPT, type PastRide, type Profile, type Saved } from "../src/account/profile.ts";
import { Strava, STRAVA, type Keys } from "./strava.ts";
import { Refusal, Vault } from "./vault.ts";

export interface ServiceOptions { /** Where the riders' files go. */ folder: string; keys: Keys | null; /** Another address for Strava, for the tests. */ strava?: typeof STRAVA; now?: () => number; pause?: (ms: number) => Promise<void> }
type Body = Record<string, unknown>;
const SMALL = 16 * 1024, LARGE = 8 * 1024 * 1024, isObject = (v: unknown): v is Body => !!v && typeof v === "object" && !Array.isArray(v);

/** Reads a request, giving up as soon as it is too long. */
async function bodyOf(req: IncomingMessage, most: number): Promise<Body> {
  if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) throw new Refusal(415, "This request is not in the right form.");
  const parts: Buffer[] = []; let size = Number(req.headers["content-length"] ?? 0); const tooLong = () => new Refusal(413, "That is too much to save at once."); if (size > most) throw tooLong(); size = 0;
  for await (const p of req as AsyncIterable<Buffer>) { size += p.length; if (size > most) throw tooLong(); parts.push(p); }
  let v: unknown; try { v = JSON.parse(Buffer.concat(parts).toString("utf8") || "{}"); } catch { v = null; } if (!isObject(v)) throw new Refusal(400, "This request is not in the right form."); return v;
}

const LIMITS: Record<string, [number, number]> = { weightKg: [30, 200], heightM: [1, 2.5], ftp: [40, 700], maxHr: [0, 250] }, number = (v: unknown, from: number, to: number, other = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.min(to, Math.max(from, v)) : other), text = (v: unknown, most: number) => (typeof v === "string" ? v.replace(/[\p{Cc}]/gu, " ").slice(0, most) : "");
/** Keeps only what the game knows, within sane limits. */
export function tidy(b: Body): Saved {
  const rider: Body = {}, settings: Body = {}, bests: Saved["bests"] = {}; if (isObject(b.rider)) { for (const [k, [from, to]] of Object.entries(LIMITS)) if (typeof b.rider[k] === "number" && Number.isFinite(b.rider[k])) rider[k] = number(b.rider[k], from, to); if (b.rider.name) rider.name = text(b.rider.name, 40); }
  if (isObject(b.settings)) for (const [k, v] of Object.entries(b.settings).slice(0, 80)) if (/^[a-z][a-zA-Z0-9]{0,30}$/.test(k) && k !== "constructor" && (typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && v.length <= 100))) settings[k] = v;
  if (isObject(b.bests)) for (const [k, v] of Object.entries(b.bests).slice(0, 500)) if (/^[\w-]{1,40}\/\d{1,3}$/.test(k) && Array.isArray(v) && v.length && v.length < 100 && v.every((t) => typeof t === "number" && t > 0)) bests[k] = v as number[];
  const tours = (Array.isArray(b.tours) ? b.tours : []).filter((t) => isObject(t) && typeof t.id === "string" && t.id.length <= 40 && Array.isArray(t.stages) && Array.isArray(t.teams) && Array.isArray(t.results)) as unknown as Saved["tours"]; return { rider, settings, tours, bests };
}
export function tidyRide(b: Body, now: number): PastRide {
  const id = Math.round(number(b.id, 0, now + 864e5)); if (id < 1e12) throw new Refusal(400, "This ride has no start time."); let best: PastRide["best"] = null; if (isObject(b.best)) { best = {}; for (const d of CURVE) { const w = number(b.best[d], 0, 2500); if (w > 0) best[d] = Math.round(w); } }
  return { id, name: text(b.name, 100), kind: text(b.kind, 60), seconds: number(b.seconds, 0, 864e3), meters: number(b.meters, 0, 2e6), climbed: number(b.climbed, 0, 1e5), average: number(b.average, 0, 2500), load: b.load === null ? null : number(b.load, 0, 5000), best };
}

/** The service behind /api/. It answers only this computer, and changes nothing unless the game's own page asks. */
export function createService(o: ServiceOptions) {
  const now = o.now ?? Date.now, vault = new Vault(o.folder, now), strava = new Strava(vault, o.keys, o.strava, now, o.pause);
  /** Only changes to the saved part count towards `rev`, because those are the ones a browser has to merge. */
  const change = <T>(id: string, f: (p: Profile) => T | Promise<T>, counts = false) => vault.lock(`${id}/profile`, async () => { const p = await vault.read<Profile>(id, "profile"); if (!p) throw new Refusal(404, "This rider's file is missing."); const out = await f(p); if (counts) p.rev++; await vault.write(id, "profile", p); return out; });

  async function answer(req: IncomingMessage, res: ServerResponse, url: URL, host: string): Promise<object | null> {
    const route = url.pathname.slice(5), changing = req.method !== "GET", h = req.headers, cookie = `tour-session-${host.split(":")[1] ?? "80"}`;
    if (route === "strava/callback" && !changing) { res.writeHead(302, { Location: `/#strava=${strava.answered(url.searchParams)}` }).end(); return null; }
    if (changing && (h.origin !== `http://${host}` || !h["x-tour"])) throw new Refusal(403, "This request did not come from the game.");
    if (h["sec-fetch-site"] && h["sec-fetch-site"] !== "same-origin" && h["sec-fetch-site"] !== "none") throw new Refusal(403, "This request did not come from the game.");
    const token = (h.cookie ?? "").split(/; */).find((c) => c.startsWith(`${cookie}=`))?.slice(cookie.length + 1), set = (value: string, age: number) => res.setHeader("Set-Cookie", `${cookie}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${age}`);
    const body = changing ? await bodyOf(req, ["profile", "strava/upload"].includes(route) ? LARGE : SMALL) : {}, me = await vault.who(token), session = async (id: string, name: string) => ({ rider: { id, name }, strava: await strava.state(id) });
    switch (`${req.method} ${route}`) {
      case "GET session": return me ? session(me.id, me.name) : { rider: null, strava: { keys: !!strava.keys, connected: false, auto: false } };
      case "POST signup": case "POST signin": { const q = await (route === "signup" ? vault.signUp(body.name, body.password) : vault.signIn(body.name, body.password)); if (me) await vault.signOut(me.id, me.session); set(q.token, 60 * 86400); return session(q.id, q.name); }
      case "POST signout": if (me) await vault.signOut(me.id, me.session); set("", 0); return {};
    }
    // Everything below belongs to a rider. The page names who it thinks is riding, in case somebody else signed in from another tab.
    if (!me) throw new Refusal(401, "You are not signed in any more. Go to the home screen and sign in again."); if (h["x-tour"] !== me.id && (changing || h["x-tour"])) throw new Refusal(401, `${me.name} is signed in now, from another tab.`);
    switch (`${req.method} ${route}`) {
      case "GET profile": { const p = await vault.read<Profile>(me.id, "profile"); if (!p) throw new Refusal(404, "This rider's file is missing."); return p; }
      case "PUT profile": return change(me.id, (p) => { if (body.rev !== p.rev) throw new Refusal(409, "This rider was also changed in another browser.", { profile: p }); const q = tidy(body), held = new Map(p.tours.map((t) => [t.id, t])); /* a race never gets shorter: starting over makes a new one */ q.tours = q.tours.map((t) => { const old = held.get(t.id); return old && old.results.length > t.results.length ? old : t; }); Object.assign(p, q); return { rev: p.rev + 1 }; }, true);
      case "POST rides": { const ride = tidyRide(body, now()); return change(me.id, (p) => { if (!p.rides.some((q) => q.id === ride.id)) { p.rides = [ride, ...p.rides].sort((a, b) => b.id - a.id).slice(0, RIDES_KEPT); p.curve = grow(p.curve, ride.best); } return p; }).then(({ curve, rides }) => ({ curve, rides })); }
      case "POST password": await vault.changePassword(me.id, me.name, me.session, body.old, body.password); return {};
      case "POST delete": { await vault.confirm(me.id, me.name, body.password); const note = await strava.disconnect(me.id).catch(() => ""); await vault.remove(me.id); set("", 0); return { note }; }
      case "POST strava/start": return { url: strava.start(me.id, me.session, `http://${host}`) };
      case "POST strava/finish": await strava.finish(me.id, me.session, body.state); return strava.state(me.id);
      case "POST strava/auto": await strava.setAuto(me.id, body.on === true); return strava.state(me.id);
      case "POST strava/disconnect": { const note = await strava.disconnect(me.id); return { strava: await strava.state(me.id), note }; }
      case "POST strava/upload": {
        const ride = Math.round(number(body.ride, 0, 1e14)), fit = Buffer.from(typeof body.fit === "string" ? body.fit : "", "base64"); if (ride < 1e12 || fit.length < 14 || fit.toString("latin1", 8, 12) !== ".FIT") throw new Refusal(400, "This is not a ride file.");
        const before = (await vault.read<Profile>(me.id, "profile"))?.rides.find((q) => q.id === ride)?.activity; if (before) return { state: "done", activity: before };
        return strava.upload(me.id, ride, text(body.name, 100) || "Tour of Tampa Bay", new Uint8Array(fit), (activity) => change(me.id, (p) => { const q = p.rides.find((r) => r.id === ride); if (q) q.activity = activity; }));
      }
      case "GET strava/upload": return strava.job(me.id, Number(url.searchParams.get("ride"))) ?? { state: "none" };
    }
    throw new Refusal(404, "There is nothing here.");
  }

  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = req.url ?? "/"; if (!/^\/api(\/|\?|$)/i.test(path)) return next();
    const send = (status: number, value: object) => { if (res.headersSent) return; res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }); res.end(JSON.stringify(value)); };
    const from = req.socket.remoteAddress ?? "", host = (req.headers.host ?? "").toLowerCase();
    if (!/^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(host) || !/^(::1|(::ffff:)?127\.\d+\.\d+\.\d+)$/.test(from)) { send(403, { error: "This only works on the computer the game runs on." }); return; }
    let url: URL; try { url = new URL(path, `http://${host}`); } catch { send(400, { error: "This request is not in the right form." }); return; }
    answer(req, res, url, host).then((v) => { if (v) send(200, v); }, (e) => {
      if (e instanceof Refusal) { if (e.status === 413) res.setHeader("Connection", "close"); send(e.status, { error: e.message, ...e.more }); return; }
      console.error(`The rider service failed: ${(e as Error)?.name} ${(e as NodeJS.ErrnoException)?.code ?? ""}`); send(500, { error: "Something went wrong on this computer. Try again." });
    });
  };
}
