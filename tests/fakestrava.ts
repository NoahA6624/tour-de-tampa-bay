import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

/** Stands in for Strava on this computer, so no test ever reaches the real one. */
export async function fakeStrava(port = 0) {
  const seen: { path: string; auth: string; body: string }[] = []; let made = 0, tokens = 0;
  const play = { /** What the next upload turns into. */ upload: "ok" as "ok" | "duplicate" | "bad" | "busy" | "forbidden", /** Looks before the upload is ready. */ looks: 2, scope: "read,activity:write", refuse: false, lasts: 6 * 3600, clock: () => Date.now() };
  let good = "", refresh = "", left = 0;
  const server = createServer(async (req, res) => {
    const parts: Buffer[] = []; for await (const p of req) parts.push(p as Buffer); const body = Buffer.concat(parts).toString("latin1"), url = new URL(req.url!, "http://x"), auth = req.headers.authorization ?? ""; seen.push({ path: `${req.method} ${url.pathname}`, auth, body });
    const send = (status: number, v: object | string) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(typeof v === "string" ? v : JSON.stringify(v)); };
    if (url.pathname === "/oauth/authorize") { const to = new URL(url.searchParams.get("redirect_uri")!); to.search = `${new URLSearchParams({ state: url.searchParams.get("state")!, code: "code-1", scope: play.scope })}`; res.writeHead(302, { Location: `${to}` }).end(); return; }
    if (url.pathname === "/oauth/token") {
      const q = new URLSearchParams(body); if (q.get("client_secret") !== "test-secret") return send(401, { message: "Authorization Error", errors: [{ resource: "Application", field: "client_secret", code: "invalid" }] });
      if (play.refuse || (q.get("grant_type") === "refresh_token" && q.get("refresh_token") !== refresh)) return send(400, { message: "Bad Request", errors: [{ resource: "RefreshToken", field: "refresh_token", code: "invalid" }] });
      tokens++; good = `access-${tokens}`; refresh = `refresh-${tokens}`; return send(200, { token_type: "Bearer", access_token: good, refresh_token: refresh, expires_at: Math.floor(play.clock() / 1000) + play.lasts, expires_in: play.lasts });
    }
    if (url.pathname === "/oauth/revoke") { good = refresh = ""; res.writeHead(200).end(); return; }
    if (auth !== `Bearer ${good}`) return send(401, { message: "Authorization Error" });
    if (url.pathname === "/api/v3/uploads") { if (play.upload === "forbidden") return send(403, { message: "Forbidden" }); if (play.upload === "busy") return send(429, { message: "Rate Limit Exceeded" }); left = play.looks; made++; return send(201, { id: made, id_str: `${made}`, external_id: "x.fit", error: null, status: "Your activity is still being processed.", activity_id: null }); }
    if (left-- > 0) return send(200, { id: made, id_str: `${made}`, error: null, status: "Your activity is still being processed.", activity_id: null });
    if (play.upload === "duplicate") return send(200, { id: made, error: "x.fit duplicate of <a href='/activities/123'>activity 123</a>", status: "There was an error processing your activity.", activity_id: null });
    if (play.upload === "bad") return send(200, { id: made, error: "The file is <b>malformed</b>.", status: "There was an error processing your activity.", activity_id: null });
    send(200, `{"id":${made},"error":null,"status":"Your activity is ready.","activity_id":9007199254740993}`); // longer than JavaScript can hold exactly
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r)); const site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { site, api: `${site}/api/v3`, seen, play, close: () => new Promise((r) => server.close(r)) };
}
