/**
 * Logo pictures for jerseys and sponsor boards. They belong to their schools and companies, so they live only on this
 * computer: `public/logos/` is git-ignored. `index.json` there maps a kit id or sponsor name to a file. Without it the
 * jerseys and boards simply show names.
 */
let list: Promise<Record<string, string>> | null = null;
const index = (): Promise<Record<string, string>> => (list ??= fetch("logos/index.json").then((r) => (r.ok && r.headers.get("content-type")?.includes("json") ? r.json() : {})).catch(() => ({})));
export async function logo(id: string): Promise<HTMLImageElement | null> {
  const file = (await index())[id]; if (!file) return null;
  // Waits for the load event: decode() can stall while the page is hidden.
  return new Promise((done) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = `logos/${file}`; });
}
/** Draw it as large as fits in a box, centred. */
export function fitLogo(g: CanvasRenderingContext2D, i: HTMLImageElement, x: number, y: number, w: number, h: number) { const k = Math.min(w / i.naturalWidth, h / i.naturalHeight), a = i.naturalWidth * k, b = i.naturalHeight * k; g.drawImage(i, x - a / 2, y - b / 2, a, b); }
