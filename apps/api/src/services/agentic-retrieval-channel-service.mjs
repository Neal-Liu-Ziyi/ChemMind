import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import {
  CapabilityTokenService,
  LocalSandboxProvider,
  ProcessSandboxProvider,
  ResourceSecurityError,
  ToolProxy,
  OllamaEmbeddingAdapter,
  buildTypedHandoffContext,
  compileContextManifest
} from "@auto-r/agent";
import { validateCapabilityRequestInput } from "@auto-r/contracts/agent";
import { queryAgentKnowledgeGraph } from "../repositories/agent-graph-repository.mjs";
import {
  PostgresCapabilityTokenStore,
  destroySandboxRecord,
  registerSandbox
} from "../repositories/agent-security-repository.mjs";
import {
  PostgresToolInvocationStore,
  PostgresToolRegistry,
  authorizeAndLoadCapabilitiesForRun,
  discoverCapabilitiesForRun,
  releaseLoadedCapabilitiesForRun,
  verifyCapabilityBindingForInvocation
} from "../repositories/agent-tool-repository.mjs";
import { createAgenticBranchStep, completeAgenticBranchStep } from "../repositories/agent-runtime-repository.mjs";
import { persistContextManifest } from "../repositories/agent-context-repository.mjs";
import { getApprovedBriefForRun } from "../repositories/agent-tool-repository.mjs";
import { readLiteratureSourceSpan, searchProgramLiterature } from "./literature-service.mjs";
import { createToolCredentialResolver } from "./tool-credential-vault-service.mjs";
import {
  getApprovedAgentEmbeddingProfile,
  rankAuthorizedAgentMemoryEmbeddings
} from "../repositories/agent-embedding-repository.mjs";
import { listProjectStructureCandidates } from "../repositories/structure-retrieval-repository.mjs";
import { encodeMolecule, matchSmarts, rankMorganFingerprints } from "@auto-r/chemistry";
import { prepareWorkerMemoryContext } from "./memory-manifest-retrieval-service.mjs";

function estimateTokens(value) {
  return Math.max(1, Math.ceil(JSON.stringify(value).length / 4));
}

function sourceRefs(result) {
  return [...new Set([
    ...(result.nodes || []).flatMap((node) => node.sourceRefs || []),
    ...(result.edges || []).flatMap((edge) => edge.sourceRefs || [])
  ])].filter(Boolean).sort();
}

async function persistAgenticBranchContext({ plan, planRecord, branch, run, stepId, agentId, outputSchema, allowedTools = [], allowedSources = [], toolDefinitions = [], capabilityRequestIds = [], capabilityAuthorizationIds = [], capabilityLoadIds = [], dependencies = {} }) {
  const brief = await (dependencies.briefReader || getApprovedBriefForRun)(run.id);
  const memoryPreparer = dependencies.memoryPreparer
    || (dependencies.contextPersister ? async () => ({ manifest: { id: "MMF-TEST-UNBOUND" }, memoryItems: [] }) : prepareWorkerMemoryContext);
  const memoryContext = await memoryPreparer({
    runId: run.id,
    stepId,
    agentId,
    roleId: branch.workerRole,
    purpose: `agentic-${branch.channel}-retrieval`,
    queryText: branch.queryText,
    idempotencyKey: `agentic-memory:${planRecord.id}:${branch.branchId}`
  });
  const handoffContext = buildTypedHandoffContext({ fromAgentId: planRecord.agentId, toRole: branch.workerRole, objective: branch.objective, constraints: ["Read-only retrieval", "Preserve exact Source refs", "Do not change Verification criteria"], requiredOutputSchema: outputSchema });
  return (dependencies.contextPersister || persistContextManifest)(compileContextManifest({
    run,
    brief: { id: brief.briefId, version: brief.briefVersion, researchMode: brief.researchMode, objective: brief.objective, scope: brief.scope, successCriteria: brief.successCriteria, safetyBoundaries: brief.safetyBoundaries, informationCutoff: brief.informationCutoff },
    step: { id: stepId, objective: branch.objective, allowedTools, allowedSkills: [], allowedWorkerCapabilities: [], allowedSources, outputSchema, sideEffectLevel: "draft-only" },
    roleId: branch.workerRole,
    agentId,
    toolDefinitions,
    capabilityRequestIds,
    capabilityAuthorizationIds,
    capabilityLoadIds,
    memoryItems: memoryContext.memoryItems,
    memoryManifestId: memoryContext.manifest.id,
    systemProceduralMemory: memoryContext.systemProceduralMemory || [],
    handoffContext,
    executionKind: "worker",
    additionalContext: { agenticRetrieval: { planId: planRecord.id, planHash: plan.planHash, roundNumber: Number(branch.roundNumber || 1), branchId: branch.branchId, channel: branch.channel, queryHash: `sha256:${crypto.createHash("sha256").update(String(branch.queryText)).digest("hex")}` } }
  }));
}

