// Statische server die de repo serveert onder /vnul9/, net als GitHub Pages.
const http = require("http"), fs = require("fs"), path = require("path");
const root = process.argv[2], port = Number(process.argv[3] || 4173), prefix = "/" + (process.argv[4] || "vnul9") + "/";
const types = { ".html": "text/html; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    let rel = decodeURIComponent(url.pathname);
    if (!rel.startsWith(prefix)) { res.writeHead(404); res.end("not found"); return; }
    rel = rel.slice(prefix.length) || "index.html";
    const file = path.join(root, rel);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    fs.createReadStream(file).pipe(res);
}).listen(port, "127.0.0.1", () => console.log("listening", port));
