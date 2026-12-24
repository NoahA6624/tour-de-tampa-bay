import { store } from "../account/store";
import { courseInfo } from "../courses";
import type { Course } from "./course";
import { Energy } from "./energy";
import { planAll, playerRacer, type Overall, type Role, type Team } from "./field";
import { chooseGoals, HILLY, type Aim, type Day, type Goal, settle } from "./goals";
import { ABILITY, type Level } from "./levels";
import { suits, TRIAL_POINTS, type Prize } from "./prizes";
import { normal, rng, type Specialty } from "./profiles";
import type { Race } from "./race";
import { makeRider, type RiderState } from "./ride";
import { scoutFor } from "./scouting";
import type { Splits } from "./timetrial";

/** One day of a stage race. `laps` counts for road stages and time trials, `minutes` for criteriums. */
export interface Stage { course: string; mode: "race" | "road"; laps: number; minutes: number }
interface SavedRider { id: number; name: string; specialty: Specialty; massKg: number; heightM: number; aero: number; bike: string; cp: number; wPrime: number; peak: number }
/** A gap in `riders` is the player's place, whose own numbers come from the settings every day. */
interface SavedTeam { name: string; kit: string; riders: (SavedRider | null)[]; /** Missing in races saved before teams had goals. */ goal?: Goal }
export interface Row { id: number; place: number; time: number; bonus: number; points: number; climb: number; down: number }
export interface Result { mode: Stage["mode"]; at: number; rows: Row[] }
/** A stage race as it is saved: the same rivals from the first day to the last. */
export interface Tour { v: 1; id: string; name: string; seed: number; ability: Level; tactics: Level; stages: Stage[]; teams: SavedTeam[]; results: Result[]; /** Work still in the legs from earlier stages, J/kg, by rider. */ tired: number[]; bikes: { race: string; road: string }; role: Role }

/** Share of a day's work that is still in a rival's legs the next morning. Estimate. */
const CARRY = 0.15;
/** How much a rival's threshold varies from day to day. Estimate. */
const FORM = 0.012;

/** Bonus sprints to expect in a criterium at 42 km/h, by the same rule as the race: about eight minutes apart, none in the first two laps or the last three. */
export function critSprints(minutes: number, km: number) { const each = (km / 42) * 3600, laps = Math.round((minutes * 60) / each); let n = 0, last = 0; for (let lap = 3; lap <= laps - 3; lap++) if ((lap - last) * each > 450) { n++; last = lap; } return n; }
/** The stages as a director sees them in the race book. */
export const raceBook = (stages: Stage[]): Day[] => stages.map((s) => { const c = courseInfo(s.course); return { title: c?.title ?? s.course, kind: s.mode === "race" ? "trial" : (c?.up ?? 0) > HILLY ? "hills" : "flat", km: s.minutes ? (s.minutes / 60) * 40 : (c?.km ?? 0) * s.laps, sprints: s.mode === "race" ? 0 : s.minutes ? critSprints(s.minutes, c?.km ?? 2) : (c?.sprints ?? 0) * s.laps, climbs: s.mode === "race" || s.minutes ? 0 : (c?.climbs ?? 0) * s.laps }; });
/** A team's goal. The player can change role from day to day: a leader rides for the overall, a sprinter for the sprints. */
export function goalOf(t: Tour, i: number, role = t.role): Goal | undefined { const own = t.teams[i].goal, g = own && settle(own, !i); return g && !i ? { ...g, gc: role === "leader" ? 0 : g.gc, fast: role === "sprinter" ? 0 : g.fast, hunters: g.hunters && { points: suits(role, "points") ? 0 : g.hunters.points, climb: suits(role, "climb") ? 0 : g.hunters.climb } } : g; }
/** Our own team's goal can be changed at any time. The newest choice stands when the two don't go together. */
export function setAim(t: Tour, aim: Aim) { const g = t.teams[0].goal; if (g) { g.aim = aim; if (aim === "both" || aim === "free") g.prize = null; } }
export function setPrize(t: Tour, prize: Prize | null) { const g = t.teams[0].goal; if (g) { g.prize = prize; if (prize) g.aim = g.aim === "both" ? "gc" : g.aim === "free" ? "stages" : g.aim; } }

export function createTour(o: Pick<Tour, "name" | "seed" | "ability" | "tactics" | "stages" | "bikes" | "role">, field: Team[]): Tour {
  const goals = chooseGoals(field, raceBook(o.stages), o.role), teams = field.map((t, i) => ({ name: t.name, kit: t.kit, riders: t.riders.map((q) => (q.r.id === 0 ? null : { id: q.r.id, name: q.r.name, specialty: q.specialty, massKg: q.r.massKg, heightM: q.r.heightM, aero: q.r.aero ?? 1, bike: q.r.bike.id, cp: q.energy.cp0, wPrime: q.energy.wPrime0, peak: q.energy.peak })), goal: goals[i] }));
  return { v: 1, id: `${o.seed}`, ...o, teams, results: [], tired: Array(teams.flatMap((t) => t.riders).length).fill(0) };
}
export const nextStage = (t: Tour): Stage | undefined => t.stages[t.results.length];
export const stageSeed = (t: Tour) => t.seed + 7919 * (t.results.length + 1);