export async function executeAgenticGraphBranch({ plan, planRecord, branch, run, signal = null, queryGraph = queryAgentKnowledgeGraph }) {
  if (branch.channel !== "graph") {
    const error = new Error(`Agentic channel ${branch.channel} adapter is not connected`);
    error.code = "AGENTIC_CHANNEL_ADAPTER_NOT_CONNECTED";
    error.details = { channel: branch.channel };
    throw error;
  }
  if (signal?.aborted) {
    const error = new Error("Agentic Graph branch was cancelled");
    error.code = "AGENTIC_GRAPH_BRANCH_ABORTED";
    throw error;
  }
  const result = await queryGraph({
    runId: run.id,
    projectId: run.projectId,
    programId: run.programId,
    agentId: planRecord?.agentId || "retrieval-worker",
    roleId: branch.workerRole,
    informationCutoff: run.informationCutoff,
    queryText: branch.queryText,
    startNodeIds: [],
    relationshipTypes: [],
    maxHops: 2,
    maxNodes: 100,
    createdBy: planRecord?.agentId || "retrieval-worker",
    idempotencyKey: `agentic-graph-query:${planRecord?.id || plan.planHash}:${branch.branchId}`
  });
  const refs = sourceRefs(result);
  const nodes = result.nodes || [];
  const edges = result.edges || [];
  const grounded = nodes.length > 0 && nodes.every((node) => Array.isArray(node.sourceRefs) && node.sourceRefs.length > 0)
    && edges.every((edge) => Array.isArray(edge.sourceRefs) && edge.sourceRefs.length > 0);
  return {
    observations: [{
      sourceRefs: refs,
      coverage: grounded ? 1 : 0,
      safetyPassed: true,
      permissionPassed: true,
      toolCalls: 1,
      tokens: estimateTokens({ nodeIds: nodes.map((node) => node.id), edgeIds: edges.map((edge) => edge.id), sourceRefs: refs }),
      returnArtifact: { type: "graph-retrieval-return-v1" }
    }],
    toolCalls: 1,
    tokens: estimateTokens({ nodeCount: nodes.length, edgeCount: edges.length, sourceRefs: refs }),
    returnArtifact: { type: "graph-retrieval-return-v1" },
    candidates: nodes.map((node, index) => ({ id: node.id, nodeId: node.id, rank: index + 1, score: 1, sourceRefs: node.sourceRefs || [], authorized: true, lifecycleEligible: node.status === "active", cutoffEligible: !node.informationCutoff || node.informationCutoff <= run.informationCutoff }))
  };
}

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const stableHash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;

