// Local preview: serves the static site and the /api routes like Vercel does.
// Usage: npm run dev   (then open http://127.0.0.1:3000)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript",
  ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".pdf": "application/pdf",
  ".webp": "image/webp", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json",
};

async function api(req, res, name) {
  let mod;
  try {
    mod = await import(`./api/${name}.js`);
  } catch {
    res.writeHead(404).end("Not found");
    return;
  }
  const handler = mod[req.method];
  if (!handler) {
    res.writeHead(405).end("Method not allowed");
    return;
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const request = new Request(`http://${req.headers.host}${req.url}`, {
    method: req.method,
    headers: req.headers,
    body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks),
  });
  const response = await handler(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  if (response.body) Readable.fromWeb(response.body).pipe(res);
  else res.end();
}

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const m = url.pathname.match(/^\/api\/([a-z-]+)$/);
  if (m) return api(req, res, m[1]);

  let path = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, "");
  if (/^(api|node_modules|tests)([/\\]|$)|^\./.test(path)) return res.writeHead(404).end("Not found");
  if (path === "") path = "index.html";
  if (!extname(path)) path += ".html"; // clean URLs: /app -> app.html
  try {
    const data = await readFile(join(ROOT, path));
    res.writeHead(200, { "Content-Type": TYPES[extname(path)] || "application/octet-stream" }).end(data);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Study Buddy running at http://127.0.0.1:${PORT}`));
