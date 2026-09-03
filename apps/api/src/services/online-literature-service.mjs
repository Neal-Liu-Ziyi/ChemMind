import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import {
  CapabilityTokenService,
  LocalSandboxProvider,
  ProcessSandboxProvider,
  ResourceSecurityError,
  ToolProxy,
  OpenAccessPdfAcquisitionAdapter,
  compileContextManifest
} from "@auto-r/agent";
import {
  validateCapabilityRequestInput,
  validateOnlineLiteratureCandidateDecisionInput,
  validateOnlineLiteratureAcquisitionInput,
  validateOnlineLiteratureSearchInput,
  validateTaskEnvelope
} from "@auto-r/contracts/agent";
import { getAgentRun, PostgresAgentSessionStore } from "../repositories/agent-runtime-repository.mjs";
import {
  PostgresCapabilityTokenStore,
  destroySandboxRecord,
  registerSandbox
} from "../repositories/agent-security-repository.mjs";
import {
  ONLINE_LITERATURE_SKILL_ID,
  ONLINE_LITERATURE_TOOL_ID,
  ONLINE_LITERATURE_SKILL_ID_V3,
  ONLINE_LITERATURE_TOOL_ID_V3,
  ONLINE_LITERATURE_SKILL_ID_V4,
  ONLINE_LITERATURE_TOOL_ID_V4,
  PostgresToolInvocationStore,
  PostgresToolRegistry,
  authorizeAndLoadCapabilitiesForRun,
  authorizeAndLoadSkillsForRun,
  discoverCapabilitiesForRun,
  discoverSkillsForRun,
  releaseLoadedCapabilitiesForRun,
  releaseLoadedSkillsForRun,
  verifyCapabilityBindingForInvocation
} from "../repositories/agent-tool-repository.mjs";
import { persistContextManifest } from "../repositories/agent-context-repository.mjs";
import {
  decideOnlineLiteratureCandidate,
  getOnlineLiteratureCandidateForAcquisition,
  getOnlineLiteratureSearch,
  recordOnlineLiteratureAcquisition,
  recordOnlineLiteratureSearch
} from "../repositories/online-literature-repository.mjs";
import { createConfiguredScholarlyDiscoveryAdapter, getCapabilityEvaluationStatus, onlineLiteratureFeatureEnabled } from "./capability-evaluation-service.mjs";
import { createToolCredentialResolver } from "./tool-credential-vault-service.mjs";
import { ingestLiteratureDocument } from "./literature-service.mjs";
import { prepareWorkerMemoryContext } from "./memory-manifest-retrieval-service.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;

function parseSandboxRequest(result, runId, expectedToolId) {
  let request;
  try { request = JSON.parse(result.stdout.trim()); } catch { throw new ResourceSecurityError("Online Literature Worker returned invalid JSON", "SCHOLARLY_WORKER_OUTPUT_INVALID"); }
  if (request?.runId !== runId || request?.toolId !== expectedToolId || !request.input) {
    throw new ResourceSecurityError("Online Literature Worker request binding mismatch", "SCHOLARLY_WORKER_BINDING_MISMATCH");
  }
  return request;
}

function onlineCandidateVerification(result) {
  const findings = [];
  if (result.metadataOnly !== true || result.fullTextRetrieved !== false
    || result.evidenceEligible !== false || result.formalRecordWrite !== false) findings.push({ code: "ONLINE_SOURCE_AUTHORITY_INVALID", message: "Online metadata cannot claim Evidence or full-text authority." });
  if (result.candidates.some((candidate) => !candidate.title || candidate.language !== "en" || !candidate.candidateHash || candidate.metadataOnly !== true || candidate.fullTextRetrieved !== false || candidate.evidenceEligible !== false)) findings.push({ code: "ONLINE_SOURCE_CANDIDATE_INVALID", message: "Every Candidate requires English-language bounded metadata and a provenance hash." });
  return {
    verifierRole: "verifier-auditor",
    reportVersion: "online-literature-candidate-verifier-v1",
    classification: findings.length ? "unsafe-invalid" : "correct",
    status: findings.length ? "failed" : "passed",
    findings,
    requirementCoverage: ["public-query", "evaluated-tool", "metadata-only", "researcher-selection-required"],
    sourceCoverage: [],
    safetyFindings: findings,
    recommendedRoute: findings.length ? "block" : "review",
    confidence: findings.length ? 0 : 1
  };
}

