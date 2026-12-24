/** Sets the largest font up to `px` at which every line fits in `max`, and returns its size. Measured once and scaled, because a course has hundreds of signs. */
export function fitFont(g: CanvasRenderingContext2D, lines: string[], font: (px: number) => string, px: number, max: number, least: number): number {
  g.font = font(px); const wide = Math.max(...lines.map((l) => g.measureText(l).width)); if (wide <= max) return px;
  const p = Math.max(least, Math.floor((px * max) / wide)); g.font = font(p); return p;
}
