import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeEventPayload } from "../functions/api/track.js";
import { summarizeEvents } from "../functions/api/stats.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const publicDir = path.join(rootDir, "public");
const dataDir = path.join(rootDir, "data");
const eventsFile = path.join(dataDir, "local-events.json");
const port = Number(process.env.PORT || 8788);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".zip": "application/zip",
  ".txt": "text/plain; charset=utf-8"
};

function readLocalEvents() {
  try {
    return JSON.parse(fs.readFileSync(eventsFile, "utf8"));
  } catch {
    return [];
  }
}

function appendLocalEvent(record) {
  fs.mkdirSync(dataDir, { recursive: true });
  const events = readLocalEvents();
  events.push(record);
  fs.writeFileSync(eventsFile, JSON.stringify(events, null, 2));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 64 * 1024) {
        reject(new Error("Body too large"));
      }
    });
    req.on("end", () => resolve(raw));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === "/api/track" && req.method === "POST") {
    try {
      const raw = await readBody(req);
      const parsed = JSON.parse(raw || "{}");
      const headers = new Headers();
      if (req.headers.referer) headers.set("referer", String(req.headers.referer));
      if (req.headers["user-agent"]) headers.set("user-agent", String(req.headers["user-agent"]));
      const normalized = normalizeEventPayload(parsed, headers);
      if (!normalized.ok) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: normalized.error }));
        return;
      }
      appendLocalEvent(normalized.record);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, persisted: true, x_post_id: normalized.record.x_post_id || null }));
    } catch {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "Invalid JSON body" }));
    }
    return;
  }

  if (pathname === "/api/stats" && req.method === "GET") {
    const events = readLocalEvents();
    const campaigns = summarizeEvents(events.map((e) => ({ ...e, count: 1 })));
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, persisted: true, total_events: events.length, campaigns }));
    return;
  }

  const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, "");
  let filePath = path.join(publicDir, safePath === "/" ? "index.html" : safePath);

  if (!filePath.startsWith(publicDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA fallback matching public/_redirects
    filePath = path.join(publicDir, "index.html");
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Probiex Drops local dev server running at http://127.0.0.1:${port}`);
  console.log(`Try: http://127.0.0.1:${port}/agent-guardrails?campaign=launch1`);
  console.log(`Stats: http://127.0.0.1:${port}/api/stats`);
});