export async function getOnlineLiteratureStatus(dependencies = {}) {
  return (dependencies.getCapabilityStatus || getCapabilityEvaluationStatus)();
}

export async function executeOnlineLiteratureSearch(runId, payload, dependencies = {}) {
  const input = (dependencies.validate || validateOnlineLiteratureSearchInput)(payload);
  if (!(dependencies.featureEnabled ?? onlineLiteratureFeatureEnabled())) {
    const error = new Error("Online Literature discovery is disabled by feature flag");
    error.code = "ONLINE_LITERATURE_DISABLED";
    throw error;
  }
  const current = await (dependencies.getRun || getAgentRun)(runId);
  const latestSearch = current.onlineLiteratureSearches?.at(-1);
  const settledEmptySearchRetry = current.run.status === "waiting-for-researcher"
    && latestSearch?.candidates?.length === 0
    && !(current.approvals || []).some((approval) => approval.status === "pending");
  if ((!settledEmptySearchRetry && current.run.status !== "planned") || current.run.stateVersion !== input.expectedRunStateVersion
    || current.run.verifiedState.planApproved !== true) {
    const error = new Error("Online Literature Search requires the exact researcher-approved planned Run state");
    error.code = "ONLINE_LITERATURE_RUN_NOT_READY";
    throw error;
  }
  const capabilityStatus = await (dependencies.getCapabilityStatus || getCapabilityEvaluationStatus)();
  const usesLargeCandidateBudget = input.maxResults > 20;
  const usesGoogleScholar = input.providers.includes("google-scholar") || input.queryVariants.length > 1;
  const toolId = usesLargeCandidateBudget ? ONLINE_LITERATURE_TOOL_ID_V4 : usesGoogleScholar ? ONLINE_LITERATURE_TOOL_ID_V3 : ONLINE_LITERATURE_TOOL_ID;
  const skillId = usesLargeCandidateBudget ? ONLINE_LITERATURE_SKILL_ID_V4 : usesGoogleScholar ? ONLINE_LITERATURE_SKILL_ID_V3 : ONLINE_LITERATURE_SKILL_ID;
  const requiredResourceIds = new Set([toolId, skillId]);
  if (capabilityStatus.resources.filter((resource) => requiredResourceIds.has(resource.resourceId) && resource.deployed).length !== 2) {
    const error = new Error("Online Literature Tool and Skill require passing held-out Sets and researcher deployment");
    error.code = "ONLINE_LITERATURE_CAPABILITY_NOT_DEPLOYED";
    throw error;
  }
  const sessionStore = dependencies.sessionStore || new PostgresAgentSessionStore();
  const sandboxProvider = dependencies.sandboxProvider || new LocalSandboxProvider({ rootDir: path.join(os.tmpdir(), "auto-r-agent-sandboxes") });
  const processProvider = dependencies.processSandboxProvider || new ProcessSandboxProvider({ sandboxProvider });
  const isolation = await processProvider.inspect();
  if (!isolation.available) throw new ResourceSecurityError("OS process isolation is unavailable", "OS_ISOLATION_UNAVAILABLE");
  const stepId = makeId("STEP");
  const artifactId = makeId("ART");
  const approvalRequestId = makeId("APR");
  const agentId = `retrieval-online-${String((current.onlineLiteratureSearches?.length || 0) + 1).padStart(3, "0")}`;
  const task = validateTaskEnvelope({
    runId,
    parentStepId: null,
    workerRole: "retrieval-worker",
    objective: "Search evaluated scholarly metadata providers and return DOI-bound candidates for researcher selection.",
    inputRefs: [],
    allowedTools: [toolId],
    allowedSkills: [skillId],
    allowedSources: input.providers,
    informationCutoff: current.run.informationCutoff,
    budget: { maxToolCalls: 1, maxTokens: Math.min(3000, current.run.budget.maxTokens), maxDurationSeconds: Math.min(180, current.run.budget.maxDurationSeconds) },
    outputSchema: "online-literature-candidates-v1",
    sideEffectLevel: "draft-only"
  });
  const started = await sessionStore.startDeterministicExecution(runId, current.run.stateVersion, { ...task, stepId, toolId, settledCandidateResume: settledEmptySearchRetry, idempotencyKey: input.idempotencyKey });
  let sandbox;
  let issued;
  let capabilityRequestId;
  let capabilityLoadIds = [];
  let skillRequestId;
  let skillLoadIds = [];
  let contextManifest;
  try {
    const memoryContext = await (dependencies.prepareMemory || prepareWorkerMemoryContext)({
      runId,
      stepId,
      agentId,
      roleId: "retrieval-worker",
      purpose: "online-literature-discovery",
      queryText: input.query,
      idempotencyKey: `online-memory:${started.stateVersion}:${agentId}`
    });
    const registry = new Map((await (dependencies.listTools || (() => new PostgresToolRegistry().list()))()).map((tool) => [tool.toolId, tool]));
    const toolDefinition = registry.get(toolId);
    if (!toolDefinition) throw new ResourceSecurityError("Online Literature Tool is not deployed", "TOOL_NOT_REGISTERED");
    const discovery = await (dependencies.discoverTools || discoverCapabilitiesForRun)(runId, validateCapabilityRequestInput({
      stepId,
      agentId,
      roleId: "retrieval-worker",
      expectedRunStateVersion: started.stateVersion,
      serverDomain: "scholarly-discovery",
      capability: "discover online scholarly chemistry literature",
      operation: "search",
      target: "public Crossref and OpenAlex scholarly metadata",
      requiredInputs: ["query", "providers", "informationCutoff"],
      expectedOutput: "DOI-bound metadata candidates with legal access labels",
      requiredScopes: ["online-literature:search"],
      sideEffectLevel: "read-only",
      privacyScope: "public",
      latencyClass: "interactive",
      reason: input.reason,
      maxCandidates: 1,
      schemaTokenBudget: 900,
      idempotencyKey: `${input.idempotencyKey}:tool-discovery`
    }));
    capabilityRequestId = discovery.request.id;
    if (!discovery.request.selectedCandidateIds.includes(toolId)) throw new ResourceSecurityError("Online Literature Tool was not policy-eligible", "CAPABILITY_DISCOVERY_INSUFFICIENT");
    const authorization = await (dependencies.authorizeTools || authorizeAndLoadCapabilitiesForRun)({ runId, requestId: capabilityRequestId, expectedRunStateVersion: started.stateVersion, toolIds: [toolId] });
    const loadedTool = authorization.loadedDefinitions.find((tool) => tool.toolId === toolId);
    if (!loadedTool) throw new ResourceSecurityError("Online Literature Tool Schema was not loaded", "CAPABILITY_SCHEMA_LOAD_INSUFFICIENT");
    capabilityLoadIds = authorization.loads.filter((load) => load.status === "loaded").map((load) => load.id);
    const capabilityAuthorizationId = authorization.authorizations.find((item) => item.toolId === toolId)?.id;
    const capabilityLoadId = authorization.loads.find((item) => item.toolId === toolId && item.status === "loaded")?.id;

    const skillDiscovery = await (dependencies.discoverSkills || discoverSkillsForRun)(runId, {
      stepId,
      agentId,
      roleId: "retrieval-worker",
      expectedRunStateVersion: started.stateVersion,
      serverDomain: "scholarly-discovery",
      capability: "governed online literature discovery workflow",
      operation: "search",
      target: "public scholarly metadata candidates",
      requiredInputs: ["query", "providers"],
      expectedOutput: "metadata-only candidates requiring acquisition and Citation review",
      requiredScopes: ["online-literature:search"],
      sideEffectLevel: "draft-only",
      privacyScope: "public",
      latencyClass: "interactive",
      reason: input.reason,
      maxCandidates: 1,
      instructionTokenBudget: 700,
      idempotencyKey: `${input.idempotencyKey}:skill-discovery`
    });
    skillRequestId = skillDiscovery.request.id;
    if (!skillDiscovery.request.selectedSkillIds.includes(skillId)) throw new ResourceSecurityError("Online Literature Skill was not policy-eligible", "SKILL_DISCOVERY_INSUFFICIENT");
    const skillAuthorization = await (dependencies.authorizeSkills || authorizeAndLoadSkillsForRun)({ runId, requestId: skillRequestId, expectedRunStateVersion: started.stateVersion, skillIds: [skillId] });
    const loadedSkill = skillAuthorization.loadedDefinitions.find((skill) => skill.skillId === skillId);
    if (!loadedSkill) throw new ResourceSecurityError("Online Literature Skill instructions were not loaded", "SKILL_INSTRUCTIONS_LOAD_INSUFFICIENT");
    skillLoadIds = skillAuthorization.loads.filter((load) => load.status === "loaded").map((load) => load.id);
    contextManifest = await (dependencies.persistContext || persistContextManifest)(compileContextManifest({
      run: { ...current.run, status: started.status, stateVersion: started.stateVersion },
      brief: {
        id: current.run.researchBriefId,
        version: current.run.researchBriefVersion,
        researchMode: current.run.researchMode,
        objective: current.run.runInstruction,
        scope: [],
        successCriteria: [],
        safetyBoundaries: [],
        informationCutoff: current.run.informationCutoff
      },
      step: { ...task, id: stepId },
      roleId: "retrieval-worker",
      agentId,
      toolDefinitions: [loadedTool],
      skillDefinitions: [loadedSkill],
      memoryItems: memoryContext.memoryItems,
      memoryManifestId: memoryContext.manifest.id,
      systemProceduralMemory: memoryContext.systemProceduralMemory || [],
      capabilityRequestIds: [capabilityRequestId],
      capabilityAuthorizationIds: [capabilityAuthorizationId],
      capabilityLoadIds: [capabilityLoadId],
      skillAuthorizationIds: skillAuthorization.authorizations.filter((item) => item.status === "authorized").map((item) => item.id),
      skillLoadIds
    }));
    sandbox = await sandboxProvider.provision({ runId, agentId, projectId: current.run.projectId, roleId: "retrieval-worker", inputRefs: [], quota: { maxFileBytes: 200_000, maxTotalBytes: 1_000_000, maxFiles: 20 } });
    await (dependencies.registerSandbox || registerSandbox)({ sandboxId: sandbox.sandboxId, runId, projectId: current.run.projectId, agentId, roleId: "retrieval-worker", providerType: "process", rootRef: `${runId}/${agentId}`, resourcePolicy: { filesystem: "inputs-read-scratch-write-outputs-write", network: "deny", hostAccess: false, quota: sandbox.quota, isolation: isolation.type } });
    await sandboxProvider.writeTaskModule(sandbox, "online-literature-request.mjs", `const request = JSON.parse(process.env.AUTO_R_ONLINE_LITERATURE_REQUEST || "null");\nif (!request) process.exit(2);\nprocess.stdout.write(JSON.stringify(request));\n`);
    const processResult = await processProvider.execute({
      sandbox,
      taskModule: path.join(sandbox.root, "scratch", "online-literature-request.mjs"),
      timeoutMs: task.budget.maxDurationSeconds * 1000,
      env: { AUTO_R_ONLINE_LITERATURE_REQUEST: JSON.stringify({ runId, toolId, input: { runId, query: input.query, queryPrivacy: "public", providers: input.providers, ...(toolId === "discover-online-literature-v2" ? {} : { queryVariants: input.queryVariants }), maxResults: input.maxResults, informationCutoff: current.run.informationCutoff, resolveOpenAccess: input.resolveOpenAccess, researcherConfirmed: true } }) }
    });
    const request = parseSandboxRequest(processResult, runId, toolId);
    const tokenService = dependencies.tokenService || new CapabilityTokenService({ tokenStore: new PostgresCapabilityTokenStore() });
    issued = await tokenService.issue({ roleId: "retrieval-worker", agentId, runId, projectId: current.run.projectId, toolId, scopes: ["online-literature:search"], sideEffectLevel: "read-only", resourceIds: [], expiresInSeconds: Math.min(900, task.budget.maxDurationSeconds) });
    const invocationStore = dependencies.invocationStore || new PostgresToolInvocationStore();
    const adapter = dependencies.adapter || createConfiguredScholarlyDiscoveryAdapter();
    const proxy = new ToolProxy({
      registry,
      tokenService,
      idempotencyStore: invocationStore,
      invocationRecorder: invocationStore,
      credentialResolver: createToolCredentialResolver(),
      requireCapabilityBinding: true,
      capabilityBindingVerifier: dependencies.verifyCapabilityBinding || verifyCapabilityBindingForInvocation,
      invoke: async (definition, toolInput) => {
        if (definition.toolId !== toolId || toolInput.runId !== runId) throw new ResourceSecurityError("Online Literature Tool input is outside Run binding", "TOOL_INPUT_BINDING_MISMATCH");
        const { runId: omittedRunId, ...adapterInput } = toolInput;
        return adapter.search(adapterInput);
      }
    });
    const invocation = await proxy.invoke({ token: issued.token, roleId: "retrieval-worker", agentId, runId, projectId: current.run.projectId, stepId, toolId, scopes: ["online-literature:search"], sideEffectLevel: "read-only", resourceIds: [], input: request.input, idempotencyKey: `${input.idempotencyKey}:tool`, capabilityRequestId, capabilityAuthorizationId, capabilityLoadId });
    const search = await (dependencies.recordSearch || recordOnlineLiteratureSearch)({
      runId,
      stepId,
      toolId,
      capabilityRequestId,
      capabilityAuthorizationId,
      capabilityLoadId,
      toolInvocationId: invocation.invocationId,
      query: input.query,
      providers: input.providers,
      informationCutoff: current.run.informationCutoff,
      maxResults: input.maxResults,
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
      ...invocation.output
    });
    const verificationReport = onlineCandidateVerification(invocation.output);
    const completed = await sessionStore.completeDeterministicExecution(runId, started.stateVersion, {
      stepId,
      artifactId,
      approvalRequestId,
      artifactType: "finding",
      workerRole: "retrieval-worker",
      toolId,
      toolInvocationId: invocation.invocationId,
      contextManifestId: contextManifest.id,
      artifactContent: {
        findingType: "online-literature-candidates",
        title: "Online literature candidates",
        summary: `${search.candidates.length} DOI/metadata candidate(s) await researcher selection and legal acquisition.`,
        searchId: search.search.id,
        candidateIds: search.candidates.map((candidate) => candidate.id),
        metadataOnly: true,
        fullTextRetrieved: false,
        evidenceEligible: false,
        formalRecordWrite: false,
        limitations: ["Search metadata is not article full text.", "No Candidate can become Evidence before legal acquisition, Source Span extraction and Citation Verification."]
      },
      verificationReport,
      approvalType: "online-source-selection",
      requestedAction: "review-online-literature-candidates",
      approvalRationale: "Review metadata, DOI and legal access labels before selecting any source for acquisition.",
      riskLevel: "source-acquisition"
    });
    return { ...completed, onlineLiteratureSearch: search };
  } catch (error) {
    if (started) await sessionStore.failDeterministicExecution(runId, started.stateVersion, stepId, error).catch(() => {});
    throw error;
  } finally {
    if (issued?.tokenId) {
      const tokenService = dependencies.tokenService || new CapabilityTokenService({ tokenStore: new PostgresCapabilityTokenStore() });
      await tokenService.revoke(issued.tokenId, "online-literature-search-complete").catch(() => {});
    }
    if (capabilityRequestId && capabilityLoadIds.length) await (dependencies.releaseTools || releaseLoadedCapabilitiesForRun)({ runId, requestId: capabilityRequestId, loadIds: capabilityLoadIds, reason: "Online Literature Tool execution ended." }).catch(() => {});
    if (skillRequestId && skillLoadIds.length) await (dependencies.releaseSkills || releaseLoadedSkillsForRun)({ runId, requestId: skillRequestId, loadIds: skillLoadIds, reason: "Online Literature Skill Context released." }).catch(() => {});
    if (sandbox) {
      await sandboxProvider.destroy(sandbox).catch(() => {});
      await (dependencies.destroySandboxRecord || destroySandboxRecord)(sandbox.sandboxId, "online-literature-search-complete").catch(() => {});
    }
  }
}

