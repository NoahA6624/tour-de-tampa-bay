/**
 * Pictures for the home screen and the route cards, taken in the game itself, and the route outlines that go with them.
 *   npm run dev                                            in another window
 *   node tools/home_images.mjs [http://localhost:5198] [home brooksville ...]
 * Writes public/home/*.jpg and src/ui/routes.json. Names after the address redo only those pictures.
 * Needs Chrome; set CHROME when it is somewhere unusual. Company logos are blocked, so the boards show plain names.
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const COURSES = ["prologue", "north-loop", "tampa-crit", "pinellas-park", "brooksville"];
// warm: seconds of racing before the picture, so the field has formed up. front: km of the first rider.
// eye and look: km along the course, metres right of its centre, metres above the road. near: km the shadows are centred on.
const SHOTS = [
  { name: "home", course: "prologue", seed: 5, warm: 40, front: 0.672, eye: [0.658, 12, 4.5], look: [0.5, 26, 8], near: 0.62, fov: 54, w: 1920, h: 1080, kb: 450 },
  { name: "prologue", course: "prologue", seed: 5, warm: 40, front: 0.368, eye: [0.352, 1.5, 3.2], look: [0.2, 4, 9], near: 0.33, fov: 50 },
  { name: "north-loop", course: "north-loop", seed: 5, warm: 60, front: 15.685, eye: [15.605, 13, 8], look: [15.69, 2, 1], near: 15.65, fov: 50 },
  { name: "tampa-crit", course: "tampa-crit", seed: 5, warm: 40, front: 0.588, eye: [0.57, 3, 4], look: [0.5, -2, 12], near: 0.57, fov: 55 },
  { name: "pinellas-park", course: "pinellas-park", seed: 5, warm: 40, front: 2.4845, eye: [2.46, 1, 3.4], look: [2.35, -3, 4], near: 2.46, fov: 48 },
  { name: "brooksville", course: "brooksville", seed: 5, warm: 60, front: 12.58, eye: [12.59, 4, 5], look: [12.45, 10, 1], near: 12.55, fov: 52 },
];
const args = process.argv.slice(2), site = args[0]?.startsWith("http") ? args.shift().replace(/\/$/, "") : "http://localhost:5198", root = join(import.meta.dirname, ".."), out = join(root, "public/home"), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unknown = args.filter((a) => !SHOTS.some((s) => s.name === a)); if (unknown.length) throw new Error(`No picture called ${unknown.join(", ")}`);

/** The course outline in a 100 by 100 box, y down like the map in the game, with the points that matter least left out. */
function outline(id) {
  const { x, z } = JSON.parse(readFileSync(join(root, `public/courses/${id}/course.json`), "utf8")), x0 = Math.min(...x), x1 = Math.max(...x), z0 = Math.min(...z), z1 = Math.max(...z), k = 88 / Math.max(x1 - x0, z1 - z0);
  const p = x.map((v, i) => [50 + k * (v - (x0 + x1) / 2), 50 + k * (z[i] - (z0 + z1) / 2)]);
  const off = (q, a, b) => { const u = b[0] - a[0], v = b[1] - a[1], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * u + (q[1] - a[1]) * v) / (u * u + v * v || 1))); return Math.hypot(q[0] - a[0] - t * u, q[1] - a[1] - t * v); };
  const thin = (a, b, tol) => { let far = 0, at = 0; for (let i = a + 1; i < b; i++) { const d = off(p[i], p[a], p[b]); if (d > far) { far = d; at = i; } } return far > tol ? [...thin(a, at, tol), ...thin(at, b, tol)] : [p[a]]; };
  // A loop has no two ends to start from, so it is cut at the start line and at the point farthest from it.
  const half = p.reduce((m, q, i) => (Math.hypot(q[0] - p[0][0], q[1] - p[0][1]) > Math.hypot(p[m][0] - p[0][0], p[m][1] - p[0][1]) ? i : m), 0); let pts, tol = 0.05;
  do { pts = [...thin(0, half, tol), ...thin(half, p.length - 1, tol)].map((q) => q.map((v) => +v.toFixed(1)).join(" ")).filter((q, i, a) => q !== a[i - 1]); tol *= 1.2; } while (pts.length > 160);
  return `M${pts.join("L")}Z`;
}

