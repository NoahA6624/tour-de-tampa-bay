import { RAINBOW, type Kit } from "./kits";

/** Paints a team pattern on the jersey print, which is 1024 wide and 512 high. The middle of the back is x = 512, the zip x = 0 and 1024. */
export function paint(g: CanvasRenderingContext2D, k: Kit) {
  const Y = (v: number) => (1 - v) * 512, band = (from: number, to: number, c: string) => { g.fillStyle = c; g.fillRect(0, Y(to), 1024, (to - from) * 512); };
  const fade = (stops: [number, string][]) => { const h = g.createLinearGradient(0, Y(1), 0, Y(0.1)); for (const [t, c] of stops) h.addColorStop(t, c); g.fillStyle = h; g.fillRect(0, 0, 1024, 512); };
  /** Fills everything below a wavy line. */
  const swell = (v: number, high: number, waves: number, c: string, shift = 0) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, 512); for (let x = 0; x <= 1024; x += 8) g.lineTo(x, Y(v) - high * Math.sin((x / 1024) * waves * 2 * Math.PI + shift)); g.lineTo(1024, 512); g.fill(); };
  const line = (w: number, c: string, ...p: number[]) => { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  switch (k.pattern) {
    case "rainbow": RAINBOW.forEach((c, i) => (i ? swell(0.97 - i * 0.112, 13, 4, c, i * 0.35) : band(0, 1.1, c))); break;
    case "splash": {
      fade([[0, k.base], [0.42, k.base], [0.62, "#f7a85a"], [0.86, k.accent], [1, k.accent]]);
      let n = 7; const R = () => (n = (n * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 150; i++) { const v = 0.12 + R() * 0.62, x = R() * 1024, r = 2 + R() ** 3 * 15; g.fillStyle = ["#ffd84a", "#ffffff", "#e8318a", v > 0.4 ? k.accent : k.base][i % 4]; g.globalAlpha = 0.85; g.beginPath(); g.ellipse(x, Y(v), r * 1.4, r, 0, 0, 7); g.fill(); } g.globalAlpha = 1; break;
    }
    case "greek": {
      const key = (v: number, h: number) => { band(v, v + h, k.accent); const s = (h * 512) / 7, y = Y(v + h) + s, w = 1024 / 32; g.save(); g.lineCap = "butt"; g.lineJoin = "miter"; for (let i = 0; i < 32; i++) { const x = i * w, q = w / 7; line(s, k.base, x, y + 5 * s - s / 2, x + q, y + 5 * s - s / 2, x + q, y + s / 2, x + 6 * q, y + s / 2, x + 6 * q, y + 3.4 * s, x + 3.3 * q, y + 3.4 * s, x + 3.3 * q, y + 2.1 * s); line(s, k.base, x + q, y + 4.5 * s, x + w, y + 4.5 * s); } g.restore(); band(v - 0.012, v, k.trim!); band(v + h, v + h + 0.012, k.trim!); };
      key(0.825, 0.085); key(0.135, 0.085); break;
    }
    case "tartan": {
      const set = 1024 / 8, bars: [number, number, string, number][] = [[0, 44, k.accent, 0.75], [56, 7, "#0a1a2e", 0.8], [70, 7, "#0a1a2e", 0.8], [20, 4, k.trim!, 0.9], [98, 5, "#ffffff", 0.75], [108, 8, "#b5202e", 0.8]];
      for (let i = 0; i < 8; i++) for (const [at, w, c, a] of bars) { g.globalAlpha = a; g.fillStyle = c; g.fillRect(i * set + at, 0, w, 512); }
      for (let i = 0; i < 6; i++) for (const [at, w, c, a] of bars) { g.globalAlpha = a * 0.72; g.fillStyle = c; g.fillRect(0, (i * set + at) * 0.72, 1024, w * 0.72); }
      g.globalAlpha = 1; band(0.69, 0.785, k.base); break;
    }
    case "cuban": for (let i = 0; i < 5; i++) band(0.1 + i * 0.13, 0.165 + i * 0.13, k.trim!); band(0.69, 1.1, k.base); band(0.79, 1.1, k.accent); band(0.105, 0.14, k.accent); break;
    case "pirate": {
      g.fillStyle = k.accent; g.beginPath(); g.moveTo(0, 512); let n = 3; for (let i = 0; i <= 64; i++) { n = (n * 16807) % 2147483647; g.lineTo(i * 16, Y(0.3) + (i % 2 ? -1 : 1) * (6 + (n % 17))); } g.lineTo(1024, 512); g.fill(); g.lineWidth = 5; g.strokeStyle = k.trim!; g.stroke();
      band(0.8, 0.812, k.trim!); band(0.105, 0.135, k.trim!); break;
    }
    case "waves": swell(0.42, 14, 5, "#bdeff0"); swell(0.34, 14, 5, "#7fdfe0", 1.6); swell(0.26, 13, 5, k.accent, 3.1); swell(0.175, 11, 5, "#0e8fa3", 4.6); band(0.8, 0.83, k.trim!); band(0.845, 0.86, "#ffc247"); band(0.875, 0.885, "#f0486a"); break;
    case "cables": for (const x of [0, 512, 1024]) for (let i = 0; i < 13; i++) for (const s of [1, -1]) line(3, i % 3 ? k.trim! : k.accent, x, Y(0.9 - i * 0.012), x + s * 262, Y(0.79 - i * 0.055)); band(0.105, 0.15, k.accent); break;
    case "scales": g.lineWidth = 3; for (let r = 0; r < 18; r++) for (let c = -1; c < 33; c++) { const x = c * 32 + (r % 2) * 16, y = r * 30; g.fillStyle = (r + c * 3) % 5 ? "#26352a" : "#2d4232"; g.strokeStyle = "#131a15"; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x, y + 26, x + 16, y + 36); g.quadraticCurveTo(x + 32, y + 26, x + 32, y); g.fill(); g.stroke(); } band(0.69, 0.785, k.base); band(0.785, 0.8, k.accent); band(0.105, 0.16, k.accent); band(0.17, 0.185, k.trim!); break;
    case "yoke": band(0.8, 1.1, k.accent); band(0.785, 0.8, k.trim!); band(0.105, 0.16, k.accent); band(0.17, 0.185, k.trim!); break;
  }
}
/** Sleeve colors as a strip running from the shoulder (left) to the wrist (right). */
export function paintSleeve(g: CanvasRenderingContext2D, w: number, k: Kit) { let from = 0; for (const [to, c] of k.sleeve ?? [[1, k.base]]) { g.fillStyle = c; g.fillRect(from, 0, w, 4); from = (to * 0.83 * w) / 2; } }
