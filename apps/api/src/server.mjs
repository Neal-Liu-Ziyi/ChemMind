import {initializeAccounts,accountStore} from './repositories/account-repository.mjs';
import {createAuthService,authJson} from './services/auth-service.mjs';
import {checkAccountAccess} from './services/account-access-policy.mjs';
import {ensureWorkspaceProcess,hasActiveWorkspaceWork,proxyWorkspaceRequest,stopWorkspaceProcess,stopWorkspaceProcesses} from './services/workspace-process-service.mjs';
import {startResearchAutomationLoop} from './services/research-automation-service.mjs';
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
import {stopSemanticRoleGenerations,startSemanticRoleGenerations} from './services/semantic-role-service.mjs';
import { initializeResearchRepository } from "./repositories/research-state-repository.mjs";
import { initializeAgentRuntimeRepository } from "./repositories/agent-runtime-repository.mjs";
import { initializeAgentSecurityRepository } from "./repositories/agent-security-repository.mjs";
import { initializeAgentToolRepository } from "./repositories/agent-tool-repository.mjs";
import { initializeAgentMemoryRepository } from "./repositories/agent-memory-repository.mjs";
import { initializeCandidateGeneratorRegistry } from "./repositories/candidate-generator-repository.mjs";
import { closeDatabase, query } from "./repositories/database.mjs";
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
import { rejectUnauthenticated } from "./services/auth-service.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const webPublicDir = path.join(projectRoot, "apps", "web", "public");
const webSourceDir = path.join(projectRoot, "apps", "web", "src");
const webV2DistDir = path.join(projectRoot, "apps", "web", "dist");
const port = Number(process.env.PORT || 4173);
const workspaceChild=process.env.AUTO_R_WORKSPACE_CHILD==='1';
const auth=createAuthService({onAccountChange:async user=>{
  if(user.workspaceSchema==='public')await syncOriginalWorkspaceWorkers();
  else if(user.status==='disabled')await stopWorkspaceProcess(user.workspaceSchema);
  else await ensureWorkspaceProcess(user);
}});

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
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes("\0") || decoded.split("/").includes("..")) {
    return null;
  }
  if (decoded === "/" || decoded === "/index.html") {
    return path.join(webV2DistDir, "index.html");
  }
  if (decoded === "/v1" || decoded === "/v1/" || decoded === "/v1/index.html") {
    return path.join(webPublicDir, "index.html");
  }
  if (decoded === "/assets/app.js") return path.join(webSourceDir, "app.js");
  if (decoded === "/assets/styles.css") return path.join(webSourceDir, "styles.css");
  if (decoded === "/vendor/pdfjs/pdf.mjs") {
    return path.join(projectRoot, "node_modules", "pdfjs-dist", "build", "pdf.mjs");
  }
  if (decoded === "/vendor/pdfjs/pdf.worker.mjs") {
    return path.join(projectRoot, "node_modules", "pdfjs-dist", "build", "pdf.worker.mjs");
  }
  if (decoded.startsWith("/v2/assets/")) {
    const assetsRoot = path.join(webV2DistDir, "assets");
    const resolved = path.resolve(assetsRoot, decoded.slice("/v2/assets/".length));
    return resolved.startsWith(`${assetsRoot}${path.sep}`) ? resolved : null;
  }
  if (decoded.startsWith("/assets/")) {
    const assetsRoot = path.join(webV2DistDir, "assets");
    const resolved = path.resolve(assetsRoot, decoded.slice("/assets/".length));
    return resolved.startsWith(`${assetsRoot}${path.sep}`) ? resolved : null;
  }
  if (decoded.startsWith("/brand/")) {
    const brandRoot = path.join(webPublicDir, "brand");
    const resolved = path.resolve(brandRoot, decoded.slice("/brand/".length));
    return resolved.startsWith(`${brandRoot}${path.sep}`) ? resolved : null;
  }
  if (path.extname(decoded)) {
    const resolved = path.resolve(webV2DistDir, decoded.replace(/^\/+/, ""));
    return resolved.startsWith(`${webV2DistDir}${path.sep}`) ? resolved : null;
  }
  return path.join(webV2DistDir, "index.html");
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
  if(!workspaceChild)await initializeAccounts();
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
    let internalUser=null;
    if(workspaceChild){
      if(!process.env.AUTO_R_WORKSPACE_KEY||req.headers['x-chemmind-workspace-key']!==process.env.AUTO_R_WORKSPACE_KEY)return authJson(res,403,{code:'WORKSPACE_ACCESS_DENIED'});
      try{internalUser=JSON.parse(Buffer.from(req.headers['x-chemmind-user']||'','base64url').toString());}catch{return authJson(res,403,{code:'WORKSPACE_ACCESS_DENIED'});}
      if(internalUser.id!==process.env.AUTO_R_WORKSPACE_ACCOUNT_ID)return authJson(res,403,{code:'WORKSPACE_ACCESS_DENIED'});
      if(!url.pathname.startsWith('/api/')&&url.pathname!=='/mcp'||url.pathname.startsWith('/api/auth/'))return authJson(res,404,{code:'ENDPOINT_NOT_FOUND'});
    }
    const externalMcp=url.pathname.match(/^\/mcp\/workspaces\/([a-f0-9-]{36})$/i);
    if(externalMcp&&!workspaceChild){
      const owner=await accountStore.byId(externalMcp[1]);
      if(!owner||owner.status!=='active'||owner.mustChangePassword)return rejectUnauthenticated(res);
      // The destination verifies the bearer token against this workspace's token table.
      if(!/^Bearer armcp_[\w-]{43}$/.test(req.headers.authorization||''))return rejectUnauthenticated(res);
      if(owner.workspaceSchema==='public')return await handleMcpProtocol(req,res);
      return await proxyWorkspaceRequest(req,res,owner,{pathname:'/mcp'});
    }
    if(url.pathname==='/mcp'&&(workspaceChild||req.method!=='GET'&&req.method!=='HEAD'||Boolean(req.headers.authorization))){
      if(!workspaceChild){const owner=(await accountStore.list()).find(u=>u.workspaceSchema==='public');if(!owner||owner.status!=='active'||owner.mustChangePassword)return rejectUnauthenticated(res);}
      return await handleMcpProtocol(req,res);
    }
    if(url.pathname.startsWith('/api/auth/'))return await auth.handleAuthRequest(req,res,url);
    if(url.pathname.startsWith('/api/')){
      const user=internalUser||await auth.getAuthenticatedUser(req,Date.now(),res);
      if(!user)return rejectUnauthenticated(res);
      checkAccountAccess(req,url,user);
      // Platform-wide SMTP email delivery lives on the authentication gateway.
      if(!workspaceChild&&url.pathname.startsWith('/api/settings/email-delivery')&&await handleProviderSettings(req,res,url))return;
      if(!workspaceChild&&user.workspaceSchema!=='public')return await proxyWorkspaceRequest(req,res,user);
      const resource=url.pathname.match(/^\/api\/(projects|programs)\/([^/]+)/);
      if(resource){
        const table=resource[1]==='projects'?'projects':'research_programs';
        if(!(await query(`SELECT 1 FROM ${table} WHERE id=$1`,[decodeURIComponent(resource[2])])).rowCount)return authJson(res,404,{error:'Research resource not found.',code:'RESOURCE_NOT_FOUND'});
      }
      if(await handleMcpRoutes(req,res,url,user))return;
      if(await handleProviderSettings(req,res,url))return;
      return await handleApiRequest(req,res,url);
    }
  }catch(error){
    if(error.status)return authJson(res,error.status,{error:error.code,code:error.code});
    console.error('Authentication service unavailable:',error.code||error.name);
    res.writeHead(503,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    return res.end(JSON.stringify({error:'服务暂时无法连接，请稍后重试。登录信息仍保留。',code:'AUTHENTICATION_UNAVAILABLE'}));
  }
  if (url.pathname === "/v2" || url.pathname === "/v2/" || url.pathname === "/v2/index.html") {
    res.writeHead(302, { Location: `/${url.search}` });
    return res.end();
  }
  if (url.pathname.startsWith("/v2/") && !url.pathname.startsWith("/v2/assets/")) {
    const subPath = url.pathname.slice("/v2".length).replace(/^\/+/, "");
    res.writeHead(302, { Location: `/${subPath}${url.search}` });
    return res.end();
  }
  return serveWeb(res, url.pathname);
});

