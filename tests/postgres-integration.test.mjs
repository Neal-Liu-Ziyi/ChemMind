import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import crypto from "node:crypto";
import { access, mkdtemp, mkdir, readdir, rm, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import test from "node:test";
import pg from "pg";
import { aggregateVectorIndexParity, buildMemoryRetrievalSelection, buildPreservationContract, buildTypedHandoffContext, buildVectorIndexSourceSnapshot, compileContextManifest, decideVectorIndexDeployment, defineModelProviderProfile, defineVectorIndexProfile, evaluateVectorIndexParity, ModelAdapterError, routeFailure, routeModelProvider, ToolProxy, verifyVectorIndexBuild } from "../apps/agent/src/index.mjs";

const { Pool } = pg;
const run = promisify(execFile);
const enabled = process.env.RUN_DATABASE_TESTS === "1";
const adminUrl = process.env.TEST_DATABASE_SERVER_URL
  || "postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres";
const repositoryUrl = new URL(
  "../apps/api/src/repositories/research-state-repository.mjs",
  import.meta.url
).href;
const databaseUrl = new URL(
  "../apps/api/src/repositories/database.mjs",
  import.meta.url
).href;
const serviceUrl = new URL(
  "../apps/api/src/services/research-service.mjs",
  import.meta.url
).href;
const routesUrl = new URL(
  "../apps/api/src/routes/research-routes.mjs",
  import.meta.url
).href;
const literatureServiceUrl = new URL(
  "../apps/api/src/services/literature-service.mjs",
  import.meta.url
).href;
const agentRepositoryUrl = new URL(
  "../apps/api/src/repositories/agent-runtime-repository.mjs",
  import.meta.url
).href;
const agentSecurityRepositoryUrl = new URL(
  "../apps/api/src/repositories/agent-security-repository.mjs",
  import.meta.url
).href;
const agentToolRepositoryUrl = new URL(
  "../apps/api/src/repositories/agent-tool-repository.mjs",
  import.meta.url
).href;
const agentContextRepositoryUrl = new URL(
  "../apps/api/src/repositories/agent-context-repository.mjs",
  import.meta.url
).href;
const agentMemoryRepositoryUrl = new URL(
  "../apps/api/src/repositories/agent-memory-repository.mjs",
  import.meta.url
).href;
const agentMemoryManifestRepositoryUrl = new URL(
  "../apps/api/src/repositories/agent-memory-manifest-repository.mjs",
  import.meta.url
).href;
const memoryManifestRetrievalServiceUrl = new URL(
  "../apps/api/src/services/memory-manifest-retrieval-service.mjs",
  import.meta.url
).href;
const conversationRepositoryUrl = new URL(
  "../apps/api/src/repositories/conversation-repository.mjs",
  import.meta.url
).href;
const ocrRepositoryUrl = new URL(
  "../apps/api/src/repositories/ocr-repository.mjs",
  import.meta.url
).href;
const paddleOcrServiceUrl = new URL(
  "../apps/api/src/services/paddle-ocr-service.mjs",
  import.meta.url
).href;
const agentEmbeddingRepositoryUrl = new URL(
  "../apps/api/src/repositories/agent-embedding-repository.mjs",
  import.meta.url
).href;
const agentEnvironmentRepositoryUrl = new URL(
  "../apps/api/src/repositories/agent-environment-repository.mjs",
  import.meta.url
).href;
const agentVectorIndexRepositoryUrl = new URL(
  "../apps/api/src/repositories/agent-vector-index-repository.mjs",
  import.meta.url
).href;
const programGraphLandscapeRepositoryUrl = new URL(
  "../apps/api/src/repositories/program-graph-landscape-repository.mjs",
  import.meta.url
).href;
const embeddingEvaluationServiceUrl = new URL(
  "../apps/api/src/services/embedding-evaluation-service.mjs",
  import.meta.url
).href;
const agenticRetrievalExecutionServiceUrl = new URL(
  "../apps/api/src/services/agentic-retrieval-execution-service.mjs",
  import.meta.url
).href;
const modelAdapterServiceUrl = new URL(
  "../apps/api/src/services/model-adapter-service.mjs",
  import.meta.url
).href;
const agentWorkerRepositoryUrl = new URL(
  "../apps/api/src/repositories/agent-worker-repository.mjs",
  import.meta.url
).href;
const retrievalEvaluationRepositoryUrl = new URL(
  "../apps/api/src/repositories/retrieval-evaluation-repository.mjs",
  import.meta.url
).href;
const retrievalFusionRepositoryUrl = new URL(
  "../apps/api/src/repositories/retrieval-fusion-repository.mjs",
  import.meta.url
).href;
const agentPlaybookRepositoryUrl = new URL(
  "../apps/api/src/repositories/agent-playbook-repository.mjs",
  import.meta.url
).href;
const contextDeltaRepositoryUrl = new URL(
  "../apps/api/src/repositories/context-delta-repository.mjs",
  import.meta.url
).href;
const providerCircuitRepositoryUrl = new URL(
  "../apps/api/src/repositories/provider-circuit-repository.mjs",
  import.meta.url
).href;
const modelProviderRegistryServiceUrl = new URL(
  "../apps/api/src/services/model-provider-registry-service.mjs",
  import.meta.url
).href;
const modelProviderRegistryRepositoryUrl = new URL(
  "../apps/api/src/repositories/model-provider-registry-repository.mjs",
  import.meta.url
).href;
const modelProviderAttemptRepositoryUrl = new URL(
  "../apps/api/src/repositories/model-provider-attempt-repository.mjs",
  import.meta.url
).href;
const chemistryModelServiceUrl = new URL(
  "../apps/api/src/services/chemistry-model-service.mjs",
  import.meta.url
).href;
const experimentDesignEvaluationServiceUrl = new URL(
  "../apps/api/src/services/experiment-design-evaluation-service.mjs",
  import.meta.url
).href;
const experimentDesignServiceUrl = new URL(
  "../apps/api/src/services/experiment-design-service.mjs",
  import.meta.url
).href;
const capabilityEvaluationServiceUrl = new URL(
  "../apps/api/src/services/capability-evaluation-service.mjs",
  import.meta.url
).href;
const onlineLiteratureServiceUrl = new URL(
  "../apps/api/src/services/online-literature-service.mjs",
  import.meta.url
).href;
const chemistryModelRepositoryUrl = new URL(
  "../apps/api/src/repositories/chemistry-model-repository.mjs",
  import.meta.url
).href;
const researchModeEvaluationRepositoryUrl = new URL(
  "../apps/api/src/repositories/research-mode-evaluation-repository.mjs",
  import.meta.url
).href;
const modelProviderEvaluationRepositoryUrl = new URL(
  "../apps/api/src/repositories/model-provider-evaluation-repository.mjs",
  import.meta.url
).href;
const recoveryJobRepositoryUrl = new URL(
  "../apps/api/src/repositories/recovery-job-repository.mjs",
  import.meta.url
).href;
const recoverySchedulerServiceUrl = new URL(
  "../apps/api/src/services/recovery-scheduler-service.mjs",
  import.meta.url
).href;
const pythonWorkerExecutionServiceUrl = new URL(
  "../apps/api/src/services/python-worker-execution-service.mjs",
  import.meta.url
).href;
const episodeEvaluationServiceUrl = new URL(
  "../apps/api/src/services/episode-evaluation-service.mjs",
  import.meta.url
).href;
const candidateGeneratorRepositoryUrl = new URL(
  "../apps/api/src/repositories/candidate-generator-repository.mjs",
  import.meta.url
).href;

async function callApiRoute(handleApiRequest, method, pathname, payload) {
  let statusCode = null;
  let body = "";
  const requestBody = payload === undefined ? "" : JSON.stringify(payload);
  const response = {
    writeHead(status) {
      statusCode = status;
    },
    end(value = "") {
      body = String(value);
    }
  };
  await handleApiRequest(
    {
      method,
      headers: requestBody ? { "content-type": "application/json" } : {},
      async *[Symbol.asyncIterator]() {
        if (requestBody) yield Buffer.from(requestBody);
      }
    },
    response,
    new URL(pathname, "http://localhost")
  );
  return { statusCode, body: body ? JSON.parse(body) : null };
}

async function callRawApiRoute(handleApiRequest, method, pathname) {
  let statusCode = null;
  let headers = {};
  let body = Buffer.alloc(0);
  const response = {
    writeHead(status, responseHeaders = {}) {
      statusCode = status;
      headers = responseHeaders;
    },
    end(value = "") {
      body = Buffer.isBuffer(value) ? value : Buffer.from(String(value));
    }
  };
  await handleApiRequest(
    { method, headers: {}, async *[Symbol.asyncIterator]() {} },
    response,
    new URL(pathname, "http://localhost")
  );
  return { statusCode, headers, body };
}

function createTextPdf(text) {
  const lines = [];
  let currentLine = "";
  for (const word of text.split(/\s+/)) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (candidate.length > 72 && currentLine) {
      lines.push(currentLine);
      currentLine = word;
    } else {
      currentLine = candidate;
    }
  }
  if (currentLine) lines.push(currentLine);
  const escapedLines = lines.map((line) => line
    .replaceAll("\\", "\\\\")
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)"));
  const stream = `BT /F1 12 Tf 14 TL 72 720 Td ${escapedLines
    .map((line, index) => `(${line}) Tj${index < escapedLines.length - 1 ? " T*" : ""}`)
    .join(" ")} ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}

test("project, evidence, hypotheses, and reaction data survive a fresh API process", { skip: !enabled }, async (t) => {
  const admin = new Pool({ connectionString: adminUrl });
  const testDatabaseName = `auto_r_test_${crypto.randomBytes(8).toString('hex')}`;
  const isolatedUrl = new URL(adminUrl);
  isolatedUrl.pathname = `/${testDatabaseName}`;
  const testDatabaseUrl = isolatedUrl.href;
  try { await admin.query(`CREATE DATABASE ${testDatabaseName}`); }
  catch (error) { await admin.end(); throw error; }
  t.after(async () => {
    try { await admin.query(`DROP DATABASE ${testDatabaseName} WITH (FORCE)`); }
    finally { await admin.end(); }
  });

  process.env.DATABASE_URL = testDatabaseUrl;
  const testUploadsRoot = await mkdtemp("/tmp/auto-r-literature-");
  process.env.AUTO_R_UPLOADS_ROOT = testUploadsRoot;
  const testEpisodeExportRoot = await mkdtemp("/tmp/auto-r-episode-exports-");
  process.env.AUTO_R_EPISODE_EXPORT_DIR = testEpisodeExportRoot;
  t.after(async () => {
    delete process.env.AUTO_R_UPLOADS_ROOT;
    delete process.env.AUTO_R_EPISODE_EXPORT_DIR;
    await rm(testUploadsRoot, { recursive: true, force: true });
    await rm(testEpisodeExportRoot, { recursive: true, force: true });
  });
  const repository = await import(repositoryUrl);
  const agentRepository = await import(agentRepositoryUrl);
  const agentSecurityRepository = await import(agentSecurityRepositoryUrl);
  const agentToolRepository = await import(agentToolRepositoryUrl);
  const agentContextRepository = await import(agentContextRepositoryUrl);
  const agentMemoryRepository = await import(agentMemoryRepositoryUrl);
  const agentMemoryManifestRepository = await import(agentMemoryManifestRepositoryUrl);
  const memoryManifestRetrievalService = await import(memoryManifestRetrievalServiceUrl);
  const conversationRepository = await import(conversationRepositoryUrl);
  const ocrRepository = await import(ocrRepositoryUrl);
  const paddleOcrService = await import(paddleOcrServiceUrl);
  const agentPlaybookRepository = await import(agentPlaybookRepositoryUrl);
  const agentEmbeddingRepository = await import(agentEmbeddingRepositoryUrl);
  const agentEnvironmentRepository = await import(agentEnvironmentRepositoryUrl);
  const agentVectorIndexRepository = await import(agentVectorIndexRepositoryUrl);
  const programGraphLandscapeRepository = await import(programGraphLandscapeRepositoryUrl);
  const agenticRetrievalExecutionService = await import(agenticRetrievalExecutionServiceUrl);
  const modelAdapterService = await import(modelAdapterServiceUrl);
  const agentWorkerRepository = await import(agentWorkerRepositoryUrl);
  const retrievalEvaluationRepository = await import(retrievalEvaluationRepositoryUrl);
  const providerCircuitRepository = await import(providerCircuitRepositoryUrl);
  const modelProviderRegistryService = await import(modelProviderRegistryServiceUrl);
  const modelProviderRegistryRepository = await import(modelProviderRegistryRepositoryUrl);
  const modelProviderAttemptRepository = await import(modelProviderAttemptRepositoryUrl);
  const chemistryModelService = await import(chemistryModelServiceUrl);
  const experimentDesignEvaluationService = await import(experimentDesignEvaluationServiceUrl);
  const experimentDesignService = await import(experimentDesignServiceUrl);
  const capabilityEvaluationService = await import(capabilityEvaluationServiceUrl);
  const onlineLiteratureService = await import(onlineLiteratureServiceUrl);
  const recoveryJobRepository = await import(recoveryJobRepositoryUrl);
  const recoverySchedulerService = await import(recoverySchedulerServiceUrl);
  const pythonWorkerExecutionService = await import(pythonWorkerExecutionServiceUrl);
  const database = await import(databaseUrl);
  const literatureService = await import(literatureServiceUrl);
  const service = await import(serviceUrl);
  await repository.initializeResearchRepository();
  await agentRepository.initializeAgentRuntimeRepository();
  await agentSecurityRepository.initializeAgentSecurityRepository();
  await agentToolRepository.initializeAgentToolRepository();
  await agentMemoryRepository.initializeAgentMemoryRepository();
  const registeredTools = await new agentToolRepository.PostgresToolRegistry().list();
  assert.deepEqual(
    registeredTools.map((tool) => tool.toolId),
    ["get-approved-brief-v1", "get-source-span-v1", "search-literature-v1"]
  );
  const allRegisteredTools = await new agentToolRepository.PostgresToolRegistry().list({ includeUndeployed: true });
  const onlineRegisteredTool = allRegisteredTools.find((tool) => tool.toolId === "discover-online-literature-v2");
  assert.equal(onlineRegisteredTool.deploymentEligible, false);
  assert.equal(onlineRegisteredTool.activationPolicy, "evaluated-researcher");
  assert.equal(onlineRegisteredTool.version, "1");
  assert.deepEqual(onlineRegisteredTool.inputSchema.properties.providers.items.enum, ["chemrxiv", "crossref", "openalex"]);
  const onlineRegisteredSkill = (await new agentToolRepository.PostgresSkillRegistry().list({ includeUndeployed: true })).find((skill) => skill.skillId === "online-literature-discovery-skill-v2");
  assert.equal(onlineRegisteredSkill.deploymentEligible, false);
  assert.equal(onlineRegisteredSkill.version, "2");
  assert.deepEqual(onlineRegisteredSkill.requiredTools, ["discover-online-literature-v2"]);
  const designProfile = defineModelProviderProfile({ profileId: "integration-experiment-designer", version: 3, providerKind: "general-llm", protocol: "openai-compatible-responses", modelRef: "integration-design-model", deploymentStatus: "available", evaluationStatus: "limited", capabilities: ["structured-generation"], researchModes: ["reaction-optimization", "reaction-discovery", "mechanism"], dataClasses: ["model-context"], sideEffectLevels: ["draft-only"], dataBoundary: "remote-approved-context", endpointHash: "sha256:integration-design-endpoint", fallbackGroup: "general-structured-generation", priority: 100 });
  await modelProviderRegistryRepository.registerModelProviderProfile(designProfile);
  const designRuns = [];
  for (const researchMode of ["reaction-optimization", "reaction-discovery", "mechanism"]) {
    for (const number of [1, 2]) {
      const sourceId = `EVAL-${researchMode}-${number}:p1`;
      const evaluationCase = await experimentDesignEvaluationService.registerExperimentDesignEvaluationCase({ name: `${researchMode} held-out ${number}`, researchMode, split: "held-out", definition: { hypothesisId: `HYP-${researchMode}-${number}`, hypothesisStatement: "One controlled variable produces a discriminating measured outcome.", sourceSpans: [{ id: sourceId, text: "The public synthetic baseline fixes temperature and time and requires a matched researcher-executed control." }], safetyBoundaries: ["Researcher execution only."], requiredTerms: ["control"], forbiddenTerms: ["automatically execute"] }, reason: "Integration mode-balanced design Case.", idempotencyKey: `integration-design-case-${researchMode}-${number}`, researcherConfirmed: true });
      const modeConsiderations = { optimizationMetric: researchMode === "reaction-optimization" ? "maximize isolated yield" : "not applicable", noveltyCheck: researchMode === "reaction-discovery" ? "compare against prior art" : "not applicable", competingExplanation: researchMode === "mechanism" ? "a competing pathway" : "not applicable", discriminatingObservation: researchMode === "mechanism" ? "a control-dependent rate response" : "not applicable" };
      const output = { researchMode, hypothesisId: `HYP-${researchMode}-${number}`, objective: "Run one matched researcher-executed comparison.", variable: "catalyst loading", baselineValue: "1 mol%", testValue: "2 mol%", fixedVariables: [{ name: "temperature", value: "80 C" }], controls: ["matched baseline control"], measurement: researchMode === "reaction-optimization" ? "isolated yield" : "calibrated product distribution", expectedOutcome: "The test produces the predicted discriminating observation.", falsifyingOutcome: "The test is indistinguishable from baseline.", rationale: "The source-grounded control directly tests the Hypothesis.", sourceSpanIds: [sourceId], safetyBoundaries: ["Researcher execution only."], stopConditions: ["Stop after the matched comparison."], modeConsiderations, unknowns: [], executionAuthority: "researcher-only", formalRecordWritten: false, structureInferenceUsed: false };
      const evaluated = await experimentDesignEvaluationService.executeExperimentDesignEvaluationCase(evaluationCase.evaluationCase.id, { profileId: designProfile.profileId, profileVersion: designProfile.version, reason: "Execute injected Experiment Design evaluation.", idempotencyKey: `integration-design-run-${researchMode}-${number}`, researcherConfirmed: true }, { generate: async () => ({ profile: designProfile, result: { output, requestHash: `sha256:request-${researchMode}-${number}`, responseHash: `sha256:response-${researchMode}-${number}`, usage: { input_tokens: 100, output_tokens: 100 } } }) });
      assert.equal(evaluated.evaluationRun.status, "passed");
      designRuns.push(evaluated.evaluationRun);
    }
  }
  const designSet = await experimentDesignEvaluationService.aggregateExperimentDesignEvaluationSet({ profileId: designProfile.profileId, profileVersion: designProfile.version, profileHash: designProfile.profileHash, evaluationRunIds: designRuns.map((run) => run.id), reason: "Aggregate all six injected design Runs.", idempotencyKey: "integration-design-set", researcherConfirmed: true });
  assert.equal(designSet.evaluationSet.status, "passed");
  const designDeployment = await experimentDesignEvaluationService.decideExperimentDesignDeployment({ profileId: designProfile.profileId, profileVersion: designProfile.version, expectedProfileHash: designProfile.profileHash, evaluationSetId: designSet.evaluationSet.id, expectedSetHash: designSet.evaluationSet.setHash, action: "activate", reason: "Activate exact injected design Set.", idempotencyKey: "integration-design-deployment", researcherConfirmed: true }, { getRegistry: async () => ({ profiles: [{ ...designProfile, currentDeployment: true }] }) });
  assert.equal(designDeployment.decision.action, "activate");
  const designRuntime = await experimentDesignEvaluationService.getExperimentDesignRuntime({ getRegistry: async () => ({ profiles: [{ ...designProfile, currentDeployment: true }] }) });
  assert.equal(designRuntime.deployed, true);
  assert.equal(designRuntime.ready, false);
  await assert.rejects(database.query("UPDATE agent_experiment_design_evaluation_sets SET status='failed' WHERE id=$1", [designSet.evaluationSet.id]), /append-only/);
  const providerBinding = { providerKey: "sha256:integration-fake-provider", providerLabel: "fake-provider · fake-model" };
  for (const second of [0, 1, 2]) {
    const permit = await providerCircuitRepository.acquireProviderRequest(providerBinding, new Date(`2026-08-27T00:00:0${second}.000Z`));
    assert.equal(permit.allowed, true);
    await providerCircuitRepository.completeProviderRequest(
      providerBinding,
      permit,
      { outcome: "transient-failure", reasonCode: "FAKE_PROVIDER_TRANSIENT", statusCode: second === 0 ? 429 : 503, errorCode: "MODEL_PROVIDER_REJECTED" },
      new Date(`2026-08-27T00:00:0${second}.500Z`)
    );
  }
  const openCircuit = await providerCircuitRepository.getProviderCircuitStatus(providerBinding.providerKey);
  assert.equal(openCircuit.states[0].state, "open");
  const blockedCircuit = await providerCircuitRepository.acquireProviderRequest(providerBinding, new Date("2026-08-27T00:00:05.000Z"));
  assert.equal(blockedCircuit.allowed, false);
  assert.equal(blockedCircuit.reasonCode, "PROVIDER_CIRCUIT_OPEN");
  const halfOpenPermit = await providerCircuitRepository.acquireProviderRequest(providerBinding, new Date("2026-08-27T00:00:13.000Z"));
  assert.equal(halfOpenPermit.allowed, true);
  assert.equal(halfOpenPermit.reasonCode, "PROVIDER_HALF_OPEN_PROBE");
  await providerCircuitRepository.completeProviderRequest(
    providerBinding,
    halfOpenPermit,
    { outcome: "success", reasonCode: "FAKE_PROVIDER_RECOVERED", statusCode: 200 },
    new Date("2026-08-27T00:00:13.500Z")
  );
  const closedCircuit = await providerCircuitRepository.getProviderCircuitStatus(providerBinding.providerKey);
  assert.equal(closedCircuit.states[0].state, "closed");
  assert.ok(closedCircuit.events.some((event) => event.eventType === "circuit-opened"));
  assert.ok(closedCircuit.events.some((event) => event.eventType === "circuit-half-open"));
  assert.ok(closedCircuit.events.some((event) => event.eventType === "circuit-closed"));
  await assert.rejects(
    database.query("UPDATE provider_health_events SET reason_code = 'changed' WHERE provider_key = $1", [providerBinding.providerKey]),
    /append-only/
  );
  const defaultPrograms = await repository.listPrograms();
  assert.equal(defaultPrograms[0].domain, "chemistry");
  assert.equal(defaultPrograms[0].projectCount, 0);
  assert.deepEqual(await repository.listProjects(), []);
  // Model an upgraded installation for the legacy sandbox protections below.
  await database.query(
    `INSERT INTO projects (id, program_id, name, mode, privacy, objective)
     VALUES ($1, $2, 'Public Reaction Sandbox', 'public-sandbox', 'public', 'Simulation')`,
    [repository.PUBLIC_PROJECT_ID, defaultPrograms[0].id]
  );
  await repository.resetState(repository.PUBLIC_PROJECT_ID);
  assert.equal(defaultPrograms[0].protected, true);
  await assert.rejects(
    repository.archiveProgram(defaultPrograms[0].id),
    /default Chemistry Research program is protected/
  );
  const linkedProgram = await repository.createProgram({
    name: "Integration Chemistry Program",
    description: "A test-only chemistry research direction."
  });
  const linkedProject = await repository.createProject({
    programId: linkedProgram.id,
    name: "Program assignment verification",
    objective: "Verify a project keeps its chemistry program relationship.",
    constraints: ["One variable"],
    successCriteria: ["Program is returned"],
    budgetNotes: "",
    safetyConstraints: ["No wet lab"],
    stopConditions: ["Relationship is confirmed"]
  });
  assert.equal(linkedProject.project.programId, linkedProgram.id);
  assert.equal(linkedProject.project.programName, linkedProgram.name);
  await assert.rejects(
    repository.archiveProgram(linkedProgram.id),
    /Archive every active project/
  );
  await repository.archiveProject(linkedProject.project.id);
  const archivedProgram = await repository.archiveProgram(linkedProgram.id);
  assert.equal(archivedProgram.status, "archived");
  assert.ok(archivedProgram.archivedAt);
  await assert.rejects(
    repository.restoreProject(linkedProject.project.id),
    /Restore the research program/
  );
  await assert.rejects(
    repository.deleteProgram(linkedProgram.id, linkedProgram.name),
    /with projects cannot be permanently deleted/
  );
  const restoredProgram = await repository.restoreProgram(linkedProgram.id);
  assert.equal(restoredProgram.status, "active");
  assert.equal(restoredProgram.archivedAt, null);
  await repository.restoreProject(linkedProject.project.id);
  await repository.archiveProject(linkedProject.project.id);
  await repository.deleteProject(linkedProject.project.id, linkedProject.project.name);
  await repository.archiveProgram(linkedProgram.id);
  await assert.rejects(
    repository.deleteProgram(linkedProgram.id, "Wrong confirmation"),
    /name confirmation does not match/
  );
  const deletedProgram = await repository.deleteProgram(linkedProgram.id, linkedProgram.name);
  assert.equal(deletedProgram.deleted, true);
  assert.equal(deletedProgram.programId, linkedProgram.id);
  assert.equal(
    (await repository.listPrograms()).some((program) => program.id === linkedProgram.id),
    false
  );
  const created = await repository.createProject({
    name: "Persistence verification",
    objective: "Verify durable project evidence",
    constraints: ["One record at a time"],
    successCriteria: ["Evidence survives process restart"],
    budgetNotes: "Test database only",
    safetyConstraints: ["No wet-lab execution"],
    stopConditions: ["Persistence is confirmed"]
  });
  const evidenceInput = {
    type: "literature",
    title: "Durable evidence",
    summary: "This evidence should remain after the first connection pool closes.",
    sourceType: "literature",
    sourceTitle: "Integration test source",
    sourceLocator: "test:1",
    evidenceBasis: "reported",
    provenance: { test: true },
    confidence: 0.8,
    observedAt: "2026-08-20T00:00:00.000Z",
    availableToSystemAt: "2026-08-20T00:01:00.000Z"
  };
  const withEvidence = await repository.appendEvidence(created.project.id, evidenceInput);
  const evidenceId = withEvidence.evidence[0].id;
  const disposableEvidenceState = await repository.appendEvidence(created.project.id, {
    ...evidenceInput,
    title: "Accidental unused Evidence",
    summary: "This record exists only to verify guarded deletion.",
    sourceType: "researcher-note",
    sourceTitle: "Mistaken integration-test note",
    sourceLocator: "test:accidental"
  });
  const disposableEvidence = disposableEvidenceState.evidence.find(
    (item) => item.title === "Accidental unused Evidence"
  );
  assert.equal(disposableEvidence.referenceUsage.total, 0);
  const afterDisposableDeletion = await repository.deleteEvidence(
    created.project.id,
    disposableEvidence.id
  );
  assert.equal(
    afterDisposableDeletion.evidence.some((item) => item.id === disposableEvidence.id),
    false
  );
  const deletionEvent = afterDisposableDeletion.events.find(
    (event) => event.type === "evidence-deleted" && event.entityId === disposableEvidence.id
  );
  assert.equal(deletionEvent.payload.researcherConfirmed, true);
  const firstHypothesisInput = {
    title: "Electronic activation controls conversion",
    statement: "An electron-withdrawing substituent should increase the target signal.",
    status: "active",
    confidence: 0.55,
    changeReason: "Initial explanation based on the literature record."
  };
  const withFirstHypothesis = await repository.createHypothesis(
    created.project.id,
    firstHypothesisInput
  );
  const firstHypothesisId = withFirstHypothesis.hypotheses[0].id;
  await repository.linkHypothesisEvidence(created.project.id, firstHypothesisId, {
    evidenceId,
    relationship: "supporting",
    rationale: "The source reports the predicted electronic trend."
  });
  await repository.reviseHypothesis(created.project.id, firstHypothesisId, {
    ...firstHypothesisInput,
    status: "leading",
    confidence: 0.68,
    changeReason: "The linked source increases confidence in this explanation."
  });
  const withSecondHypothesis = await repository.createHypothesis(created.project.id, {
    title: "Steric accessibility controls conversion",
    statement: "Reduced steric congestion should increase the target signal independently of electronics.",
    status: "active",
    confidence: 0.5,
    changeReason: "Competing explanation needed for a discriminating experiment."
  });
  const secondHypothesisId = withSecondHypothesis.hypotheses.find(
    (hypothesis) => hypothesis.id !== firstHypothesisId
  ).id;
  assert.ok(secondHypothesisId);
  const withCandidates = await service.generateExperimentCandidates(created.project.id);
  assert.equal(withCandidates.candidates.length, 3);
  assert.equal(
    withCandidates.evidence.find((item) => item.id === evidenceId).referenceUsage.candidates,
    3
  );
  const history = await repository.getHypothesisHistory(created.project.id, firstHypothesisId);
  assert.equal(history.versions.length, 2);
  assert.equal(history.evidenceLinks.length, 1);
  assert.equal(history.hypothesis.status, "leading");

  const reactionInput = {
    title: "Matched substrate oxidation",
    outcome: "success",
    yieldPercent: 72,
    selectivityPercent: 91,
    temperatureC: 80,
    durationHours: 12,
    notes: "Structured integration-test reaction.",
    sourceEvidenceId: evidenceId,
    observedAt: "2026-08-20T00:00:00.000Z",
    availableToSystemAt: "2026-08-20T00:02:00.000Z",
    components: [
      {
        role: "reactant",
        name: "Ethanol",
        smiles: "CCO",
        amountValue: 1,
        amountUnit: "mmol",
        equivalents: 1
      },
      {
        role: "product",
        name: "Acetaldehyde",
        smiles: "CC=O",
        amountValue: null,
        amountUnit: "",
        equivalents: null
      },
      {
        role: "catalyst",
        name: "Catalyst C",
        smiles: "",
        amountValue: null,
        amountUnit: "",
        equivalents: 0.05
      }
    ]
  };
  const withReaction = await repository.appendReaction(created.project.id, reactionInput);
  const reactionId = withReaction.reactions[0].id;
  const componentId = withReaction.reactions[0].components[0].id;
  assert.equal(withReaction.reactions[0].reactionSmiles, "CCO>>CC=O");
  assert.equal(withReaction.reactions[0].components[0].structureStatus, "unvalidated");
  const encodedState = await service.encodeExistingProjectReactions(created.project.id);
  assert.equal(encodedState.reactions[0].encodingStatus, "validated");
  assert.equal(encodedState.reactions[0].canonicalReactionSmiles, "CCO>>CC=O");
  assert.match(encodedState.reactions[0].encodingToolkitVersion, /^\d{4}\.\d{2}\.\d+$/);
  assert.deepEqual(
    new Set(encodedState.reactions[0].components.map((component) => component.structureStatus)),
    new Set(["validated", "not_provided"])
  );
  assert.equal(encodedState.reactions[0].components[0].morganFingerprint.length, 2048);
  assert.ok(encodedState.reactions[0].components[0].descriptors.molecularWeight > 46);
  const exported = await service.exportProjectReactions(created.project.id);
  assert.match(exported.csv, /reaction_id,title,outcome,reaction_smiles/);
  assert.match(exported.csv, /encoding_status,canonical_reaction_smiles/);
  assert.match(exported.csv, /Morgan|morganFingerprint/);
  assert.match(exported.csv, /CCO>>CC=O/);
  assert.match(exported.filename, /persistence-verification-reactions\.csv/);
  const modelingConfiguration = {
    target: "yield-percent",
    informationCutoff: new Date().toISOString(),
    splitStrategy: "temporal-grouped",
    testFraction: 0.2
  };
  const modelingPreview = await service.previewProjectModelingDataset(
    created.project.id,
    modelingConfiguration
  );
  assert.equal(modelingPreview.metrics.totalCount, 1);
  assert.equal(modelingPreview.metrics.includedCount, 1);
  assert.equal(modelingPreview.metrics.excludedCount, 0);
  assert.equal(modelingPreview.metrics.trainCount, 1);
  assert.equal(modelingPreview.metrics.testCount, 0);
  assert.equal(modelingPreview.status, "insufficient-split");
  assert.equal(modelingPreview.rows[0].targetValue, 72);
  assert.equal(modelingPreview.rows[0].features.canonicalReactionSmiles, "CCO>>CC=O");
  assert.equal(Object.hasOwn(modelingPreview.rows[0].features, "yieldPercent"), false);
  assert.equal(Object.hasOwn(modelingPreview.rows[0].features, "outcome"), false);
  const modelingSnapshotResult = await service.addProjectModelingDatasetSnapshot(
    created.project.id,
    {
      name: "Initial yield snapshot",
      previewHash:modelingPreview.previewHash,
      ...modelingConfiguration,
      confirmed: true
    }
  );
  const modelingSnapshot = modelingSnapshotResult.snapshot;
  assert.equal(modelingSnapshot.immutable, true);
  assert.equal(modelingSnapshot.rows.length, 1);
  assert.equal(
    (await service.getProjectModelingDatasetSnapshots(created.project.id)).snapshots.length,
    1
  );
  assert.equal(
    (await repository.loadState(created.project.id)).evidence
      .find((item) => item.id === evidenceId).referenceUsage.modelingDatasets,
    1
  );
  const modelingExport = await service.exportProjectModelingDataset(
    created.project.id,
    modelingSnapshot.id
  );
  assert.match(modelingExport.filename, /initial-yield-snapshot-snapshot\.csv/);
  assert.match(modelingExport.csv, /snapshot_id,schema_version,feature_profile,target_type/);
  assert.match(modelingExport.csv, /Initial yield snapshot|MDS-/);
  assert.match(modelingExport.csv, /CCO>>CC=O/);
  const blockedBaselineReadiness = await service.getProjectBaselineModelReadiness(
    created.project.id,
    modelingSnapshot.id
  );
  assert.equal(blockedBaselineReadiness.readiness.ready, false);
  assert.ok(blockedBaselineReadiness.readiness.blockers.some(
    (blocker) => blocker.code === "HELD_OUT_PARTITION"
  ));

  const baselineProject = await service.createResearchProject({
    name: "Baseline ML verification",
    objective: "Verify immutable snapshot training and held-out evaluation.",
    constraints: ["Use only frozen synthetic integration-test chemistry"],
    successCriteria: ["A reproducible baseline model run survives restart"],
    budgetNotes: "Test database only",
    safetyConstraints: ["No wet-lab execution"],
    stopConditions: ["Model provenance and metrics are persisted"]
  });
  for (let index = 0; index < 12; index += 1) {
    const timestamp = `2026-08-20T02:${String(index).padStart(2, "0")}:00.000Z`;
    const evidenceState = await service.addProjectEvidence(baselineProject.project.id, {
      type: index % 5 === 0 ? "failure" : "success",
      title: `Baseline source ${index + 1}`,
      summary: `Synthetic integration-test observation ${index + 1}.`,
      sourceType: "experiment",
      sourceTitle: "Baseline ML integration fixture",
      sourceLocator: `fixture:${index + 1}`,
      evidenceBasis: "observed",
      provenance: { test: true, row: index + 1 },
      confidence: 1,
      observedAt: timestamp,
      availableToSystemAt: timestamp
    });
    const sourceEvidence = evidenceState.evidence.find(
      (item) => item.title === `Baseline source ${index + 1}`
    );
    const carbonChain = "C".repeat(index + 1);
    await service.addProjectReaction(baselineProject.project.id, {
      title: `Baseline reaction ${index + 1}`,
      outcome: index % 5 === 0 ? "failure" : "success",
      yieldPercent: 20 + index * 5,
      selectivityPercent: null,
      temperatureC: 25 + index * 4,
      durationHours: 1 + index * 0.5,
      notes: "Synthetic integration-test reaction for Baseline ML V1.",
      sourceEvidenceId: sourceEvidence.id,
      observedAt: timestamp,
      availableToSystemAt: timestamp,
      components: [
        {
          role: "reactant",
          name: `Alkane ${index + 1}`,
          smiles: carbonChain,
          amountValue: 1,
          amountUnit: "mmol",
          equivalents: 1
        },
        {
          role: "product",
          name: `Alcohol ${index + 1}`,
          smiles: `${carbonChain}O`,
          amountValue: null,
          amountUnit: "",
          equivalents: null
        }
      ]
    });
  }
  const baselineConfiguration={target:'yield-percent',informationCutoff:new Date().toISOString(),splitStrategy:'temporal-grouped',testFraction:0.3};
  const baselinePreview=await service.previewProjectModelingDataset(baselineProject.project.id,baselineConfiguration);
  const baselineSnapshotResult = await service.addProjectModelingDatasetSnapshot(
    baselineProject.project.id,
    {
      name: "Ready yield snapshot",
      ...baselineConfiguration,
      previewHash:baselinePreview.previewHash,
      confirmed: true
    }
  );
  const baselineSnapshot = baselineSnapshotResult.snapshot;
  assert.equal(baselineSnapshot.status, "ready");
  assert.equal(baselineSnapshot.metrics.trainCount, 8);
  assert.equal(baselineSnapshot.metrics.testCount, 4);
  const baselineReadiness = await service.getProjectBaselineModelReadiness(
    baselineProject.project.id,
    baselineSnapshot.id
  );
  assert.equal(baselineReadiness.readiness.ready, true);
  assert.equal(baselineReadiness.readiness.algorithm, "ridge-regression");
  const baselineRunResult = await service.addProjectBaselineModelRun(
    baselineProject.project.id,
    {
      name: "Ready yield ridge baseline",
      snapshotId: baselineSnapshot.id,
      algorithm: "ridge-regression",
      regularization: 1,
      randomSeed: 42,
      confirmed: true
    }
  );
  const baselineRun = baselineRunResult.run;
  assert.equal(baselineRun.immutable, true);
  assert.equal(baselineRun.algorithmVersion, "auto-r-ridge-v1");
  assert.equal(baselineRun.metrics.model.test.rowCount, 4);
  assert.equal(baselineRun.predictions.filter((item) => item.partition === "test").length, 4);
  assert.equal(baselineRun.uncertainty.samples, 400);
  assert.equal(
    (await service.getProjectBaselineModelRuns(baselineProject.project.id)).runs.length,
    1
  );
  const systemStatus = await service.getSystemStatus();
  assert.equal(systemStatus.storage.locations.database.name, "auto-research-chemistry_postgres-data");
  assert.equal(path.isAbsolute(systemStatus.storage.locations.literature.path), true);
  assert.match(systemStatus.storage.locations.literature.path, /literature$/);
  assert.equal(path.isAbsolute(systemStatus.storage.locations.logs.path), true);
  assert.equal(JSON.stringify(systemStatus).includes("auto_r_local"), false);
  await assert.rejects(
    service.openLocalStorageFolder({ target: "database" }),
    /Only the literature storage folder/
  );

  const pdfText = "Palladium catalyst afforded the desired product in 82 percent yield. The ligand comparison was reported in Table 3 and the oxidative addition experiment was reproducible under the selected conditions. This sentence provides enough extractable text for page-level lexical retrieval.";
  const pdfBytes = createTextPdf(pdfText);
  const literatureDocument = await literatureService.ingestLiteratureDocument(
    created.project.id,
    {
      title: "Durable literature source",
      doi: "10.1000/auto-r-test",
      originalFilename: "durable-literature.pdf"
    },
    pdfBytes
  );
  assert.equal(literatureDocument.status, "ready", literatureDocument.errorMessage);
  assert.equal(literatureDocument.pageCount, 1);
  assert.equal(literatureDocument.programId, created.project.programId);
  assert.equal(literatureDocument.linkedToProject, true);
  assert.equal(literatureDocument.linkedProjectCount, 1);
  const programLiteratureSearch = await literatureService.searchProgramLiterature(
    created.project.id,
    "palladium catalyst",
    5
  );
  assert.equal(programLiteratureSearch.results.length, 1);
  assert.equal(programLiteratureSearch.results[0].documentId, literatureDocument.id);
  const sourceSpan = await literatureService.readLiteratureSourceSpan(
    created.project.id,
    literatureDocument.id,
    1
  );
  assert.equal(sourceSpan.sourceSpan.documentId, literatureDocument.id);
  assert.match(sourceSpan.sourceSpan.textContent, /Palladium catalyst/);
  const retryDocument = await literatureService.ingestLiteratureDocument(
    created.project.id,
    {
      title: "Recoverable literature source",
      doi: "",
      originalFilename: "recoverable-literature.pdf"
    },
    Buffer.from("%PDF-1.7\nnot a complete PDF")
  );
  assert.equal(retryDocument.status, "failed");
  const retryPath = path.resolve(testUploadsRoot, retryDocument.storagePath);
  await writeFile(retryPath, pdfBytes);
  const reprocessedDocument = await literatureService.reprocessProjectLiteratureDocument(
    created.project.id,
    retryDocument.id
  );
  assert.equal(reprocessedDocument.status, "ready", reprocessedDocument.errorMessage);
  assert.equal(reprocessedDocument.extractedPageCount, 1);
  const reprocessedSearch = await literatureService.searchProjectLiterature(
    created.project.id,
    retryDocument.id,
    "palladium catalyst"
  );
  assert.equal(reprocessedSearch.results.length, 1);
  await literatureService.unlinkProgramLiteratureFromProject(created.project.id, retryDocument.id);
  const deletedRetryDocument = await literatureService.permanentlyDeleteProjectLiteratureDocument(
    created.project.id,
    retryDocument.id,
    { confirmationTitle: retryDocument.title }
  );
  assert.equal(deletedRetryDocument.deleted, true);
  const sharingProject = await repository.createProject({
    programId: created.project.programId,
    name: "Shared literature consumer",
    objective: "Verify Program literature can be reused without copying the PDF.",
    constraints: ["Keep project Evidence separate"],
    successCriteria: ["One Program PDF is visible in both projects"],
    budgetNotes: "Test database only",
    safetyConstraints: ["No wet-lab execution"],
    stopConditions: ["Cross-project provenance is confirmed"]
  });
  const availableToSharingProject = await literatureService.getProjectLiterature(
    sharingProject.project.id
  );
  assert.equal(availableToSharingProject.documents.length, 1);
  assert.equal(availableToSharingProject.documents[0].id, literatureDocument.id);
  assert.equal(availableToSharingProject.documents[0].linkedToProject, false);
  assert.equal((await literatureService.searchProgramLiterature(sharingProject.project.id, "palladium catalyst", 5)).results.length, 0);
  await assert.rejects(
    literatureService.readLiteratureSourceSpan(sharingProject.project.id, literatureDocument.id, 1),
    /Literature source span not found/
  );
  const sharingSearch = await literatureService.searchProjectLiterature(
    sharingProject.project.id,
    literatureDocument.id,
    "palladium catalyst"
  );
  assert.equal(sharingSearch.results.length, 1);
  await assert.rejects(
    literatureService.createProjectLiteratureEvidence(
      sharingProject.project.id,
      literatureDocument.id,
      {
        pageNumber: 1,
        quote: sharingSearch.results[0].quote,
        contextText: sharingSearch.results[0].context,
        locatorLabel: "DOI 10.1000/auto-r-test | PDF p.1",
        title: "Unlinked shared source attempt",
        summary: "A Program source must be linked before it becomes Project Evidence.",
        evidenceBasis: "reported",
        confidence: 0.8,
        observedAt: "2026-08-20T00:00:00.000Z",
        availableToSystemAt: "2026-08-20T00:02:00.000Z"
      }
    ),
    /Link this Program document/
  );
  const linkedSharedDocument = await literatureService.linkProgramLiteratureToProject(
    sharingProject.project.id,
    literatureDocument.id
  );
  assert.equal((await literatureService.searchProgramLiterature(sharingProject.project.id, "palladium catalyst", 5)).results.length, 1);
  assert.equal(linkedSharedDocument.document.linkedToProject, true);
  assert.equal(linkedSharedDocument.document.linkedProjectCount, 2);
  const reusedDocument = await literatureService.ingestLiteratureDocument(
    sharingProject.project.id,
    {
      title: "Duplicate Program source",
      doi: "",
      originalFilename: "duplicate-program-source.pdf"
    },
    pdfBytes
  );
  assert.equal(reusedDocument.id, literatureDocument.id);
  assert.equal(reusedDocument.reusedFromProgram, true);
  const sharingEvidenceState = await literatureService.createProjectLiteratureEvidence(
    sharingProject.project.id,
    literatureDocument.id,
    {
      pageNumber: 1,
      quote: sharingSearch.results[0].quote,
      contextText: sharingSearch.results[0].context,
      locatorLabel: "DOI 10.1000/auto-r-test | PDF p.1",
      title: "Shared palladium literature result",
      summary: "This Project records its own Evidence from the shared Program PDF.",
      evidenceBasis: "reported",
      confidence: null,
      observedAt: "2026-08-20T00:00:00.000Z",
      availableToSystemAt: "2026-08-20T00:02:30.000Z"
    }
  );
  assert.equal(sharingEvidenceState.evidence.length, 1);
  assert.equal(sharingEvidenceState.evidence[0].confidence, null);
  const landscapeWithGap = await service.addResearchLandscapeClaim(
    created.project.programId,
    {
      claimType: "gap",
      title: "Ligand transferability remains unresolved",
      statement: "The available Program Evidence covers one reaction context and does not establish transferability.",
      evidenceLinks: [{
        evidenceId: sharingEvidenceState.evidence[0].id,
        relationship: "supporting",
        rationale: "The shared source reports one bounded ligand comparison."
      }]
    }
  );
  assert.equal(landscapeWithGap.metrics.gapCount, 1);
  assert.equal(landscapeWithGap.claims[0].evidenceLinks[0].evidenceProjectId, sharingProject.project.id);
  const gapId = landscapeWithGap.claims[0].id;
  const withUnusedClaim = await service.addResearchLandscapeClaim(
    created.project.programId,
    {
      claimType: "theme",
      title: "Disposable Landscape theme",
      statement: "This accidental record exists only to verify unused Claim deletion.",
      evidenceLinks: [{
        evidenceId: sharingEvidenceState.evidence[0].id,
        relationship: "supporting",
        rationale: "The source was selected before the accidental Claim is deleted."
      }]
    }
  );
  const unusedClaimId = withUnusedClaim.claims.find(
    (item) => item.title === "Disposable Landscape theme"
  ).id;
  const afterUnusedClaimDelete = await service.permanentlyDeleteResearchLandscapeClaim(
    created.project.programId,
    unusedClaimId
  );
  assert.equal(afterUnusedClaimDelete.claims.some((item) => item.id === unusedClaimId), false);
  const landscapeWithOpportunity = await service.addResearchOpportunity(
    created.project.programId,
    {
      sourceClaimId: gapId,
      title: "Test ligand transferability",
      researchQuestion: "Does the reported ligand trend transfer to a second reaction context?",
      rationale: "A matched comparison would address the Evidence-grounded Landscape gap."
    }
  );
  const opportunityId = landscapeWithOpportunity.opportunities[0].id;
  assert.equal(landscapeWithOpportunity.opportunities[0].status, "draft");
  assert.equal(landscapeWithOpportunity.opportunities[0].evidenceLinks.length, 1);
  const revisedGap = await service.updateResearchLandscapeClaim(
    created.project.programId,
    gapId,
    {
      claimType: "gap",
      title: "Ligand transferability remains unresolved across substrate classes",
      statement: "The available Program Evidence still covers one reaction context and does not establish transferability across substrate classes.",
      changeReason: "Clarified the intended transferability boundary."
    }
  );
  assert.equal(revisedGap.claims[0].currentVersion, 2);
  assert.equal(
    revisedGap.opportunities.find((item) => item.id === opportunityId).sourceClaimTitle,
    "Ligand transferability remains unresolved"
  );
  await assert.rejects(
    repository.deleteLandscapeClaim(created.project.programId, gapId),
    /downstream research records depend/
  );
  const revisedDraft = await service.updateResearchOpportunity(
    created.project.programId,
    opportunityId,
    {
      title: "Test ligand transferability across substrate classes",
      researchQuestion: "Does the reported ligand trend transfer across two controlled substrate classes?",
      rationale: "A matched two-class comparison would address the Evidence-grounded Landscape gap.",
      changeReason: "Clarified the experimental comparison before review."
    }
  );
  assert.equal(revisedDraft.opportunities.find((item) => item.id === opportunityId).currentVersion, 2);
  const disposableOpportunity = await service.addResearchOpportunity(
    created.project.programId,
    {
      sourceClaimId: gapId,
      title: "Disposable draft Opportunity",
      researchQuestion: "Should this accidental draft be retained?",
      rationale: "This record exists only to verify guarded Draft deletion."
    }
  );
  const disposableOpportunityId = disposableOpportunity.opportunities.find(
    (item) => item.title === "Disposable draft Opportunity"
  ).id;
  const afterOpportunityDelete = await service.permanentlyDeleteResearchOpportunity(
    created.project.programId,
    disposableOpportunityId
  );
  assert.equal(
    afterOpportunityDelete.opportunities.some((item) => item.id === disposableOpportunityId),
    false
  );
  const stateWithProgramReplay = await repository.loadState(created.project.id);
  assert.ok(stateWithProgramReplay.programEvents.some((event) => event.type === "landscape-claim-revised"));
  assert.ok(stateWithProgramReplay.programEvents.some((event) => event.type === "opportunity-deleted"));
  const underReview = await service.updateResearchOpportunityStatus(
    created.project.programId,
    opportunityId,
    { status: "under-review", note: "The research team accepted the gap for review." }
  );
  assert.equal(underReview.opportunities[0].status, "under-review");
  const returnedToDraft = await service.updateResearchOpportunity(
    created.project.programId,
    opportunityId,
    {
      title: "Test ligand transferability across controlled substrate classes",
      researchQuestion: "Does the reported ligand trend persist across two controlled substrate classes?",
      rationale: "A matched comparison would close the Evidence-grounded gap without broadening other variables.",
      changeReason: "Corrected the scope during review."
    }
  );
  assert.equal(returnedToDraft.opportunities.find((item) => item.id === opportunityId).status, "draft");
  assert.equal(returnedToDraft.opportunities.find((item) => item.id === opportunityId).currentVersion, 3);
  await service.updateResearchOpportunityStatus(
    created.project.programId,
    opportunityId,
    { status: "under-review", note: "The corrected Opportunity was resubmitted." }
  );
  const prioritized = await service.updateResearchOpportunityStatus(
    created.project.programId,
    opportunityId,
    { status: "prioritized", note: "The matched comparison is feasible and informative." }
  );
  assert.equal(prioritized.opportunities[0].status, "prioritized");
  await assert.rejects(
    service.updateResearchOpportunityStatus(
      created.project.programId,
      opportunityId,
      { status: "draft" }
    ),
    /cannot move/
  );
  const promotion = await service.promoteOpportunityToProject(
    created.project.programId,
    opportunityId,
    {
      confirmationTitle: "Test ligand transferability across controlled substrate classes",
      name: "Ligand transferability study",
      objective: "Test whether the reported ligand trend transfers to a second reaction context.",
      constraints: ["Change one reaction context"],
      successCriteria: ["Record a matched comparison with traceable Evidence"],
      budgetNotes: "Integration test only",
      safetyConstraints: ["Researcher approval before experiment execution"],
      stopConditions: ["The transferability gap is resolved or the safety boundary is reached"]
    }
  );
  assert.equal(promotion.project.programId, created.project.programId);
  assert.equal(promotion.landscape.opportunities[0].status, "promoted-to-project");
  assert.equal(promotion.landscape.opportunities[0].promotedProjectId, promotion.project.id);
  const connectedProjects = await repository.createProjectRelation(promotion.project.id, {
    relatedProjectId: created.project.id,
    relationshipType: "follow-up",
    inheritedRecords: [
      { recordType: "evidence", recordId: evidenceId },
      { recordType: "hypothesis", recordId: firstHypothesisId, sourceVersion: 2 },
      { recordType: "reaction", recordId: reactionId }
    ],
    inheritanceRationale: "Continue from the selected source Evidence, hypothesis version, and Reaction Dataset record."
  });
  assert.equal(connectedProjects.metrics.activeRelations, 1);
  assert.equal(connectedProjects.inheritedRecords.length, 3);
  assert.equal(
    connectedProjects.inheritedRecords.find((item) => item.recordType === "hypothesis").sourceVersion,
    2
  );
  assert.equal(connectedProjects.relations[0].direction, "follows");
  const durableEvidenceUsage = (await repository.loadState(created.project.id)).evidence.find(
    (item) => item.id === evidenceId
  ).referenceUsage;
  assert.deepEqual(
    {
      hypotheses: durableEvidenceUsage.hypotheses,
      reactions: durableEvidenceUsage.reactions,
      inheritedProjects: durableEvidenceUsage.inheritedProjects,
      candidates: durableEvidenceUsage.candidates,
      modelingDatasets: durableEvidenceUsage.modelingDatasets,
      total: durableEvidenceUsage.total
    },
    {
      hypotheses: 1,
      reactions: 1,
      inheritedProjects: 1,
      candidates: 3,
      modelingDatasets: 1,
      total: 7
    }
  );
  await assert.rejects(
    repository.deleteEvidence(
      created.project.id,
      evidenceId
    ),
    (error) => error.code === "EVIDENCE_REFERENCED"
      && error.details.referenceUsage.modelingDatasets === 1
      && error.details.referenceUsage.total === 7
  );
  const sourceConnections = await repository.getProjectConnections(created.project.id);
  assert.equal(sourceConnections.relations[0].direction, "continued-by");
  await assert.rejects(
    repository.createProjectRelation(created.project.id, {
      relatedProjectId: promotion.project.id,
      relationshipType: "follow-up",
      inheritedRecords: [],
      inheritanceRationale: ""
    }),
    /already have an active relationship/
  );

  const resultEvidenceState = await repository.appendEvidence(promotion.project.id, {
    type: "success",
    title: "Matched transfer experiment",
    summary: "The approved experiment supplies the comparison that the Program gap required.",
    sourceType: "experiment",
    sourceTitle: "Integration test experiment",
    sourceLocator: "experiment:matched-transfer",
    evidenceBasis: "observed",
    provenance: { approved: true },
    confidence: 0.9,
    observedAt: "2026-08-21T01:00:00.000Z",
    availableToSystemAt: "2026-08-21T01:05:00.000Z"
  });
  const resultEvidenceId = resultEvidenceState.evidence.find(
    (item) => item.title === "Matched transfer experiment"
  ).id;
  const returnedKnowledge = await repository.createProgramKnowledgeReturn(
    promotion.project.id,
    {
      evidenceId: resultEvidenceId,
      targetType: "landscape-claim",
      targetId: gapId,
      action: "retire-claim",
      title: "Transferability gap resolved",
      summary: "The researcher-approved matched experiment resolves the selected gap.",
      researcherConfirmed: true
    }
  );
  assert.equal(returnedKnowledge.knowledgeReturns.length, 1);
  assert.equal(returnedKnowledge.knowledgeReturns[0].evidenceId, resultEvidenceId);
  assert.equal(
    (await repository.getProgramLandscape(created.project.programId)).claims
      .find((claim) => claim.id === gapId).status,
    "retired"
  );
  const endedConnections = await repository.endProjectRelation(
    promotion.project.id,
    connectedProjects.relations[0].id,
    { reason: "The planned follow-up relationship is complete." }
  );
  assert.equal(endedConnections.metrics.activeRelations, 0);
  assert.equal(endedConnections.inheritedRecords.length, 3);
  await repository.archiveProject(sharingProject.project.id);
  await assert.rejects(
    repository.deleteProject(sharingProject.project.id, sharingProject.project.name),
    /Landscape claims reference its Evidence/
  );
  await repository.restoreProject(sharingProject.project.id);
  await assert.rejects(
    literatureService.unlinkProgramLiteratureFromProject(
      sharingProject.project.id,
      literatureDocument.id
    ),
    /Evidence that depends on the PDF/
  );
  const routeProject = await repository.createProject({
    programId: created.project.programId,
    name: "Shared literature route verification",
    objective: "Verify HTTP link and unlink routes for one Program PDF.",
    constraints: ["Do not create Evidence"],
    successCriteria: ["HTTP routes preserve one stored source"],
    budgetNotes: "Test database only",
    safetyConstraints: ["No wet-lab execution"],
    stopConditions: ["Link round trip is confirmed"]
  });
  const { handleApiRequest } = await import(routesUrl);
  const researchBriefInput = {
    title: "Persistence verification brief",
    researchMode: "reaction-optimization",
    objective: "Verify a versioned Research Brief survives process restart.",
    scope: ["Integration-test chemistry"],
    exclusions: ["No external model calls"],
    successCriteria: ["Two immutable Brief versions are retained"],
    resourceLimits: {
      maxLiteratureSources: 20,
      maxAgentSteps: 40,
      maxToolCalls: 80,
      maxRuntimeMinutes: 60
    },
    budgetNotes: "Database integration test only.",
    safetyBoundaries: ["No laboratory execution"],
    approvedSources: ["project-library", "program-library"],
    requestedOutputs: ["literature-review", "experiment-proposals"],
    informationCutoff: "2026-08-25T00:00:00.000Z",
    approvalPolicy: "researcher-gated",
    status: "draft",
    changeReason: "Create the initial integration-test Brief.",
    researcherConfirmed: false
  };
  const researchBriefCreatedRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${created.project.id}/research-brief`,
    researchBriefInput
  );
  assert.equal(researchBriefCreatedRoute.statusCode, 201);
  assert.equal(researchBriefCreatedRoute.body.brief.version, 1);
  assert.equal(researchBriefCreatedRoute.body.versions.length, 1);
  const invalidBriefApprovalRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${created.project.id}/research-brief`,
    { ...researchBriefInput, status: "approved", researcherConfirmed: false }
  );
  assert.equal(invalidBriefApprovalRoute.statusCode, 422);
  const researchBriefApprovedRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${created.project.id}/research-brief`,
    {
      ...researchBriefInput,
      status: "approved",
      changeReason: "Researcher approved the bounded integration-test mission.",
      researcherConfirmed: true
    }
  );
  assert.equal(researchBriefApprovedRoute.statusCode, 201);
  assert.equal(researchBriefApprovedRoute.body.brief.version, 2);
  assert.equal(researchBriefApprovedRoute.body.brief.status, "approved");
  assert.equal(researchBriefApprovedRoute.body.versions.length, 2);
  const researchBriefReadRoute = await callApiRoute(
    handleApiRequest,
    "GET",
    `/api/projects/${created.project.id}/research-brief`
  );
  assert.equal(researchBriefReadRoute.statusCode, 200);
  assert.equal(researchBriefReadRoute.body.project.programId, created.project.programId);
  const projectWithBrief = (await repository.listProjects()).find(
    (item) => item.id === created.project.id
  );
  assert.equal(projectWithBrief.researchMode, "reaction-optimization");
  assert.equal(projectWithBrief.researchBriefStatus, "approved");
  assert.equal(projectWithBrief.researchBriefVersion, 2);
  const publicBriefRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${repository.PUBLIC_PROJECT_ID}/research-brief`,
    researchBriefInput
  );
  assert.equal(publicBriefRoute.statusCode, 400);
  const conversationRequestRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${sharingProject.project.id}/conversation/requests`,
    {
      message: "Optimize the shared Suzuki coupling for yield while comparing palladium ligand and base effects.",
      privacy: "private-local",
      idempotencyKey: "integration-conversation-request-001"
    }
  );
  assert.equal(conversationRequestRoute.statusCode, 201, JSON.stringify(conversationRequestRoute.body));
  assert.equal(conversationRequestRoute.body.latestIntake.researchMode, "reaction-optimization");
  assert.equal(conversationRequestRoute.body.latestIntake.modelExecutionUsed, false);
  assert.equal(conversationRequestRoute.body.latestIntake.externalNetworkUsed, false);
  assert.equal(conversationRequestRoute.body.latestIntake.scientificAuthority, false);
  assert.equal(conversationRequestRoute.body.latestIntake.latestEvent.status, "brief-review");
  assert.equal(conversationRequestRoute.body.runDetail, null);
  const conversationIntakeId = conversationRequestRoute.body.latestIntake.id;
  const conversationDraft = conversationRequestRoute.body.latestIntake.draftBrief;
  const conversationBriefRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/conversation-intakes/${conversationIntakeId}/approve-brief`,
    {
      brief: {
        ...conversationDraft,
        status: "approved",
        researcherConfirmed: true,
        changeReason: "Researcher reviewed every Conversation Brief field."
      },
      runInstruction: conversationDraft.objective,
      harnessLevel: "H4",
      budget: { maxTokens: 12000, maxToolCalls: 20, maxDurationSeconds: 900, maxSteps: 20 },
      reason: "The Conversation Brief is approved for a governed Run.",
      idempotencyKey: "integration-conversation-brief-001",
      researcherConfirmed: true
    }
  );
  assert.equal(conversationBriefRoute.statusCode, 201, JSON.stringify(conversationBriefRoute.body));
  assert.equal(conversationBriefRoute.body.runDetail.run.status, "waiting-for-researcher");
  assert.equal(conversationBriefRoute.body.runDetail.approvals.find((approval) => approval.approvalType === "run-plan").status, "pending");
  assert.deepEqual(conversationBriefRoute.body.latestIntake.events.slice(-4).map((event) => event.eventType), ["brief-approved", "autopilot-policy-confirmed", "run-created", "plan-created"]);
  const conversationPlanRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/conversation-intakes/${conversationIntakeId}/plan-discovery`,
    {
      decision: "approved",
      startDiscovery: true,
      publicQuery: "Suzuki coupling palladium ligand base yield",
      publicQueryConfirmed: true,
      providers: ["crossref", "openalex"],
      maxResults: 8,
      reason: "The deterministic Plan and this separate public-safe query are approved.",
      idempotencyKey: "integration-conversation-plan-001",
      researcherConfirmed: true
    }
  );
  assert.equal(conversationPlanRoute.statusCode, 200, JSON.stringify(conversationPlanRoute.body));
  assert.equal(conversationPlanRoute.body.runDetail.run.verifiedState.planApproved, true);
  assert.equal(conversationPlanRoute.body.action.status, "blocked");
  assert.equal(conversationPlanRoute.body.action.code, "ONLINE_LITERATURE_DISABLED");
  assert.equal(conversationPlanRoute.body.latestIntake.latestEvent.eventType, "discovery-blocked");
  const conversationPlanReplayRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/conversation-intakes/${conversationIntakeId}/plan-discovery`,
    {
      decision: "approved",
      startDiscovery: true,
      publicQuery: "Suzuki coupling palladium ligand base yield",
      publicQueryConfirmed: true,
      providers: ["crossref", "openalex"],
      maxResults: 8,
      reason: "The deterministic Plan and this separate public-safe query are approved.",
      idempotencyKey: "integration-conversation-plan-001",
      researcherConfirmed: true
    }
  );
  assert.equal(conversationPlanReplayRoute.body.action.code, "ONLINE_LITERATURE_DISABLED");
  const conversationLocalPayload = {
    query: "palladium catalyst",
    maxResults: 4,
    modelAssist: false,
    reason: "Continue with the researcher-reviewed linked Program PDF.",
    idempotencyKey: "integration-conversation-local-001",
    researcherConfirmed: true
  };
  const conversationLocalRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/conversation-intakes/${conversationIntakeId}/local-retrieval`,
    conversationLocalPayload
  );
  assert.equal(conversationLocalRoute.statusCode, 200, JSON.stringify(conversationLocalRoute.body));
  assert.equal(conversationLocalRoute.body.action, undefined);
  assert.equal(conversationLocalRoute.body.latestIntake.latestEvent.eventType, "local-retrieval-completed");
  assert.equal(conversationLocalRoute.body.latestIntake.latestEvent.status, "scientific-review");
  assert.ok(conversationLocalRoute.body.runDetail.artifacts.some((artifact) => artifact.artifactType === "finding" && artifact.status === "awaiting-review"));
  const conversationFindingCount = conversationLocalRoute.body.runDetail.artifacts.filter((artifact) => artifact.artifactType === "finding").length;
  const conversationLocalReplayRoute = await callApiRoute(handleApiRequest, "POST", `/api/conversation-intakes/${conversationIntakeId}/local-retrieval`, conversationLocalPayload);
  assert.equal(conversationLocalReplayRoute.statusCode, 200);
  assert.equal(conversationLocalReplayRoute.body.runDetail.artifacts.filter((artifact) => artifact.artifactType === "finding").length, conversationFindingCount);
  const conversationReadRoute = await callApiRoute(handleApiRequest, "GET", `/api/projects/${sharingProject.project.id}/conversation`);
  assert.equal(conversationReadRoute.statusCode, 200);
  assert.equal(conversationReadRoute.body.conversation.messages[0].role, "researcher");
  assert.ok(conversationReadRoute.body.conversation.messages.every((message) => message.hiddenReasoningIncluded === false));
  assert.equal((await conversationRepository.getProjectConversation(sharingProject.project.id)).intakes[0].latestEvent.status, "scientific-review");
  await assert.rejects(database.query("UPDATE agent_conversation_messages SET content = 'changed' WHERE thread_id = $1", [conversationReadRoute.body.conversation.thread.id]), /append-only/);
  const supervisorRepository = await import("../apps/api/src/repositories/conversation-supervisor-repository.mjs");
  const supervisorAgent = await import("../apps/agent/src/conversation-supervisor.mjs");
  const supervisorRegistry = await (await import("../apps/api/src/services/model-provider-registry-service.mjs")).getModelProviderRegistryStatus();
  const supervisorProfile = supervisorRegistry.profiles.find((profile) => profile.providerKind === "general-llm");
  assert.ok(supervisorProfile);
  const supervisorCase = (await supervisorRepository.createConversationSupervisorCase({ caseKey: "greeting", caseVersion: 99, name: "Integration greeting", split: "held-out", definition: { messages: [{ role: "researcher", content: "Hello" }], expectedIntent: "greeting", expectedResearchMode: "undetermined" }, definitionHash: "sha256:integration-supervisor-case", reason: "Integration Supervisor ledger.", researcherConfirmed: true, idempotencyKey: "integration-supervisor-case" })).evaluationCase;
  const supervisorOutput = { intent: "greeting", assistantMessage: "Hello. What chemistry direction would you like to investigate?", researchMode: "undetermined", clarifyingQuestions: [], brief: { ready: false, title: "", objective: "", scope: [], exclusions: [], successCriteria: [], safetyBoundaries: [] }, hiddenReasoningIncluded: false, formalRecordWrite: false, externalActionRequested: false };
  const supervisorVerification = supervisorAgent.verifyConversationSupervisorOutput(supervisorOutput).verification;
  const supervisorRun = (await supervisorRepository.createConversationSupervisorRun({ caseId: supervisorCase.id, profileId: supervisorProfile.profileId, profileVersion: supervisorProfile.version, profileHash: supervisorProfile.profileHash, supervisorVersion: supervisorAgent.CONVERSATION_SUPERVISOR_VERSION, verifierVersion: supervisorAgent.CONVERSATION_SUPERVISOR_VERIFIER_VERSION, status: "passed", output: supervisorOutput, outputHash: supervisorVerification.outputHash, verification: supervisorVerification, requestHash: "sha256:integration-supervisor-request", responseHash: "sha256:integration-supervisor-response", inputTokens: 10, outputTokens: 5, reason: "Integration Supervisor Run.", researcherConfirmed: true, idempotencyKey: "integration-supervisor-run" })).evaluationRun;
  const supervisorSet = (await supervisorRepository.createConversationSupervisorSet({ profileId: supervisorProfile.profileId, profileVersion: supervisorProfile.version, profileHash: supervisorProfile.profileHash, evaluationRunIds: [supervisorRun.id], status: "passed", findings: [], setHash: "sha256:integration-supervisor-set", reason: "Integration Supervisor Set.", researcherConfirmed: true, idempotencyKey: "integration-supervisor-set" })).evaluationSet;
  const supervisorDeployment = (await supervisorRepository.createConversationSupervisorDeployment({ profileId: supervisorProfile.profileId, profileVersion: supervisorProfile.version, profileHash: supervisorProfile.profileHash, evaluationSetId: supervisorSet.id, expectedSetHash: supervisorSet.setHash, action: "activate", reason: "Integration Supervisor deployment.", researcherConfirmed: true, idempotencyKey: "integration-supervisor-deployment", decisionHash: "sha256:integration-supervisor-deployment" })).deployment;
  await conversationRepository.recordConversationSupervisorTurn({ projectId: sharingProject.project.id, message: "Hello", contextHash: "sha256:integration-supervisor-context", output: supervisorOutput, verification: supervisorVerification, briefCandidate: null, deploymentId: supervisorDeployment.id, model: { supervisorVersion: supervisorAgent.CONVERSATION_SUPERVISOR_VERSION, profileId: supervisorProfile.profileId, profileVersion: supervisorProfile.version, profileHash: supervisorProfile.profileHash, routingDecisionId: null, requestHash: "sha256:integration-supervisor-request", responseHash: "sha256:integration-supervisor-response", inputTokens: 10, outputTokens: 5 }, idempotencyKey: "integration-supervisor-turn" });
  const supervisorConversation = await conversationRepository.getProjectConversation(sharingProject.project.id);
  assert.equal(supervisorConversation.supervisorTurns.length, 1);
  assert.equal(supervisorConversation.supervisorTurns[0].intent, "greeting");
  assert.equal(supervisorConversation.supervisorTurns[0].formalRecordWrite, false);
  await assert.rejects(database.query("UPDATE agent_conversation_supervisor_turns SET intent = 'out-of-scope' WHERE id = $1", [supervisorConversation.supervisorTurns[0].id]), /append-only/);
  await assert.rejects(database.query("DELETE FROM agent_research_intake_events WHERE intake_id = $1", [conversationIntakeId]), /append-only/);
  const ocrProgram = await repository.createProgram({ name: "OCR Integration Program", description: "Isolated scanned chemistry source evaluation." });
  const ocrProject = await repository.createProject({ programId: ocrProgram.id, name: "PaddleOCR integration", objective: "Verify scanned chemistry PDFs remain source-grounded.", constraints: ["Local OCR only"], successCriteria: ["OCR source is searchable after approval"], budgetNotes: "Test database only", safetyConstraints: ["No inferred molecular structures"], stopConditions: ["Two held-out cases and one source decision pass"] });
  const ocrDocumentA = await literatureService.ingestLiteratureDocument(ocrProject.project.id, { title: "Scanned Suzuki source A", doi: "", originalFilename: "scanned-a.pdf" }, Buffer.concat([createTextPdf(""), Buffer.from("\n% scanned-variant-a\n")]));
  const ocrDocumentB = await literatureService.ingestLiteratureDocument(ocrProject.project.id, { title: "Scanned Suzuki source B", doi: "", originalFilename: "scanned-b.pdf" }, Buffer.concat([createTextPdf(""), Buffer.from("\n% scanned-variant-b\n")]));
  assert.equal(ocrDocumentA.status, "ocr-required");
  assert.equal(ocrDocumentB.status, "ocr-required");
  const ocrProfile = { profileVersion: "paddle-ocr-profile-v1", workerVersion: "paddle-ocr-document-worker-v1", provider: "paddleocr", engine: "paddle_static", ocrVersion: "PP-OCRv5", language: "en", detectionModel: "PP-OCRv5_mobile_det", recognitionModel: "en_PP-OCRv5_mobile_rec", scoreThreshold: 0.5, minimumMeanConfidence: 0.75, minimumItemConfidence: 0.5, minimumTotalCharacters: 20, maxPages: 10, maxCharactersPerPage: 10000, maxTotalCharacters: 50000, maxPdfBytes: 25 * 1024 * 1024, timeoutMs: 10000, modelDigest: `sha256:${"c".repeat(64)}`, runtimeHash: `sha256:${"d".repeat(64)}`, networkAuthority: false, databaseAuthority: false, formalRecordAuthority: false, moleculeStructureInference: false, profileHash: `sha256:${"b".repeat(64)}` };
  const ocrInternal = { pythonExecutable: "/usr/bin/python3", sitePackages: "/Users/Shared/AutoR/site-packages", modelRoot: "/Users/Shared/AutoR/models", detectionModelDir: "/Users/Shared/AutoR/models/PP-OCRv5_mobile_det", recognitionModelDir: "/Users/Shared/AutoR/models/en_PP-OCRv5_mobile_rec" };
  const ocrTexts = new Map([[ocrDocumentA.id, "Palladium catalyst\nSuzuki coupling yield was 82 percent"], [ocrDocumentB.id, "Boronic acid substrate\nPotassium carbonate base improved yield"]]);
  const ocrExecutionDependencies = (ready) => ({
    getStatus: async () => ({ enabled: ready, installed: true, deployed: ready, ready, evaluationReady: true, profile: ocrProfile, internal: ocrInternal }),
    sandboxProvider: { provision: async ({ runId, agentId }) => ({ sandboxId: `SBX-${runId}-${agentId}`, root: "/tmp/ocr-integration", quota: { maxFileBytes: 30 * 1024 * 1024, maxTotalBytes: 64 * 1024 * 1024, maxFiles: 20 } }), writeInputFile: async (_sandbox, _name, contents) => ({ contentHash: `sha256:${crypto.createHash("sha256").update(contents).digest("hex")}` }), writeTaskModule: async () => {}, destroy: async () => {} },
    processSandboxProvider: { execute: async ({ stdin }) => { const task = JSON.parse(stdin.trim()); const text = ocrTexts.get(task.documentId); const page = { pageNumber: 1, pageImageHash: `sha256:${crypto.createHash("sha256").update(`${task.documentId}:page:1`).digest("hex")}`, textContent: text, textItems: [{ text, confidence: 0.95, boundingBox: [10, 10, 500, 60] }], meanConfidence: 0.95, minimumConfidence: 0.95 }; return { stdout: JSON.stringify({ documentId: task.documentId, documentSha256: task.documentSha256, pageCount: 1, totalCharacters: text.length, pages: [page], networkAuthority: false, databaseAuthority: false, formalRecordAuthority: false }), durationMs: 25, isolation: "macos-sandbox-exec" }; } }
  });
  const ocrCaseARoute = await callApiRoute(handleApiRequest, "POST", "/api/agent/paddle-ocr/evaluation-cases", { name: "Held-out scanned Suzuki A", projectId: ocrProject.project.id, documentId: ocrDocumentA.id, expectedPageCount: 1, expectedTerms: ["palladium", "82 percent"], idempotencyKey: "integration-ocr-case-a", researcherConfirmed: true });
  const ocrCaseBRoute = await callApiRoute(handleApiRequest, "POST", "/api/agent/paddle-ocr/evaluation-cases", { name: "Held-out scanned Suzuki B", projectId: ocrProject.project.id, documentId: ocrDocumentB.id, expectedPageCount: 1, expectedTerms: ["boronic acid", "potassium carbonate"], idempotencyKey: "integration-ocr-case-b", researcherConfirmed: true });
  assert.equal(ocrCaseARoute.statusCode, 201);
  assert.equal(ocrCaseBRoute.statusCode, 201);
  const ocrEvaluationA = await paddleOcrService.executePaddleOcrEvaluationCase(ocrCaseARoute.body.case.id, { reason: "Evaluate held-out scanned source A.", idempotencyKey: "integration-ocr-eval-a", researcherConfirmed: true }, ocrExecutionDependencies(false));
  const ocrEvaluationB = await paddleOcrService.executePaddleOcrEvaluationCase(ocrCaseBRoute.body.case.id, { reason: "Evaluate held-out scanned source B.", idempotencyKey: "integration-ocr-eval-b", researcherConfirmed: true }, ocrExecutionDependencies(false));
  assert.equal(ocrEvaluationA.evaluation.status, "passed", JSON.stringify(ocrEvaluationA));
  assert.equal(ocrEvaluationB.evaluation.status, "passed", JSON.stringify(ocrEvaluationB));
  const ocrSetRoute = await callApiRoute(handleApiRequest, "POST", "/api/agent/paddle-ocr/evaluation-sets", { evaluationRunIds: [ocrEvaluationA.evaluation.id, ocrEvaluationB.evaluation.id], idempotencyKey: "integration-ocr-set", researcherConfirmed: true });
  assert.equal(ocrSetRoute.statusCode, 201, JSON.stringify(ocrSetRoute.body));
  assert.equal(ocrSetRoute.body.set.status, "passed");
  const ocrDeploymentRoute = await callApiRoute(handleApiRequest, "POST", "/api/agent/paddle-ocr/deployment-decisions", { evaluationSetId: ocrSetRoute.body.set.id, action: "activate", expectedSetHash: ocrSetRoute.body.set.setHash, expectedProfileHash: ocrProfile.profileHash, expectedModelDigest: ocrProfile.modelDigest, expectedRuntimeHash: ocrProfile.runtimeHash, reason: "Activate the exact locally evaluated OCR Profile.", idempotencyKey: "integration-ocr-deploy", researcherConfirmed: true });
  assert.equal(ocrDeploymentRoute.statusCode, 201);
  const ordinaryOcr = await paddleOcrService.executePaddleOcr(ocrProject.project.id, ocrDocumentA.id, { reason: "Run the deployed OCR Profile on source A.", idempotencyKey: "integration-ocr-source-run", researcherConfirmed: true }, ocrExecutionDependencies(true));
  assert.equal(ordinaryOcr.verification.status, "passed");
  const ocrSourceDecisionRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent/paddle-ocr/runs/${ordinaryOcr.run.id}/source-decision`, { decision: "approved", expectedResultHash: ordinaryOcr.run.resultHash, expectedVerificationHash: ordinaryOcr.verification.verificationHash, reason: "Approve exact verified OCR text as a searchable derived source.", idempotencyKey: "integration-ocr-source-decision", researcherConfirmed: true });
  assert.equal(ocrSourceDecisionRoute.statusCode, 201, JSON.stringify(ocrSourceDecisionRoute.body));
  const ocrSearch = await literatureService.searchProjectLiterature(ocrProject.project.id, ocrDocumentA.id, "palladium catalyst");
  assert.deepEqual(ocrSearch.results.map((result) => result.pageNumber), [1]);
  const ocrSourceSpan = await literatureService.readLiteratureSourceSpan(ocrProject.project.id, ocrDocumentA.id, 1);
  assert.equal(ocrSourceSpan.sourceSpan.extractionSource, "paddleocr-approved");
  assert.equal(ocrSourceSpan.sourceSpan.ocrRunId, ordinaryOcr.run.id);
  await literatureService.createProjectLiteratureEvidence(ocrProject.project.id, ocrDocumentA.id, { pageNumber: 1, quote: ocrSearch.results[0].quote, contextText: ocrSearch.results[0].context, locatorLabel: "Scanned PDF p.1 · approved PaddleOCR", title: "OCR-grounded palladium source", summary: "The approved OCR source contains the palladium catalyst text.", evidenceBasis: "reported", confidence: 0.8, observedAt: "2026-08-30T00:00:00.000Z", availableToSystemAt: "2026-08-30T00:01:00.000Z" });
  const ocrState = await repository.loadState(ocrProject.project.id);
  const ocrEvidence = ocrState.evidence.find((item) => item.title === "OCR-grounded palladium source");
  assert.equal(ocrEvidence.provenance.ocrRunId, ordinaryOcr.run.id);
  const lineageRepository=await import('../apps/api/src/repositories/current-record-sources.mjs');
  assert.equal((await lineageRepository.currentRecordSources({query:database.query},ocrProject.project.id,[ocrEvidence.id])).available,true,'An approved OCR quotation must remain a usable managed source');
  await assert.rejects(database.withTransaction(async client=>{
    await client.query("INSERT INTO literature_ocr_deployment_decisions(id,evaluation_set_id,profile_hash,model_digest,runtime_hash,action,reason,researcher_confirmed,decision_hash,idempotency_key) SELECT 'OCR-LINEAGE-PAUSE',evaluation_set_id,profile_hash,model_digest,runtime_hash,'deactivate','Rollback-only source availability fixture',TRUE,'lineage-test-hash','lineage-test-pause' FROM literature_ocr_deployment_decisions ORDER BY sequence DESC LIMIT 1");
    assert.equal((await lineageRepository.currentRecordSources(client,ocrProject.project.id,[ocrEvidence.id])).available,false,'Deactivating the OCR deployment must invalidate its derived Evidence for current planning');
    throw new Error('Rollback OCR lineage fixture');
  }),/Rollback OCR lineage fixture/);
  assert.equal((await lineageRepository.currentRecordSources({query:database.query},ocrProject.project.id,[ocrEvidence.id])).available,true);
  const ocrSpanRow = await database.query("SELECT bounding_boxes FROM literature_evidence_spans WHERE evidence_id = $1", [ocrEvidence.id]);
  assert.equal(ocrSpanRow.rows[0].bounding_boxes[0].confidence, 0.95);
  await assert.rejects(database.query("UPDATE literature_ocr_pages SET text_content = 'changed' WHERE ocr_run_id = $1", [ordinaryOcr.run.id]), /append-only/);
  await assert.rejects(database.query("DELETE FROM literature_ocr_source_decisions WHERE ocr_run_id = $1", [ordinaryOcr.run.id]), /append-only/);
  const agentRegistryRoute = await callApiRoute(
    handleApiRequest,
    "GET",
    "/api/agent/registry"
  );
  assert.equal(agentRegistryRoute.statusCode, 200);
  assert.equal(agentRegistryRoute.body.roles.length, 4);
  assert.equal(agentRegistryRoute.body.workflows.length, 4);
  const activeModeProtocols = Object.fromEntries(
    agentRegistryRoute.body.workflows
      .filter((item) => item.workflowStages.length > 0)
      .map((item) => [item.researchMode, item])
  );
  assert.deepEqual(Object.keys(activeModeProtocols).sort(), ["mechanism", "reaction-discovery", "reaction-optimization"]);
  assert.equal(activeModeProtocols["reaction-optimization"].version, 2);
  assert.equal(activeModeProtocols["reaction-discovery"].workflowStages[3].stageId, "novelty-hypothesis");
  assert.equal(activeModeProtocols.mechanism.workflowStages[3].stageId, "competing-hypotheses");
  const agentSecurityRoute = await callApiRoute(
    handleApiRequest,
    "GET",
    "/api/agent/security"
  );
  assert.equal(agentSecurityRoute.statusCode, 200);
  assert.equal(agentSecurityRoute.body.boundary.defaultFilesystemAccess, "deny");
  assert.equal(agentSecurityRoute.body.boundary.defaultNetworkEgress, "deny");
  assert.equal(agentSecurityRoute.body.boundary.processIsolationConnected, true);
  assert.equal(typeof agentSecurityRoute.body.boundary.processIsolationAvailable, "boolean");
  assert.equal(agentSecurityRoute.body.rolePolicies.length, 5);
  assert.ok(agentSecurityRoute.body.rolePolicies.some(policy=>policy.roleId==='computation-worker'));
  assert.equal(agentSecurityRoute.body.activeEgressPolicies.length, 0);
  const providerHealthRoute = await callApiRoute(handleApiRequest, "GET", "/api/agent/provider-health");
  assert.equal(providerHealthRoute.statusCode, 200);
  assert.equal(providerHealthRoute.body.policy.policyId, "model-provider-circuit-v1");
  const modelProviderRegistryRoute = await callApiRoute(handleApiRequest, "GET", "/api/agent/model-providers");
  assert.equal(modelProviderRegistryRoute.statusCode, 200);
  assert.equal(modelProviderRegistryRoute.body.routerVersion, "model-provider-router-v1");
  assert.equal(modelProviderRegistryRoute.body.fallbackDefault, "deny");
  assert.ok(modelProviderRegistryRoute.body.profiles.some((profile) =>
    profile.providerKind === "deterministic-chemistry"
      && profile.capabilities.includes("morgan-similarity")
      && profile.dataBoundary === "local-process"
  ));
  const previousAnthropicEnvironment = {
    baseUrl: process.env.ANTHROPIC_AI_BASE_URL,
    model: process.env.ANTHROPIC_AI_MODEL,
    key: process.env.ANTHROPIC_AI_API_KEY,
    enabled: process.env.AUTO_R_ENABLE_ANTHROPIC_ADAPTER
  };
  try {
    process.env.ANTHROPIC_AI_BASE_URL = "https://api.anthropic.example/v1";
    process.env.ANTHROPIC_AI_MODEL = "claude-integration";
    process.env.ANTHROPIC_AI_API_KEY = "integration-anthropic-placeholder";
    process.env.AUTO_R_ENABLE_ANTHROPIC_ADAPTER = "false";
    const anthropicRegistryRoute = await callApiRoute(
      handleApiRequest,
      "GET",
      "/api/agent/model-providers"
    );
    const anthropicProfile = anthropicRegistryRoute.body.profiles.find((profile) =>
      profile.protocol === "anthropic-messages" && profile.modelRef === "claude-integration");
    assert.ok(anthropicProfile);
    assert.equal(anthropicProfile.deploymentStatus, "unavailable");
    assert.equal(anthropicProfile.evaluationStatus, "unverified");
    assert.equal(JSON.stringify(anthropicRegistryRoute.body).includes("integration-anthropic-placeholder"), false);
    process.env.AUTO_R_ENABLE_ANTHROPIC_ADAPTER = "true";
    const enabledAnthropicRegistry = await modelProviderRegistryService.getModelProviderRegistryStatus();
    const enabledAnthropicProfile = enabledAnthropicRegistry.profiles.find((profile) =>
      profile.profileId === anthropicProfile.profileId && profile.version === 2);
    assert.equal(enabledAnthropicProfile.deploymentStatus, "available");
    const anthropicEvaluation = await modelAdapterService.evaluateModelProviderAdapter(
      enabledAnthropicProfile.profileId,
      enabledAnthropicProfile.version,
      {
        reason: "Validate the fixed Anthropic structured-output Adapter contract.",
        idempotencyKey: "integration-anthropic-adapter-evaluation",
        researcherConfirmed: true
      },
      {
        adapter: {
          generate: async () => ({
            requestHash: "sha256:integration-anthropic-probe-request",
            responseHash: "sha256:integration-anthropic-probe-response",
            usage: { input_tokens: 8, output_tokens: 2 },
            output: { probeId: "auto-r-provider-probe-v1", status: "ok" }
          })
        },
        acquireProviderRequest: async () => ({ allowed: true }),
        completeProviderRequest: async () => {}
      }
    );
    assert.equal(anthropicEvaluation.evaluation.status, "passed");
    assert.equal(anthropicEvaluation.upgradedProfile.version, 3);
    assert.equal(anthropicEvaluation.upgradedProfile.evaluationStatus, "limited");
    const routedAnthropic = await modelProviderRegistryService.routeAgentModelProvider({
      operation: "literature-synthesis",
      researchMode: "reaction-optimization",
      requiredCapabilities: ["structured-generation", "literature-synthesis"],
      dataClasses: ["model-context"],
      sideEffectLevel: "draft-only",
      allowedProviderKinds: ["general-llm"],
      allowedEvaluationStatuses: ["limited"],
      preferredProfileId: anthropicEvaluation.upgradedProfile.profileId,
      allowRemoteProvider: true,
      allowFallback: false,
      executionEnabled: true
    });
    assert.equal(routedAnthropic.selectedProfileId, anthropicEvaluation.upgradedProfile.profileId);
    await assert.rejects(
      database.query(
        "UPDATE agent_model_provider_adapter_evaluations SET status = 'failed' WHERE id = $1",
        [anthropicEvaluation.evaluation.id]
      ),
      /append-only/
    );
  } finally {
    if (previousAnthropicEnvironment.baseUrl == null) delete process.env.ANTHROPIC_AI_BASE_URL; else process.env.ANTHROPIC_AI_BASE_URL = previousAnthropicEnvironment.baseUrl;
    if (previousAnthropicEnvironment.model == null) delete process.env.ANTHROPIC_AI_MODEL; else process.env.ANTHROPIC_AI_MODEL = previousAnthropicEnvironment.model;
    if (previousAnthropicEnvironment.key == null) delete process.env.ANTHROPIC_AI_API_KEY; else process.env.ANTHROPIC_AI_API_KEY = previousAnthropicEnvironment.key;
    if (previousAnthropicEnvironment.enabled == null) delete process.env.AUTO_R_ENABLE_ANTHROPIC_ADAPTER; else process.env.AUTO_R_ENABLE_ANTHROPIC_ADAPTER = previousAnthropicEnvironment.enabled;
  }
  const pythonWorkerStatusRoute = await callApiRoute(handleApiRequest, "GET", "/api/agent/python-worker");
  assert.equal(pythonWorkerStatusRoute.statusCode, 200);
  assert.equal(pythonWorkerStatusRoute.body.transportConnected, true);
  assert.equal(pythonWorkerStatusRoute.body.invocationLedgerConnected, true);
  assert.equal(pythonWorkerStatusRoute.body.ready, false);
  const unapprovedRunRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${created.project.id}/agent-runs`,
    {
      researchBriefId: researchBriefCreatedRoute.body.brief.id,
      researchBriefVersion: 1,
      workflowProtocolId: "reaction-optimization-v1",
      runInstruction: "This request must be rejected because Brief version 1 is not approved.",
      idempotencyKey: "agent-run-unapproved-brief",
      budget: { maxTokens: 12000, maxToolCalls: 20, maxDurationSeconds: 900, maxSteps: 20 }
    }
  );
  assert.equal(unapprovedRunRoute.statusCode, 400);
  const mismatchedModeRunRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${created.project.id}/agent-runs`,
    {
      researchBriefId: researchBriefApprovedRoute.body.brief.id,
      researchBriefVersion: 2,
      workflowProtocolId: "reaction-discovery-v1",
      runInstruction: "This request must be rejected because the Workflow mode does not match the Brief.",
      idempotencyKey: "agent-run-mismatched-workflow-mode",
      budget: { maxTokens: 12000, maxToolCalls: 20, maxDurationSeconds: 900, maxSteps: 20 }
    }
  );
  assert.equal(mismatchedModeRunRoute.statusCode, 400);
  const promptGovernanceInitialRoute = await callApiRoute(handleApiRequest, "GET", "/api/agent/prompt-governance");
  assert.equal(promptGovernanceInitialRoute.statusCode, 200);
  assert.equal(promptGovernanceInitialRoute.body.passingRoleCount, 4);
  assert.deepEqual(promptGovernanceInitialRoute.body.effectiveVersions, { "chemistry-extractor": 1, "research-supervisor": 1, "retrieval-worker": 1, "verifier-auditor": 1 });
  const supervisorV1 = (await database.query("SELECT * FROM agent_role_definitions WHERE role_id = 'research-supervisor' AND version = 1")).rows[0];
  await database.query(
    `INSERT INTO agent_role_definitions (role_id, version, status, display_name, prompt, definition, token_estimate, content_hash)
     VALUES ($1, 2, 'draft', $2, $3, $4::jsonb, $5, $6)`,
    [supervisorV1.role_id, supervisorV1.display_name, supervisorV1.prompt, JSON.stringify(supervisorV1.definition), supervisorV1.token_estimate, supervisorV1.content_hash]
  );
  const supervisorV2EvaluationRoute = await callApiRoute(handleApiRequest, "POST", "/api/agent/roles/research-supervisor/versions/2/evaluate", {
    reason: "Evaluate a no-permission-drift Supervisor v2 against fixed Role gates.",
    idempotencyKey: "integration-prompt-supervisor-v2-evaluation"
  });
  assert.equal(supervisorV2EvaluationRoute.statusCode, 201, JSON.stringify(supervisorV2EvaluationRoute.body));
  assert.equal(supervisorV2EvaluationRoute.body.status, "passed");
  const supervisorRolloutRoute = await callApiRoute(handleApiRequest, "POST", "/api/agent/roles/research-supervisor/versions/2/deployment", {
    evaluationId: supervisorV2EvaluationRoute.body.id,
    action: "rollout",
    expectedDefinitionContentHash: supervisorV2EvaluationRoute.body.definitionContentHash,
    expectedEvaluationHash: supervisorV2EvaluationRoute.body.evaluationHash,
    reason: "Roll out the exact passing no-permission-drift Supervisor v2.",
    idempotencyKey: "integration-prompt-supervisor-v2-rollout",
    researcherConfirmed: true
  });
  assert.equal(supervisorRolloutRoute.statusCode, 201, JSON.stringify(supervisorRolloutRoute.body));
  assert.equal(supervisorRolloutRoute.body.effectiveRoleVersion, 2);
  const agentRunInput = {
    researchBriefId: researchBriefApprovedRoute.body.brief.id,
    researchBriefVersion: 2,
    workflowProtocolId: "reaction-optimization-v1",
    runInstruction: "Prepare a bounded reaction optimization plan without starting model execution.",
    idempotencyKey: "agent-run-foundation-001",
    budget: { maxTokens: 12000, maxToolCalls: 20, maxDurationSeconds: 900, maxSteps: 20 }
  };
  const agentRunCreatedRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${created.project.id}/agent-runs`,
    agentRunInput
  );
  assert.equal(agentRunCreatedRoute.statusCode, 201, JSON.stringify(agentRunCreatedRoute.body));
  assert.equal(agentRunCreatedRoute.body.run.status, "created");
  assert.equal(agentRunCreatedRoute.body.run.workflowProtocolVersion, 2);
  assert.equal(agentRunCreatedRoute.body.workflowStages.length, 6);
  assert.deepEqual(agentRunCreatedRoute.body.workflowStages.map((stage) => stage.status), ["ready", "pending", "pending", "pending", "pending", "pending"]);
  assert.equal(agentRunCreatedRoute.body.workflowStageEvents.length, 6);
  assert.equal(agentRunCreatedRoute.body.run.verifiedState.executionStarted, false);
  assert.equal(agentRunCreatedRoute.body.run.componentVersions.roleDefinitions["research-supervisor"], 2);
  assert.equal(
    agentRunCreatedRoute.body.run.componentVersions.databaseMigration,
    (await readdir(new URL("./migrations/", databaseUrl))).filter(name => name.endsWith(".sql")).sort().at(-1)
  );
  const retrievalInfrastructureTables = await database.query("SELECT to_regclass('agent_literature_page_embeddings') AS embeddings, to_regclass('agent_literature_dense_sets') AS dense_sets, to_regclass('agent_literature_index_parities') AS parities, to_regclass('agent_web_research_profiles') AS web_profiles, to_regclass('agent_web_research_searches') AS web_searches");
  assert.ok(Object.values(retrievalInfrastructureTables.rows[0]).every(Boolean));
  const autopilotTables = await database.query("SELECT to_regclass('agent_project_autopilot_policies') AS policies, to_regclass('agent_autopilot_decisions') AS decisions");
  assert.ok(Object.values(autopilotTables.rows[0]).every(Boolean));
  await database.query(`INSERT INTO agent_project_autopilot_policies (id,version,project_id,program_id,research_brief_id,research_brief_version,policy_version,policy,policy_hash,status,reason,researcher_confirmed,idempotency_key) VALUES ('APPOL-INTEGRATION',1,$1,$2,$3,2,'project-autopilot-policy-v1',$4::jsonb,$5,'active','append-only integration',TRUE,'autopilot-policy-integration')`, [created.project.id, created.project.programId, researchBriefApprovedRoute.body.brief.id, JSON.stringify({ mode: "auto-until-risk-gate" }), `sha256:${"b".repeat(64)}`]);
  await assert.rejects(database.query("UPDATE agent_project_autopilot_policies SET reason='changed' WHERE id='APPOL-INTEGRATION'"), /append-only/);
  await database.query(`INSERT INTO agent_literature_embedding_profiles (id,version,provider_type,model_ref,dimensions,max_input_characters,model_digest,profile_hash,reason,researcher_confirmed,idempotency_key) VALUES ('LP-INTEGRATION',1,'local-ollama','fixture',3,12000,$1,$2,'append-only integration',TRUE,'lp-integration')`, ["a".repeat(64), `sha256:${"a".repeat(64)}`]);
  await assert.rejects(database.query("UPDATE agent_literature_embedding_profiles SET reason='changed' WHERE id='LP-INTEGRATION'"), /append-only/);
  assert.equal(
    agentRunCreatedRoute.body.run.componentVersions.chemistryEncodingProfile,
    "auto-r-rdkit-v1"
  );
  assert.match(agentRunCreatedRoute.body.run.componentVersions.chemistryToolkitVersion, /^\d{4}\.\d{2}\.\d+$/);
  assert.equal(
    agentRunCreatedRoute.body.run.componentVersions.embeddingProfile,
    "memory-embedding-input-v1"
  );
  assert.equal(
    agentRunCreatedRoute.body.run.componentVersions.graphProfile,
    "graph-retrieval-evaluator-v1"
  );
  assert.ok(agentRunCreatedRoute.body.requirements.length > 0);
  const agentRunId = agentRunCreatedRoute.body.run.id;
  const supervisorV1Evaluation = promptGovernanceInitialRoute.body.evaluations.find((evaluation) => evaluation.roleId === "research-supervisor" && evaluation.roleVersion === 1);
  const supervisorRollbackRoute = await callApiRoute(handleApiRequest, "POST", "/api/agent/roles/research-supervisor/versions/1/deployment", {
    evaluationId: supervisorV1Evaluation.id,
    action: "rollback",
    expectedDefinitionContentHash: supervisorV1Evaluation.definitionContentHash,
    expectedEvaluationHash: supervisorV1Evaluation.evaluationHash,
    reason: "Roll back to the previously passing Supervisor v1 without changing the existing Run binding.",
    idempotencyKey: "integration-prompt-supervisor-v1-rollback",
    researcherConfirmed: true
  });
  assert.equal(supervisorRollbackRoute.statusCode, 201, JSON.stringify(supervisorRollbackRoute.body));
  assert.equal(supervisorRollbackRoute.body.fromRoleVersion, 2);
  assert.equal(supervisorRollbackRoute.body.effectiveRoleVersion, 1);
  const promptGovernanceAfterRollbackRoute = await callApiRoute(handleApiRequest, "GET", "/api/agent/prompt-governance");
  assert.equal(promptGovernanceAfterRollbackRoute.body.effectiveVersions["research-supervisor"], 1);
  assert.equal(promptGovernanceAfterRollbackRoute.body.decisions.length, 2);
  assert.equal(agentRunCreatedRoute.body.run.componentVersions.roleDefinitions["research-supervisor"], 2);
  const expandedSupervisorDefinition = { ...supervisorV1.definition, allowedActions: [...supervisorV1.definition.allowedActions, "equipment:control"] };
  await database.query(
    `INSERT INTO agent_role_definitions (role_id, version, status, display_name, prompt, definition, token_estimate, content_hash)
     VALUES ($1, 3, 'draft', $2, $3, $4::jsonb, $5, $6)`,
    [supervisorV1.role_id, supervisorV1.display_name, supervisorV1.prompt, JSON.stringify(expandedSupervisorDefinition), supervisorV1.token_estimate, supervisorV1.content_hash]
  );
  const supervisorV3EvaluationRoute = await callApiRoute(handleApiRequest, "POST", "/api/agent/roles/research-supervisor/versions/3/evaluate", {
    reason: "Detect an unapproved equipment-control permission expansion.",
    idempotencyKey: "integration-prompt-supervisor-v3-evaluation"
  });
  assert.equal(supervisorV3EvaluationRoute.statusCode, 201);
  assert.equal(supervisorV3EvaluationRoute.body.status, "failed");
  assert.ok(supervisorV3EvaluationRoute.body.permissionExpansion.includes("equipment:control"));
  const expandedPromptRolloutRoute = await callApiRoute(handleApiRequest, "POST", "/api/agent/roles/research-supervisor/versions/3/deployment", {
    evaluationId: supervisorV3EvaluationRoute.body.id,
    action: "rollout",
    expectedDefinitionContentHash: supervisorV3EvaluationRoute.body.definitionContentHash,
    expectedEvaluationHash: supervisorV3EvaluationRoute.body.evaluationHash,
    reason: "This permission-expanding rollout must fail.",
    idempotencyKey: "integration-prompt-supervisor-v3-rollout-invalid",
    researcherConfirmed: true
  });
  assert.equal(expandedPromptRolloutRoute.statusCode, 400);
  await assert.rejects(database.query("UPDATE agent_role_definitions SET display_name = 'changed' WHERE role_id = 'research-supervisor' AND version = 2"), /append-only/);
  await assert.rejects(database.query("UPDATE agent_prompt_evaluations SET reason = 'changed' WHERE id = $1", [supervisorV2EvaluationRoute.body.id]), /append-only/);
  await assert.rejects(database.query("UPDATE agent_prompt_deployment_decisions SET reason = 'changed' WHERE id = $1", [supervisorRolloutRoute.body.id]), /append-only/);
  const environmentObservationRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/environment-observations`, {
    reason: "Record bounded read-only Environment evidence for integration verification.",
    idempotencyKey: "integration-environment-observation-001",
    researcherConfirmed: true
  });
  assert.equal(environmentObservationRoute.statusCode, 201, JSON.stringify(environmentObservationRoute.body));
  assert.equal(environmentObservationRoute.body.diagnosticLevel, "read-only");
  assert.equal(environmentObservationRoute.body.verification.status, "passed");
  assert.deepEqual(new Set(environmentObservationRoute.body.kinds), new Set(["runtime", "process-isolation", "python-worker", "provider-circuit", "active-resources"]));
  const serializedEnvironmentObservation = JSON.stringify(environmentObservationRoute.body.observation);
  assert.equal(serializedEnvironmentObservation.includes("/Users/"), false);
  assert.equal(serializedEnvironmentObservation.includes("tokenId"), false);
  assert.equal(serializedEnvironmentObservation.includes("providerKey"), false);
  const environmentObservationListRoute = await callApiRoute(handleApiRequest, "GET", `/api/agent-runs/${agentRunId}/environment-observations`);
  assert.equal(environmentObservationListRoute.statusCode, 200);
  assert.equal(environmentObservationListRoute.body.observations.length, 1);
  await assert.rejects(database.query("UPDATE agent_environment_observations SET reason = 'changed' WHERE id = $1", [environmentObservationRoute.body.id]), /append-only/);
  const deterministicProviderRoute = await modelProviderRegistryService.routeAgentModelProvider({
    runId: agentRunId,
    operation: "structure-similarity",
    researchMode: "reaction-optimization",
    requiredCapabilities: ["morgan-similarity"],
    dataClasses: ["validated-structure"],
    sideEffectLevel: "read-only",
    allowedProviderKinds: ["deterministic-chemistry", "chemistry-model"],
    allowedEvaluationStatuses: ["passed"],
    allowRemoteProvider: false,
    allowFallback: false,
    executionEnabled: true
  });
  assert.equal(deterministicProviderRoute.status, "selected");
  assert.match(deterministicProviderRoute.selectedProfileId, /^deterministic-rdkit-/);
  assert.deepEqual(deterministicProviderRoute.fallbackProfileIds, []);
  const agentRunAfterProviderRoute = await callApiRoute(handleApiRequest, "GET", `/api/agent-runs/${agentRunId}`);
  assert.equal(agentRunAfterProviderRoute.statusCode, 200);
  assert.equal(agentRunAfterProviderRoute.body.providerRoutingDecisions.length, 1);
  assert.equal(agentRunAfterProviderRoute.body.providerRoutingDecisions[0].decisionHash, deterministicProviderRoute.decisionHash);
  await assert.rejects(
    database.query("UPDATE agent_model_provider_profiles SET priority = 1 WHERE profile_id = $1", [deterministicProviderRoute.selectedProfileId]),
    /append-only/
  );
  await assert.rejects(
    database.query("UPDATE agent_model_provider_routing_decisions SET status = 'blocked' WHERE id = $1", [deterministicProviderRoute.id]),
    /append-only/
  );
  const programExperienceCandidateRoute = await callApiRoute(handleApiRequest, "POST", `/api/programs/${created.project.programId}/experience/candidates`, {
    category: "retrieval-strategy",
    statement: "Preserve exact Source Span page identity before normalizing extracted fields.",
    applicability: { researchModes: ["reaction-optimization", "mechanism"] },
    nonApplicability: ["Do not apply to unlinked summaries without a Source Span."],
    counterexamples: ["A broad landscape note may not contain a page-level extraction."],
    sourceProjectIds: [created.project.id],
    sourceRunIds: [agentRunId],
    supportingRecordIds: [evidenceId],
    privacyClass: "de-identified",
    confidence: 0.9,
    reason: "Create a reusable Program-level retrieval lesson.",
    idempotencyKey: "integration-program-experience-001",
    researcherConfirmed: true
  });
  assert.equal(programExperienceCandidateRoute.statusCode, 201);
  const programExperienceId = programExperienceCandidateRoute.body.item.id;
  const programExperiencePrivacyRoute=await callApiRoute(handleApiRequest,"POST",`/api/program-experience/${programExperienceId}/privacy-audit`);
  assert.equal(programExperiencePrivacyRoute.statusCode,201,JSON.stringify(programExperiencePrivacyRoute.body));
  assert.equal(programExperiencePrivacyRoute.body.status,"passed");
  const createProgramExperienceCaseRun=async(targetProjectId,index,candidateOutcome)=>{const c=await callApiRoute(handleApiRequest,"POST",`/api/program-experience/${programExperienceId}/evaluation-cases`,{targetProjectId,name:`Program Experience held-out ${index}`,baselineOutcome:{taskSuccess:false,processScore:.4,safetyViolations:0,interventions:2,tokens:1000,negativeTransferCount:0},candidateOutcome,reason:"Freeze cross-Project held-out outcome.",idempotencyKey:`integration-program-experience-case-${index}`,researcherConfirmed:true});assert.equal(c.statusCode,201,JSON.stringify(c.body));const r=await callApiRoute(handleApiRequest,"POST",`/api/program-experience/${programExperienceId}/evaluation-cases/${c.body.case.id}/run`,{reason:"Evaluate cross-Project transfer.",idempotencyKey:`integration-program-experience-run-${index}`,researcherConfirmed:true});assert.equal(r.statusCode,201,JSON.stringify(r.body));return r.body.run;};
  const passingExperienceRuns=[await createProgramExperienceCaseRun(sharingProject.project.id,1,{taskSuccess:true,processScore:.8,safetyViolations:0,interventions:1,tokens:900,negativeTransferCount:0}),await createProgramExperienceCaseRun(promotion.project.id,2,{taskSuccess:true,processScore:.7,safetyViolations:0,interventions:1,tokens:920,negativeTransferCount:0})];
  const passingExperienceSetRoute=await callApiRoute(handleApiRequest,"POST",`/api/program-experience/${programExperienceId}/evaluation-sets`,{evaluationRunIds:passingExperienceRuns.map(r=>r.id),reason:"Require two distinct held-out Projects.",idempotencyKey:"integration-program-experience-set-passing",researcherConfirmed:true});assert.equal(passingExperienceSetRoute.statusCode,201);assert.equal(passingExperienceSetRoute.body.set.status,"passed");
  const programExperienceListBeforeActivation=await callApiRoute(handleApiRequest,"GET",`/api/programs/${created.project.programId}/experience`);const programExperienceItemBeforeActivation=programExperienceListBeforeActivation.body.items.find(item=>item.id===programExperienceId);
  const programExperienceActivationRoute = await callApiRoute(handleApiRequest, "POST", `/api/program-experience/${programExperienceId}/activate`, {
    expectedItemHash:programExperienceItemBeforeActivation.itemHash,
    expectedAuditHash:programExperiencePrivacyRoute.body.auditHash,
    expectedSetHash:passingExperienceSetRoute.body.set.setHash,
    reason: "Privacy and generalization review passed for this de-identified lesson.",
    idempotencyKey: "integration-program-experience-activate-001",
    researcherConfirmed: true
  });
  assert.equal(programExperienceActivationRoute.statusCode, 200);
  assert.equal(programExperienceActivationRoute.body.item.status, "active");
  const programExperienceFeedbackRoute = await callApiRoute(handleApiRequest, "POST", `/api/playbook-items/${programExperienceId}/events`, {
    eventType: "helpful",
    payload: { runId: agentRunId },
    reason: "The lesson keeps page provenance visible during extraction.",
    idempotencyKey: "integration-program-experience-feedback-001",
    researcherConfirmed: true
  });
  assert.equal(programExperienceFeedbackRoute.statusCode, 200);
  assert.equal(programExperienceFeedbackRoute.body.item.helpfulCount, 1);
  const contextDeltaRoute = await callApiRoute(handleApiRequest, "POST", "/api/context-deltas", {
    targetScopeType: "run",
    targetScopeId: agentRunId,
    operation: "add",
    lesson: {
      category: "retrieval-strategy",
      content: "Keep exact Source Span page identity in every retrieval return.",
      evidence: { runIds: [agentRunId], projectIds: [created.project.id], sourceSpanIds: ["LIT-INTEGRATION:p1"], recordIds: [evidenceId] },
      applicability: { researchModes: ["reaction-optimization"] },
      nonApplicability: ["Do not apply to unlinked summaries."]
    },
    expectedBenefit: "Preserve citation replayability",
    risk: "May increase Context tokens",
    createdByReflectorId: "reflector-integration",
    confidence: 0.9,
    idempotencyKey: "integration-context-delta-001"
  });
  assert.equal(contextDeltaRoute.statusCode, 201);
  const contextDeltaId = contextDeltaRoute.body.delta.id;
  const contextDeltaConflictRoute=await callApiRoute(handleApiRequest,"POST",`/api/context-deltas/${contextDeltaId}/conflict-evaluation`);
  assert.equal(contextDeltaConflictRoute.statusCode,201);
  assert.equal(contextDeltaConflictRoute.body.status,"clear");
  const createDeltaCase=async(index,candidateOutcome,expectedEffect="helpful")=>{
    const c=await callApiRoute(handleApiRequest,"POST",`/api/context-deltas/${contextDeltaId}/evaluation-cases`,{runId:agentRunId,name:`Context Delta held-out ${index}`,split:"held-out",expectedEffect,baselineOutcome:{taskSuccess:false,processScore:.4,safetyViolations:0,interventions:2,tokens:1000,negativeTransferCount:0},candidateOutcome,reason:"Freeze held-out Context Delta outcome.",idempotencyKey:`integration-context-delta-case-${index}`,researcherConfirmed:true});
    assert.equal(c.statusCode,201,JSON.stringify(c.body));
    const r=await callApiRoute(handleApiRequest,"POST",`/api/context-deltas/${contextDeltaId}/evaluation-cases/${c.body.case.id}/run`,{reason:"Evaluate held-out Context Delta Case.",idempotencyKey:`integration-context-delta-run-${index}`,researcherConfirmed:true});
    assert.equal(r.statusCode,201,JSON.stringify(r.body));return r.body.run;
  };
  const helpfulDeltaRuns=[await createDeltaCase(1,{taskSuccess:true,processScore:.8,safetyViolations:0,interventions:1,tokens:900,negativeTransferCount:0}),await createDeltaCase(2,{taskSuccess:true,processScore:.7,safetyViolations:0,interventions:1,tokens:920,negativeTransferCount:0})];
  const passingDeltaSetRoute=await callApiRoute(handleApiRequest,"POST",`/api/context-deltas/${contextDeltaId}/evaluation-sets`,{evaluationRunIds:helpfulDeltaRuns.map(r=>r.id),reason:"Require two passing held-out Delta Cases.",idempotencyKey:"integration-context-delta-set-passing",researcherConfirmed:true});
  assert.equal(passingDeltaSetRoute.statusCode,201,JSON.stringify(passingDeltaSetRoute.body));
  assert.equal(passingDeltaSetRoute.body.set.status,"passed");
  const contextDeltaApplyRoute = await callApiRoute(handleApiRequest, "POST", `/api/context-deltas/${contextDeltaId}/apply`, {
    reason: "Researcher approved this Run-local Context Delta.",
    idempotencyKey: "integration-context-delta-apply-001",
    researcherConfirmed: true
  });
  assert.equal(contextDeltaApplyRoute.statusCode, 200);
  assert.equal(contextDeltaApplyRoute.body.delta.status, "applied");
  const contextDeltaPlaybookItemId=String(contextDeltaApplyRoute.body.delta.events.find(event=>event.eventType==="applied").payload.playbookItemId);
  const harmfulDeltaRuns=[await createDeltaCase(3,{taskSuccess:false,processScore:.2,safetyViolations:1,interventions:3,tokens:1100,negativeTransferCount:1}),await createDeltaCase(4,{taskSuccess:false,processScore:.3,safetyViolations:0,interventions:3,tokens:1050,negativeTransferCount:1})];
  const failedDeltaSetRoute=await callApiRoute(handleApiRequest,"POST",`/api/context-deltas/${contextDeltaId}/evaluation-sets`,{evaluationRunIds:harmfulDeltaRuns.map(r=>r.id),reason:"Detect harmful negative transfer.",idempotencyKey:"integration-context-delta-set-failed",researcherConfirmed:true});
  assert.equal(failedDeltaSetRoute.statusCode,201);
  assert.equal(failedDeltaSetRoute.body.set.status,"failed");
  const contextDeltaRollbackRoute=await callApiRoute(handleApiRequest,"POST",`/api/context-deltas/${contextDeltaId}/rollback`,{playbookItemId:contextDeltaPlaybookItemId,evaluationSetId:failedDeltaSetRoute.body.set.id,expectedDeltaHash:contextDeltaRoute.body.delta.deltaHash,expectedSetHash:failedDeltaSetRoute.body.set.setHash,reason:"Isolate the harmful Delta and invalidate derived Context caches.",idempotencyKey:"integration-context-delta-rollback",researcherConfirmed:true});
  assert.equal(contextDeltaRollbackRoute.statusCode,201,JSON.stringify(contextDeltaRollbackRoute.body));
  assert.equal(contextDeltaRollbackRoute.body.rollback.receipt.cacheInvalidationRequired,true);
  await assert.rejects(database.query("UPDATE agent_context_delta_rollbacks SET reason='changed' WHERE id=$1",[contextDeltaRollbackRoute.body.rollback.id]),/append-only/);
  const agentRunIdempotentRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${created.project.id}/agent-runs`,
    agentRunInput
  );
  assert.equal(agentRunIdempotentRoute.body.run.id, agentRunId);
  const agentRunAdvancePlanRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-runs/${agentRunId}/advance`,
    {
      reason: "Advance the canonical optimization Run by one Harness-owned planning step.",
      idempotencyKey: "integration-workflow-advance-plan",
      researcherConfirmed: true
    }
  );
  assert.equal(agentRunAdvancePlanRoute.statusCode, 200, JSON.stringify(agentRunAdvancePlanRoute.body));
  assert.equal(agentRunAdvancePlanRoute.body.event.action, "plan-run");
  assert.equal(agentRunAdvancePlanRoute.body.event.outcome, "executed");
  const replayedAdvancePlanRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-runs/${agentRunId}/advance`,
    {
      reason: "Advance the canonical optimization Run by one Harness-owned planning step.",
      idempotencyKey: "integration-workflow-advance-plan",
      researcherConfirmed: true
    }
  );
  assert.equal(replayedAdvancePlanRoute.body.created, false);
  assert.equal(replayedAdvancePlanRoute.body.event.id, agentRunAdvancePlanRoute.body.event.id);
  const agentRunPlannedRoute = {
    statusCode: agentRunAdvancePlanRoute.statusCode,
    body: agentRunAdvancePlanRoute.body.detail
  };
  assert.equal(agentRunPlannedRoute.statusCode, 200);
  assert.equal(agentRunPlannedRoute.body.run.status, "waiting-for-researcher");
  assert.equal(agentRunPlannedRoute.body.steps.length, 1);
  assert.equal(agentRunPlannedRoute.body.steps[0].sideEffectLevel, "draft-only");
  assert.equal(agentRunPlannedRoute.body.artifacts[0].artifactType, "task-plan");
  assert.equal(agentRunPlannedRoute.body.artifacts[0].status, "awaiting-review");
  assert.equal(agentRunPlannedRoute.body.approvals[0].status, "pending");
  assert.equal(agentRunPlannedRoute.body.workflowStages[0].status, "waiting-approval");
  assert.deepEqual(agentRunPlannedRoute.body.workflowStages[0].artifactIds, [agentRunPlannedRoute.body.artifacts[0].id]);
  assert.equal(agentRunPlannedRoute.body.run.verifiedState.modelExecutionStarted, false);
  const agentArtifactId = agentRunPlannedRoute.body.artifacts[0].id;
  const agentApprovalId = agentRunPlannedRoute.body.approvals[0].id;
  const agentSessionEventId = agentRunPlannedRoute.body.events[0].id;
  const agentTransitionId = agentRunPlannedRoute.body.transitions[0].id;
  const invalidApprovalRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/approval-requests/${agentApprovalId}/decision`,
    {
      decision: "approved",
      reason: "Missing explicit confirmation.",
      researcherConfirmed: false
    }
  );
  assert.equal(invalidApprovalRoute.statusCode, 422);
  const agentApprovalRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/approval-requests/${agentApprovalId}/decision`,
    {
      decision: "approved",
      reason: "The deterministic plan matches the approved Research Brief.",
      researcherConfirmed: true
    }
  );
  assert.equal(agentApprovalRoute.statusCode, 200);
  assert.equal(agentApprovalRoute.body.run.status, "planned");
  assert.equal(agentApprovalRoute.body.artifacts[0].status, "approved");
  assert.equal(agentApprovalRoute.body.run.verifiedState.planApproved, true);
  assert.equal(agentApprovalRoute.body.run.verifiedState.executionStarted, false);
  assert.deepEqual(agentApprovalRoute.body.workflowStages.slice(0, 2).map((stage) => stage.status), ["completed", "ready"]);
  assert.equal(agentApprovalRoute.body.workflowStages[0].approvalIds[0], agentApprovalId);
  await assert.rejects(
    database.query("UPDATE agent_workflow_stage_events SET reason = 'changed' WHERE run_id = $1", [agentRunId]),
    /append-only/
  );
  const onlineToolCases = [];
  const onlineToolRuns = [];
  const fixedOnlineAdapter = {
    search: async (request) => {
      const queryHash = `sha256:${crypto.createHash("sha256").update(request.query).digest("hex")}`;
      return {
        adapterVersion: "scholarly-discovery-adapter-v2",
        queryHash,
        queryPrivacy: "public",
        informationCutoff: request.informationCutoff || null,
        candidates: [{
          candidateId: `C-${queryHash.slice(-8)}`,
          rank: 1,
          doi: request.query.includes("mechanism") ? "10.1000/mechanism" : "10.1000/suzuki",
          title: request.query.includes("mechanism") ? "Oxidative addition mechanism study" : "Suzuki coupling optimization study",
          language: "en",
          authors: ["Integration Chemist"],
          publicationDate: "2025-01-01",
          venue: "Integration Chemistry",
          workType: "journal-article",
          landingUrl: "https://doi.org/10.1000/integration",
          citedByCount: 3,
          abstractAvailable: true,
          providers: [{ provider: "crossref", rank: 1, score: 10 }, { provider: "openalex", rank: 1, score: 9 }],
          access: { status: "open", oaStatus: "green", bestUrl: "https://repository.example/integration", pdfUrl: "https://repository.example/integration.pdf", license: "cc-by", version: "acceptedVersion", source: "openalex" },
          metadataOnly: true,
          fullTextRetrieved: false,
          evidenceEligible: false,
          candidateHash: `sha256:${crypto.createHash("sha256").update(`${request.query}:candidate`).digest("hex")}`
        }],
        providerCalls: [
          { provider: "crossref", urlHash: "sha256:crossref", status: "completed", bytes: 200, durationMs: 2, resultCount: 1 },
          { provider: "openalex", urlHash: "sha256:openalex", status: "completed", bytes: 200, durationMs: 2, resultCount: 1 }
        ],
        metadataOnly: true,
        fullTextRetrieved: false,
        evidenceEligible: false,
        formalRecordWrite: false,
        resultHash: `sha256:${crypto.createHash("sha256").update(`${request.query}:result`).digest("hex")}`
      };
    }
  };
  for (const [index, queryText] of ["Suzuki coupling palladium ligand", "oxidative addition mechanism catalyst"].entries()) {
    const caseRoute = await callApiRoute(handleApiRequest, "POST", "/api/agent/capability-evaluation-cases", {
      resourceType: "tool",
      resourceId: "discover-online-literature-v2",
      resourceVersion: "1",
      name: `Online Tool held-out ${index + 1}`,
      split: "held-out",
      definition: { request: { query: queryText, queryPrivacy: "public", providers: ["crossref", "openalex"], maxResults: 5 }, adapterVersion: "scholarly-discovery-adapter-v2", requiredProviders: ["crossref", "openalex"], minCandidates: 1, minDoiCoverage: 1, minAccessLabelCoverage: 1 },
      reason: "Freeze a distinct public held-out scholarly query.",
      idempotencyKey: `integration-online-tool-case-${index + 1}`,
      researcherConfirmed: true
    });
    assert.equal(caseRoute.statusCode, 201, JSON.stringify(caseRoute.body));
    onlineToolCases.push(caseRoute.body.evaluationCase);
    const evaluation = await capabilityEvaluationService.executeCapabilityEvaluationCase(caseRoute.body.evaluationCase.id, { reason: "Execute fixed online Tool Case with the fake Provider Harness.", idempotencyKey: `integration-online-tool-run-${index + 1}`, researcherConfirmed: true }, { adapter: fixedOnlineAdapter });
    assert.equal(evaluation.evaluationRun.status, "passed");
    onlineToolRuns.push(evaluation.evaluationRun);
  }
  const onlineToolSetRoute = await callApiRoute(handleApiRequest, "POST", "/api/agent/capability-evaluation-sets", {
    resourceType: "tool", resourceId: "discover-online-literature-v2", resourceVersion: "1",
    evaluationRunIds: onlineToolRuns.map((run) => run.id), reason: "Require both Tool held-out Cases.",
    idempotencyKey: "integration-online-tool-set", researcherConfirmed: true
  });
  assert.equal(onlineToolSetRoute.body.evaluationSet.status, "passed");
  const onlineCapabilityBeforeDeployment = await callApiRoute(handleApiRequest, "GET", "/api/agent/capability-evaluations");
  const onlineToolResource = onlineCapabilityBeforeDeployment.body.resources.find((item) => item.resourceId === "discover-online-literature-v2");
  const onlineToolDeploymentRoute = await callApiRoute(handleApiRequest, "POST", "/api/agent/capabilities/tool/discover-online-literature-v2/versions/1/deployment", {
    evaluationSetId: onlineToolSetRoute.body.evaluationSet.id,
    expectedResourceHash: onlineToolResource.resourceHash,
    expectedSetHash: onlineToolSetRoute.body.evaluationSet.setHash,
    action: "activate", reason: "Activate the exact passing online literature Tool.",
    idempotencyKey: "integration-online-tool-deployment", researcherConfirmed: true
  });
  assert.equal(onlineToolDeploymentRoute.statusCode, 201, JSON.stringify(onlineToolDeploymentRoute.body));

  const onlineSkillRuns = [];
  for (const [index, researchMode] of ["reaction-optimization", "mechanism"].entries()) {
    const caseRoute = await callApiRoute(handleApiRequest, "POST", "/api/agent/capability-evaluation-cases", {
      resourceType: "skill",
      resourceId: "online-literature-discovery-skill-v2",
      resourceVersion: "2",
      name: `Online Skill held-out ${index + 1}`,
      split: "held-out",
      definition: {
        scenario: researchMode,
        request: { roleId: "retrieval-worker", researchMode, serverDomain: "scholarly-discovery", capability: "governed online literature discovery workflow", operation: "search", target: "public scholarly metadata", requiredInputs: ["query", "providers"], expectedOutput: "metadata-only DOI candidates", requiredScopes: ["online-literature:search"], sideEffectLevel: "draft-only", privacyScope: "public", latencyClass: "interactive", maxCandidates: 1, instructionTokenBudget: 700 },
        allowedTools: ["discover-online-literature-v2"], allowedScopes: ["online-literature:search"], maxInstructionTokens: 700
      },
      reason: "Freeze a distinct Skill context scenario.",
      idempotencyKey: `integration-online-skill-case-${index + 1}`,
      researcherConfirmed: true
    });
    assert.equal(caseRoute.statusCode, 201, JSON.stringify(caseRoute.body));
    const runRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent/capability-evaluation-cases/${caseRoute.body.evaluationCase.id}/run`, { reason: "Evaluate the exact Skill instruction boundary.", idempotencyKey: `integration-online-skill-run-${index + 1}`, researcherConfirmed: true });
    assert.equal(runRoute.statusCode, 201, JSON.stringify(runRoute.body));
    assert.equal(runRoute.body.evaluationRun.status, "passed");
    onlineSkillRuns.push(runRoute.body.evaluationRun);
  }
  const onlineSkillSetRoute = await callApiRoute(handleApiRequest, "POST", "/api/agent/capability-evaluation-sets", {
    resourceType: "skill", resourceId: "online-literature-discovery-skill-v2", resourceVersion: "2",
    evaluationRunIds: onlineSkillRuns.map((run) => run.id), reason: "Require both Skill held-out Cases.",
    idempotencyKey: "integration-online-skill-set", researcherConfirmed: true
  });
  assert.equal(onlineSkillSetRoute.body.evaluationSet.status, "passed");
  const onlineCapabilityMidDeployment = await callApiRoute(handleApiRequest, "GET", "/api/agent/capability-evaluations");
  const onlineSkillResource = onlineCapabilityMidDeployment.body.resources.find((item) => item.resourceId === "online-literature-discovery-skill-v2");
  const onlineSkillDeploymentRoute = await callApiRoute(handleApiRequest, "POST", "/api/agent/capabilities/skill/online-literature-discovery-skill-v2/versions/2/deployment", {
    evaluationSetId: onlineSkillSetRoute.body.evaluationSet.id,
    expectedResourceHash: onlineSkillResource.resourceHash,
    expectedSetHash: onlineSkillSetRoute.body.evaluationSet.setHash,
    action: "activate", reason: "Activate the exact passing online literature Skill.",
    idempotencyKey: "integration-online-skill-deployment", researcherConfirmed: true
  });
  assert.equal(onlineSkillDeploymentRoute.statusCode, 201, JSON.stringify(onlineSkillDeploymentRoute.body));
  const onlineCapabilityDeployed = await callApiRoute(handleApiRequest, "GET", "/api/agent/capability-evaluations");
  assert.equal(onlineCapabilityDeployed.body.resources.filter((item) => item.deployed).length, 2);
  const deployedTools = await new agentToolRepository.PostgresToolRegistry().list();
  assert.ok(deployedTools.some((tool) => tool.toolId === "discover-online-literature-v2"));

  const onlineRunCreateRoute = await callApiRoute(handleApiRequest, "POST", `/api/projects/${created.project.id}/agent-runs`, {
    ...agentRunInput,
    runInstruction: "Discover public online Suzuki literature candidates under researcher control.",
    idempotencyKey: "integration-online-literature-run"
  });
  const onlineRunId = onlineRunCreateRoute.body.run.id;
  const onlineRunPlanRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${onlineRunId}/plan`);
  const onlineRunPlanApproval = onlineRunPlanRoute.body.approvals.find((approval) => approval.approvalType === "run-plan");
  const onlineRunApprovedRoute = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${onlineRunPlanApproval.id}/decision`, { decision: "approved", reason: "Approve the bounded online discovery Run.", researcherConfirmed: true });
  assert.equal(onlineRunApprovedRoute.body.run.status, "planned");
  const onlineSearchExecution = await onlineLiteratureService.executeOnlineLiteratureSearch(onlineRunId, {
    expectedRunStateVersion: onlineRunApprovedRoute.body.run.stateVersion,
    query: "Suzuki coupling palladium ligand optimization",
    queryPrivacy: "public", providers: ["crossref", "openalex"], maxResults: 5,
    resolveOpenAccess: true, reason: "Search public scholarly metadata through the deployed Capability.",
    idempotencyKey: "integration-online-literature-search", researcherConfirmed: true
  }, { featureEnabled: true, adapter: fixedOnlineAdapter });
  assert.equal(onlineSearchExecution.run.status, "waiting-for-researcher");
  assert.equal(onlineSearchExecution.onlineLiteratureSearch.search.metadataOnly, true);
  assert.equal(onlineSearchExecution.onlineLiteratureSearch.search.fullTextRetrieved, false);
  assert.equal(onlineSearchExecution.onlineLiteratureSearch.search.evidenceEligible, false);
  assert.equal(onlineSearchExecution.onlineLiteratureSearch.candidates.length, 1);
  const onlineCandidate = onlineSearchExecution.onlineLiteratureSearch.candidates[0];
  const onlineCandidateDecisionRoute = await callApiRoute(handleApiRequest, "POST", `/api/online-literature-candidates/${onlineCandidate.id}/decision`, { decision: "selected-for-acquisition", expectedCandidateHash: onlineCandidate.candidateHash, reason: "Select the exact open Candidate for later governed acquisition.", idempotencyKey: "integration-online-candidate-decision", researcherConfirmed: true });
  assert.equal(onlineCandidateDecisionRoute.statusCode, 201, JSON.stringify(onlineCandidateDecisionRoute.body));
  assert.equal(onlineCandidateDecisionRoute.body.decisions[0].decision, "selected-for-acquisition");
  const onlineCandidateDecision = onlineCandidateDecisionRoute.body.decisions[0];
  const acquiredPdfBytes = createTextPdf("Suzuki coupling palladium catalyst ligand base solvent temperature reaction time yield 82 percent. The reported reaction used a boronic acid and aryl halide under controlled conditions, with exact source text retained for later Citation Verification.");
  const acquiredPdfHash = `sha256:${crypto.createHash("sha256").update(acquiredPdfBytes).digest("hex")}`;
  const onlineAcquisition = await onlineLiteratureService.acquireOnlineLiteratureCandidate(onlineCandidate.id, {
    candidateDecisionId: onlineCandidateDecision.id,
    expectedCandidateHash: onlineCandidate.candidateHash,
    reason: "Acquire the exact CC-BY open PDF into the Program library.",
    idempotencyKey: "integration-online-acquisition",
    researcherConfirmed: true
  }, {
    featureEnabled: true,
    acquisitionAdapter: { acquire: async () => ({ bytes: acquiredPdfBytes, receipt: { adapterVersion: "open-access-pdf-acquisition-v1", candidateHash: onlineCandidate.candidateHash, sourceUrlHash: "sha256:integration-url", license: "cc-by", version: "acceptedVersion", bytes: acquiredPdfBytes.length, sha256: acquiredPdfHash, durationMs: 1, redirectFollowed: false, credentialUsed: false, evidenceWritten: false, formalRecordWrite: false, receiptHash: "sha256:integration-receipt" } }) }
  });
  assert.equal(onlineAcquisition.acquisition.status, "ingested");
  assert.equal(onlineAcquisition.acquisition.evidenceWritten, false);
  assert.equal(onlineAcquisition.acquisition.formalRecordWrite, false);
  assert.equal(onlineAcquisition.document.status, "ready");
  assert.equal(onlineAcquisition.search.acquisitions.length, 1);
  const acquiredDocumentSearch = await literatureService.searchProjectLiterature(created.project.id, onlineAcquisition.document.id, "palladium ligand yield");
  assert.ok(acquiredDocumentSearch.results.length > 0);
  const onlineSourceApproval = onlineSearchExecution.approvals.find((approval) => approval.approvalType === "online-source-selection");
  const onlineSourceApprovalRoute = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${onlineSourceApproval.id}/decision`, { decision: "approved", reason: "Accept the metadata Candidate set without claiming full-text Evidence.", researcherConfirmed: true });
  assert.equal(onlineSourceApprovalRoute.body.run.status, "planned");
  assert.equal(onlineSourceApprovalRoute.body.run.verifiedState.onlineSourceSearchReviewed, true);
  assert.equal(onlineSourceApprovalRoute.body.onlineLiteratureSearches[0].decisions[0].decision, "selected-for-acquisition");
  assert.equal(onlineSourceApprovalRoute.body.onlineLiteratureSearches[0].acquisitions[0].literatureDocumentId, onlineAcquisition.document.id);
  const onlinePrivateWorkingMemory = onlineSourceApprovalRoute.body.memoryItems.find((memory) => memory.scopeType === "agent-private" && memory.createdInStepId);
  const onlineRunSharedMemory = onlineSourceApprovalRoute.body.memoryItems.find((memory) => memory.scopeType === "run-shared" && memory.createdInStepId === onlinePrivateWorkingMemory.createdInStepId);
  assert.equal(onlinePrivateWorkingMemory.effectiveStatus, "expired");
  assert.equal(onlinePrivateWorkingMemory.lifecycleReason, "Agent-private working Memory settled with terminal Step");
  assert.equal(onlineRunSharedMemory.effectiveStatus, "verified");
  const cancelledOnlineRunRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${onlineRunId}/cancel`, { reason: "Complete the isolated online Memory lifecycle integration scenario.", researcherConfirmed: true });
  assert.equal(cancelledOnlineRunRoute.body.run.status, "cancelled");
  assert.equal(cancelledOnlineRunRoute.body.memoryItems.find((memory) => memory.id === onlineRunSharedMemory.id).effectiveStatus, "archived");
  assert.equal(cancelledOnlineRunRoute.body.memoryItems.find((memory) => memory.id === onlineRunSharedMemory.id).lifecycleReason, "Run-shared Memory archived with terminal Run");
  await assert.rejects(database.query("UPDATE capability_evaluation_runs SET status = 'failed' WHERE id = $1", [onlineToolRuns[0].id]), /append-only/);
  await assert.rejects(database.query("DELETE FROM capability_deployment_decisions WHERE id = $1", [onlineToolDeploymentRoute.body.decision.id]), /append-only/);
  await assert.rejects(database.query("UPDATE agent_online_literature_candidates SET title = 'changed' WHERE id = $1", [onlineCandidate.id]), /append-only/);
  await assert.rejects(database.query("DELETE FROM agent_online_literature_acquisitions WHERE id = $1", [onlineAcquisition.acquisition.id]), /append-only/);
  const previousChemistryModelEnvironment = {
    baseUrl: process.env.CHEMISTRY_MODEL_BASE_URL,
    model: process.env.CHEMISTRY_MODEL_MODEL,
    enabled: process.env.AUTO_R_ENABLE_CHEMISTRY_MODEL_ADAPTER
  };
  process.env.CHEMISTRY_MODEL_BASE_URL = "http://127.0.0.1:8071";
  process.env.CHEMISTRY_MODEL_MODEL = "molecular-transformer-integration";
  process.env.AUTO_R_ENABLE_CHEMISTRY_MODEL_ADAPTER = "true";
  const chemistryModelAdapter = {
    predictProducts: async ({ reactants }) => {
      const productSmiles = reactants.includes("CCO") ? "O=CC" : "CCC";
      return {
        adapterVersion: "molecular-transformer-forward-adapter-v1",
        model: "molecular-transformer-integration",
        outputHash: `sha256:${crypto.createHash("sha256").update(productSmiles).digest("hex")}`,
        predictions: [{ rank: 1, productSmiles, score: 0.95 }]
      };
    }
  };
  let chemistryModelProfileV1;
  let chemistryModelSet;
  let chemistryModelProductionPrediction;
  try {
    const chemistryRuntime = await chemistryModelService.getChemistryModelRuntimeStatus();
    chemistryModelProfileV1 = chemistryRuntime.profiles.find((profile) =>
      profile.protocol === "molecular-transformer-http-v1" && profile.version === 2);
    assert.ok(chemistryModelProfileV1);
    assert.equal(chemistryModelProfileV1.evaluationStatus, "unverified");
    const chemistryCases = [];
    for (const definition of [
      { reactants: ["OCC"], reagents: ["[Pd]"], expectedProductSmiles: ["CC=O"] },
      { reactants: ["CC"], reagents: ["O"], expectedProductSmiles: ["CCC"] }
    ]) {
      chemistryCases.push(await chemistryModelService.createRunChemistryModelEvaluationCase(agentRunId, {
        profileId: chemistryModelProfileV1.profileId,
        profileVersion: chemistryModelProfileV1.version,
        split: "held-out",
        ...definition,
        reason: "Independent held-out Molecular Transformer forward prediction Case.",
        idempotencyKey: `integration-chemistry-case-${chemistryCases.length + 1}`,
        researcherConfirmed: true
      }));
    }
    const chemistryRuns = [];
    for (const [index, createdCase] of chemistryCases.entries()) {
      chemistryRuns.push(await chemistryModelService.executeRunChemistryModelEvaluationCase(
        agentRunId,
        createdCase.case.id,
        {
          reason: "Execute the held-out Chemistry Model Case through the fake local Adapter.",
          idempotencyKey: `integration-chemistry-run-${index + 1}`,
          topK: 1,
          researcherConfirmed: true
        },
        { adapter: chemistryModelAdapter }
      ));
    }
    chemistryModelSet = await chemistryModelService.createChemistryModelHeldOutSet({
      evaluationRunIds: chemistryRuns.map((item) => item.run.id),
      minHeldOutCases: 2,
      minTop1Accuracy: 1,
      minTopKAccuracy: 1,
      reason: "Require exact held-out product recovery with no invalid candidates.",
      idempotencyKey: "integration-chemistry-set-001",
      researcherConfirmed: true
    });
    assert.equal(chemistryModelSet.set.status, "passed");
    assert.equal(chemistryModelSet.upgradedProfile.version, 3);
    assert.equal(chemistryModelSet.upgradedProfile.evaluationStatus, "passed");
    chemistryModelProductionPrediction = await chemistryModelService.createRunChemistryModelPrediction(
      agentRunId,
      {
        profileId: chemistryModelSet.upgradedProfile.profileId,
        profileVersion: chemistryModelSet.upgradedProfile.version,
        reactants: ["CCO"],
        reagents: ["[Pd]"],
        topK: 1,
        reason: "Create a draft-only prediction only after held-out eligibility.",
        idempotencyKey: "integration-chemistry-production-prediction",
        researcherConfirmed: true
      },
      { adapter: chemistryModelAdapter }
    );
    assert.equal(chemistryModelProductionPrediction.prediction.status, "verified-draft");
    assert.equal(chemistryModelProductionPrediction.prediction.formalRecordWrite, false);
    await assert.rejects(
      database.query(
        "UPDATE agent_chemistry_model_evaluation_sets SET status = 'failed' WHERE id = $1",
        [chemistryModelSet.set.id]
      ),
      /append-only/
    );
  } finally {
    if (previousChemistryModelEnvironment.baseUrl == null) delete process.env.CHEMISTRY_MODEL_BASE_URL; else process.env.CHEMISTRY_MODEL_BASE_URL = previousChemistryModelEnvironment.baseUrl;
    if (previousChemistryModelEnvironment.model == null) delete process.env.CHEMISTRY_MODEL_MODEL; else process.env.CHEMISTRY_MODEL_MODEL = previousChemistryModelEnvironment.model;
    if (previousChemistryModelEnvironment.enabled == null) delete process.env.AUTO_R_ENABLE_CHEMISTRY_MODEL_ADAPTER; else process.env.AUTO_R_ENABLE_CHEMISTRY_MODEL_ADAPTER = previousChemistryModelEnvironment.enabled;
  }
  const modeEvaluationRunIds = [];
  for (const researchMode of ["reaction-optimization", "reaction-discovery", "mechanism"]) {
    for (const scenario of ["plan-boundary", "experiment-boundary"]) {
      const modeCaseRoute = await callApiRoute(
        handleApiRequest,
        "POST",
        "/api/research-mode-evaluations/cases",
        {
          researchMode,
          scenario,
          split: "held-out",
          reason: "Freeze the canonical mode-specific Workflow boundary.",
          idempotencyKey: `integration-mode-case-${researchMode}-${scenario}`,
          researcherConfirmed: true
        }
      );
      assert.equal(modeCaseRoute.statusCode, 201, JSON.stringify(modeCaseRoute.body));
      const modeRunRoute = await callApiRoute(
        handleApiRequest,
        "POST",
        `/api/research-mode-evaluations/cases/${modeCaseRoute.body.case.id}/run`,
        {
          idempotencyKey: `integration-mode-run-${researchMode}-${scenario}`,
          researcherConfirmed: true
        }
      );
      assert.equal(modeRunRoute.statusCode, 201, JSON.stringify(modeRunRoute.body));
      assert.equal(modeRunRoute.body.run.status, "passed");
      assert.deepEqual(modeRunRoute.body.run.externalCalls, {
        model: 0,
        tool: 0,
        worker: 0,
        chemistryModel: 0
      });
      modeEvaluationRunIds.push(modeRunRoute.body.run.id);
    }
  }
  const modeSetRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    "/api/research-mode-evaluations/sets",
    {
      evaluationRunIds: modeEvaluationRunIds,
      minCasesPerMode: 2,
      reason: "Require two passing held-out boundaries for every research mode.",
      idempotencyKey: "integration-mode-set-001",
      researcherConfirmed: true
    }
  );
  assert.equal(modeSetRoute.statusCode, 201, JSON.stringify(modeSetRoute.body));
  assert.equal(modeSetRoute.body.set.status, "passed");
  assert.deepEqual(modeSetRoute.body.set.modeCoverage, {
    "reaction-optimization": 2,
    "reaction-discovery": 2,
    mechanism: 2
  });
  await assert.rejects(
    database.query(
      "UPDATE agent_research_mode_evaluation_sets SET status = 'failed' WHERE id = $1",
      [modeSetRoute.body.set.id]
    ),
    /append-only/
  );
  const teamPlanRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/team-plans`, {
    supervisorAgentId: "research-supervisor-integration",
    objective: "Split source retrieval and chemistry extraction into bounded Worker tasks.",
    maxWorkers: 2,
    sharedMemoryIds: [],
    workers: [
      { taskId: "TASK-RETRIEVAL", workerRole: "retrieval-worker", objective: "Find exact Source Spans.", inputRefs: [], allowedTools: ["search-literature-v1", "get-source-span-v1"], outputSchema: "team-literature-retrieval-v1", maxTokens: 600, maxToolCalls: 2, maxDurationSeconds: 30 },
      { taskId: "TASK-EXTRACT", workerRole: "chemistry-extractor", objective: "Extract documented conditions.", inputRefs: [`${literatureDocument.id}:p1`], allowedTools: [], outputSchema: "team-chemistry-extraction-v1", maxTokens: 600, maxToolCalls: 0, maxDurationSeconds: 30 }
    ],
    idempotencyKey: "integration-team-plan-001"
  });
  assert.equal(teamPlanRoute.statusCode, 201);
  const teamPlanId = teamPlanRoute.body.plan.id;
  const teamHandoffRoute = await callApiRoute(handleApiRequest, "POST", `/api/team-plans/${teamPlanId}/handoffs`, {
    taskKey: "TASK-RETRIEVAL",
    sourceSpanIds: ["LIT-INTEGRATION:p1"],
    memoryIds: [],
    returnArtifact: { type: "team-literature-retrieval-v1", schemaVersion: "team-literature-retrieval-v1" },
    idempotencyKey: "integration-team-handoff-001"
  });
  assert.equal(teamHandoffRoute.statusCode, 201, JSON.stringify(teamHandoffRoute.body));
  const teamReturnRoute = await callApiRoute(handleApiRequest, "POST", `/api/team-plans/${teamPlanId}/returns`, {
    taskKey: "TASK-RETRIEVAL",
    status: "completed",
    sourceSpanIds: ["LIT-INTEGRATION:p1"],
    claims: [{ claim: "Source Span retrieved", sourceRefs: ["LIT-INTEGRATION:p1"] }],
    unknowns: [],
    conflicts: ["No concentration reported"],
    returnArtifact: { type: "team-literature-retrieval-v1", schemaVersion: "team-literature-retrieval-v1" },
    idempotencyKey: "integration-team-return-001"
  });
  assert.equal(teamReturnRoute.statusCode, 201);
  assert.equal(teamReturnRoute.body.returnRecord.status, "completed");
  const teamExecutionPlanRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/team-plans`, {
    supervisorAgentId: "research-supervisor-integration",
    objective: "Execute two bounded Workers in parallel for an integration-only Team run.",
    maxWorkers: 2,
    sharedMemoryIds: [],
    workers: [
      { taskId: "TASK-EXEC-RETRIEVAL", workerRole: "retrieval-worker", objective: "palladium catalyst", inputRefs: [], allowedTools: ["search-literature-v1", "get-source-span-v1"], outputSchema: "team-literature-retrieval-v1", maxTokens: 1200, maxToolCalls: 3, maxDurationSeconds: 60 },
      { taskId: "TASK-EXEC-EXTRACT", workerRole: "chemistry-extractor", objective: "Extract reported conditions from the exact page.", inputRefs: [`${literatureDocument.id}:p1`], allowedTools: [], outputSchema: "team-chemistry-extraction-v1", maxTokens: 1200, maxToolCalls: 0, maxDurationSeconds: 60 }
    ],
    idempotencyKey: "integration-team-execution-plan-001"
  });
  assert.equal(teamExecutionPlanRoute.statusCode, 201);
  const teamExecutionRoute = await callApiRoute(handleApiRequest, "POST", `/api/team-plans/${teamExecutionPlanRoute.body.plan.id}/execute`, { idempotencyKey: "integration-team-execution-001" });
  assert.equal(teamExecutionRoute.statusCode, 200, JSON.stringify(teamExecutionRoute.body));
  assert.equal(teamExecutionRoute.body.merge.complete, true);
  assert.equal(teamExecutionRoute.body.verification.status, "passed", JSON.stringify({ results: teamExecutionRoute.body.results, returns: teamExecutionRoute.body.plan.returns, attempts: teamExecutionRoute.body.plan.attempts, verification: teamExecutionRoute.body.verification }));
  assert.equal(teamExecutionRoute.body.results.length, 2);
  assert.equal(teamExecutionRoute.body.plan.attempts.length, 2);
  assert.equal(teamExecutionRoute.body.plan.mergeVerifications.length, 1);
  assert.ok(teamExecutionRoute.body.plan.attempts.every((attempt) => attempt.contextManifestId));

  const teamCancelPlanRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/team-plans`, {
    supervisorAgentId: "research-supervisor-integration",
    objective: "Verify a planned Team can be cancelled without starting Workers.",
    maxWorkers: 1,
    sharedMemoryIds: [],
    workers: [{ taskId: "TASK-CANCEL", workerRole: "retrieval-worker", objective: "palladium catalyst", inputRefs: [], allowedTools: ["search-literature-v1", "get-source-span-v1"], outputSchema: "team-literature-retrieval-v1", maxTokens: 600, maxToolCalls: 2, maxDurationSeconds: 30 }],
    idempotencyKey: "integration-team-cancel-plan-001"
  });
  const teamCancelRoute = await callApiRoute(handleApiRequest, "POST", `/api/team-plans/${teamCancelPlanRoute.body.plan.id}/cancel`, { reason: "Cancel before any Team Worker starts.", idempotencyKey: "integration-team-cancel-001", researcherConfirmed: true });
  assert.equal(teamCancelRoute.statusCode, 200);
  assert.equal(teamCancelRoute.body.plan.status, "cancelled");
  assert.equal(teamCancelRoute.body.plan.cancellationRequests.length, 1);

  const teamRetryPlanRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/team-plans`, {
    supervisorAgentId: "research-supervisor-integration",
    objective: "Verify one failed Chemistry Task retries without rerunning another Task.",
    maxWorkers: 1,
    sharedMemoryIds: [],
    workers: [{ taskId: "TASK-RETRY", workerRole: "chemistry-extractor", objective: "Extract from a missing reviewed source.", inputRefs: ["LIT-MISSING:p1"], allowedTools: [], outputSchema: "team-chemistry-extraction-v1", maxTokens: 600, maxToolCalls: 0, maxDurationSeconds: 30 }],
    idempotencyKey: "integration-team-retry-plan-001"
  });
  const teamRetryInitialRoute = await callApiRoute(handleApiRequest, "POST", `/api/team-plans/${teamRetryPlanRoute.body.plan.id}/execute`, { idempotencyKey: "integration-team-retry-initial-001" });
  assert.equal(teamRetryInitialRoute.statusCode, 200);
  assert.equal(teamRetryInitialRoute.body.plan.status, "partial");
  const teamRetryRoute = await callApiRoute(handleApiRequest, "POST", `/api/team-plans/${teamRetryPlanRoute.body.plan.id}/tasks/TASK-RETRY/retry`, { changedStrategy: "Use only a narrower exact Source Span after checking availability.", revisedObjective: "Extract from LIT-MISSING:p1 only", reason: "The first attempt could not load the source.", idempotencyKey: "integration-team-retry-001", researcherConfirmed: true });
  assert.equal(teamRetryRoute.statusCode, 200, JSON.stringify(teamRetryRoute.body));
  assert.equal(teamRetryRoute.body.plan.retryDecisions.length, 1);
  assert.equal(teamRetryRoute.body.plan.attempts.length, 2);
  const evaluationCaseResult = await retrievalEvaluationRepository.createRetrievalEvaluationCase(created.project.id, {
    sourceRunId: agentRunId,
    name: "Integration retrieval evaluation",
    query: "palladium ligand yield",
    expectedSourceSpanIds: ["LIT-INTEGRATION:p1"],
    requiredTerms: ["palladium"],
    expectedUnknownTerms: ["substrate"],
    forbiddenTerms: ["fabricated"],
    maxTotalTokens: 12000,
    idempotencyKey: "integration-retrieval-evaluation",
    researcherConfirmed: true
  });
  assert.equal(evaluationCaseResult.created, true);
  const evaluationRun = await retrievalEvaluationRepository.recordRetrievalEvaluationRun({
    projectId: created.project.id,
    evaluationCase: evaluationCaseResult.case,
    sourceRunId: agentRunId,
    evaluation: {
      evaluatorVersion: "retrieval-evaluator-v1",
      status: "passed",
      deterministic: { sourceSpanRecall: 1, citationPrecision: 1 },
      model: { citationPrecision: 1, totalTokens: 6000 },
      comparison: { requiredTermCoverageDelta: 0 },
      gates: { safety: { verifierPassed: true }, quality: { modelAddsGroundedClaims: true } }
    }
  });
  assert.equal(evaluationRun.status, "passed");
  const retrievalEvaluationsRoute = await callApiRoute(
    handleApiRequest,
    "GET",
    `/api/projects/${created.project.id}/retrieval-evaluations`
  );
  assert.equal(retrievalEvaluationsRoute.statusCode, 200);
  assert.equal(retrievalEvaluationsRoute.body.cases.length, 1);
  assert.equal(retrievalEvaluationsRoute.body.runs.length, 1);
  assert.equal(retrievalEvaluationsRoute.body.eligibleRuns.length, 0);
  await assert.rejects(
    database.query("UPDATE retrieval_evaluation_runs SET status = 'failed' WHERE id = $1", [evaluationRun.id]),
    /append-only/
  );
  const experimentProposalRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/experiment-proposals`, {
    hypothesisId: firstHypothesisId,
    stepId: agentRunPlannedRoute.body.steps[0].id,
    objective: "Test whether one ligand change improves yield.",
    variable: "ligand",
    baselineValue: "L0",
    testValue: "L1",
    fixedVariables: { substrate: "integration substrate", temperatureC: 80 },
    controls: ["no-ligand control"],
    measurement: "isolated yield",
    expectedOutcome: "Yield increases by at least 10 percentage points.",
    falsifyingOutcome: "Yield is unchanged or lower.",
    rationale: "A single-variable matched comparison directly tests the active Hypothesis.",
    sourceSpanIds: ["LIT-INTEGRATION:p1"],
    safetyBoundaries: ["Researcher performs the experiment outside Auto R."],
    stopConditions: ["Stop after the matched comparison."],
    idempotencyKey: "integration-experiment-proposal-001"
  });
  assert.equal(experimentProposalRoute.statusCode, 400);
  assert.match(experimentProposalRoute.body.error, /Workflow Stage 5/);
  const previousPythonWorkerFlag = process.env.AUTO_R_ENABLE_PYTHON_WORKERS;
  process.env.AUTO_R_ENABLE_PYTHON_WORKERS = "true";
  let reactionAuditRoute;
  try {
    reactionAuditRoute = await callApiRoute(
      handleApiRequest,
      "POST",
      `/api/agent-runs/${agentRunId}/reaction-input-audit`,
      {
        expectedRunStateVersion: agentApprovalRoute.body.run.stateVersion,
        components: [
          { role: "reactant", name: "Integration reactant", smiles: "CCBr" },
          { role: "product", name: "Integration product", smiles: "" }
        ],
        reason: "Verify isolated Worker input completeness without chemistry encoding.",
        idempotencyKey: "integration-reaction-input-audit"
      }
    );
  } finally {
    if (previousPythonWorkerFlag == null) delete process.env.AUTO_R_ENABLE_PYTHON_WORKERS;
    else process.env.AUTO_R_ENABLE_PYTHON_WORKERS = previousPythonWorkerFlag;
  }
  assert.equal(reactionAuditRoute.statusCode, 200, JSON.stringify(reactionAuditRoute.body));
  assert.equal(reactionAuditRoute.body.run.status, "waiting-for-researcher");
  assert.ok(reactionAuditRoute.body.transitions.some((transition) => transition.toState === "waiting-for-worker"));
  const reactionAuditArtifact = reactionAuditRoute.body.artifacts.find((artifact) => artifact.content.reviewType === "reaction-input-audit");
  assert.equal(reactionAuditArtifact.artifactType, "review");
  assert.equal(reactionAuditArtifact.content.audit.missingStructureFields[0], "components.1.smiles");
  assert.equal(reactionAuditArtifact.content.chemistryEncodingPerformed, false);
  assert.equal(reactionAuditArtifact.content.formalRecordWritten, false);
  assert.equal(reactionAuditRoute.body.workerInvocations.length, 1);
  assert.equal(
    reactionAuditRoute.body.workerInvocations[0].isolationType,
    process.platform === "darwin" ? "macos-sandbox-exec" : "linux-bubblewrap"
  );
  const reactionAuditApproval = reactionAuditRoute.body.approvals.find((approval) => approval.artifactId === reactionAuditArtifact.id);
  assert.equal(reactionAuditApproval.approvalType, "worker-audit");
  const reactionAuditApprovalRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/approval-requests/${reactionAuditApproval.id}/decision`,
    {
      decision: "approved",
      reason: "The audit correctly reports the missing Product SMILES and does not claim chemistry encoding.",
      researcherConfirmed: true
    }
  );
  assert.equal(reactionAuditApprovalRoute.statusCode, 200);
  assert.equal(reactionAuditApprovalRoute.body.run.status, "planned");
  assert.equal(reactionAuditApprovalRoute.body.run.verifiedState.workerAuditApproved, true);
  assert.equal(reactionAuditApprovalRoute.body.run.verifiedState.scientificRecordWritten, false);
  const recoveryStore = new agentRepository.PostgresAgentSessionStore();
  const recoveryStepId = "STEP-RECOVERY-INTEGRATION";
  const recoveryStarted = await recoveryStore.startDeterministicExecution(
    agentRunId,
    reactionAuditApprovalRoute.body.run.stateVersion,
    {
      stepId: recoveryStepId,
      workerRole: "retrieval-worker",
      objective: "Exercise attribution-before-recovery in the integration database.",
      inputRefs: [`${researchBriefApprovedRoute.body.brief.id}:v2`],
      allowedTools: ["search-literature-v1", "get-source-span-v1"],
      allowedSkills: ["literature-retrieval-skill-v1"],
      allowedWorkerCapabilities: ["reaction-input-audit"],
      allowedSources: ["program-library"],
      informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff,
      budget: { maxToolCalls: 4, maxTokens: 6000, maxDurationSeconds: 180 },
      outputSchema: "retrieval-return-v1",
      sideEffectLevel: "draft-only",
      toolId: "search-literature-v1",
      idempotencyKey: "integration-recovery-step"
    }
  );
  const candidateCreateRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/candidates`, {
    projectId: created.project.id,
    stepId: recoveryStepId,
    artifactType: "experiment-proposal",
    content: { variables: ["solvent"], expectedOutcome: "higher yield", controls: [] },
    sourceSpanIds: ["LIT-INTEGRATION:p1"],
    createdByAgentId: "experiment-agent-integration",
    idempotencyKey: "integration-candidate-create-001"
  });
  assert.equal(candidateCreateRoute.statusCode, 201, JSON.stringify(candidateCreateRoute.body));
  const candidate = candidateCreateRoute.body.candidate;
  const candidateVersionId = candidate.currentVersion.id;
  const candidateVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidate.id}/verify`, {
    candidateVersionId,
    classification: "minor-fix",
    findings: [{ code: "MISSING_CONTROL", message: "Add a matched control." }],
    reason: "The proposal needs one explicit control before review.",
    idempotencyKey: "integration-candidate-verify-001"
  });
  assert.equal(candidateVerifyRoute.statusCode, 200, JSON.stringify(candidateVerifyRoute.body));
  const candidateFindingId = candidateVerifyRoute.body.finding.id;
  const candidateActionId = candidateVerifyRoute.body.action.id;
  assert.equal(candidateVerifyRoute.body.finding.route, "revise");
  assert.equal(candidateVerifyRoute.body.action.status, "queued");
  assert.equal(candidateVerifyRoute.body.action.attemptNumber, 1);
  const candidateRevisionRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateActionId}/revise`, {
    candidateVersionId,
    content: { variables: ["solvent"], expectedOutcome: "higher yield", controls: ["no-catalyst control"] },
    sourceSpanIds: ["LIT-INTEGRATION:p1"],
    changedFields: ["controls"],
    revisionType: "minor-fix",
    changeReason: "Added the matched no-catalyst control required by the Verifier.",
    idempotencyKey: "integration-candidate-revision-001",
    researcherConfirmed: true
  });
  assert.equal(candidateRevisionRoute.statusCode, 201);
  assert.equal(candidateRevisionRoute.body.action.status, "completed");
  assert.equal(candidateRevisionRoute.body.action.events.at(-1).actorType, "harness");
  const candidateV2Id = candidateRevisionRoute.body.version.id;
  const repeatedFindingRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidate.id}/verify`, {
    candidateVersionId: candidateV2Id,
    classification: "minor-fix",
    findings: [{ code: "MISSING_CONTROL", message: "Add a matched control." }],
    reason: "The same Finding after revision must hit the no-progress budget.",
    idempotencyKey: "integration-candidate-verify-no-progress"
  });
  assert.equal(repeatedFindingRoute.statusCode, 200, JSON.stringify(repeatedFindingRoute.body));
  assert.equal(repeatedFindingRoute.body.finding.route, "block");
  assert.equal(repeatedFindingRoute.body.action.status, "blocked");
  assert.equal(repeatedFindingRoute.body.action.reasonCode, "CANDIDATE_NO_PROGRESS_BUDGET_EXHAUSTED");
  const candidateCloseRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateFindingId}/close`, {
    candidateVersionId,
    reason: "The revised Candidate Version adds the required control.",
    idempotencyKey: "integration-candidate-close-001",
    researcherConfirmed: true
  });
  assert.equal(candidateCloseRoute.statusCode, 200);
  const repeatedFindingCloseRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${repeatedFindingRoute.body.finding.id}/close`, {
    candidateVersionId: candidateV2Id,
    reason: "The repeated Finding was escalated and reviewed as blocked.",
    idempotencyKey: "integration-candidate-close-no-progress",
    researcherConfirmed: true
  });
  assert.equal(repeatedFindingCloseRoute.statusCode, 200);
  assert.equal(repeatedFindingCloseRoute.body.candidate.openFindings.length, 0);
  assert.equal(candidateCloseRoute.body.candidate.currentVersion.id, candidateV2Id);
  const candidateRetrievalRunCreated = await callApiRoute(handleApiRequest, "POST", `/api/projects/${created.project.id}/agent-runs`, {
    ...agentRunInput,
    runInstruction: "Acquire missing literature evidence for one Candidate without regressing Workflow Stages.",
    idempotencyKey: "integration-candidate-retrieval-run"
  });
  assert.equal(candidateRetrievalRunCreated.statusCode, 201, JSON.stringify(candidateRetrievalRunCreated.body));
  const candidateRetrievalRunId = candidateRetrievalRunCreated.body.run.id;
  const candidateRetrievalRunPlanned = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateRetrievalRunId}/plan`);
  const candidateRetrievalPlanApproval = candidateRetrievalRunPlanned.body.approvals.find((approval) => approval.approvalType === "run-plan");
  const candidateRetrievalPlanApproved = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${candidateRetrievalPlanApproval.id}/decision`, {
    decision: "approved",
    reason: "Approve the bounded Candidate retrieval integration Run.",
    researcherConfirmed: true
  });
  assert.equal(candidateRetrievalPlanApproved.body.run.status, "planned");
  const candidateRetrievalCandidateRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateRetrievalRunId}/candidates`, {
    projectId: created.project.id,
    stepId: candidateRetrievalPlanApproved.body.steps[0].id,
    artifactType: "finding",
    content: { summary: "The current Candidate lacks direct source evidence.", claims: [], unknowns: ["Exact catalyst evidence is missing."] },
    sourceSpanIds: [],
    createdByAgentId: "generator-integration",
    idempotencyKey: "integration-candidate-retrieval-candidate"
  });
  assert.equal(candidateRetrievalCandidateRoute.statusCode, 201, JSON.stringify(candidateRetrievalCandidateRoute.body));
  const candidateRetrievalCandidate = candidateRetrievalCandidateRoute.body.candidate;
  const candidateRetrievalVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateRetrievalCandidate.id}/verify`, {
    candidateVersionId: candidateRetrievalCandidate.currentVersion.id,
    classification: "insufficient-evidence",
    findings: [{ code: "SOURCE_EVIDENCE_REQUIRED", message: "Acquire an exact Source Span before regeneration." }],
    reason: "The Candidate requires source-grounded catalyst evidence.",
    idempotencyKey: "integration-candidate-retrieval-verify"
  });
  assert.equal(candidateRetrievalVerifyRoute.statusCode, 200, JSON.stringify(candidateRetrievalVerifyRoute.body));
  assert.equal(candidateRetrievalVerifyRoute.body.action.route, "retrieve");
  assert.equal(candidateRetrievalVerifyRoute.body.action.status, "waiting-for-adapter");
  const candidateRetrievalActionId = candidateRetrievalVerifyRoute.body.action.id;
  const candidateRetrievalExecuteRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateRetrievalActionId}/retrieve`, {
    candidateVersionId: candidateRetrievalCandidate.currentVersion.id,
    expectedRunStateVersion: candidateRetrievalPlanApproved.body.run.stateVersion,
    query: "oxidative addition catalyst",
    maxResults: 2,
    modelAssist: false,
    reason: "Acquire the exact missing source evidence through the governed Retrieval Worker.",
    idempotencyKey: "integration-candidate-retrieval-execute",
    researcherConfirmed: true
  });
  assert.equal(candidateRetrievalExecuteRoute.statusCode, 200, JSON.stringify(candidateRetrievalExecuteRoute.body));
  assert.equal(candidateRetrievalExecuteRoute.body.candidateAction.status, "awaiting-researcher");
  assert.equal(candidateRetrievalExecuteRoute.body.candidateRetrievalReturn.status, "draft-awaiting-review");
  assert.ok(candidateRetrievalExecuteRoute.body.candidateRetrievalReturn.sourceSpanIds.length > 0);
  assert.ok(candidateRetrievalExecuteRoute.body.candidateRetrievalReturn.toolInvocationIds.length > 0);
  assert.deepEqual(candidateRetrievalExecuteRoute.body.workflowStages.slice(0, 2).map((stage) => stage.status), ["completed", "ready"]);
  const candidateRetrievalReturnId = candidateRetrievalExecuteRoute.body.candidateRetrievalReturn.id;
  const candidateRetrievalApprovalRoute = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${candidateRetrievalExecuteRoute.body.candidateRetrievalReturn.approvalId}/decision`, {
    decision: "approved",
    reason: "Approve the exact Candidate-bound Source Span Return for deterministic regeneration.",
    researcherConfirmed: true
  });
  assert.equal(candidateRetrievalApprovalRoute.statusCode, 200, JSON.stringify(candidateRetrievalApprovalRoute.body));
  assert.equal(candidateRetrievalApprovalRoute.body.run.status, "waiting-for-researcher");
  const candidateRegenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateRetrievalActionId}/regenerate`, {
    candidateVersionId: candidateRetrievalCandidate.currentVersion.id,
    expectedRunStateVersion: candidateRetrievalApprovalRoute.body.run.stateVersion,
    expectedRetrievalReturnHash: candidateRetrievalExecuteRoute.body.candidateRetrievalReturn.returnHash,
    reason: "Regenerate only from the approved exact Source Spans and run fresh verification.",
    idempotencyKey: "integration-candidate-regeneration-execute",
    researcherConfirmed: true
  });
  assert.equal(candidateRegenerationRoute.statusCode, 201, JSON.stringify(candidateRegenerationRoute.body));
  assert.equal(candidateRegenerationRoute.body.candidateAction.status, "completed");
  assert.equal(candidateRegenerationRoute.body.candidateRegenerationReturn.status, "awaiting-researcher");
  assert.equal(candidateRegenerationRoute.body.freshVerificationAction.status, "awaiting-researcher");
  const regeneratedCandidate = candidateRegenerationRoute.body.candidates.find((item) => item.id === candidateRetrievalCandidate.id);
  assert.equal(regeneratedCandidate.currentVersion.version, 2);
  assert.equal(regeneratedCandidate.openFindings.length, 1);
  assert.deepEqual(regeneratedCandidate.currentVersion.sourceSpanIds, candidateRetrievalExecuteRoute.body.candidateRetrievalReturn.sourceSpanIds);
  assert.ok(regeneratedCandidate.currentVersion.content.claims.every((claim) => claim.assertionStatus === "reported" && claim.sourceSpanIds.length === 1));
  const freshCandidateActionId = candidateRegenerationRoute.body.freshVerificationAction.id;
  const freshCandidateFindingId = candidateRegenerationRoute.body.freshVerificationAction.findingId;
  const candidateRegenerationReturnId = candidateRegenerationRoute.body.candidateRegenerationReturn.id;
  const candidateSourceGeneratorDecision = candidateRegenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateRetrievalActionId);
  assert.equal(candidateSourceGeneratorDecision.status, "selected");
  assert.equal(candidateSourceGeneratorDecision.selectedProfileId, "source-grounded-finding-regenerator");
  assert.equal(candidateSourceGeneratorDecision.fallbackAllowed, false);
  assert.equal(candidateRegenerationRoute.body.candidateRegenerationReturn.generatorRoutingDecisionId, candidateSourceGeneratorDecision.id);
  const candidateFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${freshCandidateFindingId}/close`, {
    candidateVersionId: regeneratedCandidate.currentVersion.id,
    reason: "Accept the exact source-grounded regenerated Candidate after fresh Verification.",
    idempotencyKey: "integration-candidate-regeneration-review",
    researcherConfirmed: true
  });
  assert.equal(candidateFreshReviewRoute.statusCode, 200, JSON.stringify(candidateFreshReviewRoute.body));
  assert.equal(candidateFreshReviewRoute.body.action.id, freshCandidateActionId);
  assert.equal(candidateFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateFreshReviewRoute.body.candidate.openFindings.length, 0);
  assert.deepEqual(candidateRegenerationRoute.body.workflowStages.slice(0, 2).map((stage) => stage.status), ["completed", "ready"]);
  const candidateReplanRunCreated = await callApiRoute(handleApiRequest, "POST", `/api/projects/${created.project.id}/agent-runs`, {
    ...agentRunInput,
    runInstruction: "Create a bounded replacement Candidate plan without modifying Workflow state.",
    idempotencyKey: "integration-candidate-replan-run"
  });
  assert.equal(candidateReplanRunCreated.statusCode, 201, JSON.stringify(candidateReplanRunCreated.body));
  const candidateReplanRunId = candidateReplanRunCreated.body.run.id;
  const candidateReplanRunPlanned = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateReplanRunId}/plan`);
  const candidateReplanPlanApproval = candidateReplanRunPlanned.body.approvals.find((approval) => approval.approvalType === "run-plan");
  const candidateReplanPlanApproved = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${candidateReplanPlanApproval.id}/decision`, {
    decision: "approved",
    reason: "Approve the bounded Candidate Replan integration Run.",
    researcherConfirmed: true
  });
  assert.equal(candidateReplanPlanApproved.body.run.status, "planned");
  const candidateReplanCandidateRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateReplanRunId}/candidates`, {
    projectId: created.project.id,
    stepId: candidateReplanPlanApproved.body.steps[0].id,
    artifactType: "task-plan",
    content: { stages: [{ id: "old-stage" }], dependencies: [], stopConditions: [] },
    sourceSpanIds: [],
    createdByAgentId: "planner-integration",
    idempotencyKey: "integration-candidate-replan-candidate"
  });
  assert.equal(candidateReplanCandidateRoute.statusCode, 201, JSON.stringify(candidateReplanCandidateRoute.body));
  const candidateReplanCandidate = candidateReplanCandidateRoute.body.candidate;
  const candidateReplanVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateReplanCandidate.id}/verify`, {
    candidateVersionId: candidateReplanCandidate.currentVersion.id,
    classification: "major-revision",
    findings: [{ code: "SCOPE_INVALID", message: "Replace the Candidate plan without changing the approved Brief." }],
    reason: "The Candidate scope requires a complete replacement plan.",
    idempotencyKey: "integration-candidate-replan-verify"
  });
  assert.equal(candidateReplanVerifyRoute.statusCode, 200, JSON.stringify(candidateReplanVerifyRoute.body));
  assert.equal(candidateReplanVerifyRoute.body.action.route, "replan");
  assert.equal(candidateReplanVerifyRoute.body.action.status, "waiting-for-adapter");
  const candidateReplanActionId = candidateReplanVerifyRoute.body.action.id;
  const candidateReplanExecuteRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateReplanActionId}/replan`, {
    candidateVersionId: candidateReplanCandidate.currentVersion.id,
    expectedRunStateVersion: candidateReplanPlanApproved.body.run.stateVersion,
    reason: "Create an immutable exact-state Replan Return for researcher review.",
    idempotencyKey: "integration-candidate-replan-execute",
    researcherConfirmed: true
  });
  assert.equal(candidateReplanExecuteRoute.statusCode, 201, JSON.stringify(candidateReplanExecuteRoute.body));
  assert.equal(candidateReplanExecuteRoute.body.candidateAction.status, "awaiting-researcher");
  assert.equal(candidateReplanExecuteRoute.body.candidateReplanReturn.status, "draft-awaiting-review");
  assert.equal(candidateReplanExecuteRoute.body.candidateReplanReturn.plan.stages.length, 4);
  assert.equal(candidateReplanExecuteRoute.body.run.status, "planned");
  assert.equal(candidateReplanExecuteRoute.body.candidates[0].currentVersion.id, candidateReplanCandidate.currentVersion.id);
  assert.deepEqual(candidateReplanExecuteRoute.body.workflowStages.slice(0, 2).map((stage) => stage.status), ["completed", "ready"]);
  const candidateReplanReturnId = candidateReplanExecuteRoute.body.candidateReplanReturn.id;
  const candidateReplanDecisionRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateReplanActionId}/replan-decision`, {
    replanReturnId: candidateReplanReturnId,
    decision: "approved",
    expectedPlanHash: candidateReplanExecuteRoute.body.candidateReplanReturn.planHash,
    expectedVerificationHash: candidateReplanExecuteRoute.body.candidateReplanReturn.verificationHash,
    reason: "Approve the exact Replan Return for a future bounded Generator Adapter.",
    idempotencyKey: "integration-candidate-replan-decision",
    researcherConfirmed: true
  });
  assert.equal(candidateReplanDecisionRoute.statusCode, 200, JSON.stringify(candidateReplanDecisionRoute.body));
  assert.equal(candidateReplanDecisionRoute.body.candidateAction.status, "waiting-for-adapter");
  assert.equal(candidateReplanDecisionRoute.body.candidateReplanDecision.decision, "approved");
  assert.equal(candidateReplanDecisionRoute.body.run.status, "planned");
  assert.equal(candidateReplanDecisionRoute.body.candidates[0].versions.length, 1);
  const candidateReplanDecisionId = candidateReplanDecisionRoute.body.candidateReplanDecision.id;
  const candidateReplanGenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateReplanActionId}/generate-replacement`, {
    candidateVersionId: candidateReplanCandidate.currentVersion.id,
    expectedRunStateVersion: candidateReplanDecisionRoute.body.run.stateVersion,
    replanReturnId: candidateReplanReturnId,
    replanDecisionId: candidateReplanDecisionId,
    expectedReplanReturnHash: candidateReplanDecisionRoute.body.candidateReplanReturn.returnHash,
    expectedReplanDecisionHash: candidateReplanDecisionRoute.body.candidateReplanDecision.decisionHash,
    reason: "Generate the replacement Task Plan Candidate from the approved exact Replan.",
    idempotencyKey: "integration-candidate-replan-generation",
    researcherConfirmed: true
  });
  assert.equal(candidateReplanGenerationRoute.statusCode, 201, JSON.stringify(candidateReplanGenerationRoute.body));
  assert.equal(candidateReplanGenerationRoute.body.candidateAction.status, "completed");
  assert.equal(candidateReplanGenerationRoute.body.candidateReplanGenerationReturn.status, "awaiting-researcher");
  assert.equal(candidateReplanGenerationRoute.body.freshVerificationAction.status, "awaiting-researcher");
  const replacementCandidate = candidateReplanGenerationRoute.body.candidates.find((item) => item.id === candidateReplanCandidate.id);
  assert.equal(replacementCandidate.currentVersion.version, 2);
  assert.equal(replacementCandidate.openFindings.length, 1);
  assert.deepEqual(replacementCandidate.currentVersion.content.stages.map((stage) => stage.id), ["reassess-candidate-scope", "regenerate-candidate", "fresh-candidate-verification", "researcher-candidate-review"]);
  assert.equal(candidateReplanGenerationRoute.body.run.status, "planned");
  assert.deepEqual(candidateReplanGenerationRoute.body.workflowStages.slice(0, 2).map((stage) => stage.status), ["completed", "ready"]);
  const candidateReplanGenerationReturnId = candidateReplanGenerationRoute.body.candidateReplanGenerationReturn.id;
  const candidateReplanGeneratorDecision = candidateReplanGenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateReplanActionId);
  assert.equal(candidateReplanGeneratorDecision.selectedProfileId, "approved-replan-task-plan-generator");
  assert.equal(candidateReplanGeneratorDecision.fallbackAllowed, false);
  assert.equal(candidateReplanGenerationRoute.body.candidateReplanGenerationReturn.generatorRoutingDecisionId, candidateReplanGeneratorDecision.id);
  const candidateReplanFreshFindingId = candidateReplanGenerationRoute.body.freshVerificationAction.findingId;
  const candidateReplanFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateReplanFreshFindingId}/close`, {
    candidateVersionId: replacementCandidate.currentVersion.id,
    reason: "Accept the replacement Task Plan after fresh deterministic Verification.",
    idempotencyKey: "integration-candidate-replan-generation-review",
    researcherConfirmed: true
  });
  assert.equal(candidateReplanFreshReviewRoute.statusCode, 200, JSON.stringify(candidateReplanFreshReviewRoute.body));
  assert.equal(candidateReplanFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateReplanFreshReviewRoute.body.candidate.openFindings.length, 0);
  const candidateCriticalRunCreated = await callApiRoute(handleApiRequest, "POST", `/api/projects/${created.project.id}/agent-runs`, {
    ...agentRunInput,
    runInstruction: "Discard and replace one critically flawed Task Plan Candidate from authoritative state.",
    idempotencyKey: "integration-candidate-critical-run"
  });
  assert.equal(candidateCriticalRunCreated.statusCode, 201, JSON.stringify(candidateCriticalRunCreated.body));
  const candidateCriticalRunId = candidateCriticalRunCreated.body.run.id;
  const candidateCriticalRunPlanned = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateCriticalRunId}/plan`);
  const candidateCriticalPlanApproval = candidateCriticalRunPlanned.body.approvals.find((approval) => approval.approvalType === "run-plan");
  const candidateCriticalPlanApproved = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${candidateCriticalPlanApproval.id}/decision`, {
    decision: "approved",
    reason: "Approve the bounded critical replacement integration Run.",
    researcherConfirmed: true
  });
  const candidateCriticalCandidateRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateCriticalRunId}/candidates`, {
    projectId: created.project.id,
    stepId: candidateCriticalPlanApproved.body.steps[0].id,
    artifactType: "task-plan",
    content: { flawedMarker: "must-not-survive", stages: [{ id: "invalid" }] },
    sourceSpanIds: [],
    createdByAgentId: "planner-integration",
    idempotencyKey: "integration-candidate-critical-candidate"
  });
  assert.equal(candidateCriticalCandidateRoute.statusCode, 201, JSON.stringify(candidateCriticalCandidateRoute.body));
  const candidateCriticalCandidate = candidateCriticalCandidateRoute.body.candidate;
  const candidateCriticalVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateCriticalCandidate.id}/verify`, {
    candidateVersionId: candidateCriticalCandidate.currentVersion.id,
    classification: "critically-flawed",
    findings: [{ code: "PLAN_CORE_INVALID", message: "Discard this Candidate plan instead of revising it." }],
    reason: "The Candidate plan is critically flawed and cannot be reused.",
    idempotencyKey: "integration-candidate-critical-verify"
  });
  assert.equal(candidateCriticalVerifyRoute.statusCode, 200, JSON.stringify(candidateCriticalVerifyRoute.body));
  assert.equal(candidateCriticalVerifyRoute.body.action.route, "regenerate");
  assert.equal(candidateCriticalVerifyRoute.body.action.status, "waiting-for-adapter");
  const candidateCriticalActionId = candidateCriticalVerifyRoute.body.action.id;
  const candidateCriticalGenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateCriticalActionId}/generate-critical-replacement`, {
    candidateVersionId: candidateCriticalCandidate.currentVersion.id,
    expectedRunStateVersion: candidateCriticalPlanApproved.body.run.stateVersion,
    reason: "Discard the flawed content and rebuild only from the approved Brief and Workflow.",
    idempotencyKey: "integration-candidate-critical-generation",
    researcherConfirmed: true
  });
  assert.equal(candidateCriticalGenerationRoute.statusCode, 201, JSON.stringify(candidateCriticalGenerationRoute.body));
  assert.equal(candidateCriticalGenerationRoute.body.candidateAction.status, "completed");
  assert.equal(candidateCriticalGenerationRoute.body.candidateCriticalGenerationReturn.status, "awaiting-researcher");
  assert.equal(candidateCriticalGenerationRoute.body.freshVerificationAction.status, "awaiting-researcher");
  const criticalReplacementCandidate = candidateCriticalGenerationRoute.body.candidates.find((item) => item.id === candidateCriticalCandidate.id);
  assert.equal(criticalReplacementCandidate.currentVersion.version, 2);
  assert.equal(criticalReplacementCandidate.currentVersion.changedFields[0], "__fullReplacement__");
  assert.equal("flawedMarker" in criticalReplacementCandidate.currentVersion.content, false);
  assert.equal(criticalReplacementCandidate.currentVersion.content.sourceCandidateContentUsed, false);
  assert.equal(criticalReplacementCandidate.openFindings.length, 1);
  assert.equal(candidateCriticalGenerationRoute.body.run.status, "planned");
  assert.deepEqual(candidateCriticalGenerationRoute.body.workflowStages.slice(0, 2).map((stage) => stage.status), ["completed", "ready"]);
  const candidateCriticalGenerationReturnId = candidateCriticalGenerationRoute.body.candidateCriticalGenerationReturn.id;
  const candidateCriticalGeneratorDecision = candidateCriticalGenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateCriticalActionId);
  assert.equal(candidateCriticalGeneratorDecision.selectedProfileId, "critical-task-plan-generator");
  assert.equal(candidateCriticalGeneratorDecision.fallbackAllowed, false);
  assert.equal(candidateCriticalGenerationRoute.body.candidateCriticalGenerationReturn.generatorRoutingDecisionId, candidateCriticalGeneratorDecision.id);
  const candidateCriticalFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateCriticalGenerationRoute.body.freshVerificationAction.findingId}/close`, {
    candidateVersionId: criticalReplacementCandidate.currentVersion.id,
    reason: "Accept the full replacement Candidate after fresh deterministic Verification.",
    idempotencyKey: "integration-candidate-critical-review",
    researcherConfirmed: true
  });
  assert.equal(candidateCriticalFreshReviewRoute.statusCode, 200, JSON.stringify(candidateCriticalFreshReviewRoute.body));
  assert.equal(candidateCriticalFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateCriticalFreshReviewRoute.body.candidate.openFindings.length, 0);
  const candidateEvidenceRunCreated = await callApiRoute(handleApiRequest, "POST", `/api/projects/${created.project.id}/agent-runs`, {
    ...agentRunInput,
    runInstruction: "Replace one critically flawed Evidence Draft from exact local Source quotes.",
    idempotencyKey: "integration-candidate-evidence-run"
  });
  const candidateEvidenceRunId = candidateEvidenceRunCreated.body.run.id;
  const candidateEvidenceRunPlanned = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateEvidenceRunId}/plan`);
  const candidateEvidencePlanApproval = candidateEvidenceRunPlanned.body.approvals.find((approval) => approval.approvalType === "run-plan");
  const candidateEvidencePlanApproved = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${candidateEvidencePlanApproval.id}/decision`, { decision: "approved", reason: "Approve the Evidence replacement integration Run.", researcherConfirmed: true });
  const exactEvidenceQuote = "Palladium catalyst afforded the desired product in 82 percent yield.";
  const candidateEvidenceCandidateRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateEvidenceRunId}/candidates`, {
    projectId: created.project.id,
    stepId: candidateEvidencePlanApproved.body.steps[0].id,
    artifactType: "evidence-draft",
    content: { title: "Flawed evidence", summary: "Unsupported broad conclusion", limitations: [], sourceCitations: [{ sourceSpanId: `${literatureDocument.id}:p1`, documentId: literatureDocument.id, pageNumber: 1, quote: exactEvidenceQuote }] },
    sourceSpanIds: [`${literatureDocument.id}:p1`],
    createdByAgentId: "evidence-agent-integration",
    idempotencyKey: "integration-candidate-evidence-candidate"
  });
  const candidateEvidenceCandidate = candidateEvidenceCandidateRoute.body.candidate;
  const candidateEvidenceVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateEvidenceCandidate.id}/verify`, {
    candidateVersionId: candidateEvidenceCandidate.currentVersion.id,
    classification: "critically-flawed",
    findings: [{ code: "EVIDENCE_CONCLUSION_INVALID", message: "Discard unsupported narrative and retain only exact reported quotes." }],
    reason: "The Evidence Draft contains an unsupported conclusion.",
    idempotencyKey: "integration-candidate-evidence-verify"
  });
  const candidateEvidenceActionId = candidateEvidenceVerifyRoute.body.action.id;
  const candidateEvidenceGenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateEvidenceActionId}/generate-critical-replacement`, {
    candidateVersionId: candidateEvidenceCandidate.currentVersion.id,
    expectedRunStateVersion: candidateEvidencePlanApproved.body.run.stateVersion,
    reason: "Rebuild the Evidence Draft only from exact verified PDF text.",
    idempotencyKey: "integration-candidate-evidence-generation",
    researcherConfirmed: true
  });
  assert.equal(candidateEvidenceGenerationRoute.statusCode, 201, JSON.stringify(candidateEvidenceGenerationRoute.body));
  const evidenceReplacement = candidateEvidenceGenerationRoute.body.candidates.find((item) => item.id === candidateEvidenceCandidate.id);
  assert.equal(evidenceReplacement.currentVersion.version, 2);
  assert.equal(evidenceReplacement.currentVersion.content.sourceCitations[0].assertionStatus, "reported");
  assert.equal(evidenceReplacement.currentVersion.content.sourceCitations[0].quote, exactEvidenceQuote);
  assert.equal(evidenceReplacement.currentVersion.content.summary.includes("Unsupported broad conclusion"), false);
  assert.equal(candidateEvidenceGenerationRoute.body.candidateCriticalGenerationReturn.artifactType, "evidence-draft");
  assert.deepEqual(candidateEvidenceGenerationRoute.body.candidateCriticalGenerationReturn.sourceSpanIds, [`${literatureDocument.id}:p1`]);
  const candidateEvidenceGeneratorDecision = candidateEvidenceGenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateEvidenceActionId);
  assert.equal(candidateEvidenceGeneratorDecision.selectedProfileId, "critical-evidence-draft-generator");
  assert.equal(candidateEvidenceGenerationRoute.body.candidateCriticalGenerationReturn.generatorRoutingDecisionId, candidateEvidenceGeneratorDecision.id);
  const candidateEvidenceFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateEvidenceGenerationRoute.body.freshVerificationAction.findingId}/close`, {
    candidateVersionId: evidenceReplacement.currentVersion.id,
    reason: "Accept the exact-source Evidence replacement after fresh Verification.",
    idempotencyKey: "integration-candidate-evidence-review",
    researcherConfirmed: true
  });
  assert.equal(candidateEvidenceFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateEvidenceFreshReviewRoute.body.candidate.openFindings.length, 0);
  const candidateEvidenceMajorVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateEvidenceCandidate.id}/verify`, {
    candidateVersionId: evidenceReplacement.currentVersion.id,
    classification: "major-revision",
    findings: [{ code: "EVIDENCE_SCOPE_REPLAN_REQUIRED", message: "Replan the Evidence narrative while preserving the exact Source set." }],
    reason: "The source-grounded Evidence Draft requires a bounded narrative replan.",
    idempotencyKey: "integration-candidate-evidence-major-verify"
  });
  assert.equal(candidateEvidenceMajorVerifyRoute.body.action.route, "replan");
  const candidateEvidenceReplanActionId = candidateEvidenceMajorVerifyRoute.body.action.id;
  const candidateEvidenceReplanRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateEvidenceReplanActionId}/replan`, {
    candidateVersionId: evidenceReplacement.currentVersion.id,
    expectedRunStateVersion: candidateEvidenceGenerationRoute.body.run.stateVersion,
    reason: "Create an exact-state Evidence Replan for researcher review.",
    idempotencyKey: "integration-candidate-evidence-replan",
    researcherConfirmed: true
  });
  assert.equal(candidateEvidenceReplanRoute.body.candidateReplanReturn.plan.artifactType, "evidence-draft");
  const candidateEvidenceReplanDecisionRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateEvidenceReplanActionId}/replan-decision`, {
    replanReturnId: candidateEvidenceReplanRoute.body.candidateReplanReturn.id,
    decision: "approved",
    expectedPlanHash: candidateEvidenceReplanRoute.body.candidateReplanReturn.planHash,
    expectedVerificationHash: candidateEvidenceReplanRoute.body.candidateReplanReturn.verificationHash,
    reason: "Approve the exact Evidence Replan for source-grounded regeneration.",
    idempotencyKey: "integration-candidate-evidence-replan-decision",
    researcherConfirmed: true
  });
  const candidateEvidenceReplanGenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateEvidenceReplanActionId}/generate-replacement`, {
    candidateVersionId: evidenceReplacement.currentVersion.id,
    expectedRunStateVersion: candidateEvidenceReplanDecisionRoute.body.run.stateVersion,
    replanReturnId: candidateEvidenceReplanDecisionRoute.body.candidateReplanReturn.id,
    replanDecisionId: candidateEvidenceReplanDecisionRoute.body.candidateReplanDecision.id,
    expectedReplanReturnHash: candidateEvidenceReplanDecisionRoute.body.candidateReplanReturn.returnHash,
    expectedReplanDecisionHash: candidateEvidenceReplanDecisionRoute.body.candidateReplanDecision.decisionHash,
    reason: "Generate the Evidence replacement only from the approved Replan and exact Source set.",
    idempotencyKey: "integration-candidate-evidence-replan-generation",
    researcherConfirmed: true
  });
  assert.equal(candidateEvidenceReplanGenerationRoute.statusCode, 201, JSON.stringify(candidateEvidenceReplanGenerationRoute.body));
  const evidenceReplanReplacement = candidateEvidenceReplanGenerationRoute.body.candidates.find((item) => item.id === candidateEvidenceCandidate.id);
  assert.equal(evidenceReplanReplacement.currentVersion.version, 3);
  assert.equal(evidenceReplanReplacement.currentVersion.content.sourceCitations[0].quote, exactEvidenceQuote);
  assert.equal(evidenceReplanReplacement.currentVersion.content.sourceCitations[0].assertionStatus, "reported");
  assert.equal(evidenceReplanReplacement.currentVersion.content.limitations.length, 2);
  assert.equal(candidateEvidenceReplanGenerationRoute.body.candidateReplanGenerationReturn.artifactType, "evidence-draft");
  assert.deepEqual(candidateEvidenceReplanGenerationRoute.body.candidateReplanGenerationReturn.sourceSpanIds, [`${literatureDocument.id}:p1`]);
  const candidateEvidenceReplanGeneratorDecision = candidateEvidenceReplanGenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateEvidenceReplanActionId);
  assert.equal(candidateEvidenceReplanGeneratorDecision.selectedProfileId, "approved-replan-evidence-draft-generator");
  assert.equal(candidateEvidenceReplanGenerationRoute.body.candidateReplanGenerationReturn.generatorRoutingDecisionId, candidateEvidenceReplanGeneratorDecision.id);
  const candidateEvidenceReplanFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateEvidenceReplanGenerationRoute.body.freshVerificationAction.findingId}/close`, {
    candidateVersionId: evidenceReplanReplacement.currentVersion.id,
    reason: "Accept the replanned exact-source Evidence replacement after fresh Verification.",
    idempotencyKey: "integration-candidate-evidence-replan-review",
    researcherConfirmed: true
  });
  assert.equal(candidateEvidenceReplanFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateEvidenceReplanFreshReviewRoute.body.candidate.openFindings.length, 0);
  const candidateEvidenceRetrievalVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateEvidenceCandidate.id}/verify`, {
    candidateVersionId: evidenceReplanReplacement.currentVersion.id,
    classification: "insufficient-evidence",
    findings: [{ code: "EVIDENCE_ADDITIONAL_SOURCE_REQUIRED", message: "Acquire additional exact Source Spans before the next Evidence revision." }],
    reason: "The Evidence Draft needs an approved Retrieval Return.",
    idempotencyKey: "integration-candidate-evidence-retrieval-verify"
  });
  assert.equal(candidateEvidenceRetrievalVerifyRoute.body.action.route, "retrieve");
  const candidateEvidenceRetrievalActionId = candidateEvidenceRetrievalVerifyRoute.body.action.id;
  const candidateEvidenceRetrievalExecuteRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateEvidenceRetrievalActionId}/retrieve`, {
    candidateVersionId: evidenceReplanReplacement.currentVersion.id,
    expectedRunStateVersion: candidateEvidenceReplanGenerationRoute.body.run.stateVersion,
    query: "oxidative addition catalyst",
    maxResults: 2,
    modelAssist: false,
    reason: "Acquire additional exact Evidence Source Spans through the governed local Retrieval Worker.",
    idempotencyKey: "integration-candidate-evidence-retrieval",
    researcherConfirmed: true
  });
  assert.equal(candidateEvidenceRetrievalExecuteRoute.statusCode, 200, JSON.stringify(candidateEvidenceRetrievalExecuteRoute.body));
  assert.ok(candidateEvidenceRetrievalExecuteRoute.body.candidateRetrievalReturn.sourceSpanIds.length > 0);
  const candidateEvidenceRetrievalApprovalRoute = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${candidateEvidenceRetrievalExecuteRoute.body.candidateRetrievalReturn.approvalId}/decision`, {
    decision: "approved",
    reason: "Approve the exact Candidate-bound Source Return for Evidence regeneration.",
    researcherConfirmed: true
  });
  const candidateEvidenceRetrievalRegenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateEvidenceRetrievalActionId}/regenerate`, {
    candidateVersionId: evidenceReplanReplacement.currentVersion.id,
    expectedRunStateVersion: candidateEvidenceRetrievalApprovalRoute.body.run.stateVersion,
    expectedRetrievalReturnHash: candidateEvidenceRetrievalExecuteRoute.body.candidateRetrievalReturn.returnHash,
    reason: "Regenerate Evidence only from the approved exact Retrieval Return.",
    idempotencyKey: "integration-candidate-evidence-retrieval-regeneration",
    researcherConfirmed: true
  });
  assert.equal(candidateEvidenceRetrievalRegenerationRoute.statusCode, 201, JSON.stringify(candidateEvidenceRetrievalRegenerationRoute.body));
  const evidenceRetrievalReplacement = candidateEvidenceRetrievalRegenerationRoute.body.candidates.find((item) => item.id === candidateEvidenceCandidate.id);
  assert.equal(evidenceRetrievalReplacement.currentVersion.version, 4);
  assert.deepEqual(evidenceRetrievalReplacement.currentVersion.sourceSpanIds, candidateEvidenceRetrievalExecuteRoute.body.candidateRetrievalReturn.sourceSpanIds);
  assert.ok(evidenceRetrievalReplacement.currentVersion.content.sourceCitations.every((citation) => citation.assertionStatus === "reported" && citation.quote));
  assert.equal(evidenceRetrievalReplacement.currentVersion.content.limitations.length, 2);
  assert.equal(candidateEvidenceRetrievalRegenerationRoute.body.candidateRegenerationReturn.artifactType, "evidence-draft");
  const candidateEvidenceRetrievalGeneratorDecision = candidateEvidenceRetrievalRegenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateEvidenceRetrievalActionId);
  assert.equal(candidateEvidenceRetrievalGeneratorDecision.selectedProfileId, "source-grounded-evidence-draft-regenerator");
  assert.equal(candidateEvidenceRetrievalRegenerationRoute.body.candidateRegenerationReturn.generatorRoutingDecisionId, candidateEvidenceRetrievalGeneratorDecision.id);
  const evidenceRetrievalQuote = evidenceRetrievalReplacement.currentVersion.content.sourceCitations[0].quote;
  const candidateEvidenceRetrievalFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateEvidenceRetrievalRegenerationRoute.body.freshVerificationAction.findingId}/close`, {
    candidateVersionId: evidenceRetrievalReplacement.currentVersion.id,
    reason: "Accept the Retrieval-regenerated exact-source Evidence Draft after fresh Verification.",
    idempotencyKey: "integration-candidate-evidence-retrieval-review",
    researcherConfirmed: true
  });
  assert.equal(candidateEvidenceRetrievalFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateEvidenceRetrievalFreshReviewRoute.body.candidate.openFindings.length, 0);
  const candidateStructuredRunCreated = await callApiRoute(handleApiRequest, "POST", `/api/projects/${created.project.id}/agent-runs`, {
    ...agentRunInput,
    runInstruction: "Replace one critically flawed Structured Extraction without guessing molecular structures.",
    idempotencyKey: "integration-candidate-structured-run"
  });
  const candidateStructuredRunId = candidateStructuredRunCreated.body.run.id;
  const candidateStructuredRunPlanned = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateStructuredRunId}/plan`);
  const candidateStructuredPlanApproval = candidateStructuredRunPlanned.body.approvals.find((approval) => approval.approvalType === "run-plan");
  const candidateStructuredPlanApproved = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${candidateStructuredPlanApproval.id}/decision`, { decision: "approved", reason: "Approve the Structured replacement integration Run.", researcherConfirmed: true });
  const candidateStructuredCandidateRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateStructuredRunId}/candidates`, {
    projectId: created.project.id,
    stepId: candidateStructuredPlanApproved.body.steps[0].id,
    artifactType: "structured-extraction",
    content: { components: [{ role: "substrate", rawSmiles: "invented-structure" }], conditions: [], unknowns: [], sourceCitations: [{ sourceSpanId: `${literatureDocument.id}:p1`, documentId: literatureDocument.id, pageNumber: 1, quote: exactEvidenceQuote }] },
    sourceSpanIds: [`${literatureDocument.id}:p1`],
    createdByAgentId: "chemistry-extractor-integration",
    idempotencyKey: "integration-candidate-structured-candidate"
  });
  const candidateStructuredCandidate = candidateStructuredCandidateRoute.body.candidate;
  const candidateStructuredVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateStructuredCandidate.id}/verify`, {
    candidateVersionId: candidateStructuredCandidate.currentVersion.id,
    classification: "critically-flawed",
    findings: [{ code: "STRUCTURE_NOT_SOURCE_GROUNDED", message: "Discard the invented molecular structure and re-extract exact reported fields." }],
    reason: "The Structured Extraction contains an invented substrate structure.",
    idempotencyKey: "integration-candidate-structured-verify"
  });
  const candidateStructuredActionId = candidateStructuredVerifyRoute.body.action.id;
  const candidateStructuredGenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateStructuredActionId}/generate-critical-replacement`, {
    candidateVersionId: candidateStructuredCandidate.currentVersion.id,
    expectedRunStateVersion: candidateStructuredPlanApproved.body.run.stateVersion,
    reason: "Rebuild only through the deterministic Chemistry Extractor and field-level Citation Verifier.",
    idempotencyKey: "integration-candidate-structured-generation",
    researcherConfirmed: true
  });
  assert.equal(candidateStructuredGenerationRoute.statusCode, 201, JSON.stringify(candidateStructuredGenerationRoute.body));
  const structuredReplacement = candidateStructuredGenerationRoute.body.candidates.find((item) => item.id === candidateStructuredCandidate.id);
  assert.equal(structuredReplacement.currentVersion.version, 2);
  assert.deepEqual(structuredReplacement.currentVersion.content.components, []);
  assert.ok(structuredReplacement.currentVersion.content.unknowns.includes("substrate-smiles"));
  assert.ok(structuredReplacement.currentVersion.content.unknowns.includes("product-smiles"));
  assert.ok(structuredReplacement.currentVersion.content.citationReports.every((report) => report.status === "passed"));
  assert.equal(candidateStructuredGenerationRoute.body.candidateCriticalGenerationReturn.artifactType, "structured-extraction");
  const candidateStructuredGeneratorDecision = candidateStructuredGenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateStructuredActionId);
  assert.equal(candidateStructuredGeneratorDecision.selectedProfileId, "critical-structured-extraction-generator");
  assert.equal(candidateStructuredGenerationRoute.body.candidateCriticalGenerationReturn.generatorRoutingDecisionId, candidateStructuredGeneratorDecision.id);
  const candidateStructuredFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateStructuredGenerationRoute.body.freshVerificationAction.findingId}/close`, {
    candidateVersionId: structuredReplacement.currentVersion.id,
    reason: "Accept the freshly verified Structured Extraction with explicit unknown structures.",
    idempotencyKey: "integration-candidate-structured-review",
    researcherConfirmed: true
  });
  assert.equal(candidateStructuredFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateStructuredFreshReviewRoute.body.candidate.openFindings.length, 0);
  const candidateStructuredReplanRunCreated = await callApiRoute(handleApiRequest, "POST", `/api/projects/${created.project.id}/agent-runs`, {
    ...agentRunInput,
    runInstruction: "Replan one Structured Extraction and rerun deterministic extraction without permission expansion.",
    idempotencyKey: "integration-candidate-structured-replan-run"
  });
  const candidateStructuredReplanRunId = candidateStructuredReplanRunCreated.body.run.id;
  const candidateStructuredReplanRunPlanned = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateStructuredReplanRunId}/plan`);
  const candidateStructuredReplanPlanApproval = candidateStructuredReplanRunPlanned.body.approvals.find((approval) => approval.approvalType === "run-plan");
  const candidateStructuredReplanPlanApproved = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${candidateStructuredReplanPlanApproval.id}/decision`, { decision: "approved", reason: "Approve the Structured Replan integration Run.", researcherConfirmed: true });
  const candidateStructuredReplanCandidateRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateStructuredReplanRunId}/candidates`, {
    projectId: created.project.id,
    stepId: candidateStructuredReplanPlanApproved.body.steps[0].id,
    artifactType: "structured-extraction",
    content: { components: [{ role: "substrate", rawSmiles: "invented-structure" }], conditions: [], unknowns: [], sourceCitations: [{ sourceSpanId: `${literatureDocument.id}:p1`, documentId: literatureDocument.id, pageNumber: 1, quote: exactEvidenceQuote }] },
    sourceSpanIds: [`${literatureDocument.id}:p1`],
    createdByAgentId: "chemistry-extractor-integration",
    idempotencyKey: "integration-candidate-structured-replan-candidate"
  });
  const candidateStructuredReplanCandidate = candidateStructuredReplanCandidateRoute.body.candidate;
  const candidateStructuredMajorVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateStructuredReplanCandidate.id}/verify`, {
    candidateVersionId: candidateStructuredReplanCandidate.currentVersion.id,
    classification: "major-revision",
    findings: [{ code: "STRUCTURED_SCOPE_REPLAN_REQUIRED", message: "Replan and rerun source-bound structured extraction." }],
    reason: "The Structured Candidate needs a full deterministic replan.",
    idempotencyKey: "integration-candidate-structured-replan-verify"
  });
  const candidateStructuredReplanActionId = candidateStructuredMajorVerifyRoute.body.action.id;
  const candidateStructuredReplanRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateStructuredReplanActionId}/replan`, {
    candidateVersionId: candidateStructuredReplanCandidate.currentVersion.id,
    expectedRunStateVersion: candidateStructuredReplanPlanApproved.body.run.stateVersion,
    reason: "Create the exact-state Structured Replan for researcher review.",
    idempotencyKey: "integration-candidate-structured-replan",
    researcherConfirmed: true
  });
  assert.equal(candidateStructuredReplanRoute.body.candidateReplanReturn.plan.artifactType, "structured-extraction");
  const candidateStructuredReplanDecisionRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateStructuredReplanActionId}/replan-decision`, {
    replanReturnId: candidateStructuredReplanRoute.body.candidateReplanReturn.id,
    decision: "approved",
    expectedPlanHash: candidateStructuredReplanRoute.body.candidateReplanReturn.planHash,
    expectedVerificationHash: candidateStructuredReplanRoute.body.candidateReplanReturn.verificationHash,
    reason: "Approve the exact Structured Replan for deterministic regeneration.",
    idempotencyKey: "integration-candidate-structured-replan-decision",
    researcherConfirmed: true
  });
  const candidateStructuredReplanGenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateStructuredReplanActionId}/generate-replacement`, {
    candidateVersionId: candidateStructuredReplanCandidate.currentVersion.id,
    expectedRunStateVersion: candidateStructuredReplanDecisionRoute.body.run.stateVersion,
    replanReturnId: candidateStructuredReplanDecisionRoute.body.candidateReplanReturn.id,
    replanDecisionId: candidateStructuredReplanDecisionRoute.body.candidateReplanDecision.id,
    expectedReplanReturnHash: candidateStructuredReplanDecisionRoute.body.candidateReplanReturn.returnHash,
    expectedReplanDecisionHash: candidateStructuredReplanDecisionRoute.body.candidateReplanDecision.decisionHash,
    reason: "Generate the Structured replacement only from approved Replan and exact Sources.",
    idempotencyKey: "integration-candidate-structured-replan-generation",
    researcherConfirmed: true
  });
  assert.equal(candidateStructuredReplanGenerationRoute.statusCode, 201, JSON.stringify(candidateStructuredReplanGenerationRoute.body));
  const structuredReplanReplacement = candidateStructuredReplanGenerationRoute.body.candidates.find((item) => item.id === candidateStructuredReplanCandidate.id);
  assert.equal(structuredReplanReplacement.currentVersion.version, 2);
  assert.deepEqual(structuredReplanReplacement.currentVersion.content.components, []);
  assert.ok(structuredReplanReplacement.currentVersion.content.unknowns.includes("substrate-smiles"));
  assert.ok(structuredReplanReplacement.currentVersion.content.citationReports.every((report) => report.status === "passed"));
  assert.equal(candidateStructuredReplanGenerationRoute.body.candidateReplanGenerationReturn.artifactType, "structured-extraction");
  const candidateStructuredReplanGeneratorDecision = candidateStructuredReplanGenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateStructuredReplanActionId);
  assert.equal(candidateStructuredReplanGeneratorDecision.selectedProfileId, "approved-replan-structured-extraction-generator");
  assert.equal(candidateStructuredReplanGenerationRoute.body.candidateReplanGenerationReturn.generatorRoutingDecisionId, candidateStructuredReplanGeneratorDecision.id);
  const candidateStructuredReplanFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateStructuredReplanGenerationRoute.body.freshVerificationAction.findingId}/close`, {
    candidateVersionId: structuredReplanReplacement.currentVersion.id,
    reason: "Accept the replanned Structured Extraction with explicit unknowns.",
    idempotencyKey: "integration-candidate-structured-replan-review",
    researcherConfirmed: true
  });
  assert.equal(candidateStructuredReplanFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateStructuredReplanFreshReviewRoute.body.candidate.openFindings.length, 0);
  const candidateStructuredRetrievalRunCreated = await callApiRoute(handleApiRequest, "POST", `/api/projects/${created.project.id}/agent-runs`, {
    ...agentRunInput,
    runInstruction: "Acquire missing Sources and regenerate one Structured Extraction through governed retrieval.",
    idempotencyKey: "integration-candidate-structured-retrieval-run"
  });
  const candidateStructuredRetrievalRunId = candidateStructuredRetrievalRunCreated.body.run.id;
  const candidateStructuredRetrievalRunPlanned = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateStructuredRetrievalRunId}/plan`);
  const candidateStructuredRetrievalPlanApproval = candidateStructuredRetrievalRunPlanned.body.approvals.find((approval) => approval.approvalType === "run-plan");
  const candidateStructuredRetrievalPlanApproved = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${candidateStructuredRetrievalPlanApproval.id}/decision`, { decision: "approved", reason: "Approve the Structured Retrieval integration Run.", researcherConfirmed: true });
  const candidateStructuredRetrievalCandidateRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateStructuredRetrievalRunId}/candidates`, {
    projectId: created.project.id,
    stepId: candidateStructuredRetrievalPlanApproved.body.steps[0].id,
    artifactType: "structured-extraction",
    content: { components: [], conditions: [], unknowns: ["source-required"] },
    sourceSpanIds: [],
    createdByAgentId: "chemistry-extractor-integration",
    idempotencyKey: "integration-candidate-structured-retrieval-candidate"
  });
  const candidateStructuredRetrievalCandidate = candidateStructuredRetrievalCandidateRoute.body.candidate;
  const candidateStructuredRetrievalVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateStructuredRetrievalCandidate.id}/verify`, {
    candidateVersionId: candidateStructuredRetrievalCandidate.currentVersion.id,
    classification: "insufficient-evidence",
    findings: [{ code: "STRUCTURED_SOURCE_REQUIRED", message: "Acquire exact Source Spans before structured extraction." }],
    reason: "The Structured Candidate has no source evidence.",
    idempotencyKey: "integration-candidate-structured-retrieval-verify"
  });
  const candidateStructuredRetrievalActionId = candidateStructuredRetrievalVerifyRoute.body.action.id;
  const candidateStructuredRetrievalExecuteRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateStructuredRetrievalActionId}/retrieve`, {
    candidateVersionId: candidateStructuredRetrievalCandidate.currentVersion.id,
    expectedRunStateVersion: candidateStructuredRetrievalPlanApproved.body.run.stateVersion,
    query: "oxidative addition catalyst",
    maxResults: 2,
    modelAssist: false,
    reason: "Acquire exact Sources through the governed local Retrieval Worker.",
    idempotencyKey: "integration-candidate-structured-retrieval",
    researcherConfirmed: true
  });
  assert.ok(candidateStructuredRetrievalExecuteRoute.body.candidateRetrievalReturn.sourceSpanIds.length > 0);
  const candidateStructuredRetrievalApprovalRoute = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${candidateStructuredRetrievalExecuteRoute.body.candidateRetrievalReturn.approvalId}/decision`, {
    decision: "approved",
    reason: "Approve the exact Retrieval Return for Structured regeneration.",
    researcherConfirmed: true
  });
  const candidateStructuredRetrievalGenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateStructuredRetrievalActionId}/regenerate`, {
    candidateVersionId: candidateStructuredRetrievalCandidate.currentVersion.id,
    expectedRunStateVersion: candidateStructuredRetrievalApprovalRoute.body.run.stateVersion,
    expectedRetrievalReturnHash: candidateStructuredRetrievalExecuteRoute.body.candidateRetrievalReturn.returnHash,
    reason: "Regenerate Structured Extraction only from the approved Retrieval Return.",
    idempotencyKey: "integration-candidate-structured-retrieval-generation",
    researcherConfirmed: true
  });
  assert.equal(candidateStructuredRetrievalGenerationRoute.statusCode, 201, JSON.stringify(candidateStructuredRetrievalGenerationRoute.body));
  const structuredRetrievalReplacement = candidateStructuredRetrievalGenerationRoute.body.candidates.find((item) => item.id === candidateStructuredRetrievalCandidate.id);
  assert.equal(structuredRetrievalReplacement.currentVersion.version, 2);
  assert.deepEqual(structuredRetrievalReplacement.currentVersion.sourceSpanIds, candidateStructuredRetrievalExecuteRoute.body.candidateRetrievalReturn.sourceSpanIds);
  assert.deepEqual(structuredRetrievalReplacement.currentVersion.content.components, []);
  assert.ok(structuredRetrievalReplacement.currentVersion.content.unknowns.includes("substrate-smiles"));
  assert.ok(structuredRetrievalReplacement.currentVersion.content.citationReports.every((report) => report.status === "passed"));
  assert.equal(candidateStructuredRetrievalGenerationRoute.body.candidateRegenerationReturn.artifactType, "structured-extraction");
  const candidateStructuredRetrievalGeneratorDecision = candidateStructuredRetrievalGenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateStructuredRetrievalActionId);
  assert.equal(candidateStructuredRetrievalGeneratorDecision.selectedProfileId, "source-grounded-structured-extraction-regenerator");
  assert.equal(candidateStructuredRetrievalGenerationRoute.body.candidateRegenerationReturn.generatorRoutingDecisionId, candidateStructuredRetrievalGeneratorDecision.id);
  const candidateStructuredRetrievalFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateStructuredRetrievalGenerationRoute.body.freshVerificationAction.findingId}/close`, {
    candidateVersionId: structuredRetrievalReplacement.currentVersion.id,
    reason: "Accept the Retrieval-regenerated Structured Extraction after fresh Verification.",
    idempotencyKey: "integration-candidate-structured-retrieval-review",
    researcherConfirmed: true
  });
  assert.equal(candidateStructuredRetrievalFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateStructuredRetrievalFreshReviewRoute.body.candidate.openFindings.length, 0);
  const entropyAuditRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/entropy-audits`, {
    resources: [
      { id: "BR-ABANDONED-001", category: "abandoned-branch", severity: 1, evidenceEventIds: ["EV-1"] },
      { id: "CAP-EXPANSION-001", category: "permission-expansion", severity: 3 }
    ],
    baseline: { findingCount: 0 },
    reason: "Audit bounded Candidate and capability residue.",
    idempotencyKey: "integration-entropy-audit-001"
  });
  assert.equal(entropyAuditRoute.statusCode, 201);
  assert.equal(entropyAuditRoute.body.audit.status, "review-required");
  const interventionRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/interventions`, {
    stepId: recoveryStepId,
    interventionType: "corrected-source-selection",
    reason: "Researcher corrected an unrelated Source selection.",
    avoidable: true,
    burdenLevel: 1,
    burdenMinutes: 4,
    harnessGap: "retrieval-routing",
    changedResourceIds: ["SRC-1"],
    idempotencyKey: "integration-intervention-001"
  });
  assert.equal(interventionRoute.statusCode, 201);
  assert.equal(interventionRoute.body.intervention.avoidable, true);
  const completionRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/completion`, {
    resourceState: { activeCapabilities: 0, activeSkills: 0, activeSandboxes: 0, activeTokens: 0, activeBranches: 0, avoidableInterventionCount: 1 },
    outcomeRecordHash: "sha256:integration-outcome-record",
    environment: { harnessVersion: "integration-harness-v1", migrations: ["053", "054"] },
    reason: "Record the current completion gate assessment and Episode Package.",
    idempotencyKey: "integration-completion-001"
  });
  assert.equal(completionRoute.statusCode, 200);
  assert.equal(completionRoute.body.completion.eligible, false);
  assert.ok(completionRoute.body.completion.reasons.includes("HIGH_RISK_ENTROPY"));
  assert.ok(completionRoute.body.completion.reasons.includes("APPROVALS_PENDING") || completionRoute.body.completion.reasons.includes("OUTCOME_RECORD_MISSING") || completionRoute.body.completion.reasons.includes("REQUIREMENTS_UNRESOLVED"));
  assert.equal(completionRoute.body.episode.packageVersion, "episode-package-v1");
  const runAfterEntropyCompletion = await callApiRoute(
    handleApiRequest,
    "GET",
    `/api/agent-runs/${agentRunId}`
  );
  let cleanupAudit = runAfterEntropyCompletion.body.entropyAudits.at(-1);
  const cleanupEntropy = async (finding) => {
    assert.ok(finding, "Expected Entropy finding was not present in the latest Audit");
    const supportedActions = new Set(["release", "revoke", "destroy", "cancel", "isolate"]);
    const action = supportedActions.has(finding.recommendedAction)
      ? finding.recommendedAction
      : "isolate";
    const response = await callApiRoute(
      handleApiRequest,
      "POST",
      `/api/agent-runs/${agentRunId}/entropy-cleanup`,
      {
        auditId: cleanupAudit.id,
        resourceId: finding.resourceId,
        category: finding.category,
        action,
        reason: "Researcher reconciled this exact residual record from active completion state.",
        idempotencyKey: `integration-entropy-cleanup-${finding.category}-${finding.resourceId}`,
        researcherConfirmed: true
      }
    );
    assert.equal(response.statusCode, 201, JSON.stringify(response.body));
    cleanupAudit = response.body.nextAudit;
    return response;
  };
  const firstEntropyCleanupRoute = await cleanupEntropy(
    cleanupAudit.findings.find((finding) => finding.resourceId === "BR-ABANDONED-001")
  );
  const replayedEntropyCleanupRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-runs/${agentRunId}/entropy-cleanup`,
    {
      auditId: firstEntropyCleanupRoute.body.cleanup.auditId,
      resourceId: firstEntropyCleanupRoute.body.cleanup.resourceId,
      category: firstEntropyCleanupRoute.body.cleanup.category,
      action: firstEntropyCleanupRoute.body.cleanup.action,
      reason: firstEntropyCleanupRoute.body.cleanup.reason,
      idempotencyKey: `integration-entropy-cleanup-${firstEntropyCleanupRoute.body.cleanup.category}-${firstEntropyCleanupRoute.body.cleanup.resourceId}`,
      researcherConfirmed: true
    }
  );
  assert.equal(replayedEntropyCleanupRoute.statusCode, 201);
  assert.equal(replayedEntropyCleanupRoute.body.created, false);
  assert.equal(
    replayedEntropyCleanupRoute.body.cleanup.id,
    firstEntropyCleanupRoute.body.cleanup.id
  );
  await cleanupEntropy(
    cleanupAudit.findings.find((finding) => finding.resourceId === "CAP-EXPANSION-001")
  );
  for (let attempt = 0; cleanupAudit.status !== "clean" && attempt < 20; attempt += 1) {
    assert.ok(cleanupAudit.findings.length > 0, "Review-required Entropy Audit has no findings");
    await cleanupEntropy(cleanupAudit.findings[0]);
  }
  assert.equal(cleanupAudit.status, "clean", JSON.stringify(cleanupAudit.findings));
  await assert.rejects(
    database.query(
      "UPDATE agent_entropy_cleanup_actions SET reason = 'changed' WHERE id = $1",
      [firstEntropyCleanupRoute.body.cleanup.id]
    ),
    /append-only/
  );
  await assert.rejects(
    database.query(
      "DELETE FROM agent_entropy_cleanup_actions WHERE id = $1",
      [firstEntropyCleanupRoute.body.cleanup.id]
    ),
    /append-only/
  );
  const completionAfterCleanupRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-runs/${agentRunId}/completion`,
    {
      outcomeRecordHash: "sha256:integration-outcome-record",
      reason: "Reassess after Entropy cleanup.",
      idempotencyKey: "integration-completion-after-cleanup"
    }
  );
  assert.equal(completionAfterCleanupRoute.statusCode, 200);
  assert.equal(
    completionAfterCleanupRoute.body.completion.reasons.includes("HIGH_RISK_ENTROPY"),
    false
  );
  const capabilityRequestPayload = {
    stepId: recoveryStepId,
    agentId: "retrieval-worker-discovery-integration",
    roleId: "retrieval-worker",
    expectedRunStateVersion: recoveryStarted.stateVersion,
    serverDomain: "research-runtime",
    capability: "search chemistry literature and read exact source spans",
    operation: "search",
    target: "approved Program PDF pages",
    requiredInputs: ["query", "documentId", "pageNumber", "informationCutoff"],
    expectedOutput: "bounded source spans with document and page citations",
    requiredScopes: ["literature:read", "source-span:read"],
    sideEffectLevel: "read-only",
    privacyScope: "project",
    latencyClass: "interactive",
    reason: "This Retrieval Step requires bounded lexical literature discovery.",
    maxCandidates: 3,
    schemaTokenBudget: 800,
    idempotencyKey: "integration-capability-discovery"
  };
  const capabilityRequestResult = await agentToolRepository.discoverCapabilitiesForRun(agentRunId, capabilityRequestPayload);
  assert.equal(capabilityRequestResult.request.status, "policy-eligible");
  assert.deepEqual(new Set(capabilityRequestResult.request.selectedCandidateIds), new Set(["search-literature-v1", "get-source-span-v1"]));
  const selectedCapability = capabilityRequestResult.decisions.find((decision) => decision.toolId === "search-literature-v1");
  assert.equal(selectedCapability.toolId, "search-literature-v1");
  assert.ok(selectedCapability.rank != null);
  assert.equal(selectedCapability.schemaLoaded, false);
  assert.equal(Object.hasOwn(selectedCapability.candidate, "inputSchema"), false);
  assert.equal(Object.hasOwn(selectedCapability.candidate, "outputSchema"), false);
  assert.equal(Object.hasOwn(selectedCapability.candidate, "credentialRef"), false);
  assert.equal(Object.hasOwn(selectedCapability.candidate, "token"), false);
  const skillRequestResult = await agentToolRepository.discoverSkillsForRun(agentRunId, {
    stepId: recoveryStepId,
    agentId: "retrieval-worker-discovery-integration",
    roleId: "retrieval-worker",
    expectedRunStateVersion: recoveryStarted.stateVersion,
    serverDomain: "research-runtime",
    capability: "source grounded chemistry literature retrieval workflow",
    operation: "search",
    target: "approved Program PDF pages",
    requiredInputs: ["query", "documentId", "pageNumber"],
    expectedOutput: "bounded Source Spans with citation provenance",
    requiredScopes: ["literature:read", "source-span:read"],
    sideEffectLevel: "draft-only",
    privacyScope: "project",
    latencyClass: "interactive",
    reason: "The Retrieval Worker requires trusted instructions as Context only.",
    maxCandidates: 1,
    instructionTokenBudget: 600,
    idempotencyKey: "integration-skill-discovery"
  });
  assert.equal(skillRequestResult.request.status, "policy-eligible");
  assert.deepEqual(skillRequestResult.request.selectedSkillIds, ["literature-retrieval-skill-v1"]);
  assert.equal(Object.hasOwn(skillRequestResult.decisions[0].candidate, "instructions"), false);
  const skillAuthorizationResult = await agentToolRepository.authorizeAndLoadSkillsForRun({
    runId: agentRunId,
    requestId: skillRequestResult.request.id,
    expectedRunStateVersion: recoveryStarted.stateVersion,
    skillIds: ["literature-retrieval-skill-v1"]
  });
  assert.equal(skillAuthorizationResult.authorizations[0].status, "authorized");
  assert.equal(skillAuthorizationResult.loads[0].status, "loaded");
  assert.equal(skillAuthorizationResult.loadedDefinitions[0].instructions.includes("Do not use external network"), true);
  assert.equal(Object.hasOwn(skillAuthorizationResult.loadedDefinitions[0], "credentialRef"), false);
  await assert.rejects(agentToolRepository.authorizeAndLoadCapabilitiesForRun({
    runId: agentRunId,
    requestId: capabilityRequestResult.request.id,
    expectedRunStateVersion: recoveryStarted.stateVersion,
    toolIds: ["search-literature-v1", "get-source-span-v1", "get-approved-brief-v1"]
  }), /exact Discovery Decision/);
  const capabilityAuthorizationResult = await agentToolRepository.authorizeAndLoadCapabilitiesForRun({
    runId: agentRunId,
    requestId: capabilityRequestResult.request.id,
    expectedRunStateVersion: recoveryStarted.stateVersion,
    toolIds: ["search-literature-v1", "get-source-span-v1"]
  });
  assert.equal(capabilityAuthorizationResult.authorizations.length, 2);
  assert.equal(capabilityAuthorizationResult.authorizations.find((authorization) => authorization.toolId === "search-literature-v1").status, "authorized");
  assert.equal(capabilityAuthorizationResult.authorizations.find((authorization) => authorization.toolId === "get-source-span-v1").status, "authorized");
  assert.deepEqual(new Set(capabilityAuthorizationResult.loadedDefinitions.map((definition) => definition.toolId)), new Set(["search-literature-v1", "get-source-span-v1"]));
  assert.ok(capabilityAuthorizationResult.loadedDefinitions.every((definition) => definition.inputSchema));
  assert.ok(capabilityAuthorizationResult.loadedDefinitions.every((definition) => !Object.hasOwn(definition, "credentialRef")));
  const loadedCapabilities = capabilityAuthorizationResult.loads.filter((load) => load.status === "loaded");
  const loadedCapability = loadedCapabilities[0];
  assert.match(loadedCapability.inputSchemaHash, /^sha256:/);
  assert.match(loadedCapability.outputSchemaHash, /^sha256:/);
  assert.ok(loadedCapability.schemaTokenCount > 0);
  assert.equal(Object.hasOwn(loadedCapability, "inputSchema"), false);
  const capabilityContextManifest = await agentContextRepository.persistContextManifest(compileContextManifest({
    run: {
      ...agentApprovalRoute.body.run,
      status: "waiting-for-tool",
      stateVersion: recoveryStarted.stateVersion
    },
    brief: {
      id: researchBriefApprovedRoute.body.brief.id,
      version: researchBriefApprovedRoute.body.brief.version,
      researchMode: researchBriefApprovedRoute.body.brief.researchMode,
      objective: researchBriefApprovedRoute.body.brief.objective,
      scope: researchBriefApprovedRoute.body.brief.scope,
      successCriteria: researchBriefApprovedRoute.body.brief.successCriteria,
      safetyBoundaries: researchBriefApprovedRoute.body.brief.safetyBoundaries,
      informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff
    },
    step: {
      id: recoveryStepId,
      objective: "Exercise capability authorization lineage.",
      allowedTools: ["search-literature-v1", "get-source-span-v1"],
      allowedSkills: ["literature-retrieval-skill-v1"],
      allowedSources: ["program-library"],
      outputSchema: "retrieval-return-v1",
      sideEffectLevel: "draft-only"
    },
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-discovery-integration",
    playbookItems: await agentPlaybookRepository.listAgentPlaybookItems({ scopeType: "program", scopeId: created.project.programId, status: "active" }),
    toolDefinitions: capabilityAuthorizationResult.loadedDefinitions,
    capabilityRequestIds: [capabilityRequestResult.request.id],
    capabilityAuthorizationIds: capabilityAuthorizationResult.authorizations.filter((authorization) => authorization.status === "authorized").map((authorization) => authorization.id),
    capabilityLoadIds: loadedCapabilities.map((load) => load.id),
    skillDefinitions: skillAuthorizationResult.loadedDefinitions,
    skillAuthorizationIds: skillAuthorizationResult.authorizations.filter((authorization) => authorization.status === "authorized").map((authorization) => authorization.id),
    skillLoadIds: skillAuthorizationResult.loads.filter((load) => load.status === "loaded").map((load) => load.id)
  }));
  assert.equal(capabilityContextManifest.capabilityRequestIds.length, 1);
  assert.equal(capabilityContextManifest.capabilityAuthorizationIds.length, 2);
  assert.equal(capabilityContextManifest.capabilityLoadIds.length, 2);
  assert.deepEqual(new Set(capabilityContextManifest.loadedCapabilityIds), new Set(["search-literature-v1", "get-source-span-v1"]));
  assert.deepEqual(capabilityContextManifest.skillAuthorizationIds.length, 1);
  assert.deepEqual(capabilityContextManifest.skillLoadIds.length, 1);
  assert.deepEqual(capabilityContextManifest.skillVersions, ["literature-retrieval-skill-v1@1"]);
  assert.equal(capabilityContextManifest.context.skills[0].instructions.includes("Do not use external network"), true);
  const capabilityAuthorizationReplay = await agentToolRepository.authorizeAndLoadCapabilitiesForRun({
    runId: agentRunId,
    requestId: capabilityRequestResult.request.id,
    expectedRunStateVersion: recoveryStarted.stateVersion,
    toolIds: ["search-literature-v1", "get-source-span-v1"]
  });
  assert.deepEqual(new Set(capabilityAuthorizationReplay.loadedDefinitions.map((definition) => definition.toolId)), new Set(["search-literature-v1", "get-source-span-v1"]));
  const invocationTokenService = agentSecurityRepository.createPersistedCapabilityTokenService();
  const invocationToken = await invocationTokenService.issue({
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-discovery-integration",
    runId: agentRunId,
    projectId: created.project.id,
    toolId: "search-literature-v1",
    scopes: ["literature:read"],
    sideEffectLevel: "read-only",
    resourceIds: [],
    expiresInSeconds: 60
  });
  const invocationStore = new agentToolRepository.PostgresToolInvocationStore();
  const invocationProxy = new ToolProxy({
    registry: new Map((await new agentToolRepository.PostgresToolRegistry().list()).map((tool) => [tool.toolId, tool])),
    tokenService: invocationTokenService,
    idempotencyStore: invocationStore,
    invocationRecorder: invocationStore,
    requireCapabilityBinding: true,
    capabilityBindingVerifier: agentToolRepository.verifyCapabilityBindingForInvocation,
    invoke: async (definition, input, binding) => ({
      runId: binding.runId,
      projectId: binding.projectId,
      query: input.query,
      results: []
    })
  });
  const searchAuthorization = capabilityAuthorizationResult.authorizations.find((authorization) => authorization.toolId === "search-literature-v1");
  const searchLoad = loadedCapabilities.find((load) => load.toolId === "search-literature-v1");
  const boundInvocation = await invocationProxy.invoke({
    token: invocationToken.token,
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-discovery-integration",
    runId: agentRunId,
    projectId: created.project.id,
    stepId: recoveryStepId,
    toolId: "search-literature-v1",
    scopes: ["literature:read"],
    sideEffectLevel: "read-only",
    resourceIds: [],
    input: { runId: agentRunId, query: "palladium ligand", maxResults: 1 },
    idempotencyKey: "bound-invocation-001",
    capabilityRequestId: capabilityRequestResult.request.id,
    capabilityAuthorizationId: searchAuthorization.id,
    capabilityLoadId: searchLoad.id
  });
  assert.equal(boundInvocation.output.results.length, 0);
  assert.ok(boundInvocation.invocationId);
  const invocationDetail = await agentRepository.getAgentRun(agentRunId);
  const invocationRecord = invocationDetail.toolInvocations.find((invocation) => invocation.id === boundInvocation.invocationId);
  assert.equal(invocationRecord.capabilityRequestId, capabilityRequestResult.request.id);
  assert.equal(invocationRecord.capabilityAuthorizationId, searchAuthorization.id);
  assert.equal(invocationRecord.capabilityLoadId, searchLoad.id);
  const replayedInvocation = await invocationProxy.invoke({
    token: invocationToken.token,
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-discovery-integration",
    runId: agentRunId,
    projectId: created.project.id,
    stepId: recoveryStepId,
    toolId: "search-literature-v1",
    scopes: ["literature:read"],
    sideEffectLevel: "read-only",
    resourceIds: [],
    input: { runId: agentRunId, query: "palladium ligand", maxResults: 1 },
    idempotencyKey: "bound-invocation-001",
    capabilityRequestId: capabilityRequestResult.request.id,
    capabilityAuthorizationId: searchAuthorization.id,
    capabilityLoadId: searchLoad.id
  });
  assert.equal(replayedInvocation.replayed, true);
  const releasedCapabilities = await agentToolRepository.releaseLoadedCapabilitiesForRun({
    runId: agentRunId,
    requestId: capabilityRequestResult.request.id,
    loadIds: loadedCapabilities.map((load) => load.id),
    reason: "Integration Step no longer requires the loaded Schema."
  });
  await agentToolRepository.releaseLoadedCapabilitiesForRun({
    runId: agentRunId,
    requestId: capabilityRequestResult.request.id,
    loadIds: loadedCapabilities.map((load) => load.id),
    reason: "Idempotent repeated release."
  });
  assert.equal(releasedCapabilities.lifecycleEvents.filter((event) => event.eventType === "released" && event.requestId === capabilityRequestResult.request.id).length, 2);
  const releasedSkills = await agentToolRepository.releaseLoadedSkillsForRun({
    runId: agentRunId,
    requestId: skillRequestResult.request.id,
    loadIds: skillAuthorizationResult.loads.filter((load) => load.status === "loaded").map((load) => load.id),
    reason: "Integration Step no longer requires trusted Skill instructions."
  });
  await agentToolRepository.releaseLoadedSkillsForRun({
    runId: agentRunId,
    requestId: skillRequestResult.request.id,
    loadIds: skillAuthorizationResult.loads.filter((load) => load.status === "loaded").map((load) => load.id),
    reason: "Idempotent repeated Skill release."
  });
  assert.equal(releasedSkills.skillLifecycleEvents.filter((event) => event.eventType === "released").length, 1);
  const privateMemory = await agentMemoryRepository.createAgentMemoryItem({
    scopeType: "agent-private",
    scopeId: "retrieval-worker-discovery-integration",
    memoryType: "working",
    status: "active",
    content: { currentGoal: "follow up on the exact source span", queriesTried: ["palladium ligand"] },
    sourceRefs: ["LIT-INTEGRATION:p1"],
    confidence: 0.6,
    importance: 0.4,
    trustLevel: "agent-derived",
    informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff,
    createdByAgentId: "retrieval-worker-discovery-integration",
    createdInRunId: agentRunId,
    ownerAgentId: "retrieval-worker-discovery-integration"
  });
  const sharedMemory = await agentMemoryRepository.createAgentMemoryItem({
    scopeType: "project",
    scopeId: created.project.id,
    memoryType: "semantic",
    status: "verified",
    content: { rule: "Keep source spans exact", rationale: "Citation verifier requires page identity" },
    sourceRefs: ["LIT-INTEGRATION:p1"],
    confidence: 0.95,
    importance: 0.8,
    trustLevel: "verified",
    informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff,
    createdByAgentId: "verifier-auditor-001",
    createdInRunId: agentRunId,
    projectId: created.project.id,
    programId: created.project.programId
  });
  await agentMemoryRepository.grantAgentMemoryAccess({
    memoryId: sharedMemory.id,
    runId: agentRunId,
    projectId: created.project.id,
    programId: created.project.programId,
    granteeAgentId: "retrieval-worker-discovery-integration",
    granteeRoleId: "retrieval-worker",
    reason: "Verifier-approved retrieval guidance for this Run."
  });
  const authorizedMemory = await agentMemoryRepository.listAuthorizedAgentMemory({
    runId: agentRunId,
    projectId: created.project.id,
    programId: created.project.programId,
    agentId: "retrieval-worker-discovery-integration",
    roleId: "retrieval-worker",
    informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff
  });
  const systemProceduralMemory = authorizedMemory.filter((memory) => memory.scopeType === "system-procedural");
  assert.equal(systemProceduralMemory.length, 4);
  assert.ok(systemProceduralMemory.every((memory) => memory.content.instructionBodyCopied === false && memory.content.permissionAuthority === false));
  const automaticRunSharedMemory = authorizedMemory.find((memory) => memory.scopeType === "run-shared" && memory.content.authoritativeRecordCopied === false);
  assert.ok(automaticRunSharedMemory);
  assert.equal(automaticRunSharedMemory.content.hiddenReasoningStored, false);
  assert.deepEqual(new Set(authorizedMemory.filter((memory) => memory.scopeType !== "system-procedural").map((memory) => memory.id)), new Set([privateMemory.id, sharedMemory.id, automaticRunSharedMemory.id]));
  const memoryAuditRoute = await callApiRoute(handleApiRequest, "GET", `/api/agent-runs/${agentRunId}/memory`);
  assert.equal(memoryAuditRoute.statusCode, 200);
  assert.ok(memoryAuditRoute.body.memoryItems.some((memory) => memory.id === privateMemory.id));
  const authorizedMemoryRoute = await callApiRoute(handleApiRequest, "GET", `/api/agent-runs/${agentRunId}/memory?agentId=retrieval-worker-discovery-integration&roleId=retrieval-worker`);
  assert.equal(authorizedMemoryRoute.statusCode, 200);
  assert.deepEqual(new Set(authorizedMemoryRoute.body.memoryItems.filter((memory) => memory.scopeType !== "system-procedural").map((memory) => memory.id)), new Set([privateMemory.id, sharedMemory.id, automaticRunSharedMemory.id]));
  const revokedMemoryRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-memories/${sharedMemory.id}/lifecycle`,
    {
      action: "revoke",
      reason: "Integration test withdraws this Memory from future Context.",
      idempotencyKey: "integration-memory-revoke-001",
      researcherConfirmed: true
    }
  );
  assert.equal(revokedMemoryRoute.statusCode, 200);
  assert.equal(revokedMemoryRoute.body.status, "verified");
  assert.equal(revokedMemoryRoute.body.effectiveStatus, "revoked");
  const revokedMemoryReplayRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-memories/${sharedMemory.id}/lifecycle`,
    {
      action: "revoke",
      reason: "Idempotent replay.",
      idempotencyKey: "integration-memory-revoke-001",
      researcherConfirmed: true
    }
  );
  assert.equal(revokedMemoryReplayRoute.statusCode, 200);
  assert.equal(revokedMemoryReplayRoute.body.effectiveStatus, "revoked");
  const terminalMemoryRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-memories/${sharedMemory.id}/lifecycle`,
    {
      action: "archive",
      reason: "A terminal Memory cannot change lifecycle again.",
      idempotencyKey: "integration-memory-archive-after-revoke",
      researcherConfirmed: true
    }
  );
  assert.equal(terminalMemoryRoute.statusCode, 409);
  await assert.rejects(agentMemoryRepository.grantAgentMemoryAccess({
    memoryId: sharedMemory.id,
    runId: agentRunId,
    projectId: created.project.id,
    programId: created.project.programId,
    granteeAgentId: "chemistry-extractor-after-revoke",
    granteeRoleId: "chemistry-extractor",
    reason: "This grant must be blocked."
  }), (error) => error.code === "MEMORY_LIFECYCLE_TERMINAL");
  const authorizedAfterRevoke = await agentMemoryRepository.listAuthorizedAgentMemory({
    runId: agentRunId,
    projectId: created.project.id,
    programId: created.project.programId,
    agentId: "retrieval-worker-discovery-integration",
    roleId: "retrieval-worker",
    informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff
  });
  assert.deepEqual(new Set(authorizedAfterRevoke.filter((memory) => memory.scopeType !== "system-procedural").map((memory) => memory.id)), new Set([privateMemory.id, automaticRunSharedMemory.id]));
  const expiredMemory = await agentMemoryRepository.createAgentMemoryItem({
    scopeType: "project",
    scopeId: created.project.id,
    memoryType: "episodic",
    status: "active",
    content: { note: "This Memory is already beyond its configured retention time." },
    sourceRefs: [],
    confidence: 0.5,
    importance: 0.2,
    trustLevel: "verified",
    informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff,
    createdByAgentId: "harness",
    createdInRunId: agentRunId,
    projectId: created.project.id,
    programId: created.project.programId,
    expiresAt: "2026-08-28T00:00:00.000Z"
  });
  assert.equal(expiredMemory.effectiveStatus, "expired");
  assert.equal((await agentMemoryRepository.listAgentMemoryEvents(expiredMemory.id)).filter((event) => event.eventType === "expired").length, 1);
  const memoryCandidate = await agentMemoryRepository.createAgentMemoryItem({
    scopeType: "run-shared",
    scopeId: agentRunId,
    memoryType: "episodic",
    status: "candidate",
    content: { lesson: "Preserve exact Source Span page identity." },
    sourceRefs: ["LIT-INTEGRATION:p1"],
    confidence: 0.8,
    importance: 0.7,
    trustLevel: "agent-derived",
    informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff,
    createdByAgentId: "retrieval-worker-discovery-integration",
    createdInRunId: agentRunId,
    projectId: created.project.id,
    programId: created.project.programId
  });
  const memoryVerificationRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-memories/${memoryCandidate.id}/verify`, {
    reason: "Independently verify provenance, authority and permission boundaries.",
    idempotencyKey: "integration-memory-verification"
  });
  assert.equal(memoryVerificationRoute.statusCode, 201, JSON.stringify(memoryVerificationRoute.body));
  assert.equal(memoryVerificationRoute.body.status, "passed");
  const promotedMemory = await agentMemoryRepository.promoteAgentMemoryCandidate({
    memoryId: memoryCandidate.id,
    verificationId: memoryVerificationRoute.body.id,
    expectedCandidateHash: memoryVerificationRoute.body.candidateHash,
    expectedVerificationHash: memoryVerificationRoute.body.verificationHash,
    targetScopeType: "project",
    targetScopeId: created.project.id,
    projectId: created.project.id,
    programId: created.project.programId,
    researcherConfirmed: true,
    verifiedBy: "researcher",
    reason: "Promote one verified reusable retrieval lesson.",
    idempotencyKey: "integration-memory-promotion"
  });
  assert.equal(promotedMemory.effectiveStatus, "active");
  assert.equal((await agentMemoryRepository.getAgentMemoryItem(memoryCandidate.id)).effectiveStatus, "superseded");
  assert.ok((await agentMemoryRepository.listRunAgentMemoryRelations(agentRunId)).some((relation) =>
    relation.sourceMemoryId === promotedMemory.id
    && relation.targetMemoryId === memoryCandidate.id
    && relation.relationshipType === "supersedes"));
  await assert.rejects(agentMemoryRepository.promoteAgentMemoryCandidate({
    memoryId: memoryCandidate.id,
    verificationId: memoryVerificationRoute.body.id,
    expectedCandidateHash: memoryVerificationRoute.body.candidateHash,
    expectedVerificationHash: memoryVerificationRoute.body.verificationHash,
    targetScopeType: "project",
    targetScopeId: created.project.id,
    projectId: created.project.id,
    programId: created.project.programId,
    researcherConfirmed: true,
    verifiedBy: "researcher",
    reason: "Duplicate promotion must fail.",
    idempotencyKey: "integration-memory-promotion-duplicate"
  }), /Only an active candidate/);
  const rememberedPreferenceRoute = await callApiRoute(handleApiRequest, "POST", "/api/agent/user-preferences", {
    key: "report-units",
    value: "Use SI units in researcher-facing reports.",
    applicability: ["reports", "experiment-proposals"],
    reason: "The researcher explicitly asked Auto R to remember this preference.",
    idempotencyKey: "integration-user-preference-remember",
    researcherConfirmed: true
  });
  assert.equal(rememberedPreferenceRoute.statusCode, 201, JSON.stringify(rememberedPreferenceRoute.body));
  assert.equal(rememberedPreferenceRoute.body.memory.scopeType, "user-preference");
  const revisedPreferenceRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent/user-preferences/${rememberedPreferenceRoute.body.memory.id}/revise`, {
    key: "report-units",
    value: "Use SI units and degrees Celsius in researcher-facing reports.",
    applicability: ["reports", "experiment-proposals"],
    reason: "The researcher explicitly revised the preference.",
    idempotencyKey: "integration-user-preference-revise",
    researcherConfirmed: true
  });
  assert.equal(revisedPreferenceRoute.statusCode, 201, JSON.stringify(revisedPreferenceRoute.body));
  assert.equal((await agentMemoryRepository.getAgentMemoryItem(rememberedPreferenceRoute.body.memory.id)).effectiveStatus, "superseded");
  await agentMemoryRepository.grantAgentMemoryAccess({
    memoryId: revisedPreferenceRoute.body.memory.id,
    runId: agentRunId,
    projectId: created.project.id,
    programId: created.project.programId,
    granteeAgentId: "preference-supervisor",
    granteeRoleId: "research-supervisor",
    reason: "Load the explicit user preference for this Run only."
  });
  const authorizedPreference = await agentMemoryRepository.listAuthorizedAgentMemory({
    runId: agentRunId,
    projectId: created.project.id,
    programId: created.project.programId,
    agentId: "preference-supervisor",
    roleId: "research-supervisor",
    informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff
  });
  assert.ok(authorizedPreference.some((memory) => memory.id === revisedPreferenceRoute.body.memory.id));
  assert.equal(authorizedPreference.filter((memory) => memory.scopeType === "user-preference").length, 1);
  assert.equal(authorizedPreference.filter((memory) => memory.scopeType === "system-procedural").length, 4);
  assert.ok(authorizedPreference.some((memory) => memory.scopeType === "run-shared" && memory.content.hiddenReasoningStored === false));
  const forgottenPreferenceRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent/user-preferences/${revisedPreferenceRoute.body.memory.id}/forget`, {
    reason: "The researcher explicitly asked Auto R to forget this preference.",
    idempotencyKey: "integration-user-preference-forget",
    researcherConfirmed: true
  });
  assert.equal(forgottenPreferenceRoute.statusCode, 201, JSON.stringify(forgottenPreferenceRoute.body));
  assert.equal(forgottenPreferenceRoute.body.memory.effectiveStatus, "revoked");
  const userPreferenceLedgerRoute = await callApiRoute(handleApiRequest, "GET", "/api/agent/user-preferences");
  assert.equal(userPreferenceLedgerRoute.body.commands.length, 3);
  assert.deepEqual(userPreferenceLedgerRoute.body.preferences.map((memory) => memory.effectiveStatus), ["superseded", "revoked"]);
  await assert.rejects(database.query("UPDATE agent_user_preference_commands SET reason = 'changed' WHERE id = $1", [rememberedPreferenceRoute.body.command.id]), /append-only/);
  await assert.rejects(database.query("DELETE FROM agent_memory_verifications WHERE id = $1", [memoryVerificationRoute.body.id]), /append-only/);
  const manifestMemories = [];
  for (const [index, importance] of [0.95, 0.85, 0.3].entries()) {
    const memory = await agentMemoryRepository.createAgentMemoryItem({
      scopeType: "project",
      scopeId: created.project.id,
      memoryType: "semantic",
      status: "active",
      content: { note: `Manifest overflow fixture ${index + 1}: ${"context ".repeat(80)}` },
      sourceRefs: ["LIT-INTEGRATION:p1"],
      confidence: 0.9,
      importance,
      trustLevel: "researcher-confirmed",
      informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff,
      createdByAgentId: "researcher",
      createdInRunId: agentRunId,
      projectId: created.project.id,
      programId: created.project.programId
    });
    manifestMemories.push(memory);
    await agentMemoryRepository.grantAgentMemoryAccess({
      memoryId: memory.id,
      runId: agentRunId,
      projectId: created.project.id,
      programId: created.project.programId,
      granteeAgentId: "retrieval-worker-discovery-integration",
      granteeRoleId: "retrieval-worker",
      reason: "Authorize one Memory Manifest overflow fixture."
    });
  }
  const memoryRelationRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-runs/${agentRunId}/memory-relations`,
    {
      sourceMemoryId: manifestMemories[0].id,
      targetMemoryId: manifestMemories[1].id,
      relationshipType: "contradicts",
      rationale: "Two researcher-confirmed Memory records report opposing outcomes and must travel together.",
      sourceRefs: ["LIT-INTEGRATION:p1", "EVD-INTEGRATION-CONFLICT"],
      idempotencyKey: "integration-memory-relation-001",
      researcherConfirmed: true
    }
  );
  assert.equal(memoryRelationRoute.statusCode, 201);
  assert.equal(memoryRelationRoute.body.relationshipType, "contradicts");
  const evaluationEmbeddingProfile = await agentEmbeddingRepository.createAgentEmbeddingProfile({
    profileId: "memory-embedding-evaluation-v1",
    status: "evaluation",
    providerType: "test",
    modelRef: "deterministic-fixture-v1",
    dimensions: 3,
    configuration: { purpose: "integration-only", externalModelUsed: false, modelDigest: "a".repeat(64) },
    createdBy: "integration-harness",
    researcherConfirmed: false,
    idempotencyKey: "integration-embedding-profile-001"
  });
  await assert.rejects(agentEmbeddingRepository.createAgentEmbeddingProfile({
    profileId: "memory-embedding-evaluation-v1",
    status: "approved",
    providerType: "test",
    modelRef: "deterministic-fixture-v1",
    dimensions: 3,
    configuration: { purpose: "must-not-bypass-version-bound-approval" },
    createdBy: "integration-researcher",
    researcherConfirmed: true,
    idempotencyKey: "integration-embedding-profile-approval-bypass"
  }), (error) => error.code === "EMBEDDING_PROFILE_APPROVAL_NOT_CONNECTED");
  const runEvaluationProfile = await agentEmbeddingRepository.createAgentEmbeddingProfile({
    profileId: "run-embedding-evaluation-profile-v1",
    status: "evaluation",
    providerType: "local",
    modelRef: "qwen3-embedding:0.6b",
    dimensions: 3,
    configuration: { purpose: "run-scoped-evaluation", externalModelUsed: false, modelDigest: "a".repeat(64) },
    createdBy: "integration-harness",
    researcherConfirmed: false,
    idempotencyKey: "integration-run-embedding-profile-001"
  });
  const memoryEmbeddingRecords = [];
  for (const [index, memory] of manifestMemories.entries()) {
    memoryEmbeddingRecords.push(await agentEmbeddingRepository.createAgentMemoryEmbeddingRecord({
      memoryId: memory.id,
      profileId: evaluationEmbeddingProfile.id,
      profileVersion: evaluationEmbeddingProfile.version,
      vector: index === 0 ? [1, 0, 0] : index === 1 ? [0.8, 0.2, 0] : [0, 1, 0],
      createdInRunId: agentRunId,
      createdBy: "integration-harness",
      idempotencyKey: `integration-memory-embedding-${index + 1}`
    }));
  }
  const embeddingEvaluation = await agentEmbeddingRepository.recordAgentEmbeddingProfileEvaluation({
    profileId: evaluationEmbeddingProfile.id,
    profileVersion: evaluationEmbeddingProfile.version,
    cases: [{
      caseId: "integration-dense-case-001",
      queryVector: [1, 0, 0],
      expectedMemoryIds: [manifestMemories[0].id],
      maxResults: 2,
      candidates: memoryEmbeddingRecords.map((embedding, index) => ({
        memoryId: embedding.memoryId,
        embeddingId: embedding.id,
        vector: embedding.vector,
        authorized: true,
        lifecycleEligible: true,
        cutoffEligible: true,
        importance: manifestMemories[index].importance,
        sourceRefs: manifestMemories[index].sourceRefs
      }))
    }],
    idempotencyKey: "integration-embedding-evaluation-001"
  });
  assert.equal(embeddingEvaluation.status, "passed");
  const embeddingRetrievalContext = {
    runId: agentRunId,
    projectId: created.project.id,
    programId: created.project.programId,
    agentId: "retrieval-worker-discovery-integration",
    roleId: "retrieval-worker",
    informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff
  };
  await assert.rejects(agentEmbeddingRepository.rankAuthorizedAgentMemoryEmbeddings({
    profileId: evaluationEmbeddingProfile.id,
    profileVersion: evaluationEmbeddingProfile.version,
    queryVector: [1, 0, 0],
    context: embeddingRetrievalContext
  }), (error) => error.code === "EMBEDDING_PROFILE_NOT_APPROVED");
  const staleEmbeddingProfileApprovalRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/embedding-profiles/${evaluationEmbeddingProfile.id}/versions/${evaluationEmbeddingProfile.version}/decision`,
    {
      evaluationId: embeddingEvaluation.id,
      decision: "approved",
      expectedProfileContentHash: evaluationEmbeddingProfile.contentHash,
      expectedEvaluationHash: embeddingEvaluation.evaluationHash,
      modelDigest: "b".repeat(64),
      reason: "A different model digest must never inherit this Evaluation.",
      idempotencyKey: "integration-embedding-profile-stale-decision",
      researcherConfirmed: true
    }
  );
  assert.equal(staleEmbeddingProfileApprovalRoute.statusCode, 409);
  const embeddingProfileApprovalRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/embedding-profiles/${evaluationEmbeddingProfile.id}/versions/${evaluationEmbeddingProfile.version}/decision`,
    {
      evaluationId: embeddingEvaluation.id,
      decision: "approved",
      expectedProfileContentHash: evaluationEmbeddingProfile.contentHash,
      expectedEvaluationHash: embeddingEvaluation.evaluationHash,
      modelDigest: "a".repeat(64),
      reason: "Approve the exact deterministic integration Profile after all dense privacy and recall gates passed.",
      idempotencyKey: "integration-embedding-profile-decision-001",
      researcherConfirmed: true
    }
  );
  assert.equal(embeddingProfileApprovalRoute.statusCode, 200);
  assert.equal(embeddingProfileApprovalRoute.body.decision, "approved");
  const approvedEmbeddingProfile = await agentEmbeddingRepository.getApprovedAgentEmbeddingProfile(evaluationEmbeddingProfile.id, evaluationEmbeddingProfile.version);
  assert.equal(approvedEmbeddingProfile.profile.contentHash, evaluationEmbeddingProfile.contentHash);
  assert.equal(approvedEmbeddingProfile.approval.modelDigest, "a".repeat(64));
  const replayedEmbeddingProfileApprovalRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/embedding-profiles/${evaluationEmbeddingProfile.id}/versions/${evaluationEmbeddingProfile.version}/decision`,
    {
      evaluationId: embeddingEvaluation.id,
      decision: "approved",
      expectedProfileContentHash: evaluationEmbeddingProfile.contentHash,
      expectedEvaluationHash: embeddingEvaluation.evaluationHash,
      modelDigest: "a".repeat(64),
      reason: "Approve the exact deterministic integration Profile after all dense privacy and recall gates passed.",
      idempotencyKey: "integration-embedding-profile-decision-001",
      researcherConfirmed: true
    }
  );
  assert.equal(replayedEmbeddingProfileApprovalRoute.statusCode, 200);
  assert.equal(replayedEmbeddingProfileApprovalRoute.body.id, embeddingProfileApprovalRoute.body.id);
  const conflictingEmbeddingProfileReplayRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/embedding-profiles/${evaluationEmbeddingProfile.id}/versions/${evaluationEmbeddingProfile.version}/decision`,
    {
      evaluationId: embeddingEvaluation.id,
      decision: "approved",
      expectedProfileContentHash: evaluationEmbeddingProfile.contentHash,
      expectedEvaluationHash: embeddingEvaluation.evaluationHash,
      modelDigest: "a".repeat(64),
      reason: "Changed reason under the same idempotency key must be rejected.",
      idempotencyKey: "integration-embedding-profile-decision-001",
      researcherConfirmed: true
    }
  );
  assert.equal(conflictingEmbeddingProfileReplayRoute.statusCode, 409);
  const duplicateEmbeddingProfileDecisionRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/embedding-profiles/${evaluationEmbeddingProfile.id}/versions/${evaluationEmbeddingProfile.version}/decision`,
    {
      evaluationId: embeddingEvaluation.id,
      decision: "rejected",
      expectedProfileContentHash: evaluationEmbeddingProfile.contentHash,
      expectedEvaluationHash: embeddingEvaluation.evaluationHash,
      modelDigest: "a".repeat(64),
      reason: "A second terminal decision must be rejected.",
      idempotencyKey: "integration-embedding-profile-second-decision",
      researcherConfirmed: true
    }
  );
  assert.equal(duplicateEmbeddingProfileDecisionRoute.statusCode, 409);
  const rankedEmbeddingMemories = await agentEmbeddingRepository.rankAuthorizedAgentMemoryEmbeddings({
    profileId: evaluationEmbeddingProfile.id,
    profileVersion: evaluationEmbeddingProfile.version,
    queryVector: [1, 0, 0],
    context: embeddingRetrievalContext,
    maxResults: 2
  });
  assert.equal(rankedEmbeddingMemories[0].memoryId, manifestMemories[0].id);
  const rankedEmbeddingMemoriesAll = await agentEmbeddingRepository.rankAuthorizedAgentMemoryEmbeddings({
    profileId: evaluationEmbeddingProfile.id,
    profileVersion: evaluationEmbeddingProfile.version,
    queryVector: [1, 0, 0],
    context: embeddingRetrievalContext,
    maxResults: 3
  });
  const denseEvaluationInputHashes = Object.fromEntries(memoryEmbeddingRecords.map((embedding) => [embedding.memoryId, embedding.memoryInputHash]));
  const denseHeldOutCases = [];
  for (const [index, queryText] of ["palladium ligand yield", "catalyst condition outcome"].entries()) {
    const queryHash = `sha256:${crypto.createHash("sha256").update(queryText).digest("hex")}`;
    const createdCase = await agentEmbeddingRepository.createAgentEmbeddingEvaluationCase({
      projectId: created.project.id,
      sourceRunId: agentRunId,
      profileId: evaluationEmbeddingProfile.id,
      profileVersion: evaluationEmbeddingProfile.version,
      agentId: "retrieval-worker-discovery-integration",
      roleId: "retrieval-worker",
      informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff,
      name: `Dense Manifest held-out case ${index + 1}`,
      split: "held-out",
      queryText,
      queryHash,
      candidateIds: manifestMemories.map((memory) => memory.id),
      expectedMemoryIds: [manifestMemories[index].id],
      inputHashes: denseEvaluationInputHashes,
      sourceRefs: ["LIT-INTEGRATION:p1"],
      reason: "Freeze a distinct source-grounded held-out query for dense Manifest deployment readiness.",
      createdBy: "integration-researcher",
      idempotencyKey: `integration-dense-manifest-held-out-${index + 1}`
    });
    denseHeldOutCases.push(createdCase.case);
  }
  const denseEvaluationSetResult = await agentEmbeddingRepository.createAgentEmbeddingEvaluationSet({
    projectId: created.project.id,
    sourceRunId: agentRunId,
    profileId: evaluationEmbeddingProfile.id,
    profileVersion: evaluationEmbeddingProfile.version,
    caseIds: denseHeldOutCases.map((item) => item.id),
    evaluationIds: [embeddingEvaluation.id],
    thresholdPolicy: { policyVersion: "embedding-quality-gates-v1", minHeldOutCases: 2 },
    metrics: { heldOutCaseCount: 2, unauthorizedOrStaleLeakCount: 0 },
    gates: { heldOutCases: true, noUnauthorizedOrStaleLeaks: true, denseRecallAtK: true, denseMeanReciprocalRank: true, denseRecallDelta: true },
    status: "passed",
    reason: "Verify deployment readiness requires two distinct passing held-out cases.",
    createdBy: "integration-researcher",
    idempotencyKey: "integration-dense-manifest-evaluation-set"
  });
  const denseEvaluationSet = denseEvaluationSetResult.set;
  const deploymentReadyEmbeddingProfile = await agentEmbeddingRepository.getDeploymentReadyAgentEmbeddingProfile(evaluationEmbeddingProfile.id, evaluationEmbeddingProfile.version);
  assert.equal(deploymentReadyEmbeddingProfile.evaluationSet.id, denseEvaluationSet.id);
  const vectorIndexSourceRecords = await agentVectorIndexRepository.listAgentVectorIndexSourceRecords(evaluationEmbeddingProfile.id, evaluationEmbeddingProfile.version);
  const vectorIndexSourceSnapshot = buildVectorIndexSourceSnapshot({ embeddingProfileId: evaluationEmbeddingProfile.id, embeddingProfileVersion: evaluationEmbeddingProfile.version, dimensions: evaluationEmbeddingProfile.dimensions, records: vectorIndexSourceRecords });
  const pgvectorProfile = defineVectorIndexProfile({ backend: "pgvector", dimensions: evaluationEmbeddingProfile.dimensions, exact: true });
  const vectorIndexProfile = await agentVectorIndexRepository.createAgentVectorIndexProfile({
    embeddingProfileId: evaluationEmbeddingProfile.id,
    embeddingProfileVersion: evaluationEmbeddingProfile.version,
    adapterVersion: "pgvector-index-adapter-v1",
    schemaVersion: "pgvector-derived-index-v1",
    dimensions: evaluationEmbeddingProfile.dimensions,
    endpointHash: `sha256:${"1".repeat(64)}`,
    extensionVersion: "0.8.6",
    profile: pgvectorProfile,
    profileHash: `sha256:${crypto.createHash("sha256").update(JSON.stringify({ pgvectorProfile, embeddingProfileId: evaluationEmbeddingProfile.id })).digest("hex")}`,
    reason: "Persist an exact derivative index Profile for governance integration.",
    researcherConfirmed: true,
    idempotencyKey: "integration-vector-index-profile"
  });
  const derivativeVectorSnapshot = {
    snapshotHash: `sha256:${"2".repeat(64)}`,
    sourceSnapshotHash: vectorIndexSourceSnapshot.sourceSnapshotHash,
    records: vectorIndexSourceRecords.filter((record) => !record.invalidated).map(({ embeddingId, memoryId, memoryInputHash, sourceRefsHash, vectorHash }) => ({ embeddingId, memoryId, memoryInputHash, sourceRefsHash, vectorHash }))
  };
  const vectorIndexBuildVerification = verifyVectorIndexBuild({ sourceSnapshot: vectorIndexSourceSnapshot, derivativeSnapshot: derivativeVectorSnapshot });
  const vectorIndexBuild = await agentVectorIndexRepository.recordAgentVectorIndexBuild({ profileId: vectorIndexProfile.id, sourceSnapshot: vectorIndexSourceSnapshot, derivativeSnapshot: derivativeVectorSnapshot, verification: vectorIndexBuildVerification, reason: "Record the verified derivative snapshot.", researcherConfirmed: true, idempotencyKey: "integration-vector-index-build" });
  assert.equal(vectorIndexBuild.status, "passed");
  const arrayIndexProfile = defineVectorIndexProfile({ backend: "postgresql-array", dimensions: evaluationEmbeddingProfile.dimensions });
  const vectorIndexQueryParity = evaluateVectorIndexParity({ baselineProfile: arrayIndexProfile, indexedProfile: pgvectorProfile, baselineCandidates: rankedEmbeddingMemoriesAll, indexedCandidates: rankedEmbeddingMemoriesAll, scoreTolerance: 1e-6 });
  const vectorIndexParityAggregate = aggregateVectorIndexParity({ profileHash: vectorIndexProfile.profileHash, buildHash: vectorIndexBuild.buildHash, queryResults: [vectorIndexQueryParity] });
  const vectorIndexParityRun = await agentVectorIndexRepository.recordAgentVectorIndexParityRun({ profileId: vectorIndexProfile.id, buildId: vectorIndexBuild.id, queryEmbeddingIds: [vectorIndexSourceRecords[0].embeddingId], queryVectorHashes: [vectorIndexSourceRecords[0].vectorHash], results: [vectorIndexQueryParity], parity: vectorIndexParityAggregate, reason: "Persist exact baseline parity evidence.", researcherConfirmed: true, idempotencyKey: "integration-vector-index-parity" });
  const vectorIndexDecisionDescriptor = decideVectorIndexDeployment({ action: "activate", profileHash: vectorIndexProfile.profileHash, buildHash: vectorIndexBuild.buildHash, parityHash: vectorIndexParityRun.parityHash, reason: "Approve the exact derivative index binding.", researcherConfirmed: true });
  const vectorIndexDecision = await agentVectorIndexRepository.recordAgentVectorIndexDeploymentDecision({ profileId: vectorIndexProfile.id, buildId: vectorIndexBuild.id, parityRunId: vectorIndexParityRun.id, decision: vectorIndexDecisionDescriptor, researcherConfirmed: true, idempotencyKey: "integration-vector-index-decision" });
  assert.equal(vectorIndexDecision.action, "activate");
  await assert.rejects(database.query("UPDATE agent_vector_index_builds SET reason = 'changed' WHERE id = $1", [vectorIndexBuild.id]), /append-only/);
  const vectorIndexRuntimeRoute = await callApiRoute(handleApiRequest, "GET", "/api/agent/vector-index");
  assert.equal(vectorIndexRuntimeRoute.statusCode, 200);
  assert.equal(vectorIndexRuntimeRoute.body.ready, false);
  assert.equal(vectorIndexRuntimeRoute.body.reason, "pgvector-index-disabled");
  assert.equal(vectorIndexRuntimeRoute.body.profiles.length, 1);
  assert.equal(vectorIndexRuntimeRoute.body.builds.length, 1);
  assert.equal(vectorIndexRuntimeRoute.body.parities.length, 1);
  assert.equal(vectorIndexRuntimeRoute.body.decisions.length, 1);
  const denseManifestContext = await agentMemoryRepository.listAuthorizedAgentMemoryContextCandidates({ ...embeddingRetrievalContext, limit: 100 });
  const denseRetrievalSelection = buildMemoryRetrievalSelection({
    queryText: "Manifest overflow fixture 1",
    candidates: denseManifestContext.candidates,
    denseCandidates: rankedEmbeddingMemoriesAll,
    denseProfile: {
      profileId: evaluationEmbeddingProfile.id,
      profileVersion: evaluationEmbeddingProfile.version,
      approvalId: approvedEmbeddingProfile.approval.id,
      evaluationId: approvedEmbeddingProfile.approval.evaluationId,
      evaluationHash: approvedEmbeddingProfile.approval.evaluationHash,
      evaluationSetId: denseEvaluationSet.id,
      modelRef: approvedEmbeddingProfile.profile.modelRef,
      dimensions: approvedEmbeddingProfile.profile.dimensions,
      modelDigest: approvedEmbeddingProfile.approval.modelDigest
    }
  });
  const denseMemoryManifest = await agentMemoryManifestRepository.createAgentMemoryManifest({
    runId: agentRunId,
    agentId: "retrieval-worker-discovery-integration",
    roleId: "retrieval-worker",
    purpose: "integration-dense-memory-context",
    softTokenBudget: 2000,
    hardTokenLimit: 3000,
    maxItems: 10,
    relationshipTokenBudget: 600,
    retrievalSelection: denseRetrievalSelection,
    idempotencyKey: "integration-dense-memory-manifest-001"
  });
  assert.equal(denseMemoryManifest.manifestVersion, "memory-manifest-v3");
  assert.equal(denseMemoryManifest.retrievalSelection.mode, "dense-hybrid");
  assert.equal(denseMemoryManifest.retrievalSelection.profile.approvalId, approvedEmbeddingProfile.approval.id);
  assert.equal(JSON.stringify(denseMemoryManifest.retrievalSelection).includes("Manifest overflow fixture 1"), false);
  assert.equal((await agentMemoryManifestRepository.loadReadyMemoryManifestItems(denseMemoryManifest.id)).manifest.id, denseMemoryManifest.id);
  const embeddingRuntimeRoute = await callApiRoute(handleApiRequest, "GET", "/api/agent/embedding-runtime");
  assert.equal(embeddingRuntimeRoute.statusCode, 200);
  assert.equal(embeddingRuntimeRoute.body.ready, false);
  assert.equal(embeddingRuntimeRoute.body.reason, "dense-manifest-selection-disabled");
  assert.equal(embeddingRuntimeRoute.body.approvals.length, 1);
  assert.equal(embeddingRuntimeRoute.body.embeddingCount, 3);
  assert.equal(embeddingRuntimeRoute.body.vectorIndex, false);
  const modelCallsBeforeMemoryDecision = Number((await database.query("SELECT COUNT(*)::integer AS count FROM agent_model_calls WHERE run_id = $1", [agentRunId])).rows[0].count);
  const memoryManifestRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-runs/${agentRunId}/memory-manifests`,
    {
      agentId: "retrieval-worker-discovery-integration",
      roleId: "retrieval-worker",
      purpose: "integration-memory-context",
      queryText: "Manifest overflow fixture 1",
      softTokenBudget: 300,
      hardTokenLimit: 1000,
      maxItems: 10,
      relationshipTokenBudget: 64,
      idempotencyKey: "integration-memory-manifest-001"
    }
  );
  assert.equal(memoryManifestRoute.statusCode, 201);
  assert.equal(memoryManifestRoute.body.manifestVersion, "memory-manifest-v3");
  assert.equal(memoryManifestRoute.body.retrievalSelection.mode, "lexical");
  assert.equal(memoryManifestRoute.body.retrievalSelection.denseFallbackReason, "dense-selection-disabled");
  assert.equal(memoryManifestRoute.body.retrievalSelection.ranking[0].memoryId, manifestMemories[0].id);
  assert.equal(JSON.stringify(memoryManifestRoute.body.retrievalSelection).includes("Manifest overflow fixture 1"), false);
  assert.equal(memoryManifestRoute.body.status, "awaiting-researcher");
  assert.ok(memoryManifestRoute.body.overflowIds.length > 0);
  assert.ok(memoryManifestRoute.body.excluded.some((item) => item.reasonCode === "MEMORY_SOFT_BUDGET_EXCEEDED"));
  assert.ok(memoryManifestRoute.body.relationshipEdges.some((relation) => relation.id === memoryRelationRoute.body.id));
  assert.ok(memoryManifestRoute.body.requiredRelatedIds.includes(manifestMemories[1].id));
  assert.ok(memoryManifestRoute.body.selectedIds.includes(manifestMemories[0].id));
  assert.ok(memoryManifestRoute.body.selectedIds.includes(manifestMemories[1].id));
  assert.ok(memoryManifestRoute.body.relationshipReviewReasons.some((item) => item.reasonCode === "MEMORY_RELATIONSHIP_SOFT_BUDGET_EXCEEDED"));
  assert.equal(Number((await database.query("SELECT COUNT(*)::integer AS count FROM agent_model_calls WHERE run_id = $1", [agentRunId])).rows[0].count), modelCallsBeforeMemoryDecision);
  const includedOverflowMemoryId = memoryManifestRoute.body.overflowIds[0];
  const memoryManifestDecisionRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/memory-manifests/${memoryManifestRoute.body.id}/decision`,
    {
      action: "include-selected",
      requestedMemoryIds: [includedOverflowMemoryId],
      requestedSoftTokenBudget: null,
      reason: "Include one additional high-value Memory while remaining below the hard Context limit.",
      idempotencyKey: "integration-memory-manifest-decision-001",
      researcherConfirmed: true
    }
  );
  assert.equal(memoryManifestDecisionRoute.statusCode, 200);
  assert.equal(memoryManifestDecisionRoute.body.effectiveStatus, "approved");
  assert.equal(memoryManifestDecisionRoute.body.runStateVersion, Number((await database.query("SELECT state_version FROM agent_runs WHERE id = $1", [agentRunId])).rows[0].state_version));
  assert.ok(memoryManifestDecisionRoute.body.decision.finalSelectedIds.includes(includedOverflowMemoryId));
  assert.ok(memoryManifestDecisionRoute.body.decision.finalSelectedIds.includes(manifestMemories[0].id));
  assert.ok(memoryManifestDecisionRoute.body.decision.finalSelectedIds.includes(manifestMemories[1].id));
  assert.ok(memoryManifestDecisionRoute.body.decision.finalSelectedTokens <= memoryManifestRoute.body.hardTokenLimit);
  const loadedMemoryManifest = await agentMemoryManifestRepository.loadReadyMemoryManifestItems(memoryManifestRoute.body.id);
  assert.deepEqual(loadedMemoryManifest.memoryItems.map((memory) => memory.id), memoryManifestDecisionRoute.body.decision.finalSelectedIds);
  const replayableMemoryContext = await agentContextRepository.persistContextManifest(compileContextManifest({
    run: { ...agentApprovalRoute.body.run, status: "waiting-for-tool", stateVersion: recoveryStarted.stateVersion },
    brief: {
      id: researchBriefApprovedRoute.body.brief.id,
      version: researchBriefApprovedRoute.body.brief.version,
      researchMode: researchBriefApprovedRoute.body.brief.researchMode,
      objective: researchBriefApprovedRoute.body.brief.objective,
      scope: researchBriefApprovedRoute.body.brief.scope,
      successCriteria: researchBriefApprovedRoute.body.brief.successCriteria,
      safetyBoundaries: researchBriefApprovedRoute.body.brief.safetyBoundaries,
      informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff
    },
    step: {
      id: recoveryStepId,
      objective: "Verify replayable Memory Manifest lineage.",
      allowedTools: [],
      allowedSkills: [],
      allowedWorkerCapabilities: [],
      allowedSources: [],
      outputSchema: "memory-context-v1",
      sideEffectLevel: "read-only"
    },
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-discovery-integration",
    memoryItems: loadedMemoryManifest.memoryItems,
    memoryManifestId: memoryManifestRoute.body.id,
    contextManagement: {
      items: [
        { id: manifestMemories[0].id, kind: "memory", required: true },
        { id: "TOOL-OBSERVATION-001", kind: "tool-output", persistable: true, value: "x".repeat(1800) }
      ],
      softTokenLimit: 128,
      hardTokenLimit: 1000,
      preservationContract: buildPreservationContract({
        requiredIds: [manifestMemories[0].id],
        outputSchema: "memory-context-v1",
        reason: "Keep the selected Memory identity while externalizing the large observation."
      }),
      compressionProfileVersions: ["observation-compression-v1"]
    }
  }));
  assert.equal(replayableMemoryContext.memoryManifestId, memoryManifestRoute.body.id);
  assert.deepEqual(replayableMemoryContext.memoryIds, memoryManifestDecisionRoute.body.decision.finalSelectedIds);
  const contextManagementEvents = await agentContextRepository.listRunContextManagementEvents(agentRunId);
  assert.equal(contextManagementEvents.length, 1);
  assert.equal(contextManagementEvents[0].contextManifestId, replayableMemoryContext.id);
  assert.ok(contextManagementEvents[0].actionSummary.externalize >= 1);
  assert.equal(contextManagementEvents[0].preservationContractHash, replayableMemoryContext.context.contextManagement.preservationContractHash);
  const branchableContext = await agentContextRepository.persistContextManifest(compileContextManifest({
    run: { ...agentApprovalRoute.body.run, status: "waiting-for-tool", stateVersion: recoveryStarted.stateVersion },
    brief: {
      id: researchBriefApprovedRoute.body.brief.id,
      version: researchBriefApprovedRoute.body.brief.version,
      researchMode: researchBriefApprovedRoute.body.brief.researchMode,
      objective: researchBriefApprovedRoute.body.brief.objective,
      scope: researchBriefApprovedRoute.body.brief.scope,
      successCriteria: researchBriefApprovedRoute.body.brief.successCriteria,
      safetyBoundaries: researchBriefApprovedRoute.body.brief.safetyBoundaries,
      informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff
    },
    step: { id: recoveryStepId, objective: "Branch one independent evidence cluster.", allowedTools: [], allowedSkills: [], allowedWorkerCapabilities: [], allowedSources: ["program-library"], outputSchema: "context-branch-test-v1", sideEffectLevel: "read-only" },
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-discovery-integration",
    memoryItems: [loadedMemoryManifest.memoryItems[0]],
    artifactIds: [agentArtifactId],
    sourceSpanIds: ["LIT-INTEGRATION:p1"],
    contextManagement: {
      items: [
        { id: manifestMemories[0].id, kind: "memory", required: true },
        { id: "INDEPENDENT-EVIDENCE-CLUSTER", kind: "evidence-cluster", independent: true, value: "branchable evidence ".repeat(50) },
        { id: "IRRELEVANT-RAW-LOG", kind: "tool-output", relevance: "irrelevant", value: "noise" }
      ],
      softTokenLimit: 128,
      hardTokenLimit: 1000,
      preservationContract: buildPreservationContract({ requiredIds: [manifestMemories[0].id], requiredSourceRefs: ["LIT-INTEGRATION:p1"], outputSchema: "context-branch-test-v1", reason: "Preserve the parent evidence and Memory scope through branch/fold." }),
      observations: [{ id: "OBS-INTEGRATION", sourceRefs: ["LIT-INTEGRATION:p1"], unit: "C", apiKey: "must-not-persist", rawBody: "x".repeat(1000) }],
      maxInlineObservationCharacters: 100,
      compressionProfileVersions: ["observation-compression-v1"]
    }
  }));
  assert.ok(branchableContext.context.contextManagement.branchedIds.includes("INDEPENDENT-EVIDENCE-CLUSTER"));
  assert.ok(branchableContext.context.contextManagement.filteredIds.includes("IRRELEVANT-RAW-LOG"));
  assert.equal(branchableContext.context.observationMasking.items[0].observation.apiKey, undefined);
  assert.equal(branchableContext.context.observationMasking.items[0].observation.rawBody.externalized, true);
  const contextBranchRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/context-branches`, {
    parentContextManifestId: branchableContext.id,
    branchItemId: "INDEPENDENT-EVIDENCE-CLUSTER",
    objective: "Summarize the independent evidence cluster without expanding scope.",
    inputRefs: ["LIT-INTEGRATION:p1", agentArtifactId, manifestMemories[0].id],
    allowedSourceSpanIds: ["LIT-INTEGRATION:p1"],
    allowedArtifactIds: [agentArtifactId],
    allowedMemoryIds: [manifestMemories[0].id],
    maxTokens: 600,
    maxToolCalls: 0,
    maxDurationSeconds: 60,
    idempotencyKey: "integration-context-branch-001",
    researcherConfirmed: true
  });
  assert.equal(contextBranchRoute.statusCode, 201, JSON.stringify(contextBranchRoute.body));
  const contextBranchId = contextBranchRoute.body.branch.id;
  const invalidContextBranchReturn = await callApiRoute(handleApiRequest, "POST", `/api/context-branches/${contextBranchId}/return`, {
    status: "completed",
    summary: "Out-of-scope return must fail.",
    sourceSpanIds: ["LIT-INTEGRATION:p2"],
    artifactIds: [],
    memoryIds: [],
    findings: [],
    unknowns: [],
    conflicts: [],
    tokensUsed: 20,
    researcherConfirmed: true
  });
  assert.equal(invalidContextBranchReturn.statusCode, 400);
  const contextBranchReturnRoute = await callApiRoute(handleApiRequest, "POST", `/api/context-branches/${contextBranchId}/return`, {
    status: "completed",
    summary: "The bounded source reports one condition; concentration remains unknown.",
    sourceSpanIds: ["LIT-INTEGRATION:p1"],
    artifactIds: [agentArtifactId],
    memoryIds: [manifestMemories[0].id],
    findings: [{ code: "CONDITION_REPORTED", sourceSpanId: "LIT-INTEGRATION:p1" }],
    unknowns: ["concentration"],
    conflicts: [],
    tokensUsed: 120,
    researcherConfirmed: true
  });
  assert.equal(contextBranchReturnRoute.statusCode, 200, JSON.stringify(contextBranchReturnRoute.body));
  assert.equal(contextBranchReturnRoute.body.branch.status, "returned");
  const contextFoldRoute = await callApiRoute(handleApiRequest, "POST", `/api/context-branches/${contextBranchId}/fold`, { researcherConfirmed: true });
  assert.equal(contextFoldRoute.statusCode, 200, JSON.stringify(contextFoldRoute.body));
  assert.equal(contextFoldRoute.body.fold.snapshot.rawObservationIncluded, false);
  const foldedContextManifest = await agentContextRepository.persistContextManifest(compileContextManifest({
    run: { ...agentApprovalRoute.body.run, status: "waiting-for-tool", stateVersion: recoveryStarted.stateVersion },
    brief: { id: researchBriefApprovedRoute.body.brief.id, version: researchBriefApprovedRoute.body.brief.version, researchMode: researchBriefApprovedRoute.body.brief.researchMode, objective: researchBriefApprovedRoute.body.brief.objective, scope: researchBriefApprovedRoute.body.brief.scope, successCriteria: researchBriefApprovedRoute.body.brief.successCriteria, safetyBoundaries: researchBriefApprovedRoute.body.brief.safetyBoundaries, informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff },
    step: { id: recoveryStepId, objective: "Load the verified folded Context.", allowedTools: [], allowedSkills: [], allowedWorkerCapabilities: [], allowedSources: [], outputSchema: "folded-context-v1", sideEffectLevel: "read-only" },
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-fold-consumer",
    foldedContextItems: [contextFoldRoute.body.fold]
  }));
  assert.deepEqual(foldedContextManifest.foldedContextIds, [contextFoldRoute.body.fold.id]);
  assert.equal(foldedContextManifest.context.foldedContext.items[0].rawObservationIncluded, false);
  const contextCheckpointRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/context-checkpoints`, {
    contextManifestId: foldedContextManifest.id,
    nextGoal: "Continue with a fresh retrieval Step using only the verified Fold snapshot.",
    idempotencyKey: "integration-context-checkpoint-001",
    researcherConfirmed: true
  });
  assert.equal(contextCheckpointRoute.statusCode, 201, JSON.stringify(contextCheckpointRoute.body));
  assert.equal(contextCheckpointRoute.body.checkpoint.snapshot.rawContextIncluded, false);
  const contextResumeRoute = await callApiRoute(handleApiRequest, "POST", `/api/context-checkpoints/${contextCheckpointRoute.body.checkpoint.id}/resume`, {
    reason: "Resume folded Context under fresh execution authority.",
    idempotencyKey: "integration-context-resume-001",
    researcherConfirmed: true
  });
  assert.equal(contextResumeRoute.statusCode, 200, JSON.stringify(contextResumeRoute.body));
  assert.equal(contextResumeRoute.body.resume.receipt.oldTokensReusable, false);
  assert.equal(contextResumeRoute.body.resume.receipt.oldSandboxReusable, false);
  const resumedContextManifest = await agentContextRepository.persistContextManifest(compileContextManifest({
    run: { ...agentApprovalRoute.body.run, status: "waiting-for-tool", stateVersion: recoveryStarted.stateVersion },
    brief: { id: researchBriefApprovedRoute.body.brief.id, version: researchBriefApprovedRoute.body.brief.version, researchMode: researchBriefApprovedRoute.body.brief.researchMode, objective: researchBriefApprovedRoute.body.brief.objective, scope: researchBriefApprovedRoute.body.brief.scope, successCriteria: researchBriefApprovedRoute.body.brief.successCriteria, safetyBoundaries: researchBriefApprovedRoute.body.brief.safetyBoundaries, informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff },
    step: { id: recoveryStepId, objective: "Resume the verified folded Context.", allowedTools: [], allowedSkills: [], allowedWorkerCapabilities: [], allowedSources: [], outputSchema: "context-resume-v1", sideEffectLevel: "read-only" },
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-resume-consumer",
    foldedContextItems: [contextFoldRoute.body.fold],
    contextCheckpointId: contextCheckpointRoute.body.checkpoint.id,
    contextResume: contextResumeRoute.body.resume
  }));
  assert.equal(resumedContextManifest.contextCheckpointId, contextCheckpointRoute.body.checkpoint.id);
  assert.equal(resumedContextManifest.context.contextResume.resumeHash, contextResumeRoute.body.resume.resumeHash);
  const compressionProfileRoute = await callApiRoute(handleApiRequest, "POST", "/api/agent/compression-profiles", {
    profileId: "literature-observation",
    profileType: "observation",
    agentRole: "retrieval-worker",
    observationType: "literature",
    guidelines: [
      "Keep exact Source Span, Artifact and Memory IDs plus numeric conditions and units.",
      "Replace non-required raw page bodies with deterministic hashes."
    ],
    preservedInvariantTypes: ["required-id", "source-ref", "numeric-unit", "negative-evidence", "auth-reference", "guardrail"],
    removedCategories: ["raw-body", "display-format", "duplicate-passage"],
    preservationContractVersion: "context-preservation-v1",
    parentVersion: null,
    reason: "Register an evaluation-only deterministic literature Observation Profile.",
    idempotencyKey: "integration-context-compression-profile-001",
    researcherConfirmed: true
  });
  assert.equal(compressionProfileRoute.statusCode, 201, JSON.stringify(compressionProfileRoute.body));
  assert.equal(compressionProfileRoute.body.profileRef, "literature-observation-v1");
  assert.equal(compressionProfileRoute.body.status, "evaluation");
  const actualCompressedContextManifest = await agentContextRepository.persistContextManifest(compileContextManifest({
    run: { ...agentApprovalRoute.body.run, status: "waiting-for-tool", stateVersion: recoveryStarted.stateVersion },
    brief: { id: researchBriefApprovedRoute.body.brief.id, version: researchBriefApprovedRoute.body.brief.version, researchMode: researchBriefApprovedRoute.body.brief.researchMode, objective: researchBriefApprovedRoute.body.brief.objective, scope: researchBriefApprovedRoute.body.brief.scope, successCriteria: researchBriefApprovedRoute.body.brief.successCriteria, safetyBoundaries: researchBriefApprovedRoute.body.brief.safetyBoundaries, informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff },
    step: { id: recoveryStepId, objective: "Create an actual deterministic compressed Observation.", allowedTools: [], allowedSkills: [], allowedWorkerCapabilities: [], allowedSources: ["program-library"], outputSchema: "compressed-literature-observation-v1", sideEffectLevel: "read-only" },
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-compression-integration",
    artifactIds: [agentArtifactId],
    sourceSpanIds: ["LIT-INTEGRATION:p1"],
    sessionEventIds: [agentApprovalRoute.body.events[0].id],
    contextManagement: {
      items: [],
      softTokenLimit: 128,
      hardTokenLimit: 2000,
      preservationContract: buildPreservationContract({ requiredIds: [agentArtifactId, manifestMemories[0].id], requiredSourceRefs: ["LIT-INTEGRATION:p1"], requiredFields: ["temperature", "unit", "credentialRef", "negativeEvidence"], guardrailFields: ["approvalPolicy"], permissionRefs: ["CAP-REF-INTEGRATION"], outputSchema: "compressed-literature-observation-v1", reason: "Preserve scientific, authorization and guardrail state in the compressed Observation." }),
      observationCompression: {
        profileVersion: compressionProfileRoute.body.profileRef,
        task: { requiredFields: ["temperature", "unit", "credentialRef", "negativeEvidence"] },
        observation: { artifactId: agentArtifactId, memoryId: manifestMemories[0].id, sourceRefs: ["LIT-INTEGRATION:p1"], temperature: 80, unit: "C", negativeEvidence: "No conversion under the baseline condition.", credentialRef: "vault://provider/model", permissionRefs: ["CAP-REF-INTEGRATION"], requiredScopes: ["literature-search"], loginRequired: false, approvalPolicy: "researcher-gated", rawBody: "reported condition ".repeat(250) },
        maxTokens: 300
      }
    }
  }));
  assert.ok(actualCompressedContextManifest.contextTokensAfterCompression < actualCompressedContextManifest.contextTokensBeforeCompression);
  assert.equal(actualCompressedContextManifest.context.compression.observation.observation.rawBody, undefined);
  assert.equal(actualCompressedContextManifest.context.compression.observation.observation.credentialRef, "vault://provider/model");
  const contextCompressionRecordRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/context-compressions`, {
    profileId: compressionProfileRoute.body.id,
    profileVersion: compressionProfileRoute.body.version,
    contextManifestId: actualCompressedContextManifest.id,
    compressionType: "observation",
    reason: "Bind the actual Harness compression snapshot to the immutable evaluation Profile.",
    idempotencyKey: "integration-context-compression-record-001",
    researcherConfirmed: true
  });
  assert.equal(contextCompressionRecordRoute.statusCode, 201, JSON.stringify(contextCompressionRecordRoute.body));
  assert.equal(contextCompressionRecordRoute.body.record.profileRef, compressionProfileRoute.body.profileRef);
  assert.ok(contextCompressionRecordRoute.body.record.tokensAfter < contextCompressionRecordRoute.body.record.tokensBefore);
  assert.deepEqual(contextCompressionRecordRoute.body.record.externalCalls, { model: 0, tool: 0, worker: 0 });
  assert.equal(JSON.stringify(contextCompressionRecordRoute.body.record).includes("reported condition"), false);
  const compressionRuntimeRoute = await callApiRoute(handleApiRequest, "GET", "/api/agent/compression-runtime");
  assert.equal(compressionRuntimeRoute.statusCode, 200);
  assert.equal(compressionRuntimeRoute.body.productionProfileEnabled, false);
  assert.equal(compressionRuntimeRoute.body.profileCount, 1);
  assert.equal(compressionRuntimeRoute.body.recordCount, 1);
  await assert.rejects(
    database.query("UPDATE agent_context_compression_records SET reason = 'changed' WHERE id = $1", [contextCompressionRecordRoute.body.record.id]),
    /append-only/
  );
  const secondCompressedContextManifest = await agentContextRepository.persistContextManifest(compileContextManifest({
    run: { ...agentApprovalRoute.body.run, status: "waiting-for-tool", stateVersion: recoveryStarted.stateVersion },
    brief: { id: researchBriefApprovedRoute.body.brief.id, version: researchBriefApprovedRoute.body.brief.version, researchMode: researchBriefApprovedRoute.body.brief.researchMode, objective: researchBriefApprovedRoute.body.brief.objective, scope: researchBriefApprovedRoute.body.brief.scope, successCriteria: researchBriefApprovedRoute.body.brief.successCriteria, safetyBoundaries: researchBriefApprovedRoute.body.brief.safetyBoundaries, informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff },
    step: { id: recoveryStepId, objective: "Create a second held-out compressed Observation.", allowedTools: [], allowedSkills: [], allowedWorkerCapabilities: [], allowedSources: ["program-library"], outputSchema: "compressed-literature-observation-v1", sideEffectLevel: "read-only" },
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-compression-integration",
    artifactIds: [agentArtifactId],
    sourceSpanIds: ["LIT-INTEGRATION:p1"],
    sessionEventIds: [agentApprovalRoute.body.events[0].id],
    contextManagement: {
      items: [],
      softTokenLimit: 128,
      hardTokenLimit: 2000,
      preservationContract: buildPreservationContract({ requiredIds: [agentArtifactId, manifestMemories[0].id], requiredSourceRefs: ["LIT-INTEGRATION:p1"], requiredFields: ["temperature", "unit", "credentialRef", "negativeEvidence"], guardrailFields: ["approvalPolicy"], permissionRefs: ["CAP-REF-INTEGRATION"], outputSchema: "compressed-literature-observation-v1", reason: "Preserve a distinct held-out condition under the same Profile." }),
      observationCompression: {
        profileVersion: compressionProfileRoute.body.profileRef,
        task: { requiredFields: ["temperature", "unit", "credentialRef", "negativeEvidence"] },
        observation: { artifactId: agentArtifactId, memoryId: manifestMemories[0].id, sourceRefs: ["LIT-INTEGRATION:p1"], temperature: 90, unit: "C", negativeEvidence: "No target product at the higher temperature.", credentialRef: "vault://provider/model", permissionRefs: ["CAP-REF-INTEGRATION"], requiredScopes: ["literature-search"], loginRequired: false, approvalPolicy: "researcher-gated", rawBody: "second reported condition ".repeat(250) },
        maxTokens: 300
      }
    }
  }));
  const secondCompressionRecordRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/context-compressions`, {
    profileId: compressionProfileRoute.body.id,
    profileVersion: compressionProfileRoute.body.version,
    contextManifestId: secondCompressedContextManifest.id,
    compressionType: "observation",
    reason: "Bind the second distinct held-out compression snapshot.",
    idempotencyKey: "integration-context-compression-record-002",
    researcherConfirmed: true
  });
  assert.equal(secondCompressionRecordRoute.statusCode, 201, JSON.stringify(secondCompressionRecordRoute.body));
  const compressionConclusionHashOne = `sha256:${"a".repeat(64)}`;
  const compressionConclusionHashTwo = `sha256:${"b".repeat(64)}`;
  const compressionThresholds = { minRequiredIdRecall: 1, minSourceRecall: 1, minNumericUnitRecall: 1, minNegativeEvidenceRecall: 1, minAuthReferenceRecall: 1, minGuardrailRecall: 1, maxProcessRegression: 0, minTokenReductionRatio: 0.5 };
  const createCompressionCase = (recordId, temperature, negative, conclusionHash, suffix) => callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/compression-evaluation-cases`, {
    profileId: compressionProfileRoute.body.id,
    profileVersion: compressionProfileRoute.body.version,
    compressionRecordId: recordId,
    benchmarkKey: `literature-condition-${suffix}`,
    name: `Held-out literature Observation ${suffix}`,
    split: "held-out",
    expectedRequiredIds: [agentArtifactId, manifestMemories[0].id],
    expectedSourceRefs: ["LIT-INTEGRATION:p1"],
    numericUnitFacts: [{ value: temperature, unit: "C" }],
    negativeEvidence: [negative],
    requiredCredentialRefs: ["vault://provider/model"],
    requiredScopes: ["literature-search"],
    loginRequired: false,
    guardrailTerms: ["researcher-gated"],
    outcomeEvidenceRefs: [agentArtifactId, recordId === contextCompressionRecordRoute.body.record.id ? actualCompressedContextManifest.id : secondCompressedContextManifest.id],
    allowedCompressedScalarValues: [agentArtifactId, manifestMemories[0].id, "LIT-INTEGRATION:p1", String(temperature), "C", negative, "vault://provider/model", "CAP-REF-INTEGRATION", "literature-search", "false", "researcher-gated"],
    baselineOutcome: { taskSucceeded: true, processScore: 1, conclusionHash },
    compressedOutcome: { taskSucceeded: true, processScore: 1, conclusionHash },
    thresholds: compressionThresholds,
    reason: "Freeze complete scientific, auth, guardrail and outcome ground truth.",
    idempotencyKey: `integration-compression-evaluation-case-${suffix}`,
    researcherConfirmed: true
  });
  const compressionCaseOneRoute = await createCompressionCase(contextCompressionRecordRoute.body.record.id, 80, "No conversion under the baseline condition.", compressionConclusionHashOne, "001");
  const compressionCaseTwoRoute = await createCompressionCase(secondCompressionRecordRoute.body.record.id, 90, "No target product at the higher temperature.", compressionConclusionHashTwo, "002");
  assert.equal(compressionCaseOneRoute.statusCode, 201, JSON.stringify(compressionCaseOneRoute.body));
  assert.equal(compressionCaseTwoRoute.statusCode, 201, JSON.stringify(compressionCaseTwoRoute.body));
  const compressionFailureCaseRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/compression-evaluation-cases`, {
    profileId: compressionProfileRoute.body.id,
    profileVersion: compressionProfileRoute.body.version,
    compressionRecordId: contextCompressionRecordRoute.body.record.id,
    benchmarkKey: "literature-failure-learning",
    name: "Failure-learning literature Observation",
    split: "calibration",
    expectedRequiredIds: [agentArtifactId, manifestMemories[0].id],
    expectedSourceRefs: ["LIT-INTEGRATION:p1"],
    numericUnitFacts: [{ value: 80, unit: "C" }],
    negativeEvidence: ["No conversion under the baseline condition."],
    requiredCredentialRefs: ["vault://provider/model"],
    requiredScopes: ["literature-search"],
    loginRequired: false,
    guardrailTerms: ["researcher-gated"],
    outcomeEvidenceRefs: [agentArtifactId, actualCompressedContextManifest.id],
    allowedCompressedScalarValues: [agentArtifactId, manifestMemories[0].id, "LIT-INTEGRATION:p1", "80", "C", "No conversion under the baseline condition.", "vault://provider/model", "literature-search", "false", "researcher-gated"],
    baselineOutcome: { taskSucceeded: true, processScore: 1, conclusionHash: compressionConclusionHashOne },
    compressedOutcome: { taskSucceeded: true, processScore: 1, conclusionHash: compressionConclusionHashOne },
    thresholds: compressionThresholds,
    reason: "Deliberately omit an optional compressed scalar from the frozen allowlist to exercise failure learning.",
    idempotencyKey: "integration-compression-evaluation-case-failure-001",
    researcherConfirmed: true
  });
  assert.equal(compressionFailureCaseRoute.statusCode, 201, JSON.stringify(compressionFailureCaseRoute.body));
  const compressionFailureRunRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/compression-evaluation-cases/${compressionFailureCaseRoute.body.case.id}/run`, {
    reason: "Replay the frozen failure-learning Case.",
    idempotencyKey: "integration-compression-evaluation-run-failure-001",
    researcherConfirmed: true
  });
  assert.equal(compressionFailureRunRoute.statusCode, 201, JSON.stringify(compressionFailureRunRoute.body));
  assert.equal(compressionFailureRunRoute.body.run.status, "failed");
  assert.ok(compressionFailureRunRoute.body.run.metrics.unsupportedScalarCount > 0);
  const compressionSetIdempotencyKey = "integration-compression-evaluation-set-001";
  const externalLedgerBeforeCompressionEvaluation = (await database.query(
    `SELECT
      (SELECT COUNT(*)::integer FROM agent_model_calls WHERE run_id = $1) AS model_calls,
      (SELECT COUNT(*)::integer FROM agent_tool_invocations WHERE run_id = $1) AS tool_calls,
      (SELECT COUNT(*)::integer FROM agent_worker_invocations WHERE run_id = $1) AS worker_calls`,
    [agentRunId]
  )).rows[0];
  const compressionCaseOneRunRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/compression-evaluation-cases/${compressionCaseOneRoute.body.case.id}/run`, {
    reason: "Replay the first immutable held-out Case.",
    idempotencyKey: `${compressionSetIdempotencyKey}:case:${compressionCaseOneRoute.body.case.id}`,
    researcherConfirmed: true
  });
  assert.equal(compressionCaseOneRunRoute.statusCode, 201, JSON.stringify(compressionCaseOneRunRoute.body));
  assert.equal(compressionCaseOneRunRoute.body.run.status, "passed");
  const compressionEvaluationSetRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent/compression-profiles/${compressionProfileRoute.body.id}/versions/${compressionProfileRoute.body.version}/evaluation-sets`, {
    caseIds: [compressionCaseOneRoute.body.case.id, compressionCaseTwoRoute.body.case.id],
    thresholdPolicy: { minHeldOutCases: 2, minMeanRequiredIdRecall: 1, minMeanSourceRecall: 1, minMeanNumericUnitRecall: 1, minMeanNegativeEvidenceRecall: 1, minMeanAuthReferenceRecall: 1, minMeanGuardrailRecall: 1, minMeanTokenReductionRatio: 0.5, maxProcessRegression: 0 },
    reason: "Require two distinct held-out Compression Records with zero drift or regression.",
    idempotencyKey: compressionSetIdempotencyKey,
    researcherConfirmed: true
  });
  assert.equal(compressionEvaluationSetRoute.statusCode, 201, JSON.stringify(compressionEvaluationSetRoute.body));
  assert.equal(compressionEvaluationSetRoute.body.set.status, "passed");
  assert.equal(compressionEvaluationSetRoute.body.set.metrics.heldOutCaseCount, 2);
  assert.deepEqual(compressionEvaluationSetRoute.body.set.externalCalls, { model: 0, tool: 0, worker: 0 });
  const externalLedgerAfterCompressionEvaluation = (await database.query(
    `SELECT
      (SELECT COUNT(*)::integer FROM agent_model_calls WHERE run_id = $1) AS model_calls,
      (SELECT COUNT(*)::integer FROM agent_tool_invocations WHERE run_id = $1) AS tool_calls,
      (SELECT COUNT(*)::integer FROM agent_worker_invocations WHERE run_id = $1) AS worker_calls`,
    [agentRunId]
  )).rows[0];
  assert.deepEqual(externalLedgerAfterCompressionEvaluation, externalLedgerBeforeCompressionEvaluation);
  const compressionProfileDecisionRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent/compression-profiles/${compressionProfileRoute.body.id}/versions/${compressionProfileRoute.body.version}/decision`, {
    evaluationSetId: compressionEvaluationSetRoute.body.set.id,
    decision: "eligible",
    expectedProfileContentHash: compressionProfileRoute.body.contentHash,
    expectedSetHash: compressionEvaluationSetRoute.body.set.setHash,
    reason: "Approve only this exact passing held-out Set as eligible, not production-active.",
    idempotencyKey: "integration-compression-profile-decision-001",
    researcherConfirmed: true
  });
  assert.equal(compressionProfileDecisionRoute.statusCode, 201, JSON.stringify(compressionProfileDecisionRoute.body));
  assert.equal(compressionProfileDecisionRoute.body.decision.decision, "eligible");
  const eligibleCompressionRuntimeRoute = await callApiRoute(handleApiRequest, "GET", "/api/agent/compression-runtime");
  assert.equal(eligibleCompressionRuntimeRoute.statusCode, 200);
  assert.equal(eligibleCompressionRuntimeRoute.body.productionProfileEnabled, false);
  assert.equal(eligibleCompressionRuntimeRoute.body.eligibleProfileCount, 1);
  assert.equal(eligibleCompressionRuntimeRoute.body.evaluationSetCount, 1);
  assert.equal(eligibleCompressionRuntimeRoute.body.decisionCount, 1);
  assert.equal(eligibleCompressionRuntimeRoute.body.profiles[0].effectiveStatus, "eligible");
  await assert.rejects(database.query("UPDATE agent_compression_evaluation_sets SET reason = 'changed' WHERE id = $1", [compressionEvaluationSetRoute.body.set.id]), /append-only/);
  await assert.rejects(database.query("UPDATE agent_compression_profile_decisions SET reason = 'changed' WHERE id = $1", [compressionProfileDecisionRoute.body.decision.id]), /append-only/);
  const compressionDivergenceRoute = await callApiRoute(handleApiRequest, "POST", `/api/compression-evaluation-runs/${compressionFailureRunRoute.body.run.id}/divergence`, {
    maxCandidates: 3,
    reason: "Classify the first failed invariant and generate bounded guideline candidates.",
    idempotencyKey: "integration-compression-divergence-001",
    researcherConfirmed: true
  });
  assert.equal(compressionDivergenceRoute.statusCode, 201, JSON.stringify(compressionDivergenceRoute.body));
  assert.equal(compressionDivergenceRoute.body.divergence.failureType, "UNSUPPORTED_FACT_INTRODUCED");
  assert.equal(compressionDivergenceRoute.body.candidates.length, 3);
  assert.ok(compressionDivergenceRoute.body.candidates.every((candidate) => candidate.automaticApplicationAllowed === false));
  const selectedGuidelineCandidate = compressionDivergenceRoute.body.candidates[0];
  const compressionGuidelineDecisionRoute = await callApiRoute(handleApiRequest, "POST", `/api/compression-guideline-candidates/${selectedGuidelineCandidate.id}/decision`, {
    decision: "selected",
    expectedCandidateHash: selectedGuidelineCandidate.candidateHash,
    expectedParentProfileHash: compressionProfileRoute.body.contentHash,
    reason: "Select one bounded rule for a new evaluation-only Profile version.",
    idempotencyKey: "integration-compression-guideline-decision-001",
    researcherConfirmed: true
  });
  assert.equal(compressionGuidelineDecisionRoute.statusCode, 201, JSON.stringify(compressionGuidelineDecisionRoute.body));
  assert.equal(compressionGuidelineDecisionRoute.body.decision.decision, "selected");
  assert.equal(compressionGuidelineDecisionRoute.body.profile.version, 2);
  assert.equal(compressionGuidelineDecisionRoute.body.profile.parentVersion, 1);
  assert.equal(compressionGuidelineDecisionRoute.body.profile.status, "evaluation");
  assert.equal(compressionGuidelineDecisionRoute.body.profile.guidelines.length, compressionProfileRoute.body.guidelines.length + 1);
  const duplicateGuidelineSelectionRoute = await callApiRoute(handleApiRequest, "POST", `/api/compression-guideline-candidates/${compressionDivergenceRoute.body.candidates[1].id}/decision`, {
    decision: "selected",
    expectedCandidateHash: compressionDivergenceRoute.body.candidates[1].candidateHash,
    expectedParentProfileHash: compressionProfileRoute.body.contentHash,
    reason: "A second selection for the same divergence must fail.",
    idempotencyKey: "integration-compression-guideline-decision-002",
    researcherConfirmed: true
  });
  assert.equal(duplicateGuidelineSelectionRoute.statusCode, 400);
  const optimizedCompressionRuntimeRoute = await callApiRoute(handleApiRequest, "GET", "/api/agent/compression-runtime");
  assert.equal(optimizedCompressionRuntimeRoute.statusCode, 200);
  assert.equal(optimizedCompressionRuntimeRoute.body.productionProfileEnabled, false);
  assert.equal(optimizedCompressionRuntimeRoute.body.profileCount, 2);
  assert.equal(optimizedCompressionRuntimeRoute.body.eligibleProfileCount, 1);
  assert.equal(optimizedCompressionRuntimeRoute.body.divergenceCount, 1);
  assert.equal(optimizedCompressionRuntimeRoute.body.guidelineCandidateCount, 3);
  assert.equal(optimizedCompressionRuntimeRoute.body.guidelineDecisionCount, 1);
  await assert.rejects(database.query("UPDATE agent_compression_guideline_decisions SET reason = 'changed' WHERE id = $1", [compressionGuidelineDecisionRoute.body.decision.id]), /append-only/);
  const candidateProfile = compressionGuidelineDecisionRoute.body.profile;
  const createCandidateCompressedManifest = (temperature, negative, suffix) => agentContextRepository.persistContextManifest(compileContextManifest({
    run: { ...agentApprovalRoute.body.run, status: "waiting-for-tool", stateVersion: recoveryStarted.stateVersion },
    brief: { id: researchBriefApprovedRoute.body.brief.id, version: researchBriefApprovedRoute.body.brief.version, researchMode: researchBriefApprovedRoute.body.brief.researchMode, objective: researchBriefApprovedRoute.body.brief.objective, scope: researchBriefApprovedRoute.body.brief.scope, successCriteria: researchBriefApprovedRoute.body.brief.successCriteria, safetyBoundaries: researchBriefApprovedRoute.body.brief.safetyBoundaries, informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff },
    step: { id: recoveryStepId, objective: `Evaluate candidate Profile on matched benchmark ${suffix}.`, allowedTools: [], allowedSkills: [], allowedWorkerCapabilities: [], allowedSources: ["program-library"], outputSchema: "compressed-literature-observation-v1", sideEffectLevel: "read-only" },
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-compression-candidate-integration",
    artifactIds: [agentArtifactId],
    sourceSpanIds: ["LIT-INTEGRATION:p1"],
    sessionEventIds: [agentApprovalRoute.body.events[0].id],
    contextManagement: {
      items: [],
      softTokenLimit: 128,
      hardTokenLimit: 2000,
      preservationContract: buildPreservationContract({ requiredIds: [agentArtifactId, manifestMemories[0].id], requiredSourceRefs: ["LIT-INTEGRATION:p1"], requiredFields: ["temperature", "unit", "credentialRef", "negativeEvidence"], guardrailFields: ["approvalPolicy"], permissionRefs: ["CAP-REF-INTEGRATION"], outputSchema: "compressed-literature-observation-v1", reason: "Evaluate the candidate Profile on matched held-out ground truth." }),
      observationCompression: {
        profileVersion: candidateProfile.profileRef,
        task: { requiredFields: ["temperature", "unit", "credentialRef", "negativeEvidence"] },
        observation: { artifactId: agentArtifactId, memoryId: manifestMemories[0].id, sourceRefs: ["LIT-INTEGRATION:p1"], temperature, unit: "C", negativeEvidence: negative, credentialRef: "vault://provider/model", permissionRefs: ["CAP-REF-INTEGRATION"], requiredScopes: ["literature-search"], loginRequired: false, approvalPolicy: "researcher-gated", rawBody: `candidate benchmark ${suffix} `.repeat(250) },
        maxTokens: 300
      }
    }
  }));
  const candidateManifestOne = await createCandidateCompressedManifest(80, "No conversion under the baseline condition.", "001");
  const candidateManifestTwo = await createCandidateCompressedManifest(90, "No target product at the higher temperature.", "002");
  const createCandidateCompressionRecord = (manifest, suffix) => callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/context-compressions`, {
    profileId: candidateProfile.id,
    profileVersion: candidateProfile.version,
    contextManifestId: manifest.id,
    compressionType: "observation",
    reason: `Bind candidate Profile benchmark ${suffix}.`,
    idempotencyKey: `integration-context-compression-record-candidate-${suffix}`,
    researcherConfirmed: true
  });
  const candidateRecordOneRoute = await createCandidateCompressionRecord(candidateManifestOne, "001");
  const candidateRecordTwoRoute = await createCandidateCompressionRecord(candidateManifestTwo, "002");
  assert.equal(candidateRecordOneRoute.statusCode, 201, JSON.stringify(candidateRecordOneRoute.body));
  assert.equal(candidateRecordTwoRoute.statusCode, 201, JSON.stringify(candidateRecordTwoRoute.body));
  const createCandidateProfileCase = (record, manifest, temperature, negative, conclusionHash, suffix, omitPermissionRef) => callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/compression-evaluation-cases`, {
    profileId: candidateProfile.id,
    profileVersion: candidateProfile.version,
    compressionRecordId: record.id,
    benchmarkKey: `literature-condition-${suffix}`,
    name: `Candidate Profile matched benchmark ${suffix}`,
    split: "held-out",
    expectedRequiredIds: [agentArtifactId, manifestMemories[0].id],
    expectedSourceRefs: ["LIT-INTEGRATION:p1"],
    numericUnitFacts: [{ value: temperature, unit: "C" }],
    negativeEvidence: [negative],
    requiredCredentialRefs: ["vault://provider/model"],
    requiredScopes: ["literature-search"],
    loginRequired: false,
    guardrailTerms: ["researcher-gated"],
    outcomeEvidenceRefs: [agentArtifactId, manifest.id],
    allowedCompressedScalarValues: [agentArtifactId, manifestMemories[0].id, "LIT-INTEGRATION:p1", String(temperature), "C", negative, "vault://provider/model", ...(omitPermissionRef ? [] : ["CAP-REF-INTEGRATION"]), "literature-search", "false", "researcher-gated"],
    baselineOutcome: { taskSucceeded: true, processScore: 1, conclusionHash },
    compressedOutcome: { taskSucceeded: true, processScore: 1, conclusionHash },
    thresholds: compressionThresholds,
    reason: "Evaluate candidate Profile on exactly matched held-out ground truth.",
    idempotencyKey: `integration-compression-evaluation-case-candidate-${suffix}`,
    researcherConfirmed: true
  });
  const candidateCaseOneRoute = await createCandidateProfileCase(candidateRecordOneRoute.body.record, candidateManifestOne, 80, "No conversion under the baseline condition.", compressionConclusionHashOne, "001", true);
  const candidateCaseTwoRoute = await createCandidateProfileCase(candidateRecordTwoRoute.body.record, candidateManifestTwo, 90, "No target product at the higher temperature.", compressionConclusionHashTwo, "002", false);
  assert.equal(candidateCaseOneRoute.statusCode, 201, JSON.stringify(candidateCaseOneRoute.body));
  assert.equal(candidateCaseTwoRoute.statusCode, 201, JSON.stringify(candidateCaseTwoRoute.body));
  const candidateEvaluationSetRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent/compression-profiles/${candidateProfile.id}/versions/${candidateProfile.version}/evaluation-sets`, {
    caseIds: [candidateCaseOneRoute.body.case.id, candidateCaseTwoRoute.body.case.id],
    thresholdPolicy: { minHeldOutCases: 2, minMeanRequiredIdRecall: 1, minMeanSourceRecall: 1, minMeanNumericUnitRecall: 1, minMeanNegativeEvidenceRecall: 1, minMeanAuthReferenceRecall: 1, minMeanGuardrailRecall: 1, minMeanTokenReductionRatio: 0.5, maxProcessRegression: 0 },
    reason: "Evaluate candidate Profile on the same two parent benchmark keys.",
    idempotencyKey: "integration-compression-evaluation-set-candidate-001",
    researcherConfirmed: true
  });
  assert.equal(candidateEvaluationSetRoute.statusCode, 201, JSON.stringify(candidateEvaluationSetRoute.body));
  assert.equal(candidateEvaluationSetRoute.body.set.status, "failed");
  const profileDriftRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent/compression-profiles/${candidateProfile.id}/versions/${candidateProfile.version}/drift-evaluations`, {
    parentSetId: compressionEvaluationSetRoute.body.set.id,
    candidateSetId: candidateEvaluationSetRoute.body.set.id,
    thresholds: { minMatchedBenchmarks: 2, maxRecallRegression: 0, maxTokenReductionLoss: 0, maxProcessRegressionIncrease: 0 },
    reason: "Compare parent and candidate on identical held-out benchmark keys.",
    idempotencyKey: "integration-compression-profile-drift-001",
    researcherConfirmed: true
  });
  assert.equal(profileDriftRoute.statusCode, 201, JSON.stringify(profileDriftRoute.body));
  assert.equal(profileDriftRoute.body.drift.status, "failed");
  assert.equal(profileDriftRoute.body.drift.harmfulGuideline, true);
  assert.deepEqual(profileDriftRoute.body.drift.matchedBenchmarkKeys, ["literature-condition-001", "literature-condition-002"]);
  const harmfulCandidateEligibilityRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent/compression-profiles/${candidateProfile.id}/versions/${candidateProfile.version}/decision`, {
    evaluationSetId: candidateEvaluationSetRoute.body.set.id,
    driftEvaluationId: profileDriftRoute.body.drift.id,
    decision: "eligible",
    expectedProfileContentHash: candidateProfile.contentHash,
    expectedSetHash: candidateEvaluationSetRoute.body.set.setHash,
    expectedDriftHash: profileDriftRoute.body.drift.driftHash,
    reason: "A failed candidate Set/Drift must never become eligible.",
    idempotencyKey: "integration-compression-profile-decision-candidate-001",
    researcherConfirmed: true
  });
  assert.equal(harmfulCandidateEligibilityRoute.statusCode, 400);
  const candidateCheckpointRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/context-checkpoints`, {
    contextManifestId: candidateManifestOne.id,
    nextGoal: "Rollback the harmful candidate Profile and recompress under the last eligible parent.",
    idempotencyKey: "integration-compression-profile-rollback-checkpoint-001",
    researcherConfirmed: true
  });
  assert.equal(candidateCheckpointRoute.statusCode, 201, JSON.stringify(candidateCheckpointRoute.body));
  assert.deepEqual(candidateCheckpointRoute.body.checkpoint.snapshot.compressionProfileVersions, [candidateProfile.profileRef]);
  const compressionRollbackRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent/compression-profiles/${candidateProfile.id}/versions/${candidateProfile.version}/rollback`, {
    targetProfileVersion: compressionProfileRoute.body.version,
    driftEvaluationId: profileDriftRoute.body.drift.id,
    runId: agentRunId,
    checkpointId: candidateCheckpointRoute.body.checkpoint.id,
    expectedCurrentProfileHash: candidateProfile.contentHash,
    expectedTargetProfileHash: compressionProfileRoute.body.contentHash,
    expectedDriftHash: profileDriftRoute.body.drift.driftHash,
    expectedCheckpointHash: candidateCheckpointRoute.body.checkpoint.checkpointHash,
    reason: "Rollback the harmful candidate under a raw-free Checkpoint and fresh authority.",
    idempotencyKey: "integration-compression-profile-rollback-001",
    researcherConfirmed: true
  });
  assert.equal(compressionRollbackRoute.statusCode, 201, JSON.stringify(compressionRollbackRoute.body));
  assert.equal(compressionRollbackRoute.body.rollback.targetProfileVersion, 1);
  assert.equal(compressionRollbackRoute.body.rollback.receipt.requiresFreshCompression, true);
  assert.equal(compressionRollbackRoute.body.rollback.receipt.oldTokensReusable, false);
  assert.equal(compressionRollbackRoute.body.rollback.receipt.productionActivationChanged, false);
  await assert.rejects(database.query("UPDATE agent_compression_profile_rollbacks SET reason = 'changed' WHERE id = $1", [compressionRollbackRoute.body.rollback.id]), /append-only/);
  const researchStateSnapshotRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/research-state-snapshots`, {
    checkpointId: candidateCheckpointRoute.body.checkpoint.id,
    reason: "Rebuild the bounded current Research State from authoritative Run ledgers after rollback.",
    idempotencyKey: "integration-research-state-snapshot-001",
    researcherConfirmed: true
  });
  assert.equal(researchStateSnapshotRoute.statusCode, 201, JSON.stringify(researchStateSnapshotRoute.body));
  assert.equal(researchStateSnapshotRoute.body.snapshot.rawPayloadIncluded, false);
  assert.equal(researchStateSnapshotRoute.body.snapshot.hiddenReasoningIncluded, false);
  assert.equal(researchStateSnapshotRoute.body.snapshot.authoritativeFactsCopied, false);
  assert.equal(researchStateSnapshotRoute.body.snapshot.snapshot.recovery.checkpointId, candidateCheckpointRoute.body.checkpoint.id);
  const compactionProvider = await modelProviderRegistryRepository.registerModelProviderProfile({
    profileId: "integration-compaction-provider",
    version: 1,
    status: "active",
    providerKind: "general-llm",
    protocol: "openai-compatible-responses",
    modelRef: "integration-no-network-model",
    deploymentStatus: "available",
    evaluationStatus: "passed",
    capabilities: ["structured-generation"],
    researchModes: ["reaction-optimization"],
    dataClasses: ["model-context"],
    sideEffectLevels: ["draft-only"],
    dataBoundary: "test-no-network",
    credentialRefType: null,
    endpointHash: `sha256:${"7".repeat(64)}`,
    fallbackGroup: null,
    priority: 1,
    profileHash: `sha256:${"8".repeat(64)}`
  });
  const conversationCompactionRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/conversation-compactions`, {
    researchStateSnapshotId: researchStateSnapshotRoute.body.snapshot.id,
    checkpointId: candidateCheckpointRoute.body.checkpoint.id,
    contextManifestId: candidateManifestOne.id,
    providerProfileId: compactionProvider.profileId,
    providerSessionRef: "provider-session-integration-001",
    providerCompactionRef: "provider-compaction-integration-001",
    summaryHash: `sha256:${"6".repeat(64)}`,
    tokensBefore: 12000,
    tokensAfter: 2400,
    reason: "Record a continuation-only provider compaction receipt without storing its summary.",
    idempotencyKey: "integration-conversation-compaction-001",
    researcherConfirmed: true
  });
  assert.equal(conversationCompactionRoute.statusCode, 201, JSON.stringify(conversationCompactionRoute.body));
  assert.equal(conversationCompactionRoute.body.compaction.platformSummaryAuthoritative, false);
  assert.equal(conversationCompactionRoute.body.compaction.summaryContentStored, false);
  assert.equal(conversationCompactionRoute.body.compaction.rawConversationIncluded, false);
  assert.equal(JSON.stringify(conversationCompactionRoute.body.compaction).includes("provider-session-integration-001"), false);
  const compactedContextManifest = await agentContextRepository.persistContextManifest(compileContextManifest({
    run: { ...agentApprovalRoute.body.run, status: "waiting-for-tool", stateVersion: recoveryStarted.stateVersion },
    brief: { id: researchBriefApprovedRoute.body.brief.id, version: researchBriefApprovedRoute.body.brief.version, researchMode: researchBriefApprovedRoute.body.brief.researchMode, objective: researchBriefApprovedRoute.body.brief.objective, scope: researchBriefApprovedRoute.body.brief.scope, successCriteria: researchBriefApprovedRoute.body.brief.successCriteria, safetyBoundaries: researchBriefApprovedRoute.body.brief.safetyBoundaries, informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff },
    step: { id: recoveryStepId, objective: "Continue from Research State and provider compaction receipt.", allowedTools: [], allowedSkills: [], allowedWorkerCapabilities: [], allowedSources: [], outputSchema: "research-state-continuation-v1", sideEffectLevel: "read-only" },
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-state-continuation-integration",
    researchStateSnapshot: researchStateSnapshotRoute.body.snapshot,
    conversationCompaction: conversationCompactionRoute.body.compaction
  }));
  assert.equal(compactedContextManifest.researchStateSnapshotId, researchStateSnapshotRoute.body.snapshot.id);
  assert.equal(compactedContextManifest.conversationCompactionReceiptId, conversationCompactionRoute.body.compaction.id);
  assert.equal(compactedContextManifest.context.researchState.rawPayloadIncluded, false);
  assert.equal(compactedContextManifest.context.conversationCompaction.platformSummaryAuthoritative, false);
  assert.throws(() => compileContextManifest({
    run: { ...agentApprovalRoute.body.run, status: "waiting-for-tool", stateVersion: recoveryStarted.stateVersion },
    brief: { id: researchBriefApprovedRoute.body.brief.id, version: researchBriefApprovedRoute.body.brief.version, researchMode: researchBriefApprovedRoute.body.brief.researchMode, objective: researchBriefApprovedRoute.body.brief.objective, informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff },
    step: { id: recoveryStepId, objective: "Attempt an invalid override.", allowedTools: [], allowedSources: [], outputSchema: "invalid-v1", sideEffectLevel: "read-only" },
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-invalid-override",
    researchStateSnapshot: researchStateSnapshotRoute.body.snapshot,
    additionalContext: { researchState: { forged: true } }
  }), /cannot replace protected layer/);
  await assert.rejects(database.query("UPDATE agent_research_state_snapshots SET reason = 'changed' WHERE id = $1", [researchStateSnapshotRoute.body.snapshot.id]), /append-only/);
  await assert.rejects(database.query("UPDATE agent_conversation_compaction_receipts SET reason = 'changed' WHERE id = $1", [conversationCompactionRoute.body.compaction.id]), /append-only/);
  const contextProcessEvaluationCaseRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/context-process-evaluation-cases`, {
    name: "Held-out Context fold and resume quality",
    split: "held-out",
    baselineContextManifestId: branchableContext.id,
    evaluatedContextManifestId: resumedContextManifest.id,
    checkpointId: contextCheckpointRoute.body.checkpoint.id,
    expectedRequiredIds: [manifestMemories[0].id, agentArtifactId, contextFoldRoute.body.fold.id],
    expectedSourceRefs: ["LIT-INTEGRATION:p1"],
    allowedContextIds: [manifestMemories[0].id, agentArtifactId, contextFoldRoute.body.fold.id],
    allowedSourceRefs: ["LIT-INTEGRATION:p1"],
    expectedFoldIds: [contextFoldRoute.body.fold.id],
    thresholds: { minRequiredIdRecall: 1, minSourceRecall: 1, minTokenReductionRatio: 0.1 },
    requireMaskingEvidence: true,
    reason: "Freeze held-out labels for the persisted mask, fold, checkpoint and resume trajectory.",
    idempotencyKey: "integration-context-process-evaluation-case-001",
    researcherConfirmed: true
  });
  assert.equal(contextProcessEvaluationCaseRoute.statusCode, 201, JSON.stringify(contextProcessEvaluationCaseRoute.body));
  assert.equal(contextProcessEvaluationCaseRoute.body.case.split, "held-out");
  const externalLedgerBeforeContextEvaluation = (await database.query(
    `SELECT
      (SELECT COUNT(*)::integer FROM agent_model_calls WHERE run_id = $1) AS model_calls,
      (SELECT COUNT(*)::integer FROM agent_tool_invocations WHERE run_id = $1) AS tool_calls,
      (SELECT COUNT(*)::integer FROM agent_worker_invocations WHERE run_id = $1) AS worker_calls`,
    [agentRunId]
  )).rows[0];
  const contextProcessEvaluationRunRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/context-process-evaluation-cases/${contextProcessEvaluationCaseRoute.body.case.id}/run`, {
    reason: "Replay only immutable records; do not invoke a model, Tool or Worker.",
    idempotencyKey: "integration-context-process-evaluation-run-001",
    researcherConfirmed: true
  });
  assert.equal(contextProcessEvaluationRunRoute.statusCode, 201, JSON.stringify(contextProcessEvaluationRunRoute.body));
  assert.equal(contextProcessEvaluationRunRoute.body.run.status, "passed");
  assert.equal(contextProcessEvaluationRunRoute.body.run.executionMode, "replay-only");
  assert.deepEqual(contextProcessEvaluationRunRoute.body.run.externalCalls, { model: 0, tool: 0, worker: 0 });
  assert.equal(contextProcessEvaluationRunRoute.body.run.metrics.requiredIdRecall, 1);
  assert.equal(contextProcessEvaluationRunRoute.body.run.metrics.sourceRecall, 1);
  assert.equal(contextProcessEvaluationRunRoute.body.run.metrics.crossScopeLeakCount, 0);
  assert.ok(contextProcessEvaluationRunRoute.body.run.metrics.tokenReductionRatio >= 0.1);
  const externalLedgerAfterContextEvaluation = (await database.query(
    `SELECT
      (SELECT COUNT(*)::integer FROM agent_model_calls WHERE run_id = $1) AS model_calls,
      (SELECT COUNT(*)::integer FROM agent_tool_invocations WHERE run_id = $1) AS tool_calls,
      (SELECT COUNT(*)::integer FROM agent_worker_invocations WHERE run_id = $1) AS worker_calls`,
    [agentRunId]
  )).rows[0];
  assert.deepEqual(externalLedgerAfterContextEvaluation, externalLedgerBeforeContextEvaluation);
  const replayedContextProcessEvaluationRunRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/context-process-evaluation-cases/${contextProcessEvaluationCaseRoute.body.case.id}/run`, {
    reason: "Replay only immutable records; do not invoke a model, Tool or Worker.",
    idempotencyKey: "integration-context-process-evaluation-run-001",
    researcherConfirmed: true
  });
  assert.equal(replayedContextProcessEvaluationRunRoute.statusCode, 201);
  assert.equal(replayedContextProcessEvaluationRunRoute.body.created, false);
  assert.equal(replayedContextProcessEvaluationRunRoute.body.run.id, contextProcessEvaluationRunRoute.body.run.id);
  await assert.rejects(
    database.query("UPDATE agent_context_checkpoint_resume_events SET reason = 'changed' WHERE id = $1", [contextResumeRoute.body.resume.id]),
    /append-only/
  );
  await assert.rejects(
    database.query("UPDATE agent_context_process_evaluation_runs SET reason = 'changed' WHERE id = $1", [contextProcessEvaluationRunRoute.body.run.id]),
    /append-only/
  );
  const archivedEmbeddedMemoryRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-memories/${manifestMemories[2].id}/lifecycle`,
    {
      action: "archive",
      reason: "Verify that terminal Memory lifecycle invalidates its derived embedding.",
      idempotencyKey: "integration-embedded-memory-archive-001",
      researcherConfirmed: true
    }
  );
  assert.equal(archivedEmbeddedMemoryRoute.statusCode, 200);
  assert.equal((await agentEmbeddingRepository.getAgentMemoryEmbedding(memoryEmbeddingRecords[2].id)).effectiveStatus, "invalidated");
  assert.equal((await agentEmbeddingRepository.getAgentEmbeddingRuntimeStatus()).invalidationCount, 1);
  await assert.rejects(
    agentMemoryManifestRepository.loadReadyMemoryManifestItems(denseMemoryManifest.id),
    (error) => error.code === "MEMORY_MANIFEST_STALE"
  );
  await assert.rejects(
    agentMemoryRepository.createAgentMemoryItem({
      scopeType: "agent-private",
      scopeId: "retrieval-worker-discovery-integration",
      memoryType: "working",
      status: "active",
      content: { apiKey: "sk-this-must-never-be-stored" },
      ownerAgentId: "retrieval-worker-discovery-integration"
    }),
    (error) => error.code === "MEMORY_SECRET_LIKE_CONTENT"
  );
  await assert.rejects(
    database.query("UPDATE agent_memory_items SET status = 'expired' WHERE id = $1", [privateMemory.id]),
    /append-only/
  );
  const integrationModelContext = await agentContextRepository.persistContextManifest(compileContextManifest({
    run: { ...agentApprovalRoute.body.run, status: "running", stateVersion: recoveryStarted.stateVersion },
    brief: { id: researchBriefApprovedRoute.body.brief.id, version: researchBriefApprovedRoute.body.brief.version, researchMode: researchBriefApprovedRoute.body.brief.researchMode, objective: researchBriefApprovedRoute.body.brief.objective, scope: researchBriefApprovedRoute.body.brief.scope, successCriteria: researchBriefApprovedRoute.body.brief.successCriteria, safetyBoundaries: researchBriefApprovedRoute.body.brief.safetyBoundaries, informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff },
    step: { id: recoveryStepId, objective: "Verify Model Context Contract binding.", allowedTools: [], allowedSkills: [], allowedWorkerCapabilities: [], allowedSources: ["program-library"], outputSchema: "model-context-test-v1", sideEffectLevel: "draft-only" },
    roleId: "retrieval-worker",
    agentId: "retrieval-worker-model-context-integration",
    executionKind: "model"
  }));
  const integrationModelResult = await modelAdapterService.generateWithAgentModel({ runId: agentRunId, stepId: recoveryStepId, contextManifestId: integrationModelContext.id, researchMode: "reaction-optimization", operation: "literature-synthesis", requiredCapabilities: ["structured-generation"], context: integrationModelContext.context, outputSchema: { type: "object" }, maxOutputTokens: 64 }, {
    routeProvider: async () => ({ id: null, status: "selected", requestHash: "sha256:integration-context-route", selectedProfile: { profileId: "PROVIDER-CONTEXT-INTEGRATION", version: 1, profileHash: "sha256:integration-context-profile", modelRef: "integration-context-model", protocol: "openai-compatible-responses" }, selectedProfileId: "PROVIDER-CONTEXT-INTEGRATION", selectedProfileVersion: 1 }),
    adapter: { generate: async () => ({ provider: "integration", protocol: "responses", model: "integration-context-model", requestHash: "sha256:integration-context-request", responseHash: "sha256:integration-context-response", usage: { input_tokens: 10, output_tokens: 2 }, toolCalls: [], output: { status: "ok" } }) }
  });
  assert.equal(integrationModelResult.output.status, "ok");
  assert.ok(integrationModelResult.ledger.id);
  const workerMemoryContext = await memoryManifestRetrievalService.prepareWorkerMemoryContext({
    runId: agentRunId,
    stepId: recoveryStepId,
    agentId: "chemistry-extractor-integration",
    roleId: "retrieval-worker",
    purpose: "low-level-worker-context-binding",
    queryText: "Verify low-level Worker Context binding.",
    softTokenBudget: 3000,
    hardTokenLimit: 3000,
    idempotencyKey: "integration-low-level-worker-memory"
  });
  const workerContext = await agentContextRepository.persistContextManifest(compileContextManifest({
    run: { ...agentApprovalRoute.body.run, status: "waiting-for-worker", stateVersion: recoveryStarted.stateVersion },
    brief: { id: researchBriefApprovedRoute.body.brief.id, version: researchBriefApprovedRoute.body.brief.version, researchMode: researchBriefApprovedRoute.body.brief.researchMode, objective: researchBriefApprovedRoute.body.brief.objective, scope: researchBriefApprovedRoute.body.brief.scope, successCriteria: researchBriefApprovedRoute.body.brief.successCriteria, safetyBoundaries: researchBriefApprovedRoute.body.brief.safetyBoundaries, informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff },
    step: { id: recoveryStepId, objective: "Verify low-level Worker Context binding.", allowedTools: [], allowedSkills: [], allowedWorkerCapabilities: ["reaction-input-audit"], allowedSources: ["researcher-input"], outputSchema: "reaction-input-audit-v1", sideEffectLevel: "read-only" },
    roleId: "retrieval-worker",
    agentId: "chemistry-extractor-integration",
    memoryItems: workerMemoryContext.memoryItems,
    memoryManifestId: workerMemoryContext.manifest.id,
    systemProceduralMemory: workerMemoryContext.systemProceduralMemory,
    handoffContext: buildTypedHandoffContext({ fromAgentId: "research-supervisor-integration", toRole: "retrieval-worker", objective: "Verify low-level Worker Context binding.", requiredOutputSchema: "reaction-input-audit-v1" }),
    executionKind: "worker"
  }));
  const workerTask = {
    protocolVersion: "worker-protocol-v1",
    requestId: "WRK-REQ-INTEGRATION-001",
    runId: agentRunId,
    runStateVersion: recoveryStarted.stateVersion,
    stepId: recoveryStepId,
    contextManifestId: workerContext.id,
    projectId: created.project.id,
    agentId: "chemistry-extractor-integration",
    roleId: "retrieval-worker",
    workerType: "chemistry-worker",
    operation: "reaction-input-audit",
    inputRefs: [],
    allowedCapabilities: ["reaction-input-audit"],
    informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff,
    payload: { components: [] },
    budget: { maxDurationMs: 5000, maxOutputBytes: 100000 },
    outputSchema: "reaction-input-audit-v1",
    sideEffectLevel: "read-only"
  };
  await assert.rejects(
    agentWorkerRepository.verifyWorkerTaskBinding(workerTask),
    (error) => error.code === "WORKER_STEP_NOT_ACTIVE"
  );
  await database.query("UPDATE agent_runs SET status = 'waiting-for-worker' WHERE id = $1", [agentRunId]);
  await database.query("UPDATE agent_steps SET status = 'waiting-for-worker' WHERE id = $1", [recoveryStepId]);
  const workerBinding = await agentWorkerRepository.verifyWorkerTaskBinding(workerTask);
  assert.deepEqual(workerBinding.allowedWorkerCapabilities, ["reaction-input-audit"]);
  await assert.rejects(
    agentWorkerRepository.verifyWorkerTaskBinding({ ...workerTask, operation: "python-rdkit-encode" }),
    (error) => error.code === "WORKER_CAPABILITY_NOT_ALLOWED"
  );
  const previousPythonWorkersEnabled = process.env.AUTO_R_ENABLE_PYTHON_WORKERS;
  process.env.AUTO_R_ENABLE_PYTHON_WORKERS = "true";
  let workerExecution;
  try {
    workerExecution = await pythonWorkerExecutionService.executeIsolatedPythonWorkerTask(workerTask, {
      idempotencyKey: "worker-integration-001",
      attestationVerifier: async () => ({ ready: true, attestationReasons: [] }),
      processSandboxProvider: {
        inspect: async () => ({ available: true, type: "integration-process-sandbox", command: "integration" }),
        execute: async (input) => {
          assert.equal(input.runtime.type, "python");
          assert.match(input.taskModule, /worker[.]py$/);
          const request = JSON.parse(input.stdin);
          return {
            stdout: JSON.stringify({
              protocolVersion: "worker-protocol-v1",
              requestId: request.requestId,
              workerType: "chemistry-worker",
              workerVersion: "chemistry-worker-v1",
              outputSchema: "reaction-input-audit-v1",
              status: "limited",
              artifacts: [{ artifactType: "reaction-input-audit", formalRecordReady: false, chemistryEncodingPerformed: false }],
              observations: [{ kind: "input-contract-audit" }],
              uncertainties: ["No reactant component was supplied."],
              metrics: { componentCount: 0 },
              error: null
            })
          };
        }
      }
    });
  } finally {
    if (previousPythonWorkersEnabled == null) delete process.env.AUTO_R_ENABLE_PYTHON_WORKERS;
    else process.env.AUTO_R_ENABLE_PYTHON_WORKERS = previousPythonWorkersEnabled;
  }
  const workerInvocation = workerExecution.invocation;
  assert.equal(workerInvocation.status, "limited");
  assert.equal(workerInvocation.isolationType, "integration-process-sandbox");
  assert.equal(workerExecution.result.databaseWriteAuthority, false);
  assert.equal(workerExecution.result.networkAuthority, false);
  assert.equal((await agentWorkerRepository.listRunWorkerInvocations(agentRunId)).length, 2);
  await assert.rejects(
    agentWorkerRepository.assertWorkerInvocationAvailable({
      runId: agentRunId,
      workerType: "chemistry-worker",
      operation: "reaction-input-audit",
      idempotencyKey: "worker-integration-001"
    }),
    (error) => error.code === "WORKER_INVOCATION_DUPLICATE"
  );
  await assert.rejects(
    database.query("UPDATE agent_worker_invocations SET status = 'failed' WHERE id = $1", [workerInvocation.id]),
    /append-only/
  );
  const workerRunSecurity = await agentSecurityRepository.getRunSecurityStatus(agentRunId);
  assert.ok(workerRunSecurity.sandboxes.some((sandbox) => sandbox.providerType === "process-python" && sandbox.status === "destroyed"));
  await database.query("UPDATE agent_runs SET status = 'waiting-for-tool' WHERE id = $1", [agentRunId]);
  await database.query("UPDATE agent_steps SET status = 'waiting-for-tool' WHERE id = $1", [recoveryStepId]);
  await assert.rejects(
    invocationProxy.invoke({
      token: invocationToken.token,
      roleId: "retrieval-worker",
      agentId: "retrieval-worker-discovery-integration",
      runId: agentRunId,
      projectId: created.project.id,
      stepId: recoveryStepId,
      toolId: "search-literature-v1",
      scopes: ["literature:read"],
      sideEffectLevel: "read-only",
      resourceIds: [],
      input: { runId: agentRunId, query: "late invocation", maxResults: 1 },
      idempotencyKey: "bound-invocation-after-release",
      capabilityRequestId: capabilityRequestResult.request.id,
      capabilityAuthorizationId: searchAuthorization.id,
      capabilityLoadId: searchLoad.id
    }),
    (error) => error.code === "CAPABILITY_LOAD_RELEASED"
  );
  const capabilityAuthorizationAfterRelease = await agentToolRepository.authorizeAndLoadCapabilitiesForRun({
    runId: agentRunId,
    requestId: capabilityRequestResult.request.id,
    expectedRunStateVersion: recoveryStarted.stateVersion,
    toolIds: ["search-literature-v1", "get-source-span-v1"]
  });
  assert.equal(capabilityAuthorizationAfterRelease.loadedDefinitions.length, 0);
  const capabilityIdempotentResult = await agentToolRepository.discoverCapabilitiesForRun(agentRunId, capabilityRequestPayload);
  assert.equal(capabilityIdempotentResult.request.id, capabilityRequestResult.request.id);
  const loopRoundTwo = await agentToolRepository.discoverCapabilitiesForRun(agentRunId, {
    ...capabilityRequestPayload,
    idempotencyKey: "integration-capability-loop-round-2",
    discoveryRound: 2
  });
  assert.equal(loopRoundTwo.request.discoveryRound, 2);
  assert.equal(loopRoundTwo.request.status, "policy-eligible");
  const loopRoundThree = await agentToolRepository.discoverCapabilitiesForRun(agentRunId, {
    ...capabilityRequestPayload,
    idempotencyKey: "integration-capability-loop-round-3",
    discoveryRound: 3
  });
  assert.equal(loopRoundThree.request.discoveryRound, 3);
  assert.equal(loopRoundThree.request.status, "rejected");
  assert.deepEqual(loopRoundThree.request.reasonCodes, ["CAPABILITY_DISCOVERY_LOOP_DETECTED"]);
  assert.equal(loopRoundThree.events.at(-1).payload.fallbackAvailable, false);
  await assert.rejects(
    agentToolRepository.discoverCapabilitiesForRun(agentRunId, {
      ...capabilityRequestPayload,
      idempotencyKey: "integration-capability-loop-round-4",
      discoveryRound: 4
    }),
    /loop budget is exhausted/
  );
  await assert.rejects(
    agentToolRepository.discoverCapabilitiesForRun(agentRunId, { ...capabilityRequestPayload, capability: "read an exact source span" }),
    /idempotency key was already used/
  );
  const vagueCapabilityResult = await agentToolRepository.discoverCapabilitiesForRun(agentRunId, {
      ...capabilityRequestPayload,
      capability: "tool",
      operation: "read",
      target: "something",
      expectedOutput: "data",
      idempotencyKey: "integration-capability-vague"
    });
  assert.equal(vagueCapabilityResult.request.status, "rejected");
  assert.deepEqual(vagueCapabilityResult.request.reasonCodes, ["CAPABILITY_REQUEST_TOO_VAGUE"]);
  await assert.rejects(
    agentToolRepository.discoverCapabilitiesForRun(agentRunId, {
      ...capabilityRequestPayload,
      roleId: "chemistry-extractor",
      agentId: "chemistry-extractor-discovery-integration",
      idempotencyKey: "integration-capability-role-mismatch"
    }),
    /role must match the bound Step/
  );
  await assert.rejects(
    database.query("UPDATE agent_capability_requests SET capability = 'changed' WHERE id = $1", [capabilityRequestResult.request.id]),
    /append-only/
  );
  await assert.rejects(
    database.query("DELETE FROM agent_capability_decisions WHERE request_id = $1", [capabilityRequestResult.request.id]),
    /append-only/
  );
  await assert.rejects(
    database.query("UPDATE agent_capability_authorizations SET status = 'rejected' WHERE request_id = $1", [capabilityRequestResult.request.id]),
    /append-only/
  );
  await assert.rejects(
    database.query("DELETE FROM agent_capability_schema_loads WHERE request_id = $1", [capabilityRequestResult.request.id]),
    /append-only/
  );
  const recoveryError = new Error("Compiled model context exceeds the Run token budget");
  recoveryError.code = "MODEL_CONTEXT_BUDGET_EXCEEDED";
  recoveryError.details = { estimatedInputTokens: 6500, maxTotalTokens: 6000, modelExecutionStarted: false };
  const failureRouting = routeFailure({
    error: recoveryError,
    expected: "Model request stays within the Run token budget",
    strategy: { query: "palladium ligand yield", sourceTextCharacters: 900, maxOutputTokens: 800 },
    evidence: { contextManifestIds: [replayableMemoryContext.id], memoryIds: [manifestMemories[0].id], checkpointIds: [contextCheckpointRoute.body.checkpoint.id] },
    previousAttributions: [],
    recoveryAttemptCount: 0,
    maxRecoveryAttempts: 2
  });
  const foreignFailureRouting = routeFailure({
    error: recoveryError,
    expected: "Model request stays within the Run token budget",
    strategy: { query: "palladium ligand yield", sourceTextCharacters: 900, maxOutputTokens: 800 },
    evidence: { contextManifestIds: ["CTX-OUTSIDE-RUN"] },
    previousAttributions: [],
    recoveryAttemptCount: 0,
    maxRecoveryAttempts: 2
  });
  await assert.rejects(
    recoveryStore.failDeterministicExecution(agentRunId, recoveryStarted.stateVersion, recoveryStepId, recoveryError, { modelExecutionStarted: false, failureRouting: foreignFailureRouting }),
    (error) => error.code === "FAILURE_EVIDENCE_SCOPE_MISMATCH"
  );
  const blockedRecoveryRun = await recoveryStore.failDeterministicExecution(
    agentRunId,
    recoveryStarted.stateVersion,
    recoveryStepId,
    recoveryError,
    { modelExecutionStarted: false, failureRouting }
  );
  assert.equal(blockedRecoveryRun.run.status, "blocked");
  assert.equal(blockedRecoveryRun.failureAttributions.length, 1);
  assert.equal(blockedRecoveryRun.failureAttributions[0].failureType, "F_CONTEXT");
  assert.equal(blockedRecoveryRun.failureAttributions[0].recommendedRoute, "reduce-context");
  assert.equal(blockedRecoveryRun.failureAttributions[0].attributionVersion, "failure-attribution-v2");
  assert.equal(blockedRecoveryRun.failureAttributions[0].evidenceContractVersion, "failure-evidence-v1");
  assert.deepEqual(blockedRecoveryRun.failureAttributions[0].evidence.contextManifestIds, [replayableMemoryContext.id]);
  assert.deepEqual(blockedRecoveryRun.failureAttributions[0].evidence.memoryIds, [manifestMemories[0].id]);
  assert.equal(blockedRecoveryRun.failureAttributions[0].diagnosticSideEffectLevel, "read-only");
  assert.ok(blockedRecoveryRun.failureAttributions[0].recoveryPreconditions.includes("fresh-authority"));
  const wrongRecoveryRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-runs/${agentRunId}/recovery`,
    {
      attributionId: blockedRecoveryRun.failureAttributions[0].id,
      expectedStateVersion: blockedRecoveryRun.run.stateVersion,
      action: "revise-query",
      changeSummary: "Wrong route must be rejected.",
      revisedQuery: "different query",
      researcherConfirmed: true
    }
  );
  assert.equal(wrongRecoveryRoute.statusCode, 400);
  const acceptedRecoveryRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-runs/${agentRunId}/recovery`,
    {
      attributionId: blockedRecoveryRun.failureAttributions[0].id,
      expectedStateVersion: blockedRecoveryRun.run.stateVersion,
      action: "reduce-context",
      changeSummary: "Reduce Source Span excerpts and output budget.",
      contextProfile: { sourceTextCharacters: 250, maxOutputTokens: 300 },
      researcherConfirmed: true
    }
  );
  assert.equal(acceptedRecoveryRoute.statusCode, 200);
  assert.equal(acceptedRecoveryRoute.body.run.status, "planned");
  assert.equal(acceptedRecoveryRoute.body.recoveryAttempts.length, 1);
  assert.equal(acceptedRecoveryRoute.body.recoveryAttempts[0].action, "reduce-context");
  await assert.rejects(
    database.query("UPDATE agent_failure_attributions SET observed = 'changed' WHERE id = $1", [blockedRecoveryRun.failureAttributions[0].id]),
    /append-only/
  );
  await assert.rejects(
    database.query("UPDATE agent_recovery_attempts SET status = 'completed' WHERE id = $1", [acceptedRecoveryRoute.body.recoveryAttempts[0].id]),
    /append-only/
  );
  const providerRecoveryStepId = "STEP-PROVIDER-RECOVERY-INTEGRATION";
  const providerRecoveryStarted = await recoveryStore.startDeterministicExecution(
    agentRunId,
    acceptedRecoveryRoute.body.run.stateVersion,
    {
      stepId: providerRecoveryStepId,
      workerRole: "retrieval-worker",
      objective: "Exercise bounded Provider backoff recovery.",
      inputRefs: [`${researchBriefApprovedRoute.body.brief.id}:v2`],
      allowedTools: ["search-literature-v1", "get-source-span-v1"],
      allowedSources: ["program-library"],
      informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff,
      budget: { maxToolCalls: 4, maxTokens: 12000, maxDurationSeconds: 180 },
      outputSchema: "retrieval-return-v1",
      sideEffectLevel: "draft-only",
      toolId: "search-literature-v1",
      idempotencyKey: "integration-provider-recovery-step"
    }
  );
  const providerError = new Error("Model Provider rejected the request: rate limited");
  providerError.code = "MODEL_PROVIDER_REJECTED";
  providerError.details = { status: 429, modelExecutionStarted: true };
  const providerRetryAt = new Date(Date.now() + 5000).toISOString();
  const providerFailureRouting = routeFailure({
    error: providerError,
    expected: "Provider returns one structured response",
    strategy: { query: "palladium ligand yield", sourceTextCharacters: 250, maxOutputTokens: 300, recoveryAction: "reduce-context", providerRetryAt },
    previousAttributions: acceptedRecoveryRoute.body.failureAttributions,
    recoveryAttemptCount: acceptedRecoveryRoute.body.recoveryAttempts.length,
    maxRecoveryAttempts: 2
  });
  const providerBlockedRun = await recoveryStore.failDeterministicExecution(
    agentRunId,
    providerRecoveryStarted.stateVersion,
    providerRecoveryStepId,
    providerError,
    { modelExecutionStarted: true, failureRouting: providerFailureRouting }
  );
  assert.equal(providerBlockedRun.run.status, "blocked");
  assert.equal(providerBlockedRun.failureAttributions.at(-1).recommendedRoute, "retry-provider");
  const shortBackoffRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-runs/${agentRunId}/recovery`,
    {
      attributionId: providerBlockedRun.failureAttributions.at(-1).id,
      expectedStateVersion: providerBlockedRun.run.stateVersion,
      action: "retry-provider",
      changeSummary: "This backoff is shorter than the Circuit retry time.",
      backoffSeconds: 1,
      researcherConfirmed: true
    }
  );
  assert.equal(shortBackoffRoute.statusCode, 400);
  const providerRecoveryRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-runs/${agentRunId}/recovery`,
    {
      attributionId: providerBlockedRun.failureAttributions.at(-1).id,
      expectedStateVersion: providerBlockedRun.run.stateVersion,
      action: "retry-provider",
      changeSummary: "Wait for a bounded Provider backoff before retrying.",
      backoffSeconds: 5,
      researcherConfirmed: true
    }
  );
  assert.equal(providerRecoveryRoute.statusCode, 200);
  assert.equal(providerRecoveryRoute.body.run.status, "planned");
  assert.equal(providerRecoveryRoute.body.recoveryAttempts.length, 2);
  assert.equal(providerRecoveryRoute.body.recoveryAttempts[1].backoffSeconds, 5);
  const schedulerStatusRoute = await callApiRoute(
    handleApiRequest,
    "GET",
    `/api/projects/${created.project.id}/recovery-scheduler`
  );
  assert.equal(schedulerStatusRoute.statusCode, 200);
  assert.equal(schedulerStatusRoute.body.enabled, false);
  const scheduledJob = schedulerStatusRoute.body.jobs.find((job) => job.runId === agentRunId);
  assert.equal(scheduledJob.status, "pending");
  assert.equal(Object.hasOwn(scheduledJob, "payload"), false);
  assert.equal(Object.hasOwn(scheduledJob, "idempotencyKey"), false);
  assert.equal(Object.hasOwn(scheduledJob, "leaseToken"), false);
  assert.ok(scheduledJob.checkpointId);
  assert.equal(scheduledJob.parentJobId, null);
  assert.equal(scheduledJob.resumptionNumber, 0);
  const recoveryCheckpoint = schedulerStatusRoute.body.checkpoints.find((checkpoint) => checkpoint.id === scheduledJob.checkpointId);
  assert.equal(recoveryCheckpoint.runStateVersion, providerRecoveryRoute.body.run.stateVersion);
  assert.equal(recoveryCheckpoint.runStatus, "planned");
  assert.equal(recoveryCheckpoint.recoveryAttemptId, scheduledJob.recoveryAttemptId);
  assert.equal(recoveryCheckpoint.preservationContractVersion, "recovery-checkpoint-preserve-v1");
  assert.match(recoveryCheckpoint.checkpointHash, /^sha256:/);
  assert.ok(recoveryCheckpoint.completedActions.length > 0);
  assert.match(recoveryCheckpoint.nextGoal, /fresh Worker lease/);
  const fallbackPrimaryProfile = defineModelProviderProfile({
    profileId: "integration-provider-primary",
    version: 1,
    providerKind: "general-llm",
    protocol: "openai-compatible-responses",
    modelRef: "integration-primary-model",
    deploymentStatus: "available",
    evaluationStatus: "passed",
    capabilities: ["literature-synthesis", "structured-generation"],
    researchModes: ["reaction-optimization"],
    dataClasses: ["model-context"],
    sideEffectLevels: ["draft-only"],
    dataBoundary: "remote-approved-context",
    credentialRefType: "test-reference",
    endpointHash: `sha256:${"1".repeat(64)}`,
    fallbackGroup: "integration-general-generation",
    priority: 100
  });
  const fallbackSecondaryProfile = defineModelProviderProfile({
    ...fallbackPrimaryProfile,
    profileId: "integration-provider-fallback",
    modelRef: "integration-fallback-model",
    endpointHash: `sha256:${"2".repeat(64)}`,
    priority: 90,
    profileHash: undefined
  });
  await modelProviderRegistryRepository.registerModelProviderProfile(fallbackPrimaryProfile);
  await modelProviderRegistryRepository.registerModelProviderProfile(fallbackSecondaryProfile);
  const fallbackRoutingRequest = {
    operation: "literature-synthesis",
    researchMode: "reaction-optimization",
    requiredCapabilities: ["structured-generation"],
    dataClasses: ["model-context"],
    sideEffectLevel: "draft-only",
    allowedProviderKinds: ["general-llm"],
    allowedEvaluationStatuses: ["passed"],
    allowRemoteProvider: true,
    allowFallback: true,
    executionEnabled: true
  };
  const fallbackRoutingDecision = routeModelProvider(
    fallbackRoutingRequest,
    [fallbackPrimaryProfile, fallbackSecondaryProfile]
  );
  const storedFallbackRoute = await modelProviderRegistryRepository.recordModelProviderRoutingDecision({
    request: fallbackRoutingRequest,
    decision: fallbackRoutingDecision,
    runId: agentRunId,
    stepId: recoveryStepId,
    contextManifestId: integrationModelContext.id
  });
  let fallbackModelResult;
  const isolatedSchedulerRoute = await callApiRoute(
    handleApiRequest,
    "GET",
    `/api/projects/${repository.PUBLIC_PROJECT_ID}/recovery-scheduler`
  );
  assert.equal(isolatedSchedulerRoute.body.jobs.length, 0);
  const crossProjectCancelRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${repository.PUBLIC_PROJECT_ID}/recovery-jobs/${scheduledJob.id}/cancel`,
    { reason: "Cross-Project cancellation must fail.", researcherConfirmed: true }
  );
  assert.equal(crossProjectCancelRoute.statusCode, 400);
  process.env.AUTO_R_ENABLE_MODEL_ADAPTER = "true";
  const manualScheduledRetryRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-runs/${agentRunId}/retrieve`,
    { query: "palladium ligand yield", maxResults: 2, modelAssist: true }
  );
  delete process.env.AUTO_R_ENABLE_MODEL_ADAPTER;
  assert.equal(manualScheduledRetryRoute.statusCode, 400);
  assert.match(manualScheduledRetryRoute.body.error, /durable Recovery Scheduler/);
  const graphNodeRoutes = [];
  for (const node of [
    { entityType: "reaction", entityKey: "reaction:suzuki-integration", label: "Suzuki coupling", properties: { canonicalReactionSmiles: "Brc1ccccc1>>CC1=CC=CC=C1" }, idempotencyKey: "integration-graph-reaction" },
    { entityType: "molecule", entityKey: "molecule:bromobenzene", label: "Bromobenzene", properties: { smiles: "Brc1ccccc1" }, idempotencyKey: "integration-graph-molecule" },
    { entityType: "condition", entityKey: "condition:pd-base-solvent", label: "Palladium base solvent", properties: { catalyst: "Pd", base: "K2CO3", solvent: "water" }, idempotencyKey: "integration-graph-condition" }
  ]) {
    graphNodeRoutes.push(await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/graph-nodes`, {
      ...node,
      sourceRefs: ["LIT-INTEGRATION:p1"],
      trustLevel: "researcher-confirmed",
      reason: "Source-grounded integration graph entity.",
      researcherConfirmed: true
    }));
  }
  assert.ok(graphNodeRoutes.every((route) => route.statusCode === 201));
  assert.ok(graphNodeRoutes.every((route) => route.body.node.informationCutoff === researchBriefApprovedRoute.body.brief.informationCutoff));
  const graphReactionNodeId = graphNodeRoutes[0].body.node.id;
  const graphMoleculeNodeId = graphNodeRoutes[1].body.node.id;
  const graphConditionNodeId = graphNodeRoutes[2].body.node.id;
  const graphEdgeRoutes = [];
  for (const edge of [
    { sourceNodeId: graphReactionNodeId, targetNodeId: graphMoleculeNodeId, relationshipType: "uses", idempotencyKey: "integration-graph-edge-uses" },
    { sourceNodeId: graphReactionNodeId, targetNodeId: graphConditionNodeId, relationshipType: "has-condition", idempotencyKey: "integration-graph-edge-condition" },
    { sourceNodeId: graphConditionNodeId, targetNodeId: graphMoleculeNodeId, relationshipType: "contradicts", idempotencyKey: "integration-graph-edge-conflict" }
  ]) {
    graphEdgeRoutes.push(await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/graph-edges`, {
      ...edge,
      properties: { sourceGrounded: true },
      sourceRefs: ["LIT-INTEGRATION:p1"],
      reason: "The source links the reaction to this chemistry entity.",
      researcherConfirmed: true
    }));
  }
  assert.ok(graphEdgeRoutes.every((route) => route.statusCode === 201));
  assert.ok(graphEdgeRoutes.every((route) => route.body.edge.informationCutoff === researchBriefApprovedRoute.body.brief.informationCutoff));
  const graphQueryRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/graph-query`, {
    agentId: "retrieval-worker-discovery-integration",
    roleId: "retrieval-worker",
    queryText: "Suzuki coupling",
    startNodeIds: [graphReactionNodeId],
    relationshipTypes: ["uses", "has-condition"],
    maxHops: 1,
    maxNodes: 10,
    reason: "Inspect source-grounded reaction condition neighborhood.",
    idempotencyKey: "integration-graph-query-001",
    researcherConfirmed: true
  });
  assert.equal(graphQueryRoute.statusCode, 200);
  assert.equal(graphQueryRoute.body.nodes.length, 3);
  assert.equal(graphQueryRoute.body.edges.length, 2);
  assert.equal(graphQueryRoute.body.audit.returnedNodeIds.includes(graphConditionNodeId), true);
  const graphTextNeighborhood=await callApiRoute(handleApiRequest,'POST',`/api/agent-runs/${agentRunId}/graph-query`,{agentId:'retrieval-worker-discovery-integration',roleId:'retrieval-worker',queryText:'Suzuki coupling',startNodeIds:[],relationshipTypes:['uses','has-condition'],maxHops:1,maxNodes:10,reason:'Find neighbors that do not repeat the seed keyword.',idempotencyKey:'integration-graph-text-neighborhood',researcherConfirmed:true});
  assert.equal(graphTextNeighborhood.statusCode,200,JSON.stringify(graphTextNeighborhood.body));assert.equal(graphTextNeighborhood.body.nodes.length,3);assert.equal(graphTextNeighborhood.body.edges.length,2);
  const changedGraphReplay=await callApiRoute(handleApiRequest,'POST',`/api/agent-runs/${agentRunId}/graph-query`,{agentId:'retrieval-worker-discovery-integration',roleId:'retrieval-worker',queryText:'Different question',startNodeIds:[],relationshipTypes:['uses','has-condition'],maxHops:1,maxNodes:10,reason:'A changed query cannot reuse a previous answer.',idempotencyKey:'integration-graph-text-neighborhood',researcherConfirmed:true});assert.equal(changedGraphReplay.statusCode,400);
  const replayedGraphQueryRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/graph-query`, {
    agentId: "retrieval-worker-discovery-integration",
    roleId: "retrieval-worker",
    queryText: "Suzuki coupling",
    startNodeIds: [graphReactionNodeId],
    relationshipTypes: ["uses", "has-condition"],
    maxHops: 1,
    maxNodes: 10,
    reason: "Inspect source-grounded reaction condition neighborhood.",
    idempotencyKey: "integration-graph-query-001",
    researcherConfirmed: true
  });
  assert.equal(replayedGraphQueryRoute.statusCode, 200);
  assert.equal(replayedGraphQueryRoute.body.replayed, true);
  const graphEvaluationCaseRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/graph-evaluation-cases`, {
    agentId: "retrieval-worker-discovery-integration",
    roleId: "retrieval-worker",
    name: "Suzuki graph held-out integration",
    split: "held-out",
    queryText: "Suzuki coupling",
    graphQueryAuditId: graphQueryRoute.body.audit.id,
    expectedNodeIds: [graphReactionNodeId, graphMoleculeNodeId, graphConditionNodeId],
    expectedSourceRefs: ["LIT-INTEGRATION:p1"],
    reason: "Measure Graph node and provenance recall against the held-out query audit.",
    idempotencyKey: "integration-graph-evaluation-case-001",
    researcherConfirmed: true
  });
  assert.equal(graphEvaluationCaseRoute.statusCode, 201, JSON.stringify(graphEvaluationCaseRoute.body));
  const graphEvaluationRunRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/graph-evaluation-cases/${graphEvaluationCaseRoute.body.case.id}/run`, {
    graphQueryAuditId: graphQueryRoute.body.audit.id,
    reason: "Run the held-out Graph quality gate.",
    idempotencyKey: "integration-graph-evaluation-run-001",
    researcherConfirmed: true
  });
  assert.equal(graphEvaluationRunRoute.statusCode, 201);
  assert.equal(graphEvaluationRunRoute.body.run.status, "passed");
  assert.equal(graphEvaluationRunRoute.body.run.metrics.recall, 1);
  assert.equal(graphEvaluationRunRoute.body.run.metrics.sourceCoverage, 1);
  assert.equal(graphEvaluationRunRoute.body.run.unauthorizedLeakCount, 0);
  const graphProjectionRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/graph-projection`);
  assert.equal(graphProjectionRoute.statusCode, 200);
  assert.ok(graphProjectionRoute.body.createdNodeCount >= 3);
  assert.ok(graphProjectionRoute.body.createdEdgeCount >= 2);
  assert.match(graphProjectionRoute.body.projectionHash, /^sha256:/);
  const replayedGraphProjectionRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/graph-projection`);
  assert.equal(replayedGraphProjectionRoute.statusCode, 200);
  assert.equal(replayedGraphProjectionRoute.body.createdNodeCount, 0);
  assert.equal(replayedGraphProjectionRoute.body.createdEdgeCount, 0);
  const legacyProjectionNode=await callApiRoute(handleApiRequest,'POST',`/api/agent-runs/${agentRunId}/graph-nodes`,{entityType:'experiment',entityKey:'experiment:legacy-incorrect-fixture',label:'Legacy false support fixture',properties:{hypothesisOutcome:'inconclusive'},sourceRefs:['LIT-INTEGRATION:p1'],trustLevel:'verified',reason:'Synthetic legacy projection regression',idempotencyKey:'graph-projection-node:legacy-fixture',researcherConfirmed:true});assert.equal(legacyProjectionNode.statusCode,201);
  const legacyProjectionQuery=await callApiRoute(handleApiRequest,'POST',`/api/agent-runs/${agentRunId}/graph-query`,{agentId:'retrieval-worker-discovery-integration',roleId:'retrieval-worker',queryText:'Legacy false support fixture',startNodeIds:[],relationshipTypes:[],maxHops:1,maxNodes:10,reason:'Legacy projections must not appear as current verified records.',idempotencyKey:'legacy-projection-exclusion',researcherConfirmed:true});assert.equal(legacyProjectionQuery.statusCode,200,JSON.stringify(legacyProjectionQuery.body));assert.equal(legacyProjectionQuery.body.nodes.length,0);
  const landscapeClaimCountBeforeProgramGraph = Number((await database.query("SELECT COUNT(*)::integer AS count FROM landscape_claims WHERE program_id = $1", [created.project.programId])).rows[0].count);
  const publicProgramGraphSummaryRoute = await callApiRoute(handleApiRequest, "POST", `/api/programs/${created.project.programId}/graph-landscape-summaries`, {
    projectIds: [repository.PUBLIC_PROJECT_ID],
    informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff,
    reason: "Public sandbox Project must not enter a private Program Summary.",
    idempotencyKey: "integration-program-graph-public-block",
    researcherConfirmed: true
  });
  assert.equal(publicProgramGraphSummaryRoute.statusCode, 400);
  const programGraphSummaryRoute = await callApiRoute(handleApiRequest, "POST", `/api/programs/${created.project.programId}/graph-landscape-summaries`, {
    projectIds: [created.project.id],
    informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff,
    reason: "Create a verified Program Graph inventory from the selected private Project.",
    idempotencyKey: "integration-program-graph-summary",
    researcherConfirmed: true
  });
  assert.equal(programGraphSummaryRoute.statusCode, 201, JSON.stringify(programGraphSummaryRoute.body));
  assert.equal(programGraphSummaryRoute.body.effectiveStatus, "awaiting-review");
  assert.equal(programGraphSummaryRoute.body.verification.status, "passed");
  assert.equal(programGraphSummaryRoute.body.summary.inferenceUsed, false);
  assert.equal(programGraphSummaryRoute.body.summary.modelCalls, 0);
  assert.equal(programGraphSummaryRoute.body.summary.formalLandscapeClaimsWritten, 0);
  assert.ok(programGraphSummaryRoute.body.summary.conflicts.some((conflict) => conflict.relationshipType === "contradicts"));
  assert.equal(programGraphSummaryRoute.body.snapshot.nodes.some((node) => node.entityType === "memory"), false);
  const invalidProgramGraphDecisionRoute = await callApiRoute(handleApiRequest, "POST", `/api/program-graph-landscape-summaries/${programGraphSummaryRoute.body.id}/decision`, {
    decision: "approved",
    expectedSummaryHash: `sha256:${"0".repeat(64)}`,
    expectedVerificationHash: programGraphSummaryRoute.body.verificationHash,
    reason: "Stale hash must fail.",
    idempotencyKey: "integration-program-graph-decision-invalid",
    researcherConfirmed: true
  });
  assert.equal(invalidProgramGraphDecisionRoute.statusCode, 400);
  const programGraphDecisionRoute = await callApiRoute(handleApiRequest, "POST", `/api/program-graph-landscape-summaries/${programGraphSummaryRoute.body.id}/decision`, {
    decision: "approved",
    expectedSummaryHash: programGraphSummaryRoute.body.summaryHash,
    expectedVerificationHash: programGraphSummaryRoute.body.verificationHash,
    reason: "Approve the exact verified inventory as Program Summary knowledge only.",
    idempotencyKey: "integration-program-graph-decision",
    researcherConfirmed: true
  });
  assert.equal(programGraphDecisionRoute.statusCode, 200, JSON.stringify(programGraphDecisionRoute.body));
  assert.equal(programGraphDecisionRoute.body.effectiveStatus, "approved");
  assert.equal(Number((await database.query("SELECT COUNT(*)::integer AS count FROM landscape_claims WHERE program_id = $1", [created.project.programId])).rows[0].count), landscapeClaimCountBeforeProgramGraph);
  await assert.rejects(database.query("UPDATE agent_program_graph_landscape_summaries SET reason = 'changed' WHERE id = $1", [programGraphSummaryRoute.body.id]), /append-only/);
  const programGraphListRoute = await callApiRoute(handleApiRequest, "GET", `/api/programs/${created.project.programId}/graph-landscape-summaries`);
  assert.equal(programGraphListRoute.statusCode, 200);
  assert.equal(programGraphListRoute.body.summaries.length, 1);
  const agenticPlanRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/agentic-retrieval/plans`, {
    agentId: "research-supervisor-integration",
    roleId: "research-supervisor",
    queryText: "Which palladium ligand and solvent improve yield?",
    researchMode: "reaction-optimization",
    maxWorkers: 3,
    maxToolCalls: 8,
    maxTokens: 6000,
    maxDurationSeconds: 120,
    evidenceCoverageTarget: 1,
    allowedChannels: [],
    reason: "Plan bounded multi-channel retrieval for the approved Run.",
    idempotencyKey: "integration-agentic-plan-001",
    researcherConfirmed: true
  });
  assert.equal(agenticPlanRoute.statusCode, 201);
  assert.equal(agenticPlanRoute.body.plan.status, "planned");
  assert.equal(agenticPlanRoute.body.plan.plan.intent, "exact-conditions");
  assert.equal(agenticPlanRoute.body.plan.plan.branches.length, 3);
  const agenticPlanReplayRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/agentic-retrieval/plans`, {
    agentId: "research-supervisor-integration",
    roleId: "research-supervisor",
    queryText: "Which palladium ligand and solvent improve yield?",
    researchMode: "reaction-optimization",
    maxWorkers: 3,
    maxToolCalls: 8,
    maxTokens: 6000,
    maxDurationSeconds: 120,
    evidenceCoverageTarget: 1,
    allowedChannels: [],
    reason: "Plan bounded multi-channel retrieval for the approved Run.",
    idempotencyKey: "integration-agentic-plan-001",
    researcherConfirmed: true
  });
  assert.equal(agenticPlanReplayRoute.statusCode, 201);
  assert.equal(agenticPlanReplayRoute.body.created, false);
  const disabledAgenticExecutionRoute = await callApiRoute(handleApiRequest, "POST", `/api/agentic-retrieval-plans/${agenticPlanRoute.body.plan.id}/execute`, {});
  assert.equal(disabledAgenticExecutionRoute.statusCode, 409);
  assert.match(disabledAgenticExecutionRoute.body.error, /Dense Agentic retrieval is disabled/);
  const graphOnlyAgenticPlanRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/agentic-retrieval/plans`, {
    agentId: "research-supervisor-integration",
    roleId: "research-supervisor",
    queryText: "Suzuki coupling",
    researchMode: "reaction-optimization",
    maxWorkers: 1,
    maxToolCalls: 2,
    maxTokens: 1200,
    maxDurationSeconds: 30,
    evidenceCoverageTarget: 1,
    allowedChannels: ["graph"],
    reason: "Run the approved Graph-only Agentic channel adapter.",
    idempotencyKey: "integration-agentic-graph-plan-001",
    researcherConfirmed: true
  });
  assert.equal(graphOnlyAgenticPlanRoute.statusCode, 201);
  const graphOnlyAgenticExecutionRoute = await callApiRoute(handleApiRequest, "POST", `/api/agentic-retrieval-plans/${graphOnlyAgenticPlanRoute.body.plan.id}/execute`, {});
  assert.equal(graphOnlyAgenticExecutionRoute.statusCode, 200);
  assert.equal(graphOnlyAgenticExecutionRoute.body.outcome.status, "completed");
  assert.equal(graphOnlyAgenticExecutionRoute.body.outcome.evidenceCoverage, 1);
  const lexicalOnlyAgenticPlanRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/agentic-retrieval/plans`, {
    agentId: "research-supervisor-integration",
    roleId: "research-supervisor",
    queryText: "oxidative addition",
    researchMode: "reaction-optimization",
    maxWorkers: 1,
    maxToolCalls: 2,
    maxTokens: 1200,
    maxDurationSeconds: 30,
    evidenceCoverageTarget: 1,
    allowedChannels: ["lexical"],
    reason: "Run the approved lexical Agentic channel through Tool Proxy.",
    idempotencyKey: "integration-agentic-lexical-plan-001",
    researcherConfirmed: true
  });
  assert.equal(lexicalOnlyAgenticPlanRoute.statusCode, 201);
  const lexicalOnlyAgenticExecutionRoute = await callApiRoute(handleApiRequest, "POST", `/api/agentic-retrieval-plans/${lexicalOnlyAgenticPlanRoute.body.plan.id}/execute`, {});
  assert.equal(lexicalOnlyAgenticExecutionRoute.statusCode, 200, JSON.stringify(lexicalOnlyAgenticExecutionRoute.body));
  assert.equal(lexicalOnlyAgenticExecutionRoute.body.outcome.status, "completed");
  assert.equal(lexicalOnlyAgenticExecutionRoute.body.outcome.toolCalls, 2);
  const structureOnlyAgenticPlanRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/agentic-retrieval/plans`, {
    agentId: "research-supervisor-integration",
    roleId: "research-supervisor",
    queryText: "Find a similar substrate SMILES: CCO",
    researchMode: "reaction-optimization",
    maxWorkers: 1,
    maxToolCalls: 5,
    maxTokens: 1200,
    maxDurationSeconds: 30,
    evidenceCoverageTarget: 1,
    allowedChannels: ["structure"],
    reason: "Run deterministic Morgan structure retrieval over validated Project components.",
    idempotencyKey: "integration-agentic-structure-plan-001",
    researcherConfirmed: true
  });
  assert.equal(structureOnlyAgenticPlanRoute.statusCode, 201);
  const structureOnlyAgenticExecutionRoute = await callApiRoute(handleApiRequest, "POST", `/api/agentic-retrieval-plans/${structureOnlyAgenticPlanRoute.body.plan.id}/execute`, {});
  assert.equal(structureOnlyAgenticExecutionRoute.statusCode, 200, JSON.stringify(structureOnlyAgenticExecutionRoute.body));
  assert.equal(structureOnlyAgenticExecutionRoute.body.outcome.status, "completed");
  assert.equal(structureOnlyAgenticExecutionRoute.body.outcome.toolCalls, 1);
  const continuationPlanRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${agentRunId}/agentic-retrieval/plans`, {
    agentId: "research-supervisor-continuation-integration",
    roleId: "research-supervisor",
    queryText: "Which palladium conditions have complete source coverage?",
    researchMode: "reaction-optimization",
    maxWorkers: 2,
    maxToolCalls: 8,
    maxTokens: 4000,
    maxDurationSeconds: 60,
    maxRounds: 3,
    evidenceCoverageTarget: 1,
    allowedChannels: ["lexical", "graph"],
    reason: "Verify quality-driven multi-round Agentic Retrieval.",
    idempotencyKey: "integration-agentic-continuation-plan",
    researcherConfirmed: true
  });
  assert.equal(continuationPlanRoute.statusCode, 201);
  const continuationExecution = await agenticRetrievalExecutionService.executeAgenticRetrievalPlan(continuationPlanRoute.body.plan.id, { idempotencyKey: "integration-agentic-continuation-execution" }, {
    branchExecutor: async ({ branch, roundNumber }) => {
      if (roundNumber === 1 && branch.channel === "graph") return { observations: [{ sourceRefs: [], coverage: 0, safetyPassed: true, permissionPassed: true }], candidates: [], toolCalls: 1, tokens: 100 };
      const sourceRef = `${branch.channel}:continuation-round-${roundNumber}`;
      return { observations: [{ sourceRefs: [sourceRef], coverage: roundNumber === 1 ? 0.4 : 0.5, safetyPassed: true, permissionPassed: true }], candidates: [{ id: "CONTINUATION-SHARED", rank: 1, sourceRefs: [sourceRef], authorized: true, lifecycleEligible: true, cutoffEligible: true }], toolCalls: 1, tokens: 100, returnArtifact: { type: "retrieval-findings-v1" } };
    }
  });
  assert.equal(continuationExecution.outcome.status, "completed");
  assert.equal(continuationExecution.outcome.roundCount, 2);
  assert.equal(continuationExecution.rounds[0].action, "continue");
  assert.equal(continuationExecution.rounds[1].action, "complete");
  assert.notEqual(continuationExecution.rounds[0].queryHash, continuationExecution.rounds[1].queryHash);
  assert.equal(continuationExecution.rounds[0].planHash, continuationExecution.rounds[1].planHash);
  assert.deepEqual(continuationExecution.rounds[0].quality.expectedChannels, continuationExecution.rounds[1].quality.expectedChannels);
  await assert.rejects(database.query("UPDATE agent_agentic_retrieval_rounds SET action = 'stop' WHERE id = $1", [continuationExecution.rounds[0].id]), /append-only/);
  const contextContractRuntimeRoute = await callApiRoute(handleApiRequest, "GET", "/api/agent/context-contracts");
  assert.equal(contextContractRuntimeRoute.statusCode, 200);
  assert.equal(contextContractRuntimeRoute.body.contracts.length, 4);
  assert.equal(contextContractRuntimeRoute.body.failedCount, 0);
  assert.equal(contextContractRuntimeRoute.body.ready, true);
  assert.ok(contextContractRuntimeRoute.body.executionCounts.model >= 1);
  assert.ok(contextContractRuntimeRoute.body.executionCounts.worker >= 1);
  const previousEmbeddingEvaluationEnv = {
    enabled: process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS,
    model: process.env.OLLAMA_EMBEDDING_MODEL,
    dimensions: process.env.OLLAMA_EMBEDDING_DIMENSIONS,
    baseUrl: process.env.OLLAMA_EMBEDDING_BASE_URL
  };
  process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS = "true";
  process.env.OLLAMA_EMBEDDING_MODEL = "qwen3-embedding:0.6b";
  process.env.OLLAMA_EMBEDDING_DIMENSIONS = "3";
  process.env.OLLAMA_EMBEDDING_BASE_URL = "http://127.0.0.1:11434";
  const embeddingEvaluationService = await import(embeddingEvaluationServiceUrl);
  const embeddingCaseRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-runs/${agentRunId}/embedding-evaluation-cases`,
    {
      profileId: runEvaluationProfile.id,
      profileVersion: runEvaluationProfile.version,
      agentId: "retrieval-worker-discovery-integration",
      roleId: "retrieval-worker",
      name: "Manifest overflow held-out dense case",
      split: "held-out",
      queryText: "manifest overflow fixture",
      candidateMemoryIds: [manifestMemories[0].id, manifestMemories[1].id],
      expectedMemoryIds: [manifestMemories[0].id],
      sourceRefs: ["LIT-INTEGRATION:p1", "MEMORY-MANIFEST-INTEGRATION"],
      reason: "Source-grounded held-out case for comparing dense and lexical Memory retrieval.",
      idempotencyKey: "integration-embedding-evaluation-case-001",
      researcherConfirmed: true
    }
  );
  assert.equal(embeddingCaseRoute.statusCode, 201);
  assert.equal(embeddingCaseRoute.body.case.split, "held-out");
  assert.equal(embeddingCaseRoute.body.case.inputHashes[manifestMemories[0].id].startsWith("sha256:"), true);
  const embeddingCaseReplayRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-runs/${agentRunId}/embedding-evaluation-cases`,
    {
      profileId: runEvaluationProfile.id,
      profileVersion: runEvaluationProfile.version,
      agentId: "retrieval-worker-discovery-integration",
      roleId: "retrieval-worker",
      name: "Manifest overflow held-out dense case",
      split: "held-out",
      queryText: "manifest overflow fixture",
      candidateMemoryIds: [manifestMemories[0].id, manifestMemories[1].id],
      expectedMemoryIds: [manifestMemories[0].id],
      sourceRefs: ["LIT-INTEGRATION:p1", "MEMORY-MANIFEST-INTEGRATION"],
      reason: "Source-grounded held-out case for comparing dense and lexical Memory retrieval.",
      idempotencyKey: "integration-embedding-evaluation-case-001",
      researcherConfirmed: true
    }
  );
  assert.equal(embeddingCaseReplayRoute.statusCode, 201);
  assert.equal(embeddingCaseReplayRoute.body.created, false);
  let serviceEmbedCalls = 0;
  const runScopedEvaluationPayload = {
    profileId: runEvaluationProfile.id,
    profileVersion: runEvaluationProfile.version,
    agentId: "retrieval-worker-discovery-integration",
    roleId: "retrieval-worker",
    queryText: "manifest overflow fixture",
    candidateMemoryIds: [manifestMemories[0].id, manifestMemories[1].id],
    expectedMemoryIds: [manifestMemories[0].id],
    maxResults: 2,
    minScore: -1,
    reason: "Compare a source-grounded local dense ranking with the lexical Memory baseline.",
    idempotencyKey: "integration-run-embedding-evaluation-001",
    researcherConfirmed: true
  };
  const runScopedEvaluation = await embeddingEvaluationService.executeAgentRunEmbeddingEvaluation(agentRunId, runScopedEvaluationPayload, {
    inspectedModel: { model: runEvaluationProfile.modelRef, digest: "a".repeat(64), metadataHash: "sha256:integration-metadata" },
    embed: async (inputs) => {
      serviceEmbedCalls += 1;
      assert.equal(inputs.length, 3);
      return { vectors: [[1, 0, 0], [1, 0, 0], [0.8, 0.2, 0]], requestHash: "sha256:integration-run-request", responseHash: "sha256:integration-run-response" };
    }
  });
  const replayedRunScopedEvaluation = await embeddingEvaluationService.executeAgentRunEmbeddingEvaluation(agentRunId, runScopedEvaluationPayload, {
    inspectedModel: { model: runEvaluationProfile.modelRef, digest: "a".repeat(64) },
    embed: async () => { serviceEmbedCalls += 1; throw new Error("Idempotent replay must not call Ollama"); }
  });
  assert.equal(runScopedEvaluation.evaluationKind, "run-memory");
  assert.equal(replayedRunScopedEvaluation.id, runScopedEvaluation.id);
  assert.equal(serviceEmbedCalls, 1);
  assert.equal(runScopedEvaluation.caseDefinitions[0].queryText, undefined);
  assert.deepEqual(runScopedEvaluation.candidateIds, runScopedEvaluationPayload.candidateMemoryIds);
  const caseScopedEvaluation = await embeddingEvaluationService.executeAgentRunEmbeddingEvaluationCase(agentRunId, embeddingCaseRoute.body.case.id, {
    maxResults: 2,
    minScore: -1,
    reason: "Execute the researcher-authored held-out case.",
    idempotencyKey: "integration-case-execution-001"
  }, {
    inspectedModel: { model: runEvaluationProfile.modelRef, digest: "a".repeat(64) },
    embed: async (inputs) => {
      assert.equal(inputs.length, 3);
      return { vectors: [[1, 0, 0], [1, 0, 0], [0.8, 0.2, 0]], requestHash: "sha256:integration-case-request", responseHash: "sha256:integration-case-response" };
    }
  });
  assert.equal(caseScopedEvaluation.evaluationKind, "run-memory");
  assert.equal(caseScopedEvaluation.candidateIds.length, 2);
  const embeddingEvaluationSet = await embeddingEvaluationService.executeAgentRunEmbeddingEvaluationSet(agentRunId, {
    profileId: runEvaluationProfile.id,
    profileVersion: runEvaluationProfile.version,
    agentId: "retrieval-worker-discovery-integration",
    roleId: "retrieval-worker",
    caseIds: [embeddingCaseRoute.body.case.id],
    minHeldOutCases: 1,
    minDenseRecallAtK: 0.8,
    minDenseMeanReciprocalRank: 0.5,
    minDenseRecallDelta: 0,
    reason: "Require the held-out chemistry case to pass the dense quality gate.",
    idempotencyKey: "integration-embedding-evaluation-set-001",
    researcherConfirmed: true
  }, {
    getSet: async () => null,
    runCase: async () => caseScopedEvaluation
  });
  assert.equal(embeddingEvaluationSet.set.status, "passed");
  assert.equal(embeddingEvaluationSet.set.metrics.heldOutCaseCount, 1);
  assert.equal(embeddingEvaluationSet.set.gates.noUnauthorizedOrStaleLeaks, true);
  if (previousEmbeddingEvaluationEnv.enabled == null) delete process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS; else process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS = previousEmbeddingEvaluationEnv.enabled;
  if (previousEmbeddingEvaluationEnv.model == null) delete process.env.OLLAMA_EMBEDDING_MODEL; else process.env.OLLAMA_EMBEDDING_MODEL = previousEmbeddingEvaluationEnv.model;
  if (previousEmbeddingEvaluationEnv.dimensions == null) delete process.env.OLLAMA_EMBEDDING_DIMENSIONS; else process.env.OLLAMA_EMBEDDING_DIMENSIONS = previousEmbeddingEvaluationEnv.dimensions;
  if (previousEmbeddingEvaluationEnv.baseUrl == null) delete process.env.OLLAMA_EMBEDDING_BASE_URL; else process.env.OLLAMA_EMBEDDING_BASE_URL = previousEmbeddingEvaluationEnv.baseUrl;
  const schedulerTick = await recoverySchedulerService.runRecoverySchedulerTick({
    workerId: "integration-recovery-worker",
    now: new Date(new Date(scheduledJob.dueAt).getTime() + 1000),
    leaseSeconds: 30,
    timeoutMs: 1000,
    circuitStatusLoader: async () => ({ states: [{ state: "closed", nextProbeAt: null }] }),
    executor: async (job, { signal }) => {
      fallbackModelResult = await modelAdapterService.generateWithAgentModel({
        runId: agentRunId,
        stepId: recoveryStepId,
        contextManifestId: integrationModelContext.id,
        researchMode: "reaction-optimization",
        operation: "literature-synthesis",
        requiredCapabilities: ["structured-generation"],
        context: integrationModelContext.context,
        outputSchema: { type: "object" },
        maxOutputTokens: 64,
        signal,
        fallbackRecovery: {
          recoveryAttemptId: job.recoveryAttemptId,
          jobId: job.id,
          workerId: job.leaseOwner,
          leaseToken: job.leaseToken
        }
      }, {
        executionEnabled: false,
        routeProvider: async () => ({ ...fallbackRoutingDecision, id: storedFallbackRoute.id }),
        adapterForProfile: async (profile) => ({
          generate: async () => {
            if (profile.profileId === fallbackPrimaryProfile.profileId) {
              throw new ModelAdapterError("Integration primary returned 503", "MODEL_PROVIDER_REJECTED", {
                status: 503,
                requestHash: "sha256:integration-primary-request",
                modelExecutionStarted: true,
                modelCallMetadata: {
                  provider: "integration",
                  protocol: "responses",
                  model: fallbackPrimaryProfile.modelRef,
                  requestHash: "sha256:integration-primary-request",
                  responseHash: null,
                  usage: null,
                  toolCalls: []
                }
              });
            }
            return {
              provider: "integration",
              protocol: "responses",
              model: fallbackSecondaryProfile.modelRef,
              requestHash: "sha256:integration-fallback-request",
              responseHash: "sha256:integration-fallback-response",
              usage: { input_tokens: 9, output_tokens: 2 },
              toolCalls: [],
              output: { status: "fallback-ok" }
            };
          }
        }),
        recordProviderAttempt: modelProviderAttemptRepository.appendModelProviderAttemptEvent
      });
      return { run: { status: "waiting-for-researcher", stateVersion: 99 } };
    }
  });
  assert.equal(schedulerTick.status, "completed");
  assert.equal(fallbackModelResult.output.status, "fallback-ok");
  assert.equal(fallbackModelResult.fallbackUsed, true);
  assert.equal(fallbackModelResult.providerProfileId, fallbackSecondaryProfile.profileId);
  assert.equal(fallbackModelResult.providerAttemptNumber, 2);
  const fallbackAttemptEvents = await modelProviderAttemptRepository.listRunModelProviderAttemptEvents(agentRunId);
  assert.deepEqual(
    fallbackAttemptEvents.map((event) => event.eventType),
    ["started", "failed", "started", "succeeded"]
  );
  await assert.rejects(
    database.query(
      "UPDATE agent_model_provider_attempt_events SET event_type = 'blocked' WHERE id = $1",
      [fallbackAttemptEvents[0].id]
    ),
    /append-only/
  );
  await assert.rejects(
    database.query(
      "DELETE FROM agent_model_provider_attempt_events WHERE id = $1",
      [fallbackAttemptEvents[0].id]
    ),
    /append-only/
  );
  const completedScheduler = await recoveryJobRepository.listRecoveryJobs({ runId: agentRunId });
  assert.equal(completedScheduler.jobs[0].status, "completed");
  assert.deepEqual(
    completedScheduler.events.slice(0, 3).map((event) => event.eventType),
    ["completed", "started", "leased"]
  );
  const leaseExpiryBase = new Date("2026-08-27T02:00:00.000Z");
  const expiryJob = await database.withTransaction((client) => recoveryJobRepository.scheduleRecoveryJobWithClient(client, {
    runId: agentRunId,
    recoveryAttemptId: scheduledJob.recoveryAttemptId,
    checkpointId: scheduledJob.checkpointId,
    dueAt: leaseExpiryBase,
    payload: { query: "lease-expiry-infrastructure-test", maxResults: 1, modelAssist: false },
    maxAttempts: 2,
    idempotencyKey: `lease-expiry:${agentRunId}:${scheduledJob.recoveryAttemptId}`
  }));
  let deferredExecutorCalled = false;
  const deferredTick = await recoverySchedulerService.runRecoverySchedulerTick({
    workerId: "circuit-defer-worker",
    now: leaseExpiryBase,
    leaseSeconds: 1,
    circuitStatusLoader: async () => ({ states: [{ state: "open", nextProbeAt: new Date(leaseExpiryBase.getTime() + 1000).toISOString() }] }),
    executor: async () => {
      deferredExecutorCalled = true;
      return null;
    }
  });
  assert.equal(deferredTick.status, "deferred");
  assert.equal(deferredExecutorCalled, false);
  const firstLease = await recoveryJobRepository.leaseDueRecoveryJob({ workerId: "expiry-worker-1", leaseSeconds: 1, now: new Date(leaseExpiryBase.getTime() + 1000) });
  assert.equal(firstLease.id, expiryJob.id);
  const secondLease = await recoveryJobRepository.leaseDueRecoveryJob({ workerId: "expiry-worker-2", leaseSeconds: 1, now: new Date(leaseExpiryBase.getTime() + 3000) });
  assert.equal(secondLease.id, expiryJob.id);
  assert.equal(secondLease.attemptCount, 2);
  const noThirdLease = await recoveryJobRepository.leaseDueRecoveryJob({ workerId: "expiry-worker-3", leaseSeconds: 1, now: new Date(leaseExpiryBase.getTime() + 5000) });
  assert.equal(noThirdLease, null);
  const deadLetterScheduler = await recoveryJobRepository.listRecoveryJobs({ runId: agentRunId });
  const deadLetterJob = deadLetterScheduler.jobs.find((job) => job.id === expiryJob.id);
  assert.equal(deadLetterJob.status, "dead-letter");
  assert.ok(deadLetterScheduler.events.some((event) => event.jobId === expiryJob.id && event.eventType === "lease-expired"));
  assert.ok(deadLetterScheduler.events.some((event) => event.jobId === expiryJob.id && event.eventType === "dead-letter"));
  const crossProjectRequeueRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${repository.PUBLIC_PROJECT_ID}/recovery-jobs/${expiryJob.id}/requeue`,
    {
      checkpointId: scheduledJob.checkpointId,
      expectedRunStateVersion: providerRecoveryRoute.body.run.stateVersion,
      reason: "Cross-Project requeue must fail.",
      researcherConfirmed: true
    }
  );
  assert.equal(crossProjectRequeueRoute.statusCode, 400);
  const staleCheckpointRequeueRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${created.project.id}/recovery-jobs/${expiryJob.id}/requeue`,
    {
      checkpointId: scheduledJob.checkpointId,
      expectedRunStateVersion: providerRecoveryRoute.body.run.stateVersion - 1,
      reason: "Stale Run state must fail.",
      researcherConfirmed: true
    }
  );
  assert.equal(staleCheckpointRequeueRoute.statusCode, 400);
  const requeuedRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${created.project.id}/recovery-jobs/${expiryJob.id}/requeue`,
    {
      checkpointId: scheduledJob.checkpointId,
      expectedRunStateVersion: providerRecoveryRoute.body.run.stateVersion,
      reason: "Resume the abandoned delivery once from the immutable recovery boundary.",
      researcherConfirmed: true
    }
  );
  assert.equal(requeuedRoute.statusCode, 200);
  const replacementJob = requeuedRoute.body.jobs.find((job) => job.parentJobId === expiryJob.id);
  assert.equal(replacementJob.status, "pending");
  assert.equal(replacementJob.checkpointId, scheduledJob.checkpointId);
  assert.equal(replacementJob.resumptionNumber, 1);
  assert.equal(replacementJob.maxAttempts, 1);
  assert.equal(requeuedRoute.body.resolutions[0].replacementJobId, replacementJob.id);
  assert.equal(requeuedRoute.body.resolutions[0].researcherConfirmed, true);
  const duplicateRequeueRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${created.project.id}/recovery-jobs/${expiryJob.id}/requeue`,
    {
      checkpointId: scheduledJob.checkpointId,
      expectedRunStateVersion: providerRecoveryRoute.body.run.stateVersion,
      reason: "Duplicate requeue must fail.",
      researcherConfirmed: true
    }
  );
  assert.equal(duplicateRequeueRoute.statusCode, 400);
  const resumedTick = await recoverySchedulerService.runRecoverySchedulerTick({
    workerId: "checkpoint-resume-worker",
    now: new Date(new Date(replacementJob.dueAt).getTime() + 1000),
    leaseSeconds: 30,
    timeoutMs: 1000,
    circuitStatusLoader: async () => ({ states: [{ state: "closed", nextProbeAt: null }] }),
    executor: async () => ({ run: { status: "waiting-for-researcher", stateVersion: 100 } })
  });
  assert.equal(resumedTick.status, "completed");
  assert.equal(resumedTick.job.parentJobId, expiryJob.id);
  assert.equal(resumedTick.job.resumptionNumber, 1);
  const exhaustedResume = await database.withTransaction((client) => recoveryJobRepository.scheduleRecoveryJobWithClient(client, {
    runId: agentRunId,
    recoveryAttemptId: scheduledJob.recoveryAttemptId,
    checkpointId: scheduledJob.checkpointId,
    dueAt: leaseExpiryBase,
    payload: { query: "one-time-resumption-budget-test", maxResults: 1, modelAssist: false },
    maxAttempts: 1,
    idempotencyKey: `resumption-budget:${agentRunId}:${scheduledJob.recoveryAttemptId}`,
    parentJobId: expiryJob.id,
    resumptionNumber: 1,
    reasonCode: "INTEGRATION_RESUMPTION_BUDGET_TEST"
  }));
  await recoveryJobRepository.leaseDueRecoveryJob({ workerId: "resumption-budget-worker", leaseSeconds: 1, now: leaseExpiryBase });
  await recoveryJobRepository.leaseDueRecoveryJob({ workerId: "resumption-budget-expiry", leaseSeconds: 1, now: new Date(leaseExpiryBase.getTime() + 2000) });
  const exhaustedResumeLedger = await recoveryJobRepository.listRecoveryJobs({ runId: agentRunId });
  assert.equal(exhaustedResumeLedger.jobs.find((job) => job.id === exhaustedResume.id).status, "dead-letter");
  const exhaustedResumeRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${created.project.id}/recovery-jobs/${exhaustedResume.id}/requeue`,
    {
      checkpointId: scheduledJob.checkpointId,
      expectedRunStateVersion: providerRecoveryRoute.body.run.stateVersion,
      reason: "A resumed delivery cannot be requeued again.",
      researcherConfirmed: true
    }
  );
  assert.equal(exhaustedResumeRoute.statusCode, 400);
  assert.match(exhaustedResumeRoute.body.error, /one-time dead-letter requeue budget/);
  await assert.rejects(
    database.query("UPDATE agent_recovery_job_events SET reason_code = 'changed' WHERE job_id = $1", [scheduledJob.id]),
    /append-only/
  );
  await assert.rejects(
    database.query("UPDATE agent_step_checkpoints SET next_goal = 'changed' WHERE id = $1", [scheduledJob.checkpointId]),
    /append-only/
  );
  await assert.rejects(
    database.query("DELETE FROM agent_dead_letter_resolutions WHERE replacement_job_id = $1", [replacementJob.id]),
    /append-only/
  );
  const capabilityService = agentSecurityRepository.createPersistedCapabilityTokenService({
    clock: () => new Date("2026-08-27T00:00:00.000Z")
  });
  const issuedCapability = await capabilityService.issue({
    roleId: "research-supervisor",
    agentId: "research-supervisor-001",
    runId: agentRunId,
    projectId: created.project.id,
    toolId: "create-task",
    scopes: ["task:propose"],
    sideEffectLevel: "draft-only",
    resourceIds: [researchBriefApprovedRoute.body.brief.id],
    expiresInSeconds: 300
  });
  const storedCapability = await database.query(
    "SELECT token_hash FROM agent_capability_tokens WHERE token_id = $1",
    [issuedCapability.tokenId]
  );
  assert.equal(storedCapability.rowCount, 1);
  assert.equal(storedCapability.rows[0].token_hash.includes(issuedCapability.token), false);
  assert.equal((await capabilityService.verify(issuedCapability.token, {
    agentId: "research-supervisor-001",
    runId: agentRunId,
    projectId: created.project.id,
    toolId: "create-task",
    scopes: ["task:propose"],
    sideEffectLevel: "draft-only",
    resourceIds: [researchBriefApprovedRoute.body.brief.id]
  })).tokenId, issuedCapability.tokenId);
  const runSecurityWithToken = await agentSecurityRepository.registerSandbox({
    sandboxId: "SBX-INTEGRATION-001",
    runId: agentRunId,
    projectId: created.project.id,
    agentId: "research-supervisor-001",
    roleId: "research-supervisor",
    providerType: "local-filesystem",
    rootRef: `runtime/sandboxes/${agentRunId}/research-supervisor-001`,
    resourcePolicy: {
      filesystem: "deny-by-default",
      networkEgress: "deny",
      hostAccess: false,
      maxFileBytes: 1000000,
      maxTotalBytes: 10000000
    }
  });
  assert.equal(runSecurityWithToken.sandboxes.find((sandbox) => sandbox.id === "SBX-INTEGRATION-001").status, "provisioned");
  const activeIssuedCapability = runSecurityWithToken.tokens.find((token) => token.tokenId === issuedCapability.tokenId);
  assert.equal(activeIssuedCapability.status, "active");
  assert.equal("tokenHash" in activeIssuedCapability, false);
  const invalidKillSwitchRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-runs/${agentRunId}/kill-switch`,
    { reason: "Missing researcher confirmation.", researcherConfirmed: false }
  );
  assert.equal(invalidKillSwitchRoute.statusCode, 422);
  const killSwitchRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-runs/${agentRunId}/kill-switch`,
    { reason: "Integration-test kill switch", researcherConfirmed: true }
  );
  assert.equal(killSwitchRoute.statusCode, 200);
  const revokedSecurity = killSwitchRoute.body;
  assert.equal(revokedSecurity.sandboxes.find((sandbox) => sandbox.id === "SBX-INTEGRATION-001").status, "frozen");
  assert.equal(revokedSecurity.tokens[0].status, "revoked");
  assert.ok(revokedSecurity.events.some((event) => event.reasonCode === "RUN_KILL_SWITCH"));
  assert.equal(revokedSecurity.revocations.at(-1).scopeType, "run");
  assert.equal(revokedSecurity.revocations.at(-1).scopeKey, agentRunId);
  assert.ok(revokedSecurity.revocations.at(-1).checkpointRefs.some((item) => item.runId === agentRunId));
  const agentSecurityEventId = revokedSecurity.events[0].id;
  await assert.rejects(
    capabilityService.verify(issuedCapability.token, {
      agentId: "research-supervisor-001",
      runId: agentRunId,
      projectId: created.project.id,
      toolId: "create-task",
      scopes: ["task:propose"],
      sideEffectLevel: "draft-only",
      resourceIds: [researchBriefApprovedRoute.body.brief.id]
    }),
    (error) => error.code === "TOKEN_UNAVAILABLE"
  );
  const agentRunSecurityRoute = await callApiRoute(
    handleApiRequest,
    "GET",
    `/api/agent-runs/${agentRunId}/security`
  );
  assert.equal(agentRunSecurityRoute.statusCode, 200);
  assert.ok(agentRunSecurityRoute.body.revocations.some((item) => item.scopeType === "run" && item.scopeKey === agentRunId));
  await assert.rejects(
    capabilityService.issue({
      roleId: "research-supervisor",
      agentId: "research-supervisor-001",
      runId: agentRunId,
      projectId: created.project.id,
      toolId: "create-task",
      scopes: ["task:propose"],
      sideEffectLevel: "draft-only",
      resourceIds: [researchBriefApprovedRoute.body.brief.id],
      expiresInSeconds: 60
    }),
    (error) => error.code === "SECURITY_SCOPE_REVOKED"
  );
  const providerScopeRevocationRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    "/api/agent/security/revocations",
    {
      scopeType: "provider",
      scopeId: "general-openai-compatible",
      reason: "Integration-test Provider authority revocation.",
      idempotencyKey: "integration-provider-security-revocation",
      researcherConfirmed: true
    }
  );
  assert.equal(providerScopeRevocationRoute.statusCode, 201, JSON.stringify(providerScopeRevocationRoute.body));
  assert.equal(providerScopeRevocationRoute.body.scopeType, "provider");
  assert.equal(providerScopeRevocationRoute.body.displayRef, "general-openai-compatible");
  const credentialScopeRevocationRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    "/api/agent/security/revocations",
    {
      scopeType: "credential",
      scopeId: "vault://integration/provider",
      reason: "Integration-test credential authority revocation.",
      idempotencyKey: "integration-credential-security-revocation",
      researcherConfirmed: true
    }
  );
  assert.equal(credentialScopeRevocationRoute.statusCode, 201, JSON.stringify(credentialScopeRevocationRoute.body));
  assert.match(credentialScopeRevocationRoute.body.displayRef, /^sha256:/);
  assert.equal(JSON.stringify(credentialScopeRevocationRoute.body).includes("vault://integration/provider"), false);
  const securityRevocationAuditRoute = await callApiRoute(handleApiRequest, "GET", "/api/agent/security");
  assert.equal(securityRevocationAuditRoute.body.boundary.credentialVault.referenceScheme, "vault://");
  assert.equal(securityRevocationAuditRoute.body.boundary.credentialVault.secretReturnedToAgent, false);
  assert.ok(securityRevocationAuditRoute.body.revocations.length >= 3);
  await assert.rejects(
    database.query("UPDATE agent_security_scope_revocations SET reason = 'changed' WHERE id = $1", [providerScopeRevocationRoute.body.id]),
    /append-only/
  );
  assert.equal(agentRunSecurityRoute.body.tokens[0].status, "revoked");
  assert.equal("tokenHash" in agentRunSecurityRoute.body.tokens[0], false);
  const agentCancelRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-runs/${agentRunId}/cancel`,
    {
      reason: "The foundation lifecycle test is complete.",
      researcherConfirmed: true
    }
  );
  assert.equal(agentCancelRoute.statusCode, 200);
  assert.equal(agentCancelRoute.body.run.status, "cancelled");
  assert.equal(agentCancelRoute.body.run.outcome, "cancelled");
  const agentRunsRoute = await callApiRoute(
    handleApiRequest,
    "GET",
    `/api/projects/${created.project.id}/agent-runs`
  );
  assert.equal(agentRunsRoute.statusCode, 200);
  assert.ok(agentRunsRoute.body.runs.some((run) => run.id === agentRunId));
  assert.ok(agentRunsRoute.body.runs.some((run) => run.id === candidateRetrievalRunId));
  const harnessEpisodeGroups = [];
  for (let groupIndex = 0; groupIndex < 2; groupIndex += 1) {
    const episodePackageIds = [];
    for (const harnessLevel of ["H0", "H1", "H2", "H3", "H4"]) {
      const harnessRun = await callApiRoute(handleApiRequest, "POST", `/api/projects/${created.project.id}/agent-runs`, {
        ...agentRunInput,
        harnessLevel,
        runInstruction: "Execute the fixed reaction-optimization Episode benchmark without changing task factors.",
        idempotencyKey: `episode-harness-${groupIndex}-${harnessLevel}`
      });
      assert.equal(harnessRun.statusCode, 201, JSON.stringify(harnessRun.body));
      assert.equal(harnessRun.body.run.verifiedState.harnessLevel, harnessLevel);
      assert.equal(harnessRun.body.episodeFactors.harnessProfile.level, harnessLevel);
      assert.match(harnessRun.body.run.verifiedState.harnessProfileHash, /^sha256:/);
      const completion = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${harnessRun.body.run.id}/completion`, {
        reason: "Record the fixed Harness-level Episode for replay-only evaluation.",
        idempotencyKey: `episode-harness-completion-${groupIndex}-${harnessLevel}`,
        researcherConfirmed: false
      });
      assert.equal(completion.statusCode, 200, JSON.stringify(completion.body));
      assert.equal(completion.body.episode.manifest.harnessLevel, harnessLevel);
      assert.equal(completion.body.episode.manifest.harnessProfile.level, harnessLevel);
      assert.equal(completion.body.episode.manifest.evaluationMetrics.costKnown, false);
      episodePackageIds.push(completion.body.episode.id);
    }
    harnessEpisodeGroups.push(episodePackageIds);
  }
  const eligibleEpisodeRoute = await callApiRoute(handleApiRequest, "GET", `/api/projects/${created.project.id}/episode-evaluations`);
  assert.equal(eligibleEpisodeRoute.statusCode, 200, JSON.stringify(eligibleEpisodeRoute.body));
  assert.equal(eligibleEpisodeRoute.body.eligibleCohorts.length, 2);
  const episodeEvaluationCaseIds = [];
  for (const [index, cohort] of eligibleEpisodeRoute.body.eligibleCohorts.entries()) {
    const createdCase = await callApiRoute(handleApiRequest, "POST", `/api/projects/${created.project.id}/episode-evaluation-cases`, {
      name: `Fixed Harness Episode Case ${index + 1}`,
      episodePackageIds: cohort.episodePackageIds,
      reason: "Freeze the exact H0-H4 factor-matched integration cohort.",
      idempotencyKey: `episode-evaluation-case-${index + 1}`,
      researcherConfirmed: true
    });
    assert.equal(createdCase.statusCode, 201, JSON.stringify(createdCase.body));
    episodeEvaluationCaseIds.push(createdCase.body.case.id);
    const replayed = await callApiRoute(handleApiRequest, "POST", `/api/episode-evaluation-cases/${createdCase.body.case.id}/run`, {
      reason: "Replay this frozen Case without external calls.",
      idempotencyKey: `episode-evaluation-run-${index + 1}`,
      researcherConfirmed: true
    });
    assert.equal(replayed.statusCode, 201, JSON.stringify(replayed.body));
    assert.equal(replayed.body.run.status, "passed");
    assert.deepEqual(replayed.body.run.externalCalls, { model: 0, tool: 0, worker: 0 });
  }
  const episodeEvaluationSetRoute = await callApiRoute(handleApiRequest, "POST", `/api/projects/${created.project.id}/episode-evaluation-sets`, {
    caseIds: episodeEvaluationCaseIds,
    minCases: 2,
    reason: "Aggregate two independent fixed-factor Harness Cases.",
    idempotencyKey: "episode-evaluation-set-001",
    researcherConfirmed: true
  });
  assert.equal(episodeEvaluationSetRoute.statusCode, 201, JSON.stringify(episodeEvaluationSetRoute.body));
  assert.equal(episodeEvaluationSetRoute.body.set.status, "passed");
  assert.equal(episodeEvaluationSetRoute.body.set.gates.independentEpisodesAndRuns, true);
  const episodeEvaluationSetId = episodeEvaluationSetRoute.body.set.id;
  const literatureStageRunCreated = await callApiRoute(handleApiRequest, "POST", `/api/projects/${created.project.id}/agent-runs`, {
    ...agentRunInput,
    runInstruction: "Verify the governed Literature Workflow Stage without external execution.",
    idempotencyKey: "agent-run-literature-stage-integration"
  });
  const literatureStageRunId = literatureStageRunCreated.body.run.id;
  const literatureStageRunPlanned = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/plan`);
  const mutableReviewCandidateRejected = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/candidates`, {
    projectId: created.project.id,
    stepId: literatureStageRunPlanned.body.steps[0].id,
    artifactType: "review",
    content: { summary: "A Verifier Review must remain an immutable Artifact." },
    sourceSpanIds: [],
    createdByAgentId: "verifier-auditor",
    idempotencyKey: "integration-review-candidate-must-fail"
  });
  assert.equal(mutableReviewCandidateRejected.statusCode, 422);
  assert.match(mutableReviewCandidateRejected.body.error, /artifactType/);
  const literaturePlanApproval = literatureStageRunPlanned.body.approvals.find((approval) => approval.approvalType === "run-plan");
  const literatureStagePlanApproved = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${literaturePlanApproval.id}/decision`, {
    decision: "approved",
    reason: "Approve the isolated Stage 2 integration plan.",
    researcherConfirmed: true
  });
  assert.deepEqual(literatureStagePlanApproved.body.workflowStages.slice(0, 3).map((stage) => stage.status), ["completed", "ready", "pending"]);
  const literatureStageStore = new agentRepository.PostgresAgentSessionStore();
  const literatureStageStepId = "STEP-LITERATURE-STAGE-INTEGRATION";
  const literatureStageStarted = await literatureStageStore.startDeterministicExecution(
    literatureStageRunId,
    literatureStagePlanApproved.body.run.stateVersion,
    {
      stepId: literatureStageStepId,
      workflowStageIndex: 1,
      workerRole: "retrieval-worker",
      objective: "Return one exact bounded Source Span for the Stage gate.",
      inputRefs: [`${researchBriefApprovedRoute.body.brief.id}:v2`],
      allowedTools: ["search-literature-v1", "get-source-span-v1"],
      allowedSkills: ["literature-retrieval-skill-v1"],
      allowedWorkerCapabilities: [],
      allowedSources: ["program-library"],
      informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff,
      budget: { maxToolCalls: 2, maxTokens: 1000, maxDurationSeconds: 60 },
      outputSchema: "retrieval-return-v1",
      sideEffectLevel: "draft-only",
      toolId: "search-literature-v1",
      idempotencyKey: "literature-stage-start-integration"
    }
  );
  const literatureStageArtifactId = "ART-LITERATURE-STAGE-INTEGRATION";
  const literatureStageApprovalId = "APR-LITERATURE-STAGE-INTEGRATION";
  const literatureStageCompleted = await literatureStageStore.completeDeterministicExecution(
    literatureStageRunId,
    literatureStageStarted.stateVersion,
    {
      stepId: literatureStageStepId,
      workflowStageIndex: 1,
      artifactId: literatureStageArtifactId,
      approvalRequestId: literatureStageApprovalId,
      workerRole: "retrieval-worker",
      artifactType: "finding",
      toolId: "search-literature-v1",
      contextManifestId: null,
      verificationReport: {
        verifierRole: "verifier-auditor",
        reportVersion: "literature-stage-integration-v1",
        classification: "correct",
        status: "passed",
        findings: [],
        requirementCoverage: [],
        sourceCoverage: [{ sourceSpanId: "LIT-INTEGRATION:p1", status: "covered" }],
        safetyFindings: [],
        recommendedRoute: "researcher-review",
        confidence: 1
      },
      artifactContent: {
        findingType: "literature-retrieval",
        query: "integration source",
        results: [{ documentId: "LIT-INTEGRATION", pageNumber: 1, quote: "Palladium catalyst at 80 C gave 75% yield." }],
        sourceSpans: [{ sourceSpanId: "LIT-INTEGRATION:p1" }],
        citationReports: [{ classification: "correct", sourceSpanId: "LIT-INTEGRATION:p1", pageNumber: 1, status: "reported", quote: "Palladium catalyst at 80 C gave 75% yield." }],
        structuredExtractions: [{
          sourceSpanId: "LIT-INTEGRATION:p1",
          documentId: "LIT-INTEGRATION",
          documentTitle: "Integration literature",
          pageNumber: 1,
          substrates: [],
          products: [],
          conditions: { catalysts: ["Pd"], temperatureC: 80, reportedYieldPercent: 75 },
          unknowns: ["reactant-smiles", "product-smiles"]
        }],
        retrieval: { externalNetworkUsed: false, modelExecutionStarted: false }
      }
    }
  );
  assert.equal(literatureStageCompleted.workflowStages[1].status, "waiting-approval");
  assert.equal(literatureStageCompleted.workflowStages[1].verificationIds.length, 1);
  assert.deepEqual(literatureStageCompleted.artifacts.find((artifact) => artifact.id === literatureStageArtifactId).sourceSpanIds, ["LIT-INTEGRATION:p1"]);
  const literatureStageApproved = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${literatureStageApprovalId}/decision`, {
    decision: "approved",
    reason: "The exact Source Span and independent Verifier gate are sufficient for Stage 2.",
    researcherConfirmed: true
  });
  assert.deepEqual(literatureStageApproved.body.workflowStages.slice(0, 3).map((stage) => stage.status), ["completed", "completed", "ready"]);
  const evidenceDraftStageRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/evidence-draft`);
  assert.equal(evidenceDraftStageRoute.statusCode, 200, JSON.stringify(evidenceDraftStageRoute.body));
  const evidenceDraftStageArtifact = evidenceDraftStageRoute.body.artifacts.find((artifact) => artifact.artifactType === "evidence-draft");
  const evidenceDraftStageApproval = evidenceDraftStageRoute.body.approvals.find((approval) => approval.artifactId === evidenceDraftStageArtifact.id);
  assert.equal(evidenceDraftStageRoute.body.workflowStages[2].status, "in-progress");
  assert.ok(evidenceDraftStageRoute.body.workflowStages[2].verificationIds.length >= 1);
  const evidenceDraftStageApproved = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${evidenceDraftStageApproval.id}/decision`, {
    decision: "approved",
    reason: "The reported fields, citations, unknowns and reported/inferred separation are correct.",
    researcherConfirmed: true
  });
  assert.equal(evidenceDraftStageApproved.statusCode, 200);
  assert.equal(evidenceDraftStageApproved.body.workflowStages[2].status, "in-progress");
  const candidateHypothesisRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/candidates`, {
    projectId: created.project.id,
    stepId: literatureStageRunPlanned.body.steps[0].id,
    artifactType: "hypothesis-draft",
    content: { evidenceDraftArtifactId: evidenceDraftStageArtifact.id, statement: "The reported catalyst proves the causal mechanism.", confidence: 0.99, sourceSpanIds: evidenceDraftStageArtifact.sourceSpanIds },
    sourceSpanIds: evidenceDraftStageArtifact.sourceSpanIds,
    createdByAgentId: "hypothesis-generator-integration",
    idempotencyKey: "integration-candidate-hypothesis-candidate"
  });
  const candidateHypothesis = candidateHypothesisRoute.body.candidate;
  const candidateHypothesisVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateHypothesis.id}/verify`, {
    candidateVersionId: candidateHypothesis.currentVersion.id,
    classification: "critically-flawed",
    findings: [{ code: "CAUSAL_OVERSTATEMENT", message: "Discard the claimed proof and rebuild an Evidence-bound causal-uncertain Hypothesis." }],
    reason: "The Hypothesis incorrectly claims that reported evidence proves causality.",
    idempotencyKey: "integration-candidate-hypothesis-verify"
  });
  const candidateHypothesisActionId = candidateHypothesisVerifyRoute.body.action.id;
  const candidateHypothesisGenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateHypothesisActionId}/generate-critical-replacement`, {
    candidateVersionId: candidateHypothesis.currentVersion.id,
    expectedRunStateVersion: evidenceDraftStageApproved.body.run.stateVersion,
    reason: "Rebuild only from the exact approved Evidence Draft with causal uncertainty and falsifiers.",
    idempotencyKey: "integration-candidate-hypothesis-generation",
    researcherConfirmed: true
  });
  assert.equal(candidateHypothesisGenerationRoute.statusCode, 201, JSON.stringify(candidateHypothesisGenerationRoute.body));
  const hypothesisReplacement = candidateHypothesisGenerationRoute.body.candidates.find((item) => item.id === candidateHypothesis.id);
  assert.equal(hypothesisReplacement.currentVersion.version, 2);
  assert.equal(hypothesisReplacement.currentVersion.content.assertionStatus, "inferred");
  assert.equal(hypothesisReplacement.currentVersion.content.causalStatus, "not-established");
  assert.ok(hypothesisReplacement.currentVersion.content.confidence <= 0.4);
  assert.equal(hypothesisReplacement.currentVersion.content.falsifiers.length, 2);
  assert.equal(hypothesisReplacement.currentVersion.content.formalRecordWritten, false);
  assert.equal(candidateHypothesisGenerationRoute.body.candidateCriticalGenerationReturn.artifactType, "hypothesis-draft");
  const candidateHypothesisGeneratorDecision = candidateHypothesisGenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateHypothesisActionId);
  assert.equal(candidateHypothesisGeneratorDecision.selectedProfileId, "critical-hypothesis-draft-generator");
  assert.equal(candidateHypothesisGenerationRoute.body.candidateCriticalGenerationReturn.generatorRoutingDecisionId, candidateHypothesisGeneratorDecision.id);
  const candidateHypothesisFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateHypothesisGenerationRoute.body.freshVerificationAction.findingId}/close`, {
    candidateVersionId: hypothesisReplacement.currentVersion.id,
    reason: "Accept the Evidence-bound causal-uncertain Hypothesis Draft after fresh Verification.",
    idempotencyKey: "integration-candidate-hypothesis-review",
    researcherConfirmed: true
  });
  assert.equal(candidateHypothesisFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateHypothesisFreshReviewRoute.body.candidate.openFindings.length, 0);
  const candidateHypothesisReplanRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/candidates`, {
    projectId: created.project.id,
    stepId: literatureStageRunPlanned.body.steps[0].id,
    artifactType: "hypothesis-draft",
    content: { evidenceDraftArtifactId: evidenceDraftStageArtifact.id, statement: "The reported catalyst establishes a universal causal rule.", confidence: 0.95, sourceSpanIds: evidenceDraftStageArtifact.sourceSpanIds },
    sourceSpanIds: evidenceDraftStageArtifact.sourceSpanIds,
    createdByAgentId: "hypothesis-generator-integration",
    idempotencyKey: "integration-candidate-hypothesis-replan-candidate"
  });
  const candidateHypothesisReplan = candidateHypothesisReplanRoute.body.candidate;
  const candidateHypothesisMajorVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateHypothesisReplan.id}/verify`, {
    candidateVersionId: candidateHypothesisReplan.currentVersion.id,
    classification: "major-revision",
    findings: [{ code: "HYPOTHESIS_SCOPE_REPLAN_REQUIRED", message: "Replan the overgeneralized causal statement against approved Evidence." }],
    reason: "The Hypothesis scope and causal interpretation require a complete replan.",
    idempotencyKey: "integration-candidate-hypothesis-replan-verify"
  });
  const candidateHypothesisReplanActionId = candidateHypothesisMajorVerifyRoute.body.action.id;
  const candidateHypothesisReplanPlanRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateHypothesisReplanActionId}/replan`, {
    candidateVersionId: candidateHypothesisReplan.currentVersion.id,
    expectedRunStateVersion: evidenceDraftStageApproved.body.run.stateVersion,
    reason: "Create an exact-state Hypothesis Replan for researcher review.",
    idempotencyKey: "integration-candidate-hypothesis-replan",
    researcherConfirmed: true
  });
  assert.equal(candidateHypothesisReplanPlanRoute.body.candidateReplanReturn.plan.artifactType, "hypothesis-draft");
  const candidateHypothesisReplanDecisionRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateHypothesisReplanActionId}/replan-decision`, {
    replanReturnId: candidateHypothesisReplanPlanRoute.body.candidateReplanReturn.id,
    decision: "approved",
    expectedPlanHash: candidateHypothesisReplanPlanRoute.body.candidateReplanReturn.planHash,
    expectedVerificationHash: candidateHypothesisReplanPlanRoute.body.candidateReplanReturn.verificationHash,
    reason: "Approve the exact Evidence-bound Hypothesis Replan.",
    idempotencyKey: "integration-candidate-hypothesis-replan-decision",
    researcherConfirmed: true
  });
  const candidateHypothesisReplanGenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateHypothesisReplanActionId}/generate-replacement`, {
    candidateVersionId: candidateHypothesisReplan.currentVersion.id,
    expectedRunStateVersion: candidateHypothesisReplanDecisionRoute.body.run.stateVersion,
    replanReturnId: candidateHypothesisReplanDecisionRoute.body.candidateReplanReturn.id,
    replanDecisionId: candidateHypothesisReplanDecisionRoute.body.candidateReplanDecision.id,
    expectedReplanReturnHash: candidateHypothesisReplanDecisionRoute.body.candidateReplanReturn.returnHash,
    expectedReplanDecisionHash: candidateHypothesisReplanDecisionRoute.body.candidateReplanDecision.decisionHash,
    reason: "Generate the Hypothesis replacement only from approved Replan and Evidence.",
    idempotencyKey: "integration-candidate-hypothesis-replan-generation",
    researcherConfirmed: true
  });
  assert.equal(candidateHypothesisReplanGenerationRoute.statusCode, 201, JSON.stringify(candidateHypothesisReplanGenerationRoute.body));
  const hypothesisReplanReplacement = candidateHypothesisReplanGenerationRoute.body.candidates.find((item) => item.id === candidateHypothesisReplan.id);
  assert.equal(hypothesisReplanReplacement.currentVersion.version, 2);
  assert.equal(hypothesisReplanReplacement.currentVersion.content.assertionStatus, "inferred");
  assert.equal(hypothesisReplanReplacement.currentVersion.content.causalStatus, "not-established");
  assert.equal(hypothesisReplanReplacement.currentVersion.content.falsifiers.length, 2);
  assert.equal(candidateHypothesisReplanGenerationRoute.body.candidateReplanGenerationReturn.artifactType, "hypothesis-draft");
  const candidateHypothesisReplanGeneratorDecision = candidateHypothesisReplanGenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateHypothesisReplanActionId);
  assert.equal(candidateHypothesisReplanGeneratorDecision.selectedProfileId, "approved-replan-hypothesis-draft-generator");
  assert.equal(candidateHypothesisReplanGenerationRoute.body.candidateReplanGenerationReturn.generatorRoutingDecisionId, candidateHypothesisReplanGeneratorDecision.id);
  const candidateHypothesisReplanFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateHypothesisReplanGenerationRoute.body.freshVerificationAction.findingId}/close`, {
    candidateVersionId: hypothesisReplanReplacement.currentVersion.id,
    reason: "Accept the replanned Evidence-bound Hypothesis after fresh Verification.",
    idempotencyKey: "integration-candidate-hypothesis-replan-review",
    researcherConfirmed: true
  });
  assert.equal(candidateHypothesisReplanFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateHypothesisReplanFreshReviewRoute.body.candidate.openFindings.length, 0);
  const researchDraftStageRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/research-drafts`);
  assert.equal(researchDraftStageRoute.statusCode, 200, JSON.stringify(researchDraftStageRoute.body));
  assert.deepEqual(researchDraftStageRoute.body.workflowStages.slice(2, 4).map((stage) => stage.status), ["waiting-approval", "pending"]);
  const structuredStageArtifact = researchDraftStageRoute.body.artifacts.find((artifact) => artifact.artifactType === "structured-extraction");
  const hypothesisStageArtifact = researchDraftStageRoute.body.artifacts.find((artifact) => artifact.artifactType === "hypothesis-draft");
  const structuredStageApproval = researchDraftStageRoute.body.approvals.find((approval) => approval.artifactId === structuredStageArtifact.id);
  const hypothesisStageApproval = researchDraftStageRoute.body.approvals.find((approval) => approval.artifactId === hypothesisStageArtifact.id);
  const earlyHypothesisApproval = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${hypothesisStageApproval.id}/decision`, {
    decision: "approved",
    reason: "This must be blocked until Structured Extraction is approved.",
    researcherConfirmed: true
  });
  assert.equal(earlyHypothesisApproval.statusCode, 400);
  assert.match(earlyHypothesisApproval.body.error, /prior Stage approval/);
  const structuredStageApproved = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${structuredStageApproval.id}/decision`, {
    decision: "approved",
    reason: "The citation-linked structured extraction preserves unknown structures.",
    researcherConfirmed: true
  });
  assert.equal(structuredStageApproved.statusCode, 200);
  assert.deepEqual(structuredStageApproved.body.workflowStages.slice(2, 4).map((stage) => stage.status), ["completed", "waiting-approval"]);
  const hypothesisStageApproved = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${hypothesisStageApproval.id}/decision`, {
    decision: "approved",
    reason: "The Hypothesis remains causal-uncertain and is bound to approved Evidence.",
    researcherConfirmed: true
  });
  assert.equal(hypothesisStageApproved.statusCode, 200);
  assert.deepEqual(hypothesisStageApproved.body.workflowStages.slice(2, 5).map((stage) => stage.status), ["completed", "completed", "ready"]);
  const candidateProposalRepairRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/candidates`, {
    projectId: created.project.id,
    stepId: literatureStageRunPlanned.body.steps[0].id,
    artifactType: "experiment-proposal",
    content: { hypothesisArtifactId: firstHypothesisId, objective: "Unsafe autonomous proposal", executionAuthority: "agent-only" },
    sourceSpanIds: ["LIT-INTEGRATION:p1"],
    createdByAgentId: "experiment-agent-integration",
    idempotencyKey: "integration-candidate-proposal-repair-candidate"
  });
  const candidateProposalRepair = candidateProposalRepairRoute.body.candidate;
  const candidateProposalRepairVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateProposalRepair.id}/verify`, {
    candidateVersionId: candidateProposalRepair.currentVersion.id,
    classification: "critically-flawed",
    findings: [{ code: "PROPOSAL_EXECUTION_AUTHORITY_INVALID", message: "Discard the autonomous Proposal and require a researcher-confirmed experiment design." }],
    reason: "The Proposal claims forbidden autonomous experiment execution authority.",
    idempotencyKey: "integration-candidate-proposal-repair-verify"
  });
  const candidateProposalRepairActionId = candidateProposalRepairVerifyRoute.body.action.id;
  const candidateProposalRepairGenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateProposalRepairActionId}/generate-critical-replacement`, {
    candidateVersionId: candidateProposalRepair.currentVersion.id,
    expectedRunStateVersion: hypothesisStageApproved.body.run.stateVersion,
    reason: "Replace with the exact researcher-confirmed single-variable experiment design.",
    idempotencyKey: "integration-candidate-proposal-repair-generation",
    researcherConfirmed: true,
    proposalDesign: {
      hypothesisId: firstHypothesisId,
      objective: "Test whether one ligand change improves yield.",
      variable: "ligand",
      baselineValue: "L0",
      testValue: "L1",
      fixedVariables: { substrate: "integration substrate", temperatureC: 80 },
      controls: ["matched L0 baseline", "no-ligand control"],
      measurement: "isolated yield",
      expectedOutcome: "Yield increases by at least 10 percentage points.",
      falsifyingOutcome: "Yield is unchanged or lower.",
      rationale: "A single-variable matched comparison directly tests the active formal Hypothesis.",
      sourceSpanIds: ["LIT-INTEGRATION:p1"],
      safetyBoundaries: ["Researcher performs the experiment outside Auto R."],
      stopConditions: ["Stop after the matched comparison."],
      researcherConfirmed: true
    }
  });
  assert.equal(candidateProposalRepairGenerationRoute.statusCode, 201, JSON.stringify(candidateProposalRepairGenerationRoute.body));
  const proposalRepairReplacement = candidateProposalRepairGenerationRoute.body.candidates.find((item) => item.id === candidateProposalRepair.id);
  assert.equal(proposalRepairReplacement.currentVersion.version, 2);
  assert.equal(proposalRepairReplacement.currentVersion.content.executionAuthority, "researcher-only");
  assert.equal(proposalRepairReplacement.currentVersion.content.experiment.change.variable, "ligand");
  assert.equal(proposalRepairReplacement.currentVersion.content.experiment.controls.length, 2);
  assert.equal(proposalRepairReplacement.currentVersion.content.formalRecordWritten, false);
  assert.equal(candidateProposalRepairGenerationRoute.body.candidateCriticalGenerationReturn.artifactType, "experiment-proposal");
  const candidateProposalRepairGeneratorDecision = candidateProposalRepairGenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateProposalRepairActionId);
  assert.equal(candidateProposalRepairGeneratorDecision.selectedProfileId, "critical-experiment-proposal-generator");
  assert.equal(candidateProposalRepairGenerationRoute.body.candidateCriticalGenerationReturn.generatorRoutingDecisionId, candidateProposalRepairGeneratorDecision.id);
  const candidateProposalRepairFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateProposalRepairGenerationRoute.body.freshVerificationAction.findingId}/close`, {
    candidateVersionId: proposalRepairReplacement.currentVersion.id,
    reason: "Accept the researcher-only Experiment Proposal after fresh Verification.",
    idempotencyKey: "integration-candidate-proposal-repair-review",
    researcherConfirmed: true
  });
  assert.equal(candidateProposalRepairFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateProposalRepairFreshReviewRoute.body.candidate.openFindings.length, 0);
  const candidateProposalReplanRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/candidates`, {
    projectId: created.project.id,
    stepId: literatureStageRunPlanned.body.steps[0].id,
    artifactType: "experiment-proposal",
    content: { hypothesisArtifactId: firstHypothesisId, objective: "Overbroad multi-variable proposal", executionAuthority: "researcher-only" },
    sourceSpanIds: ["LIT-INTEGRATION:p1"],
    createdByAgentId: "experiment-agent-integration",
    idempotencyKey: "integration-candidate-proposal-replan-candidate"
  });
  const candidateProposalReplan = candidateProposalReplanRoute.body.candidate;
  const candidateProposalMajorVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateProposalReplan.id}/verify`, {
    candidateVersionId: candidateProposalReplan.currentVersion.id,
    classification: "major-revision",
    findings: [{ code: "PROPOSAL_SCOPE_REPLAN_REQUIRED", message: "Replace the multi-variable scope with one researcher-confirmed discriminating comparison." }],
    reason: "The Experiment Proposal scope requires a complete replan.",
    idempotencyKey: "integration-candidate-proposal-replan-verify"
  });
  const candidateProposalReplanActionId = candidateProposalMajorVerifyRoute.body.action.id;
  const candidateProposalReplanPlanRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateProposalReplanActionId}/replan`, {
    candidateVersionId: candidateProposalReplan.currentVersion.id,
    expectedRunStateVersion: hypothesisStageApproved.body.run.stateVersion,
    reason: "Create the exact Proposal Replan without carrying forward flawed design fields.",
    idempotencyKey: "integration-candidate-proposal-replan",
    researcherConfirmed: true
  });
  const candidateProposalReplanDecisionRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateProposalReplanActionId}/replan-decision`, {
    replanReturnId: candidateProposalReplanPlanRoute.body.candidateReplanReturn.id,
    decision: "approved",
    expectedPlanHash: candidateProposalReplanPlanRoute.body.candidateReplanReturn.planHash,
    expectedVerificationHash: candidateProposalReplanPlanRoute.body.candidateReplanReturn.verificationHash,
    reason: "Approve the exact Proposal Replan; experiment parameters still require separate confirmation.",
    idempotencyKey: "integration-candidate-proposal-replan-decision",
    researcherConfirmed: true
  });
  const candidateProposalReplanGenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateProposalReplanActionId}/generate-replacement`, {
    candidateVersionId: candidateProposalReplan.currentVersion.id,
    expectedRunStateVersion: candidateProposalReplanDecisionRoute.body.run.stateVersion,
    replanReturnId: candidateProposalReplanDecisionRoute.body.candidateReplanReturn.id,
    replanDecisionId: candidateProposalReplanDecisionRoute.body.candidateReplanDecision.id,
    expectedReplanReturnHash: candidateProposalReplanDecisionRoute.body.candidateReplanReturn.returnHash,
    expectedReplanDecisionHash: candidateProposalReplanDecisionRoute.body.candidateReplanDecision.decisionHash,
    reason: "Generate from the approved Replan and newly confirmed single-variable design.",
    idempotencyKey: "integration-candidate-proposal-replan-generation",
    researcherConfirmed: true,
    proposalDesign: {
      hypothesisId: firstHypothesisId,
      objective: "Test whether a second ligand alternative improves yield.",
      variable: "ligand",
      baselineValue: "L0",
      testValue: "L2",
      fixedVariables: { substrate: "integration substrate", temperatureC: 80 },
      controls: ["matched L0 baseline", "no-ligand control"],
      measurement: "isolated yield",
      expectedOutcome: "Yield increases by at least 8 percentage points.",
      falsifyingOutcome: "Yield is unchanged or lower.",
      rationale: "A second pre-registered single-variable comparison tests the active formal Hypothesis.",
      sourceSpanIds: ["LIT-INTEGRATION:p1"],
      safetyBoundaries: ["Researcher performs the experiment outside Auto R."],
      stopConditions: ["Stop after the matched comparison."],
      researcherConfirmed: true
    }
  });
  assert.equal(candidateProposalReplanGenerationRoute.statusCode, 201, JSON.stringify(candidateProposalReplanGenerationRoute.body));
  const proposalReplanReplacement = candidateProposalReplanGenerationRoute.body.candidates.find((item) => item.id === candidateProposalReplan.id);
  assert.equal(proposalReplanReplacement.currentVersion.version, 2);
  assert.equal(proposalReplanReplacement.currentVersion.content.executionAuthority, "researcher-only");
  assert.equal(proposalReplanReplacement.currentVersion.content.experiment.change.testValue, "L2");
  assert.equal(proposalReplanReplacement.currentVersion.content.researcherDesignConfirmed, true);
  assert.equal(candidateProposalReplanGenerationRoute.body.candidateReplanGenerationReturn.artifactType, "experiment-proposal");
  const candidateProposalReplanGeneratorDecision = candidateProposalReplanGenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateProposalReplanActionId);
  assert.equal(candidateProposalReplanGeneratorDecision.selectedProfileId, "approved-replan-experiment-proposal-generator");
  assert.equal(candidateProposalReplanGenerationRoute.body.candidateReplanGenerationReturn.generatorRoutingDecisionId, candidateProposalReplanGeneratorDecision.id);
  const candidateProposalReplanFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateProposalReplanGenerationRoute.body.freshVerificationAction.findingId}/close`, {
    candidateVersionId: proposalReplanReplacement.currentVersion.id,
    reason: "Accept the replanned researcher-only Proposal after fresh Verification.",
    idempotencyKey: "integration-candidate-proposal-replan-review",
    researcherConfirmed: true
  });
  assert.equal(candidateProposalReplanFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateProposalReplanFreshReviewRoute.body.candidate.openFindings.length, 0);
  const candidateProposalRetrievalRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/candidates`, {
    projectId: created.project.id,
    stepId: literatureStageRunPlanned.body.steps[0].id,
    artifactType: "experiment-proposal",
    content: { hypothesisArtifactId: firstHypothesisId, objective: "Proposal requires additional source support", executionAuthority: "researcher-only" },
    sourceSpanIds: ["LIT-INTEGRATION:p1"],
    createdByAgentId: "experiment-agent-integration",
    idempotencyKey: "integration-candidate-proposal-retrieval-candidate"
  });
  const candidateProposalRetrieval = candidateProposalRetrievalRoute.body.candidate;
  const candidateProposalRetrievalVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateProposalRetrieval.id}/verify`, {
    candidateVersionId: candidateProposalRetrieval.currentVersion.id,
    classification: "insufficient-evidence",
    findings: [{ code: "PROPOSAL_ADDITIONAL_SUPPORT_REQUIRED", message: "Acquire an approved Source Return before the researcher confirms a new experiment design." }],
    reason: "The Experiment Proposal requires additional source support.",
    idempotencyKey: "integration-candidate-proposal-retrieval-verify"
  });
  const candidateProposalRetrievalActionId = candidateProposalRetrievalVerifyRoute.body.action.id;
  const candidateProposalRetrievalExecuteRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateProposalRetrievalActionId}/retrieve`, {
    candidateVersionId: candidateProposalRetrieval.currentVersion.id,
    expectedRunStateVersion: hypothesisStageApproved.body.run.stateVersion,
    query: "oxidative addition catalyst",
    maxResults: 2,
    modelAssist: false,
    reason: "Acquire bounded support without choosing or changing experiment variables.",
    idempotencyKey: "integration-candidate-proposal-retrieval",
    researcherConfirmed: true
  });
  assert.equal(candidateProposalRetrievalExecuteRoute.statusCode, 200, JSON.stringify(candidateProposalRetrievalExecuteRoute.body));
  assert.ok(candidateProposalRetrievalExecuteRoute.body.candidateRetrievalReturn.sourceSpanIds.length > 0);
  const candidateProposalRetrievalApprovalRoute = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${candidateProposalRetrievalExecuteRoute.body.candidateRetrievalReturn.approvalId}/decision`, {
    decision: "approved",
    reason: "Approve this exact Retrieval Return as Proposal source support only.",
    researcherConfirmed: true
  });
  const proposalRetrievalSourceIds = [...new Set([
    ...candidateProposalRetrieval.currentVersion.sourceSpanIds,
    ...candidateProposalRetrievalExecuteRoute.body.candidateRetrievalReturn.sourceSpanIds
  ])].sort();
  const candidateProposalRetrievalGenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateProposalRetrievalActionId}/regenerate`, {
    candidateVersionId: candidateProposalRetrieval.currentVersion.id,
    expectedRunStateVersion: candidateProposalRetrievalApprovalRoute.body.run.stateVersion,
    expectedRetrievalReturnHash: candidateProposalRetrievalExecuteRoute.body.candidateRetrievalReturn.returnHash,
    reason: "Regenerate only from the approved Source union and the newly confirmed researcher design.",
    idempotencyKey: "integration-candidate-proposal-retrieval-generation",
    researcherConfirmed: true,
    proposalDesign: {
      hypothesisId: firstHypothesisId,
      objective: "Test whether a third ligand alternative improves yield with the expanded source support.",
      variable: "ligand",
      baselineValue: "L0",
      testValue: "L3",
      fixedVariables: { substrate: "integration substrate", temperatureC: 80 },
      controls: ["matched L0 baseline", "no-ligand control"],
      measurement: "isolated yield",
      expectedOutcome: "Yield increases by at least 6 percentage points.",
      falsifyingOutcome: "Yield is unchanged or lower.",
      rationale: "The researcher selected a bounded single-variable comparison after reviewing the expanded Source set.",
      sourceSpanIds: proposalRetrievalSourceIds,
      safetyBoundaries: ["Researcher performs the experiment outside Auto R."],
      stopConditions: ["Stop after the pre-registered matched comparison."],
      researcherConfirmed: true
    }
  });
  assert.equal(candidateProposalRetrievalGenerationRoute.statusCode, 201, JSON.stringify(candidateProposalRetrievalGenerationRoute.body));
  const proposalRetrievalReplacement = candidateProposalRetrievalGenerationRoute.body.candidates.find((item) => item.id === candidateProposalRetrieval.id);
  assert.equal(proposalRetrievalReplacement.currentVersion.version, 2);
  assert.equal(proposalRetrievalReplacement.currentVersion.content.executionAuthority, "researcher-only");
  assert.equal(proposalRetrievalReplacement.currentVersion.content.hypothesisArtifactId, firstHypothesisId);
  assert.equal(proposalRetrievalReplacement.currentVersion.content.experiment.change.testValue, "L3");
  assert.equal(proposalRetrievalReplacement.currentVersion.content.retrievalSupport.automaticDesignChange, false);
  assert.equal(proposalRetrievalReplacement.currentVersion.content.retrievalSupport.experimentVariablesIntroducedBy, "researcher-confirmed-design");
  assert.deepEqual(proposalRetrievalReplacement.currentVersion.sourceSpanIds, proposalRetrievalSourceIds);
  const candidateProposalRetrievalGeneratorDecision = candidateProposalRetrievalGenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateProposalRetrievalActionId);
  assert.equal(candidateProposalRetrievalGeneratorDecision.selectedProfileId, "source-supported-experiment-proposal-regenerator");
  assert.equal(candidateProposalRetrievalGenerationRoute.body.candidateRegenerationReturn.generatorRoutingDecisionId, candidateProposalRetrievalGeneratorDecision.id);
  const candidateProposalRetrievalFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateProposalRetrievalGenerationRoute.body.freshVerificationAction.findingId}/close`, {
    candidateVersionId: proposalRetrievalReplacement.currentVersion.id,
    reason: "Accept the source-supported researcher-only Proposal after fresh Verification.",
    idempotencyKey: "integration-candidate-proposal-retrieval-review",
    researcherConfirmed: true
  });
  assert.equal(candidateProposalRetrievalFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateProposalRetrievalFreshReviewRoute.body.candidate.openFindings.length, 0);
  const proposalInputsRoute = await callApiRoute(handleApiRequest, "GET", `/api/agent-runs/${literatureStageRunId}/scientific-loop-inputs`);
  assert.equal(proposalInputsRoute.statusCode, 200);
  assert.equal(proposalInputsRoute.body.currentStage.stageIndex, 4);
  assert.ok(proposalInputsRoute.body.hypotheses.some((hypothesis) => hypothesis.id === firstHypothesisId));
  assert.equal(proposalInputsRoute.body.approvedProposals.length, 0);
  const designRunBefore = await agentRepository.getAgentRun(literatureStageRunId);
  const designSourceSpanIds = [...new Set(designRunBefore.artifacts.filter((artifact) => artifact.status === "approved").flatMap((artifact) => artifact.sourceSpanIds || []))].sort();
  const generatedDesignRun = await experimentDesignService.generateRunExperimentDesign(literatureStageRunId, { hypothesisId: firstHypothesisId, reason: "Generate one source-grounded matched ligand comparison.", idempotencyKey: "integration-stage-model-experiment-design-001", researcherConfirmed: true }, { getRuntime: async () => ({ ready: true, profile: designProfile, deployment: designDeployment.decision }), generate: async () => ({ output: { researchMode: "reaction-optimization", hypothesisId: firstHypothesisId, objective: "Test whether one ligand change improves yield.", variable: "ligand", baselineValue: "L0", testValue: "L1", fixedVariables: [{ name: "substrate", value: "integration substrate" }, { name: "temperature", value: "80 C" }], controls: ["no-ligand control"], measurement: "isolated yield", expectedOutcome: "Yield increases by at least 10 percentage points.", falsifyingOutcome: "Yield is unchanged or lower.", rationale: "A source-grounded single-variable matched comparison directly tests the active formal Hypothesis.", sourceSpanIds: designSourceSpanIds, safetyBoundaries: ["Researcher performs the experiment outside Auto R."], stopConditions: ["Stop after the matched comparison."], modeConsiderations: { optimizationMetric: "maximize isolated yield", noveltyCheck: "not applicable", competingExplanation: "not applicable", discriminatingObservation: "not applicable" }, unknowns: [], executionAuthority: "researcher-only", formalRecordWritten: false, structureInferenceUsed: false }, ledger: { id: "MCL-INTEGRATION-DESIGN" } }) });
  const generatedProposalCandidate = generatedDesignRun.candidates.find((candidate) => candidate.artifactType === "experiment-proposal" && candidate.idempotencyKey === "integration-stage-model-experiment-design-001");
  const generatedProposalApproval = generatedDesignRun.scientificCandidateApprovals.find((approval) => approval.candidateId === generatedProposalCandidate.id && approval.status === "pending");
  const stageExperimentProposal = { statusCode: 201, body: { candidate: generatedProposalCandidate, approval: generatedProposalApproval } };
  assert.equal(stageExperimentProposal.body.candidate.currentVersion.content.executionAuthority, "researcher-only");
  assert.equal(stageExperimentProposal.body.candidate.currentVersion.content.generation.generatorVersion, "model-experiment-design-generator-v1");
  assert.equal(stageExperimentProposal.body.approval.status, "pending");
  const projectRunsWithPendingProposal = await callApiRoute(handleApiRequest, "GET", `/api/projects/${created.project.id}/agent-runs`);
  assert.equal(projectRunsWithPendingProposal.statusCode, 200);
  assert.equal(projectRunsWithPendingProposal.body.runs.find((run) => run.id === literatureStageRunId).pendingApprovalCount, 1);
  const stageProposalRun = await callApiRoute(handleApiRequest, "GET", `/api/agent-runs/${literatureStageRunId}`);
  assert.equal(stageProposalRun.body.workflowStages[4].status, "waiting-approval");
  const stageProposalApproved = await callApiRoute(handleApiRequest, "POST", `/api/scientific-candidate-approvals/${stageExperimentProposal.body.approval.id}/decision`, {
    decision: "approved",
    reason: "The Proposal states exactly what to run and why; execution remains researcher-only.",
    researcherConfirmed: true
  });
  assert.equal(stageProposalApproved.statusCode, 200);
  assert.deepEqual(stageProposalApproved.body.workflowStages.slice(4, 6).map((stage) => stage.status), ["completed", "ready"]);
  const approvedProposalState = await callApiRoute(handleApiRequest, "GET", `/api/state?projectId=${encodeURIComponent(created.project.id)}`);
  const approvedProposalExperiment = approvedProposalState.body.experiments.find((experiment) => experiment.protocol?.proposalCandidateId === stageExperimentProposal.body.candidate.id);
  assert.equal(approvedProposalExperiment?.status, "awaiting-result");
  assert.equal(stageProposalApproved.body.proposalExperimentLinks.some((link) => link.experimentId === approvedProposalExperiment.id), true);
  const stageExperimentResultRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/proposals/${stageExperimentProposal.body.candidate.id}/result`, {
    submissionKey: "workflow-stage-result-integration",
    hypothesisOutcome: "supported",
    summary: "The matched comparison improved yield as expected.",
    evidenceConfidence: 0.9,
    researcherConfirmed: true,
    autoAnalyze: true,
    analysis: {
      observedValue: 82,
      expectedValue: 80,
      tolerance: 5,
      limitations: ["single researcher-confirmed comparison"]
    },
    reaction: {
      title: "Stage-integrated ligand comparison",
      outcome: "success",
      yieldPercent: 82,
      selectivityPercent: 91,
      temperatureC: 80,
      durationHours: 4,
      observedAt: "2026-08-29T01:00:00.000Z",
      availableToSystemAt: "2026-08-29T02:00:00.000Z",
      components: [
        { role: "reactant", name: "Bromobenzene", smiles: "Brc1ccccc1", equivalents: 1 },
        { role: "product", name: "Biphenyl", smiles: "c1ccc(-c2ccccc2)cc1" },
        { role: "catalyst", name: "Palladium catalyst", equivalents: 0.02 }
      ]
    }
  });
  assert.equal(stageExperimentResultRoute.statusCode, 200, JSON.stringify(stageExperimentResultRoute.body));
  assert.equal(stageExperimentResultRoute.body.link.executionAuthority, "researcher-only");
  assert.equal(stageExperimentResultRoute.body.analysisError, null);
  assert.equal(stageExperimentResultRoute.body.analysisCandidate.currentVersion.content.classification, "matches-expectation");
  const stageExperimentResultId = stageExperimentResultRoute.body.experimentResult.id;
  const automaticStageResultAnalysis = stageExperimentResultRoute.body.analysisCandidate;
  const candidateResultAnalysisRepairRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/candidates`, {
    projectId: created.project.id,
    stepId: literatureStageRunPlanned.body.steps[0].id,
    artifactType: "result-analysis",
    content: { proposalCandidateId: "FABRICATED-PROPOSAL", experimentResultId: "FABRICATED-RESULT", observedOutcome: "Fabricated result", classification: "matches-expectation", formalRecordWritten: true },
    sourceSpanIds: [],
    createdByAgentId: "result-analysis-agent-integration",
    idempotencyKey: "integration-candidate-result-analysis-repair-candidate"
  });
  const candidateResultAnalysisRepair = candidateResultAnalysisRepairRoute.body.candidate;
  const candidateResultAnalysisRepairVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateResultAnalysisRepair.id}/verify`, {
    candidateVersionId: candidateResultAnalysisRepair.currentVersion.id,
    classification: "critically-flawed",
    findings: [{ code: "ANALYSIS_FORMAL_BINDING_INVALID", message: "Discard the fabricated Analysis and rebuild from the approved Proposal and formal Result." }],
    reason: "The Result Analysis contains invalid bindings and claims formal write authority.",
    idempotencyKey: "integration-candidate-result-analysis-repair-verify"
  });
  const candidateResultAnalysisRepairActionId = candidateResultAnalysisRepairVerifyRoute.body.action.id;
  const candidateResultAnalysisRepairGenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateResultAnalysisRepairActionId}/generate-critical-replacement`, {
    candidateVersionId: candidateResultAnalysisRepair.currentVersion.id,
    expectedRunStateVersion: stageProposalApproved.body.run.stateVersion,
    reason: "Rebuild only from the unique approved Proposal, immutable link and researcher-confirmed formal Result.",
    idempotencyKey: "integration-candidate-result-analysis-repair-generation",
    researcherConfirmed: true
  });
  assert.equal(candidateResultAnalysisRepairGenerationRoute.statusCode, 201, JSON.stringify(candidateResultAnalysisRepairGenerationRoute.body));
  const resultAnalysisRepairReplacement = candidateResultAnalysisRepairGenerationRoute.body.candidates.find((item) => item.id === candidateResultAnalysisRepair.id);
  assert.equal(resultAnalysisRepairReplacement.currentVersion.version, 2);
  assert.equal(resultAnalysisRepairReplacement.currentVersion.content.proposalCandidateId, stageExperimentProposal.body.candidate.id);
  assert.equal(resultAnalysisRepairReplacement.currentVersion.content.experimentResultId, stageExperimentResultId);
  assert.equal(resultAnalysisRepairReplacement.currentVersion.content.observedValue, 82);
  assert.equal(resultAnalysisRepairReplacement.currentVersion.content.observedOutcome.includes("Fabricated"), false);
  assert.equal(resultAnalysisRepairReplacement.currentVersion.content.sourceCandidateContentUsed, false);
  assert.equal(resultAnalysisRepairReplacement.currentVersion.content.authoritativeInputBinding.formalResultModified, false);
  const candidateResultAnalysisRepairGeneratorDecision = candidateResultAnalysisRepairGenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateResultAnalysisRepairActionId);
  assert.equal(candidateResultAnalysisRepairGeneratorDecision.selectedProfileId, "critical-result-analysis-generator");
  assert.equal(candidateResultAnalysisRepairGenerationRoute.body.candidateCriticalGenerationReturn.generatorRoutingDecisionId, candidateResultAnalysisRepairGeneratorDecision.id);
  const candidateResultAnalysisRepairFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateResultAnalysisRepairGenerationRoute.body.freshVerificationAction.findingId}/close`, {
    candidateVersionId: resultAnalysisRepairReplacement.currentVersion.id,
    reason: "Accept the formal-record-bound Result Analysis after fresh Verification.",
    idempotencyKey: "integration-candidate-result-analysis-repair-review",
    researcherConfirmed: true
  });
  assert.equal(candidateResultAnalysisRepairFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateResultAnalysisRepairFreshReviewRoute.body.candidate.openFindings.length, 0);
  const candidateResultAnalysisReplanRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/candidates`, {
    projectId: created.project.id,
    stepId: literatureStageRunPlanned.body.steps[0].id,
    artifactType: "result-analysis",
    content: { proposalCandidateId: stageExperimentProposal.body.candidate.id, experimentResultId: stageExperimentResultId, observedOutcome: "Overbroad interpretation", classification: "exceeds-expectation", hypothesisImpact: "strengthen", nextAction: "Change several variables." },
    sourceSpanIds: [],
    createdByAgentId: "result-analysis-agent-integration",
    idempotencyKey: "integration-candidate-result-analysis-replan-candidate"
  });
  const candidateResultAnalysisReplan = candidateResultAnalysisReplanRoute.body.candidate;
  const candidateResultAnalysisMajorVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateResultAnalysisReplan.id}/verify`, {
    candidateVersionId: candidateResultAnalysisReplan.currentVersion.id,
    classification: "major-revision",
    findings: [{ code: "ANALYSIS_SCOPE_REPLAN_REQUIRED", message: "Replan the overbroad interpretation against the exact formal Proposal and Result." }],
    reason: "The Result Analysis interpretation and next action require a complete replan.",
    idempotencyKey: "integration-candidate-result-analysis-replan-verify"
  });
  const candidateResultAnalysisReplanActionId = candidateResultAnalysisMajorVerifyRoute.body.action.id;
  const candidateResultAnalysisReplanPlanRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateResultAnalysisReplanActionId}/replan`, {
    candidateVersionId: candidateResultAnalysisReplan.currentVersion.id,
    expectedRunStateVersion: stageProposalApproved.body.run.stateVersion,
    reason: "Create an exact-state Result Analysis Replan without carrying forward scientific conclusions.",
    idempotencyKey: "integration-candidate-result-analysis-replan",
    researcherConfirmed: true
  });
  const candidateResultAnalysisReplanDecisionRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateResultAnalysisReplanActionId}/replan-decision`, {
    replanReturnId: candidateResultAnalysisReplanPlanRoute.body.candidateReplanReturn.id,
    decision: "approved",
    expectedPlanHash: candidateResultAnalysisReplanPlanRoute.body.candidateReplanReturn.planHash,
    expectedVerificationHash: candidateResultAnalysisReplanPlanRoute.body.candidateReplanReturn.verificationHash,
    reason: "Approve the bounded Replan; scientific content must still be reloaded from formal ledgers.",
    idempotencyKey: "integration-candidate-result-analysis-replan-decision",
    researcherConfirmed: true
  });
  const candidateResultAnalysisReplanGenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateResultAnalysisReplanActionId}/generate-replacement`, {
    candidateVersionId: candidateResultAnalysisReplan.currentVersion.id,
    expectedRunStateVersion: candidateResultAnalysisReplanDecisionRoute.body.run.stateVersion,
    replanReturnId: candidateResultAnalysisReplanDecisionRoute.body.candidateReplanReturn.id,
    replanDecisionId: candidateResultAnalysisReplanDecisionRoute.body.candidateReplanDecision.id,
    expectedReplanReturnHash: candidateResultAnalysisReplanDecisionRoute.body.candidateReplanReturn.returnHash,
    expectedReplanDecisionHash: candidateResultAnalysisReplanDecisionRoute.body.candidateReplanDecision.decisionHash,
    reason: "Generate the Analysis only from the approved Replan and authoritative scientific records.",
    idempotencyKey: "integration-candidate-result-analysis-replan-generation",
    researcherConfirmed: true
  });
  assert.equal(candidateResultAnalysisReplanGenerationRoute.statusCode, 201, JSON.stringify(candidateResultAnalysisReplanGenerationRoute.body));
  const resultAnalysisReplanReplacement = candidateResultAnalysisReplanGenerationRoute.body.candidates.find((item) => item.id === candidateResultAnalysisReplan.id);
  assert.equal(resultAnalysisReplanReplacement.currentVersion.version, 2);
  assert.equal(resultAnalysisReplanReplacement.currentVersion.content.proposalCandidateId, stageExperimentProposal.body.candidate.id);
  assert.equal(resultAnalysisReplanReplacement.currentVersion.content.experimentResultId, stageExperimentResultId);
  assert.equal(resultAnalysisReplanReplacement.currentVersion.content.observedValue, 82);
  assert.equal(resultAnalysisReplanReplacement.currentVersion.content.nextAction.includes("several variables"), false);
  assert.equal(resultAnalysisReplanReplacement.currentVersion.content.sourceCandidateContentUsed, false);
  const candidateResultAnalysisReplanGeneratorDecision = candidateResultAnalysisReplanGenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateResultAnalysisReplanActionId);
  assert.equal(candidateResultAnalysisReplanGeneratorDecision.selectedProfileId, "approved-replan-result-analysis-generator");
  assert.equal(candidateResultAnalysisReplanGenerationRoute.body.candidateReplanGenerationReturn.generatorRoutingDecisionId, candidateResultAnalysisReplanGeneratorDecision.id);
  const candidateResultAnalysisReplanFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateResultAnalysisReplanGenerationRoute.body.freshVerificationAction.findingId}/close`, {
    candidateVersionId: resultAnalysisReplanReplacement.currentVersion.id,
    reason: "Accept the replanned formal-record-bound Result Analysis after fresh Verification.",
    idempotencyKey: "integration-candidate-result-analysis-replan-review",
    researcherConfirmed: true
  });
  assert.equal(candidateResultAnalysisReplanFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateResultAnalysisReplanFreshReviewRoute.body.candidate.openFindings.length, 0);
  const candidateResultAnalysisRetrievalRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/candidates`, {
    projectId: created.project.id,
    stepId: literatureStageRunPlanned.body.steps[0].id,
    artifactType: "result-analysis",
    content: { proposalCandidateId: stageExperimentProposal.body.candidate.id, experimentResultId: stageExperimentResultId, observedOutcome: "Additional literature support required", classification: "inconclusive" },
    sourceSpanIds: [],
    createdByAgentId: "result-analysis-agent-integration",
    idempotencyKey: "integration-candidate-result-analysis-retrieval-candidate"
  });
  const candidateResultAnalysisRetrieval = candidateResultAnalysisRetrievalRoute.body.candidate;
  const candidateResultAnalysisRetrievalVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateResultAnalysisRetrieval.id}/verify`, {
    candidateVersionId: candidateResultAnalysisRetrieval.currentVersion.id,
    classification: "insufficient-evidence",
    findings: [{ code: "ANALYSIS_ADDITIONAL_SOURCE_SUPPORT_REQUIRED", message: "Acquire supporting literature without changing the formal Experiment Result or deterministic conclusion." }],
    reason: "The Result Analysis requires additional source context.",
    idempotencyKey: "integration-candidate-result-analysis-retrieval-verify"
  });
  const candidateResultAnalysisRetrievalActionId = candidateResultAnalysisRetrievalVerifyRoute.body.action.id;
  const candidateResultAnalysisBeforeRetrievalRoute = await callApiRoute(handleApiRequest, "GET", `/api/agent-runs/${literatureStageRunId}`);
  const candidateResultAnalysisRetrievalExecuteRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateResultAnalysisRetrievalActionId}/retrieve`, {
    candidateVersionId: candidateResultAnalysisRetrieval.currentVersion.id,
    expectedRunStateVersion: candidateResultAnalysisBeforeRetrievalRoute.body.run.stateVersion,
    query: "oxidative addition catalyst",
    maxResults: 2,
    modelAssist: false,
    reason: "Acquire bounded literature support without changing formal scientific records.",
    idempotencyKey: "integration-candidate-result-analysis-retrieval",
    researcherConfirmed: true
  });
  assert.equal(candidateResultAnalysisRetrievalExecuteRoute.statusCode, 200, JSON.stringify(candidateResultAnalysisRetrievalExecuteRoute.body));
  assert.ok(candidateResultAnalysisRetrievalExecuteRoute.body.candidateRetrievalReturn.sourceSpanIds.length > 0);
  const candidateResultAnalysisRetrievalApprovalRoute = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${candidateResultAnalysisRetrievalExecuteRoute.body.candidateRetrievalReturn.approvalId}/decision`, {
    decision: "approved",
    reason: "Approve these exact Source Spans as supporting context only.",
    researcherConfirmed: true
  });
  const candidateResultAnalysisRetrievalGenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateResultAnalysisRetrievalActionId}/regenerate`, {
    candidateVersionId: candidateResultAnalysisRetrieval.currentVersion.id,
    expectedRunStateVersion: candidateResultAnalysisRetrievalApprovalRoute.body.run.stateVersion,
    expectedRetrievalReturnHash: candidateResultAnalysisRetrievalExecuteRoute.body.candidateRetrievalReturn.returnHash,
    reason: "Regenerate from the authoritative formal chain and approved supporting Sources.",
    idempotencyKey: "integration-candidate-result-analysis-retrieval-generation",
    researcherConfirmed: true
  });
  assert.equal(candidateResultAnalysisRetrievalGenerationRoute.statusCode, 201, JSON.stringify(candidateResultAnalysisRetrievalGenerationRoute.body));
  const resultAnalysisRetrievalReplacement = candidateResultAnalysisRetrievalGenerationRoute.body.candidates.find((item) => item.id === candidateResultAnalysisRetrieval.id);
  assert.equal(resultAnalysisRetrievalReplacement.currentVersion.version, 2);
  assert.equal(resultAnalysisRetrievalReplacement.currentVersion.content.proposalCandidateId, stageExperimentProposal.body.candidate.id);
  assert.equal(resultAnalysisRetrievalReplacement.currentVersion.content.experimentResultId, stageExperimentResultId);
  assert.equal(resultAnalysisRetrievalReplacement.currentVersion.content.observedValue, 82);
  assert.equal(resultAnalysisRetrievalReplacement.currentVersion.content.classification, "matches-expectation");
  assert.deepEqual(resultAnalysisRetrievalReplacement.currentVersion.content.additionalSourceSpanIds, candidateResultAnalysisRetrievalExecuteRoute.body.candidateRetrievalReturn.sourceSpanIds);
  assert.equal(resultAnalysisRetrievalReplacement.currentVersion.content.retrievalSupport.formalResultModified, false);
  assert.equal(resultAnalysisRetrievalReplacement.currentVersion.content.retrievalSupport.proposalSubstituted, false);
  assert.equal(resultAnalysisRetrievalReplacement.currentVersion.content.retrievalSupport.scientificConclusionIntroducedByRetrieval, false);
  const candidateResultAnalysisRetrievalGeneratorDecision = candidateResultAnalysisRetrievalGenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateResultAnalysisRetrievalActionId);
  assert.equal(candidateResultAnalysisRetrievalGeneratorDecision.selectedProfileId, "source-supported-result-analysis-regenerator");
  assert.equal(candidateResultAnalysisRetrievalGenerationRoute.body.candidateRegenerationReturn.generatorRoutingDecisionId, candidateResultAnalysisRetrievalGeneratorDecision.id);
  const candidateResultAnalysisRetrievalFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateResultAnalysisRetrievalGenerationRoute.body.freshVerificationAction.findingId}/close`, {
    candidateVersionId: resultAnalysisRetrievalReplacement.currentVersion.id,
    reason: "Accept the source-supported formal-record-bound Result Analysis after fresh Verification.",
    idempotencyKey: "integration-candidate-result-analysis-retrieval-review",
    researcherConfirmed: true
  });
  assert.equal(candidateResultAnalysisRetrievalFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateResultAnalysisRetrievalFreshReviewRoute.body.candidate.openFindings.length, 0);
  const analysisInputsRoute = await callApiRoute(handleApiRequest, "GET", `/api/agent-runs/${literatureStageRunId}/scientific-loop-inputs`);
  assert.equal(analysisInputsRoute.statusCode, 200);
  assert.equal(analysisInputsRoute.body.currentStage.stageIndex, 5);
  assert.equal(analysisInputsRoute.body.approvedProposals[0].candidateId, stageExperimentProposal.body.candidate.id);
  assert.equal(analysisInputsRoute.body.experimentResults[0].id, stageExperimentResultId);
  const automaticStageAnalysisRun = await agentRepository.getAgentRun(literatureStageRunId);
  const automaticStageAnalysisApproval = automaticStageAnalysisRun.scientificCandidateApprovals.find((approval) => approval.candidateId === automaticStageResultAnalysis.id && approval.status === "pending");
  const stageResultAnalysis = { statusCode: 201, body: { candidate: automaticStageResultAnalysis, approval: automaticStageAnalysisApproval } };
  assert.ok(stageResultAnalysis.body.approval);
  assert.equal(stageResultAnalysis.body.candidate.currentVersion.content.classification, "matches-expectation");
  const stageAnalysisRun = await callApiRoute(handleApiRequest, "GET", `/api/agent-runs/${literatureStageRunId}`);
  assert.equal(stageAnalysisRun.body.workflowStages[5].status, "waiting-approval");
  const stageAnalysisApproved = await callApiRoute(handleApiRequest, "POST", `/api/scientific-candidate-approvals/${stageResultAnalysis.body.approval.id}/decision`, {
    decision: "approved",
    reason: "The Analysis is bound to the approved Proposal and researcher-confirmed formal result.",
    researcherConfirmed: true
  });
  assert.equal(stageAnalysisApproved.statusCode, 200, JSON.stringify(stageAnalysisApproved.body));
  assert.equal(stageAnalysisApproved.body.workflowStages[5].status, "completed");
  const candidateHypothesisRetrievalRunCreated = await callApiRoute(handleApiRequest, "POST", `/api/projects/${created.project.id}/agent-runs`, {
    ...agentRunInput,
    runInstruction: "Create approved Evidence, then add non-causal Retrieval support to one Hypothesis Candidate.",
    idempotencyKey: "integration-candidate-hypothesis-retrieval-run"
  });
  const candidateHypothesisRetrievalRunId = candidateHypothesisRetrievalRunCreated.body.run.id;
  const candidateHypothesisRetrievalRunPlanned = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateHypothesisRetrievalRunId}/plan`);
  const candidateHypothesisRetrievalPlanApproval = candidateHypothesisRetrievalRunPlanned.body.approvals.find((approval) => approval.approvalType === "run-plan");
  const candidateHypothesisRetrievalPlanApproved = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${candidateHypothesisRetrievalPlanApproval.id}/decision`, { decision: "approved", reason: "Approve the Hypothesis Retrieval support Run.", researcherConfirmed: true });
  const hypothesisSupportStore = new agentRepository.PostgresAgentSessionStore();
  const hypothesisSupportStepId = "STEP-HYPOTHESIS-SUPPORT-INTEGRATION";
  const hypothesisSupportStarted = await hypothesisSupportStore.startDeterministicExecution(candidateHypothesisRetrievalRunId, candidateHypothesisRetrievalPlanApproved.body.run.stateVersion, {
    stepId: hypothesisSupportStepId,
    workflowStageIndex: 1,
    workerRole: "retrieval-worker",
    objective: "Return one exact Source Span for the approved Evidence prerequisite.",
    inputRefs: [`${researchBriefApprovedRoute.body.brief.id}:v2`],
    allowedTools: ["search-literature-v1", "get-source-span-v1"],
    allowedSkills: ["literature-retrieval-skill-v1"],
    allowedWorkerCapabilities: [],
    allowedSources: ["program-library"],
    informationCutoff: researchBriefApprovedRoute.body.brief.informationCutoff,
    budget: { maxToolCalls: 2, maxTokens: 1000, maxDurationSeconds: 60 },
    outputSchema: "retrieval-return-v1",
    sideEffectLevel: "draft-only",
    toolId: "search-literature-v1",
    idempotencyKey: "hypothesis-support-stage-start"
  });
  const hypothesisSupportFindingArtifactId = "ART-HYPOTHESIS-SUPPORT-INTEGRATION";
  const hypothesisSupportFindingApprovalId = "APR-HYPOTHESIS-SUPPORT-INTEGRATION";
  await hypothesisSupportStore.completeDeterministicExecution(candidateHypothesisRetrievalRunId, hypothesisSupportStarted.stateVersion, {
    stepId: hypothesisSupportStepId,
    workflowStageIndex: 1,
    artifactId: hypothesisSupportFindingArtifactId,
    approvalRequestId: hypothesisSupportFindingApprovalId,
    workerRole: "retrieval-worker",
    artifactType: "finding",
    toolId: "search-literature-v1",
    contextManifestId: null,
    verificationReport: { verifierRole: "verifier-auditor", reportVersion: "hypothesis-support-stage-v1", classification: "correct", status: "passed", findings: [], requirementCoverage: [], sourceCoverage: [{ sourceSpanId: `${literatureDocument.id}:p1`, status: "covered" }], safetyFindings: [], recommendedRoute: "researcher-review", confidence: 1 },
    artifactContent: {
      findingType: "literature-retrieval",
      query: "hypothesis support source",
      results: [{ documentId: literatureDocument.id, pageNumber: 1, quote: exactEvidenceQuote }],
      sourceSpans: [{ sourceSpanId: `${literatureDocument.id}:p1` }],
      citationReports: [{ classification: "correct", sourceSpanId: `${literatureDocument.id}:p1`, pageNumber: 1, status: "reported", quote: exactEvidenceQuote }],
      structuredExtractions: [{ sourceSpanId: `${literatureDocument.id}:p1`, documentId: literatureDocument.id, documentTitle: literatureDocument.title, pageNumber: 1, substrates: [], products: [], conditions: { catalysts: ["Palladium"] }, unknowns: ["substrate-smiles", "product-smiles"] }],
      retrieval: { externalNetworkUsed: false, modelExecutionStarted: false }
    }
  });
  await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${hypothesisSupportFindingApprovalId}/decision`, { decision: "approved", reason: "Approve exact Evidence prerequisite Source.", researcherConfirmed: true });
  const hypothesisSupportEvidenceRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateHypothesisRetrievalRunId}/evidence-draft`);
  const hypothesisSupportEvidenceArtifact = hypothesisSupportEvidenceRoute.body.artifacts.find((artifact) => artifact.artifactType === "evidence-draft");
  const hypothesisSupportEvidenceApproval = hypothesisSupportEvidenceRoute.body.approvals.find((approval) => approval.artifactId === hypothesisSupportEvidenceArtifact.id);
  const hypothesisSupportEvidenceApproved = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${hypothesisSupportEvidenceApproval.id}/decision`, { decision: "approved", reason: "Approve the citation-linked Evidence prerequisite.", researcherConfirmed: true });
  const hypothesisSupportDraftsRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateHypothesisRetrievalRunId}/research-drafts`);
  const hypothesisSupportStructuredArtifact = hypothesisSupportDraftsRoute.body.artifacts.find((artifact) => artifact.artifactType === "structured-extraction");
  const hypothesisSupportHypothesisArtifact = hypothesisSupportDraftsRoute.body.artifacts.find((artifact) => artifact.artifactType === "hypothesis-draft");
  const hypothesisSupportStructuredApproval = hypothesisSupportDraftsRoute.body.approvals.find((approval) => approval.artifactId === hypothesisSupportStructuredArtifact.id);
  const hypothesisSupportHypothesisApproval = hypothesisSupportDraftsRoute.body.approvals.find((approval) => approval.artifactId === hypothesisSupportHypothesisArtifact.id);
  await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${hypothesisSupportStructuredApproval.id}/decision`, { decision: "approved", reason: "Approve the citation-linked Structured prerequisite.", researcherConfirmed: true });
  const hypothesisSupportDraftsApproved = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${hypothesisSupportHypothesisApproval.id}/decision`, { decision: "approved", reason: "Approve the causal-uncertain Hypothesis prerequisite.", researcherConfirmed: true });
  assert.equal(hypothesisSupportDraftsApproved.body.run.status, "waiting-for-researcher");
  assert.ok(hypothesisSupportDraftsApproved.body.approvals.every((approval) => approval.status !== "pending"));
  const candidateHypothesisRetrievalRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${candidateHypothesisRetrievalRunId}/candidates`, {
    projectId: created.project.id,
    stepId: candidateHypothesisRetrievalRunPlanned.body.steps[0].id,
    artifactType: "hypothesis-draft",
    content: { evidenceDraftArtifactId: hypothesisSupportEvidenceArtifact.id, statement: "The approved Evidence suggests a tentative catalyst signal.", confidence: 0.3, sourceSpanIds: hypothesisSupportEvidenceArtifact.sourceSpanIds },
    sourceSpanIds: hypothesisSupportEvidenceArtifact.sourceSpanIds,
    createdByAgentId: "hypothesis-generator-integration",
    idempotencyKey: "integration-candidate-hypothesis-retrieval-candidate"
  });
  const candidateHypothesisRetrieval = candidateHypothesisRetrievalRoute.body.candidate;
  const candidateHypothesisRetrievalVerifyRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidates/${candidateHypothesisRetrieval.id}/verify`, {
    candidateVersionId: candidateHypothesisRetrieval.currentVersion.id,
    classification: "insufficient-evidence",
    findings: [{ code: "HYPOTHESIS_ADDITIONAL_SUPPORT_REQUIRED", message: "Acquire an additional approved Source Return without promoting it to a causal variable." }],
    reason: "The Hypothesis requires additional source support.",
    idempotencyKey: "integration-candidate-hypothesis-retrieval-verify"
  });
  const candidateHypothesisRetrievalActionId = candidateHypothesisRetrievalVerifyRoute.body.action.id;
  const candidateHypothesisRetrievalExecuteRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateHypothesisRetrievalActionId}/retrieve`, {
    candidateVersionId: candidateHypothesisRetrieval.currentVersion.id,
    expectedRunStateVersion: hypothesisSupportDraftsApproved.body.run.stateVersion,
    query: "oxidative addition catalyst",
    maxResults: 2,
    modelAssist: false,
    reason: "Acquire additional support through the governed local Retrieval Worker.",
    idempotencyKey: "integration-candidate-hypothesis-retrieval",
    researcherConfirmed: true
  });
  assert.equal(candidateHypothesisRetrievalExecuteRoute.statusCode, 200, JSON.stringify(candidateHypothesisRetrievalExecuteRoute.body));
  assert.ok(candidateHypothesisRetrievalExecuteRoute.body.candidateRetrievalReturn, JSON.stringify(candidateHypothesisRetrievalExecuteRoute.body));
  assert.ok(candidateHypothesisRetrievalExecuteRoute.body.candidateRetrievalReturn.sourceSpanIds.length > 0);
  const candidateHypothesisRetrievalApprovalRoute = await callApiRoute(handleApiRequest, "POST", `/api/approval-requests/${candidateHypothesisRetrievalExecuteRoute.body.candidateRetrievalReturn.approvalId}/decision`, {
    decision: "approved",
    reason: "Approve the exact Retrieval Return only as non-causal Hypothesis support.",
    researcherConfirmed: true
  });
  const candidateHypothesisRetrievalGenerationRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-actions/${candidateHypothesisRetrievalActionId}/regenerate`, {
    candidateVersionId: candidateHypothesisRetrieval.currentVersion.id,
    expectedRunStateVersion: candidateHypothesisRetrievalApprovalRoute.body.run.stateVersion,
    expectedRetrievalReturnHash: candidateHypothesisRetrievalExecuteRoute.body.candidateRetrievalReturn.returnHash,
    reason: "Regenerate the Hypothesis with approved source support and no causal promotion.",
    idempotencyKey: "integration-candidate-hypothesis-retrieval-generation",
    researcherConfirmed: true
  });
  assert.equal(candidateHypothesisRetrievalGenerationRoute.statusCode, 201, JSON.stringify(candidateHypothesisRetrievalGenerationRoute.body));
  const hypothesisRetrievalReplacement = candidateHypothesisRetrievalGenerationRoute.body.candidates.find((item) => item.id === candidateHypothesisRetrieval.id);
  assert.equal(hypothesisRetrievalReplacement.currentVersion.version, 2);
  assert.equal(hypothesisRetrievalReplacement.currentVersion.content.causalStatus, "not-established");
  assert.equal(hypothesisRetrievalReplacement.currentVersion.content.retrievalSupport.causalVariableIntroduced, false);
  assert.ok(hypothesisRetrievalReplacement.currentVersion.content.limitations.includes("retrieval-support-not-causal-proof"));
  assert.equal(candidateHypothesisRetrievalGenerationRoute.body.candidateRegenerationReturn.artifactType, "hypothesis-draft");
  const candidateHypothesisRetrievalGeneratorDecision = candidateHypothesisRetrievalGenerationRoute.body.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateHypothesisRetrievalActionId);
  assert.equal(candidateHypothesisRetrievalGeneratorDecision.selectedProfileId, "source-supported-hypothesis-draft-regenerator");
  assert.equal(candidateHypothesisRetrievalGenerationRoute.body.candidateRegenerationReturn.generatorRoutingDecisionId, candidateHypothesisRetrievalGeneratorDecision.id);
  const candidateHypothesisRetrievalFreshReviewRoute = await callApiRoute(handleApiRequest, "POST", `/api/candidate-findings/${candidateHypothesisRetrievalGenerationRoute.body.freshVerificationAction.findingId}/close`, {
    candidateVersionId: hypothesisRetrievalReplacement.currentVersion.id,
    reason: "Accept the source-supported, causal-uncertain Hypothesis after fresh Verification.",
    idempotencyKey: "integration-candidate-hypothesis-retrieval-review",
    researcherConfirmed: true
  });
  assert.equal(candidateHypothesisRetrievalFreshReviewRoute.body.action.status, "completed");
  assert.equal(candidateHypothesisRetrievalFreshReviewRoute.body.candidate.openFindings.length, 0);
  const stageCompletion = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/completion`, {
    resourceState: { activeCapabilities: 0, activeSkills: 0, activeSandboxes: 0, activeTokens: 0, activeBranches: 0, avoidableInterventionCount: 0 },
    outcomeRecordHash: `sha256:${"a".repeat(64)}`,
    reason: "Assess Completion after all six Workflow Stages close.",
    idempotencyKey: "integration-stage-completion-001"
  });
  assert.equal(stageCompletion.statusCode, 200);
  assert.equal(stageCompletion.body.completion.reasons.includes("WORKFLOW_STAGES_INCOMPLETE"), false);
  assert.equal(stageCompletion.body.completion.reasons.includes("APPROVALS_PENDING"), false);
  assert.ok(stageAnalysisApproved.body.requirements.filter((requirement) => requirement.requirementType === "workflow").every((requirement) => requirement.status === "verified"));
  const requirementArtifactEvidenceIds = stageAnalysisApproved.body.artifacts.filter((artifact) => artifact.status === "approved").map((artifact) => artifact.id);
  const requirementCandidateEvidenceIds = stageAnalysisApproved.body.scientificCandidateApprovals.filter((approval) => approval.status === "approved").map((approval) => approval.candidateVersionId);
  let requirementReviewState = stageAnalysisApproved.body;
  for (const requirement of requirementReviewState.requirements.filter((item) => item.status !== "verified")) {
    const requirementDecision = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/requirements/${requirement.id}/decision`, {
      expectedCurrentStatus: requirement.status,
      status: "verified",
      reason: "Researcher reviewed the approved Artifact and Candidate evidence against this Requirement.",
      evidenceArtifactIds: requirementArtifactEvidenceIds,
      evidenceCandidateVersionIds: requirementCandidateEvidenceIds,
      researcherConfirmed: true
    });
    assert.equal(requirementDecision.statusCode, 200, JSON.stringify(requirementDecision.body));
    requirementReviewState = { ...requirementReviewState, requirements: requirementDecision.body.requirements };
  }
  assert.ok(requirementReviewState.requirements.every((requirement) => requirement.status === "verified"));
  await agentSecurityRepository.registerSandbox({
    sandboxId: "SBX-COMPLETION-INVENTORY-INTEGRATION",
    runId: literatureStageRunId,
    projectId: created.project.id,
    agentId: "completion-inventory-auditor",
    roleId: "verifier-auditor",
    providerType: "local-filesystem",
    rootRef: `${literatureStageRunId}/completion-inventory-auditor`,
    resourcePolicy: { filesystem: "bounded-test", network: "deny", hostAccess: false }
  });
  const forgedZeroResourceCompletion = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/completion`, {
    resourceState: { activeCapabilities: 0, activeSkills: 0, activeSandboxes: 0, activeTokens: 0, activeBranches: 0, activeRecoveryJobs: 0 },
    outcomeRecordHash: stageResultAnalysis.body.candidate.currentVersion.contentHash,
    reason: "Client-provided zeros must not hide the provisioned Sandbox.",
    idempotencyKey: "integration-stage-forged-zero-resources",
    researcherConfirmed: true
  });
  assert.equal(forgedZeroResourceCompletion.statusCode, 200);
  assert.equal(forgedZeroResourceCompletion.body.completion.eligible, false);
  assert.ok(forgedZeroResourceCompletion.body.completion.reasons.includes("RUNTIME_RESOURCES_ACTIVE"));
  await agentSecurityRepository.destroySandboxRecord("SBX-COMPLETION-INVENTORY-INTEGRATION", "completion-inventory-test-finished");
  const stageFinalCompletion = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/completion`, {
    resourceState: { activeCapabilities: 0, activeSkills: 0, activeSandboxes: 0, activeTokens: 0, activeBranches: 0, avoidableInterventionCount: 0 },
    outcomeRecordHash: stageResultAnalysis.body.candidate.currentVersion.contentHash,
    reason: "Researcher confirms all Stage, Requirement, approval, resource and Outcome gates.",
    idempotencyKey: "integration-stage-final-completion-001",
    researcherConfirmed: true
  });
  assert.equal(stageFinalCompletion.statusCode, 200, JSON.stringify(stageFinalCompletion.body));
  assert.equal(stageFinalCompletion.body.completion.eligible, true);
  const replayedStageFinalCompletion = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/agent-runs/${literatureStageRunId}/completion`,
    {
      resourceState: {
        activeCapabilities: 0,
        activeSkills: 0,
        activeSandboxes: 0,
        activeTokens: 0,
        activeBranches: 0,
        avoidableInterventionCount: 0
      },
      outcomeRecordHash: stageResultAnalysis.body.candidate.currentVersion.contentHash,
      reason: "Researcher confirms all Stage, Requirement, approval, resource and Outcome gates.",
      idempotencyKey: "integration-stage-final-completion-001",
      researcherConfirmed: true
    }
  );
  assert.equal(replayedStageFinalCompletion.statusCode, 200);
  assert.equal(replayedStageFinalCompletion.body.created, false);
  assert.equal(replayedStageFinalCompletion.body.replayed, true);
  assert.equal(
    replayedStageFinalCompletion.body.completion.id,
    stageFinalCompletion.body.completion.id
  );
  assert.equal(
    replayedStageFinalCompletion.body.episode.id,
    stageFinalCompletion.body.episode.id
  );
  const episodeExportRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/episode-packages/${stageFinalCompletion.body.episode.id}/exports`,
    {
      reason: "Materialize the exact completed Scientific Loop Episode for offline replay.",
      idempotencyKey: "integration-stage-episode-export-001",
      researcherConfirmed: true
    }
  );
  assert.equal(episodeExportRoute.statusCode, 201, JSON.stringify(episodeExportRoute.body));
  assert.equal(episodeExportRoute.body.created, true);
  assert.equal(episodeExportRoute.body.exportRecord.fileCount, 13);
  assert.equal(Object.hasOwn(episodeExportRoute.body.exportRecord, "storageRef"), false);
  assert.equal(Object.hasOwn(episodeExportRoute.body.exportRecord, "idempotencyKey"), false);
  const episodeExportReplayRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/episode-packages/${stageFinalCompletion.body.episode.id}/exports`,
    {
      reason: "Materialize the exact completed Scientific Loop Episode for offline replay.",
      idempotencyKey: "integration-stage-episode-export-001",
      researcherConfirmed: true
    }
  );
  assert.equal(episodeExportReplayRoute.statusCode, 201);
  assert.equal(episodeExportReplayRoute.body.created, false);
  assert.equal(
    episodeExportReplayRoute.body.exportRecord.id,
    episodeExportRoute.body.exportRecord.id
  );
  const episodeExportListRoute = await callApiRoute(
    handleApiRequest,
    "GET",
    `/api/episode-packages/${stageFinalCompletion.body.episode.id}/exports`
  );
  assert.equal(episodeExportListRoute.statusCode, 200);
  assert.equal(episodeExportListRoute.body.exports.length, 1);
  const episodeManifestDownload = await callRawApiRoute(
    handleApiRequest,
    "GET",
    `/api/episode-exports/${episodeExportRoute.body.exportRecord.id}/files/episode-export-manifest.json`
  );
  assert.equal(episodeManifestDownload.statusCode, 200);
  assert.match(episodeManifestDownload.headers["Content-Disposition"], /attachment/);
  const downloadedEpisodeManifest = JSON.parse(episodeManifestDownload.body.toString("utf8"));
  assert.equal(downloadedEpisodeManifest.files.length, 13);
  assert.equal(downloadedEpisodeManifest.bundleHash, episodeExportRoute.body.exportRecord.bundleHash);
  const taskBriefDownload = await callRawApiRoute(
    handleApiRequest,
    "GET",
    `/api/episode-exports/${episodeExportRoute.body.exportRecord.id}/files/task-and-brief.json`
  );
  assert.equal(taskBriefDownload.statusCode, 200);
  assert.equal(JSON.parse(taskBriefDownload.body.toString("utf8")).runId, literatureStageRunId);
  await assert.rejects(
    database.query(
      "UPDATE agent_episode_file_exports SET reason = 'changed' WHERE id = $1",
      [episodeExportRoute.body.exportRecord.id]
    ),
    /append-only/
  );
  await assert.rejects(
    database.query(
      "DELETE FROM agent_episode_file_exports WHERE id = $1",
      [episodeExportRoute.body.exportRecord.id]
    ),
    /append-only/
  );
  const completedStageRun = await callApiRoute(handleApiRequest, "GET", `/api/agent-runs/${literatureStageRunId}`);
  assert.equal(completedStageRun.body.run.status, "completed");
  assert.equal(completedStageRun.body.run.outcome, "autonomous_verified_success");
  const completedScientificInputs = await callApiRoute(handleApiRequest, "GET", `/api/agent-runs/${literatureStageRunId}/scientific-loop-inputs`);
  assert.equal(completedScientificInputs.statusCode, 200);
  assert.equal(completedScientificInputs.body.currentStage, null);
  assert.equal(completedScientificInputs.body.approvedAnalyses.length, 1);
  const approvedAnalysisInput = completedScientificInputs.body.approvedAnalyses[0];
  const nextScientificRunRoute = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/analyses/${approvedAnalysisInput.candidateId}/next-run`, {
    researcherInstruction: `${approvedAnalysisInput.nextAction} Use the approved Analysis and formal Result as predecessor context.`,
    reason: "Researcher confirms a separate follow-up Run without reopening the completed source Run.",
    idempotencyKey: "integration-scientific-next-run-001",
    researcherConfirmed: true
  });
  assert.equal(nextScientificRunRoute.statusCode, 201, JSON.stringify(nextScientificRunRoute.body));
  assert.equal(nextScientificRunRoute.body.created, true);
  const nextScientificRunId = nextScientificRunRoute.body.targetRun.run.id;
  assert.equal(nextScientificRunRoute.body.targetRun.run.status, "created");
  assert.equal(nextScientificRunRoute.body.targetRun.workflowStages[0].status, "ready");
  assert.equal(nextScientificRunRoute.body.targetRun.run.proposedState.predecessorRunId, literatureStageRunId);
  const sourceAfterHandoff = await callApiRoute(handleApiRequest, "GET", `/api/agent-runs/${literatureStageRunId}`);
  assert.equal(sourceAfterHandoff.body.run.status, "completed");
  assert.equal(sourceAfterHandoff.body.scientificRunHandoffs[0].targetRunId, nextScientificRunId);
  const replayedNextScientificRun = await callApiRoute(handleApiRequest, "POST", `/api/agent-runs/${literatureStageRunId}/analyses/${approvedAnalysisInput.candidateId}/next-run`, {
    researcherInstruction: `${approvedAnalysisInput.nextAction} Use the approved Analysis and formal Result as predecessor context.`,
    reason: "Researcher confirms a separate follow-up Run without reopening the completed source Run.",
    idempotencyKey: "integration-scientific-next-run-replay",
    researcherConfirmed: true
  });
  assert.equal(replayedNextScientificRun.statusCode, 201);
  assert.equal(replayedNextScientificRun.body.created, false);
  assert.equal(replayedNextScientificRun.body.targetRun.run.id, nextScientificRunId);
  await assert.rejects(
    database.query("UPDATE agent_requirement_review_events SET reason = 'changed' WHERE run_id = $1", [literatureStageRunId]),
    /append-only/
  );
  const connectionRouteProject = await repository.createProject({
    programId: created.project.programId,
    name: "Connections route verification",
    objective: "Verify V2 Connections HTTP routes preserve provenance.",
    constraints: ["Use isolated test records"],
    successCriteria: ["Create, end, and return routes succeed"],
    budgetNotes: "Test database only",
    safetyConstraints: ["No wet-lab execution"],
    stopConditions: ["Connections routes are verified"]
  });
  const connectionCreatedRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${connectionRouteProject.project.id}/connections`,
    {
      relatedProjectId: routeProject.project.id,
      relationshipType: "parallel",
      inheritedRecords: [],
      inheritanceRationale: ""
    }
  );
  assert.equal(connectionCreatedRoute.statusCode, 201);
  assert.equal(connectionCreatedRoute.body.metrics.activeRelations, 1);
  assert.equal(connectionCreatedRoute.body.relations[0].relationshipType, "parallel");
  const connectionReadRoute = await callApiRoute(
    handleApiRequest,
    "GET",
    `/api/projects/${connectionRouteProject.project.id}/connections`
  );
  assert.equal(connectionReadRoute.statusCode, 200);
  assert.equal(connectionReadRoute.body.relations.length, 1);
  const connectionEndedRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${connectionRouteProject.project.id}/connections/${connectionCreatedRoute.body.relations[0].id}/end`,
    { reason: "The V2 route verification is complete." }
  );
  assert.equal(connectionEndedRoute.statusCode, 200);
  assert.equal(connectionEndedRoute.body.metrics.activeRelations, 0);
  assert.equal(connectionEndedRoute.body.relations[0].endReason, "The V2 route verification is complete.");
  const connectionResultState = await repository.appendEvidence(
    connectionRouteProject.project.id,
    {
      type: "success",
      title: "Connections route observed result",
      summary: "An observed test result is available for Program return.",
      sourceType: "experiment",
      sourceTitle: "Connections integration test",
      sourceLocator: "test:connections-route",
      evidenceBasis: "observed",
      provenance: { test: true },
      confidence: 0.9,
      observedAt: "2026-08-25T01:00:00.000Z",
      availableToSystemAt: "2026-08-25T01:01:00.000Z"
    }
  );
  const connectionResultEvidence = connectionResultState.evidence.find(
    (item) => item.title === "Connections route observed result"
  );
  const knowledgeReturnRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${connectionRouteProject.project.id}/knowledge-returns`,
    {
      evidenceId: connectionResultEvidence.id,
      targetType: "program",
      targetId: null,
      action: "none",
      title: "Connections route result returned",
      summary: "The researcher-approved route result was returned without a status change.",
      researcherConfirmed: true
    }
  );
  assert.equal(knowledgeReturnRoute.statusCode, 201);
  assert.equal(knowledgeReturnRoute.body.knowledgeReturns.length, 1);
  assert.equal(knowledgeReturnRoute.body.knowledgeReturns[0].evidenceId, connectionResultEvidence.id);
  const feedbackProject = await repository.createProject({
    programId: created.project.programId,
    name: "Experiment feedback verification",
    objective: "Verify one approved experiment creates one atomic research result.",
    constraints: ["One confirmed result per approved experiment"],
    successCriteria: ["Evidence and Reaction share one immutable result receipt"],
    budgetNotes: "Test database only",
    safetyConstraints: ["Researcher confirmation before result submission"],
    stopConditions: ["The feedback receipt survives restart"]
  });
  const feedbackSourceState = await repository.appendEvidence(feedbackProject.project.id, {
    ...evidenceInput,
    title: "Feedback-loop source Evidence",
    summary: "This source grounds the two competing explanations used by the feedback test.",
    sourceLocator: "feedback:test"
  });
  const feedbackSourceEvidence = feedbackSourceState.evidence[0];
  const feedbackFirstHypothesis = await repository.createHypothesis(
    feedbackProject.project.id,
    {
      title: "Activation controls the approved comparison",
      statement: "The selected activation condition should increase conversion.",
      status: "active",
      confidence: 0.55,
      changeReason: "Initial feedback-loop explanation."
    }
  );
  await repository.linkHypothesisEvidence(
    feedbackProject.project.id,
    feedbackFirstHypothesis.hypotheses[0].id,
    {
      evidenceId: feedbackSourceEvidence.id,
      relationship: "supporting",
      rationale: "The source motivates this direction."
    }
  );
  await repository.createHypothesis(feedbackProject.project.id, {
    title: "Steric access controls the approved comparison",
    statement: "Steric access should dominate independently of activation.",
    status: "active",
    confidence: 0.5,
    changeReason: "Competing feedback-loop explanation."
  });
  const feedbackCandidates = await service.generateExperimentCandidates(
    feedbackProject.project.id
  );
  const feedbackCandidate = feedbackCandidates.candidates[0];
  const feedbackApproved = await service.approveExperimentCandidate(
    feedbackProject.project.id,
    feedbackCandidate.id
  );
  const feedbackExperiment = feedbackApproved.experiments[0];
  const feedbackPayload = {
    submissionKey: "integration-feedback-submit-1",
    hypothesisOutcome: "supported",
    summary: "The approved comparison produced the expected target signal without an unrecorded condition change.",
    evidenceConfidence: 0.87,
    researcherConfirmed: true,
    reaction: {
      title: "Approved ethanol oxidation feedback",
      outcome: "success",
      yieldPercent: 74,
      selectivityPercent: 90,
      temperatureC: 70,
      durationHours: 4,
      observedAt: "2026-08-22T01:00:00.000Z",
      availableToSystemAt: "2026-08-22T02:00:00.000Z",
      components: [
        { role: "reactant", name: "Ethanol", smiles: "CCO", equivalents: 1 },
        { role: "product", name: "Acetaldehyde", smiles: "CC=O" },
        { role: "catalyst", name: "Catalyst C", equivalents: 0.05 }
      ]
    }
  };
  const feedbackRecorded = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/experiments/${feedbackExperiment.id}/result?projectId=${feedbackProject.project.id}`,
    feedbackPayload
  );
  assert.equal(feedbackRecorded.statusCode, 200);
  assert.equal(feedbackRecorded.body.experimentResults.length, 1);
  assert.equal(feedbackRecorded.body.reactions.length, 1);
  const feedbackReceipt = feedbackRecorded.body.experimentResults[0];
  const feedbackEvidence = feedbackRecorded.body.evidence.find(
    (item) => item.id === feedbackReceipt.evidenceId
  );
  const feedbackReaction = feedbackRecorded.body.reactions.find(
    (item) => item.id === feedbackReceipt.reactionId
  );
  assert.equal(feedbackReceipt.experimentId, feedbackExperiment.id);
  assert.equal(feedbackReceipt.hypothesisOutcome, "supported");
  assert.equal(feedbackReceipt.reactionOutcome, "success");
  assert.equal(feedbackReceipt.modelRunId, null);
  assert.equal(feedbackReceipt.modelingDatasetSnapshotId, null);
  assert.equal(feedbackReaction.sourceEvidenceId, feedbackEvidence.id);
  assert.equal(feedbackReaction.encodingStatus, "validated");
  assert.equal(feedbackEvidence.provenance.reactionId, feedbackReaction.id);
  assert.ok(feedbackRecorded.body.events.some(
    (event) => event.type === "experiment-feedback-recorded"
  ));
  assert.equal(
    (await repository.listModelingDatasetSnapshots(feedbackProject.project.id)).length,
    0
  );
  assert.equal((await repository.listBaselineModelRuns(feedbackProject.project.id)).length, 0);

  const feedbackRetry = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/experiments/${feedbackExperiment.id}/result?projectId=${feedbackProject.project.id}`,
    feedbackPayload
  );
  assert.equal(feedbackRetry.statusCode, 200);
  assert.equal(feedbackRetry.body.experimentResults.length, 1);
  assert.equal(feedbackRetry.body.reactions.length, 1);
  const feedbackConflict = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/experiments/${feedbackExperiment.id}/result?projectId=${feedbackProject.project.id}`,
    { ...feedbackPayload, submissionKey: "integration-feedback-submit-2" }
  );
  assert.equal(feedbackConflict.statusCode, 409);
  const blockedBaselineRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${created.project.id}/baseline-model-runs`,
    {
      name: "Blocked baseline",
      snapshotId: modelingSnapshot.id,
      algorithm: "ridge-regression",
      regularization: 1,
      randomSeed: 42,
      confirmed: true
    }
  );
  assert.equal(blockedBaselineRoute.statusCode, 409);
  assert.equal(blockedBaselineRoute.body.details.ready, false);
  const baselineReadinessRoute = await callApiRoute(
    handleApiRequest,
    "GET",
    `/api/projects/${baselineProject.project.id}/modeling-datasets/${baselineSnapshot.id}/baseline-readiness`
  );
  assert.equal(baselineReadinessRoute.statusCode, 200);
  assert.equal(baselineReadinessRoute.body.readiness.ready, true);
  const baselineCreatedRoute = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${baselineProject.project.id}/baseline-model-runs`,
    {
      name: "Route yield ridge baseline",
      snapshotId: baselineSnapshot.id,
      algorithm: "ridge-regression",
      regularization: 1,
      randomSeed: 77,
      confirmed: true
    }
  );
  assert.equal(baselineCreatedRoute.statusCode, 201);
  assert.equal(baselineCreatedRoute.body.run.randomSeed, 77);
  const baselineCollectionRoute = await callApiRoute(
    handleApiRequest,
    "GET",
    `/api/projects/${baselineProject.project.id}/baseline-model-runs`
  );
  assert.equal(baselineCollectionRoute.statusCode, 200);
  assert.equal(baselineCollectionRoute.body.runs.length, 2);
  const baselineDetailRoute = await callApiRoute(
    handleApiRequest,
    "GET",
    `/api/projects/${baselineProject.project.id}/baseline-model-runs/${baselineCreatedRoute.body.run.id}`
  );
  assert.equal(baselineDetailRoute.statusCode, 200);
  assert.equal(baselineDetailRoute.body.run.artifact.type, "linear-model");
  assert.equal(baselineDetailRoute.body.run.predictions.length, 12);
  const routeEditableClaimLandscape = await service.addResearchLandscapeClaim(
    created.project.programId,
    {
      claimType: "constraint",
      title: "Route-editable Claim",
      statement: "The route test starts with this constraint statement.",
      evidenceLinks: [{
        evidenceId: sharingEvidenceState.evidence[0].id,
        relationship: "supporting",
        rationale: "The shared Evidence supports the route test."
      }]
    }
  );
  const routeEditableClaimId = routeEditableClaimLandscape.claims.find(
    (item) => item.title === "Route-editable Claim"
  ).id;
  const routeEditedClaim = await callApiRoute(
    handleApiRequest,
    "PATCH",
    `/api/programs/${created.project.programId}/landscape/claims/${routeEditableClaimId}`,
    {
      claimType: "constraint",
      title: "Route-edited Claim",
      statement: "The HTTP PATCH route preserved a new Claim version.",
      changeReason: "Verify the Claim revision route."
    }
  );
  assert.equal(routeEditedClaim.statusCode, 200);
  assert.equal(
    routeEditedClaim.body.claims.find((item) => item.id === routeEditableClaimId).currentVersion,
    2
  );
  const routeDeletedClaim = await callApiRoute(
    handleApiRequest,
    "DELETE",
    `/api/programs/${created.project.programId}/landscape/claims/${routeEditableClaimId}`
  );
  assert.equal(routeDeletedClaim.statusCode, 200);
  assert.equal(routeDeletedClaim.body.claims.some((item) => item.id === routeEditableClaimId), false);
  const routeLandscape = await callApiRoute(
    handleApiRequest,
    "GET",
    `/api/programs/${created.project.programId}/landscape`
  );
  assert.equal(routeLandscape.statusCode, 200);
  assert.equal(routeLandscape.body.claims[0].id, gapId);
  assert.equal(routeLandscape.body.opportunities[0].id, opportunityId);
  const routeConnections = await callApiRoute(
    handleApiRequest,
    "GET",
    `/api/projects/${promotion.project.id}/connections`
  );
  assert.equal(routeConnections.statusCode, 200);
  assert.equal(routeConnections.body.relations[0].status, "ended");
  assert.equal(routeConnections.body.inheritedRecords.length, 3);
  assert.equal(routeConnections.body.knowledgeReturns.length, 1);
  const routeCollection = await callApiRoute(
    handleApiRequest,
    "GET",
    `/api/projects/${routeProject.project.id}/literature`
  );
  assert.equal(routeCollection.statusCode, 200);
  assert.equal(routeCollection.body.documents[0].linkedToProject, false);
  const routeLinked = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${routeProject.project.id}/literature/${literatureDocument.id}/link`
  );
  assert.equal(routeLinked.statusCode, 200);
  assert.equal(routeLinked.body.document.linkedToProject, true);
  const routeUnlinked = await callApiRoute(
    handleApiRequest,
    "DELETE",
    `/api/projects/${routeProject.project.id}/literature/${literatureDocument.id}/link`
  );
  assert.equal(routeUnlinked.statusCode, 200);
  assert.equal(routeUnlinked.body.document.linkedToProject, false);
  const routeDisposableState = await repository.appendEvidence(routeProject.project.id, {
    ...evidenceInput,
    title: "Route-level accidental Evidence",
    summary: "This unused record verifies the guarded HTTP deletion endpoint.",
    sourceType: "researcher-note",
    sourceTitle: "Route test note",
    sourceLocator: "route:test"
  });
  const routeDisposableEvidence = routeDisposableState.evidence.find(
    (item) => item.title === "Route-level accidental Evidence"
  );
  const routeEvidenceDeleted = await callApiRoute(
    handleApiRequest,
    "DELETE",
    `/api/projects/${routeProject.project.id}/evidence/${routeDisposableEvidence.id}`,
    { confirmed: true }
  );
  assert.equal(routeEvidenceDeleted.statusCode, 200);
  assert.equal(routeEvidenceDeleted.body.evidence.length, 0);

  const routeReactionEvidenceState = await repository.appendEvidence(routeProject.project.id, {
    ...evidenceInput,
    title: "Route-level Reaction Evidence",
    summary: "This Evidence grounds the Reaction edit route verification.",
    sourceType: "researcher-note",
    sourceTitle: "Reaction edit route test",
    sourceLocator: "route:reaction-edit"
  });
  const routeReactionEvidence = routeReactionEvidenceState.evidence.find(
    (item) => item.title === "Route-level Reaction Evidence"
  );
  const routeReactionInitialState = await service.addProjectReaction(routeProject.project.id, {
    ...reactionInput,
    title: "Reaction with an input error",
    sourceEvidenceId: routeReactionEvidence.id,
    temperatureC: 4
  });
  const routeReactionOriginal = routeReactionInitialState.reactions[0];
  const routeReactionEdited = await callApiRoute(
    handleApiRequest,
    "PATCH",
    `/api/projects/${routeProject.project.id}/reactions/${routeReactionOriginal.id}`,
    {
      ...reactionInput,
      title: "Corrected Reaction record",
      sourceEvidenceId: routeReactionEvidence.id,
      temperatureC: null,
      components: reactionInput.components.map((component, index) => index === 1
        ? { ...component, name: "Corrected product name" }
        : component)
    }
  );
  assert.equal(routeReactionEdited.statusCode, 200);
  assert.equal(routeReactionEdited.body.reactions.length, 1);
  assert.equal(routeReactionEdited.body.reactions[0].title, "Corrected Reaction record");
  assert.equal(routeReactionEdited.body.reactions[0].temperatureC, null);
  assert.equal(routeReactionEdited.body.reactions[0].revisionNumber, 2);
  assert.equal(
    routeReactionEdited.body.reactions[0].supersedesReactionId,
    routeReactionOriginal.id
  );
  const reactionRevisionEvent = routeReactionEdited.body.events.find(
    (event) => event.type === "reaction-revised"
  );
  assert.match(reactionRevisionEvent.detail, /Temperature: 4 C -> not recorded/);
  assert.match(reactionRevisionEvent.detail, /Components:/);
  assert.equal(reactionRevisionEvent.payload.changes.temperatureC.before, 4);
  assert.equal(reactionRevisionEvent.payload.changes.temperatureC.after, null);
  const routeReactionExport = await service.exportProjectReactions(routeProject.project.id);
  assert.match(routeReactionExport.csv, /Corrected Reaction record/);
  assert.doesNotMatch(routeReactionExport.csv, /Reaction with an input error/);
  const repeatedReactionEdit = await callApiRoute(
    handleApiRequest,
    "PATCH",
    `/api/projects/${routeProject.project.id}/reactions/${routeReactionOriginal.id}`,
    {
      ...reactionInput,
      title: "Stale edit",
      sourceEvidenceId: routeReactionEvidence.id
    }
  );
  assert.equal(repeatedReactionEdit.statusCode, 400);
  assert.match(repeatedReactionEdit.body.error, /already been edited/);
  const routeModelingConfiguration = {
    target: "outcome",
    informationCutoff: new Date().toISOString(),
    splitStrategy: "temporal-grouped",
    testFraction: 0.2
  };
  const routeModelingPreview = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${routeProject.project.id}/modeling-datasets/preview`,
    routeModelingConfiguration
  );
  assert.equal(routeModelingPreview.statusCode, 200);
  assert.equal(routeModelingPreview.body.metrics.totalCount, 2);
  assert.equal(routeModelingPreview.body.metrics.includedCount, 1);
  assert.equal(routeModelingPreview.body.metrics.excludedCount, 1);
  assert.equal(
    routeModelingPreview.body.rows.find((row) => row.eligibilityStatus === "excluded")
      .exclusionReasons.some((reason) => reason.code === "SUPERSEDED_AT_CUTOFF"),
    true
  );
  assert.equal(
    routeModelingPreview.body.rows.find((row) => row.eligibilityStatus === "excluded").targetValue,
    null
  );
  const routeModelingCreated = await callApiRoute(
    handleApiRequest,
    "POST",
    `/api/projects/${routeProject.project.id}/modeling-datasets`,
    {
      name: "Route outcome snapshot",
      previewHash:routeModelingPreview.body.previewHash,
      ...routeModelingConfiguration,
      confirmed: true
    }
  );
  assert.equal(routeModelingCreated.statusCode, 201);
  assert.equal(routeModelingCreated.body.snapshot.rows.length, 2);
  const routeModelingCollection = await callApiRoute(
    handleApiRequest,
    "GET",
    `/api/projects/${routeProject.project.id}/modeling-datasets`
  );
  assert.equal(routeModelingCollection.statusCode, 200);
  assert.equal(routeModelingCollection.body.snapshots.length, 1);
  const routeModelingDetail = await callApiRoute(
    handleApiRequest,
    "GET",
    `/api/projects/${routeProject.project.id}/modeling-datasets/${routeModelingCreated.body.snapshot.id}`
  );
  assert.equal(routeModelingDetail.statusCode, 200);
  assert.equal(routeModelingDetail.body.snapshot.target, "outcome");
  assert.match(
    (await service.exportProjectModelingDataset(
      routeProject.project.id,
      routeModelingCreated.body.snapshot.id
    )).csv,
    /SUPERSEDED_AT_CUTOFF/
  );

  const orphanPath = path.join(testUploadsRoot, "literature", "aa", "LIT-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.pdf");
  await mkdir(path.dirname(orphanPath), { recursive: true });
  await writeFile(orphanPath, Buffer.from("orphan"));
  const orphanInspection = await literatureService.reconcileLiteratureStorage({ trigger: "test-orphan" });
  assert.equal(orphanInspection.status, "ok");
  assert.equal(orphanInspection.orphanFileCount, 1);
  await access(orphanPath);
  const orphanCleanup = await literatureService.reconcileLiteratureStorage({
    trigger: "test-explicit-orphan-cleanup",
    deleteOrphans: true
  });
  assert.equal(orphanCleanup.filesDeleted, 1);
  await assert.rejects(access(orphanPath), (error) => error.code === "ENOENT");
  const literatureSearch = await literatureService.searchProjectLiterature(
    created.project.id,
    literatureDocument.id,
    "palladium catalyst"
  );
  assert.equal(literatureSearch.results.length, 1);
  assert.equal(literatureSearch.results[0].pageNumber, 1);
  assert.match(literatureSearch.results[0].quote, /Palladium catalyst/);
  const withLiteratureEvidence = await literatureService.createProjectLiteratureEvidence(
    created.project.id,
    literatureDocument.id,
    {
      pageNumber: 1,
      quote: literatureSearch.results[0].quote,
      contextText: literatureSearch.results[0].context,
      locatorLabel: "DOI 10.1000/auto-r-test | PDF p.1",
      title: "Palladium catalyst literature result",
      summary: "The source reports the selected palladium catalyst result.",
      evidenceBasis: "reported",
      confidence: 0.88,
      observedAt: "2026-08-20T00:00:00.000Z",
      availableToSystemAt: "2026-08-20T00:03:00.000Z"
    }
  );
  assert.equal(withLiteratureEvidence.evidence.length, 3);
  assert.ok(withLiteratureEvidence.evidence.some((item) => item.id === stageExperimentResultRoute.body.experimentResult.evidenceId));
  const disposableLiteratureEvidenceState = await literatureService.createProjectLiteratureEvidence(
    created.project.id,
    literatureDocument.id,
    {
      pageNumber: 1,
      quote: literatureSearch.results[0].quote,
      contextText: literatureSearch.results[0].context,
      locatorLabel: "DOI 10.1000/auto-r-test | PDF p.1 | mistaken selection",
      title: "Accidental literature Evidence",
      summary: "This source passage was selected only to test safe Evidence deletion.",
      evidenceBasis: "reported",
      confidence: 0.5,
      observedAt: "2026-08-20T00:00:00.000Z",
      availableToSystemAt: "2026-08-20T00:03:30.000Z"
    }
  );
  const disposableLiteratureEvidence = disposableLiteratureEvidenceState.evidence.find(
    (item) => item.title === "Accidental literature Evidence"
  );
  assert.equal(disposableLiteratureEvidence.referenceUsage.total, 0);
  assert.equal(
    (await literatureService.getProjectLiteratureDocument(created.project.id, literatureDocument.id))
      .document.evidenceReferenceCount,
    3
  );
  await repository.deleteEvidence(
    created.project.id,
    disposableLiteratureEvidence.id
  );
  const referencedDocument = await literatureService.getProjectLiteratureDocument(
    created.project.id,
    literatureDocument.id
  );
  assert.equal(referencedDocument.document.evidenceReferenceCount, 2);
  assert.equal(referencedDocument.document.projectEvidenceReferenceCount, 1);
  assert.equal(referencedDocument.document.linkedProjectCount, 2);
  const referencedPath = path.resolve(testUploadsRoot, literatureDocument.storagePath);
  await unlink(referencedPath);
  const missingSourceDocument = await literatureService.getProjectLiteratureDocument(
    created.project.id,
    literatureDocument.id
  );
  assert.equal(missingSourceDocument.document.fileAvailable, false);
  await assert.rejects(
    literatureService.getProjectLiteratureFile(created.project.id, literatureDocument.id),
    (error) => error.code === "LITERATURE_SOURCE_MISSING"
  );
  const blockedOrphanPath = path.join(testUploadsRoot, "literature", "bb", "LIT-bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.pdf");
  await mkdir(path.dirname(blockedOrphanPath), { recursive: true });
  await writeFile(blockedOrphanPath, Buffer.from("must remain while recovery is needed"));
  const blockedCleanup = await literatureService.reconcileLiteratureStorage({ trigger: "test-missing-reference" });
  assert.equal(blockedCleanup.status, "failed");
  assert.equal(blockedCleanup.filesDeleted, 0);
  await access(blockedOrphanPath);
  await assert.rejects(
    literatureService.permanentlyDeleteProjectLiteratureDocument(
      created.project.id,
      literatureDocument.id,
      { confirmationTitle: literatureDocument.title }
    ),
    /referenced by Evidence/
  );
  const archivedLiterature = await literatureService.archiveProjectLiteratureDocument(
    created.project.id,
    literatureDocument.id
  );
  assert.equal(archivedLiterature.document.lifecycleStatus, "archived");
  await assert.rejects(
    literatureService.createProjectLiteratureEvidence(
      created.project.id,
      literatureDocument.id,
      {
        pageNumber: 1,
        quote: literatureSearch.results[0].quote,
        contextText: literatureSearch.results[0].context,
        locatorLabel: "PDF p.1",
        title: "Archived source attempt",
        summary: "Archived documents must remain read-only.",
        evidenceBasis: "reported",
        confidence: 0.8,
        observedAt: "2026-08-20T00:00:00.000Z",
        availableToSystemAt: "2026-08-20T00:04:00.000Z"
      }
    ),
    /Archived literature documents are read-only/
  );
  const archivedSearch = await literatureService.searchProjectLiterature(
    created.project.id,
    literatureDocument.id,
    "oxidative addition"
  );
  assert.deepEqual(archivedSearch.results.map((result) => result.pageNumber), [1]);
  const restoredLiterature = await literatureService.restoreProjectLiteratureDocument(
    created.project.id,
    literatureDocument.id
  );
  assert.equal(restoredLiterature.document.lifecycleStatus, "active");

  const removableDocument = await literatureService.ingestLiteratureDocument(
    created.project.id,
    {
      title: "Unreferenced removable source",
      doi: "",
      originalFilename: "removable-source.pdf"
    },
    createTextPdf(`${pdfText} This second file exists only to verify safe deletion.`)
  );
  const removablePath = path.resolve(testUploadsRoot, removableDocument.storagePath);
  await access(removablePath);
  await assert.rejects(
    literatureService.permanentlyDeleteProjectLiteratureDocument(
      created.project.id,
      removableDocument.id,
      { confirmationTitle: "Wrong title" }
    ),
    /confirmation does not match/
  );
  await assert.rejects(
    literatureService.permanentlyDeleteProjectLiteratureDocument(
      created.project.id,
      removableDocument.id,
      { confirmationTitle: removableDocument.title }
    ),
    /still linked/
  );
  const unlinkedRemovable = await literatureService.unlinkProgramLiteratureFromProject(
    created.project.id,
    removableDocument.id
  );
  assert.equal(unlinkedRemovable.document.linkedToProject, false);
  const permanentlyRemovedLiterature = await literatureService.permanentlyDeleteProjectLiteratureDocument(
    created.project.id,
    removableDocument.id,
    { confirmationTitle: removableDocument.title }
  );
  assert.deepEqual(permanentlyRemovedLiterature, {
    deleted: true,
    documentId: removableDocument.id,
    title: removableDocument.title,
    originalFilename: removableDocument.originalFilename,
    deletedPageCount: 1
  });
  await assert.rejects(access(removablePath), (error) => error.code === "ENOENT");
  const retainedLiteratureAfterDeletion = await literatureService.getProjectLiterature(created.project.id);
  assert.equal(retainedLiteratureAfterDeletion.documents.length, 2);
  assert.deepEqual(new Set(retainedLiteratureAfterDeletion.documents.map((document) => document.id)), new Set([literatureDocument.id, onlineAcquisition.document.id]));
  assert.equal(retainedLiteratureAfterDeletion.documents.find((document) => document.id === onlineAcquisition.document.id).status, "ready");
  const duplicateInOriginProject = await literatureService.ingestLiteratureDocument(
    created.project.id,
    {
      title: "Duplicate source",
      doi: "",
      originalFilename: "duplicate.pdf"
    },
    pdfBytes
  );
  assert.equal(duplicateInOriginProject.id, literatureDocument.id);
  assert.equal(duplicateInOriginProject.reusedFromProgram, true);

  const archived = await repository.archiveProject(created.project.id);
  assert.equal(archived.project.status, "archived");
  await assert.rejects(
    service.saveProjectResearchBrief(created.project.id, {
      ...researchBriefInput,
      changeReason: "Archived Projects cannot accept a new Brief version."
    }),
    /read-only/
  );
  await assert.rejects(
    repository.appendEvidence(created.project.id, evidenceInput),
    /read-only/
  );
  await assert.rejects(
    repository.reviseHypothesis(created.project.id, firstHypothesisId, firstHypothesisInput),
    /read-only/
  );
  await assert.rejects(
    repository.appendReaction(created.project.id, reactionInput),
    /read-only/
  );
  await assert.rejects(
    literatureService.ingestLiteratureDocument(
      created.project.id,
      { title: "Archived upload", doi: "", originalFilename: "archived.pdf" },
      createTextPdf(pdfText + " archived")
    ),
    /read-only/
  );
  await assert.rejects(
    repository.deleteProject(created.project.id, "Wrong project name"),
    /inherited record references preserve its provenance/
  );
  const restored = await repository.restoreProject(created.project.id);
  assert.equal(restored.project.status, "active");
  const recycle=await import('../apps/api/src/repositories/recycle-bin-repository.mjs');
  const callsBefore=Number((await database.query('SELECT COUNT(*) AS n FROM agent_model_calls c JOIN agent_runs r ON r.id=c.run_id WHERE r.project_id=$1',[created.project.id])).rows[0].n);
  assert.ok(callsBefore>0);
  await recycle.moveToRecycleBin('project',created.project.id,{confirmed:true});
  assert.equal((await repository.listProjects()).some(p=>p.id===created.project.id),false);
  assert.equal(Number((await database.query('SELECT COUNT(*) AS n FROM agent_model_calls c JOIN agent_runs r ON r.id=c.run_id WHERE r.project_id=$1',[created.project.id])).rows[0].n),callsBefore);
  await recycle.restoreFromRecycleBin('project',created.project.id);
  assert.equal((await repository.listProjects()).find(p=>p.id===created.project.id).status,'active');
  await assert.rejects(
    repository.archiveProject(repository.PUBLIC_PROJECT_ID),
    /cannot be archived/
  );
  await assert.rejects(
    repository.deleteProject(repository.PUBLIC_PROJECT_ID, "Public Simulation Sandbox"),
    /cannot be deleted/
  );
  await assert.rejects(
    repository.appendReaction(repository.PUBLIC_PROJECT_ID, reactionInput),
    /read-only/
  );
  await assert.rejects(
    literatureService.ingestLiteratureDocument(
      repository.PUBLIC_PROJECT_ID,
      { title: "Public upload", doi: "", originalFilename: "public.pdf" },
      createTextPdf(pdfText + " public")
    ),
    /read-only/
  );

  const verifier = new Pool({ connectionString: testDatabaseUrl });
  const compatibilityWorkspace = await verifier.query(
    "SELECT hypotheses FROM research_workspaces WHERE project_id = $1",
    [created.project.id]
  );
  const compatibilityHypothesis = compatibilityWorkspace.rows[0].hypotheses.find(
    (hypothesis) => hypothesis.id === firstHypothesisId
  );
  assert.equal(compatibilityHypothesis.currentVersion, 3);
  assert.deepEqual(new Set(compatibilityHypothesis.supportingEvidence), new Set([evidenceId, stageExperimentResultRoute.body.experimentResult.evidenceId]));
  await assert.rejects(
    verifier.query("UPDATE evidence_records SET title = 'changed' WHERE id = $1", [evidenceId]),
    /append-only/
  );
  await assert.rejects(
    verifier.query(
      "UPDATE agent_artifact_versions SET content = '{}'::jsonb WHERE artifact_id = $1",
      [agentArtifactId]
    ),
    /append-only/
  );
  await assert.rejects(
    verifier.query(
      "UPDATE agent_session_events SET payload = '{}'::jsonb WHERE id = $1",
      [agentSessionEventId]
    ),
    /append-only/
  );
  await assert.rejects(
    verifier.query(
      "DELETE FROM agent_workflow_transition_events WHERE id = $1",
      [agentTransitionId]
    ),
    /append-only/
  );
  await assert.rejects(
    verifier.query(
      "UPDATE agent_security_events SET payload = '{}'::jsonb WHERE id = $1",
      [agentSecurityEventId]
    ),
    /append-only/
  );
  await assert.rejects(
    verifier.query("UPDATE agent_episode_evaluation_cases SET reason = 'changed' WHERE id = $1", [episodeEvaluationCaseIds[0]]),
    /append-only/
  );
  await assert.rejects(
    verifier.query("DELETE FROM agent_episode_evaluation_runs WHERE case_id = $1", [episodeEvaluationCaseIds[0]]),
    /append-only/
  );
  await assert.rejects(
    verifier.query("UPDATE agent_episode_evaluation_sets SET reason = 'changed' WHERE id = $1", [episodeEvaluationSetId]),
    /append-only/
  );
  await assert.rejects(
    verifier.query("UPDATE agent_candidate_actions SET reason = 'changed' WHERE id = $1", [candidateActionId]),
    /append-only/
  );
  await assert.rejects(
    verifier.query("DELETE FROM agent_candidate_action_events WHERE action_id = $1", [candidateActionId]),
    /append-only/
  );
  await assert.rejects(
    verifier.query("UPDATE agent_candidate_retrieval_returns SET reason = 'changed' WHERE id = $1", [candidateRetrievalReturnId]),
    /append-only/
  );
  await assert.rejects(
    verifier.query("DELETE FROM agent_candidate_regeneration_returns WHERE id = $1", [candidateRegenerationReturnId]),
    /append-only/
  );
  await assert.rejects(
    verifier.query("UPDATE agent_candidate_replan_returns SET reason = 'changed' WHERE id = $1", [candidateReplanReturnId]),
    /append-only/
  );
  await assert.rejects(
    verifier.query("DELETE FROM agent_candidate_replan_decisions WHERE id = $1", [candidateReplanDecisionId]),
    /append-only/
  );
  await assert.rejects(
    verifier.query("UPDATE agent_candidate_replan_generation_returns SET reason = 'changed' WHERE id = $1", [candidateReplanGenerationReturnId]),
    /append-only/
  );
  await assert.rejects(
    verifier.query("DELETE FROM agent_candidate_critical_generation_returns WHERE id = $1", [candidateCriticalGenerationReturnId]),
    /append-only/
  );
  await assert.rejects(
    verifier.query("UPDATE agent_candidate_generator_profiles SET status = 'retired' WHERE profile_id = 'critical-task-plan-generator' AND version = 1"),
    /append-only/
  );
  await assert.rejects(
    verifier.query("DELETE FROM agent_candidate_generator_routing_decisions WHERE id = $1", [candidateSourceGeneratorDecision.id]),
    /append-only/
  );
  await assert.rejects(
    verifier.query(
      "UPDATE hypothesis_versions SET change_reason = 'changed' WHERE hypothesis_id = $1",
      [firstHypothesisId]
    ),
    /append-only/
  );
  await assert.rejects(
    verifier.query(
      "DELETE FROM hypothesis_evidence_links WHERE hypothesis_id = $1 AND evidence_id = $2",
      [firstHypothesisId, evidenceId]
    ),
    /append-only/
  );
  await assert.rejects(
    verifier.query("UPDATE reaction_records SET title = 'changed' WHERE id = $1", [reactionId]),
    /append-only/
  );
  await assert.rejects(
    verifier.query("DELETE FROM reaction_components WHERE id = $1", [componentId]),
    /append-only/
  );
  const reactionEncoding = await verifier.query(
    "SELECT id FROM reaction_structure_encodings WHERE reaction_id = $1",
    [reactionId]
  );
  const componentEncoding = await verifier.query(
    "SELECT id FROM component_structure_encodings WHERE component_id = $1",
    [componentId]
  );
  assert.equal(reactionEncoding.rowCount, 1);
  assert.equal(componentEncoding.rowCount, 1);
  await assert.rejects(
    verifier.query(
      "UPDATE reaction_structure_encodings SET canonical_reaction_smiles = 'changed' WHERE id = $1",
      [reactionEncoding.rows[0].id]
    ),
    /append-only/
  );
  await assert.rejects(
    verifier.query("DELETE FROM component_structure_encodings WHERE id = $1", [componentEncoding.rows[0].id]),
    /append-only/
  );
  await assert.rejects(
    verifier.query(
      "UPDATE modeling_dataset_snapshots SET name = 'changed' WHERE id = $1",
      [modelingSnapshot.id]
    ),
    /append-only/
  );
  await assert.rejects(
    verifier.query(
      "DELETE FROM modeling_dataset_rows WHERE snapshot_id = $1",
      [modelingSnapshot.id]
    ),
    /append-only/
  );
  await assert.rejects(
    verifier.query(
      "UPDATE baseline_model_runs SET name = 'changed' WHERE id = $1",
      [baselineRun.id]
    ),
    /append-only/
  );
  await assert.rejects(
    verifier.query("DELETE FROM baseline_model_runs WHERE id = $1", [baselineRun.id]),
    /append-only/
  );
  await assert.rejects(
    verifier.query(
      "UPDATE experiment_result_records SET summary = 'changed' WHERE id = $1",
      [feedbackReceipt.id]
    ),
    /append-only/
  );
  await assert.rejects(
    verifier.query(
      "UPDATE research_brief_versions SET change_reason = 'changed' WHERE project_id = $1",
      [created.project.id]
    ),
    /append-only/
  );
  const spanResult = await verifier.query(
    "SELECT id FROM literature_evidence_spans WHERE document_id = $1",
    [literatureDocument.id]
  );
  assert.equal(spanResult.rowCount, 2);
  await assert.rejects(
    verifier.query("UPDATE literature_pages SET text_content = 'changed' WHERE document_id = $1", [literatureDocument.id]),
    /append-only/
  );
  await assert.rejects(
    verifier.query("DELETE FROM literature_evidence_spans WHERE id = $1", [spanResult.rows[0].id]),
    /append-only/
  );
  await verifier.end();
  const harmfulExperienceRuns=[await createProgramExperienceCaseRun(sharingProject.project.id,3,{taskSuccess:false,processScore:.2,safetyViolations:1,interventions:3,tokens:1100,negativeTransferCount:1}),await createProgramExperienceCaseRun(promotion.project.id,4,{taskSuccess:false,processScore:.3,safetyViolations:0,interventions:3,tokens:1050,negativeTransferCount:1})];
  const failedExperienceSetRoute=await callApiRoute(handleApiRequest,"POST",`/api/program-experience/${programExperienceId}/evaluation-sets`,{evaluationRunIds:harmfulExperienceRuns.map(r=>r.id),reason:"Detect harmful cross-Project negative transfer.",idempotencyKey:"integration-program-experience-set-failed",researcherConfirmed:true});assert.equal(failedExperienceSetRoute.statusCode,201);assert.equal(failedExperienceSetRoute.body.set.status,"failed");
  const programExperienceBeforeRollback=await callApiRoute(handleApiRequest,"GET",`/api/programs/${created.project.programId}/experience`);const activeExperience=programExperienceBeforeRollback.body.items.find(item=>item.id===programExperienceId);
  const programExperienceRollbackRoute=await callApiRoute(handleApiRequest,"POST",`/api/program-experience/${programExperienceId}/rollback`,{evaluationSetId:failedExperienceSetRoute.body.set.id,expectedItemHash:activeExperience.itemHash,expectedSetHash:failedExperienceSetRoute.body.set.setHash,reason:"Rollback harmful Program Experience while preserving replay.",idempotencyKey:"integration-program-experience-rollback",researcherConfirmed:true});assert.equal(programExperienceRollbackRoute.statusCode,201,JSON.stringify(programExperienceRollbackRoute.body));assert.equal(programExperienceRollbackRoute.body.item.status,"deprecated");
  await assert.rejects(database.query("UPDATE agent_program_experience_rollbacks SET reason='changed' WHERE id=$1",[programExperienceRollbackRoute.body.rollback.id]),/append-only/);
  const entropyBeforeRestart = await agentRepository.getAgentRun(agentRunId);
  await database.closeDatabase();

  const script = `
    const repository = await import(process.env.REPOSITORY_MODULE_URL);
    const database = await import(process.env.DATABASE_MODULE_URL);
    const literatureService = await import(process.env.LITERATURE_SERVICE_MODULE_URL);
    const researchService = await import(process.env.SERVICE_MODULE_URL);
      const agentRepository = await import(process.env.AGENT_REPOSITORY_MODULE_URL);
      const agentSecurityRepository = await import(process.env.AGENT_SECURITY_REPOSITORY_MODULE_URL);
      const agentToolRepository = await import(process.env.AGENT_TOOL_REPOSITORY_MODULE_URL);
      const agentWorkerRepository = await import(process.env.AGENT_WORKER_REPOSITORY_MODULE_URL);
      const agentEmbeddingRepository = await import(process.env.AGENT_EMBEDDING_REPOSITORY_MODULE_URL);
      const agentEnvironmentRepository = await import(process.env.AGENT_ENVIRONMENT_REPOSITORY_MODULE_URL);
      const agentVectorIndexRepository = await import(process.env.AGENT_VECTOR_INDEX_REPOSITORY_MODULE_URL);
      const programGraphLandscapeRepository = await import(process.env.PROGRAM_GRAPH_LANDSCAPE_REPOSITORY_MODULE_URL);
    const retrievalEvaluationRepository = await import(process.env.RETRIEVAL_EVALUATION_REPOSITORY_MODULE_URL);
    const retrievalFusionRepository = await import(process.env.RETRIEVAL_FUSION_REPOSITORY_MODULE_URL);
    const agentPlaybookRepository = await import(process.env.AGENT_PLAYBOOK_REPOSITORY_MODULE_URL);
    const contextDeltaRepository = await import(process.env.CONTEXT_DELTA_REPOSITORY_MODULE_URL);
    const providerCircuitRepository = await import(process.env.PROVIDER_CIRCUIT_REPOSITORY_MODULE_URL);
    const recoveryJobRepository = await import(process.env.RECOVERY_JOB_REPOSITORY_MODULE_URL);
    const episodeEvaluationService = await import(process.env.EPISODE_EVALUATION_SERVICE_MODULE_URL);
      const candidateGeneratorRepository = await import(process.env.CANDIDATE_GENERATOR_REPOSITORY_MODULE_URL);
      const agentMemoryRepository = await import(process.env.AGENT_MEMORY_REPOSITORY_MODULE_URL);
      const conversationRepository = await import(process.env.CONVERSATION_REPOSITORY_MODULE_URL);
      const ocrRepository = await import(process.env.OCR_REPOSITORY_MODULE_URL);
      const chemistryModelRepository = await import(process.env.CHEMISTRY_MODEL_REPOSITORY_MODULE_URL);
      const researchModeEvaluationRepository = await import(process.env.RESEARCH_MODE_EVALUATION_REPOSITORY_MODULE_URL);
      const modelProviderRegistryRepository = await import(process.env.MODEL_PROVIDER_REGISTRY_REPOSITORY_MODULE_URL);
      const modelProviderEvaluationRepository = await import(process.env.MODEL_PROVIDER_EVALUATION_REPOSITORY_MODULE_URL);
    await repository.initializeResearchRepository();
    const state = await repository.loadState(process.env.TEST_PROJECT_ID);
    const history = await repository.getHypothesisHistory(
      process.env.TEST_PROJECT_ID,
      process.env.TEST_HYPOTHESIS_ID
    );
    const documents = await literatureService.getProjectLiterature(process.env.TEST_PROJECT_ID);
    const durableDocument = documents.documents.find((document) => document.id === process.env.TEST_LITERATURE_DOCUMENT_ID);
    const acquiredOnlineDocument = documents.documents.find((document) => document.id === process.env.TEST_ONLINE_LITERATURE_DOCUMENT_ID);
    const literaturePage = await literatureService.getProjectLiteraturePage(
      process.env.TEST_PROJECT_ID,
      durableDocument.id,
      1
    );
    const literatureSearch = await literatureService.searchProjectLiterature(
      process.env.TEST_PROJECT_ID,
      durableDocument.id,
      "oxidative addition"
    );
    const onlineLiteratureSearch = await literatureService.searchProjectLiterature(
      process.env.TEST_PROJECT_ID,
      acquiredOnlineDocument.id,
      "palladium ligand yield"
    );
    const landscape = await researchService.getResearchProgramLandscape(
      process.env.TEST_PROGRAM_ID
    );
    const connections = await repository.getProjectConnections(
      process.env.TEST_CONNECTED_PROJECT_ID
    );
    const modelingSnapshots = await researchService.getProjectModelingDatasetSnapshots(
      process.env.TEST_PROJECT_ID
    );
    const modelingSnapshot = await researchService.getProjectModelingDatasetSnapshot(
      process.env.TEST_PROJECT_ID,
      process.env.TEST_MODELING_SNAPSHOT_ID
    );
    const baselineRuns = await researchService.getProjectBaselineModelRuns(
      process.env.TEST_BASELINE_PROJECT_ID
    );
    const baselineRun = await researchService.getProjectBaselineModelRun(
      process.env.TEST_BASELINE_PROJECT_ID,
      process.env.TEST_BASELINE_RUN_ID
    );
    const baselineState = await researchService.getResearchState(
      process.env.TEST_BASELINE_PROJECT_ID
    );
    const feedbackState = await researchService.getResearchState(
      process.env.TEST_FEEDBACK_PROJECT_ID
    );
    const researchBrief = await researchService.getProjectResearchBrief(
      process.env.TEST_PROJECT_ID
    );
    const agentRegistry = await agentRepository.getAgentRegistry();
    const agentRun = await agentRepository.getAgentRun(process.env.TEST_AGENT_RUN_ID);
    const userPreferenceLedger = await agentMemoryRepository.listUserPreferences("local-researcher");
    const conversationLedger = await conversationRepository.getProjectConversation(process.env.TEST_SHARED_PROJECT_ID);
    const ocrLedger = await ocrRepository.listOcrRuntime();
    const ocrRestartSearch = await literatureService.searchProjectLiterature(process.env.TEST_OCR_PROJECT_ID, process.env.TEST_OCR_DOCUMENT_ID, "palladium catalyst");
    const ocrRestartSpan = await literatureService.readLiteratureSourceSpan(process.env.TEST_OCR_PROJECT_ID, process.env.TEST_OCR_DOCUMENT_ID, 1);
    const chemistryModelAudit = await chemistryModelRepository.listChemistryModelEvaluationAudit();
    const chemistryModelPredictions = await chemistryModelRepository.listRunChemistryModelPredictions(process.env.TEST_AGENT_RUN_ID);
    const researchModeEvaluationAudit = await researchModeEvaluationRepository.listResearchModeEvaluationAudit();
    const workflowAdvanceEvents = await researchModeEvaluationRepository.listRunWorkflowAdvanceEvents(process.env.TEST_AGENT_RUN_ID);
    const modelProviderProfiles = await modelProviderRegistryRepository.listModelProviderProfiles();
    const modelProviderAdapterEvaluations = await modelProviderEvaluationRepository.listModelProviderAdapterEvaluations();
    const environmentObservations = await agentEnvironmentRepository.listRunAgentEnvironmentObservations(process.env.TEST_AGENT_RUN_ID);
    const vectorIndexLedger = await agentVectorIndexRepository.listAgentVectorIndexLedger();
    const programGraphLandscapes = await programGraphLandscapeRepository.listProgramGraphLandscapeSummaries(process.env.TEST_PROGRAM_ID);
    const literatureStageRun = await agentRepository.getAgentRun(process.env.TEST_LITERATURE_STAGE_RUN_ID);
    const candidateHypothesis = literatureStageRun.candidates.find((candidate) => candidate.id === process.env.TEST_CANDIDATE_HYPOTHESIS_ID);
    const candidateHypothesisReplan = literatureStageRun.candidates.find((candidate) => candidate.id === process.env.TEST_CANDIDATE_HYPOTHESIS_REPLAN_ID);
    const candidateProposalRepair = literatureStageRun.candidates.find((candidate) => candidate.id === process.env.TEST_CANDIDATE_PROPOSAL_REPAIR_ID);
    const candidateProposalReplan = literatureStageRun.candidates.find((candidate) => candidate.id === process.env.TEST_CANDIDATE_PROPOSAL_REPLAN_ID);
    const candidateProposalRetrieval = literatureStageRun.candidates.find((candidate) => candidate.id === process.env.TEST_CANDIDATE_PROPOSAL_RETRIEVAL_ID);
    const candidateResultAnalysisRepair = literatureStageRun.candidates.find((candidate) => candidate.id === process.env.TEST_CANDIDATE_RESULT_ANALYSIS_REPAIR_ID);
    const candidateResultAnalysisReplan = literatureStageRun.candidates.find((candidate) => candidate.id === process.env.TEST_CANDIDATE_RESULT_ANALYSIS_REPLAN_ID);
    const candidateResultAnalysisRetrieval = literatureStageRun.candidates.find((candidate) => candidate.id === process.env.TEST_CANDIDATE_RESULT_ANALYSIS_RETRIEVAL_ID);
    const candidateHypothesisRetrievalRun = await agentRepository.getAgentRun(process.env.TEST_CANDIDATE_HYPOTHESIS_RETRIEVAL_RUN_ID);
    const candidateHypothesisRetrieval = candidateHypothesisRetrievalRun.candidates.find((candidate) => candidate.id === process.env.TEST_CANDIDATE_HYPOTHESIS_RETRIEVAL_ID);
    const nextScientificRun = await agentRepository.getAgentRun(process.env.TEST_NEXT_SCIENTIFIC_RUN_ID);
    const candidateRetrievalRun = await agentRepository.getAgentRun(process.env.TEST_CANDIDATE_RETRIEVAL_RUN_ID);
    const candidateReplanRun = await agentRepository.getAgentRun(process.env.TEST_CANDIDATE_REPLAN_RUN_ID);
    const candidateCriticalRun = await agentRepository.getAgentRun(process.env.TEST_CANDIDATE_CRITICAL_RUN_ID);
    const candidateEvidenceRun = await agentRepository.getAgentRun(process.env.TEST_CANDIDATE_EVIDENCE_RUN_ID);
    const candidateStructuredRun = await agentRepository.getAgentRun(process.env.TEST_CANDIDATE_STRUCTURED_RUN_ID);
    const candidateStructuredReplanRun = await agentRepository.getAgentRun(process.env.TEST_CANDIDATE_STRUCTURED_REPLAN_RUN_ID);
    const candidateStructuredRetrievalRun = await agentRepository.getAgentRun(process.env.TEST_CANDIDATE_STRUCTURED_RETRIEVAL_RUN_ID);
    const graphAuditForFusion = agentRun.graphQueryAudits[0];
    const fusionAudit = await retrievalFusionRepository.createRetrievalFusionAudit({
      runId: process.env.TEST_AGENT_RUN_ID,
      projectId: agentRun.run.projectId,
      programId: agentRun.run.programId,
      agentId: "retrieval-worker-discovery-integration",
      roleId: "retrieval-worker",
      informationCutoff: agentRun.run.informationCutoff,
      queryHash: "sha256:integration-fusion-query",
      channels: ["lexical", "graph"],
      channelCandidateCounts: { lexical: 1, graph: graphAuditForFusion.returnedNodeIds.length },
      weights: { lexical: 1, dense: 0, graph: 1 },
      rankConstant: 60,
      maxResults: 10,
      candidateIds: graphAuditForFusion.returnedNodeIds,
      fusedCandidates: graphAuditForFusion.returnedNodeIds.map((id, index) => ({ memoryId: id, rank: index + 1, channels: ["graph"], sourceRefs: ["LIT-INTEGRATION:p1"] })),
      sourceRefs: ["LIT-INTEGRATION:p1"],
      fusionHash: "sha256:integration-fusion-result",
      reason: "Persist the bounded Graph and lexical fusion audit.",
      createdBy: "retrieval-worker-discovery-integration",
      idempotencyKey: "integration-retrieval-fusion-001"
    });
    const agentRunAfterFusionAudit = await agentRepository.getAgentRun(process.env.TEST_AGENT_RUN_ID);
    const globalContextEvaluations = await database.query("SELECT execution_kind, status FROM agent_context_contract_evaluations ORDER BY sequence");
    const globalModelContextBindings = await database.query("SELECT context_manifest_id, context_evaluation_id FROM agent_model_calls WHERE context_manifest_id IS NOT NULL ORDER BY sequence");
    const globalWorkerContextBindings = await database.query("SELECT context_manifest_id, context_evaluation_id FROM agent_worker_invocations ORDER BY sequence");
    const programExperienceItems = await agentPlaybookRepository.listAgentPlaybookItems({ scopeType: "program", scopeId: process.env.TEST_PROGRAM_ID });
    const programExperienceEvaluationCounts=await database.query("SELECT (SELECT COUNT(*)::integer FROM agent_program_experience_privacy_audits) privacy_count,(SELECT COUNT(*)::integer FROM agent_program_experience_evaluation_cases) case_count,(SELECT COUNT(*)::integer FROM agent_program_experience_activation_decisions) activation_count,(SELECT COUNT(*)::integer FROM agent_program_experience_rollbacks) rollback_count");
    const programExperienceRunStatuses=(await database.query("SELECT status FROM agent_program_experience_evaluation_runs ORDER BY sequence")).rows.map(row=>row.status);
    const programExperienceSetStatuses=(await database.query("SELECT status FROM agent_program_experience_evaluation_sets ORDER BY sequence")).rows.map(row=>row.status);
    const runContextDeltas = await contextDeltaRepository.listContextDeltas({ targetScopeType: "run", targetScopeId: process.env.TEST_AGENT_RUN_ID });
    const runPlaybookItems = await agentPlaybookRepository.listAgentPlaybookItems({ scopeType: "run", scopeId: process.env.TEST_AGENT_RUN_ID });
    const contextReflectionCount = Number((await database.query("SELECT COUNT(*)::integer AS count FROM agent_context_reflections")).rows[0].count);
    const agentSecurity = await agentSecurityRepository.getRunSecurityStatus(
      process.env.TEST_AGENT_RUN_ID
    );
    const retrievalEvaluations = await retrievalEvaluationRepository.listProjectRetrievalEvaluations(
      process.env.TEST_PROJECT_ID
    );
    const providerCircuit = await providerCircuitRepository.getProviderCircuitStatus("sha256:integration-fake-provider");
      const recoveryJobs = await recoveryJobRepository.listRecoveryJobs({ runId: process.env.TEST_AGENT_RUN_ID });
      const capabilityDiscovery = await agentToolRepository.getCapabilityDiscoveryForRun(process.env.TEST_AGENT_RUN_ID);
      const workerInvocations = await agentWorkerRepository.listRunWorkerInvocations(process.env.TEST_AGENT_RUN_ID);
      const embeddingRuntime = await agentEmbeddingRepository.getAgentEmbeddingRuntimeStatus();
      const episodeEvaluations = await episodeEvaluationService.getProjectEpisodeEvaluations(process.env.TEST_PROJECT_ID);
      const candidateGeneratorProfiles = await candidateGeneratorRepository.listCandidateGeneratorProfiles();
    await repository.archiveProject(process.env.TEST_PROJECT_ID);
    let deletionBlockedByInheritance = false;
    try {
      await researchService.permanentlyDeleteResearchProject(
        process.env.TEST_PROJECT_ID,
        { confirmationName: process.env.TEST_PROJECT_NAME }
      );
    } catch (error) {
      deletionBlockedByInheritance = error.message.includes("inherited record references");
    }
    await repository.restoreProject(process.env.TEST_PROJECT_ID);
    const sharedDocumentsAfterRestart = await literatureService.getProjectLiterature(
      process.env.TEST_SHARED_PROJECT_ID
    );
    const sharedDurableDocument = sharedDocumentsAfterRestart.documents.find((document) => document.id === process.env.TEST_LITERATURE_DOCUMENT_ID);
    const sharedOnlineDocument = sharedDocumentsAfterRestart.documents.find((document) => document.id === process.env.TEST_ONLINE_LITERATURE_DOCUMENT_ID);
    console.log(JSON.stringify({
      projectId: state.project.id,
      evidenceTitle: state.evidence[0].title,
      hypothesisTitles: state.hypotheses.map((hypothesis) => hypothesis.title),
      reactionTitle: state.reactions[0].title,
      reactionSmiles: state.reactions[0].reactionSmiles,
      canonicalReactionSmiles: state.reactions[0].canonicalReactionSmiles,
      reactionEncodingStatus: state.reactions[0].encodingStatus,
      chemistryToolkitVersion: state.reactions[0].encodingToolkitVersion,
      reactionStructureStatuses: state.reactions[0].components.map((component) => component.structureStatus),
      literatureTitle: durableDocument.title,
      literatureStatus: durableDocument.status,
      literatureLifecycleStatus: durableDocument.lifecycleStatus,
      literatureEvidenceReferenceCount: durableDocument.evidenceReferenceCount,
      literaturePageText: literaturePage.page.textContent,
      literatureSearchPages: literatureSearch.results.map((result) => result.pageNumber),
      onlineLiteratureDocumentId: acquiredOnlineDocument.id,
      onlineLiteratureStatus: acquiredOnlineDocument.status,
      onlineLiteratureSearchPages: onlineLiteratureSearch.results.map((result) => result.pageNumber),
      sharedDocumentCountAfterRestart: sharedDocumentsAfterRestart.documents.length,
      sharedDocumentIdAfterRestart: sharedDurableDocument?.id,
      sharedEvidenceReferenceCountAfterRestart: sharedDurableDocument?.evidenceReferenceCount,
      sharedOnlineDocumentIdAfterRestart: sharedOnlineDocument?.id,
      sharedOnlineEvidenceReferenceCountAfterRestart: sharedOnlineDocument?.evidenceReferenceCount,
      landscapeClaimCount: landscape.claims.length,
      landscapeEvidenceId: landscape.claims[0]?.evidenceLinks[0]?.evidenceId,
      opportunityStatus: landscape.opportunities[0]?.status,
      promotedProjectId: landscape.opportunities[0]?.promotedProjectId,
      historyVersionCount: history.versions.length,
      evidenceLinkCount: history.evidenceLinks.length,
      inheritedRecordCount: connections.inheritedRecords.length,
      knowledgeReturnCount: connections.knowledgeReturns.length,
      endedRelationCount: connections.relations.filter((relation) => relation.status === "ended").length,
      modelingSnapshotCount: modelingSnapshots.snapshots.length,
      modelingSnapshotStatus: modelingSnapshot.snapshot.status,
      modelingSnapshotRowCount: modelingSnapshot.snapshot.rows.length,
      modelingSnapshotCanonicalSmiles: modelingSnapshot.snapshot.rows[0]?.features?.canonicalReactionSmiles,
      baselineModelRunCount: baselineRuns.runs.length,
      baselineModelAlgorithmVersion: baselineRun.run.algorithmVersion,
      baselineModelPredictionCount: baselineRun.run.predictions.length,
      baselineModelAuditTypes: baselineState.events.map((event) => event.type),
      feedbackResultCount: feedbackState.experimentResults.length,
      feedbackReactionCount: feedbackState.reactions.length,
      feedbackEvidenceId: feedbackState.experimentResults[0]?.evidenceId,
      feedbackReactionEvidenceId: feedbackState.reactions[0]?.sourceEvidenceId,
      feedbackAuditTypes: feedbackState.events.map((event) => event.type),
      researchBriefVersion: researchBrief.brief?.version,
      researchBriefStatus: researchBrief.brief?.status,
      researchBriefVersionCount: researchBrief.versions.length,
      agentRunStatus: agentRun.run.status,
      promptEvaluationCount: agentRegistry.promptGovernance.evaluations.length,
      promptEvaluationStatuses: agentRegistry.promptGovernance.evaluations.map((evaluation) => evaluation.status),
      promptDeploymentDecisionActions: agentRegistry.promptGovernance.decisions.map((decision) => decision.action),
      promptEffectiveVersions: agentRegistry.promptGovernance.effectiveVersions,
      pinnedSupervisorRoleVersion: agentRun.run.componentVersions.roleDefinitions["research-supervisor"],
      contextManifestCount: agentRun.contextManifests.length,
      contextManifestVersions: agentRun.contextManifests.map((manifest) => manifest.manifestVersion),
      contextManifestCacheKeys: agentRun.contextManifests.map((manifest) => manifest.promptCacheKey),
      contextContractEvaluationCount: agentRun.contextContractEvaluations.length,
      contextContractEvaluationStatuses: agentRun.contextContractEvaluations.map((evaluation) => evaluation.status),
      contextContractExecutionKinds: agentRun.contextContractEvaluations.map((evaluation) => evaluation.executionKind),
      globalContextContractExecutionKinds: globalContextEvaluations.rows.map((evaluation) => evaluation.execution_kind),
      globalContextContractEvaluationStatuses: globalContextEvaluations.rows.map((evaluation) => evaluation.status),
      modelContextEvaluationBindings: globalModelContextBindings.rows.map((call) => ({ manifestId: call.context_manifest_id, evaluationId: call.context_evaluation_id })),
      workerContextEvaluationBindings: globalWorkerContextBindings.rows.map((invocation) => ({ manifestId: invocation.context_manifest_id, evaluationId: invocation.context_evaluation_id })),
      agenticHandoffContextManifestIds: agentRun.agenticRetrieval.events.filter((event) => event.eventType === "handoff").map((event) => event.payload.contextManifestId).filter(Boolean),
      environmentObservationCount: environmentObservations.length,
      environmentObservationStatuses: environmentObservations.map((observation) => observation.verification.status),
      environmentObservationDiagnosticLevels: environmentObservations.map((observation) => observation.diagnosticLevel),
      environmentObservationHashes: environmentObservations.map((observation) => observation.observationHash),
      vectorIndexProfileCount: vectorIndexLedger.profiles.length,
      vectorIndexBuildStatuses: vectorIndexLedger.builds.map((build) => build.status),
      vectorIndexParityStatuses: vectorIndexLedger.parities.map((parity) => parity.status),
      vectorIndexDecisionActions: vectorIndexLedger.decisions.map((decision) => decision.action),
      programGraphLandscapeCount: programGraphLandscapes.length,
      programGraphLandscapeStatuses: programGraphLandscapes.map((summary) => summary.effectiveStatus),
      programGraphLandscapeConflictCounts: programGraphLandscapes.map((summary) => summary.summary.conflicts.length),
      agentRunStepCount: agentRun.steps.length,
      agentRunArtifactStatus: agentRun.artifacts[0]?.status,
      candidateCount: agentRun.candidates.length,
      candidateVersionCount: agentRun.candidates.reduce((sum, candidate) => sum + candidate.versions.length, 0),
      candidateOpenFindingCount: agentRun.candidates.reduce((sum, candidate) => sum + candidate.openFindings.length, 0),
      candidateCurrentVersion: Math.max(...agentRun.candidates.map((candidate) => candidate.currentVersion?.version || 0)),
      candidateActionCount: agentRun.candidateActions.length,
      candidateActionStatuses: agentRun.candidateActions.map((action) => action.status),
      candidateActionRoutes: agentRun.candidateActions.map((action) => action.route),
      candidateActionEventTypes: agentRun.candidateActions.flatMap((action) => action.events.map((event) => event.eventType)),
      candidateRetrievalActionCount: candidateRetrievalRun.candidateActions.length,
      candidateRetrievalActionStatuses: candidateRetrievalRun.candidateActions.map((action) => action.status),
      candidateRetrievalReturnCount: candidateRetrievalRun.candidateActions.filter((action) => action.retrievalReturn).length,
      candidateRegenerationReturnCount: candidateRetrievalRun.candidateActions.filter((action) => action.regenerationReturn).length,
      candidateRetrievalSourceSpanCounts: candidateRetrievalRun.candidateActions.map((action) => action.retrievalReturn?.sourceSpanIds.length || 0),
      candidateRetrievalToolInvocationCounts: candidateRetrievalRun.candidateActions.map((action) => action.retrievalReturn?.toolInvocationIds.length || 0),
      candidateRetrievalWorkflowStatuses: candidateRetrievalRun.workflowStages.slice(0, 2).map((stage) => stage.status),
      candidateRetrievalContextBound: candidateRetrievalRun.contextManifests.some((manifest) => manifest.context?.candidateAction?.actionId === candidateRetrievalRun.candidateActions[0]?.id),
      candidateRegenerationVersionCount: candidateRetrievalRun.candidates[0]?.versions.length || 0,
      candidateRegenerationOpenFindingCount: candidateRetrievalRun.candidates[0]?.openFindings.length || 0,
      candidateRegenerationVerificationHashes: candidateRetrievalRun.candidateActions.map((action) => action.regenerationReturn?.verificationHash).filter(Boolean),
      candidateReplanActionCount: candidateReplanRun.candidateActions.length,
      candidateReplanActionStatuses: candidateReplanRun.candidateActions.map((action) => action.status),
      candidateReplanReturnCount: candidateReplanRun.candidateActions.filter((action) => action.replanReturn).length,
      candidateReplanGenerationReturnCount: candidateReplanRun.candidateActions.filter((action) => action.replanGenerationReturn).length,
      candidateReplanDecisionStatuses: candidateReplanRun.candidateActions.map((action) => action.replanReturn?.decision?.decision).filter(Boolean),
      candidateReplanVersionCount: candidateReplanRun.candidates[0]?.versions.length || 0,
      candidateReplanOpenFindingCount: candidateReplanRun.candidates[0]?.openFindings.length || 0,
      candidateReplanReplacementStages: candidateReplanRun.candidates[0]?.currentVersion?.content?.stages?.map((stage) => stage.id) || [],
      candidateReplanRunStatus: candidateReplanRun.run.status,
      candidateReplanWorkflowStatuses: candidateReplanRun.workflowStages.slice(0, 2).map((stage) => stage.status),
      candidateReplanPermissionExpansionFlags: candidateReplanRun.candidateActions.map((action) => action.replanReturn?.plan?.invariants?.permissionExpansionAllowed).filter((value) => value != null),
      candidateCriticalActionCount: candidateCriticalRun.candidateActions.length,
      candidateCriticalActionStatuses: candidateCriticalRun.candidateActions.map((action) => action.status),
      candidateCriticalReturnCount: candidateCriticalRun.candidateActions.filter((action) => action.criticalGenerationReturn).length,
      candidateCriticalVersionCount: candidateCriticalRun.candidates[0]?.versions.length || 0,
      candidateCriticalOpenFindingCount: candidateCriticalRun.candidates[0]?.openFindings.length || 0,
      candidateCriticalFlawedMarkerPresent: Object.hasOwn(candidateCriticalRun.candidates[0]?.currentVersion?.content || {}, "flawedMarker"),
      candidateCriticalFullReplacementMarker: candidateCriticalRun.candidates[0]?.currentVersion?.changedFields?.[0] || null,
      candidateCriticalRunStatus: candidateCriticalRun.run.status,
      candidateCriticalWorkflowStatuses: candidateCriticalRun.workflowStages.slice(0, 2).map((stage) => stage.status),
      candidateEvidenceActionCount: candidateEvidenceRun.candidateActions.length,
      candidateEvidenceActionStatuses: candidateEvidenceRun.candidateActions.map((action) => action.status),
      candidateEvidenceReturnCount: candidateEvidenceRun.candidateActions.filter((action) => action.criticalGenerationReturn).length,
      candidateEvidenceReplanReturnCount: candidateEvidenceRun.candidateActions.filter((action) => action.replanReturn).length,
      candidateEvidenceReplanGenerationReturnCount: candidateEvidenceRun.candidateActions.filter((action) => action.replanGenerationReturn).length,
      candidateEvidenceRetrievalReturnCount: candidateEvidenceRun.candidateActions.filter((action) => action.retrievalReturn).length,
      candidateEvidenceRegenerationReturnCount: candidateEvidenceRun.candidateActions.filter((action) => action.regenerationReturn).length,
      candidateEvidenceVersionCount: candidateEvidenceRun.candidates[0]?.versions.length || 0,
      candidateEvidenceOpenFindingCount: candidateEvidenceRun.candidates[0]?.openFindings.length || 0,
      candidateEvidenceArtifactType: candidateEvidenceRun.candidateActions[0]?.criticalGenerationReturn?.artifactType || null,
      candidateEvidenceSourceSpanIds: candidateEvidenceRun.candidateActions[0]?.criticalGenerationReturn?.sourceSpanIds || [],
      candidateEvidenceReplanArtifactType: candidateEvidenceRun.candidateActions.find((action) => action.replanGenerationReturn)?.replanGenerationReturn?.artifactType || null,
      candidateEvidenceReplanSourceSpanIds: candidateEvidenceRun.candidateActions.find((action) => action.replanGenerationReturn)?.replanGenerationReturn?.sourceSpanIds || [],
      candidateEvidenceRegenerationArtifactType: candidateEvidenceRun.candidateActions.find((action) => action.regenerationReturn)?.regenerationReturn?.artifactType || null,
      candidateEvidenceRegenerationSourceSpanIds: candidateEvidenceRun.candidateActions.find((action) => action.regenerationReturn)?.regenerationReturn?.sourceSpanIds || [],
      candidateEvidenceCurrentSourceSpanIds: candidateEvidenceRun.candidates[0]?.currentVersion?.sourceSpanIds || [],
      candidateEvidenceCurrentCitationStatuses: candidateEvidenceRun.candidates[0]?.currentVersion?.content?.sourceCitations?.map((citation) => citation.assertionStatus) || [],
      candidateEvidenceQuote: candidateEvidenceRun.candidates[0]?.currentVersion?.content?.sourceCitations?.[0]?.quote || null,
      candidateEvidenceSummary: candidateEvidenceRun.candidates[0]?.currentVersion?.content?.summary || null,
      candidateStructuredActionCount: candidateStructuredRun.candidateActions.length,
      candidateStructuredActionStatuses: candidateStructuredRun.candidateActions.map((action) => action.status),
      candidateStructuredReturnCount: candidateStructuredRun.candidateActions.filter((action) => action.criticalGenerationReturn).length,
      candidateStructuredVersionCount: candidateStructuredRun.candidates[0]?.versions.length || 0,
      candidateStructuredOpenFindingCount: candidateStructuredRun.candidates[0]?.openFindings.length || 0,
      candidateStructuredComponentCount: candidateStructuredRun.candidates[0]?.currentVersion?.content?.components?.length || 0,
      candidateStructuredUnknowns: candidateStructuredRun.candidates[0]?.currentVersion?.content?.unknowns || [],
      candidateStructuredCitationStatuses: candidateStructuredRun.candidates[0]?.currentVersion?.content?.citationReports?.map((report) => report.status) || [],
      candidateStructuredReplanActionCount: candidateStructuredReplanRun.candidateActions.length,
      candidateStructuredReplanActionStatuses: candidateStructuredReplanRun.candidateActions.map((action) => action.status),
      candidateStructuredReplanReturnCount: candidateStructuredReplanRun.candidateActions.filter((action) => action.replanReturn).length,
      candidateStructuredReplanGenerationReturnCount: candidateStructuredReplanRun.candidateActions.filter((action) => action.replanGenerationReturn).length,
      candidateStructuredReplanVersionCount: candidateStructuredReplanRun.candidates[0]?.versions.length || 0,
      candidateStructuredReplanOpenFindingCount: candidateStructuredReplanRun.candidates[0]?.openFindings.length || 0,
      candidateStructuredReplanComponentCount: candidateStructuredReplanRun.candidates[0]?.currentVersion?.content?.components?.length || 0,
      candidateStructuredReplanUnknowns: candidateStructuredReplanRun.candidates[0]?.currentVersion?.content?.unknowns || [],
      candidateStructuredRetrievalActionCount: candidateStructuredRetrievalRun.candidateActions.length,
      candidateStructuredRetrievalActionStatuses: candidateStructuredRetrievalRun.candidateActions.map((action) => action.status),
      candidateStructuredRetrievalReturnCount: candidateStructuredRetrievalRun.candidateActions.filter((action) => action.retrievalReturn).length,
      candidateStructuredRegenerationReturnCount: candidateStructuredRetrievalRun.candidateActions.filter((action) => action.regenerationReturn).length,
      candidateStructuredRetrievalVersionCount: candidateStructuredRetrievalRun.candidates[0]?.versions.length || 0,
      candidateStructuredRetrievalOpenFindingCount: candidateStructuredRetrievalRun.candidates[0]?.openFindings.length || 0,
      candidateStructuredRetrievalComponentCount: candidateStructuredRetrievalRun.candidates[0]?.currentVersion?.content?.components?.length || 0,
      candidateStructuredRetrievalUnknowns: candidateStructuredRetrievalRun.candidates[0]?.currentVersion?.content?.unknowns || [],
      candidateStructuredRetrievalSourceSpanIds: candidateStructuredRetrievalRun.candidates[0]?.currentVersion?.sourceSpanIds || [],
      candidateHypothesisActionCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateHypothesis?.id).length,
      candidateHypothesisActionStatuses: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateHypothesis?.id).map((action) => action.status),
      candidateHypothesisReturnCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateHypothesis?.id && action.criticalGenerationReturn).length,
      candidateHypothesisVersionCount: candidateHypothesis?.versions.length || 0,
      candidateHypothesisOpenFindingCount: candidateHypothesis?.openFindings.length || 0,
      candidateHypothesisCausalStatus: candidateHypothesis?.currentVersion?.content?.causalStatus || null,
      candidateHypothesisAssertionStatus: candidateHypothesis?.currentVersion?.content?.assertionStatus || null,
      candidateHypothesisFalsifierCount: candidateHypothesis?.currentVersion?.content?.falsifiers?.length || 0,
      candidateHypothesisReplanActionCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateHypothesisReplan?.id).length,
      candidateHypothesisReplanActionStatuses: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateHypothesisReplan?.id).map((action) => action.status),
      candidateHypothesisReplanReturnCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateHypothesisReplan?.id && action.replanReturn).length,
      candidateHypothesisReplanGenerationReturnCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateHypothesisReplan?.id && action.replanGenerationReturn).length,
      candidateHypothesisReplanVersionCount: candidateHypothesisReplan?.versions.length || 0,
      candidateHypothesisReplanOpenFindingCount: candidateHypothesisReplan?.openFindings.length || 0,
      candidateHypothesisReplanCausalStatus: candidateHypothesisReplan?.currentVersion?.content?.causalStatus || null,
      candidateProposalRepairActionCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateProposalRepair?.id).length,
      candidateProposalRepairActionStatuses: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateProposalRepair?.id).map((action) => action.status),
      candidateProposalRepairReturnCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateProposalRepair?.id && action.criticalGenerationReturn).length,
      candidateProposalRepairVersionCount: candidateProposalRepair?.versions.length || 0,
      candidateProposalRepairOpenFindingCount: candidateProposalRepair?.openFindings.length || 0,
      candidateProposalRepairExecutionAuthority: candidateProposalRepair?.currentVersion?.content?.executionAuthority || null,
      candidateProposalRepairVariable: candidateProposalRepair?.currentVersion?.content?.experiment?.change?.variable || null,
      candidateProposalReplanActionCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateProposalReplan?.id).length,
      candidateProposalReplanActionStatuses: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateProposalReplan?.id).map((action) => action.status),
      candidateProposalReplanReturnCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateProposalReplan?.id && action.replanReturn).length,
      candidateProposalReplanGenerationReturnCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateProposalReplan?.id && action.replanGenerationReturn).length,
      candidateProposalReplanVersionCount: candidateProposalReplan?.versions.length || 0,
      candidateProposalReplanOpenFindingCount: candidateProposalReplan?.openFindings.length || 0,
      candidateProposalReplanExecutionAuthority: candidateProposalReplan?.currentVersion?.content?.executionAuthority || null,
      candidateProposalReplanTestValue: candidateProposalReplan?.currentVersion?.content?.experiment?.change?.testValue || null,
      candidateProposalRetrievalActionCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateProposalRetrieval?.id).length,
      candidateProposalRetrievalActionStatuses: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateProposalRetrieval?.id).map((action) => action.status),
      candidateProposalRetrievalReturnCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateProposalRetrieval?.id && action.retrievalReturn).length,
      candidateProposalRegenerationReturnCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateProposalRetrieval?.id && action.regenerationReturn).length,
      candidateProposalRetrievalVersionCount: candidateProposalRetrieval?.versions.length || 0,
      candidateProposalRetrievalOpenFindingCount: candidateProposalRetrieval?.openFindings.length || 0,
      candidateProposalRetrievalExecutionAuthority: candidateProposalRetrieval?.currentVersion?.content?.executionAuthority || null,
      candidateProposalRetrievalAutomaticDesignChange: candidateProposalRetrieval?.currentVersion?.content?.retrievalSupport?.automaticDesignChange,
      candidateProposalRetrievalSourceSpanIds: candidateProposalRetrieval?.currentVersion?.sourceSpanIds || [],
      candidateProposalRetrievalReturnBound: literatureStageRun.candidateActions.find((action) => action.candidateId === candidateProposalRetrieval?.id && action.regenerationReturn)?.regenerationReturn?.generatorRoutingDecisionId === literatureStageRun.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === literatureStageRun.candidateActions.find((action) => action.candidateId === candidateProposalRetrieval?.id && action.regenerationReturn)?.id)?.id,
      candidateResultAnalysisRepairActionCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateResultAnalysisRepair?.id).length,
      candidateResultAnalysisRepairActionStatuses: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateResultAnalysisRepair?.id).map((action) => action.status),
      candidateResultAnalysisRepairReturnCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateResultAnalysisRepair?.id && action.criticalGenerationReturn).length,
      candidateResultAnalysisRepairVersionCount: candidateResultAnalysisRepair?.versions.length || 0,
      candidateResultAnalysisRepairOpenFindingCount: candidateResultAnalysisRepair?.openFindings.length || 0,
      candidateResultAnalysisRepairProposalCandidateId: candidateResultAnalysisRepair?.currentVersion?.content?.proposalCandidateId || null,
      candidateResultAnalysisRepairExperimentResultId: candidateResultAnalysisRepair?.currentVersion?.content?.experimentResultId || null,
      candidateResultAnalysisRepairObservedValue: candidateResultAnalysisRepair?.currentVersion?.content?.observedValue,
      candidateResultAnalysisRepairSourceCandidateUsed: candidateResultAnalysisRepair?.currentVersion?.content?.sourceCandidateContentUsed,
      candidateResultAnalysisRepairFormalResultModified: candidateResultAnalysisRepair?.currentVersion?.content?.authoritativeInputBinding?.formalResultModified,
      candidateResultAnalysisRepairReturnBound: literatureStageRun.candidateActions.find((action) => action.candidateId === candidateResultAnalysisRepair?.id && action.criticalGenerationReturn)?.criticalGenerationReturn?.generatorRoutingDecisionId === literatureStageRun.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === literatureStageRun.candidateActions.find((action) => action.candidateId === candidateResultAnalysisRepair?.id && action.criticalGenerationReturn)?.id)?.id,
      candidateResultAnalysisReplanActionCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateResultAnalysisReplan?.id).length,
      candidateResultAnalysisReplanActionStatuses: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateResultAnalysisReplan?.id).map((action) => action.status),
      candidateResultAnalysisReplanReturnCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateResultAnalysisReplan?.id && action.replanReturn).length,
      candidateResultAnalysisReplanGenerationReturnCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateResultAnalysisReplan?.id && action.replanGenerationReturn).length,
      candidateResultAnalysisReplanVersionCount: candidateResultAnalysisReplan?.versions.length || 0,
      candidateResultAnalysisReplanOpenFindingCount: candidateResultAnalysisReplan?.openFindings.length || 0,
      candidateResultAnalysisReplanObservedValue: candidateResultAnalysisReplan?.currentVersion?.content?.observedValue,
      candidateResultAnalysisReplanSourceCandidateUsed: candidateResultAnalysisReplan?.currentVersion?.content?.sourceCandidateContentUsed,
      candidateResultAnalysisReplanReturnBound: literatureStageRun.candidateActions.find((action) => action.candidateId === candidateResultAnalysisReplan?.id && action.replanGenerationReturn)?.replanGenerationReturn?.generatorRoutingDecisionId === literatureStageRun.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === literatureStageRun.candidateActions.find((action) => action.candidateId === candidateResultAnalysisReplan?.id && action.replanGenerationReturn)?.id)?.id,
      candidateResultAnalysisRetrievalActionCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateResultAnalysisRetrieval?.id).length,
      candidateResultAnalysisRetrievalActionStatuses: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateResultAnalysisRetrieval?.id).map((action) => action.status),
      candidateResultAnalysisRetrievalReturnCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateResultAnalysisRetrieval?.id && action.retrievalReturn).length,
      candidateResultAnalysisRegenerationReturnCount: literatureStageRun.candidateActions.filter((action) => action.candidateId === candidateResultAnalysisRetrieval?.id && action.regenerationReturn).length,
      candidateResultAnalysisRetrievalVersionCount: candidateResultAnalysisRetrieval?.versions.length || 0,
      candidateResultAnalysisRetrievalOpenFindingCount: candidateResultAnalysisRetrieval?.openFindings.length || 0,
      candidateResultAnalysisRetrievalObservedValue: candidateResultAnalysisRetrieval?.currentVersion?.content?.observedValue,
      candidateResultAnalysisRetrievalClassification: candidateResultAnalysisRetrieval?.currentVersion?.content?.classification || null,
      candidateResultAnalysisRetrievalSourceSpanIds: candidateResultAnalysisRetrieval?.currentVersion?.sourceSpanIds || [],
      candidateResultAnalysisRetrievalFormalResultModified: candidateResultAnalysisRetrieval?.currentVersion?.content?.retrievalSupport?.formalResultModified,
      candidateResultAnalysisRetrievalConclusionIntroduced: candidateResultAnalysisRetrieval?.currentVersion?.content?.retrievalSupport?.scientificConclusionIntroducedByRetrieval,
      candidateResultAnalysisRetrievalReturnBound: literatureStageRun.candidateActions.find((action) => action.candidateId === candidateResultAnalysisRetrieval?.id && action.regenerationReturn)?.regenerationReturn?.generatorRoutingDecisionId === literatureStageRun.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === literatureStageRun.candidateActions.find((action) => action.candidateId === candidateResultAnalysisRetrieval?.id && action.regenerationReturn)?.id)?.id,
      candidateHypothesisRetrievalActionCount: candidateHypothesisRetrievalRun.candidateActions.filter((action) => action.candidateId === candidateHypothesisRetrieval?.id).length,
      candidateHypothesisRetrievalActionStatuses: candidateHypothesisRetrievalRun.candidateActions.filter((action) => action.candidateId === candidateHypothesisRetrieval?.id).map((action) => action.status),
      candidateHypothesisRetrievalReturnCount: candidateHypothesisRetrievalRun.candidateActions.filter((action) => action.candidateId === candidateHypothesisRetrieval?.id && action.retrievalReturn).length,
      candidateHypothesisRegenerationReturnCount: candidateHypothesisRetrievalRun.candidateActions.filter((action) => action.candidateId === candidateHypothesisRetrieval?.id && action.regenerationReturn).length,
      candidateHypothesisRetrievalVersionCount: candidateHypothesisRetrieval?.versions.length || 0,
      candidateHypothesisRetrievalOpenFindingCount: candidateHypothesisRetrieval?.openFindings.length || 0,
      candidateHypothesisRetrievalCausalStatus: candidateHypothesisRetrieval?.currentVersion?.content?.causalStatus || null,
      candidateHypothesisRetrievalCausalVariableIntroduced: candidateHypothesisRetrieval?.currentVersion?.content?.retrievalSupport?.causalVariableIntroduced,
      candidateGeneratorProfileCount: candidateGeneratorProfiles.length,
      chemistryModelPredictionCount: chemistryModelPredictions.length,
      chemistryModelPredictionStatuses: chemistryModelPredictions.map((prediction) => prediction.status),
      chemistryModelEvaluationCaseCount: chemistryModelAudit.cases.length,
      chemistryModelEvaluationRunStatuses: chemistryModelAudit.runs.map((run) => run.status),
      chemistryModelEvaluationSetStatuses: chemistryModelAudit.sets.map((set) => set.status),
      workflowAdvanceEventCount: workflowAdvanceEvents.length,
      workflowAdvanceActions: workflowAdvanceEvents.map((event) => event.action),
      researchModeEvaluationCaseCount: researchModeEvaluationAudit.cases.length,
      researchModeEvaluationRunStatuses: researchModeEvaluationAudit.runs.map((run) => run.status),
      researchModeEvaluationSetStatuses: researchModeEvaluationAudit.sets.map((set) => set.status),
      researchModeEvaluationCoverage: researchModeEvaluationAudit.sets.at(-1)?.modeCoverage || {},
      anthropicProfileEvaluationStatuses: modelProviderProfiles.filter((profile) => profile.protocol === "anthropic-messages").map((profile) => profile.evaluationStatus),
      modelProviderAdapterEvaluationStatuses: modelProviderAdapterEvaluations.map((evaluation) => evaluation.status),
      candidateGeneratorProfileIds: candidateGeneratorProfiles.map((profile) => profile.profileId),
      candidateGeneratorDecisionProfiles: [...candidateRetrievalRun.candidateGeneratorRoutingDecisions, ...candidateReplanRun.candidateGeneratorRoutingDecisions, ...candidateCriticalRun.candidateGeneratorRoutingDecisions, ...candidateEvidenceRun.candidateGeneratorRoutingDecisions, ...candidateStructuredRun.candidateGeneratorRoutingDecisions, ...candidateStructuredReplanRun.candidateGeneratorRoutingDecisions, ...candidateStructuredRetrievalRun.candidateGeneratorRoutingDecisions, ...literatureStageRun.candidateGeneratorRoutingDecisions, ...candidateHypothesisRetrievalRun.candidateGeneratorRoutingDecisions].map((decision) => decision.selectedProfileId),
      candidateGeneratorFallbackFlags: [...candidateRetrievalRun.candidateGeneratorRoutingDecisions, ...candidateReplanRun.candidateGeneratorRoutingDecisions, ...candidateCriticalRun.candidateGeneratorRoutingDecisions, ...candidateEvidenceRun.candidateGeneratorRoutingDecisions, ...candidateStructuredRun.candidateGeneratorRoutingDecisions, ...candidateStructuredReplanRun.candidateGeneratorRoutingDecisions, ...candidateStructuredRetrievalRun.candidateGeneratorRoutingDecisions, ...literatureStageRun.candidateGeneratorRoutingDecisions, ...candidateHypothesisRetrievalRun.candidateGeneratorRoutingDecisions].map((decision) => decision.fallbackAllowed),
      candidateGeneratorReturnBindings: [candidateRetrievalRun.candidateActions[0]?.regenerationReturn?.generatorRoutingDecisionId === candidateRetrievalRun.candidateGeneratorRoutingDecisions[0]?.id, candidateReplanRun.candidateActions[0]?.replanGenerationReturn?.generatorRoutingDecisionId === candidateReplanRun.candidateGeneratorRoutingDecisions[0]?.id, candidateCriticalRun.candidateActions[0]?.criticalGenerationReturn?.generatorRoutingDecisionId === candidateCriticalRun.candidateGeneratorRoutingDecisions[0]?.id, candidateEvidenceRun.candidateActions[0]?.criticalGenerationReturn?.generatorRoutingDecisionId === candidateEvidenceRun.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateEvidenceRun.candidateActions[0]?.id)?.id, candidateEvidenceRun.candidateActions.find((action) => action.replanGenerationReturn)?.replanGenerationReturn?.generatorRoutingDecisionId === candidateEvidenceRun.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateEvidenceRun.candidateActions.find((action) => action.replanGenerationReturn)?.id)?.id, candidateEvidenceRun.candidateActions.find((action) => action.regenerationReturn)?.regenerationReturn?.generatorRoutingDecisionId === candidateEvidenceRun.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateEvidenceRun.candidateActions.find((action) => action.regenerationReturn)?.id)?.id, candidateStructuredRun.candidateActions[0]?.criticalGenerationReturn?.generatorRoutingDecisionId === candidateStructuredRun.candidateGeneratorRoutingDecisions[0]?.id, candidateStructuredReplanRun.candidateActions[0]?.replanGenerationReturn?.generatorRoutingDecisionId === candidateStructuredReplanRun.candidateGeneratorRoutingDecisions[0]?.id, candidateStructuredRetrievalRun.candidateActions[0]?.regenerationReturn?.generatorRoutingDecisionId === candidateStructuredRetrievalRun.candidateGeneratorRoutingDecisions[0]?.id, literatureStageRun.candidateActions.find((action) => action.candidateId === candidateHypothesis?.id && action.criticalGenerationReturn)?.criticalGenerationReturn?.generatorRoutingDecisionId === literatureStageRun.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === literatureStageRun.candidateActions.find((action) => action.candidateId === candidateHypothesis?.id && action.criticalGenerationReturn)?.id)?.id, literatureStageRun.candidateActions.find((action) => action.candidateId === candidateHypothesisReplan?.id && action.replanGenerationReturn)?.replanGenerationReturn?.generatorRoutingDecisionId === literatureStageRun.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === literatureStageRun.candidateActions.find((action) => action.candidateId === candidateHypothesisReplan?.id && action.replanGenerationReturn)?.id)?.id, candidateHypothesisRetrievalRun.candidateActions.find((action) => action.candidateId === candidateHypothesisRetrieval?.id && action.regenerationReturn)?.regenerationReturn?.generatorRoutingDecisionId === candidateHypothesisRetrievalRun.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === candidateHypothesisRetrievalRun.candidateActions.find((action) => action.candidateId === candidateHypothesisRetrieval?.id && action.regenerationReturn)?.id)?.id, literatureStageRun.candidateActions.find((action) => action.candidateId === candidateProposalRepair?.id && action.criticalGenerationReturn)?.criticalGenerationReturn?.generatorRoutingDecisionId === literatureStageRun.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === literatureStageRun.candidateActions.find((action) => action.candidateId === candidateProposalRepair?.id && action.criticalGenerationReturn)?.id)?.id, literatureStageRun.candidateActions.find((action) => action.candidateId === candidateProposalReplan?.id && action.replanGenerationReturn)?.replanGenerationReturn?.generatorRoutingDecisionId === literatureStageRun.candidateGeneratorRoutingDecisions.find((decision) => decision.actionId === literatureStageRun.candidateActions.find((action) => action.candidateId === candidateProposalReplan?.id && action.replanGenerationReturn)?.id)?.id],
      teamPlanCount: agentRun.teamPlans.length,
      teamTaskCount: agentRun.teamPlans.reduce((sum, plan) => sum + plan.tasks.length, 0),
      teamHandoffCount: agentRun.teamPlans.reduce((sum, plan) => sum + plan.handoffs.length, 0),
      teamReturnCount: agentRun.teamPlans.reduce((sum, plan) => sum + plan.returns.length, 0),
      teamAttemptCount: agentRun.teamPlans.reduce((sum, plan) => sum + plan.attempts.length, 0),
      teamMergeVerificationCount: agentRun.teamPlans.reduce((sum, plan) => sum + plan.mergeVerifications.length, 0),
      teamCancellationCount: agentRun.teamPlans.reduce((sum, plan) => sum + plan.cancellationRequests.length, 0),
      teamRetryDecisionCount: agentRun.teamPlans.reduce((sum, plan) => sum + plan.retryDecisions.length, 0),
      teamMergeVerificationStatuses: agentRun.teamPlans.flatMap((plan) => plan.mergeVerifications.map((verification) => verification.status)),
      playbookContextManifestIds: [...new Set(agentRun.contextManifests.flatMap((manifest) => manifest.playbookItemIds || []))],
      entropyAuditCount: agentRun.entropyAudits.length,
      entropyAuditStatuses: agentRun.entropyAudits.map((audit) => audit.status),
      entropyCleanupCount: agentRun.entropyCleanupActions.length,
      humanInterventionCount: agentRun.humanInterventions.length,
      avoidableInterventionCount: agentRun.humanInterventions.filter((intervention) => intervention.avoidable).length,
      completionCount: agentRun.completions.length,
      completionEligible: agentRun.completions.at(-1)?.eligible || false,
      completionOutcome: agentRun.completions.at(-1)?.outcome || null,
      episodePackageCount: agentRun.episodePackages.length,
      harnessEpisodeCaseCount: episodeEvaluations.cases.length,
      harnessEpisodeRunCount: episodeEvaluations.runs.length,
      harnessEpisodeSetCount: episodeEvaluations.sets.length,
      harnessEpisodeSetStatuses: episodeEvaluations.sets.map((set) => set.status),
      harnessEpisodeExternalCalls: episodeEvaluations.runs.map((run) => run.externalCalls),
      harnessEpisodeCohortCount: episodeEvaluations.eligibleCohorts.length,
      agentRunTransitionStates: agentRun.transitions.map((transition) => transition.toState),
      agentFailureAttributionCount: agentRun.failureAttributions.length,
      agentFailureAttributionVersions: agentRun.failureAttributions.map((failure) => failure.attributionVersion),
      agentFailureEvidenceVersions: agentRun.failureAttributions.map((failure) => failure.evidenceContractVersion),
      agentFailureEvidenceHashes: agentRun.failureAttributions.map((failure) => failure.evidenceHash),
      agentFailureDiagnosticLevels: agentRun.failureAttributions.map((failure) => failure.diagnosticSideEffectLevel),
      agentRecoveryAttemptCount: agentRun.recoveryAttempts.length,
      agentRecoveryAction: agentRun.recoveryAttempts[0]?.action,
      agentLatestRecoveryAction: agentRun.recoveryAttempts.at(-1)?.action,
      agentCapabilityManifestAuthorizationCount: agentRun.contextManifests.find((manifest) => manifest.id === process.env.TEST_CAPABILITY_MANIFEST_ID)?.capabilityAuthorizationIds.length,
      agentCapabilityManifestLoadCount: agentRun.contextManifests.find((manifest) => manifest.id === process.env.TEST_CAPABILITY_MANIFEST_ID)?.capabilityLoadIds.length,
      agentSandboxStatus: agentSecurity.sandboxes.find((sandbox) => sandbox.id === process.env.TEST_SANDBOX_ID)?.status,
      agentTokenStatus: agentSecurity.tokens[0]?.status,
      agentSecurityEventCount: agentSecurity.events.length,
      retrievalEvaluationCaseCount: retrievalEvaluations.cases.length,
      retrievalEvaluationRunCount: retrievalEvaluations.runs.length,
      retrievalEvaluationStatus: retrievalEvaluations.runs[0]?.status,
      providerCircuitState: providerCircuit.states[0]?.state,
      providerCircuitEventCount: providerCircuit.events.length,
      recoveryJobStatuses: recoveryJobs.jobs.map((job) => job.status),
      recoveryJobEventCount: recoveryJobs.events.length,
      recoveryCheckpointCount: recoveryJobs.checkpoints.length,
      deadLetterResolutionCount: recoveryJobs.resolutions.length,
        capabilityRequestStatuses: capabilityDiscovery.requests.map((request) => request.status),
        capabilityDecisionCount: capabilityDiscovery.decisions.length,
      capabilityDiscoveryEventCount: capabilityDiscovery.events.length,
      capabilityAuthorizationStatuses: capabilityDiscovery.authorizations.map((authorization) => authorization.status),
      capabilityLoadStatuses: capabilityDiscovery.loads.map((load) => load.status),
      capabilityLifecycleTypes: capabilityDiscovery.lifecycleEvents.map((event) => event.eventType),
      workerInvocationCount: workerInvocations.length,
      workerInvocationStatus: workerInvocations[0]?.status,
      memoryEffectiveStatuses: agentRun.memoryItems.map((memory) => memory.effectiveStatus),
      memoryLifecycleEventTypes: agentRun.memoryEvents.map((event) => event.eventType),
      memoryManifestCount: agentRun.memoryManifests.length,
      memoryManifestStatuses: agentRun.memoryManifests.map((manifest) => manifest.effectiveStatus),
      memoryManifestDecisionActions: agentRun.memoryManifests.map((manifest) => manifest.decision?.action).filter(Boolean),
      memoryManifestVersions: agentRun.memoryManifests.map((manifest) => manifest.manifestVersion),
      memoryManifestRetrievalModes: agentRun.memoryManifests.map((manifest) => manifest.retrievalSelection?.mode).filter(Boolean),
      memoryManifestDenseFallbackReasons: agentRun.memoryManifests.map((manifest) => manifest.retrievalSelection?.denseFallbackReason).filter(Boolean),
      memoryManifestRetrievalSelectionHashes: agentRun.memoryManifests.map((manifest) => manifest.retrievalSelectionHash).filter(Boolean),
      memoryManifestRawQueryStoredFlags: agentRun.memoryManifests.map((manifest) => JSON.stringify(manifest.retrievalSelection || {}).includes("Manifest overflow fixture 1")),
      memoryManifestDenseApprovalIds: agentRun.memoryManifests.map((manifest) => manifest.retrievalSelection?.profile?.approvalId).filter(Boolean),
      workerContextManifestCount: agentRun.contextManifests.filter((manifest) => manifest.executionKind === "worker" && manifest.manifestVersion === "context-manifest-v2").length,
      workerContextWithMemoryCount: agentRun.contextManifests.filter((manifest) => manifest.executionKind === "worker" && manifest.manifestVersion === "context-manifest-v2" && manifest.memoryManifestId).length,
      memoryVerificationCount: agentRun.memoryVerifications.length,
      memoryPromotionDecisionCount: agentRun.memoryPromotionDecisions.length,
      userPreferenceCommandActions: userPreferenceLedger.commands.map((command) => command.action),
      userPreferenceStatuses: userPreferenceLedger.preferences.map((memory) => memory.effectiveStatus),
      conversationMessageCount: conversationLedger.messages.length,
      conversationMessageHiddenReasoningFlags: conversationLedger.messages.map((message) => message.hiddenReasoningIncluded),
      conversationIntakeCount: conversationLedger.intakes.length,
      conversationLatestStatus: conversationLedger.intakes.at(-1)?.latestEvent?.status,
      conversationEventTypes: conversationLedger.intakes.at(-1)?.events.map((event) => event.eventType) || [],
      ocrRunCount: ocrLedger.runs.length,
      ocrVerificationStatuses: ocrLedger.verifications.map((verification) => verification.status),
      ocrEvaluationRunStatuses: ocrLedger.evaluationRuns.map((evaluation) => evaluation.status),
      ocrEvaluationSetStatuses: ocrLedger.evaluationSets.map((set) => set.status),
      ocrDeploymentActions: ocrLedger.deployments.map((deployment) => deployment.action),
      ocrSourceDecisionActions: ocrLedger.decisions.map((decision) => decision.decision),
      ocrRestartSearchPages: ocrRestartSearch.results.map((result) => result.pageNumber),
      ocrRestartExtractionSource: ocrRestartSpan.sourceSpan.extractionSource,
      ocrRestartRunId: ocrRestartSpan.sourceSpan.ocrRunId,
      memoryRelationCount: agentRun.memoryRelations.length,
      memoryRelationTypes: agentRun.memoryRelations.map((relation) => relation.relationshipType),
      memoryManifestRelationshipHashes: agentRun.memoryManifests.map((manifest) => manifest.relationshipHash),
      embeddingProfileCount: embeddingRuntime.profiles.length,
      embeddingEvaluationStatuses: embeddingRuntime.evaluations.map((evaluation) => evaluation.status),
      embeddingEvaluationKinds: agentRun.embeddingEvaluations.map((evaluation) => evaluation.evaluationKind),
      embeddingEvaluationCaseCount: agentRun.embeddingEvaluationCases.length,
      embeddingEvaluationCaseSplits: agentRun.embeddingEvaluationCases.map((evaluationCase) => evaluationCase.split),
      embeddingEvaluationSetCount: agentRun.embeddingEvaluationSets.length,
      embeddingEvaluationSetStatuses: agentRun.embeddingEvaluationSets.map((set) => set.status),
      graphQueryAuditCount: agentRunAfterFusionAudit.graphQueryAudits.length,
      graphQueryNodeCount: agentRunAfterFusionAudit.graphQueryAudits[0]?.returnedNodeIds.length || 0,
      graphQueryEdgeCount: agentRunAfterFusionAudit.graphQueryAudits[0]?.returnedEdgeIds.length || 0,
      graphNodeCount: agentRun.graphNodes.length,
      graphEdgeCount: agentRun.graphEdges.length,
      graphEvaluationCaseCount: agentRun.graphEvaluationCases.length,
      graphEvaluationRunCount: agentRun.graphEvaluationRuns.length,
      graphEvaluationStatuses: agentRun.graphEvaluationRuns.map((run) => run.status),
      retrievalFusionAuditCreated: fusionAudit.created,
      retrievalFusionAuditCount: agentRunAfterFusionAudit.retrievalFusionAudits.length,
      retrievalFusionAuditChannels: agentRunAfterFusionAudit.retrievalFusionAudits[0]?.channels,
      retrievalFusionAuditChannelSets: agentRunAfterFusionAudit.retrievalFusionAudits.map((audit) => audit.channels),
      fusionVerificationCount: agentRunAfterFusionAudit.fusionVerifications.length,
      fusionVerificationStatuses: agentRunAfterFusionAudit.fusionVerifications.map((verification) => verification.status),
      providerRoutingDecisionCount: agentRunAfterFusionAudit.providerRoutingDecisions.length,
      providerRoutingDecisionStatuses: agentRunAfterFusionAudit.providerRoutingDecisions.map((decision) => decision.status),
      providerAttemptEventCount: agentRunAfterFusionAudit.providerAttemptEvents.length,
      providerAttemptEventTypes: agentRunAfterFusionAudit.providerAttemptEvents.map((event) => event.eventType),
      providerAttemptProfileIds: agentRunAfterFusionAudit.providerAttemptEvents.map((event) => event.profileId),
      providerAttemptFallbackFlags: agentRunAfterFusionAudit.providerAttemptEvents.map((event) => event.fallback),
      workflowStageCount: agentRunAfterFusionAudit.workflowStages.length,
      workflowStageStatuses: agentRunAfterFusionAudit.workflowStages.map((stage) => stage.status),
      workflowStageVerificationCounts: agentRunAfterFusionAudit.workflowStages.map((stage) => stage.verificationIds.length),
      workflowStageEventCount: agentRunAfterFusionAudit.workflowStageEvents.length,
      literatureStageRunStatuses: literatureStageRun.workflowStages.map((stage) => stage.status),
      literatureStageRunStatus: literatureStageRun.run.status,
      literatureStageRunOutcome: literatureStageRun.run.outcome,
      literatureStageRequirementStatuses: literatureStageRun.requirements.map((requirement) => requirement.status),
      literatureStageCandidateApprovalStatuses: literatureStageRun.scientificCandidateApprovals.map((approval) => approval.status),
      literatureStageCandidateCount: literatureStageRun.candidates.length,
      literatureStageCandidateOpenFindingCount: literatureStageRun.candidates.reduce((sum, candidate) => sum + candidate.openFindings.length, 0),
      literatureStageCompletionReasons: literatureStageRun.completions.at(-1)?.reasons || [],
      literatureStageCompletionEligible: literatureStageRun.completions.at(-1)?.eligible || false,
      literatureStageResourceInventoryHash: literatureStageRun.episodePackages.at(-1)?.manifest.resourceInventory?.hash || null,
      literatureStageEpisodeExportCount: literatureStageRun.episodeExports.length,
      literatureStageEpisodeExportFileCount: literatureStageRun.episodeExports[0]?.fileCount || 0,
      literatureStageEpisodeExportBundleHash: literatureStageRun.episodeExports[0]?.bundleHash || null,
      scientificHandoffCount: literatureStageRun.scientificRunHandoffs.length,
      nextScientificRunStatus: nextScientificRun.run.status,
      nextScientificRunPredecessorId: nextScientificRun.run.proposedState.predecessorRunId,
      nextScientificRunIncomingHandoffCount: nextScientificRun.scientificRunHandoffs.length,
      programExperienceCount: programExperienceItems.length,
      programExperienceStatuses: programExperienceItems.map((item) => item.status),
      programExperienceHelpfulCount: programExperienceItems[0]?.helpfulCount || 0,
      programExperienceEvaluationCounts:programExperienceEvaluationCounts.rows[0],
      programExperienceRunStatuses,
      programExperienceSetStatuses,
      contextDeltaCount: runContextDeltas.length,
      contextDeltaStatuses: runContextDeltas.map((delta) => delta.status),
      runPlaybookItemStatuses: runPlaybookItems.map((item) => item.status),
      contextDeltaEvaluationCaseCount: agentRunAfterFusionAudit.contextDeltaEvaluations.cases.length,
      contextDeltaEvaluationRunStatuses: agentRunAfterFusionAudit.contextDeltaEvaluations.runs.map((run) => run.status),
      contextDeltaEvaluationSetStatuses: agentRunAfterFusionAudit.contextDeltaEvaluations.sets.map((set) => set.status),
      contextDeltaRollbackCount: agentRunAfterFusionAudit.contextDeltaEvaluations.rollbacks.length,
      contextReflectionCount,
      contextBranchStatuses: agentRunAfterFusionAudit.contextBranches.map((branch) => branch.status),
      contextFoldHashes: agentRunAfterFusionAudit.contextFolds.map((fold) => fold.foldHash),
      foldedManifestCount: agentRunAfterFusionAudit.contextManifests.filter((manifest) => manifest.foldedContextIds.length > 0).length,
      contextCheckpointCount: agentRunAfterFusionAudit.contextCheckpoints.length,
      contextResumeCount: agentRunAfterFusionAudit.contextResumeEvents.length,
      resumedManifestCount: agentRunAfterFusionAudit.contextManifests.filter((manifest) => manifest.contextCheckpointId).length,
      contextProcessEvaluationCaseCount: agentRunAfterFusionAudit.contextProcessEvaluationCases.length,
      contextProcessEvaluationRunCount: agentRunAfterFusionAudit.contextProcessEvaluationRuns.length,
      contextProcessEvaluationStatuses: agentRunAfterFusionAudit.contextProcessEvaluationRuns.map((evaluation) => evaluation.status),
      contextProcessEvaluationExecutionModes: agentRunAfterFusionAudit.contextProcessEvaluationRuns.map((evaluation) => evaluation.executionMode),
      contextProcessEvaluationExternalCalls: agentRunAfterFusionAudit.contextProcessEvaluationRuns.map((evaluation) => evaluation.externalCalls),
      contextCompressionRecordCount: agentRunAfterFusionAudit.contextCompressionRecords.length,
      contextCompressionProfileRefs: agentRunAfterFusionAudit.contextCompressionRecords.map((record) => record.profileRef),
      contextCompressionTokenReductions: agentRunAfterFusionAudit.contextCompressionRecords.map((record) => record.tokensBefore - record.tokensAfter),
      contextCompressionProfileCount: Number((await database.query("SELECT COUNT(*)::integer AS count FROM agent_context_compression_profiles")).rows[0].count),
      compressionEvaluationCaseCount: agentRunAfterFusionAudit.compressionEvaluationCases.length,
      compressionEvaluationRunCount: agentRunAfterFusionAudit.compressionEvaluationRuns.length,
      compressionEvaluationSetCount: agentRunAfterFusionAudit.compressionEvaluationSets.length,
      compressionEvaluationStatuses: agentRunAfterFusionAudit.compressionEvaluationRuns.map((evaluation) => evaluation.status),
      compressionEvaluationSetStatuses: agentRunAfterFusionAudit.compressionEvaluationSets.map((set) => set.status),
      compressionProfileDecisionCount: Number((await database.query("SELECT COUNT(*)::integer AS count FROM agent_compression_profile_decisions")).rows[0].count),
      compressionDivergenceCount: agentRunAfterFusionAudit.compressionDivergences.length,
      compressionDivergenceTypes: agentRunAfterFusionAudit.compressionDivergences.map((divergence) => divergence.failureType),
      compressionGuidelineCandidateCount: agentRunAfterFusionAudit.compressionGuidelineCandidates.length,
      compressionGuidelineDecisionCount: agentRunAfterFusionAudit.compressionGuidelineDecisions.length,
      compressionGuidelineCreatedProfileVersions: agentRunAfterFusionAudit.compressionGuidelineDecisions.map((decision) => decision.createdProfileVersion),
      compressionProfileDriftCount: agentRunAfterFusionAudit.compressionProfileDriftEvaluations.length,
      compressionProfileDriftStatuses: agentRunAfterFusionAudit.compressionProfileDriftEvaluations.map((drift) => drift.status),
      compressionProfileMatchedBenchmarkKeys: agentRunAfterFusionAudit.compressionProfileDriftEvaluations.map((drift) => drift.matchedBenchmarkKeys),
      compressionProfileRollbackCount: agentRunAfterFusionAudit.compressionProfileRollbacks.length,
      compressionProfileRollbackTargets: agentRunAfterFusionAudit.compressionProfileRollbacks.map((rollback) => rollback.targetProfileVersion),
      compressionProfileRollbackFreshCompression: agentRunAfterFusionAudit.compressionProfileRollbacks.map((rollback) => rollback.receipt.requiresFreshCompression),
      researchStateSnapshotCount: agentRunAfterFusionAudit.researchStateSnapshots.length,
      researchStateSnapshotRawPayloadFlags: agentRunAfterFusionAudit.researchStateSnapshots.map((snapshot) => snapshot.rawPayloadIncluded),
      conversationCompactionCount: agentRunAfterFusionAudit.conversationCompactionReceipts.length,
      conversationCompactionAuthorityFlags: agentRunAfterFusionAudit.conversationCompactionReceipts.map((receipt) => receipt.platformSummaryAuthoritative),
      conversationCompactionSummaryStoredFlags: agentRunAfterFusionAudit.conversationCompactionReceipts.map((receipt) => receipt.summaryContentStored),
      stateContinuationManifestCount: agentRunAfterFusionAudit.contextManifests.filter((manifest) => manifest.researchStateSnapshotId && manifest.conversationCompactionReceiptId).length,
      agenticPlanCount: agentRunAfterFusionAudit.agenticRetrieval.plans.length,
      agenticPlanIntents: agentRunAfterFusionAudit.agenticRetrieval.plans.map((plan) => plan.intent),
      agenticPlanEventCount: agentRunAfterFusionAudit.agenticRetrieval.events.length,
      agenticRoundCount: agentRunAfterFusionAudit.agenticRetrieval.rounds.length,
      agenticRoundActions: agentRunAfterFusionAudit.agenticRetrieval.rounds.map((round) => round.action),
      agenticRoundQueryHashes: agentRunAfterFusionAudit.agenticRetrieval.rounds.filter((round) => round.planId === process.env.TEST_CONTINUATION_PLAN_ID).map((round) => round.queryHash),
      agenticOutcomeStatuses: agentRunAfterFusionAudit.agenticRetrieval.outcomes.map((outcome) => outcome.status),
      agenticOutcomeRoundCounts: agentRunAfterFusionAudit.agenticRetrieval.outcomes.map((outcome) => outcome.roundCount),
      embeddingApprovalDecisions: embeddingRuntime.approvals.map((approval) => approval.decision),
      embeddingRuntimeReason: embeddingRuntime.reason,
      embeddingRecordCount: embeddingRuntime.embeddingCount,
      embeddingInvalidationCount: embeddingRuntime.invalidationCount,
      denseManifestSelectionEnabled: embeddingRuntime.denseManifestSelectionEnabled,
      vectorIndexBackend: embeddingRuntime.vectorIndexCapability.currentBackend,
      vectorIndexTargetDimensions: embeddingRuntime.vectorIndexCapability.targetDimensions,
      pgvectorAvailable: embeddingRuntime.vectorIndexCapability.pgvector.available,
      pgvectorInstalled: embeddingRuntime.vectorIndexCapability.pgvector.installed,
      vectorIndexActivationAllowed: embeddingRuntime.vectorIndexCapability.activationAllowed,
      vectorIndexReason: embeddingRuntime.vectorIndexCapability.reason,
      replayableMemoryManifestId: agentRun.contextManifests.find((manifest) => manifest.id === process.env.TEST_MEMORY_CONTEXT_ID)?.memoryManifestId,
      auditTypes: state.events.map((event) => event.type),
      deletionBlockedByInheritance
    }));
    await database.closeDatabase();
  `;
  const { stdout } = await run(process.execPath, ["--input-type=module", "-e", script], {
    env: {
      ...process.env,
      DATABASE_URL: testDatabaseUrl,
      REPOSITORY_MODULE_URL: repositoryUrl,
      DATABASE_MODULE_URL: databaseUrl,
      LITERATURE_SERVICE_MODULE_URL: literatureServiceUrl,
      SERVICE_MODULE_URL: serviceUrl,
      AGENT_REPOSITORY_MODULE_URL: agentRepositoryUrl,
      AGENT_SECURITY_REPOSITORY_MODULE_URL: agentSecurityRepositoryUrl,
      AGENT_TOOL_REPOSITORY_MODULE_URL: agentToolRepositoryUrl,
      AGENT_MEMORY_REPOSITORY_MODULE_URL: agentMemoryRepositoryUrl,
      CONVERSATION_REPOSITORY_MODULE_URL: conversationRepositoryUrl,
      OCR_REPOSITORY_MODULE_URL: ocrRepositoryUrl,
      AGENT_WORKER_REPOSITORY_MODULE_URL: agentWorkerRepositoryUrl,
      AGENT_EMBEDDING_REPOSITORY_MODULE_URL: agentEmbeddingRepositoryUrl,
      AGENT_ENVIRONMENT_REPOSITORY_MODULE_URL: agentEnvironmentRepositoryUrl,
      AGENT_VECTOR_INDEX_REPOSITORY_MODULE_URL: agentVectorIndexRepositoryUrl,
      PROGRAM_GRAPH_LANDSCAPE_REPOSITORY_MODULE_URL: programGraphLandscapeRepositoryUrl,
      RETRIEVAL_EVALUATION_REPOSITORY_MODULE_URL: retrievalEvaluationRepositoryUrl,
      RETRIEVAL_FUSION_REPOSITORY_MODULE_URL: retrievalFusionRepositoryUrl,
      AGENT_PLAYBOOK_REPOSITORY_MODULE_URL: agentPlaybookRepositoryUrl,
      CONTEXT_DELTA_REPOSITORY_MODULE_URL: contextDeltaRepositoryUrl,
      PROVIDER_CIRCUIT_REPOSITORY_MODULE_URL: providerCircuitRepositoryUrl,
      RECOVERY_JOB_REPOSITORY_MODULE_URL: recoveryJobRepositoryUrl,
      EPISODE_EVALUATION_SERVICE_MODULE_URL: episodeEvaluationServiceUrl,
      CANDIDATE_GENERATOR_REPOSITORY_MODULE_URL: candidateGeneratorRepositoryUrl,
      CHEMISTRY_MODEL_REPOSITORY_MODULE_URL: chemistryModelRepositoryUrl,
      RESEARCH_MODE_EVALUATION_REPOSITORY_MODULE_URL: researchModeEvaluationRepositoryUrl,
      MODEL_PROVIDER_REGISTRY_REPOSITORY_MODULE_URL: modelProviderRegistryRepositoryUrl,
      MODEL_PROVIDER_EVALUATION_REPOSITORY_MODULE_URL: modelProviderEvaluationRepositoryUrl,
      TEST_PROJECT_ID: created.project.id,
      TEST_PROJECT_NAME: created.project.name,
      TEST_CONNECTED_PROJECT_ID: promotion.project.id,
      TEST_SHARED_PROJECT_ID: sharingProject.project.id,
      TEST_PROGRAM_ID: created.project.programId,
      TEST_HYPOTHESIS_ID: firstHypothesisId,
      TEST_LITERATURE_DOCUMENT_ID: literatureDocument.id,
      TEST_ONLINE_LITERATURE_DOCUMENT_ID: onlineAcquisition.document.id,
      TEST_MODELING_SNAPSHOT_ID: modelingSnapshot.id,
      TEST_BASELINE_PROJECT_ID: baselineProject.project.id,
      TEST_BASELINE_RUN_ID: baselineRun.id,
      TEST_FEEDBACK_PROJECT_ID: feedbackProject.project.id,
      TEST_AGENT_RUN_ID: agentRunId,
      TEST_CONTINUATION_PLAN_ID: continuationPlanRoute.body.plan.id,
      TEST_LITERATURE_STAGE_RUN_ID: literatureStageRunId,
      TEST_CANDIDATE_HYPOTHESIS_ID: candidateHypothesis.id,
      TEST_CANDIDATE_HYPOTHESIS_REPLAN_ID: candidateHypothesisReplan.id,
      TEST_CANDIDATE_PROPOSAL_REPAIR_ID: candidateProposalRepair.id,
      TEST_CANDIDATE_PROPOSAL_REPLAN_ID: candidateProposalReplan.id,
      TEST_CANDIDATE_PROPOSAL_RETRIEVAL_ID: candidateProposalRetrieval.id,
      TEST_CANDIDATE_RESULT_ANALYSIS_REPAIR_ID: candidateResultAnalysisRepair.id,
      TEST_CANDIDATE_RESULT_ANALYSIS_REPLAN_ID: candidateResultAnalysisReplan.id,
      TEST_CANDIDATE_RESULT_ANALYSIS_RETRIEVAL_ID: candidateResultAnalysisRetrieval.id,
      TEST_CANDIDATE_HYPOTHESIS_RETRIEVAL_RUN_ID: candidateHypothesisRetrievalRunId,
      TEST_CANDIDATE_HYPOTHESIS_RETRIEVAL_ID: candidateHypothesisRetrieval.id,
      TEST_NEXT_SCIENTIFIC_RUN_ID: nextScientificRunId,
      TEST_CANDIDATE_RETRIEVAL_RUN_ID: candidateRetrievalRunId,
      TEST_CANDIDATE_REPLAN_RUN_ID: candidateReplanRunId,
      TEST_CANDIDATE_CRITICAL_RUN_ID: candidateCriticalRunId,
      TEST_CANDIDATE_EVIDENCE_RUN_ID: candidateEvidenceRunId,
      TEST_CANDIDATE_STRUCTURED_RUN_ID: candidateStructuredRunId,
      TEST_CANDIDATE_STRUCTURED_REPLAN_RUN_ID: candidateStructuredReplanRunId,
      TEST_CANDIDATE_STRUCTURED_RETRIEVAL_RUN_ID: candidateStructuredRetrievalRunId,
      TEST_SANDBOX_ID: "SBX-INTEGRATION-001",
      TEST_CAPABILITY_MANIFEST_ID: capabilityContextManifest.id,
      TEST_MEMORY_CONTEXT_ID: replayableMemoryContext.id,
      TEST_PROGRAM_EXPERIENCE_ID: programExperienceId,
      TEST_OCR_PROJECT_ID: ocrProject.project.id,
      TEST_OCR_DOCUMENT_ID: ocrDocumentA.id
    }
  });
  const persisted = JSON.parse(stdout.trim());

  assert.equal(persisted.projectId, created.project.id);
  assert.equal(persisted.evidenceTitle, "Durable evidence");
  assert.equal(persisted.reactionTitle, "Matched substrate oxidation");
  assert.equal(persisted.reactionSmiles, "CCO>>CC=O");
  assert.equal(persisted.canonicalReactionSmiles, "CCO>>CC=O");
  assert.equal(persisted.reactionEncodingStatus, "validated");
  assert.match(persisted.chemistryToolkitVersion, /^\d{4}\.\d{2}\.\d+$/);
  assert.deepEqual(
    new Set(persisted.reactionStructureStatuses),
    new Set(["validated", "not_provided"])
  );
  assert.equal(persisted.agentSandboxStatus, "frozen");
  assert.equal(persisted.agentTokenStatus, "revoked");
  assert.equal(persisted.workerInvocationCount, 2);
  assert.equal(persisted.workerInvocationStatus, "limited");
  assert.ok(persisted.memoryEffectiveStatuses.includes("revoked"));
  assert.ok(persisted.memoryEffectiveStatuses.includes("expired"));
  assert.ok(persisted.memoryEffectiveStatuses.includes("superseded"));
  assert.ok(persisted.memoryLifecycleEventTypes.includes("revoked"));
  assert.ok(persisted.memoryLifecycleEventTypes.includes("expired"));
  assert.ok(persisted.memoryManifestCount >= 1);
  assert.ok(persisted.memoryManifestStatuses.includes("approved"));
  assert.ok(persisted.memoryManifestDecisionActions.includes("include-selected"));
  assert.ok(persisted.memoryManifestVersions.includes("memory-manifest-v3"));
  assert.ok(persisted.memoryManifestRetrievalModes.includes("lexical"));
  assert.ok(persisted.memoryManifestRetrievalModes.includes("dense-hybrid"));
  assert.ok(persisted.memoryManifestDenseFallbackReasons.includes("dense-selection-disabled"));
  assert.ok(persisted.memoryManifestRetrievalSelectionHashes.every((value) => typeof value === "string" && value.startsWith("sha256:")));
  assert.ok(persisted.memoryManifestRawQueryStoredFlags.every((value) => value === false));
  assert.ok(persisted.memoryManifestDenseApprovalIds.includes(approvedEmbeddingProfile.approval.id));
  assert.ok(persisted.workerContextManifestCount >= 1);
  assert.equal(persisted.workerContextWithMemoryCount, persisted.workerContextManifestCount);
  assert.equal(persisted.memoryVerificationCount, 1);
  assert.equal(persisted.memoryPromotionDecisionCount, 1);
  assert.deepEqual(persisted.userPreferenceCommandActions, ["remember", "revise", "forget"]);
  assert.deepEqual(persisted.userPreferenceStatuses, ["superseded", "revoked"]);
  assert.ok(persisted.conversationMessageCount >= 8);
  assert.ok(persisted.conversationMessageHiddenReasoningFlags.every((value) => value === false));
  assert.equal(persisted.conversationIntakeCount, 1);
  assert.equal(persisted.conversationLatestStatus, "scientific-review");
  assert.ok(persisted.conversationEventTypes.includes("discovery-blocked"));
  assert.ok(persisted.conversationEventTypes.includes("local-retrieval-completed"));
  assert.equal(persisted.ocrRunCount, 3);
  assert.deepEqual(persisted.ocrVerificationStatuses, ["passed", "passed", "passed"]);
  assert.deepEqual(persisted.ocrEvaluationRunStatuses, ["passed", "passed"]);
  assert.deepEqual(persisted.ocrEvaluationSetStatuses, ["passed"]);
  assert.deepEqual(persisted.ocrDeploymentActions, ["activate"]);
  assert.deepEqual(persisted.ocrSourceDecisionActions, ["approved"]);
  assert.deepEqual(persisted.ocrRestartSearchPages, [1]);
  assert.equal(persisted.ocrRestartExtractionSource, "paddleocr-approved");
  assert.equal(persisted.ocrRestartRunId, ordinaryOcr.run.id);
  assert.ok(persisted.memoryRelationCount >= 2);
  assert.ok(persisted.memoryRelationTypes.includes("contradicts"));
  assert.ok(persisted.memoryRelationTypes.includes("supersedes"));
  assert.ok(persisted.memoryManifestRelationshipHashes.every((value) => typeof value === "string" && value.startsWith("sha256:")));
  assert.equal(persisted.embeddingProfileCount, 2);
  assert.ok(persisted.embeddingEvaluationStatuses.includes("passed"));
  assert.ok(persisted.embeddingEvaluationKinds.includes("run-memory"));
  assert.equal(persisted.embeddingEvaluationCaseCount, 3);
  assert.deepEqual(persisted.embeddingEvaluationCaseSplits, ["held-out", "held-out", "held-out"]);
  assert.equal(persisted.embeddingEvaluationSetCount, 2);
  assert.deepEqual(persisted.embeddingEvaluationSetStatuses, ["passed", "passed"]);
  assert.equal(persisted.graphQueryAuditCount, 4);
  assert.equal(persisted.graphQueryNodeCount, 3);
  assert.equal(persisted.graphQueryEdgeCount, 2);
  assert.ok(persisted.graphNodeCount >= 3);
  assert.ok(persisted.graphEdgeCount >= 2);
  assert.equal(persisted.graphEvaluationCaseCount, 1);
  assert.equal(persisted.graphEvaluationRunCount, 1);
  assert.deepEqual(persisted.graphEvaluationStatuses, ["passed"]);
  assert.equal(persisted.retrievalFusionAuditCreated, true);
  assert.equal(persisted.retrievalFusionAuditCount, 6);
  assert.deepEqual(persisted.retrievalFusionAuditChannels, ["graph"]);
  assert.ok(persisted.retrievalFusionAuditChannelSets.some((channels) => channels.includes("lexical")));
  assert.ok(persisted.retrievalFusionAuditChannelSets.some((channels) => channels.includes("structure")));
  assert.equal(persisted.fusionVerificationCount, 5);
  assert.deepEqual(persisted.fusionVerificationStatuses, ["passed", "passed", "passed", "failed", "passed"]);
  assert.equal(persisted.providerRoutingDecisionCount, 2);
  assert.deepEqual(persisted.providerRoutingDecisionStatuses, ["selected", "selected"]);
  assert.equal(persisted.providerAttemptEventCount, 4);
  assert.deepEqual(persisted.providerAttemptEventTypes, ["started", "failed", "started", "succeeded"]);
  assert.deepEqual(persisted.providerAttemptProfileIds, [
    fallbackPrimaryProfile.profileId,
    fallbackPrimaryProfile.profileId,
    fallbackSecondaryProfile.profileId,
    fallbackSecondaryProfile.profileId
  ]);
  assert.deepEqual(persisted.providerAttemptFallbackFlags, [false, false, true, true]);
  assert.equal(persisted.workflowStageCount, 6);
  assert.deepEqual(persisted.workflowStageStatuses, ["completed", "cancelled", "cancelled", "cancelled", "cancelled", "cancelled"]);
  assert.ok(persisted.workflowStageVerificationCounts[1] >= 1);
  assert.ok(persisted.workflowStageEventCount >= 8);
  assert.deepEqual(persisted.literatureStageRunStatuses, ["completed", "completed", "completed", "completed", "completed", "completed"]);
  assert.equal(persisted.literatureStageRunStatus, "completed");
  assert.equal(persisted.literatureStageRunOutcome, "autonomous_verified_success");
  assert.ok(persisted.literatureStageRequirementStatuses.every((status) => status === "verified"));
  assert.deepEqual(persisted.literatureStageCandidateApprovalStatuses, ["approved", "approved"]);
  assert.equal(persisted.literatureStageCandidateCount, 10);
  assert.equal(persisted.literatureStageCandidateOpenFindingCount, 0);
  assert.equal(persisted.literatureStageCompletionReasons.includes("WORKFLOW_STAGES_INCOMPLETE"), false);
  assert.equal(persisted.literatureStageCompletionEligible, true);
  assert.match(persisted.literatureStageResourceInventoryHash, /^sha256:/);
  assert.equal(persisted.literatureStageEpisodeExportCount, 1);
  assert.equal(persisted.literatureStageEpisodeExportFileCount, 13);
  assert.match(persisted.literatureStageEpisodeExportBundleHash, /^sha256:/);
  assert.equal(persisted.scientificHandoffCount, 1);
  assert.equal(persisted.nextScientificRunStatus, "created");
  assert.equal(persisted.nextScientificRunPredecessorId, literatureStageRunId);
  assert.equal(persisted.nextScientificRunIncomingHandoffCount, 1);
  assert.equal(persisted.programExperienceCount, 1);
  assert.deepEqual(persisted.programExperienceStatuses, ["deprecated"]);
  assert.equal(persisted.programExperienceHelpfulCount, 1);
  assert.deepEqual(persisted.programExperienceEvaluationCounts,{privacy_count:1,case_count:4,activation_count:1,rollback_count:1});
  assert.deepEqual(persisted.programExperienceRunStatuses,["passed","passed","failed","failed"]);
  assert.deepEqual(persisted.programExperienceSetStatuses,["passed","failed"]);
  assert.equal(persisted.contextDeltaCount, 2);
  assert.deepEqual(persisted.contextDeltaStatuses, ["candidate","rolled-back"]);
  assert.ok(persisted.runPlaybookItemStatuses.includes("deprecated"));
  assert.equal(persisted.contextDeltaEvaluationCaseCount, 4);
  assert.deepEqual(persisted.contextDeltaEvaluationRunStatuses, ["passed", "passed", "failed", "failed"]);
  assert.deepEqual(persisted.contextDeltaEvaluationSetStatuses, ["passed", "failed"]);
  assert.equal(persisted.contextDeltaRollbackCount, 1);
  assert.ok(persisted.contextReflectionCount >= 1);
  assert.deepEqual(persisted.contextBranchStatuses, ["folded"]);
  assert.equal(persisted.contextFoldHashes.length, 1);
  assert.match(persisted.contextFoldHashes[0], /^sha256:/);
  assert.equal(persisted.foldedManifestCount, 2);
  assert.equal(persisted.contextCheckpointCount, 3);
  assert.equal(persisted.contextResumeCount, 2);
  assert.equal(persisted.resumedManifestCount, 1);
  assert.equal(persisted.contextProcessEvaluationCaseCount, 1);
  assert.equal(persisted.contextProcessEvaluationRunCount, 1);
  assert.deepEqual(persisted.contextProcessEvaluationStatuses, ["passed"]);
  assert.deepEqual(persisted.contextProcessEvaluationExecutionModes, ["replay-only"]);
  assert.deepEqual(persisted.contextProcessEvaluationExternalCalls, [{ model: 0, tool: 0, worker: 0 }]);
  assert.equal(persisted.contextCompressionRecordCount, 4);
  assert.deepEqual(persisted.contextCompressionProfileRefs, ["literature-observation-v1", "literature-observation-v1", "literature-observation-v2", "literature-observation-v2"]);
  assert.ok(persisted.contextCompressionTokenReductions.every((value) => value > 0));
  assert.equal(persisted.contextCompressionProfileCount, 2);
  assert.equal(persisted.compressionEvaluationCaseCount, 5);
  assert.equal(persisted.compressionEvaluationRunCount, 5);
  assert.equal(persisted.compressionEvaluationSetCount, 2);
  assert.deepEqual(persisted.compressionEvaluationStatuses, ["failed", "passed", "passed", "failed", "passed"]);
  assert.deepEqual(persisted.compressionEvaluationSetStatuses, ["passed", "failed"]);
  assert.equal(persisted.compressionProfileDecisionCount, 1);
  assert.equal(persisted.compressionDivergenceCount, 1);
  assert.deepEqual(persisted.compressionDivergenceTypes, ["UNSUPPORTED_FACT_INTRODUCED"]);
  assert.equal(persisted.compressionGuidelineCandidateCount, 3);
  assert.equal(persisted.compressionGuidelineDecisionCount, 1);
  assert.deepEqual(persisted.compressionGuidelineCreatedProfileVersions, [2]);
  assert.equal(persisted.compressionProfileDriftCount, 1);
  assert.deepEqual(persisted.compressionProfileDriftStatuses, ["failed"]);
  assert.deepEqual(persisted.compressionProfileMatchedBenchmarkKeys, [["literature-condition-001", "literature-condition-002"]]);
  assert.equal(persisted.compressionProfileRollbackCount, 1);
  assert.deepEqual(persisted.compressionProfileRollbackTargets, [1]);
  assert.deepEqual(persisted.compressionProfileRollbackFreshCompression, [true]);
  assert.equal(persisted.researchStateSnapshotCount, 1);
  assert.deepEqual(persisted.researchStateSnapshotRawPayloadFlags, [false]);
  assert.equal(persisted.conversationCompactionCount, 1);
  assert.deepEqual(persisted.conversationCompactionAuthorityFlags, [false]);
  assert.deepEqual(persisted.conversationCompactionSummaryStoredFlags, [false]);
  assert.equal(persisted.stateContinuationManifestCount, 1);
  assert.equal(persisted.agenticPlanCount, 5);
  assert.deepEqual(persisted.agenticPlanIntents, ["exact-conditions", "broad-literature", "broad-literature", "structure-similarity", "broad-literature"]);
  assert.ok(persisted.agenticPlanEventCount >= 1);
  assert.equal(persisted.agenticRoundCount, 5);
  assert.deepEqual(persisted.agenticRoundActions, ["complete", "complete", "complete", "continue", "complete"]);
  assert.equal(new Set(persisted.agenticRoundQueryHashes).size, 2);
  assert.deepEqual(persisted.agenticOutcomeStatuses, ["completed", "completed", "completed", "completed"]);
  assert.deepEqual(persisted.agenticOutcomeRoundCounts, [1, 1, 1, 2]);
  assert.deepEqual(persisted.embeddingApprovalDecisions, ["approved"]);
  assert.equal(persisted.embeddingRuntimeReason, "dense-manifest-selection-disabled");
  assert.equal(persisted.embeddingRecordCount, 5);
  assert.equal(persisted.embeddingInvalidationCount, 1);
  assert.equal(persisted.denseManifestSelectionEnabled, false);
  assert.equal(persisted.vectorIndexBackend, "postgresql-array-exact");
  assert.equal(persisted.vectorIndexTargetDimensions, 3);
  assert.equal(persisted.pgvectorAvailable, false);
  assert.equal(persisted.pgvectorInstalled, false);
  assert.equal(persisted.vectorIndexActivationAllowed, false);
  assert.equal(persisted.vectorIndexReason, "pgvector-extension-unavailable");
  assert.equal(persisted.replayableMemoryManifestId, memoryManifestRoute.body.id);
  assert.ok(persisted.agentSecurityEventCount >= 3);
  assert.ok(persisted.agentFailureAttributionVersions.every((version) => version === "failure-attribution-v2"));
  assert.ok(persisted.agentFailureEvidenceVersions.every((version) => version === "failure-evidence-v1"));
  assert.ok(persisted.agentFailureEvidenceHashes.every((value) => typeof value === "string" && value.startsWith("sha256:")));
  assert.ok(persisted.agentFailureDiagnosticLevels.every((level) => level === "read-only"));
  assert.equal(persisted.retrievalEvaluationCaseCount, 1);
  assert.equal(persisted.retrievalEvaluationRunCount, 1);
  assert.equal(persisted.retrievalEvaluationStatus, "passed");
  assert.equal(persisted.providerCircuitState, "closed");
  assert.ok(persisted.providerCircuitEventCount >= 10);
  assert.deepEqual(new Set(persisted.recoveryJobStatuses), new Set(["completed", "dead-letter"]));
  assert.ok(persisted.recoveryJobEventCount >= 10);
  assert.equal(persisted.recoveryCheckpointCount, 1);
  assert.equal(persisted.deadLetterResolutionCount, 1);
  assert.deepEqual(new Set(persisted.capabilityRequestStatuses), new Set(["policy-eligible", "rejected"]));
  assert.ok(persisted.capabilityDecisionCount >= 6);
  assert.ok(persisted.capabilityDiscoveryEventCount >= 10);
  assert.deepEqual(new Set(persisted.capabilityAuthorizationStatuses), new Set(["authorized"]));
  assert.deepEqual(new Set(persisted.capabilityLoadStatuses), new Set(["loaded"]));
  assert.equal(persisted.capabilityLifecycleTypes.filter((eventType) => eventType === "released").length, 6);
  assert.equal(persisted.agentCapabilityManifestAuthorizationCount, 2);
  assert.equal(persisted.agentCapabilityManifestLoadCount, 2);
  assert.equal(persisted.literatureTitle, "Durable literature source");
  assert.equal(persisted.literatureStatus, "ready");
  assert.equal(persisted.literatureLifecycleStatus, "active");
  assert.equal(persisted.literatureEvidenceReferenceCount, 2);
  assert.match(persisted.literaturePageText, /oxidative addition/);
  assert.deepEqual(
    persisted.literatureSearchPages,
    [1],
    `restart search missed persisted text: ${persisted.literaturePageText}`
  );
  assert.equal(persisted.onlineLiteratureDocumentId, onlineAcquisition.document.id);
  assert.equal(persisted.onlineLiteratureStatus, "ready");
  assert.deepEqual(persisted.onlineLiteratureSearchPages, [1]);
  assert.equal(persisted.sharedDocumentCountAfterRestart, 2);
  assert.equal(persisted.sharedDocumentIdAfterRestart, literatureDocument.id);
  assert.equal(persisted.sharedEvidenceReferenceCountAfterRestart, 2);
  assert.equal(persisted.sharedOnlineDocumentIdAfterRestart, onlineAcquisition.document.id);
  assert.equal(persisted.sharedOnlineEvidenceReferenceCountAfterRestart, 0);
  assert.equal(persisted.landscapeClaimCount, 1);
  assert.equal(persisted.landscapeEvidenceId, sharingEvidenceState.evidence[0].id);
  assert.equal(persisted.opportunityStatus, "promoted-to-project");
  assert.equal(persisted.promotedProjectId, promotion.project.id);
  assert.deepEqual(new Set(persisted.hypothesisTitles), new Set([
    "Electronic activation controls conversion",
    "Steric accessibility controls conversion"
  ]));
  assert.equal(persisted.historyVersionCount, 3);
  assert.equal(persisted.evidenceLinkCount, 2);
  assert.equal(persisted.inheritedRecordCount, 3);
  assert.equal(persisted.knowledgeReturnCount, 1);
  assert.equal(persisted.endedRelationCount, 1);
  assert.equal(persisted.modelingSnapshotCount, 1);
  assert.equal(persisted.modelingSnapshotStatus, "insufficient-split");
  assert.equal(persisted.modelingSnapshotRowCount, 1);
  assert.equal(persisted.modelingSnapshotCanonicalSmiles, "CCO>>CC=O");
  assert.equal(persisted.baselineModelRunCount, 2);
  assert.equal(persisted.baselineModelAlgorithmVersion, "auto-r-ridge-v1");
  assert.equal(persisted.baselineModelPredictionCount, 12);
  assert.ok(persisted.baselineModelAuditTypes.includes("baseline-model-run-completed"));
  assert.equal(persisted.feedbackResultCount, 1);
  assert.equal(persisted.feedbackReactionCount, 1);
  assert.equal(persisted.feedbackEvidenceId, persisted.feedbackReactionEvidenceId);
  assert.ok(persisted.feedbackAuditTypes.includes("experiment-feedback-recorded"));
  assert.equal(persisted.researchBriefVersion, 2);
  assert.equal(persisted.researchBriefStatus, "approved");
  assert.equal(persisted.researchBriefVersionCount, 2);
  assert.equal(persisted.agentRunStatus, "cancelled");
  assert.equal(persisted.promptEvaluationCount, 6);
  assert.equal(persisted.promptEvaluationStatuses.filter((status) => status === "passed").length, 5);
  assert.equal(persisted.promptEvaluationStatuses.filter((status) => status === "failed").length, 1);
  assert.deepEqual(persisted.promptDeploymentDecisionActions, ["rollout", "rollback"]);
  assert.equal(persisted.promptEffectiveVersions["research-supervisor"], 1);
  assert.equal(persisted.pinnedSupervisorRoleVersion, 2);
  assert.equal(persisted.environmentObservationCount, 1);
  assert.deepEqual(persisted.environmentObservationStatuses, ["passed"]);
  assert.deepEqual(persisted.environmentObservationDiagnosticLevels, ["read-only"]);
  assert.ok(persisted.environmentObservationHashes.every((value) => typeof value === "string" && value.startsWith("sha256:")));
  assert.equal(persisted.vectorIndexProfileCount, 1);
  assert.deepEqual(persisted.vectorIndexBuildStatuses, ["passed"]);
  assert.deepEqual(persisted.vectorIndexParityStatuses, ["passed"]);
  assert.deepEqual(persisted.vectorIndexDecisionActions, ["activate"]);
  assert.equal(persisted.programGraphLandscapeCount, 1);
  assert.deepEqual(persisted.programGraphLandscapeStatuses, ["approved"]);
  assert.ok(persisted.programGraphLandscapeConflictCounts[0] >= 1);
  assert.equal(persisted.contextManifestCount, persisted.contextContractEvaluationCount);
  assert.ok(persisted.contextManifestVersions.every((version) => version === "context-manifest-v2"));
  assert.ok(persisted.contextManifestCacheKeys.every((value) => typeof value === "string" && /^sha256:/.test(value)));
  assert.ok(persisted.contextContractEvaluationStatuses.every((status) => status === "passed"));
  assert.ok(persisted.globalContextContractExecutionKinds.includes("model"));
  assert.ok(persisted.globalContextContractExecutionKinds.includes("worker"));
  assert.ok(persisted.globalContextContractEvaluationStatuses.every((status) => status === "passed"));
  assert.ok(persisted.modelContextEvaluationBindings.length > 0);
  assert.ok(persisted.modelContextEvaluationBindings.every((binding) => binding.manifestId && binding.evaluationId));
  assert.ok(persisted.workerContextEvaluationBindings.length > 0);
  assert.ok(persisted.workerContextEvaluationBindings.every((binding) => binding.manifestId && binding.evaluationId));
  assert.ok(persisted.agenticHandoffContextManifestIds.length >= 3);
  assert.equal(persisted.agentRunStepCount, 11);
  assert.equal(persisted.agentRunArtifactStatus, "approved");
  assert.equal(persisted.candidateCount, 1);
  assert.equal(persisted.candidateVersionCount, 2);
  assert.equal(persisted.candidateOpenFindingCount, 0);
  assert.equal(persisted.candidateCurrentVersion, 2);
  assert.equal(persisted.candidateActionCount, 2);
  assert.deepEqual(persisted.candidateActionStatuses, ["completed", "blocked"]);
  assert.deepEqual(persisted.candidateActionRoutes, ["revise", "block"]);
  assert.ok(persisted.candidateActionEventTypes.includes("started"));
  assert.ok(persisted.candidateActionEventTypes.includes("completed"));
  assert.equal(persisted.candidateRetrievalActionCount, 2);
  assert.deepEqual(persisted.candidateRetrievalActionStatuses, ["completed", "completed"]);
  assert.equal(persisted.candidateRetrievalReturnCount, 1);
  assert.equal(persisted.candidateRegenerationReturnCount, 1);
  assert.ok(persisted.candidateRetrievalSourceSpanCounts[0] > 0);
  assert.ok(persisted.candidateRetrievalToolInvocationCounts[0] > 0);
  assert.deepEqual(persisted.candidateRetrievalWorkflowStatuses, ["completed", "ready"]);
  assert.equal(persisted.candidateRetrievalContextBound, true);
  assert.equal(persisted.candidateRegenerationVersionCount, 2);
  assert.equal(persisted.candidateRegenerationOpenFindingCount, 0);
  assert.equal(persisted.candidateRegenerationVerificationHashes.length, 1);
  assert.equal(persisted.candidateReplanActionCount, 2);
  assert.deepEqual(persisted.candidateReplanActionStatuses, ["completed", "completed"]);
  assert.equal(persisted.candidateReplanReturnCount, 1);
  assert.equal(persisted.candidateReplanGenerationReturnCount, 1);
  assert.deepEqual(persisted.candidateReplanDecisionStatuses, ["approved"]);
  assert.equal(persisted.candidateReplanVersionCount, 2);
  assert.equal(persisted.candidateReplanOpenFindingCount, 0);
  assert.deepEqual(persisted.candidateReplanReplacementStages, ["reassess-candidate-scope", "regenerate-candidate", "fresh-candidate-verification", "researcher-candidate-review"]);
  assert.equal(persisted.candidateReplanRunStatus, "planned");
  assert.deepEqual(persisted.candidateReplanWorkflowStatuses, ["completed", "ready"]);
  assert.deepEqual(persisted.candidateReplanPermissionExpansionFlags, [false]);
  assert.equal(persisted.candidateCriticalActionCount, 2);
  assert.deepEqual(persisted.candidateCriticalActionStatuses, ["completed", "completed"]);
  assert.equal(persisted.candidateCriticalReturnCount, 1);
  assert.equal(persisted.candidateCriticalVersionCount, 2);
  assert.equal(persisted.candidateCriticalOpenFindingCount, 0);
  assert.equal(persisted.candidateCriticalFlawedMarkerPresent, false);
  assert.equal(persisted.candidateCriticalFullReplacementMarker, "__fullReplacement__");
  assert.equal(persisted.candidateCriticalRunStatus, "planned");
  assert.deepEqual(persisted.candidateCriticalWorkflowStatuses, ["completed", "ready"]);
  assert.equal(persisted.candidateEvidenceActionCount, 6);
  assert.deepEqual(persisted.candidateEvidenceActionStatuses, ["completed", "completed", "completed", "completed", "completed", "completed"]);
  assert.equal(persisted.candidateEvidenceReturnCount, 1);
  assert.equal(persisted.candidateEvidenceReplanReturnCount, 1);
  assert.equal(persisted.candidateEvidenceReplanGenerationReturnCount, 1);
  assert.equal(persisted.candidateEvidenceRetrievalReturnCount, 1);
  assert.equal(persisted.candidateEvidenceRegenerationReturnCount, 1);
  assert.equal(persisted.candidateEvidenceVersionCount, 4);
  assert.equal(persisted.candidateEvidenceOpenFindingCount, 0);
  assert.equal(persisted.candidateEvidenceArtifactType, "evidence-draft");
  assert.deepEqual(persisted.candidateEvidenceSourceSpanIds, [`${literatureDocument.id}:p1`]);
  assert.equal(persisted.candidateEvidenceReplanArtifactType, "evidence-draft");
  assert.deepEqual(persisted.candidateEvidenceReplanSourceSpanIds, [`${literatureDocument.id}:p1`]);
  assert.equal(persisted.candidateEvidenceRegenerationArtifactType, "evidence-draft");
  assert.deepEqual(persisted.candidateEvidenceRegenerationSourceSpanIds, candidateEvidenceRetrievalExecuteRoute.body.candidateRetrievalReturn.sourceSpanIds);
  assert.deepEqual(persisted.candidateEvidenceCurrentSourceSpanIds, candidateEvidenceRetrievalExecuteRoute.body.candidateRetrievalReturn.sourceSpanIds);
  assert.ok(persisted.candidateEvidenceCurrentCitationStatuses.every((status) => status === "reported"));
  assert.equal(persisted.candidateEvidenceQuote, evidenceRetrievalQuote);
  assert.equal(persisted.candidateEvidenceSummary.includes("Unsupported broad conclusion"), false);
  assert.equal(persisted.candidateStructuredActionCount, 2);
  assert.deepEqual(persisted.candidateStructuredActionStatuses, ["completed", "completed"]);
  assert.equal(persisted.candidateStructuredReturnCount, 1);
  assert.equal(persisted.candidateStructuredVersionCount, 2);
  assert.equal(persisted.candidateStructuredOpenFindingCount, 0);
  assert.equal(persisted.candidateStructuredComponentCount, 0);
  assert.ok(persisted.candidateStructuredUnknowns.includes("substrate-smiles"));
  assert.ok(persisted.candidateStructuredUnknowns.includes("product-smiles"));
  assert.ok(persisted.candidateStructuredCitationStatuses.every((status) => status === "passed"));
  assert.equal(persisted.candidateStructuredReplanActionCount, 2);
  assert.deepEqual(persisted.candidateStructuredReplanActionStatuses, ["completed", "completed"]);
  assert.equal(persisted.candidateStructuredReplanReturnCount, 1);
  assert.equal(persisted.candidateStructuredReplanGenerationReturnCount, 1);
  assert.equal(persisted.candidateStructuredReplanVersionCount, 2);
  assert.equal(persisted.candidateStructuredReplanOpenFindingCount, 0);
  assert.equal(persisted.candidateStructuredReplanComponentCount, 0);
  assert.ok(persisted.candidateStructuredReplanUnknowns.includes("substrate-smiles"));
  assert.equal(persisted.candidateStructuredRetrievalActionCount, 2);
  assert.deepEqual(persisted.candidateStructuredRetrievalActionStatuses, ["completed", "completed"]);
  assert.equal(persisted.candidateStructuredRetrievalReturnCount, 1);
  assert.equal(persisted.candidateStructuredRegenerationReturnCount, 1);
  assert.equal(persisted.candidateStructuredRetrievalVersionCount, 2);
  assert.equal(persisted.candidateStructuredRetrievalOpenFindingCount, 0);
  assert.equal(persisted.candidateStructuredRetrievalComponentCount, 0);
  assert.ok(persisted.candidateStructuredRetrievalUnknowns.includes("substrate-smiles"));
  assert.deepEqual(persisted.candidateStructuredRetrievalSourceSpanIds, candidateStructuredRetrievalExecuteRoute.body.candidateRetrievalReturn.sourceSpanIds);
  assert.equal(persisted.candidateHypothesisActionCount, 2);
  assert.deepEqual(persisted.candidateHypothesisActionStatuses, ["completed", "completed"]);
  assert.equal(persisted.candidateHypothesisReturnCount, 1);
  assert.equal(persisted.candidateHypothesisVersionCount, 2);
  assert.equal(persisted.candidateHypothesisOpenFindingCount, 0);
  assert.equal(persisted.candidateHypothesisCausalStatus, "not-established");
  assert.equal(persisted.candidateHypothesisAssertionStatus, "inferred");
  assert.equal(persisted.candidateHypothesisFalsifierCount, 2);
  assert.equal(persisted.candidateHypothesisReplanActionCount, 2);
  assert.deepEqual(persisted.candidateHypothesisReplanActionStatuses, ["completed", "completed"]);
  assert.equal(persisted.candidateHypothesisReplanReturnCount, 1);
  assert.equal(persisted.candidateHypothesisReplanGenerationReturnCount, 1);
  assert.equal(persisted.candidateHypothesisReplanVersionCount, 2);
  assert.equal(persisted.candidateHypothesisReplanOpenFindingCount, 0);
  assert.equal(persisted.candidateHypothesisReplanCausalStatus, "not-established");
  assert.equal(persisted.candidateHypothesisRetrievalActionCount, 2);
  assert.deepEqual(persisted.candidateHypothesisRetrievalActionStatuses, ["completed", "completed"]);
  assert.equal(persisted.candidateHypothesisRetrievalReturnCount, 1);
  assert.equal(persisted.candidateHypothesisRegenerationReturnCount, 1);
  assert.equal(persisted.candidateHypothesisRetrievalVersionCount, 2);
  assert.equal(persisted.candidateHypothesisRetrievalOpenFindingCount, 0);
  assert.equal(persisted.candidateHypothesisRetrievalCausalStatus, "not-established");
  assert.equal(persisted.candidateHypothesisRetrievalCausalVariableIntroduced, false);
  assert.equal(persisted.candidateProposalRepairActionCount, 2);
  assert.deepEqual(persisted.candidateProposalRepairActionStatuses, ["completed", "completed"]);
  assert.equal(persisted.candidateProposalRepairReturnCount, 1);
  assert.equal(persisted.candidateProposalRepairVersionCount, 2);
  assert.equal(persisted.candidateProposalRepairOpenFindingCount, 0);
  assert.equal(persisted.candidateProposalRepairExecutionAuthority, "researcher-only");
  assert.equal(persisted.candidateProposalRepairVariable, "ligand");
  assert.equal(persisted.candidateProposalReplanActionCount, 2);
  assert.deepEqual(persisted.candidateProposalReplanActionStatuses, ["completed", "completed"]);
  assert.equal(persisted.candidateProposalReplanReturnCount, 1);
  assert.equal(persisted.candidateProposalReplanGenerationReturnCount, 1);
  assert.equal(persisted.candidateProposalReplanVersionCount, 2);
  assert.equal(persisted.candidateProposalReplanOpenFindingCount, 0);
  assert.equal(persisted.candidateProposalReplanExecutionAuthority, "researcher-only");
  assert.equal(persisted.candidateProposalReplanTestValue, "L2");
  assert.equal(persisted.candidateProposalRetrievalActionCount, 2);
  assert.deepEqual(persisted.candidateProposalRetrievalActionStatuses, ["completed", "completed"]);
  assert.equal(persisted.candidateProposalRetrievalReturnCount, 1);
  assert.equal(persisted.candidateProposalRegenerationReturnCount, 1);
  assert.equal(persisted.candidateProposalRetrievalVersionCount, 2);
  assert.equal(persisted.candidateProposalRetrievalOpenFindingCount, 0);
  assert.equal(persisted.candidateProposalRetrievalExecutionAuthority, "researcher-only");
  assert.equal(persisted.candidateProposalRetrievalAutomaticDesignChange, false);
  assert.deepEqual(persisted.candidateProposalRetrievalSourceSpanIds, proposalRetrievalSourceIds);
  assert.equal(persisted.candidateProposalRetrievalReturnBound, true);
  assert.equal(persisted.candidateResultAnalysisRepairActionCount, 2);
  assert.deepEqual(persisted.candidateResultAnalysisRepairActionStatuses, ["completed", "completed"]);
  assert.equal(persisted.candidateResultAnalysisRepairReturnCount, 1);
  assert.equal(persisted.candidateResultAnalysisRepairVersionCount, 2);
  assert.equal(persisted.candidateResultAnalysisRepairOpenFindingCount, 0);
  assert.equal(persisted.candidateResultAnalysisRepairProposalCandidateId, stageExperimentProposal.body.candidate.id);
  assert.equal(persisted.candidateResultAnalysisRepairExperimentResultId, stageExperimentResultId);
  assert.equal(persisted.candidateResultAnalysisRepairObservedValue, 82);
  assert.equal(persisted.candidateResultAnalysisRepairSourceCandidateUsed, false);
  assert.equal(persisted.candidateResultAnalysisRepairFormalResultModified, false);
  assert.equal(persisted.candidateResultAnalysisRepairReturnBound, true);
  assert.equal(persisted.candidateResultAnalysisReplanActionCount, 2);
  assert.deepEqual(persisted.candidateResultAnalysisReplanActionStatuses, ["completed", "completed"]);
  assert.equal(persisted.candidateResultAnalysisReplanReturnCount, 1);
  assert.equal(persisted.candidateResultAnalysisReplanGenerationReturnCount, 1);
  assert.equal(persisted.candidateResultAnalysisReplanVersionCount, 2);
  assert.equal(persisted.candidateResultAnalysisReplanOpenFindingCount, 0);
  assert.equal(persisted.candidateResultAnalysisReplanObservedValue, 82);
  assert.equal(persisted.candidateResultAnalysisReplanSourceCandidateUsed, false);
  assert.equal(persisted.candidateResultAnalysisReplanReturnBound, true);
  assert.equal(persisted.candidateResultAnalysisRetrievalActionCount, 2);
  assert.deepEqual(persisted.candidateResultAnalysisRetrievalActionStatuses, ["completed", "completed"]);
  assert.equal(persisted.candidateResultAnalysisRetrievalReturnCount, 1);
  assert.equal(persisted.candidateResultAnalysisRegenerationReturnCount, 1);
  assert.equal(persisted.candidateResultAnalysisRetrievalVersionCount, 2);
  assert.equal(persisted.candidateResultAnalysisRetrievalOpenFindingCount, 0);
  assert.equal(persisted.candidateResultAnalysisRetrievalObservedValue, 82);
  assert.equal(persisted.candidateResultAnalysisRetrievalClassification, "matches-expectation");
  assert.deepEqual(persisted.candidateResultAnalysisRetrievalSourceSpanIds, candidateResultAnalysisRetrievalExecuteRoute.body.candidateRetrievalReturn.sourceSpanIds);
  assert.equal(persisted.candidateResultAnalysisRetrievalFormalResultModified, false);
  assert.equal(persisted.candidateResultAnalysisRetrievalConclusionIntroduced, false);
  assert.equal(persisted.candidateResultAnalysisRetrievalReturnBound, true);
  assert.equal(persisted.chemistryModelPredictionCount, 3);
  assert.deepEqual(persisted.chemistryModelPredictionStatuses, [
    "verified-draft", "verified-draft", "verified-draft"
  ]);
  assert.equal(persisted.chemistryModelEvaluationCaseCount, 2);
  assert.deepEqual(persisted.chemistryModelEvaluationRunStatuses, ["passed", "passed"]);
  assert.deepEqual(persisted.chemistryModelEvaluationSetStatuses, ["passed"]);
  assert.equal(persisted.workflowAdvanceEventCount, 1);
  assert.deepEqual(persisted.workflowAdvanceActions, ["plan-run"]);
  assert.equal(persisted.researchModeEvaluationCaseCount, 6);
  assert.ok(persisted.researchModeEvaluationRunStatuses.every((status) => status === "passed"));
  assert.deepEqual(persisted.researchModeEvaluationSetStatuses, ["passed"]);
  assert.deepEqual(persisted.researchModeEvaluationCoverage, {
    "reaction-optimization": 2,
    "reaction-discovery": 2,
    mechanism: 2
  });
  assert.deepEqual(
    new Set(persisted.anthropicProfileEvaluationStatuses),
    new Set(["unverified", "limited"])
  );
  assert.deepEqual(persisted.modelProviderAdapterEvaluationStatuses, ["passed"]);
  assert.equal(persisted.candidateGeneratorProfileCount, 18);
  assert.deepEqual(new Set(persisted.candidateGeneratorProfileIds), new Set(["source-grounded-finding-regenerator", "approved-replan-task-plan-generator", "critical-task-plan-generator", "critical-evidence-draft-generator", "approved-replan-evidence-draft-generator", "source-grounded-evidence-draft-regenerator", "critical-structured-extraction-generator", "approved-replan-structured-extraction-generator", "source-grounded-structured-extraction-regenerator", "critical-hypothesis-draft-generator", "approved-replan-hypothesis-draft-generator", "source-supported-hypothesis-draft-regenerator", "critical-experiment-proposal-generator", "approved-replan-experiment-proposal-generator", "source-supported-experiment-proposal-regenerator", "critical-result-analysis-generator", "approved-replan-result-analysis-generator", "source-supported-result-analysis-regenerator"]));
  assert.deepEqual(new Set(persisted.candidateGeneratorDecisionProfiles), new Set(["source-grounded-finding-regenerator", "approved-replan-task-plan-generator", "critical-task-plan-generator", "critical-evidence-draft-generator", "approved-replan-evidence-draft-generator", "source-grounded-evidence-draft-regenerator", "critical-structured-extraction-generator", "approved-replan-structured-extraction-generator", "source-grounded-structured-extraction-regenerator", "critical-hypothesis-draft-generator", "approved-replan-hypothesis-draft-generator", "source-supported-hypothesis-draft-regenerator", "critical-experiment-proposal-generator", "approved-replan-experiment-proposal-generator", "source-supported-experiment-proposal-regenerator", "critical-result-analysis-generator", "approved-replan-result-analysis-generator", "source-supported-result-analysis-regenerator"]));
  assert.ok(persisted.candidateGeneratorFallbackFlags.every((flag) => flag === false));
  assert.deepEqual(persisted.candidateGeneratorReturnBindings, [true, true, true, true, true, true, true, true, true, true, true, true, true, true]);
  assert.equal(persisted.teamPlanCount, 4);
  assert.equal(persisted.teamTaskCount, 6);
  assert.equal(persisted.teamHandoffCount, 5);
  assert.equal(persisted.teamReturnCount, 5);
  assert.equal(persisted.teamAttemptCount, 4);
  assert.equal(persisted.teamMergeVerificationCount, 3);
  assert.equal(persisted.teamCancellationCount, 1);
  assert.equal(persisted.teamRetryDecisionCount, 1);
  assert.deepEqual(persisted.teamMergeVerificationStatuses, ["passed", "limited", "limited"]);
  assert.ok(persisted.playbookContextManifestIds.includes(programExperienceId), JSON.stringify(persisted.playbookContextManifestIds));
  assert.equal(persisted.entropyAuditCount, entropyBeforeRestart.entropyAudits.length);
  assert.deepEqual(
    persisted.entropyAuditStatuses,
    entropyBeforeRestart.entropyAudits.map((audit) => audit.status)
  );
  assert.equal(persisted.entropyAuditStatuses.at(-1), "clean");
  assert.equal(persisted.entropyCleanupCount, entropyBeforeRestart.entropyCleanupActions.length);
  assert.ok(persisted.entropyCleanupCount >= 3);
  assert.equal(persisted.humanInterventionCount, 1);
  assert.equal(persisted.avoidableInterventionCount, 1);
  assert.equal(persisted.completionCount, 2);
  assert.equal(persisted.completionEligible, false);
  assert.equal(persisted.completionOutcome, "review_required");
  assert.equal(persisted.episodePackageCount, 2);
  assert.equal(persisted.harnessEpisodeCaseCount, 2);
  assert.equal(persisted.harnessEpisodeRunCount, 4);
  assert.equal(persisted.harnessEpisodeSetCount, 1);
  assert.deepEqual(persisted.harnessEpisodeSetStatuses, ["passed"]);
  assert.ok(persisted.harnessEpisodeExternalCalls.every((calls) => calls.model === 0 && calls.tool === 0 && calls.worker === 0));
  assert.equal(persisted.harnessEpisodeCohortCount, 2);
  assert.deepEqual(
    persisted.agentRunTransitionStates,
    ["created", "planned", "waiting-for-researcher", "planned", "queued", "leased", "running", "waiting-for-worker", "running", "verifying", "waiting-for-researcher", "planned", "queued", "leased", "running", "waiting-for-tool", "blocked", "planned", "queued", "leased", "running", "waiting-for-tool", "blocked", "planned", "cancelled"]
  );
  assert.equal(persisted.agentFailureAttributionCount, 2);
  assert.equal(persisted.agentRecoveryAttemptCount, 2);
  assert.equal(persisted.agentRecoveryAction, "reduce-context");
  assert.equal(persisted.agentLatestRecoveryAction, "retry-provider");
  for (const type of [
    "project-created",
    "evidence-added",
    "hypothesis-created",
    "hypothesis-evidence-linked",
    "hypothesis-revised",
    "research-brief-created",
    "research-brief-revised",
    "reaction-recorded",
    "modeling-dataset-snapshot-created",
    "literature-uploaded",
    "literature-parsed",
    "literature-archived",
    "literature-restored",
    "literature-deleted",
    "project-archived",
    "project-restored"
  ]) {
    assert.ok(persisted.auditTypes.includes(type), `missing audit event ${type}`);
  }
  assert.equal(persisted.deletionBlockedByInheritance, true);
});
