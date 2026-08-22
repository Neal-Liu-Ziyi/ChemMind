import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleApiRequest } from "./routes/research-routes.mjs";
import { initializeResearchRepository } from "./repositories/research-state-repository.mjs";
import { closeDatabase } from "./repositories/database.mjs";
import { reconcileLiteratureStorage } from "./services/literature-service.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const webPublicDir = path.join(projectRoot, "apps", "web", "public");
const webSourceDir = path.join(projectRoot, "apps", "web", "src");
const port = Number(process.env.PORT || 4173);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

function resolveWebFile(pathname) {
  if (pathname === "/" || pathname === "/index.html") {
    return path.join(webPublicDir, "index.html");
  }
  if (pathname === "/assets/app.js") return path.join(webSourceDir, "app.js");
  if (pathname === "/assets/styles.css") return path.join(webSourceDir, "styles.css");
  if (pathname === "/vendor/pdfjs/pdf.mjs") {
    return path.join(projectRoot, "node_modules", "pdfjs-dist", "build", "pdf.mjs");
  }
  if (pathname === "/vendor/pdfjs/pdf.worker.mjs") {
    return path.join(projectRoot, "node_modules", "pdfjs-dist", "build", "pdf.worker.mjs");
  }

  const resolved = path.resolve(webPublicDir, pathname.replace(/^\/+/, ""));
  return resolved.startsWith(`${webPublicDir}${path.sep}`) ? resolved : null;
}

async function serveWeb(res, pathname) {
  const resolved = resolveWebFile(pathname);
  if (!resolved) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  try {
    const contents = await readFile(resolved);
    res.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(resolved)] || "application/octet-stream",
      "Cache-Control": "no-store, max-age=0"
    });
    return res.end(contents);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Not found");
  }
}

try {
  await initializeResearchRepository();
  const storageMaintenance = await reconcileLiteratureStorage({ trigger: "startup" });
  if (storageMaintenance.status === "failed") {
    console.error(`Literature storage maintenance failed safely: ${storageMaintenance.errorMessage}`);
  } else if (storageMaintenance.emptyDirectoriesRemoved) {
    console.log(
      `Literature storage maintenance removed ${storageMaintenance.emptyDirectoriesRemoved} empty directories.`
    );
  } else if (storageMaintenance.orphanFileCount) {
    console.warn(
      `Literature storage check found ${storageMaintenance.orphanFileCount} unreferenced managed files; no original PDFs were deleted.`
    );
  }
} catch (error) {
  console.error(`Auto R could not initialize PostgreSQL: ${error.message}`);
  process.exit(1);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (url.pathname.startsWith("/api/")) {
    return handleApiRequest(req, res, url);
  }
  return serveWeb(res, url.pathname);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Auto R Research Workbench is running at http://localhost:${port}`);
});

async function shutdown() {
  server.close(async () => {
    await closeDatabase();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
