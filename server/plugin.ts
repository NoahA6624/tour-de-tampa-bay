import { resolve } from "node:path";
import { loadEnv, type Connect, type Plugin } from "vite";
import { createService, type ServiceOptions } from "./service.ts";

/** Riders' files. Git ignores this folder. */
export const FOLDER = "accounts";
/** What Vite 8 keeps private by itself. Naming a list of our own replaces that one, so it is repeated here; a test compares the two. */
const USUAL = [".env", ".env.*", "*.{crt,pem,key,p12,pfx,cer,der}", ".npmrc", ".yarnrc.yml", "**/.git/**"];
/** Adds the rider service to the game's own server, for riding and for development alike. */
export function riders(more: Partial<ServiceOptions> = {}): Plugin {
  let root = "", keys: ServiceOptions["keys"] = null;
  const add = (use: Connect.Server) => {
    use.use(createService({ folder: resolve(root, FOLDER), keys, ...more }));
    // The development server hands out files from the project folder, and these are private.
    use.use((req, res, next) => { let path = req.url ?? ""; try { path = decodeURIComponent(path); } catch { /* checked as it is */ } if (new RegExp(`[\\\\/]${FOLDER}([\\\\/.:]|$)|~\\d`, "i").test(path.split("?")[0])) { res.statusCode = 404; res.end(); } else next(); });
  };
  return {
    name: "riders", config: () => ({ server: { cors: false, fs: { deny: [...USUAL, `**/${FOLDER}/**`] }, watch: { ignored: [`**/${FOLDER}/**`] } }, preview: { cors: false } }),
    // The Strava keys stay in this process. Only names that start with VITE_ ever reach the page.
    configResolved(c) { root = c.root; const env = loadEnv(c.mode, c.envDir || root, "STRAVA_"), id = env.STRAVA_CLIENT_ID?.trim(), secret = env.STRAVA_CLIENT_SECRET?.trim(); keys = id && secret ? { id, secret } : null; },
    configureServer(s) { add(s.middlewares); }, configurePreviewServer(s) { add(s.middlewares); },
  };
}
