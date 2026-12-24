/**
 * Logo pictures for the Lakewood jersey and sponsor boards. They belong to their owners, so they live only on this
 * computer: `public/logos/` is git-ignored. `index.json` there maps a kit id or sponsor name to a file. Without it the
 * jerseys and boards simply show names.
 */
let list: Promise<Record<string, string>> | null = null;
const index = (): Promise<Record<string, string>> => (list ??= fetch("logos/index.json").then((r) => (r.ok && r.headers.get("content-type")?.includes("json") ? r.json() : {})).catch(() => ({})));
/** Waits for the load event: decode() can stall while the page is hidden. */
export const picture = (url: string) => new Promise<HTMLImageElement | null>((done) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = url; });
export async function logo(id: string) { const file = (await index())[id]; return file ? picture(`logos/${file}`) : null; }
/** Draw it as large as fits in a box, centred. */
export function fitLogo(g: CanvasRenderingContext2D, i: HTMLImageElement | HTMLCanvasElement, x: number, y: number, w: number, h: number) { const [iw, ih] = i instanceof HTMLImageElement ? [i.naturalWidth, i.naturalHeight] : [i.width, i.height], k = Math.min(w / iw, h / ih), a = iw * k, b = ih * k; g.drawImage(i, x - a / 2, y - b / 2, a, b); }
/** A one-color logo in another ink, without the empty margin round it. */
export function inked(i: HTMLImageElement, color: string): HTMLCanvasElement {
  const w = 1024, h = Math.round((w * i.naturalHeight) / i.naturalWidth), a = document.createElement("canvas"); a.width = w; a.height = h; const g = a.getContext("2d", { willReadFrequently: true })!; g.drawImage(i, 0, 0, w, h); g.globalCompositeOperation = "source-in"; g.fillStyle = color; g.fillRect(0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data; let [x0, y0, x1, y1] = [w, h, 0, 0]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 <= x0) return a; const o = document.createElement("canvas"); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1; o.getContext("2d")!.drawImage(a, -x0, -y0); return o;
}
