import { account, local, type UploadState } from "../account/client";
import { CURVE, type PastRide } from "../account/profile";
import type { Sample } from "../devices/fit";
import { bestPower, mean, perSecond, trainingLoad, weightedPower } from "./analysis";
import { clock, el } from "./dom";
import { table } from "./results";
import { loadSettings, type Settings } from "./settings";

const act = (text: string, f: () => void, cls = "") => { const b = el("button", { textContent: text, className: cls, type: "button" }); b.onclick = f; return b; }, hint = (t: string) => el("p", { className: "note", textContent: t }), part = (title: string, ...kids: Node[]) => el("section", {}, el("h2", { textContent: title }), ...kids);
const head = (title: string, text: string) => el("header", {}, el("h1", { textContent: title }), el("p", { textContent: text })), foot = (...b: HTMLElement[]) => el("div", { className: "start" }, el("span", {}), ...b);
const link = (text: string, href: string, cls = "") => el("a", { textContent: text, href, target: "_blank", rel: "noopener noreferrer", className: cls }), onStrava = (activity: string) => link("View on Strava", `https://www.strava.com/activities/${activity}`, "strava");
const field = (label: string, name: string, type: string, autocomplete: AutoFill, more: Partial<HTMLInputElement> = {}) => { const input = el("input", { name, type, autocomplete, required: true, ...more }); return { input, row: el("label", { className: "row" }, label, input) }; };
/** A form that shows what went wrong and cannot be sent twice. */
const form = (go: string, send: () => Promise<void>, ...kids: Node[]) => {
  const error = el("p", { className: "err" }), b = el("button", { textContent: go, type: "submit", className: "main" }), f = el("form", {}, ...kids, error, b); error.role = "alert";
  f.onsubmit = async (e) => { e.preventDefault(); if (b.disabled) return; b.disabled = true; error.textContent = ""; try { await send(); } catch (x) { error.textContent = (x as Error).message; } b.disabled = false; }; return f;
};
/** How to get the two keys that Strava gives to every program that talks to it. */
const steps = () => el("div", {}, hint("Strava gives every program its own two keys. You need a Strava subscription to make them."), el("ol", { className: "steps3" },
  el("li", {}, "Open ", link("strava.com/settings/api", "https://www.strava.com/settings/api"), " and make an app. The name is up to you. Set Authorization Callback Domain to ", el("b", { textContent: "localhost" }), "."),
  el("li", {}, "Open the file ", el("b", { textContent: ".env" }), " in the game's folder with Notepad. If there is none, make one. Add these two lines, with your own Client ID and Client Secret after the equals signs, and save.", el("code", { textContent: "STRAVA_CLIENT_ID=\nSTRAVA_CLIENT_SECRET=" })),
  el("li", {}, "Close the game's black window and start the game again. A Connect button will be here.")));

