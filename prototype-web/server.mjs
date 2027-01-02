/**
 * Production server for ChessCoach.
 *
 * Serves the built Vite app from `dist/`. No other backend is required:
 * Stockfish and the vision model are static files shipped with the app.
 *
 * Usage:
 *   npm run build
 *   npm run serve
 */
import http from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)));
const DIST = resolve(ROOT, "dist");
const PORT = Number(process.env.PORT ?? 4173);
const HOST = process.env.HOST ?? "127.0.0.1";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  response.end(body);
}

function serveStatic(request, response) {
  // Never derive the base URL from the client-controlled Host header: a
  // malformed value would throw ERR_INVALID_URL outside the try/catch and
  // could take the whole process down.
  let url;
  try {
    url = new URL(request.url ?? "/", "http://localhost");
  } catch {
    sendJson(response, 400, { error: "Requête invalide" });
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    sendJson(response, 400, { error: "Chemin invalide" });
    return;
  }

  let filePath = resolve(DIST, `.${pathname}`);
  if (!filePath.startsWith(DIST + sep) && filePath !== DIST) {
    sendJson(response, 403, { error: "Accès refusé" });
    return;
  }

  if (existsSync(filePath) && statSync(filePath).isDirectory()) {
    filePath = resolve(filePath, "index.html");
  }
  if (!existsSync(filePath)) {
    // Single-page app fallback.
    filePath = resolve(DIST, "index.html");
    if (!existsSync(filePath)) {
      sendJson(response, 503, {
        error: "Build introuvable. Lancez `npm run build` avant `npm run serve`.",
      });
      return;
    }
  }

  const extension = extname(filePath).toLowerCase();
  const immutable = filePath.includes(`${sep}assets${sep}`) || filePath.includes(`${sep}engine${sep}`);
  const headers = {
    "Content-Type": MIME[extension] ?? "application/octet-stream",
    "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
    "X-Content-Type-Options": "nosniff",
  };
  if (extension === ".wasm") {
    headers["Cross-Origin-Resource-Policy"] = "same-origin";
  }
  response.writeHead(200, headers);
  if (request.method === "HEAD") {
    response.end();
    return;
  }
  const stream = createReadStream(filePath);
  // A file removed or unreadable between existsSync and opening the stream
  // must not crash the process with an unhandled 'error' event.
  stream.on("error", () => {
    if (response.headersSent) response.destroy();
    else sendJson(response, 500, { error: "Erreur interne" });
  });
  stream.pipe(response);
}

const server = http.createServer((request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    sendJson(response, 405, { error: "Méthode non autorisée" });
    return;
  }
  try {
    serveStatic(request, response);
  } catch (error) {
    console.error("Erreur serveur :", error);
    if (!response.headersSent) {
      sendJson(response, 500, { error: "Erreur interne" });
    } else {
      response.destroy();
    }
  }
});

// Malformed HTTP requests must not crash the process.
server.on("clientError", (_error, socket) => {
  if (socket.writable) {
    socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
  }
});

server.listen(PORT, HOST, () => {
  console.log(`ChessCoach prêt sur http://${HOST}:${PORT}`);
});
