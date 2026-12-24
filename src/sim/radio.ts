import type { Plan, Role, Team } from "./field";
import type { Award, Order, Unit } from "./race";
import type { Segment } from "./course";
import { CLIMB_POINTS, SPRINT_POINTS, type Hunt } from "./prizes";

export interface Message { text: string; from: string; team: string; kit: string; at: number; urgent?: boolean }
export interface Situation {
  /** Danger of the group up the road, teammates who can still go, and those who are spent. */
  threat: number; able: string[]; spent: string[]; protected: boolean; plan: Plan; /** Your reserve less the bunch's average. */ edge: number; climbing: boolean;
  time: number; left: number; group: string; gap: number; breakGap: number; breakSize: number; mates: string[]; reserve: number; /** Laps to go in a criterium: 99 until they are counted, null in a road race. */ laps: number | null; /** Past half-way. */ half: boolean; onFront: number; position: number; next: { at: number; segment: Segment | null } | null; s: number; tired: string | null; /** Our rider for the green or polka dot jersey today. */ hunt?: Hunt | null; hunter?: "here" | "ahead" | "behind"; /** Rider who would be in yellow if it stopped now. */ virtual?: { name: string; by: number; you: boolean; mate: boolean; /** We hold yellow. */ defend: boolean; /** On the same team as the rider in yellow. */ own: boolean } | null }

const first = (name: string) => name.split(" ").at(-1)!;
const list = (n: string[]) => n.map(first).join(", ").replace(/, ([^,]*)$/, " and $1");
const secs = (g: number) => (g < 60 ? `${Math.round(g)} seconds` : `${Math.floor(g / 60)}:${`${Math.floor(g % 60)}`.padStart(2, "0")}`);

/** For a rider who has been dropped, in order, so none repeats for half an hour. */
const CHEER = ["Okay, you're off the back. Find your own rhythm and we'll see you at the finish.", "Keep the legs turning. Every rider finishes this race tired, you're no different.", "You're doing fine. Drink something, shoulders down, next corner.", "Good tempo. Stay on that and you'll pick up riders who went too hard.", "This is where the fitness comes from. Keep pushing.", "Head up, look at the crowd. They're here for you too.", "Nobody's giving up today. One kilometre at a time.", "You're still racing. Pass the next rider you see.", "Strong work. The team wants you across that line.", "Not far now in the big picture. Hold that effort."];

/** The sports director's side of the race: written lines, picked by what is happening and what your job is. */
export class Radio {
  readonly log: Message[] = []; imperial = true;
  private last = -99; private said = new Map<string, number>(); private now = 0; private was = "P"; private told = 0; private cheered = 0; private lead = 0; private asleep = 0; private clear = false;
  constructor(readonly role: Role, readonly team: Team, private R: () => number, /** Riders in the race. */ private readonly field = 40) {}
  /** Places in the bunch that exist in a field this small, and a lead-out only where there are riders for one. */
  private get middle() { return this.field < 30 ? "the middle of the bunch" : "twentieth wheel"; }
  private get top() { return this.field < 30 ? "Front few wheels" : "Top ten wheels"; }
  private get train() { return this.team.riders.length < 4 ? "Find a wheel" : "Find our train"; }

  say(text: string, from = "Sports director", force = true) { if (!force && this.now - this.last < 14) return false; this.last = this.now; this.log.push({ text, from, team: this.team.name, kit: this.team.kit, at: this.now }); return true; }
  /** One of several ways to put it, at most once every `wait` seconds. */
  private line(key: string, wait: number, options: string[], from?: string) { if (this.now - (this.said.get(key) ?? -1e9) < wait) return; if (this.say(options[Math.floor(this.R() * options.length)], from, false)) this.said.set(key, this.now); }
  private by(o: Partial<Record<Role, string[]>> & { any: string[] }) { return o[this.role] ?? o.any; }
  private dist(m: number) { return this.imperial ? `${Math.round(m / 1609.344)} miles` : `${Math.round(m / 1000)} kilometres`; }

