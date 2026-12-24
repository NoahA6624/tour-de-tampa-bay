import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { emptyProfile } from "../src/account/profile.ts";

/** Something the rider can be told in plain words. */
export class Refusal extends Error { readonly status: number; readonly more: object; constructor(status: number, text: string, more: object = {}) { super(text); this.status = status; this.more = more; } }
interface Login { id: string; name: string; salt: string; hash: string; sessions: { hash: string; until: number }[] }
type File = "login" | "profile" | "strava" | "strava-choice";

const ID = /^[0-9a-f]{16}$/, DAYS = 60, SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, WRONG = "The name or password is not right.";
const digest = (t: string) => createHash("sha256").update(t).digest("hex"), pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hashOf = (password: string, salt: string) => new Promise<Buffer>((ok, no) => scrypt(password.normalize("NFKC"), Buffer.from(salt, "hex"), 32, SCRYPT, (e, key) => (e ? no(e) : ok(key))));
/** Windows refuses a rename for a moment while a virus scanner has the file open. */
async function patiently<T>(f: () => Promise<T>): Promise<T> { for (let i = 0; ; i++) try { return await f(); } catch (e) { if (i > 5 || !["EPERM", "EACCES", "EBUSY", "ENOTEMPTY"].includes((e as NodeJS.ErrnoException).code ?? "")) throw e; await pause(20 * 2 ** i); } }

/** Letters, digits, spaces and - ' . only, up to 24. The name is shown and compared, and never becomes part of a file name. */
export function cleanName(raw: unknown) {
  const name = typeof raw === "string" ? raw.normalize("NFKC").trim().replace(/ +/g, " ") : "";
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .'-]*$/u.test(name) || name.length > 24) throw new Refusal(400, "Use a name of up to 24 letters or digits. Spaces, dots, hyphens and apostrophes are fine too."); return name;
}
function goodPassword(raw: unknown) { if (typeof raw !== "string" || raw.length < 8 || raw.length > 200) throw new Refusal(400, "Use a password of at least 8 characters."); return raw; }

/** The riders' files: a folder for each, named by a random id. */
export class Vault {
  private queues = new Map<string, Promise<unknown>>(); private failures = new Map<string, { count: number; until: number }>();
  readonly folder: string; private now: () => number;
  constructor(folder: string, now: () => number = Date.now) { this.folder = folder; this.now = now; }

  /** Runs one job at a time for each key, so two requests cannot write over each other. */
  lock<T>(key: string, work: () => Promise<T>): Promise<T> {
    const job = key === "password" ? work : () => this.alone(key, work);
    const next = (this.queues.get(key) ?? Promise.resolve()).then(job, job), settled = next.catch(() => {}); this.queues.set(key, settled); void settled.then(() => { if (this.queues.get(key) === settled) this.queues.delete(key); }); return next;
  }
  /** The same between two copies of the game, such as the finished build and the development server: whoever makes the lock file goes first. */
  private async alone<T>(key: string, work: () => Promise<T>): Promise<T> {
    const path = join(this.folder, `${key}.lock`), mine = `${process.pid} ${randomBytes(6).toString("hex")}`; if (key === "names") await mkdir(this.folder, { recursive: true });
    for (const end = Date.now() + 45e3; ; await pause(25)) {
      try { await writeFile(path, mine, { flag: "wx" }); break; } catch (e) { const { code } = e as NodeJS.ErrnoException; if (code === "ENOENT") return work(); /* this rider has just been deleted */ if (code !== "EEXIST" && code !== "EPERM" && code !== "EBUSY" && code !== "EACCES") throw e; }
      await this.clearStale(path); if (Date.now() > end) throw new Refusal(503, "Another copy of the game is busy with this rider. Try again in a moment.");
    }
    try { return await work(); } finally { if ((await readFile(path, "utf8").catch(() => "")) === mine) await patiently(() => rm(path, { force: true })).catch(() => {}); }
  }
  /** Removes a lock whose owner is no longer running, or that is far older than any job takes. */
  private async clearStale(path: string) {
    const [owner, age] = await Promise.all([readFile(path, "utf8"), stat(path).then((q) => Date.now() - q.mtimeMs)]).catch(() => ["", 0] as const), pid = Number(owner.split(" ")[0]); if (!owner && age < 5000) return;
    let running = !!pid; if (pid) try { process.kill(pid, 0); } catch (e) { running = (e as NodeJS.ErrnoException).code === "EPERM"; }
    if ((!running || age > 120e3) && (await readFile(path, "utf8").catch(() => null)) === owner) await rm(path, { force: true }).catch(() => {});
  }
  private path(id: string, file: File) { if (!ID.test(id)) throw new Error("Not a rider id"); return join(this.folder, id, `${file}.json`); }
  async read<T>(id: string, file: File): Promise<T | null> { let raw: string; try { raw = await patiently(() => readFile(this.path(id, file), "utf8")); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return null; throw e; } return JSON.parse(raw) as T; }
  /** Writes beside the old file and then swaps them, so a power cut leaves one or the other whole. */
  async write(id: string, file: File, value: unknown) {
    const path = this.path(id, file), draft = `${path}.${randomBytes(4).toString("hex")}.new`, f = await open(draft, "w", 0o600);
    try { try { await f.writeFile(JSON.stringify(value)); await f.sync(); } finally { await f.close(); } await patiently(() => rename(draft, path)); } catch (e) { await rm(draft, { force: true }); throw e; }
  }
  async erase(id: string, file: File) { await patiently(() => rm(this.path(id, file), { force: true })); }
  private async logins() {
    let names: string[]; try { names = await readdir(this.folder); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return []; throw e; }
    const all: Login[] = []; for (const id of names) if (ID.test(id)) { const q = await this.read<Login>(id, "login").catch(() => null); if (q?.id === id) all.push(q); } return all;
  }