server.listen(port, "127.0.0.1", () => {
  if(workspaceChild)process.send?.({type:'workspace-ready',port:server.address().port});
  else console.log(`ChemMind Research Workbench is running at http://localhost:${server.address().port}`);
});
const backgroundFactories=[startRecoverySchedulerLoop,startResearchChatLoop,startResearchAutomationLoop,
  startLiteratureAcquisitionLoop,startDocumentStructureLoop,startResearchProgressLoop,startChunkIndexLoop,
  startChunkMaintenanceLoop,startTableRepairLoop,startResearchActionLoop,startWorkspaceExperimentDraftLoop,
  startExperimentBatchLoop,startResearchCycleLoop,startSubstrateExplorationLoop,startResearchSchemeLoop,
  startRecommendationLoop,startMcpLoop,startResearchDirectionLoop,startMolecularImageLoop,startComputationCleanupLoop];
let backgroundStoppers=[],originalLifecycle=Promise.resolve();
function startBackgroundWorkers(){
  startSemanticRoleGenerations();
  if(!backgroundStoppers.length)backgroundStoppers=[...backgroundFactories.map(start=>start()),stopSemanticRoleGenerations,stopLocalReranker];
}
async function stopBackgroundWorkers(){
  const stops=backgroundStoppers;backgroundStoppers=[];
  await Promise.all(stops.map(stop=>Promise.resolve().then(stop)));
}
function syncOriginalWorkspaceWorkers(){
  originalLifecycle=originalLifecycle.catch(()=>{}).then(async()=>{
    const owner=(await accountStore.list()).find(user=>user.workspaceSchema==='public');
    if(owner?.status==='active')startBackgroundWorkers();else await stopBackgroundWorkers();
  });
  return originalLifecycle;
}
if(workspaceChild)startBackgroundWorkers();else await syncOriginalWorkspaceWorkers();
const shutdown=createServerShutdown({server,closeDatabase,stoppers:[stopWorkspaceProcesses,async()=>{await originalLifecycle;await stopBackgroundWorkers();}]});

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

if(workspaceChild)process.on('disconnect',shutdown);
else for(const account of await accountStore.list()){
  if(account.status==='active'&&account.workspaceSchema!=='public'&&await hasActiveWorkspaceWork(account.workspaceSchema,query).catch(()=>false)){
    ensureWorkspaceProcess(account).catch(()=>console.error('A research workspace could not start; it will retry on access.'));
  }
}
