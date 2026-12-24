import type { Sample } from "../devices/fit";
import type { SegmentResult } from "../sim/ride";
import { bestPower, cadences, columns, curveDurations, energyKcal, heartRates, highest, histogram, HR_ZONES, lapTable, mean, perSecond, roundStep, trainingLoad, weightedPower, zoneColor, ZONES, zoneTimes, type Best } from "./analysis";
import { CADENCE, chart, DARK, GRID, HEART, INK, label, outlined } from "./chart";
import { clock, el } from "./dom";
import { table } from "./results";
import type { Settings } from "./settings";

export interface ReportOptions {
  /** The course or stage, and what kind of ride it was. */
  name: string; kind: string; s: Settings; samples: Sample[]; seconds: number; meters: number; climbed: number; laps: number[]; segments: SegmentResult[];
  /** The Results tab, which opens first. Null for a ride with nothing to report there. */
  results: Node[] | null; buttons: HTMLElement[]; /** The line beside the buttons. */ note: (string | Node)[];
}
const whole = (v: number | null) => (v === null ? "--" : `${Math.round(v)}`), num = (t: string) => el("span", { className: "num", textContent: t }), long = (d: number) => (d < 60 ? `${d} s` : d % 60 ? clock(d) : `${d / 60} min`);
const note = (t: string) => el("p", { className: "note", textContent: t }), none = (t: string) => el("div", { className: "none" }, note(t));
const stats = (title: string, rows: [string, string, string?][], empty = "") => el("section", {}, el("h2", { textContent: title }), empty ? note(empty) : el("dl", {}, ...rows.map(([k, v, unit]) => el("div", {}, el("dt", { textContent: k }), el("dd", {}, num(v), ...(unit && v !== "--" ? [` ${unit}`] : []))))));