export async function decideOnlineLiteratureSearchCandidate(candidateId, payload, dependencies = {}) {
  const input = (dependencies.validateDecision || validateOnlineLiteratureCandidateDecisionInput)(payload);
  return (dependencies.decide || decideOnlineLiteratureCandidate)(candidateId, input);
}

export async function getOnlineLiteratureSearchDetail(searchId, dependencies = {}) {
  return (dependencies.getSearch || getOnlineLiteratureSearch)(searchId);
}

export async function acquireOnlineLiteratureCandidate(candidateId, payload, dependencies = {}) {
  const input = (dependencies.validateAcquisition || validateOnlineLiteratureAcquisitionInput)(payload);
  if (!(dependencies.featureEnabled ?? onlineLiteratureFeatureEnabled())) throw new Error("Online Literature acquisition is disabled by feature flag");
  const selected = await (dependencies.getCandidate || getOnlineLiteratureCandidateForAcquisition)(candidateId, input.candidateDecisionId);
  if (selected.candidate.candidateHash !== input.expectedCandidateHash) throw new Error("Online Literature Candidate hash is stale");
  const existingDetail = await (dependencies.getSearch || getOnlineLiteratureSearch)(selected.candidate.searchId);
  const existing = existingDetail.acquisitions.find((item) => item.candidateId === candidateId);
  if (existing) return { acquisition: existing, created: false, document: null, search: existingDetail };
  const adapter = dependencies.acquisitionAdapter || new OpenAccessPdfAcquisitionAdapter({ enabled: true });
  const downloaded = await adapter.acquire(selected.candidate, { researcherConfirmed: true });
  const originalFilename = `${selected.candidate.doi ? selected.candidate.doi.replace(/[^a-z0-9._-]+/gi, "-") : selected.candidate.id}.pdf`.slice(0, 255);
  const document = await (dependencies.ingest || ingestLiteratureDocument)(selected.projectId, {
    title: selected.candidate.title,
    doi: selected.candidate.doi || "",
    originalFilename
  }, downloaded.bytes);
  const stored = await (dependencies.recordAcquisition || recordOnlineLiteratureAcquisition)({
    searchId: selected.candidate.searchId,
    candidateId: selected.candidate.id,
    candidateDecisionId: selected.decisionId,
    runId: selected.candidate.runId,
    projectId: selected.projectId,
    literatureDocumentId: document.id,
    adapterVersion: downloaded.receipt.adapterVersion,
    candidateHash: selected.candidate.candidateHash,
    sourceUrlHash: downloaded.receipt.sourceUrlHash,
    license: downloaded.receipt.license,
    contentVersion: downloaded.receipt.version,
    byteCount: downloaded.receipt.bytes,
    contentSha256: downloaded.receipt.sha256,
    receipt: downloaded.receipt,
    receiptHash: downloaded.receipt.receiptHash,
    reason: input.reason,
    researcherConfirmed: true,
    idempotencyKey: input.idempotencyKey
  });
  return { ...stored, document, search: await (dependencies.getSearch || getOnlineLiteratureSearch)(selected.candidate.searchId) };
}