/** Runs in the page: races for a while, moves the whole field to the spot and points the camera. */
async function pose(S) {
  const { world: W, ride, step } = window.dbg, C = ride.course, V = W.camera.position.constructor, rs = ride.riders, cam = W.camera, pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const at = ([km, right, up]) => { const p = C.pose(km * 1000); return new V(p.x - p.tz * right, p.y + up, p.z + p.tx * right); }, move = () => { const d = S.front * 1000 - Math.max(...rs.map((r) => r.s)); for (const r of rs) r.s += d; };
  document.body.classList.add("bare"); for (let i = 0; i < S.warm * 10; i++) step(0.1);
  move(); for (let i = 0; i < 60; i++) step(1 / 30); move(); step(0.001);   // two seconds on the spot, so everybody leans and steers for this road
  W.placeCamera = () => {}; cam.position.copy(at(S.eye)); cam.lookAt(at(S.look)); cam.fov = S.fov; cam.updateProjectionMatrix();
  const p = C.pose(S.near * 1000), here = { s: S.near * 1000, x: p.x, z: p.z, pose: p }; await W.prepare(p.x, p.z, () => {});
  for (let i = 0; i < 20; i++) { W.render(here, C, 1 / 60, 1 / 60); await pause(120); }   // aerial photos and trees arrive over a few frames
  return W.stream.pending;
}

async function photograph(shots) {
  const dir = mkdtempSync(join(tmpdir(), "home-images-")), chrome = spawn(process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--user-data-dir=${dir}`, "--remote-debugging-port=9471", "--hide-scrollbars", "--no-first-run", "--use-angle=d3d11", "about:blank"], { stdio: "ignore" }), closed = new Promise((r) => chrome.once("exit", r));
  try {
    let tabs; for (let i = 0; i < 60 && !tabs; i++) { await sleep(250); tabs = await fetch("http://127.0.0.1:9471/json").then((r) => r.json()).catch(() => null); }
    if (!tabs) throw new Error("Chrome did not start");
    const ws = new WebSocket(tabs.find((t) => t.type === "page").webSocketDebuggerUrl), wait = new Map(); await new Promise((r) => (ws.onopen = r)); let id = 0;
    ws.onmessage = (e) => { const m = JSON.parse(e.data), w = wait.get(m.id); if (!w) return; wait.delete(m.id); if (m.error) w[1](new Error(m.error.message)); else w[0](m.result); };
    const cmd = (method, params = {}) => new Promise((...w) => { wait.set(++id, w); ws.send(JSON.stringify({ id, method, params })); });
    const js = async (expression) => { const r = await cmd("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
    await cmd("Network.enable"); await cmd("Network.setBlockedURLs", { urls: ["*/logos/*"] });
    // Without animation frames the race stands still until pose() moves it, so a seed puts the riders in the same places every time.
    await cmd("Page.enable"); await cmd("Page.addScriptToEvaluateOnNewDocument", { source: "window.requestAnimationFrame = () => 0" });
    for (const s of shots) {
      const { w = 800, h = 450, kb = 110 } = s; await cmd("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      const { errorText } = await cmd("Page.navigate", { url: `${site}/?auto=230&quality=high&course=${s.course}&mode=road&weather=clear&seed=${s.seed}` }); if (errorText) throw new Error(`${site}: ${errorText}`);
      let ready = false; for (let i = 0; i < 300 && !ready; i++) { await sleep(200); ready = await js("!!window.dbg && document.readyState === 'complete'"); } if (!ready) throw new Error(`${s.course} did not load. This needs the development server, not the finished build.`);
      const left = await js(`(${pose})(${JSON.stringify(s)})`); if (left) console.warn(`${s.name}: ${left} pieces of scenery were still loading`);
      let q = 90, jpg; do { jpg = Buffer.from((await cmd("Page.captureScreenshot", { format: "jpeg", quality: q })).data, "base64"); q -= 3; } while (jpg.length > kb * 1000 && q > 30);
      writeFileSync(join(out, `${s.name}.jpg`), jpg); console.log(`${s.name}.jpg ${w}x${h}, ${Math.round(jpg.length / 1000)} KB at quality ${q + 3}`);
    }
  } finally { chrome.kill(); await closed; await sleep(500); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows can hold on to the profile for a moment; it is only a temporary folder */ } }
}

mkdirSync(out, { recursive: true });
writeFileSync(join(root, "src/ui/routes.json"), `{\n${COURSES.map((id) => `  ${JSON.stringify(id)}: ${JSON.stringify({ path: outline(id) })}`).join(",\n")}\n}\n`);
await photograph(args.length ? SHOTS.filter((s) => args.includes(s.name)) : SHOTS);
