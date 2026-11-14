import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleApiRequest } from "./routes/research-routes.mjs";
import {handleProviderSettings} from './routes/provider-settings-routes.mjs';
import {handleMcpRoutes} from './routes/mcp-routes.mjs';
import {handleMcpProtocol} from './services/mcp-server.mjs';
import {startMcpLoop} from './services/mcp-service.mjs';
import {createServerShutdown} from './services/server-shutdown.mjs';
import {startComputationCleanupLoop} from './services/research-computation-container.mjs';
import {stopSemanticRoleGenerations} from './services/semantic-role-service.mjs';
import { initializeResearchRepository } from "./repositories/research-state-repository.mjs";
import { initializeAgentRuntimeRepository } from "./repositories/agent-runtime-repository.mjs";
import { initializeAgentSecurityRepository } from "./repositories/agent-security-repository.mjs";
import { initializeAgentToolRepository } from "./repositories/agent-tool-repository.mjs";
import { initializeAgentMemoryRepository } from "./repositories/agent-memory-repository.mjs";
import { initializeCandidateGeneratorRegistry } from "./repositories/candidate-generator-repository.mjs";
import { closeDatabase } from "./repositories/database.mjs";
import { reconcileLiteratureStorage } from "./services/literature-service.mjs";
import { startRecoverySchedulerLoop } from "./services/recovery-scheduler-service.mjs";
import { startResearchChatLoop } from './services/research-chat-service.mjs';
import {startLiteratureAcquisitionLoop} from './services/literature-acquisition-service.mjs';
import {startDocumentStructureLoop} from './services/literature-structure-service.mjs';
import {startResearchProgressLoop} from './services/research-progress-refresh-service.mjs';
import {startChunkIndexLoop} from './services/chunk-dense-service.mjs';
import {startChunkMaintenanceLoop} from './services/chunk-maintenance-service.mjs';
import {stopLocalReranker} from './services/local-reranker-service.mjs';
import {startTableRepairLoop} from './repositories/table-repair-repository.mjs';
import {startResearchActionLoop} from './services/research-action-service.mjs';
import {startWorkspaceExperimentDraftLoop} from './repositories/workspace-experiment-repository.mjs';
import {startExperimentBatchLoop} from './repositories/experiment-batch-repository.mjs';
import {startResearchCycleLoop} from './repositories/research-cycle-repository.mjs';
import {startSubstrateExplorationLoop} from './services/substrate-exploration-service.mjs';
import {startResearchSchemeLoop} from './services/research-scheme-service.mjs';
import {startRecommendationLoop} from './services/recommendation-service.mjs';
import {startMolecularImageLoop} from './services/molecular-image-service.mjs';
import {startResearchDirectionLoop} from './services/research-direction-service.mjs';
import { getAuthenticatedUser, handleAuthRequest, rejectUnauthenticated } from "./services/auth-service.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const webPublicDir = path.join(projectRoot, "apps", "web", "public");
const webSourceDir = path.join(projectRoot, "apps", "web", "src");
const webV2DistDir = path.join(projectRoot, "apps", "web", "dist");
const port = Number(process.env.PORT || 4173);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2"
};

function resolveWebFile(pathname) {
  if (pathname === "/v2" || pathname === "/v2/" || pathname === "/v2/index.html") {
    return path.join(webV2DistDir, "index.html");
  }
  if (pathname.startsWith("/v2/assets/")) {
    const resolved = path.resolve(webV2DistDir, pathname.slice("/v2/".length));
    return resolved.startsWith(`${webV2DistDir}${path.sep}`) ? resolved : null;
  }
  if (pathname.startsWith("/v2/")) {
    return path.join(webV2DistDir, "index.html");
  }
  if (pathname === "/v1" || pathname === "/v1/" || pathname === "/v1/index.html") {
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
  await initializeAgentRuntimeRepository();
  await initializeAgentSecurityRepository();
  await initializeAgentToolRepository();
  await initializeAgentMemoryRepository();
  await initializeCandidateGeneratorRegistry();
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
  console.error(`ChemMind could not initialize PostgreSQL: ${error.message}`);
  process.exit(1);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  try {
    if (url.pathname === '/mcp') return await handleMcpProtocol(req,res);
    if (url.pathname.startsWith("/api/auth/")) return await handleAuthRequest(req, res, url);
    if (url.pathname.startsWith("/api/")) {
      const user=await getAuthenticatedUser(req,Date.now(),res);
      if (!user) return rejectUnauthenticated(res);
      if(await handleMcpRoutes(req,res,url,user))return;
      if(await handleProviderSettings(req,res,url))return;
      return handleApiRequest(req, res, url);
    }
  }catch(error){
    console.error('Authentication service unavailable:',error.code||error.name);
    res.writeHead(503,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    return res.end(JSON.stringify({error:'服务暂时无法连接，请稍后重试。登录信息仍保留。',code:'AUTHENTICATION_UNAVAILABLE'}));
  }
  if (url.pathname === "/" || url.pathname === "/index.html") {
    res.writeHead(302, { Location: `/v2/${url.search}` });
    return res.end();
  }
  return serveWeb(res, url.pathname);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`ChemMind Research Workbench is running at http://localhost:${port}`);
});
const stopRecoveryScheduler = startRecoverySchedulerLoop();
const stopResearchChat = startResearchChatLoop();
const stopLiteratureAcquisition = startLiteratureAcquisitionLoop();
const stopDocumentStructure=startDocumentStructureLoop();
const stopResearchProgress=startResearchProgressLoop();
const stopChunkIndex=startChunkIndexLoop();
const stopChunkMaintenance=startChunkMaintenanceLoop();
const stopTableRepair=startTableRepairLoop();
const stopResearchActions=startResearchActionLoop();
const stopExperimentDrafts=startWorkspaceExperimentDraftLoop();
const stopExperimentBatches=startExperimentBatchLoop();
const stopResearchCycles=startResearchCycleLoop();
const stopSubstrateExploration=startSubstrateExplorationLoop();
const stopResearchSchemes=startResearchSchemeLoop();
const stopRecommendations=startRecommendationLoop();
const stopMcp=startMcpLoop();
const stopResearchDirections=startResearchDirectionLoop();
const stopMolecularImages=startMolecularImageLoop();
const stopComputationCleanup=startComputationCleanupLoop();

const shutdown=createServerShutdown({server,closeDatabase,stoppers:[stopMcp,stopRecommendations,stopResearchDirections,stopResearchSchemes,stopSubstrateExploration,stopSemanticRoleGenerations,stopComputationCleanup,stopMolecularImages,stopResearchCycles,stopRecoveryScheduler,stopResearchChat,stopLiteratureAcquisition,stopDocumentStructure,stopResearchProgress,stopChunkIndex,stopChunkMaintenance,stopTableRepair,stopResearchActions,stopExperimentDrafts,stopExperimentBatches,stopLocalReranker]});

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