/** Everybody on the start line, with the legs they have today. */
function lineUp(t: Tour, player: RiderState, role: Role): Team[] {
  const R = rng(stageSeed(t) + 5), fit = t.ability === "pro" || t.ability === "cat1" ? "pro" : "amateur";
  const book = raceBook(t.stages), watched = t.results.map((q, i) => ({ day: book[i], rows: q.rows }));
  return t.teams.map((s, team) => {
    const riders = s.riders.map((q) => {
      if (!q) return playerRacer(player, role, t.ability);
      const day = 1 + FORM * Math.max(-2, Math.min(2, normal(R))), r = makeRider(q.id, q.name, { massKg: q.massKg, heightM: q.heightM, aero: q.aero }, q.bike, fit, q.cp), energy = new Energy(q.cp * day, q.wPrime, q.peak, q.massKg, ABILITY[t.ability]);
      energy.load = t.tired[q.id] ?? 0; return { r, team, specialty: q.specialty, energy };
    });
    return { name: s.name, kit: s.kit, riders, plan: "sprint", suggested: "sprint", why: "", leader: riders[0], scout: scoutFor(t.ability, t.seed, team, watched) } as Team;
  });
}
/** Gives every team a goal in a race saved before teams had them. */
export function ensureGoals(t: Tour, player: RiderState, teams = lineUp(t, player, t.role)) { if (t.teams.some((s) => s.goal?.prize === undefined)) chooseGoals(teams, raceBook(t.stages), t.role).forEach((g, i) => { const s = t.teams[i]; s.goal = { ...g, ...s.goal, prize: s.goal?.prize ?? (i && s.goal?.aim === "gc" ? null : g.prize) }; });
  t.teams.forEach((s, i) => { if (s.goal) s.goal = settle(s.goal, !i); }); }
/** The field on the morning of the next stage, with plans for the day. */
export function tourField(t: Tour, player: RiderState, role: Role, course: Course): Team[] {
  const teams = lineUp(t, player, role); ensureGoals(t, player, teams); teams.forEach((s, i) => { s.goal = goalOf(t, i, role); });
  planAll(teams, course, role, overallNow(t), raceBook(t.stages.slice(t.results.length))); return teams;
}

/** Everybody gets a time, including riders still out on the road when the race was called. */
export function roadRows(race: Race): Row[] {
  const rows: Row[] = race.standings().map((q) => ({ id: q.unit.r.id, place: q.place, time: q.time, bonus: q.bonus, points: q.points, climb: q.climb, down: q.down })), first = rows[0]?.time ?? race.time, last = rows.at(-1)?.time ?? race.time;
  for (const u of race.units.filter((q) => q.finish === null).sort((a, b) => b.r.s - a.r.s)) rows.push({ id: u.r.id, place: rows.length + 1, time: Math.max(last, (first * race.total) / Math.max(u.r.s, race.total / 4)), bonus: 0, points: 0, climb: 0, down: 0 });
  return rows;
}
export function trialRows(field: Splits[], mine: number): Row[] {
  return [...field.map((f) => ({ id: f.id, time: f.times.at(-1)! })), { id: 0, time: mine }].sort((a, b) => a.time - b.time).map((q, i) => ({ ...q, place: i + 1, bonus: 0, points: TRIAL_POINTS[i] ?? 0, climb: 0, down: 0 }));
}
/** Adds the stage just ridden. `field` is who rode it, for how tired they are now. */
export function record(t: Tour, rows: Row[], field: Team[], at = Date.now()) {
  const stage = nextStage(t); if (!stage) return;
  for (const q of field.flatMap((s) => s.riders)) { const time = rows.find((r) => r.id === q.r.id)?.time ?? 0; t.tired[q.r.id] = q.r.id ? CARRY * (stage.mode === "race" ? (t.tired[q.r.id] ?? 0) + 1.1 * (q.energy.cp0 / q.r.massKg) * time : q.energy.load) : 0; }
  t.results.push({ mode: stage.mode, at, rows });
}

export const riderOf = (t: Tour, id: number) => { for (const s of t.teams) for (const q of s.riders) if ((q?.id ?? 0) === id) return { name: q?.name ?? "You", team: s.name, kit: s.kit }; return { name: "", team: "", kit: "" }; };