/** Everything about the ride that just ended, over the view of the course. */
export function report(o: ReportOptions) {
  const { s, samples } = o, imp = s.imperial, U = imp ? 1609.344 : 1000, watts = perSecond(samples), average = mean(watts), weighted = weightedPower(watts), load = weighted === null ? null : trainingLoad(watts.length, weighted, s.ftp), hrs = heartRates(samples), topHr = highest(hrs);
  const kg = (w: number | null) => (w === null ? "--" : (w / s.weightKg).toFixed(1)), item = (v: string, k: string) => el("div", {}, el("dd", { className: "num", textContent: v }), el("dt", { textContent: k }));

  const general = () => {
    const rpm = cadences(samples), kmh = (ms: number) => (ms * 3600 / U).toFixed(1), speed = imp ? "mph" : "km/h", laps = lapTable(o.laps, samples), types = { sprint: "Sprint", kom: "Climb" };
    return [el("div", { className: "stats" },
      stats("Power", [["Average", whole(average), "W"], ["Weighted average", whole(weighted), "W"], ["Maximum", whole(highest(watts)), "W"], ["Average W/kg", kg(average)], ["Weighted W/kg", kg(weighted)], ["Intensity", weighted === null ? "--" : `${Math.round((weighted / s.ftp) * 100)}`, "% of threshold"]]),
      stats("Heart rate", [["Average", whole(mean(hrs)), "bpm"], ["Maximum", whole(topHr), "bpm"]], hrs.length ? "" : "No heart rate was recorded."),
      stats("Cadence", [["Average, pedaling", whole(mean(rpm)), "rpm"], ["Maximum", whole(highest(rpm)), "rpm"]], rpm.length ? "" : "No cadence was recorded."),
      stats("Road", [["Average speed", o.seconds > 0 ? kmh(o.meters / o.seconds) : "--", speed], ["Maximum speed", samples.length ? kmh(Math.max(highest(samples.map((q) => q.speed))!, o.seconds > 0 ? o.meters / o.seconds : 0)) : "--", speed], ["Climbing", whole(o.climbed * (imp ? 3.28084 : 1)), imp ? "ft" : "m"]])),
      note(weighted === null ? "Weighted average, intensity and training load need at least 30 seconds of riding." : `Intensity and training load use your threshold power of ${Math.round(s.ftp)} W. An hour at threshold is a load of 100.`),
      el("div", { className: "tables" }, ...(laps.length ? [el("section", {}, el("h2", { textContent: "Laps" }), table(["", "Time", "Watts", "bpm"], laps.map((l, i) => ({ me: false, cells: [l.part ? "Unfinished" : `${i + 1}`, clock(l.seconds, true), whole(l.power), whole(l.hr)] }))))] : []),
        ...(o.segments.length ? [el("section", {}, el("h2", { textContent: "Sprints and climbs" }), table(["", "", "Lap", "Time"], o.segments.map((r) => ({ me: false, cells: [r.segment.name, types[r.segment.type], `${r.lap}`, clock(r.seconds, true)] }))))] : []))];
  };

  /** Bars over faint zone bands, with the average marked and the time in each zone below. */
  const spread = (title: string, values: ArrayLike<number>, unit: string, zones: [number, string][], reference: number, width: number, from: number, to: number) => {
    const h = histogram(values, width, from, to), end = from + width * h.counts.length, most = Math.max(...h.counts), avg = mean(values)!, times = zoneTimes(values, reference, zones);
    const c = chart(`${title}. Average ${Math.round(avg)} ${unit}`, (g, w, H) => {
      const foot = H - 18, top = 40, x = (v: number) => ((v - from) / (end - from)) * w;
      zones.forEach(([edge, color], i) => { const a = Math.max(0, x(i ? zones[i - 1][0] * reference : from)), b = Math.min(w, x(edge * reference)); if (b - a < 1) return; g.globalAlpha = 0.34; g.fillStyle = color; g.fillRect(a, 0, b - a, foot); g.globalAlpha = 1; if (b - a > 20) label(g, `Z${i + 1}`, (a + b) / 2, 9, "center", INK); });
      const bar = w / h.counts.length; g.fillStyle = INK; h.counts.forEach((n, i) => { if (!n) return; const tall = Math.max(2, (n / most) * (foot - top)); g.beginPath(); g.roundRect(i * bar + 1, foot - tall, Math.max(1, bar - 2), tall, [Math.min(4, bar / 3), Math.min(4, bar / 3), 0, 0]); g.fill(); });
      const step = roundStep(end - from, Math.min(10, w / 48)); for (let v = Math.ceil(from / step) * step; v <= end; v += step) { const t = x(v); label(g, `${v}`, Math.max(0, Math.min(w, t)), foot + 10, t < 12 ? "left" : t > w - 12 ? "right" : "center"); }
      const text = `Average ${Math.round(avg)} ${unit}`, at = x(avg); g.font = "bold 12px 'Segoe UI',sans-serif"; const wide = g.measureText(text).width + 14, left = Math.max(0, Math.min(w - wide, at - wide / 2)); g.fillStyle = DARK; g.fillRect(at - 2, 34, 4, foot - 34); g.fillStyle = "#f4c430"; g.fillRect(at - 1, 34, 2, foot - 34); g.beginPath(); g.roundRect(left, 17, wide, 18, 4); g.fill(); label(g, text, left + 7, 26.5, "left", DARK, g.font);
    });
    const total = times.reduce((a, b) => a + b, 0);
    return el("section", {}, el("h2", { textContent: title }), c.node, el("ul", { className: "zones" }, ...times.map((t, i) => { const dot = el("i"); dot.style.background = zones[i][1]; return el("li", { title: `${total ? Math.round((t / total) * 100) : 0}% of the time` }, dot, el("span", { textContent: `Z${i + 1}` }), el("b", { textContent: clock(t) })); })));
  };

  const timeline = () => {
    if (samples.length < 10) return [none("This ride is too short to draw. A graph needs at least 10 seconds.")];
    const on = { power: true, hr: hrs.length > 0, cadence: false }, rpm = cadences(samples), cols = columns(samples, 560), n = samples.length, find = (v: number | null, k: "power" | "hr") => samples.findIndex((q) => q[k] === v), peak = highest(samples.map((q) => q.power))!, peakAt = find(peak, "power"), hrAt = find(topHr, "hr");
    const step = Math.max(50, roundStep(peak * 1.12, 4)), rows = Math.ceil((peak * 1.12) / step), beats = Math.ceil(Math.max(160, (topHr ?? 0) * 1.08, highest(rpm) ?? 0) / rows / 10) * 10, L = 44, R = 40, T = 10, B = 20; let hover = -1;
    const says = el("span", { className: "says" }); says.ariaLive = "polite";
    const c = chart("Power, heart rate and cadence through the ride. Use the left and right arrow keys to read it.", (g, w, h) => {
      const W = w - L - R, H = h - T - B, x = (i: number) => L + (i / n) * W, yw = (v: number) => T + H - (v / (step * rows)) * H, yb = (v: number) => T + H - (Math.min(v, beats * rows) / (beats * rows)) * H, mid = (q: { from: number; to: number }) => x((q.from + q.to) / 2);
      for (let i = 0; i <= rows; i++) { const y = T + H - (i / rows) * H; g.fillStyle = GRID; g.fillRect(L, y, W, 1); if (on.power) label(g, `${i * step}`, L - 7, y, "right"); if (on.hr || on.cadence) label(g, `${i * beats}`, L + W + 7, y); }
      const every = [5, 10, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200].find((q) => n / q <= Math.max(3, W / 80)) ?? 14400; for (let t = 0; t <= n - 1; t += every) label(g, clock(t), Math.min(x(t), w - 16), h - 9, "center");
      const holds = (q: { from: number; to: number }, i: number) => i >= q.from && i < q.to;
      if (on.power) {
        const v = (q: (typeof cols)[number]) => (holds(q, peakAt) ? peak : q.power); for (const q of cols) { g.fillStyle = zoneColor(q.power, s.ftp); g.globalAlpha = 0.85; const y = yw(v(q)); g.fillRect(x(q.from), y, x(q.to) - x(q.from) + 0.5, T + H - y); } g.globalAlpha = 1;
        g.beginPath(); cols.forEach((q) => g.lineTo(mid(q), yw(v(q)))); g.lineJoin = "round"; g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.stroke();
      }
      const line = (k: "hr" | "cadence", color: string) => { g.beginPath(); let drawing = false; for (const q of cols) { const v = q[k]; if (v === null) { drawing = false; continue; } if (drawing) g.lineTo(mid(q), yb(v)); else { g.moveTo(mid(q), yb(v)); g.lineTo(mid(q) + 0.5, yb(v)); } drawing = true; } outlined(g, color); };
      if (on.cadence) line("cadence", CADENCE); if (on.hr) line("hr", HEART);
      const mark = (i: number, y: number, text: string, color: string, before = false) => { const X = x(i + 0.5), Y = Math.max(20, y - 4); g.fillStyle = color; g.strokeStyle = DARK; g.lineWidth = 3; g.beginPath(); g.moveTo(X, Y); g.lineTo(X - 5, Y - 7); g.lineTo(X + 5, Y - 7); g.closePath(); g.stroke(); g.fill(); g.font = "bold 13px 'Segoe UI',sans-serif"; const right = X > w - 90 || (before && X > L + 80); g.textAlign = right ? "right" : "left"; g.textBaseline = "middle"; g.strokeText(text, X + (right ? -9 : 9), Y - 5); g.fillStyle = INK; g.fillText(text, X + (right ? -9 : 9), Y - 5); };
      if (on.power && peak > 0) mark(peakAt, yw(peak), `${peak} W`, "#f4c430"); if (on.hr && topHr !== null) mark(hrAt, yb(topHr), `${topHr} bpm`, HEART, on.power && Math.abs(x(hrAt) - x(peakAt)) < 90 && Math.abs(yb(topHr) - yw(peak)) < 20);
      if (hover >= 0) { g.fillStyle = "#fff"; g.fillRect(x(hover + 0.5), T, 1, H); }
    }, "time");
    const read = (i: number) => { hover = Math.max(-1, Math.min(n - 1, i)); const q = samples[hover]; says.textContent = q ? [clock(q.t), `${q.power} W`, ...(q.hr ? [`${q.hr} bpm`] : []), ...(q.cadence !== null ? [`${q.cadence} rpm`] : [])].join("   ") : ""; c.draw(); };
    c.canvas.onpointermove = (e) => { const b = c.canvas.getBoundingClientRect(); read(Math.max(0, Math.floor(((e.clientX - b.left - L) / (b.width - L - R)) * n))); }; c.canvas.onpointerleave = () => read(-1); c.canvas.tabIndex = 0; c.canvas.onblur = () => read(-1);
    c.canvas.onkeydown = (e) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return; e.preventDefault(); read(hover < 0 ? (d > 0 ? 0 : n - 1) : Math.max(0, hover + d * (e.shiftKey ? 1 : Math.max(1, Math.round(n / 120))))); };
    const toggle = (k: keyof typeof on, name: string, color: string, has: boolean) => { const b = el("input", { type: "checkbox", checked: on[k], disabled: !has }), i = el("i"); i.style.background = color; b.onchange = () => { on[k] = b.checked; c.draw(); }; return el("label", { className: has ? "" : "off" }, b, i, has ? name : `${name} (not recorded)`); };
    const step2 = Math.max(10, roundStep(peak, 60)), maxHr = s.maxHr || topHr || 0, low = Math.floor(Math.min(maxHr * 0.5, ...(hrs.length ? [hrs.reduce((a, b) => Math.min(a, b))] : [])) / 3) * 3;
    return [c.node, el("div", { className: "keys2" }, toggle("power", "Power", "#fff", true), toggle("hr", "Heart rate", HEART, hrs.length > 0), toggle("cadence", "Cadence", CADENCE, rpm.length > 0), says),
      el("div", { className: "spreads" }, spread("Power distribution", watts, "W", ZONES, s.ftp, step2, 0, Math.max(peak + 1, s.ftp * 1.25)),
        hrs.length ? spread("Heart rate distribution", hrs, "bpm", HR_ZONES, maxHr, 3, low, Math.max(maxHr, topHr!) + 1) : el("section", {}, el("h2", { textContent: "Heart rate distribution" }), none("No heart rate was recorded. Pair a heart rate strap on the home screen to see it here."))),
      ...(hrs.length ? [note(s.maxHr ? `Heart rate zones use your maximum of ${s.maxHr} bpm.` : `Heart rate zones use ${topHr} bpm, the highest in this ride, because your maximum is not set. Add it under Rider and bike for better zones.`)] : [])];
  };

  const best = () => {
    if (watts.length < 5) return [none("This ride is too short. Best power needs at least 5 seconds.")];
    const all = bestPower(watts), curve = bestPower(watts, curveDurations(watts.length)), end = Math.max(60, curve[curve.length - 1].seconds), step = Math.max(50, roundStep(curve[0].watts * 1.08, 5)), rows = Math.max(1, Math.ceil((curve[0].watts * 1.08) / step)), L = 48, R = 16, T = 12, B = 24; let hover: Best | null = null;
    const span = Math.log(end / 5), c = chart("Best average power by duration. The table has the same numbers.", (g, w, h) => {
      const W = w - L - R, H = h - T - B, x = (d: number) => L + (Math.log(d / 5) / span) * W, y = (v: number) => T + H - (v / (step * rows)) * H;
      for (let i = 0; i <= rows; i++) { g.fillStyle = GRID; g.fillRect(L, y(i * step), W, 1); label(g, `${i * step}`, L - 8, y(i * step), "right"); }
      for (const d of [5, 15, 30, 60, 120, 300, 600, 1200, 3600]) if (d <= end) { g.fillStyle = GRID; g.fillRect(x(d), T, 1, H); label(g, long(d), Math.min(x(d), w - 22), h - 9, "center"); }
      if (curve.length > 1) { curve.slice(1).forEach((q, i) => { const p = curve[i]; const a = Math.round(x(p.seconds)), b = Math.round(x(q.seconds)); g.beginPath(); g.moveTo(a, T + H); g.lineTo(a, y(p.watts)); g.lineTo(b, y(q.watts)); g.lineTo(b, T + H); g.fillStyle = zoneColor((p.watts + q.watts) / 2, s.ftp); g.globalAlpha = 0.6; g.fill(); }); g.globalAlpha = 1; g.beginPath(); for (const q of curve) g.lineTo(x(q.seconds), y(q.watts)); g.strokeStyle = "#fff"; g.lineWidth = 2; g.lineJoin = "round"; g.stroke(); }
      for (const q of all) { g.beginPath(); g.arc(x(q.seconds), y(q.watts), 4.5, 0, 7); g.fillStyle = "#fff"; g.fill(); g.lineWidth = 2; g.strokeStyle = DARK; g.stroke(); }
      if (s.ftp < step * rows) { g.setLineDash([5, 5]); g.lineWidth = 1; g.strokeStyle = "#fff"; g.beginPath(); g.moveTo(L, y(s.ftp)); g.lineTo(L + W, y(s.ftp)); g.stroke(); g.setLineDash([]); g.font = "12px 'Segoe UI',sans-serif"; g.strokeStyle = DARK; g.lineWidth = 3; g.textAlign = "left"; g.textBaseline = "middle"; g.strokeText("Threshold", L + 6, y(s.ftp) - 9); label(g, "Threshold", L + 6, y(s.ftp) - 9, "left", INK); }
      if (hover) { const text = `${long(hover.seconds)}: ${Math.round(hover.watts)} W`, X = x(hover.seconds); g.fillStyle = "#fff"; g.fillRect(X, T, 1, H); g.font = "bold 13px 'Segoe UI',sans-serif"; const wide = g.measureText(text).width + 14, left = Math.max(L, Math.min(w - wide, X - wide / 2)); g.fillStyle = "#f4c430"; g.beginPath(); g.roundRect(left, T, wide, 20, 4); g.fill(); label(g, text, left + 7, T + 10.5, "left", DARK, g.font); }
    }, "curve");
    c.canvas.onpointermove = (e) => { const b = c.canvas.getBoundingClientRect(), d = 5 * Math.exp(((e.clientX - b.left - L) / (b.width - L - R)) * span); hover = curve.reduce((a, q) => (Math.abs(Math.log(q.seconds / d)) < Math.abs(Math.log(a.seconds / d)) ? q : a)); c.draw(); }; c.canvas.onpointerleave = () => { hover = null; c.draw(); };
    return [el("div", { className: "best" }, c.node, el("div", {}, table(["Time", "Watts", "W/kg", "Began at"], all.map((b) => ({ me: false, cells: [long(b.seconds), whole(b.watts), kg(b.watts), clock(b.from)] }))), ...(watts.length < 3600 ? [note("Longer times appear when a ride is long enough for them.")] : [])))];
  };

  const pages: [string, () => Node[]][] = [...(o.results ? [["Results", () => o.results!] as [string, () => Node[]]] : []), ["General", general], ["Timeline", timeline], ["Best power", best]], body = el("div", { className: "body", id: "report-body", tabIndex: 0 }), made = new Map<number, Node[]>(); body.role = "tabpanel";
  const tabs = pages.map(([name], i) => { const b = el("button", { textContent: name, id: `report-tab-${i}` }); b.role = "tab"; b.setAttribute("aria-controls", body.id); b.onclick = () => open(i); return b; }), bar = el("div", { className: "tabs" }, ...tabs); bar.role = "tablist";
  const open = (i: number) => { tabs.forEach((b, j) => { b.className = i === j ? "on" : ""; b.ariaSelected = `${i === j}`; b.tabIndex = i === j ? 0 : -1; }); if (!made.has(i)) made.set(i, pages[i][1]()); body.setAttribute("aria-labelledby", tabs[i].id); body.replaceChildren(...made.get(i)!); body.scrollTop = 0; };
  bar.onkeydown = (e) => { if (e.repeat) return; const n = tabs.length, i = tabs.indexOf(document.activeElement as HTMLButtonElement), to = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i + n - 1) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1; if (i < 0 || to < 0) return; e.preventDefault(); open(to); tabs[to].focus(); };
  const box = el("div", { className: "sheet" }, el("header", {}, el("h1", { textContent: o.name, id: "report-name" }), el("p", { textContent: o.kind })),
    el("dl", { className: "heads" }, item(whole(average), "average watts"), item((o.meters / U).toFixed(2), imp ? "miles" : "kilometers"), item(clock(o.seconds, true), "time"), item(whole(energyKcal(watts)), "kcal"), item(whole(load), "training load")), bar, body, el("footer", {}, el("div", { className: "acts" }, ...o.buttons), el("p", {}, ...o.note)));
  box.role = "dialog"; box.tabIndex = -1; box.setAttribute("aria-labelledby", "report-name"); open(0);
  return { node: el("div", { className: "report" }, box), focus: () => box.focus() };
}
