import { baseOf, complete, differs, merge, type Base, type Curve, type PastRide, type Profile, type Saved } from "./profile";
import { sound, type Tour } from "../sim/tour";
import { store } from "./store";

const RIDER = "totb-rider-1", SETTINGS = "totb-settings-2", TOURS = "totb-stage-races", BESTS = "totb-best-times", BASE = "base", WAITING = "rides", TAKEN = "totb-taken-over", ALL = [RIDER, SETTINGS, TOURS, BESTS, `${TOURS}-damaged`, BASE, WAITING];
export interface StravaState { /** The two keys are in .env. */ keys: boolean; connected: boolean; /** Upload every ride without asking. */ auto: boolean }
interface Session { rider: { id: string; name: string } | null; strava: StravaState }
export interface UploadState { state: "none" | "working" | "done" | "duplicate" | "failed"; text?: string; activity?: string }
export class ServiceError extends Error { constructor(text: string, readonly status: number) { super(text); } }

/** A request to the small service that runs with the game on this computer. */
export async function call<T>(path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<T> {
  let r: Response; try { r = await fetch(`/api/${path}`, { method, headers: { "X-Tour": account.rider?.id ?? "none", ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60000) }); }
  catch { throw new ServiceError("The game is not answering. Check that its black window is still open.", 0); }
  const isJson = r.headers.get("content-type")?.includes("json"), data = isJson ? await r.json() : null;
  if (!r.ok || !data) throw Object.assign(new ServiceError(data?.error ?? "That did not work. Try again.", r.status), { data }); return data as T;
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v), object = (k: string) => { const v = store.json<unknown>(k, null); return isObject(v) ? v : null; };
const isTimes = (v: unknown): v is number[] => Array.isArray(v) && v.length > 0 && v.every((t) => typeof t === "number" && t > 0);
/** What can be read of this rider's data here. `lost` says that a whole part is missing or damaged, `gaps` that stage races are, so what is absent must not pass for deleted. */
function found() {
  const rider = object(RIDER), settings = object(SETTINGS), bests = object(BESTS), all = store.json<unknown>(TOURS, null), tours = (Array.isArray(all) ? all : []).filter((t) => sound(t) && typeof t.id === "string") as Tour[], gaps = !Array.isArray(all) || tours.length < all.length;
  return { saved: { rider: rider ?? {}, settings: settings ?? {}, tours, bests: Object.fromEntries(Object.entries(bests ?? {}).filter((q): q is [string, number[]] => isTimes(q[1]))) } satisfies Saved, gaps, lost: gaps || !rider || !settings || !bests };
}
/** What this browser has saved for whoever is riding now. */
export const local = (): Saved => found().saved;
const put = (q: Saved) => { store.quiet(RIDER, JSON.stringify(q.rider)); store.quiet(SETTINGS, JSON.stringify(q.settings)); store.quiet(TOURS, JSON.stringify(q.tours)); store.quiet(BESTS, JSON.stringify(q.bests)); };
const base = () => { const b = object(BASE); return b && typeof b.rev === "number" && [b.rider, b.settings, b.bests, b.tours].every(isObject) ? (b as unknown as Base) : null; }, waiting = () => { const q = store.json<PastRide[]>(WAITING, []); return Array.isArray(q) ? q : []; };
/** Something here has not reached the login. It is worked out from the data itself, so no tab can clear another's unsent changes. Data without a note of what the login held counts too: another tab has signed out, or the note is damaged. */
const unsent = () => { const b = base(), f = found(); return b ? f.lost || differs(b, f.saved) : [RIDER, SETTINGS, TOURS, BESTS].some((k) => store.get(k) !== null); };
/** Remembers what the login holds. Kept in memory whenever the data itself did not fit, so the two never disagree after a restart. */
const setBase = (b: Base) => store.quiet(BASE, JSON.stringify(b), store.spilled);

class Account {
  /** False when the game runs without its service; then there are no logins and nothing else changes. */
  service = false; rider: Session["rider"] = null; strava: StravaState = { keys: false, connected: false, auto: false }; curve: Curve = {}; rides: PastRide[] = [];
  /** Why the latest changes are not with the login yet. Empty when all is well. */
  problem = ""; private sending: Promise<void> | null = null; private timer: ReturnType<typeof setTimeout> | undefined;

  /** Finds out who is signed in. Never fails: without an answer the game goes on as it always has. */
  async begin() {
    store.onChange(() => this.later(600));
    try { await this.refresh(true); if (this.rider) await this.open(); } catch { /* no service: ride without a login */ }
  }
  private take(q: Session) { this.service = true; this.rider = q.rider; this.strava = q.strava; }
  /** Asks again who is signed in and whether Strava is connected. */
  async refresh(first = false) { const q = await call<Session>("session"); if (first || q.rider?.id === this.rider?.id) this.take(q); }

  /** Loads the rider's profile into this browser, together with anything that was not sent last time. */
  private async open() {
    store.use(this.rider!.id);
    try { await this.load(); } catch (e) { this.problem = (e as Error).message; if (!base()) { store.use(""); this.rider = null; throw e; } }
    void this.sync();
  }
  /** A request about the rider who is signed in. The answer is dropped when somebody else has taken over by then, so it never lands among their data. */
  private async ask<T>(path: string, body?: unknown, method?: string): Promise<T> {
    const id = this.rider?.id, check = () => { if (this.rider?.id !== id) throw new ServiceError("Somebody else is riding now.", 0); };
    try { const v = await call<T>(path, body, method); check(); return v; } catch (e) { check(); throw e; }
  }
  private async load() { const before = base()?.rev, p = await this.ask<Profile>("profile"); this.keep(p); this.settle(p, before); }
  /** Takes in the login's copy. Everything is read again here, because another tab may have saved something since the question was asked. */
  private settle(p: Profile, before: number | undefined) {
    const b = base(); if (b && b.rev !== before && p.rev < b.rev) return; // another tab has heard newer news
    const { saved: mine, gaps } = found(), raw = store.get(TOURS), theirs = { ...p, tours: p.tours.filter(sound) }; let known = b && p.rev >= b.rev ? b : null;
    if (gaps && raw) store.quiet(`${TOURS}-damaged`, raw); if (gaps && known) known = { ...known, tours: Object.fromEntries(mine.tours.filter((t) => t.id in known!.tours).map((t) => [t.id, known!.tours[t.id]])) };
    put(merge(known, mine, theirs)); setBase(baseOf(theirs, p.rev));
  }
  private keep(p: Pick<Profile, "curve" | "rides">) { this.curve = p.curve; this.rides = p.rides; }

  async signIn(name: string, password: string) { this.take(await call<Session>("signin", { name, password })); await this.open(); }
  /** `from` is what the new login starts with, or null for a fresh start. The browser keeps its own copy either way. */
  async signUp(name: string, password: string, from: Saved | null) {
    this.take(await call<Session>("signup", { name, password })); await this.open(); if (!from) return;
    put(from); try { localStorage.setItem(TAKEN, "1"); } catch { /* the box is simply ticked again next time */ } await this.sync();
  }
  async signOut() { await this.sync(); await call("signout", {}); this.leave(); }
  async remove(password: string) { const q = await call<{ note?: string }>("delete", { password }); this.leave(true); return q.note ?? ""; }
  /** Back to the browser's own data. Changes that never reached the login stay here for the next time this rider signs in. */
  private leave(deleted = false) {
    clearTimeout(this.timer); const clean = !unsent() && !waiting().length, was = ALL.map((k) => store.get(k));
    // The note of what the login held goes first, and nothing goes that another tab has just written. What was damaged stays, in case it can be rescued.
    if (clean || deleted) { store.remove(BASE); ALL.forEach((k, i) => { if (deleted || (store.get(k) === was[i] && !k.endsWith("-damaged"))) store.remove(k); }); }
    store.use(""); this.rider = null; this.curve = {}; this.rides = []; this.problem = ""; this.strava = { ...this.strava, connected: false, auto: false };
  }
  get takenOver() { return localStorage.getItem(TAKEN) === "1"; }

  private later(ms: number) { clearTimeout(this.timer); this.timer = setTimeout(() => void this.sync(), ms); }
  /** Sends what has changed and the rides still waiting. While one round is under way, another follows it for anything new. */
  sync(): Promise<void> {
    if (this.sending) return this.sending.then(() => (!this.problem && this.rider && (unsent() || waiting().length) ? this.sync() : undefined));
    return (this.sending = this.send().finally(() => { this.sending = null; }));
  }
  private async send() {
    clearTimeout(this.timer); if (!this.rider) return; const { id } = this.rider; let problem = ""; const attempt = async (f: () => Promise<void>) => { try { await f(); } catch (e) { problem = (e as Error).message; } };
    await attempt(() => this.sendChanges()); if (this.rider?.id === id) await attempt(() => this.sendRides()); if (this.rider?.id !== id) return; this.problem = problem;
    if (problem || unsent() || waiting().length) this.later(problem ? 30000 : 600);
  }
  private async sendChanges() {
    for (let tries = 0; tries < 5 && this.rider && unsent(); tries++) {
      const was = base(), f = found(); if (!was || f.lost) { await this.load(); continue; }
      const { rev } = was, sent = complete(was, f.saved); if (JSON.stringify(sent) !== JSON.stringify(f.saved)) put(sent);
      try { const q = await this.ask<{ rev: number }>("profile", { ...sent, rev }, "PUT"), b = base(); if (b && (b.rev === rev || q.rev > b.rev)) setBase(baseOf(sent, q.rev)); }
      catch (e) { const p = (e as { data?: { profile?: Profile } }).data?.profile; if ((e as ServiceError).status !== 409 || !p) throw e; this.settle(p, rev); }
    }
  }

  /** Adds a finished ride to the history. If the service is closed it waits in the browser. */
  async finished(ride: PastRide) { if (!this.rider) return; store.quiet(WAITING, JSON.stringify([...waiting(), ride])); await this.sync(); }
  private async sendRides() {
    for (let all = waiting(); this.rider && all.length; all = waiting()) {
      try { this.keep(await this.ask<Profile>("rides", all[0])); } catch (e) { if ((e as ServiceError).status !== 400) throw e; /* a ride the service cannot read will never get through, so it does not hold up the others */ }
      store.quiet(WAITING, JSON.stringify(waiting().filter((q) => q.id !== all[0].id)));
    }
  }

  async changePassword(old: string, password: string) { await call("password", { old, password }); }
  /** Hands Strava's answer to the service, in the tab Strava came back to. */
  async finishConnect(state: string) { this.strava = await call<StravaState>("strava/finish", { state }); }
  async setAuto(on: boolean) { this.strava = await call<StravaState>("strava/auto", { on }); }
  async disconnect() { const q = await call<{ strava: StravaState; note?: string }>("strava/disconnect", {}); this.strava = q.strava; return q.note ?? ""; }
  /** Opens Strava in a new tab, so a ride on this page is not lost, and waits for the answer. False when it does not come. */
  async connect(gone: () => boolean) {
    const tab = window.open("", "_blank"); let url: string; try { url = (await call<{ url: string }>("strava/start", {})).url; } catch (e) { tab?.close(); throw e; }
    if (!tab) throw new Error("The browser blocked the Strava page. Allow pop-ups for this page and try again."); tab.opener = null; tab.location.href = url;
    for (const end = Date.now() + 5 * 60e3; Date.now() < end && !gone(); ) { await new Promise((r) => setTimeout(r, 2000)); await this.refresh().catch(() => {}); if (this.strava.connected) return true; } return false;
  }
  /** Sends the ride file to Strava and waits until Strava has made an activity of it. */
  async upload(ride: number, name: string, fit: Uint8Array, wait = 2000): Promise<UploadState> {
    let text = ""; for (const b of fit) text += String.fromCharCode(b); let q = await call<UploadState>("strava/upload", { ride, name, fit: btoa(text) });
    for (let i = 0; q.state === "working" && i < 90; i++) { await new Promise((r) => setTimeout(r, wait)); q = await call<UploadState>(`strava/upload?ride=${ride}`); }
    if (q.activity) this.rides = this.rides.map((r) => (r.id === ride ? { ...r, activity: q.activity } : r)); return q;
  }
}
export const account = new Account();