function localEmbeddingSettings() {
  const baseUrl = String(process.env.OLLAMA_EMBEDDING_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
  const parsed = new URL(baseUrl);
  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" || parsed.username || parsed.password || !["", "/"].includes(parsed.pathname)) {
    const error = new Error("Dense Agentic retrieval permits only a credential-free literal 127.0.0.1 Ollama origin");
    error.code = "DENSE_AGENTIC_LOCAL_ORIGIN_REQUIRED";
    throw error;
  }
  return { baseUrl, origin: parsed.origin, model: String(process.env.OLLAMA_EMBEDDING_MODEL || "").trim(), dimensions: Number(process.env.OLLAMA_EMBEDDING_DIMENSIONS || 0) };
}

export async function assertAgenticChannelAvailability(channels, dependencies = {}) {
  const channelList = Array.isArray(channels) ? channels : channels.channels || [];
  const unsupported = channelList.filter((channel) => !["graph", "lexical", "dense", "structure"].includes(channel));
  if (unsupported.length) {
    const error = new Error("Agentic channel adapters are not connected");
    error.code = "AGENTIC_RETRIEVAL_EXECUTION_ADAPTER_NOT_CONNECTED";
    error.details = { channels: unsupported };
    throw error;
  }
  if (channelList.includes("dense")) {
    if (String(process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS || "").toLowerCase() !== "true") {
      const error = new Error("Dense Agentic retrieval is disabled by feature flag");
      error.code = "EMBEDDING_EVALUATION_DISABLED";
      throw error;
    }
    await (dependencies.getApprovedProfile || getApprovedAgentEmbeddingProfile)();
  }
  if (channelList.includes("structure") && !Array.isArray(channels)) {
    const structureBranches = (channels.branches || []).filter((branch) => branch.channel === "structure");
    if (structureBranches.some((branch) => !parseStructureQuery(branch.queryText))) {
      const error = new Error("Structure Agentic retrieval requires an explicit SMILES: or SMARTS: query");
      error.code = "STRUCTURE_QUERY_REQUIRED";
      throw error;
    }
  }
  return true;
}

export function parseStructureQuery(queryText) {
  const text = String(queryText || "").trim();
  const smiles = text.match(/(?:^|\s)SMILES\s*[:=]\s*([^\s,;]+)/i);
  if (smiles) return { type: "smiles", value: smiles[1] };
  const smarts = text.match(/(?:^|\s)SMARTS\s*[:=]\s*([^\s,;]+)/i);
  if (smarts) return { type: "smarts", value: smarts[1] };
  return null;
}