export interface Place { id: number; time: number; gap: number; points: number; climb: number }
/**
 * Overall standings. Stage times count in whole seconds, less bonuses. Ties are split by the fractions of a second in
 * the time trials, then by the sum of stage places, then by the last stage, as in the UCI rules.
 */
export function overall(t: Tour): Place[] {
  const all = new Map<number, Place & { part: number; places: number; last: number }>();
  for (const s of t.results) for (const r of s.rows) {
    const q = all.get(r.id) ?? { id: r.id, time: 0, gap: 0, points: 0, climb: 0, part: 0, places: 0, last: 0 }; all.set(r.id, q);
    q.time += Math.floor(r.time) - r.bonus; q.points += r.points; q.climb += r.climb; q.places += r.place; q.last = r.place; if (s.mode === "race") q.part += r.time % 1;
  }
  const list = [...all.values()].sort((a, b) => a.time - b.time || a.part - b.part || a.places - b.places || a.last - b.last);
  return list.map(({ id, time, points, climb }) => ({ id, time, gap: time - list[0].time, points, climb }));
}
/** Points or mountains classification: riders who have scored, best first. Overall place splits a tie. */
export const ranking = (t: Tour, k: "points" | "climb") => { const all = overall(t); return all.filter((q) => q[k] > 0).sort((a, b) => b[k] - a[k] || all.indexOf(a) - all.indexOf(b)); };
/** Teams by the times of their first three riders each day. */
export function teamRanking(t: Tour): { name: string; time: number; gap: number }[] {
  const list = t.teams.map((s) => ({ name: s.name, time: t.results.reduce((a, r) => a + r.rows.filter((q) => s.riders.some((p) => (p?.id ?? 0) === q.id)).map((q) => Math.floor(q.time)).sort((x, y) => x - y).slice(0, 3).reduce((x, y) => x + y, 0), 0) })).sort((a, b) => a.time - b.time);
  return list.map((q) => ({ ...q, gap: q.time - list[0].time }));
}
/** Who wears what tomorrow. A rider in two jerseys wears the higher one, and the next in line wears the other. */
export function jerseys(t: Tour): Map<number, "leader" | "points" | "kom"> {
  const out = new Map<number, "leader" | "points" | "kom">(), give = (kit: "leader" | "points" | "kom", list: Place[]) => { const q = list.find((p) => !out.has(p.id)); if (q) out.set(q.id, kit); };
  give("leader", overall(t)); give("points", ranking(t, "points")); give("kom", ranking(t, "climb")); return out;
}
export function overallNow(t: Tour): Overall | null { const all = overall(t); return all.length ? { leader: all[0].id, gaps: new Map(all.map((q) => [q.id, q.gap])), left: t.stages.length - t.results.length - 1, points: new Map(all.map((q) => [q.id, q.points])), climb: new Map(all.map((q) => [q.id, q.climb])) } : null; }

const KEY = "totb-stage-races";
/** False for a race this game cannot read. */
export const sound = (t: Tour) => t?.v === 1 && Array.isArray(t.stages) && t.stages.length > 0 && Array.isArray(t.teams) && t.teams.every((q) => Array.isArray(q?.riders)) && Array.isArray(t.results) && t.results.length <= t.stages.length && t.results.every((q) => Array.isArray(q?.rows) && q.rows.length > 0) && Array.isArray(t.tired);
function read(): { good: Tour[]; damaged: string | null } {
  const raw = store.get(KEY); if (!raw) return { good: [], damaged: null };
  try { const all = JSON.parse(raw), good = Array.isArray(all) ? all.filter(sound) : []; return { good, damaged: Array.isArray(all) && good.length === all.length ? null : raw }; } catch { return { good: [], damaged: raw }; }
}
export function loadTours(): Tour[] { try { return read().good; } catch { return []; } }
/** Data that cannot be read is put aside before it is replaced, so it could still be rescued. */
const write = (change: (all: Tour[]) => Tour[]) => { try { const { good, damaged } = read(); if (damaged) store.set(`${KEY}-damaged`, damaged); if (damaged || store.get(KEY) === null) store.forget(); store.set(KEY, JSON.stringify(change(good))); return true; } catch { return false; } };
/** "full" when the browser has no room, "elsewhere" when another tab has already saved this stage or a later one. */
export function saveTour(t: Tour): "saved" | "full" | "elsewhere" {
  const old = loadTours().find((q) => q.id === t.id), n = t.results.length;
  if (old && (old.results.length > n || (n > 0 && old.results.length === n && old.results[n - 1].at !== t.results[n - 1].at))) return "elsewhere";
  return write((all) => [t, ...all.filter((q) => q.id !== t.id)]) ? "saved" : "full";
}
export const deleteTour = (id: string) => write((all) => all.filter((q) => q.id !== id));
