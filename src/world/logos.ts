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
const arts = new Map<string, Promise<HTMLCanvasElement | null>>();
/** A sponsor's logo without the empty margin some files have around it. */
export function sponsorArt(id: string): Promise<HTMLCanvasElement | null> {
  const made = arts.get(id); if (made) return made;
  const job = logo(id).then((i) => {
    if (!i) return null; const k = 512 / Math.max(i.naturalWidth, i.naturalHeight), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k));
    const g = c.getContext("2d", { willReadFrequently: true })!; g.drawImage(i, 0, 0, c.width, c.height); const d = g.getImageData(0, 0, c.width, c.height).data, back = d[3] > 200 ? [d[0], d[1], d[2]] : null; let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const q = (y * c.width + x) * 4; if (d[q + 3] < 24 || (back && Math.abs(d[q] - back[0]) + Math.abs(d[q + 1] - back[1]) + Math.abs(d[q + 2] - back[2]) < 36)) continue; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 <= x0 || y1 <= y0) return c; const o = document.createElement("canvas"); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1; o.getContext("2d")!.drawImage(c, -x0, -y0); return o;
  });
  arts.set(id, job); return job;
}
/** Too tall to read at the height of a line of lettering, so the name goes beside it. */
export const isTall = (i: HTMLCanvasElement) => i.width < i.height * 1.6;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** The logo as a printer would put it on cloth: one ink, and bare cloth wherever the picture shows the color it normally stands on. */
export function oneInk(art: HTMLCanvasElement, paper: string, ink: string): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = art.width; c.height = art.height; const g = c.getContext("2d", { willReadFrequently: true })!; g.drawImage(art, 0, 0); const p = g.getImageData(0, 0, c.width, c.height), d = p.data, b = rgb(paper), n = rgb(ink); let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let i = 0; i < d.length; i += 4) { const far = Math.hypot(d[i] - b[0], d[i + 1] - b[1], d[i + 2] - b[2]) / 441, a = d[i + 3] * Math.min(1, Math.max(0, (far - 0.12) / 0.26)); [d[i], d[i + 1], d[i + 2]] = n; d[i + 3] = a; if (a > 60) { const q = i / 4, x = q % c.width, y = (q - x) / c.width; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
  g.putImageData(p, 0, 0); if (x1 <= x0 || y1 <= y0) return c; const o = document.createElement("canvas"); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1; o.getContext("2d")!.drawImage(c, -x0, -y0); return o;
}