export async function executeAgenticLexicalBranch({ plan, planRecord, branch, run, signal = null, dependencies = {} }) {
  if (branch.channel !== "lexical") {
    const error = new Error(`Agentic channel ${branch.channel} adapter is not connected`);
    error.code = "AGENTIC_CHANNEL_ADAPTER_NOT_CONNECTED";
    error.details = { channel: branch.channel };
    throw error;
  }
  const agentId = `${planRecord?.agentId || "retrieval-worker"}-${branch.branchId}`;
  const stepId = `STEP-${planRecord?.id || plan.planHash.slice(0, 24)}-${branch.branchId}`;
  const toolIds = ["search-literature-v1", "get-source-span-v1"];
  const maxToolCalls = Math.max(1, Math.min(Number(branch.maxToolCalls || 1), 6));
  await (dependencies.createBranchStep || createAgenticBranchStep)({
    runId: run.id,
    stepId,
    workerRole: branch.workerRole,
    objective: branch.objective,
    inputRefs: [],
    allowedTools: toolIds,
    allowedSkills: [],
    allowedWorkerCapabilities: [],
    allowedSources: ["program-library"],
    informationCutoff: run.informationCutoff,
    budget: { maxToolCalls, maxTokens: Number(branch.maxTokens || 512), maxDurationSeconds: Number(branch.maxDurationSeconds || 30) },
    outputSchema: "retrieval-return-v1",
    sideEffectLevel: "draft-only",
    agenticPlanId: planRecord?.id || null,
    agenticBranchId: branch.branchId
  });
  let sandbox;
  let sandboxProvider;
  let processProvider;
  let capabilityRequestId = null;
  let capabilityLoadIds = [];
  let contextManifest = null;
  const issuedTokens = [];
  const toolInvocationIds = [];
  let branchStatus = "completed";
  try {
    const registryEntries = await new PostgresToolRegistry().list();
    const registry = new Map(registryEntries.map((entry) => [entry.toolId, entry]));
    if (!toolIds.every((toolId) => registry.has(toolId))) throw new ResourceSecurityError("Agentic lexical Tools are not registered", "TOOL_NOT_REGISTERED");
    const expectedStateVersion = Number(run.stateVersion || planRecord?.runStateVersion || 1);
    const discovery = await discoverCapabilitiesForRun(run.id, validateCapabilityRequestInput({
      stepId,
      agentId,
      roleId: branch.workerRole,
      expectedRunStateVersion: expectedStateVersion,
      serverDomain: "research-runtime",
      capability: "search chemistry literature and read exact source spans",
      operation: "search",
      target: "approved Program PDF pages visible to the current Project",
      requiredInputs: ["query", "documentId", "pageNumber"],
      expectedOutput: "bounded source spans with document and page citations",
      requiredScopes: ["literature:read", "source-span:read"],
      sideEffectLevel: "read-only",
      privacyScope: "project",
      latencyClass: "interactive",
      reason: "Agentic lexical branch requires the fixed internal literature Tools.",
      maxCandidates: 3,
      schemaTokenBudget: 800,
      idempotencyKey: `agentic-lexical-discovery:${planRecord?.id || plan.planHash}:${branch.branchId}`
    }));
    capabilityRequestId = discovery.request.id;
    const authorization = await authorizeAndLoadCapabilitiesForRun({ runId: run.id, requestId: capabilityRequestId, expectedRunStateVersion: expectedStateVersion, toolIds });
    const loadedToolIds = new Set(authorization.loadedDefinitions.map((definition) => definition.toolId));
    if (!toolIds.every((toolId) => loadedToolIds.has(toolId))) throw new ResourceSecurityError("Agentic lexical Tool Schema loading was incomplete", "CAPABILITY_SCHEMA_LOAD_INSUFFICIENT");
    capabilityLoadIds = authorization.loads.filter((load) => load.status === "loaded").map((load) => load.id);
    contextManifest = await persistAgenticBranchContext({ plan, planRecord, branch, run, stepId, agentId, outputSchema: "retrieval-return-v1", allowedTools: toolIds, allowedSources: ["program-library"], toolDefinitions: authorization.loadedDefinitions, capabilityRequestIds: [capabilityRequestId], capabilityAuthorizationIds: authorization.authorizations.filter((item) => item.status === "authorized").map((item) => item.id), capabilityLoadIds, dependencies });
    sandboxProvider = dependencies.sandboxProvider || new LocalSandboxProvider({ rootDir: process.env.AUTO_R_SANDBOX_ROOT || path.join(os.tmpdir(), "auto-r-sandboxes"), defaultQuota: { maxFileBytes: 200_000, maxTotalBytes: 1_000_000, maxFiles: 20 } });
    processProvider = dependencies.processSandboxProvider || new ProcessSandboxProvider({ sandboxProvider });
    sandbox = await sandboxProvider.provision({ runId: run.id, agentId, projectId: run.projectId, roleId: branch.workerRole, inputRefs: [], quota: { maxFileBytes: 200_000, maxTotalBytes: 1_000_000, maxFiles: 20 } });
    await registerSandbox({ sandboxId: sandbox.sandboxId, runId: run.id, projectId: run.projectId, agentId: sandbox.agentId, roleId: branch.workerRole, providerType: "process", rootRef: `${run.id}/${sandbox.agentId}`, resourcePolicy: { filesystem: "inputs-read-scratch-write-outputs-write", network: "deny", hostAccess: false, quota: sandbox.quota, isolation: "agentic-lexical" } });
    await sandboxProvider.writeTaskModule(sandbox, "agentic-request.mjs", "const request = JSON.parse(process.env.AUTO_R_AGENTIC_REQUEST_JSON || 'null'); if (!request) process.exit(2); process.stdout.write(JSON.stringify(request));\n");
    const processResult = await processProvider.execute({ sandbox, taskModule: path.join(sandbox.root, "scratch", "agentic-request.mjs"), timeoutMs: Math.min(120_000, Number(branch.maxDurationSeconds || 30) * 1000), env: { AUTO_R_AGENTIC_REQUEST_JSON: JSON.stringify({ runId: run.id, branchId: branch.branchId, query: branch.queryText }) }, signal });
    let request;
    try { request = JSON.parse(processResult.stdout.trim()); } catch { throw new ResourceSecurityError("Agentic lexical Worker returned invalid request", "AGENTIC_LEXICAL_REQUEST_INVALID"); }
    if (request.runId !== run.id || request.branchId !== branch.branchId || request.query !== branch.queryText) throw new ResourceSecurityError("Agentic lexical Worker request binding mismatch", "AGENTIC_LEXICAL_REQUEST_BINDING_MISMATCH");
    const tokenService = new CapabilityTokenService({ tokenStore: new PostgresCapabilityTokenStore() });
    const invocationStore = new PostgresToolInvocationStore();
    const proxy = new ToolProxy({ registry, tokenService, idempotencyStore: invocationStore, invocationRecorder: invocationStore, credentialResolver: createToolCredentialResolver(), requireCapabilityBinding: true, capabilityBindingVerifier: verifyCapabilityBindingForInvocation, invoke: async (definition, input, binding) => {
      if (definition.toolId === "search-literature-v1") {
        const searched = await searchProgramLiterature(binding.projectId, input.query, input.maxResults);
        return { runId: binding.runId, projectId: binding.projectId, query: input.query, results: searched.results.map(({ documentId, documentTitle, pageNumber, quote, context, rank }) => ({ documentId, documentTitle, pageNumber, quote, context, rank })) };
      }
      if (definition.toolId === "get-source-span-v1") {
        const span = await readLiteratureSourceSpan(binding.projectId, input.documentId, input.pageNumber);
        const { documentId, documentTitle, pageNumber, printedPageLabel, textContent, textItems } = span.sourceSpan;
        return { runId: binding.runId, projectId: binding.projectId, documentId, documentTitle, pageNumber, printedPageLabel, textContent, textItems };
      }
      throw new ResourceSecurityError("Unsupported Agentic lexical Tool", "TOOL_NOT_REGISTERED");
    } });
    const bindingFor = (toolId) => ({ capabilityRequestId, capabilityAuthorizationId: authorization.authorizations.find((item) => item.toolId === toolId)?.id, capabilityLoadId: authorization.loads.find((item) => item.toolId === toolId && item.status === "loaded")?.id });
    const searchToken = await tokenService.issue({ roleId: branch.workerRole, agentId: sandbox.agentId, runId: run.id, projectId: run.projectId, toolId: "search-literature-v1", scopes: ["literature:read"], sideEffectLevel: "read-only", resourceIds: [], expiresInSeconds: Math.min(900, Number(branch.maxDurationSeconds || 30)) });
    issuedTokens.push(searchToken);
    const searched = await proxy.invoke({ token: searchToken.token, roleId: branch.workerRole, agentId: sandbox.agentId, runId: run.id, projectId: run.projectId, stepId, toolId: "search-literature-v1", scopes: ["literature:read"], sideEffectLevel: "read-only", input: { runId: run.id, query: request.query, maxResults: Math.min(20, Math.max(1, maxToolCalls - 1)) }, idempotencyKey: `agentic-lexical-search:${planRecord?.id || plan.planHash}:${branch.branchId}`, ...bindingFor("search-literature-v1") });
    if (searched.invocationId) toolInvocationIds.push(searched.invocationId);
    const sourceRefs = [];
    const sourceSpans = [];
    for (const result of searched.output.results.slice(0, Math.max(0, maxToolCalls - 1))) {
      if (signal?.aborted) throw new ResourceSecurityError("Agentic lexical branch was cancelled", "AGENTIC_LEXICAL_BRANCH_ABORTED");
      const sourceRef = `${result.documentId}:p${result.pageNumber}`;
      const sourceToken = await tokenService.issue({ roleId: branch.workerRole, agentId: sandbox.agentId, runId: run.id, projectId: run.projectId, toolId: "get-source-span-v1", scopes: ["source-span:read"], sideEffectLevel: "read-only", resourceIds: [sourceRef], expiresInSeconds: Math.min(900, Number(branch.maxDurationSeconds || 30)) });
      issuedTokens.push(sourceToken);
      const source = await proxy.invoke({ token: sourceToken.token, roleId: branch.workerRole, agentId: sandbox.agentId, runId: run.id, projectId: run.projectId, stepId, toolId: "get-source-span-v1", scopes: ["source-span:read"], sideEffectLevel: "read-only", resourceIds: [sourceRef], input: { runId: run.id, documentId: result.documentId, pageNumber: result.pageNumber }, idempotencyKey: `agentic-lexical-span:${planRecord?.id || plan.planHash}:${branch.branchId}:${sourceRef}`, ...bindingFor("get-source-span-v1") });
      if (source.invocationId) toolInvocationIds.push(source.invocationId);
      sourceRefs.push(sourceRef);
      sourceSpans.push(source.output);
    }
    return { contextManifestId: contextManifest.id, sandboxIds: [sandbox.sandboxId], toolInvocationIds, observations: [{ sourceRefs: [...new Set(sourceRefs)].sort(), coverage: sourceRefs.length ? 1 : 0, safetyPassed: true, permissionPassed: true, toolCalls: 1 + sourceSpans.length, tokens: estimateTokens({ sourceRefs, sourceSpans: sourceSpans.map((span) => `${span.documentId}:p${span.pageNumber}`) }), returnArtifact: { type: "literature-retrieval-return-v1" } }], toolCalls: 1 + sourceSpans.length, tokens: estimateTokens({ sourceRefs }), returnArtifact: { type: "literature-retrieval-return-v1" }, candidates: searched.output.results.slice(0, sourceSpans.length).map((result, index) => ({ id: `${result.documentId}:p${result.pageNumber}`, rank: index + 1, score: Number(result.rank ? 1 / result.rank : 1), sourceRefs: [`${result.documentId}:p${result.pageNumber}`], authorized: true, lifecycleEligible: true, cutoffEligible: true })) };
  } catch (error) {
    branchStatus = "failed";
    throw error;
  } finally {
    if (capabilityRequestId && capabilityLoadIds.length) await releaseLoadedCapabilitiesForRun({ runId: run.id, requestId: capabilityRequestId, loadIds: capabilityLoadIds, reason: "Agentic lexical branch completed or failed." }).catch(() => {});
    for (const token of issuedTokens) await new PostgresCapabilityTokenStore().revoke(token.tokenId, "agentic-branch-complete").catch(() => {});
    if (sandbox) {
      if (sandboxProvider?.destroy) await sandboxProvider.destroy(sandbox).catch(() => {});
      await destroySandboxRecord(sandbox.sandboxId).catch(() => {});
    }
    await (dependencies.completeBranchStep || completeAgenticBranchStep)({ runId: run.id, stepId, status: branchStatus, verifiedState: { agenticChannel: "lexical" } }).catch(() => {});
  }
}