  /** Calls that cannot wait for the last message to finish. */
  private shout(options: string[]) { this.say(options[Math.floor(this.R() * options.length)]); this.log.at(-1)!.urgent = true; }
  mate(u: Unit) { this.line("mate" + u.r.id, 60, [`${first(u.r.name)} is going. Sit on anything that chases.`, `That's ${first(u.r.name)} away for us. Don't pull, let the others work.`]); }
  letGo(name: string, team: string) { this.line("attack", 170, [`${first(name)} from ${team}. Let it go, that won't stay away.`, `Attack from ${team}. Not dangerous. Hold your wheel.`]); }
  covered(mate: string, name: string, saved: boolean) { this.line("covered", 45, saved ? [`${first(mate)} has that one. You stay where you are.`, `Dangerous, but ${first(mate)} is on it. Save your legs.`] : [`${first(mate)} goes with ${first(name)}. Be ready for the next one.`, `${first(mate)} is covering. You're next if it comes back.`]); }
  nobody(name: string, risk: number) { if (risk > 55) this.line("nobody", 90, [`${first(name)} is a danger and we've nobody fresh. Hope someone else chases.`, "That's a strong move and we're empty. Follow the first team that reacts."]); }
  /** The player should cover this one. `only`: nobody else can. `saved`: the team has been protecting them. */
  go(name: string, only: boolean, saved: boolean) {
    this.shout(saved ? [`This is the one. We've saved you for it. Go with ${first(name)}, now!`, `${first(name)} is going and it's worth the effort. Go!`] : only ? [`You're the only one who can cover ${first(name)}. Go now!`, `Nobody else has the legs. Get on ${first(name)}'s wheel, go!`] : [`${first(name)} is dangerous. That's yours, go!`, `Cover ${first(name)}! You're the freshest we've got.`]);
  }
  made() { this.shout(["Good, you're on. Sit there and don't pull.", "Perfect. Stay on that wheel and make the others work."]); }
  missed() { this.line("missed", 60, ["That's gone. Sit back in, we'll find another way.", "Too late for that one. Get back on a wheel and recover."]); }
  lapped() { this.shout(["The bunch is coming round. Hold your line, let them by, then get on the back."]); }
  caught(me: string) { if (me === "P") this.line("caught", 40, this.by({ attacker: ["All back together. Wait for the lull, then go again.", "They're caught. Someone will counter now, be ready."], sprinter: ["All together. Move up and find a wheel.", "Break's done. This suits us."], any: ["That's the break caught. Expect a counter straight away.", "All back together. Stay near the front."] })); }
  award(a: Award, me: Unit, hunt: Hunt | null = null, lead: number | null = null) {
    const h = lead !== null && hunt ? a.riders.findIndex((u) => u.r === hunt.rider.r) : -1;
    if (h >= 0) { const n = (a.segment.type === "sprint" ? SPRINT_POINTS : CLIMB_POINTS)[h], you = hunt!.rider.r === me.r, jersey = hunt!.prize === "points" ? "green" : "polka dots", got = `${you ? "You take" : `${first(hunt!.rider.r.name)} takes`} ${n} point${n === 1 ? "" : "s"} at ${a.segment.name}.`; // Fourth and fifth still score at a sprint, so the exact gap is not known yet.
      const close = a.segment.type === "sprint"; this.say(close ? `${got} ${lead! > 2 ? `That puts ${you ? "you" : "them"} in green.` : lead! >= -2 ? "It's very close for green now." : "Still behind for green, but closer."}` : `${got} ${lead! > 0 ? `That puts ${you ? "you" : "them"} in ${jersey} by ${lead}.` : lead ? `Still ${-lead} behind for ${jersey}.` : `Level for ${jersey} now.`}`); return; }
    const k = a.riders.indexOf(me); if (k >= 0) this.say(k ? `${["", "Second", "Third"][k]} at ${a.segment.name}. Good, now recover.` : `You took ${a.segment.name}! Now get back on a wheel and breathe.`);
  }
  order(o: Order) { this.say({ plan: "Okay, back to the plan.", chase: "Right, everyone on the front. Bring them back.", sit: "Nobody pulls. Make the other teams do it.", attack: "Send one. Go when it slows.", leadout: "Line it out. Get our sprinter to the front." }[o]); }