export interface AccountOptions { back(): void; /** The page for weight, bikes and so on. */ edit(): void }
/** Sign in, or the rider's own page once signed in. */
export function accountPage(page: HTMLElement, s: Settings, o: AccountOptions) {
  let open: "" | "password" | "delete" = "", said = "", linking = false; const miles = s.imperial, U = miles ? 1609.344 : 1000;
  /** Whoever is riding now brings their own choices. */
  const swap = async (change: () => Promise<unknown>) => { page.inert = true; try { await change(); } finally { Object.assign(s, await loadSettings()); page.inert = false; } };
  const here = () => page.classList.contains("account") && page.isConnected, draw = () => { if (here()) (account.rider ? mine : doors)(); };

  const doors = () => {
    const name = field("Name", "username", "text", "username", { maxLength: 24 }), password = field("Password", "password", "password", "current-password");
    const newName = field("Name", "username", "text", "username", { maxLength: 24 }), first = field("Password", "new-password", "password", "new-password", { minLength: 8, maxLength: 200 }), again = field("Password again", "again", "password", "new-password", { maxLength: 200 });
    const races = local().tours.length, take = el("input", { type: "checkbox", checked: !account.takenOver });
    page.replaceChildren(head("Riders", "Every rider has their own numbers, bikes, stage races and rides. All of it stays on this computer."), ...(said ? [hint(said)] : []),
      el("div", { className: "cols" },
        part("Sign in", form("Sign in", async () => { await swap(() => account.signIn(name.input.value, password.input.value)); said = ""; o.back(); }, name.row, password.row)),
        part("New rider", form("Make a login", async () => { if (first.input.value !== again.input.value) throw new Error("The two passwords are not the same."); const from = take.checked ? { ...local(), ...split(s) } : null; await swap(() => account.signUp(newName.input.value, first.input.value, from)); said = ""; draw(); page.scrollTop = 0; },
          newName.row, first.row, again.row, el("label", { className: "tick" }, take, el("span", {}, "Start with what is saved in this browser", el("small", { textContent: `Your numbers, bikes and settings${races ? `, and ${races} stage ${races > 1 ? "races" : "race"}` : ""}. The browser keeps its own copy.` })))), hint("There is no way to look up a forgotten password, so pick one you will remember.")),
        part("Without a login", hint("You can always ride without signing in. Your settings and races are then kept in this browser, as before."))), foot(act("Back", o.back)));
  };

  const strava = () => {
    if (!account.strava.keys) return part("Strava", steps());
    const error = el("p", { className: "err" }); error.role = "alert"; const tell = (e: unknown) => { error.textContent = (e as Error).message; };
    if (!account.strava.connected) { const b = act(linking ? "Waiting for Strava…" : "Connect with Strava", () => { linking = true; b.disabled = true; b.textContent = "Waiting for Strava…"; error.textContent = ""; account.connect(() => !here() || !account.rider).then(() => { linking = false; draw(); }, (e) => { linking = false; b.disabled = false; b.textContent = "Connect with Strava"; tell(e); }); }, "main"); b.disabled = linking;
      return part("Strava", hint("Strava opens in a new tab and asks whether this game may add rides. It cannot see your other activities."), error, b); }
    const auto = el("input", { type: "checkbox", checked: account.strava.auto }); auto.onchange = () => { account.setAuto(auto.checked).catch((e) => { auto.checked = !auto.checked; tell(e); }); };
    return part("Strava", hint("Connected. Every ride report has an Upload to Strava button."), el("label", { className: "tick" }, auto, el("span", {}, "Upload every ride automatically", el("small", { textContent: "Leaves out rides under five minutes and rides on the arrow keys." }))), error, act("Disconnect", () => { account.disconnect().then((note) => { said = note; draw(); }, tell); }));
  };
  const login = () => {
    const old = field("Current password", "password", "password", "current-password"), next = field("New password", "new-password", "password", "new-password", { minLength: 8, maxLength: 200 }), error = el("p", { className: "err" }), set = (v: typeof open) => () => { open = v; said = ""; draw(); }; error.role = "alert";
    if (open === "password") return part("Change password", form("Change password", async () => { await account.changePassword(old.input.value, next.input.value); open = ""; said = "Your password is changed."; draw(); }, old.row, next.row), act("Cancel", set("")));
    if (open === "delete") return part("Delete my login", hint(`This deletes ${account.rider!.name} from this computer: numbers, stage races, rides and the Strava connection. It cannot be undone. Rides already on Strava stay there.`), form("Delete for good", async () => { await swap(async () => { said = (await account.remove(old.input.value)) || "Your login is deleted."; }); open = ""; draw(); }, old.row), act("Cancel", set("")));
    return part("Login", ...(account.problem ? [el("p", { className: "err", textContent: `Your latest changes are not saved with your login yet. ${account.problem} The game keeps trying.` })] : []), el("div", { className: "acts" }, act("Sign out", () => { swap(() => account.signOut()).then(o.back, (e) => { error.textContent = (e as Error).message; }); }), act("Change password", set("password")), act("Delete my login", set("delete"))), error);
  };
  const mine = () => {
    const weight = miles ? `${(s.weightKg * 2.20462).toFixed(0)} lb` : `${s.weightKg.toFixed(1)} kg`, inches = Math.round(s.heightM / 0.0254), height = miles ? `${Math.floor(inches / 12)} ft ${inches % 12} in` : `${Math.round(s.heightM * 100)} cm`, facts = el("dl", { className: "facts" }, ...[["Weight", weight], ["Height", height], ["Threshold power", `${Math.round(s.ftp)} W, ${(s.ftp / s.weightKg).toFixed(1)} W/kg`]].map(([k, v]) => el("div", {}, el("dt", { textContent: k }), el("dd", { textContent: v }))));
    const names: Record<number, string> = { 5: "5 seconds", 60: "1 minute", 300: "5 minutes", 1200: "20 minutes" }, some = CURVE.some((d) => account.curve[d]);
    const row = (r: PastRide) => { const cells = [new Date(r.id).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }), r.name, r.kind, `${(r.meters / U).toFixed(1)} ${miles ? "mi" : "km"}`, clock(r.seconds), `${Math.round(r.average)} W`]; return el("tr", {}, ...cells.map((textContent) => el("td", { textContent })), el("td", {}, ...(r.activity ? [onStrava(r.activity)] : []))); };
    page.replaceChildren(head(account.rider!.name, "Your numbers, rides and connections, kept on this computer."), ...(said ? [hint(said)] : []),
      el("div", { className: "cols" }, part("Rider", facts, act("Change rider and bike", o.edit)),
        part("Best power", some ? el("div", { className: "standings" }, table(["Time", "Watts", "W/kg"], CURVE.map((d) => ({ me: false, cells: [names[d], account.curve[d] ? `${account.curve[d]}` : "--", account.curve[d] ? (account.curve[d] / s.weightKg).toFixed(1) : "--"] })))) : hint("Fills in as you finish rides with a trainer or power meter."), ...(some ? [hint("From rides with a trainer or power meter. Your director plans races with these numbers. Other teams never see them.")] : [])), strava(), login()),
      part("Rides", account.rides.length ? el("div", { className: "standings rides" }, el("table", {}, el("thead", {}, el("tr", {}, ...["Date", "Ride", "Kind", "Distance", "Time", "Average", ""].map((textContent) => el("th", { textContent })))), el("tbody", {}, ...account.rides.slice(0, 20).map(row))), hint("Shows your latest 20 rides.")) : hint("Your finished rides will be listed here.")), foot(act("Done", o.back, "go")));
  };
  page.className = "setup account"; draw();
}
/** The settings on screen, in the two parts they are saved in. They can include numbers from the private file, which the browser's own copy may not have yet. */
const split = (s: Settings) => { const { name, weightKg, heightM, ftp, maxHr, ...settings } = s; return { rider: { name, weightKg, heightM, ftp, maxHr }, settings }; };

