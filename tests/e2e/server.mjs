// Serves dist under a repository-style subpath, like GitHub Pages does.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
const PREFIX = "/campus-iam-lab/";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (!path.startsWith(PREFIX)) { res.writeHead(404).end(); return; }
  const rel = normalize(path.slice(PREFIX.length) || "index.html");
  if (rel.startsWith("..")) { res.writeHead(400).end(); return; }
  try {
    const body = await readFile(join("dist", rel));
    res.writeHead(200, { "content-type": TYPES[extname(rel)] ?? "application/octet-stream" }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(4179, "127.0.0.1");
