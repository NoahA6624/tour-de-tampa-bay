import { fitLogo, oneInk, sponsorArt } from "./logos";
import { lines, type TitleSponsor } from "./teams";

/** A sponsor's logo ready to print on clothing in one ink, or null where only the name can be lettered. */
export async function printed(q: TitleSponsor | undefined, ink: string): Promise<HTMLCanvasElement | null> {
  if (!q?.logo || q.cloth?.plain) return null; let art = await sponsorArt(q.logo); if (!art) return null; const cut = q.cloth?.crop;
  if (cut) { const c = document.createElement("canvas"), [x, y, w, h] = [cut[0] * art.width, cut[1] * art.height, (cut[2] - cut[0]) * art.width, (cut[3] - cut[1]) * art.height]; c.width = Math.round(w); c.height = Math.round(h); c.getContext("2d")!.drawImage(art, x, y, w, h, 0, 0, c.width, c.height); art = c; }
  return oneInk(art, q.cloth?.paper ?? q.colors[0], ink);
}
/** Letters that fit a width, in the middle of a spot. */
export function letters(g: CanvasRenderingContext2D, t: string, x: number, y: number, w: number, px: number, ink: string) { do g.font = `800 ${px--}px Arial, sans-serif`; while (g.measureText(t).width > w && px > 6); g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, x, y); }
/** Prints a sponsor straight on the fabric. A drawing without a name in it gets the name beside it. */
export function stamp(g: CanvasRenderingContext2D, q: TitleSponsor, art: HTMLCanvasElement | null, x: number, y: number, w: number, h: number, ink: string) {
  const mark = art && q.cloth?.beside ? Math.min(w * 0.34, (h * art.width) / art.height) : 0; if (art) fitLogo(g, art, mark ? x + (mark - w) / 2 : x, y, mark || w, h); if (art && !mark) return;
  const t = lines(q.name), gap = mark ? mark + w * 0.04 : 0, px = t.length > 1 ? h * 0.46 : h * 0.72; t.forEach((l, n) => letters(g, l, x + gap / 2, y + (n - (t.length - 1) / 2) * h * 0.48, w - gap, px, ink));
}
