import { fitLogo, logo } from "./logos";

/** Tampa Bay names on the boards. Real logos appear only on a computer that has them in `public/logos/`. Nobody has endorsed this project. */
export interface Sponsor { name: string; bg: string; fg: string; font?: string; /** Board color behind the real logo, when it needs a different one. */ logoBg?: string; /** The logo is a symbol without the name, so the name goes beside it. */ mark?: boolean; /** Only shown in this city. */ city?: string }
const ALL: Sponsor[] = [
  { name: "Cigar City Brewing", bg: "#0e4a43", fg: "#f3d9a0", font: "800 Georgia" },
  { name: "Kahwa Coffee", bg: "#2a1a14", fg: "#ffffff", font: "700 Georgia" },
  { name: "3 Daughters Brewing", logoBg: "#ffffff", bg: "#e4572e", fg: "#fff6e0", city: "St. Petersburg" },
  { name: "Buddy Brew Coffee", logoBg: "#ffffff", bg: "#c8452c", fg: "#fff3df", city: "Tampa" },
  { name: "Raymond James", bg: "#0b2545", fg: "#ffffff", font: "700 Georgia" },
  { name: "Columbia Restaurant", logoBg: "#ffffff", bg: "#8c1c13", fg: "#ffd98a", font: "italic 700 Georgia" },
  { name: "Green Bench Brewing", logoBg: "#f4eedc", bg: "#2f7d4f", fg: "#ffffff", city: "St. Petersburg" },
  { name: "Coppertail Brewing", bg: "#1d5c63", fg: "#f0b98a", city: "Tampa" },
  { name: "Publix", bg: "#ffffff", fg: "#3b7a2a", mark: true },
  { name: "The Dalí Museum", bg: "#f2b705", fg: "#1a1a1a", font: "italic 800 Georgia", city: "St. Petersburg" },
  { name: "Bern's Steak House", logoBg: "#ffffff", bg: "#5a1220", fg: "#f2dfb6", font: "italic 700 Georgia", city: "Tampa" },
  { name: "TOUR OF TAMPA BAY", bg: "#0a7f8c", fg: "#ffffff" },
  { name: "St. Pete Bicycle & Fitness", bg: "#16324f", fg: "#ffd23f", city: "St. Petersburg" },
  { name: "The Bikery", logoBg: "#ffffff", bg: "#1a1a1a", fg: "#ffffff" },
  { name: "Boyett's Grove", logoBg: "#990000", bg: "#f28c1b", fg: "#ffffff", font: "800 Georgia", city: "Brooksville" },
  { name: "Remington Outpost", bg: "#4a2f1d", fg: "#f3dfb4", font: "800 Georgia", city: "Brooksville" },
  { name: "Tampa Bay Automobile Museum", bg: "#8a1420", fg: "#ffffff", city: "Pinellas Park" },
  { name: "Valpak", logoBg: "#ffffff", bg: "#1f5fae", fg: "#ffffff", city: "Pinellas Park" },
  { name: "Mainlands Golf Course", logoBg: "#ffffff", bg: "#1f6b3a", fg: "#ffffff", font: "700 Georgia", city: "Pinellas Park" },
  { name: "Flying Fish Bikes", bg: "#f2b705", fg: "#12253a", city: "Tampa" },
];
/** The boards for the city a course is in. */
export const sponsorsFor = (city = "St. Petersburg") => ALL.filter((s) => !s.city || s.city === city);

export const boardColor = (name: string) => { const s = ALL.find((q) => q.name === name); return s && (s.logoBg ?? s.bg); };
/** Letter a board with the sponsor's name, then with the real logo once that has loaded. */
export function drawBoard(g: CanvasRenderingContext2D, s: Sponsor, x: number, y: number, w: number, h: number, changed: () => void) {
  const font = s.font ?? "900 Arial, sans-serif", name = (cx: number, max: number) => { let px = Math.round(h * 0.5); g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = s.fg; do { g.font = font.replace(/(\d+) /, `$1 ${px}px `); px -= 2; } while (px > 10 && g.measureText(s.name).width > max); g.fillText(s.name, cx, y + h / 2); };
  g.fillStyle = s.bg; g.fillRect(x, y, w, h); name(x + w / 2, w * 0.88);
  void logo(s.name).then((p) => {
    if (!p) return; g.fillStyle = s.logoBg ?? s.bg; g.fillRect(x, y, w, h);
    if (s.mark) { fitLogo(g, p, x + w * 0.22, y + h / 2, w * 0.3, h * 0.8); name(x + w * 0.65, w * 0.56); } else fitLogo(g, p, x + w / 2, y + h / 2, w * 0.88, h * 0.84);
    changed();
  });
}
