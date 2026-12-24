import { merge, type Curve, type PastRide, type Profile, type Saved } from "./profile";
import type { Tour } from "../sim/tour";
import { store } from "./store";

const RIDER = "totb-rider-1", SETTINGS = "totb-settings-2", TOURS = "totb-stage-races", BESTS = "totb-best-times", META = "sync", WAITING = "rides", TAKEN = "totb-taken-over", ALL = [RIDER, SETTINGS, TOURS, BESTS, `${TOURS}-damaged`, META, WAITING];
export interface StravaState { /** The two keys are in .env. */ keys: boolean; connected: boolean; /** Upload every ride without asking. */ auto: boolean }
interface Session { rider: { id: string; name: string } | null; strava: StravaState }
export interface UploadState { state: "none" | "working" | "done" | "duplicate" | "failed"; text?: string; activity?: string }
interface Meta { rev: number; dirty: boolean }
export class ServiceError extends Error { constructor(text: string, readonly status: number) { super(text); } }

/** A request to the small service that runs with the game on this computer. */
export async function call<T>(path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<T> {
  let r: Response; try { r = await fetch(`/api/${path}`, { method, headers: { "X-Tour": account.rider?.id ?? "none", ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60000) }); }
  catch { throw new ServiceError("The game's own window did not answer. Check that it is still open.", 0); }
  const isJson = r.headers.get("content-type")?.includes("json"), data = isJson ? await r.json() : null;
  if (!r.ok || !data) throw Object.assign(new ServiceError(data?.error ?? "That did not work. Try again.", r.status), { data }); return data as T;
}

const listed = (t: Tour[]) => (Array.isArray(t) ? t : []);
/** What this browser has saved for whoever is riding now. */
export const local = (): Saved => ({ rider: store.json(RIDER, {}), settings: store.json(SETTINGS, {}), tours: listed(store.json<Tour[]>(TOURS, [])), bests: store.json(BESTS, {}) });
const put = (q: Saved) => { store.quiet(RIDER, JSON.stringify(q.rider)); store.quiet(SETTINGS, JSON.stringify(q.settings)); store.quiet(TOURS, JSON.stringify(q.tours)); store.quiet(BESTS, JSON.stringify(q.bests)); };
const meta = () => store.json<Meta | null>(META, null), mark = (m: Meta) => store.quiet(META, JSON.stringify(m));

class Account {
  /** False when the game runs without its service; then there are no logins and nothing else changes. */
  service = false; rider: Session["rider"] = null; strava: StravaState = { keys: false, connected: false, auto: false }; curve: Curve = {}; rides: PastRide[] = [];
  /** Why the latest changes are not with the login yet. Empty when all is well. */
  problem = ""; private changes = 0; private sending: Promise<void> | null = null; private timer: ReturnType<typeof setTimeout> | undefined;

  /** Finds out who is signed in. Never fails: without an answer the game goes on as it always has. */
  async begin() {
    store.onChange(() => { this.changes++; mark({ rev: meta()?.rev ?? 0, dirty: true }); this.later(600); });
    try { await this.refresh(true); if (this.rider) await this.open(); } catch { /* no service: ride without a login */ }
  }
  private take(q: Session) { this.service = true; this.rider = q.rider; this.strava = q.strava; }
  /** Asks again who is signed in and whether Strava is connected. */
  async refresh(first = false) { const q = await call<Session>("session"); if (first || q.rider?.id === this.rider?.id) this.take(q); }

  /** Loads the rider's profile into this browser, together with anything that was not sent last time. */
  private async open() {
    store.use(this.rider!.id); const m = meta();
    try { const p = await call<Profile>("profile"); this.keep(p); if (m?.dirty) { if (m.rev !== p.rev) put(merge(local(), p)); mark({ rev: p.rev, dirty: true }); } else { put(p); mark({ rev: p.rev, dirty: false }); } }
    catch (e) { this.problem = (e as Error).message; if (!m) { store.use(""); this.rider = null; throw e; } }
    await this.sendRides(); void this.sync();
  }
  private keep(p: Pick<Profile, "curve" | "rides">) { this.curve = p.curve; this.rides = p.rides; }

  async signIn(name: string, password: string) { this.take(await call<Session>("signin", { name, password })); await this.open(); }
  /** `from` is what the new login starts with, or null for a fresh start. The browser keeps its own copy either way. */
  async signUp(name: string, password: string, from: Saved | null) {
    this.take(await call<Session>("signup", { name, password })); await this.open(); if (!from) return;
    put(from); mark({ rev: meta()?.rev ?? 1, dirty: true }); try { localStorage.setItem(TAKEN, "1"); } catch { /* the box is simply ticked again next time */ } await this.sync();
  }
  async signOut() { await this.sync(); await call("signout", {}); this.leave(!meta()?.dirty && !store.json(WAITING, []).length); }
  async remove(password: string) { const q = await call<{ note?: string }>("delete", { password }); this.leave(true); return q.note ?? ""; }
  /** Back to the browser's own data. Changes that never reached the login stay here for the next time this rider signs in. */
  private leave(clean: boolean) { clearTimeout(this.timer); if (clean) for (const k of ALL) store.remove(k); store.use(""); this.rider = null; this.curve = {}; this.rides = []; this.problem = ""; this.strava = { ...this.strava, connected: false, auto: false }; }
  get takenOver() { return localStorage.getItem(TAKEN) === "1"; }

  private later(ms: number) { clearTimeout(this.timer); this.timer = setTimeout(() => void this.sync(), ms); }
  /** Sends what has changed. */
  sync(): Promise<void> { return (this.sending ??= this.send().finally(() => { this.sending = null; })); }
  private async send() {
    clearTimeout(this.timer);
    try {
      for (let tries = 0; tries < 5 && this.rider && meta()?.dirty; tries++) {
        const at = this.changes, m = meta()!;
        try { const { rev } = await call<{ rev: number }>("profile", { ...local(), rev: m.rev }, "PUT"); mark({ rev, dirty: at !== this.changes }); }
        catch (e) { const p = (e as { data?: { profile?: Profile } }).data?.profile; if ((e as ServiceError).status !== 409 || !p) throw e; put(merge(local(), p)); mark({ rev: p.rev, dirty: true }); }
      }
      this.problem = "";
    } catch (e) { this.problem = (e as Error).message; if (this.rider) this.later(30000); }
  }

  /** Adds a finished ride to the history. If the service is closed it waits in the browser. */
  async finished(ride: PastRide) { if (!this.rider) return; store.quiet(WAITING, JSON.stringify([...store.json<PastRide[]>(WAITING, []), ride])); await this.sendRides(); }
  private async sendRides() {
    try { for (let all = store.json<PastRide[]>(WAITING, []); all.length; all = store.json<PastRide[]>(WAITING, [])) { this.keep(await call<Profile>("rides", all[0])); store.quiet(WAITING, JSON.stringify(store.json<PastRide[]>(WAITING, []).filter((q) => q.id !== all[0].id))); } }
    catch (e) { this.problem = (e as Error).message; }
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