export async function executeAgenticDenseBranch({ plan, planRecord, branch, run, signal = null, dependencies = {} }) {
  if (branch.channel !== "dense") {
    const error = new Error(`Agentic channel ${branch.channel} adapter is not connected`);
    error.code = "AGENTIC_CHANNEL_ADAPTER_NOT_CONNECTED";
    throw error;
  }
  const approved = await (dependencies.getApprovedProfile || getApprovedAgentEmbeddingProfile)();
  const profile = approved.profile;
  const settings = dependencies.settings || localEmbeddingSettings();
  if (settings.model !== profile.modelRef || settings.dimensions !== profile.dimensions) {
    const error = new Error("Dense Agentic configuration does not match the approved Embedding Profile");
    error.code = "EMBEDDING_PROFILE_STALE";
    throw error;
  }
  const adapter = dependencies.adapter || new OllamaEmbeddingAdapter({
    baseUrl: settings.baseUrl,
    model: settings.model,
    dimensions: settings.dimensions,
    enabled: true,
    egressAuthorizer: async ({ url, method }) => {
      const allowed = (method === "POST" && url === `${settings.origin}/api/embed`) || (method === "GET" && url === `${settings.origin}/api/tags`);
      if (!allowed) throw new Error("Dense Agentic egress is outside the approved loopback endpoints");
    }
  });
  const inspected = dependencies.inspectedModel || await adapter.inspectModel({ signal });
  if (inspected.digest !== approved.approval.modelDigest || inspected.digest !== String(profile.configuration?.modelDigest || "")) {
    const error = new Error("Installed Ollama digest does not match the approved Embedding Profile");
    error.code = "EMBEDDING_PROFILE_STALE";
    throw error;
  }
  const embedded = await adapter.embed({ inputs: [branch.queryText], signal });
  const rank = dependencies.rank || rankAuthorizedAgentMemoryEmbeddings;
  const ranked = await rank({
    profileId: profile.id,
    profileVersion: profile.version,
    queryVector: embedded.vectors[0],
    context: { runId: run.id, projectId: run.projectId, programId: run.programId, agentId: planRecord.agentId, roleId: branch.workerRole, informationCutoff: run.informationCutoff },
    maxResults: Math.min(20, Math.max(1, Number(branch.maxToolCalls || 10))),
    minScore: -1
  });
  const sourceRefs = [...new Set(ranked.flatMap((candidate) => candidate.sourceRefs || []))].sort();
  const observation = { sourceRefs, coverage: ranked.length ? 1 : 0, safetyPassed: true, permissionPassed: true, toolCalls: 1, tokens: Number(embedded.promptEvalCount || estimateTokens(branch.queryText)), returnArtifact: { type: "dense-retrieval-return-v1" } };
  return { observations: [observation], toolCalls: 1, tokens: observation.tokens, returnArtifact: { type: "dense-retrieval-return-v1" }, candidates: ranked.map(({ vector, ...candidate }) => candidate) };
}