  /** Counts the attempt before checking it, so many at once gain nothing. After three misses each one doubles the wait, up to a minute. */
  private attempt(key: string) {
    const q = this.failures.get(key) ?? { count: 0, until: 0 }, left = q.until - this.now(); if (left > 0) { const s = Math.ceil(left / 1000); throw new Refusal(429, `Too many wrong passwords. Try again in ${s} ${s === 1 ? "second" : "seconds"}.`, { wait: s }); }
    q.count++; q.until = q.count < 3 ? 0 : this.now() + Math.min(60, 2 ** (q.count - 2)) * 1000; if (this.failures.size > 500) this.failures.delete(this.failures.keys().next().value!); this.failures.set(key, q);
  }
  /** One password check at a time: each takes 32 MB. */
  private check(password: unknown, key: string, find: () => Promise<Login | undefined | null>) {
    return this.lock("password", async () => {
      this.attempt(key); const q = await find(), given = await hashOf(typeof password === "string" ? password.slice(0, 200) : "", q?.salt ?? "00"); // an unknown name takes just as long
      if (!q || !timingSafeEqual(given, Buffer.from(q.hash, "hex"))) throw new Refusal(403, WRONG); this.failures.delete(key); return q;
    });
  }
  private async begin(id: string) {
    const secret = randomBytes(32).toString("hex"), token = `${id}.${secret}`;
    const name = await this.lock(`${id}/login`, async () => { const q = await this.read<Login>(id, "login"); if (!q) throw new Refusal(403, WRONG); q.sessions = [...q.sessions.filter((x) => x.until > this.now()), { hash: digest(secret), until: this.now() + DAYS * 864e5 }].slice(-10); await this.write(id, "login", q); return q.name; });
    return { token, id, name, session: digest(secret) };
  }

  signUp(rawName: unknown, rawPassword: unknown) {
    const name = cleanName(rawName), password = goodPassword(rawPassword), key = name.toLowerCase();
    return this.lock("names", async () => {
      const all = await this.logins(); if (all.some((q) => q.name.toLowerCase() === key)) throw new Refusal(409, "That name is taken. Sign in with it, or choose another."); if (all.length >= 50) throw new Refusal(409, "There are 50 riders on this computer already, which is the most it keeps.");
      const id = randomBytes(8).toString("hex"), salt = randomBytes(16).toString("hex"), hash = (await this.lock("password", () => hashOf(password, salt))).toString("hex"); await mkdir(join(this.folder, id), { recursive: true });
      await this.write(id, "profile", emptyProfile()); await this.write(id, "login", { id, name, salt, hash, sessions: [] } satisfies Login); return this.begin(id);
    });
  }
  async signIn(rawName: unknown, password: unknown) {
    let key: string; try { key = cleanName(rawName).toLowerCase(); } catch { throw new Refusal(403, WRONG); }
    return this.begin((await this.check(password, key, async () => (await this.logins()).find((q) => q.name.toLowerCase() === key))).id);
  }
  /** Who a session cookie belongs to. */
  async who(token: string | undefined) {
    const [id, secret] = (token ?? "").split("."); if (!ID.test(id) || !/^[0-9a-f]{64}$/.test(secret ?? "")) return null;
    const q = await this.read<Login>(id, "login"), mine = Buffer.from(digest(secret), "hex"); let found = false; for (const s of q?.sessions ?? []) if (s.until > this.now() && timingSafeEqual(Buffer.from(s.hash, "hex"), mine)) found = true;
    return found ? { id, name: q!.name, session: digest(secret) } : null;
  }
  signOut(id: string, session: string) { return this.lock(`${id}/login`, async () => { const q = await this.read<Login>(id, "login"); if (q) await this.write(id, "login", { ...q, sessions: q.sessions.filter((s) => s.hash !== session) }); }); }
  /** Checks the password of somebody already signed in. */
  confirm(id: string, name: string, password: unknown) { return this.check(password, name.toLowerCase(), () => this.read<Login>(id, "login")).catch((e) => { throw e instanceof Refusal && e.status === 403 ? new Refusal(403, "That is not your password.") : e; }); }
  /** Other browsers signed in with the old password are signed out. */
  async changePassword(id: string, name: string, session: string, old: unknown, next: unknown) {
    const password = goodPassword(next); await this.confirm(id, name, old); const salt = randomBytes(16).toString("hex"), hash = (await this.lock("password", () => hashOf(password, salt))).toString("hex");
    await this.lock(`${id}/login`, async () => { const q = await this.read<Login>(id, "login"); if (q) await this.write(id, "login", { ...q, salt, hash, sessions: q.sessions.filter((s) => s.hash === session) }); });
  }
  /** Moves the folder out of the way first, so nothing half deleted can be signed in to. */
  async remove(id: string) { if (!ID.test(id)) return; const gone = join(this.folder, `deleted-${randomBytes(6).toString("hex")}`); await patiently(() => rename(join(this.folder, id), gone)); await patiently(() => rm(gone, { recursive: true, force: true })); }
}