/** The tab Strava comes back to. Resolves when the rider wants to go on to the game here. */
export async function stravaAnswer(root: HTMLElement, state: string) {
  history.replaceState(null, "", location.pathname); const title = el("h1", { textContent: "Connecting to Strava" }), text = el("p"), box = el("div", { className: "load" }, title, text); root.append(box);
  try { if (!account.rider) throw new Error("Nobody is signed in here. Sign in first, then connect from the rider page."); await account.finishConnect(state); title.textContent = "Strava is connected"; text.textContent = "You can close this tab and go back to the one you came from."; } catch (e) { title.textContent = "Strava is not connected"; text.textContent = (e as Error).message; }
  await new Promise<void>((go) => box.append(el("div", {}, act("Open the game in this tab", go)))); box.remove();
}

/** What the history keeps of a ride. Watts from the arrow keys are made up, so they never count as a best. */
export function pastRide(o: { id: number; name: string; kind: string; seconds: number; meters: number; climbed: number; samples: Sample[]; ftp: number; real: boolean }): PastRide {
  const watts = perSecond(o.samples), weighted = weightedPower(watts), { samples: _, ftp, real, ...rest } = o;
  return { ...rest, average: mean(watts) ?? 0, load: weighted === null ? null : trainingLoad(watts.length, weighted, ftp), best: real ? Object.fromEntries(bestPower(watts, CURVE).map((b) => [b.seconds, Math.round(b.watts)])) : null };
}
/** The upload button of the ride report, and a line that says how it is going. */
export function stravaUpload(o: { ride: number; name: string; file: () => Uint8Array; done: () => void; /** False for a ride on the arrow keys. */ real: boolean }) {
  let sure = o.real; const label = () => (account.strava.keys && !account.strava.connected ? "Connect Strava and upload" : "Upload to Strava");
  const ask = () => { if (sure) { void go(); return; } sure = true; b.textContent = "Upload anyway"; say("You rode with the arrow keys, so the power is made up. On Strava it would look like a real ride."); };
  const text = el("span"), b = act(label(), ask); text.role = "status"; const say = (t: string, ...more: (Node | string)[]) => text.replaceChildren(t, ...more);
  const go = async () => {
    b.disabled = true;
    try {
      if (!account.strava.keys) { say("Strava is not set up yet. Your rider page, from the home screen, shows how in three steps. For now, save the ride file."); b.disabled = false; return; }
      if (!account.strava.connected) await account.refresh().catch(() => {}); // it may have been connected in another tab
      if (!account.strava.connected) { say("Strava is open in a new tab. Say yes there and the upload starts here."); if (!(await account.connect(() => !b.isConnected))) throw new Error("Strava did not answer. Press the button to try again."); }
      b.textContent = "Uploading…"; say("Sending the ride to Strava. This takes a few seconds."); const q: UploadState = await account.upload(o.ride, o.name, o.file());
      if (q.state === "done" || q.state === "duplicate") { b.textContent = "On Strava"; say(q.state === "done" ? "Your ride is on Strava. " : "This ride was already on Strava. ", ...(q.activity ? [onStrava(q.activity), "."] : [])); o.done(); return; }
      throw new Error(q.text ?? "The upload did not finish. Look on Strava before you try again.");
    } catch (e) { say((e as Error).message); await account.refresh().catch(() => {}); b.textContent = label(); b.disabled = false; }
  };
  return { button: b, text, go };
}