export async function executeAgenticStructureBranch({ plan, planRecord, branch, run, signal = null, dependencies = {} }) {
  if (branch.channel !== "structure" || branch.workerRole !== "chemistry-extractor") {
    const error = new Error("Structure Agentic branch Role or channel is invalid");
    error.code = "STRUCTURE_BRANCH_BINDING_INVALID";
    throw error;
  }
  const structureQuery = parseStructureQuery(branch.queryText);
  if (!structureQuery) {
    const error = new Error("Structure Agentic retrieval requires an explicit SMILES: or SMARTS: query");
    error.code = "STRUCTURE_QUERY_REQUIRED";
    throw error;
  }
  if (signal?.aborted) {
    const error = new Error("Structure Agentic branch was cancelled");
    error.code = "STRUCTURE_BRANCH_ABORTED";
    throw error;
  }
  const candidates = await (dependencies.listCandidates || listProjectStructureCandidates)({ projectId: run.projectId, informationCutoff: run.informationCutoff, limit: 1000 });
  let ranked;
  if (structureQuery.type === "smiles") {
    const encoded = await (dependencies.encodeMolecule || encodeMolecule)(structureQuery.value);
    if (encoded.status !== "validated") {
      const error = new Error("Structure query SMILES is invalid");
      error.code = encoded.errorCode || "STRUCTURE_QUERY_INVALID";
      throw error;
    }
    ranked = rankMorganFingerprints({ queryFingerprint: encoded.morganFingerprint, candidates, maxResults: Math.min(20, Math.max(1, Number(branch.maxToolCalls || 10))), minScore: 0 });
  } else {
    const matched = [];
    for (const candidate of candidates) {
      const match = await (dependencies.matchSmarts || matchSmarts)(candidate.canonicalSmiles, structureQuery.value);
      if (match.status === "validated" && match.matched) matched.push({ ...candidate, score: 1, atomIndices: match.atomIndices, bondIndices: match.bondIndices });
    }
    ranked = matched.sort((left, right) => String(left.id).localeCompare(String(right.id))).slice(0, 20).map((candidate, index) => ({ ...candidate, rank: index + 1 }));
  }
  const sourceRefs = [...new Set(ranked.flatMap((candidate) => candidate.sourceRefs || []))].sort();
  const safeCandidates = ranked.map(({ morganFingerprint, ...candidate }) => ({ ...candidate, authorized: true, lifecycleEligible: true, cutoffEligible: true }));
  const observation = { sourceRefs, coverage: ranked.length ? 1 : 0, safetyPassed: true, permissionPassed: true, toolCalls: 1, tokens: estimateTokens({ queryType: structureQuery.type, resultIds: ranked.map((candidate) => candidate.id) }), returnArtifact: { type: "structure-retrieval-return-v1" } };
  return { observations: [observation], toolCalls: 1, tokens: observation.tokens, returnArtifact: { type: "structure-retrieval-return-v1" }, candidates: safeCandidates, queryType: structureQuery.type };
}