  tick(q: Situation) {
    this.now = q.time; const { left, laps } = q, once = 1e9, crit = laps !== null;
    if (q.time > 4 && this.team.guard) this.line("start", once, [this.team.why]);
    else if (q.time > 4 && crit) this.line("start", once, this.by({ attacker: ["Short laps, and it never stops. Go when it slows after a sprint and they'll struggle to see you."], any: ["Stay in the front third. From the back you'll never get across when it splits.", "Position is everything here. Stay near the front, and you'll have legs when it counts."] }));
    else if (q.time > 4) this.line("start", once, this.by({ leader: [`Long way to go. Stay sheltered, stay fed, and stay in the front third.`], sprinter: ["Quiet day until the finish. Every watt you save now you get back in the sprint."], attacker: ["First moves will come early. Don't chase everything, pick one with good legs in it."], any: [q.protected ? "The team rides for you today. Stay sheltered and stay near the front." : `We ride for ${first(this.team.leader.r.name)} today. Keep them out of the wind.`] }));
    if (q.hunt && q.time > 45 && q.time < 400) this.line("hunt", once, [q.hunt.why]);
    if (q.group !== this.was) {
      if (q.group[0] === "E" && this.was === "P" && !crit) this.line("away", 90, ["You've got a gap. Settle in, short turns, everyone works.", "Nice. Don't look back. Find a pace you can hold."]);
      if (q.group === "P" && this.was[0] === "A") this.line("back", 60, ["You're back in. Drink, sit in, recover."]);
      this.was = q.group;
    }
    // Groups split and join at every corner of a criterium, so wait until the gap is real.
    if (crit) { if (q.group[0] !== "E") this.clear = false; else if (q.gap < -5 && !this.clear) { this.clear = true; this.line("away", 300, ["You've got a gap. Settle in, short turns, everyone works.", "Nice. Don't look back. Find a pace you can hold."]); } }
    if (q.group[0] === "A") {
      if (q.gap < 25 && left > 2000) this.line("dropped", 170, [`${secs(q.gap)} to the bunch. Close it steadily, don't sprint at it.`, `They're right there, ${secs(q.gap)}. Use the riders around you.`]);
      else if (this.now - (this.said.get("cheer") ?? -1e9) > 170) { const t = CHEER[this.cheered % CHEER.length]; if (this.say(t, undefined, false)) { this.cheered++; this.said.set("cheer", this.now); } }
    }
    // The last kilometres mean something different to a rider in front, in the bunch and behind it.
    if (crit) {
      const out = q.group[0] === "E" && q.gap < -8;
      if (q.group[0] === "A") { if (laps === 1) this.line("a1", once, ["Last lap. Finish it off, you've earned the beer."]); }
      else if (laps === 1) this.line("k1", once, out ? ["Bell lap and you're clear! Watch the others, don't lead it out."] : this.by({ sprinter: [`Bell lap! Be ${this.field < 12 ? "at the front" : "in the first five"} into the last corner.`], any: ["Bell lap. Everything you've got left.", "One to go. Move up now or not at all."] }));
      else if (laps <= 2) this.line("k3", once, out ? [`Two to go, ${secs(-q.gap)} in hand. Keep rolling, then race it.`] : this.by({ leader: [`Two to go. ${this.top}, no lower.`], sprinter: [`Two to go. ${this.train} and don't lose it.`], any: ["Two to go. One big pull, then you're done."] }));
      else if (laps <= 5) this.line("k5", once, out ? [`Lap cards are out. Five to go and ${secs(-q.gap)}. This can stay away.`] : ["Lap cards are out, five to go. Move up now.", `Five to go. If you're past ${this.middle}, fix that this lap.`]);
      else if (q.half) this.line("k10", once, ["That's half-way. Drink now, while it's steady.", "Half-way. Keep something for the last five laps."]);
    }
    else if (q.group[0] === "E" && q.gap < -8 && left < 5200) this.line(left < 1100 ? "e1" : left < 3100 ? "e3" : "e5", once, left < 1100 ? ["Last kilometre and you're clear! Watch the others, don't lead it out."] : left < 3100 ? [`Three to go, ${secs(-q.gap)} in hand. Keep rolling, then race it.`] : [`Five to go with ${secs(-q.gap)}. This can stay away. Everything now.`]);
    else if (q.group[0] === "A") { if (left < 1100) this.line("a1", once, ["Last kilometre. Finish it off, you've earned the beer."]); }
    else if (left < 1100) this.line("k1", once, this.by({ sprinter: ["Last kilometre! Stay on the wheel. Wait. Wait for it.", "Final K. Don't go before 200."], any: ["Last kilometre. Everything you've got left.", "One K to go. Empty it."] }));
    else if (left < 3100) this.line("k3", once, this.by({ leader: [`Three to go. ${this.top}, no lower.`], sprinter: [`Three K. ${this.train} and don't lose it.`], any: ["Three to go. Take one big pull, then you're done."] }));
    else if (left < 5200) this.line("k5", once, ["Five to go. It gets fast from here, so move up now.", `Five K left. If you're past ${this.middle}, fix that now.`]);
    else if (left < 16500 && left > 9000) this.line("k10", once, [`${this.dist(left)} left. Eat now, you won't get another chance.`, `${this.dist(left)} to go. Keep something for the finish.`]);
    if (q.reserve < 0.18) this.line("empty", 150, ["You're deep in the red. Get on a wheel and breathe.", "Ease off, you're cooked. Find shelter now."]);
    else if (q.onFront > 50 && q.group === "P" && left > 1500) this.line("front", 120, this.by({ any: ["You've done your turn. Swing off.", "Good pull. Now let someone else have the wind."], leader: ["What are you doing on the front? Get out of the wind.", "Off the front. You're no use to us tired."], sprinter: ["You're a sprinter, not a tractor. Get off the front."] }));
    // Drifting at the back is fine for a moment. After that somebody has to say it, and louder when something is happening.
    this.asleep = q.group === "P" && q.position > 0.7 ? this.asleep + 1 : 0;
    if (this.asleep > 15 && left > 1500) { const hot = left < 8000 || q.threat > 55; this.line("rear", hot ? (crit ? 110 : 60) : crit ? 240 : 130, hot ? ["Wake up! It's about to split and you're at the back. Move up now.", "You can't race from there. Get to the front third, now."] : ["You're too far back. Move up on the outside while it's easy.", q.protected ? "I need you further up. If it splits back there, your race is over." : "I need you further up. If someone goes, you can't cover it from there.", `Last wheels again. Drift forward, ${this.field < 30 ? "a few" : "ten"} places.`]); }
    // When the rider we have been saving should spend it.
    const strong = q.reserve > 0.6 && q.group === "P"; if (q.protected && strong && q.plan !== "sprint" && left < 9000 && left > 1500 && (q.edge > 0.08 || left < 4000 || q.climbing) && !this.said.has("spend")) { this.said.set("spend", this.now); this.shout(q.climbing ? ["They're hurting on this climb and you're not. Attack now!"] : ["This is what we saved you for. They're tired. Attack now!", "Now. Hit them hard and don't look back!"]); }
    if (q.protected && q.plan === "sprint" && left < 230 && !this.said.has("open")) { this.said.set("open", this.now); this.shout(["Go! Go! Go!"]); }
    // A dangerous group is getting away without us and you can still reach it.
    if (q.threat > 62 && q.group === "P" && q.breakGap > 5 && q.breakGap < 25 && strong && q.position < 0.6 && (!q.protected || !q.able.length) && left > 3000 && this.now - (this.said.get("bridge") ?? -1e9) > 200) { this.said.set("bridge", this.now); this.shout(q.able.length ? [`That group is dangerous and you're fresh. ${secs(q.breakGap)}. Go across.`] : [`We've nobody else to send. ${secs(q.breakGap)} to the front. Go across now!`]); }
    if (q.group === "P" && q.time > 420 && left > 6000 && (q.able.length || q.spent.length)) this.line("team", 480, [`${q.able.length ? `${list(q.able)} still ${q.able.length > 1 ? "look" : "looks"} good.` : "Nobody has much left."}${q.spent.length ? ` ${list(q.spent)} ${q.spent.length > 1 ? "are" : "is"} struggling.` : ""}${q.able.length < 2 && !q.protected ? " We may need you." : ""}`]);
    if (q.next?.segment && q.next.at - q.s < 1700 && q.next.at - q.s > 500 && q.group[0] !== "A") { const g = q.next.segment, h = q.hunt && (q.hunt.prize === "points") === (g.type === "sprint") && (!q.hunt.rider.r.id || q.hunter !== "behind") ? q.hunt : null, when = crit ? "Bonus sprint next time round." : `${g.name} in a mile.`; this.line("seg" + q.next.at, once, h ? [`${when} ${h.rider.r.id ? `${first(h.rider.r.name)} ${q.hunter === "ahead" ? "is up the road and goes for this one." : "goes for this one. Keep them near the front."}` : `${(h.prize === "points" ? SPRINT_POINTS : CLIMB_POINTS)[0]} points for ${h.prize === "points" ? "green" : "polka dots"}. This one is yours, so be up there.`}`] : crit ? [`Bonus sprint next time round. ${g.bonusSeconds?.[0]} seconds for first${this.role === "helper" ? ", so take them off the others if you can." : ". Worth having if you're close."}`] : g.type === "sprint" ? [`${g.name} in a mile. ${g.bonusSeconds ? `${g.bonusSeconds[0]} seconds on the line${this.role === "helper" ? ", so take them off the others if you can." : ". Worth having if you're close."}` : "Points only."}`] : [`${g.name} coming up. Climbers' points at the top.`]); }
    const v = q.virtual; if (v && v.by > 5 && left > 1500) this.line("virtual", 300, v.you ? [`You're in yellow on the road by ${secs(v.by)}. Keep this going.`] : v.mate ? [`${first(v.name)} is in yellow on the road. Nobody pulls for the others.`] : v.defend ? [`${first(v.name)} is taking yellow from us, by ${secs(v.by)}. We have to ride.`] : v.own ? [`${first(v.name)} is in yellow on the road by ${secs(v.by)}, and that's the leader's own teammate. They won't chase, so somebody else has to.`] : [`${first(v.name)} is in yellow on the road by ${secs(v.by)}. Let the leader's team chase first.`]);
    const out = q.breakGap > 10;
    if (out && q.group === "P") {
      const who = q.breakSize === 1 ? "One rider" : `${q.breakSize} riders`;
      if (q.mates.length) this.line("matesaway", 240, [`${first(q.mates[0])} is up the road, ${secs(q.breakGap)}. We don't pull.`, `${secs(q.breakGap)} to ${first(q.mates[0])}'s group. Sit on, let them chase.`]);
      else this.line("gap", 200, this.by({ any: [`${who} away, ${secs(q.breakGap)}. We'll help bring that back.`, `Gap is ${secs(q.breakGap)}. ${who}. Be ready to ride.`], sprinter: [`${who} away, ${secs(q.breakGap)}. The team will handle it.`], leader: [`${who} up the road, ${secs(q.breakGap)}. Not your problem yet.`], attacker: [`${who} gone, ${secs(q.breakGap)}, and we missed it. Bridge or wait.`] }));
    }
    if (q.group[0] === "E" && q.gap < -8) if (Math.abs(q.gap - this.told) > 8) { this.told = q.gap; this.line("lead", 120, -q.gap < this.lead - 5 ? [`${secs(-q.gap)}. They're coming back at you. Push on.`, `Gap's down to ${secs(-q.gap)}. Don't panic, stay smooth.`] : [`${secs(-q.gap)} over the bunch. Keep turning.`, `${secs(-q.gap)}. They're not organised back here.`, `Up to ${secs(-q.gap)}. Everybody pulls, nobody sits on.`, `${secs(-q.gap)}. Drink while it's steady.`]); this.lead = -q.gap; }
    if (q.tired && (!crit || q.half)) this.line("tired" + q.tired, 1e9, ["I'm done. I've got nothing left.", "Legs are gone. Go on without me.", "That's me finished. Good luck."], q.tired);
  }
}
