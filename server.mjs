import http from "node:http";
import { readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  approveCandidate,
  generateCandidates,
  publicState,
  recordExperimentResult,
  rejectCandidate
} from "./lib/research-engine.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(root, "public");
const seedPath = path.join(root, "data", "seed.json");
const runtimePath = path.join(root, "data", "runtime-state.json");
const port = Number(process.env.PORT || 4173);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

async function ensureRuntimeState() {
  try {
    await access(runtimePath);
  } catch {
    const seed = await readFile(seedPath, "utf8");
    await writeFile(runtimePath, seed, "utf8");
  }
}

async function loadState() {
  await ensureRuntimeState();
  return JSON.parse(await readFile(runtimePath, "utf8"));
}

async function saveState(state) {
  await writeFile(runtimePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

async function resetState() {
  const seed = JSON.parse(await readFile(seedPath, "utf8"));
  await saveState(seed);
  return seed;
}

function json(res, status, value) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(value));
}

function systemStatus() {
  return {
    api: {
      status: "online",
      label: "Connected",
      transport: "REST"
    },
    engine: {
      status: "online",
      label: "Local rule engine",
      agentic: false
    },
    storage: {
      status: "online",
      label: "Local JSON ledger",
      durable: true
    },
    agent: {
      status: "not-configured",
      label: "Not configured",
      provider: null,
      model: null,
      message: "No model, literature retrieval tool, chemistry tool, or laboratory adapter is connected. The current candidate generator is deterministic and is not an AI agent."
    }
  };
}

async function body(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function handleApi(req, res, pathname) {
  try {
    if (req.method === "GET" && pathname === "/api/state") {
      return json(res, 200, publicState(await loadState()));
    }

    if (req.method === "GET" && pathname === "/api/system/status") {
      return json(res, 200, systemStatus());
    }

    if (req.method === "POST" && pathname === "/api/reset") {
      return json(res, 200, publicState(await resetState()));
    }

    if (req.method === "POST" && pathname === "/api/candidates/generate") {
      const next = generateCandidates(await loadState());
      await saveState(next);
      return json(res, 200, publicState(next));
    }

    const approveMatch = pathname.match(/^\/api\/candidates\/([^/]+)\/approve$/);
    if (req.method === "POST" && approveMatch) {
      const next = approveCandidate(await loadState(), decodeURIComponent(approveMatch[1]));
      await saveState(next);
      return json(res, 200, publicState(next));
    }

    const rejectMatch = pathname.match(/^\/api\/candidates\/([^/]+)\/reject$/);
    if (req.method === "POST" && rejectMatch) {
      const payload = await body(req);
      const next = rejectCandidate(
        await loadState(),
        decodeURIComponent(rejectMatch[1]),
        payload.reason
      );
      await saveState(next);
      return json(res, 200, publicState(next));
    }

    const resultMatch = pathname.match(/^\/api\/experiments\/([^/]+)\/result$/);
    if (req.method === "POST" && resultMatch) {
      const payload = await body(req);
      const next = recordExperimentResult(
        await loadState(),
        decodeURIComponent(resultMatch[1]),
        payload
      );
      await saveState(next);
      return json(res, 200, publicState(next));
    }

    return json(res, 404, { error: "API endpoint not found" });
  } catch (error) {
    return json(res, 400, { error: error.message });
  }
}

async function serveStatic(res, pathname) {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const resolved = path.normalize(path.join(publicDir, requested));
  if (!resolved.startsWith(publicDir)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  try {
    const contents = await readFile(resolved);
    res.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(resolved)] || "application/octet-stream",
      "Cache-Control": "no-cache"
    });
    res.end(contents);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
}

await ensureRuntimeState();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (url.pathname.startsWith("/api/")) return handleApi(req, res, url.pathname);
  return serveStatic(res, url.pathname);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Auto R Research Workbench is running at http://localhost:${port}`);
});
