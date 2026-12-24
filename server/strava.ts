import { randomBytes } from "node:crypto";
import { Refusal, type Vault } from "./vault.ts";

/** Checked against developers.strava.com in December 2026. From January 4, 2027 the interface also answers at https://api-v3.strava.com, which is to replace `api`. */
export const STRAVA = { site: "https://www.strava.com", api: "https://www.strava.com/api/v3" }, SCOPE = "read,activity:write";
export interface Keys { id: string; secret: string }
interface Tokens { access: string; refresh: string; until: number; auto: boolean }
export interface Upload { state: "working" | "done" | "duplicate" | "failed"; text?: string; activity?: string }

const DOWN = "Strava cannot be reached. Check the internet connection and try again.", LOST = "Strava no longer accepts this connection. Connect it again.", BUSY = "Strava allows only so many requests and this game has used them up. Try again in 15 minutes.";
const later = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Strava's own words, without the HTML it sometimes puts in them. */
const plain = (t: unknown) => String(t ?? "").replace(/<[^>]*>/g, "").replace(/&[#\w]+;/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
/** Activity numbers are too long for JavaScript to hold exactly, so they are read as text. */
const activityIn = (body: string) => /"activity_id"\s*:\s*"?(\d+)/.exec(body)?.[1];

export class Strava {
  private asked = new Map<string, { id: string; session: string; until: number; code?: string; scope?: string; error?: string }>(); private jobs = new Map<string, Upload>();
  private vault: Vault; readonly keys: Keys | null; private at: typeof STRAVA; private now: () => number; private pause: typeof later;
  constructor(vault: Vault, keys: Keys | null, at = STRAVA, now: () => number = Date.now, pause = later) { this.vault = vault; this.keys = keys; this.at = at; this.now = now; this.pause = pause; }

  private async send(url: string, init: RequestInit) { try { const r = await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(30000) }); return { status: r.status, text: await r.text() }; } catch { throw new Refusal(502, DOWN); } }
  private form(path: string, fields: Record<string, string>, headers: Record<string, string> = {}) { return this.send(`${this.at.site}/oauth/${path}`, { method: "POST", headers, body: new URLSearchParams(fields) }); }
  private need(): Keys { if (!this.keys) throw new Refusal(409, "Strava is not set up yet. The rider page shows how, in three steps."); return this.keys; }
  async state(id: string) { const t = await this.vault.read<Tokens>(id, "strava"); return { keys: !!this.keys, connected: !!t && !!this.keys, auto: !!t?.auto }; }
  setAuto(id: string, on: boolean) { return this.vault.lock(`${id}/strava`, async () => { const t = await this.vault.read<Tokens>(id, "strava"); if (!t) throw new Refusal(409, LOST); await this.vault.write(id, "strava", { ...t, auto: on }); }); }

  /** The page on strava.com where the rider says yes. `state` proves later that the answer belongs to this session. */
  start(id: string, session: string, home: string) {
    const { id: client } = this.need(); for (const [k, q] of this.asked) if (q.until < this.now() || q.session === session) this.asked.delete(k);
    const state = randomBytes(24).toString("hex"); this.asked.set(state, { id, session, until: this.now() + 10 * 60e3 });
    return `${this.at.site}/oauth/authorize?${new URLSearchParams({ client_id: client, redirect_uri: `${home}/api/strava/callback`, response_type: "code", approval_prompt: "auto", scope: SCOPE, state })}`;
  }
  /** Strava sends the browser here. The cookie does not come along from another site, so the answer waits until the game itself asks for it. */
  answered(q: URLSearchParams) { const state = q.get("state") ?? "", a = this.asked.get(state); if (!a || a.until < this.now()) return "unknown"; a.code = q.get("code") ?? undefined; a.scope = q.get("scope") ?? undefined; a.error = q.get("error") ?? undefined; return state; }
  async finish(id: string, session: string, state: unknown) {
    const keys = this.need(), a = typeof state === "string" ? this.asked.get(state) : undefined;
    if (!a || a.session !== session || a.id !== id || a.until < this.now()) throw new Refusal(403, "This answer from Strava does not belong to your sign-in, or it came too late. Connect again from the rider page."); this.asked.delete(state as string);
    if (a.error || !a.code) throw new Refusal(409, a.error === "access_denied" ? "You did not allow the connection, so nothing has changed." : "Strava did not finish the connection. Try again.");
    const r = await this.form("token", { client_id: keys.id, client_secret: keys.secret, code: a.code, grant_type: "authorization_code" });
    if (r.status === 429) throw new Refusal(502, BUSY); if (r.status >= 500) throw new Refusal(502, "Strava has a problem right now. Try again later.");
    if (r.status === 403) throw new Refusal(409, "Strava refused this rider. A new Strava app connects only the person who made it, until you ask for more riders on strava.com/settings/api.");
    if (r.status !== 200) throw new Refusal(409, /"Application"|client_/i.test(r.text) ? "Strava did not accept the keys in .env. Copy the Client ID and Client Secret again, then restart the game." : "Strava did not accept the connection. Try again.");
    const t = JSON.parse(r.text) as { access_token: string; refresh_token: string; expires_at: number; scope?: string }, scopes = (a.scope ?? t.scope ?? "").split(/[ ,]+/);
    if (!scopes.includes("activity:write")) { await this.revoke(t.refresh_token).catch(() => {}); throw new Refusal(409, "Strava did not get permission to add rides. Connect again and leave the box about uploading activities ticked."); }
    await this.vault.lock(`${id}/strava`, async () => { const old = (await this.vault.read<Tokens>(id, "strava")) ?? (await this.vault.read<Pick<Tokens, "auto">>(id, "strava-choice")); await this.vault.write(id, "strava", { access: t.access_token, refresh: t.refresh_token, until: t.expires_at * 1000, auto: old?.auto ?? false } satisfies Tokens); await this.vault.erase(id, "strava-choice"); });
  }

  private async revoke(token: string) { const k = this.need(), r = await this.form("revoke", { token, token_type_hint: "refresh_token" }, { Authorization: `Basic ${Buffer.from(`${k.id}:${k.secret}`).toString("base64")}` }); return r.status === 200; }
  /** Forgets the connection here even when Strava cannot be told. Returns what is left to do by hand, if anything. */
  disconnect(id: string) {
    return this.vault.lock(`${id}/strava`, async () => { const t = await this.vault.read<Tokens>(id, "strava"); if (!t) return ""; await this.vault.erase(id, "strava"); const told = await this.revoke(t.refresh).catch(() => false); return told ? "" : "Strava did not answer. The connection is gone from this computer; to end it on their side too, remove the app at strava.com/settings/apps."; });
  }

  /** Strava has ended the connection. The choice about automatic uploads is kept for when the rider connects again. */
  private async lose(id: string) { const t = await this.vault.read<Tokens>(id, "strava"); if (t) await this.vault.write(id, "strava-choice", { auto: t.auto }); await this.vault.erase(id, "strava"); }

  /** A working access token. They last six hours, and each renewal can replace the refresh token, so it is saved at once. */
  private token(id: string, renew = false) {
    return this.vault.lock(`${id}/strava`, async () => {
      const t = await this.vault.read<Tokens>(id, "strava"), k = this.need(); if (!t) throw new Refusal(409, "Connect Strava on the rider page first."); if (!renew && t.until - this.now() > 5 * 60e3) return t.access;
      const r = await this.form("token", { client_id: k.id, client_secret: k.secret, grant_type: "refresh_token", refresh_token: t.refresh });
      if (r.status === 400 || r.status === 401) { if (!/"Application"|client_/i.test(r.text)) await this.lose(id); throw new Refusal(409, LOST); } if (r.status === 429) throw new Refusal(502, BUSY); if (r.status !== 200) throw new Refusal(502, "Strava has a problem right now. Try again later.");
      const n = JSON.parse(r.text) as { access_token: string; refresh_token: string; expires_at: number }; await this.vault.write(id, "strava", { ...t, access: n.access_token, refresh: n.refresh_token, until: n.expires_at * 1000 } satisfies Tokens); return n.access_token;
    });
  }
  private async api(id: string, path: string, init: RequestInit = {}) {
    const go = async (renew: boolean) => this.send(`${this.at.api}${path}`, { ...init, headers: { Authorization: `Bearer ${await this.token(id, renew)}` } }); let r = await go(false); if (r.status === 401) r = await go(true);
    if (r.status === 401 || r.status === 403) { await this.vault.lock(`${id}/strava`, () => this.lose(id)); throw new Refusal(409, LOST); } if (r.status === 429) throw new Refusal(502, BUSY); if (r.status >= 500) throw new Refusal(502, "Strava has a problem right now. Try again later."); return r;
  }

  job(id: string, ride: number) { return this.jobs.get(`${id}/${ride}`); }
  /** Sends one ride file and returns at once. Strava needs a few seconds to turn it into an activity, and `done` hears about it. */
  async upload(id: string, ride: number, name: string, fit: Uint8Array<ArrayBuffer>, done: (activity: string) => Promise<void>): Promise<Upload> {
    const key = `${id}/${ride}`, old = this.jobs.get(key); if (old && old.state !== "failed") return old; const job: Upload = { state: "working" }; this.jobs.set(key, job); if (this.jobs.size > 200) this.jobs.delete(this.jobs.keys().next().value!);
    try {
      const file = `tour-of-tampa-bay-${ride}.fit`, body = new FormData(); body.set("file", new Blob([fit], { type: "application/octet-stream" }), file); body.set("data_type", "fit"); body.set("sport_type", "VirtualRide"); body.set("name", name); body.set("external_id", file);
      const r = await this.api(id, "/uploads", { method: "POST", body }); let upload: string | undefined; if (!this.read(job, r)) { upload = /"id_str"\s*:\s*"(\d+)"/.exec(r.text)?.[1] ?? /"id"\s*:\s*(\d+)/.exec(r.text)?.[1]; if (!upload) this.fail(job, "Strava did not take the file. Save the ride file and add it by hand at strava.com/upload/select."); }
      if (upload) void this.follow(id, upload, job).catch((e) => this.fail(job, e instanceof Refusal ? e.message : "Something went wrong while waiting for Strava. Look on Strava before you try again.")).then(async () => { if (job.activity) await done(job.activity); }).catch(() => {}); else if (job.activity) await done(job.activity);
    } catch (e) { this.jobs.delete(key); throw e; } return job;
  }
  private fail(job: Upload, text: string) { job.state = "failed"; job.text = text; }
  /** Takes in one answer about an upload. True once it is settled. */
  private read(job: Upload, r: { status: number; text: string }) {
    let q: { error?: unknown; status?: unknown }; try { q = JSON.parse(r.text); } catch { q = {}; } const error = typeof q.error === "string" ? q.error : r.status >= 400 ? String(q.status ?? "") || "it gave no reason" : "", made = activityIn(r.text);
    if (/duplicate/i.test(error)) { job.state = "duplicate"; job.activity = /(?:activity|activities)[\s/]+(\d+)/i.exec(error)?.[1]; job.text = "This ride is already on Strava."; }
    else if (error) this.fail(job, `Strava could not use this ride: ${plain(error).replace(/\.$/, "")}.`); else if (made) { job.state = "done"; job.activity = made; } else if (/deleted/i.test(String(q.status))) this.fail(job, "This activity has been deleted on Strava."); else return false; return true;
  }
  /** Strava asks for at most one look a second. This gives up after about two and a half minutes. */
  private async follow(id: string, upload: string, job: Upload) {
    for (let i = 0; i < 35; i++) { await this.pause(i < 10 ? 2000 : 5000); if (this.read(job, await this.api(id, `/uploads/${upload}`))) return; } this.fail(job, "Strava is taking longer than usual. The ride should appear on your Strava page by itself.");
  }
}
