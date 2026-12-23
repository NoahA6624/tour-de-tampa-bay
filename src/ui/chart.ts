import { el } from "./dom";

export const INK = "#eef7f7", SOFT = "#b7d6d8", GRID = "rgba(255,255,255,.12)", DARK = "#062b33", HEART = "#ff8fa3", CADENCE = "#7fe3f5";
export type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
export interface Chart { node: HTMLElement; canvas: HTMLCanvasElement; draw(): void }

/** A canvas that fills its box at the screen's own sharpness. Measurements in `draw` are CSS pixels. */
export function chart(label: string, draw: Draw, cls = ""): Chart {
  const canvas = el("canvas"), g = canvas.getContext("2d")!, node = el("div", { className: `chart ${cls}` }, canvas); canvas.role = "img"; canvas.ariaLabel = label; let w = 0, h = 0;
  const paint = () => { if (!w || !h) return; const k = canvas.width / w; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h); draw(g, w, h); };
  new ResizeObserver(([e]) => { w = e.contentRect.width; h = e.contentRect.height; const k = devicePixelRatio || 1; canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); paint(); }).observe(node);
  return { node, canvas, draw: paint };
}
export const label = (g: CanvasRenderingContext2D, text: string, x: number, y: number, align: CanvasTextAlign = "left", color = SOFT, font = "12px 'Segoe UI',sans-serif") => { g.font = font; g.textAlign = align; g.textBaseline = "middle"; g.fillStyle = color; g.fillText(text, x, y); };
/** A line in `color` over a dark edge, so it reads on top of any zone color. */
export const outlined = (g: CanvasRenderingContext2D, color: string, width = 2) => { g.lineJoin = "round"; g.strokeStyle = "rgba(4,24,29,.75)"; g.lineWidth = width + 2; g.stroke(); g.strokeStyle = color; g.lineWidth = width; g.stroke(); };
