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
export function fitLogo(g: CanvasRenderingContext2D, i: HTMLImageElement, x: number, y: number, w: number, h: number) { const k = Math.min(w / i.naturalWidth, h / i.naturalHeight), a = i.naturalWidth * k, b = i.naturalHeight * k; g.drawImage(i, x - a / 2, y - b / 2, a, b); }
