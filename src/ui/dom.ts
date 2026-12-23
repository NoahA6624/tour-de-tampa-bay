export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
export const button = (text: string, act: () => void, cls = "") => { const b = el("button", { textContent: text, className: cls }); b.onclick = () => { act(); b.blur(); }; return b; };

export function clock(t: number, tenths = false) {
  const x = tenths ? Math.round(t * 10) / 10 : Math.floor(t), h = Math.floor(x / 3600), m = Math.floor((x % 3600) / 60), s = x % 60, S = tenths ? s.toFixed(1).padStart(4, "0") : `${Math.floor(s)}`.padStart(2, "0");
  return h ? `${h}:${`${m}`.padStart(2, "0")}:${S}` : `${m}:${S}`;
}
export const ordinal = (n: number) => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th");
/** A gap as race television writes it: +0:23, or +4.2 in a time trial. */
export const gapText = (g: number, tenths = false) => `${g < 0 ? "-" : "+"}${tenths && Math.abs(g) < 60 ? Math.abs(g).toFixed(1) : clock(Math.abs(g), tenths)}`;