export async function executeAgenticRetrievalBranch(args) {
  if (args.branch.channel === "lexical") return executeAgenticLexicalBranch(args);
  const executors = { dense: executeAgenticDenseBranch, graph: executeAgenticGraphBranch, structure: executeAgenticStructureBranch };
  const executor = executors[args.branch.channel];
  if (!executor) return executeAgenticGraphBranch(args);
  const { plan, planRecord, branch, run } = args;
  const dependencies = args.dependencies || {};
  const stepId = `STEP-${planRecord.id}-${branch.branchId}`;
  const agentId = `${planRecord.agentId}-${branch.branchId}`;
  const outputSchema = `${branch.channel}-retrieval-return-v1`;
  const allowedSources = branch.channel === "dense" ? ["scoped-memory"] : branch.channel === "graph" ? ["project-graph"] : ["validated-reaction"];
  await (dependencies.createBranchStep || createAgenticBranchStep)({ runId: run.id, stepId, workerRole: branch.workerRole, objective: branch.objective, inputRefs: [], allowedTools: [], allowedSkills: [], allowedWorkerCapabilities: [], allowedSources, informationCutoff: run.informationCutoff, budget: { maxToolCalls: Number(branch.maxToolCalls || 1), maxTokens: Number(branch.maxTokens || 512), maxDurationSeconds: Number(branch.maxDurationSeconds || 30) }, outputSchema, sideEffectLevel: "draft-only", agenticPlanId: planRecord.id, agenticBranchId: branch.branchId });
  let status = "completed";
  try {
    const contextManifest = await persistAgenticBranchContext({ plan, planRecord, branch, run, stepId, agentId, outputSchema, allowedSources, dependencies });
    const result = await executor(args);
    return { ...result, contextManifestId: contextManifest.id };
  } catch (error) {
    status = "failed";
    throw error;
  } finally {
    await (dependencies.completeBranchStep || completeAgenticBranchStep)({ runId: run.id, stepId, status, verifiedState: { agenticChannel: branch.channel } }).catch(() => {});
  }
}
