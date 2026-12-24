import { RAINBOW, type Kit } from "./kits";

/** The one patterned stripe of a jersey, between the title sponsor and the second one: from and to, as heights on the print. */
export const BAND: [number, number] = [0.4, 0.57];
/**
 * Paints a team's colors on the jersey print, which is 1024 wide and 512 high. The middle of the back is x = 512, the zip x = 0 and 1024.
 * Chest, shoulders and lower back stay in one plain color each, so that sponsors print cleanly on them. Each town's own pattern is a single band round the middle.
 */
export function paint(g: CanvasRenderingContext2D, k: Kit) {
  const Y = (v: number) => (1 - v) * 512, band = (from: number, to: number, c: string) => { g.fillStyle = c; g.fillRect(0, Y(to), 1024, (to - from) * 512); }, [B0, B1] = BAND, BH = B1 - B0;
  /** Fills everything below a wavy line. */
  const swell = (v: number, high: number, waves: number, c: string, shift = 0) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, 512); for (let x = 0; x <= 1024; x += 4) g.lineTo(x, Y(v) - high * Math.sin((x / 1024) * waves * 2 * Math.PI + shift)); g.lineTo(1024, 512); g.fill(); };
  const line = (w: number, c: string, ...p: number[]) => { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  const inBand = (draw: () => void) => { g.save(); g.beginPath(); g.rect(0, Y(B1), 1024, BH * 512); g.clip(); draw(); g.restore(); };
  switch (k.pattern) {
    // Eight thin stripes in one long swell, like the bay in the evening.
    case "rainbow": RAINBOW.forEach((c, i) => swell(B1 - (i * BH) / 8, 7, 2, c, 0.4)); swell(B0, 7, 2, k.low ?? k.base, 0.4); break;
    // Coral that fades into the water.
    case "splash": { const h = g.createLinearGradient(0, Y(B1 + 0.03), 0, Y(B0 - 0.03)); h.addColorStop(0, k.base); h.addColorStop(0.42, "#ffb35c"); h.addColorStop(1, k.low!); g.fillStyle = h; g.fillRect(0, Y(B1 + 0.03), 1024, 512); break; }
    case "greek": {
      const v = B0 + 0.03, h = BH - 0.06; band(v, v + h, k.accent); const s = (h * 512) / 7, y = Y(v + h) + s, w = 1024 / 28; for (let i = 0; i < 28; i++) { const x = i * w, q = w / 7; line(s, k.base, x, y + 5 * s - s / 2, x + q, y + 5 * s - s / 2, x + q, y + s / 2, x + 6 * q, y + s / 2, x + 6 * q, y + 3.4 * s, x + 3.3 * q, y + 3.4 * s, x + 3.3 * q, y + 2.1 * s); line(s, k.base, x + q, y + 4.5 * s, x + w, y + 4.5 * s); }
      band(v - 0.014, v - 0.004, k.trim!); band(v + h + 0.004, v + h + 0.014, k.trim!); break;
    }
    case "tartan": inBand(() => {
      const set = 1024 / 12, bars: [number, number, string, number][] = [[0, 30, k.accent, 0.8], [38, 4, "#081626", 0.9], [46, 4, "#081626", 0.9], [13, 3, k.trim!, 0.95], [66, 3, "#ffffff", 0.8]];
      for (let i = 0; i < 12; i++) for (const [at, w, c, a] of bars) { g.globalAlpha = a; g.fillStyle = c; g.fillRect(i * set + at, 0, w, 512); }
      for (let i = 0; i < 2; i++) for (const [at, w, c, a] of bars) { g.globalAlpha = a * 0.7; g.fillStyle = c; g.fillRect(0, Y(B1) + (i * set + at) * 0.52, 1024, w * 0.52); } g.globalAlpha = 1;
    }); band(B0 - 0.01, B0, k.trim!); band(B1, B1 + 0.01, k.trim!); break;
    case "cuban": for (let i = 0; i < 3; i++) band(B0 + 0.01 + i * 0.06, B0 + 0.04 + i * 0.06, k.trim!); band(0.88, 1.1, k.accent); break;
    case "pirate": g.fillStyle = k.low!; g.fillRect(0, Y(B0 + 0.02), 1024, 512); for (const [v, w, c] of [[B0 + 0.055, 0.035, k.low!], [B0 + 0.11, 0.022, k.low!], [B0 + 0.025, 0.008, k.trim!]] as const) band(v, v + w, c); break;
    case "waves": swell(B1 - 0.02, 8, 3, "#c4eff0", 0); swell(B1 - 0.065, 8, 3, "#84dbe0", 1.1); swell(B0 + 0.02, 8, 3, k.low!, 2.2); break;
    // The bridge: two pylons on the front and back, and its yellow cables.
    case "cables": inBand(() => { for (const x of [256, 768]) for (let i = 0; i < 12; i++) for (const s of [1, -1]) line(1.8, k.accent, x, Y(B1 - 0.008 - i * 0.006), x + s * (250 - i * 20), Y(B0 + 0.012)); for (const x of [256, 768]) line(5, k.accent, x, Y(B1), x, Y(B0)); }); band(B0, B0 + 0.014, k.accent); break;
    case "scales": inBand(() => { g.lineWidth = 2; for (let r = -1; r < 8; r++) for (let c = -1; c < 45; c++) { const x = c * 24 + (r % 2 ? 12 : 0), y = Y(B1) + r * 16; g.fillStyle = (r + c * 3) % 5 ? "#2b3f30" : "#38553d"; g.strokeStyle = k.base; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x, y + 15, x + 12, y + 21); g.quadraticCurveTo(x + 24, y + 15, x + 24, y); g.fill(); g.stroke(); } }); band(B0 - 0.012, B0, k.accent); band(B1, B1 + 0.012, k.accent); break;
    case "yoke": band(B0 + 0.03, B1 - 0.03, k.accent); band(B0 + 0.006, B0 + 0.02, k.trim!); band(B1 - 0.02, B1 - 0.006, k.trim!); break;
  }
}
/** Sleeve colors as a strip running from the shoulder (left) to the wrist (right). */
export function paintSleeve(g: CanvasRenderingContext2D, w: number, k: Kit) { let from = 0; for (const [to, c] of k.sleeve ?? [[1, k.base]]) { g.fillStyle = c; g.fillRect(from, 0, w, 4); from = (to * 0.83 * w) / 2; } }
