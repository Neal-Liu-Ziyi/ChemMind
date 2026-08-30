import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { closeRunCandidateFinding, decideRunCandidateReplanAction, executeRunCandidateCriticalGeneration, executeRunCandidateRegenerationAction, executeRunCandidateReplanAction, executeRunCandidateReplanGeneration, executeRunCandidateRetrievalAction, reviseRunCandidate, verifyRunCandidate } from "../src/services/candidate-service.mjs";

const findingHash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
const generatorRoute = (profileId, generatorVersion, verifierVersion) => async () => ({ id: `CGRD-${profileId}`, status: "selected", fallbackAllowed: false, selectedProfileId: profileId, selectedProfileHash: `sha256:${"f".repeat(64)}`, selectedProfile: { profileHash: `sha256:${"f".repeat(64)}`, generatorVersion, verifierVersion } });

function candidate(overrides = {}) {
  const version = { id: "CAND-1-V1", candidateVersionId: "CAND-1-V1", candidateId: "CAND-1", version: 1, changedFields: [], content: { controls: [] } };
  return { id: "CAND-1", runId: "RUN-1", projectId: "PRJ-1", artifactType: "experiment-proposal", currentVersion: version, versions: [version], findings: [], openFindings: [], ...overrides };
}

test("Verifier creates one Harness-owned queued revision Action", async () => {
  const current = candidate();
  const findings = [{ code: "MISSING_CONTROL", message: "Add a matched control." }];
  let actionInput;
  const result = await verifyRunCandidate(current.id, { candidateVersionId: current.currentVersion.id, classification: "minor-fix", findings, reason: "Control is required.", idempotencyKey: "verify-1" }, {
    getCandidate: async () => current,
    recordFinding: async (input) => ({ candidate: current, finding: { id: "CANF-1", ...input }, created: true }),
    createAction: async (input) => { actionInput = input; return { action: { id: "CANA-1", status: "queued", ...input }, created: true }; }
  });
  assert.equal(result.action.route, "revise");
  assert.equal(result.action.status, "queued");
  assert.deepEqual(actionInput.allowedFields, ["variables", "conditions", "controls", "expectedOutcome", "analysisMethod"]);
  assert.equal(actionInput.budget.limit, 1);
  assert.match(actionInput.requestHash, /^sha256:/);
});

test("Repeated Finding on a revised Version is routed to no-progress block", async () => {
  const findings = [{ code: "MISSING_CONTROL", message: "Add a matched control." }];
  const previous = { id: "CAND-1-V1", candidateVersionId: "CAND-1-V1", candidateId: "CAND-1", version: 1, changedFields: [], content: { controls: [] } };
  const revised = { ...previous, id: "CAND-1-V2", candidateVersionId: "CAND-1-V2", version: 2, changedFields: ["controls"], content: { controls: ["blank"] } };
  const current = candidate({ currentVersion: revised, versions: [previous, revised], findings: [{ candidateVersionId: previous.id, route: "revise", findingHash: findingHash(findings) }] });
  let route;
  await verifyRunCandidate(current.id, { candidateVersionId: revised.id, classification: "minor-fix", findings, reason: "The same issue remains.", idempotencyKey: "verify-2" }, {
    getCandidate: async () => current,
    recordFinding: async (input) => { route = input.route; return { candidate: current, finding: { id: "CANF-2", ...input }, created: true }; },
    createAction: async (input) => ({ action: { id: "CANA-2", status: "blocked", ...input }, created: true })
  });
  assert.equal(route, "block");
});

test("Candidate revision can execute only through its exact queued Action", async () => {
  const action = { id: "CANA-1", candidateId: "CAND-1", candidateVersionId: "CAND-1-V1", route: "revise", status: "queued" };
  let execution;
  const result = await reviseRunCandidate("CAND-1", { candidateActionId: action.id, candidateVersionId: action.candidateVersionId, content: { controls: ["blank"] }, sourceSpanIds: ["LIT:p1"], changedFields: ["controls"], verifierFindingIds: ["CANF-1"], revisionType: "minor-fix", changeReason: "Add a matched control.", idempotencyKey: "revise-1", researcherConfirmed: true }, {
    getAction: async () => action,
    executeAction: async (_actionId, input) => { execution = input; return { action: { ...action, status: "completed" }, candidate: candidate(), version: { id: "CAND-1-V2" }, noProgress: false, created: true }; }
  });
  assert.equal(result.action.status, "completed");
  assert.equal(execution.expectedCandidateVersionId, "CAND-1-V1");
  assert.equal(execution.researcherConfirmed, true);
});

test("Candidate retrieve Action preserves Step, Context, Tool, Verifier and Source lineage", async () => {
  const action = { id: "CANA-R", candidateId: "CAND-1", candidateVersionId: "CAND-1-V1", findingId: "CANF-R", runId: "RUN-1", projectId: "PRJ-1", route: "retrieve", status: "waiting-for-adapter", requestHash: "sha256:action" };
  let completedInput;
  const result = await executeRunCandidateRetrievalAction(action.id, { candidateVersionId: action.candidateVersionId, expectedRunStateVersion: 4, query: "palladium ligand control", maxResults: 4, modelAssist: false, reason: "Acquire missing evidence.", idempotencyKey: "retrieve-1", researcherConfirmed: true }, {
    getAction: async () => action,
    startAction: async () => ({ action: { ...action, status: "running" }, created: true }),
    executeRetrieval: async (_runId, _payload, context) => ({
      run: { id: "RUN-1", status: "waiting-for-researcher" },
      steps: [{ id: "STEP-R", status: "completed", inputRefs: [action.id] }],
      artifacts: [{ id: "ART-R", stepId: "STEP-R", content: { candidateAction: { actionId: action.id }, sourceSpans: [{ documentId: "LIT-1", pageNumber: 3 }] } }],
      approvals: [{ id: "APR-R", artifactId: "ART-R" }],
      contextManifests: [{ id: "CTX-R", stepId: "STEP-R", context: { candidateAction: { actionId: action.id } } }],
      verificationReports: [{ id: "VRF-R", artifactId: "ART-R", stepId: "STEP-R" }],
      toolInvocations: [{ id: "TOOL-R", stepId: "STEP-R", status: "completed" }],
      failureAttributions: [],
      context
    }),
    completeAction: async (_actionId, input) => { completedInput = input; return { action: { ...action, status: "awaiting-researcher" }, retrievalReturn: { id: "CARR-1", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "awaiting-researcher");
  assert.deepEqual(completedInput.toolInvocationIds, ["TOOL-R"]);
  assert.deepEqual(completedInput.sourceSpanIds, ["LIT-1:p3"]);
  assert.equal(completedInput.researcherConfirmed, true);
});

test("approved Retrieval Return regenerates a Version and requires fresh Candidate review", async () => {
  const action = { id: "CANA-R", candidateId: "CAND-1", candidateVersionId: "CAND-1-V1", findingId: "CANF-R", runId: "RUN-1", projectId: "PRJ-1", route: "retrieve", status: "awaiting-researcher", retrievalReturn: { id: "CARR-1", artifactId: "ART-R", returnHash: `sha256:${"a".repeat(64)}`, sourceSpanIds: ["LIT-1:p3"] }, regenerationReturn: null };
  const current = candidate({ artifactType: "finding" });
  let completion;
  const result = await executeRunCandidateRegenerationAction(action.id, { candidateVersionId: action.candidateVersionId, expectedRunStateVersion: 8, expectedRetrievalReturnHash: action.retrievalReturn.returnHash, reason: "Regenerate from approved evidence.", idempotencyKey: "regenerate-1", researcherConfirmed: true }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 8 }, candidates: [current], artifacts: [{ id: "ART-R" }] }),
    buildGeneration: () => ({ content: { summary: "Grounded", claims: [{ quote: "reported" }], unknowns: [] }, sourceSpanIds: ["LIT-1:p3"], changedFields: ["summary", "claims"], generationHash: "sha256:generation" }),
    routeGenerator: generatorRoute("source-grounded-finding-regenerator", "source-grounded-candidate-generator-v1", "source-grounded-candidate-verifier-v1"),
    verifyGeneration: () => ({ status: "passed", classification: "correct", findings: [], verificationHash: "sha256:verification", sourceCoverage: 1 }),
    createVersion: async () => ({ version: { id: "CAND-1-V2" }, created: true }),
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", route: "awaiting-researcher", status: "awaiting-researcher" } }),
    completeRegeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, regenerationReturn: { id: "CAGR-1", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(result.freshVerificationAction.status, "awaiting-researcher");
  assert.equal(completion.candidateVersionId, "CAND-1-V2");
  assert.equal(completion.verificationFindingId, "CANF-FRESH");
});

test("approved Retrieval Return regenerates an exact-source Evidence Draft", async () => {
  const returnHash = `sha256:${"a".repeat(64)}`;
  const action = { id: "CANA-E", candidateId: "CAND-E", candidateVersionId: "CAND-E-V1", findingId: "CANF-E", runId: "RUN-1", projectId: "PRJ-1", route: "retrieve", status: "awaiting-researcher", retrievalReturn: { id: "CARR-E", actionId: "CANA-E", artifactId: "ART-E", returnHash, sourceSpanIds: ["LIT-1:p3"] }, regenerationReturn: null };
  const version = { id: "CAND-E-V1", candidateVersionId: "CAND-E-V1", candidateId: "CAND-E", version: 1, contentHash: "sha256:old", content: { title: "Old", summary: "Unsupported", limitations: [], sourceCitations: [] } };
  const current = { id: "CAND-E", artifactType: "evidence-draft", currentVersion: version, versions: [version] };
  const artifact = { id: "ART-E", content: { candidateAction: { actionId: action.id }, results: [{ documentId: "LIT-1", pageNumber: 3, quote: "Pd catalyst was reported." }], sourceSpans: [{ documentId: "LIT-1", documentTitle: "Paper", pageNumber: 3, textContent: "Pd catalyst was reported." }] } };
  let createdInput;
  let completion;
  const result = await executeRunCandidateRegenerationAction(action.id, { candidateVersionId: version.id, expectedRunStateVersion: 8, expectedRetrievalReturnHash: returnHash, reason: "Regenerate exact-source Evidence.", idempotencyKey: "evidence-regenerate-1", researcherConfirmed: true }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 8 }, candidates: [current], artifacts: [artifact] }),
    routeGenerator: generatorRoute("source-grounded-evidence-draft-regenerator", "source-grounded-evidence-draft-generator-v1", "source-grounded-evidence-draft-verifier-v1"),
    createVersion: async (_actionId, input) => { createdInput = input; return { version: { id: "CAND-E-V2" }, created: true }; },
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", route: "awaiting-researcher", status: "awaiting-researcher" } }),
    completeRegeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, regenerationReturn: { id: "CAGR-E", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(createdInput.expectedArtifactType, "evidence-draft");
  assert.deepEqual(createdInput.sourceSpanIds, ["LIT-1:p3"]);
  assert.equal(completion.artifactType, "evidence-draft");
});

test("approved Retrieval Return reruns deterministic Structured Extraction", async () => {
  const returnHash = `sha256:${"a".repeat(64)}`;
  const action = { id: "CANA-S", candidateId: "CAND-S", candidateVersionId: "CAND-S-V1", findingId: "CANF-S", runId: "RUN-1", projectId: "PRJ-1", route: "retrieve", status: "awaiting-researcher", retrievalReturn: { id: "CARR-S", actionId: "CANA-S", artifactId: "ART-S", returnHash, sourceSpanIds: ["LIT-1:p3"] }, regenerationReturn: null };
  const version = { id: "CAND-S-V1", candidateVersionId: "CAND-S-V1", candidateId: "CAND-S", version: 1, contentHash: "sha256:old", content: { components: [], conditions: [], unknowns: ["source-required"] } };
  const current = { id: "CAND-S", artifactType: "structured-extraction", currentVersion: version, versions: [version] };
  const artifact = { id: "ART-S", content: { candidateAction: { actionId: action.id }, results: [{ documentId: "LIT-1", pageNumber: 3, quote: "palladium catalyst was used" }], sourceSpans: [{ documentId: "LIT-1", documentTitle: "Paper", pageNumber: 3, textContent: "The palladium catalyst was used in THF with K2CO3 at 80 C for 2 h." }] } };
  let createdInput;
  let completion;
  const result = await executeRunCandidateRegenerationAction(action.id, { candidateVersionId: version.id, expectedRunStateVersion: 8, expectedRetrievalReturnHash: returnHash, reason: "Regenerate structured extraction.", idempotencyKey: "structured-regenerate-1", researcherConfirmed: true }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 8 }, candidates: [current], artifacts: [artifact] }),
    routeGenerator: generatorRoute("source-grounded-structured-extraction-regenerator", "source-grounded-structured-extraction-generator-v1", "source-grounded-structured-extraction-verifier-v1"),
    createVersion: async (_actionId, input) => { createdInput = input; return { version: { id: "CAND-S-V2" }, created: true }; },
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", route: "awaiting-researcher", status: "awaiting-researcher" } }),
    completeRegeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, regenerationReturn: { id: "CAGR-S", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(createdInput.expectedArtifactType, "structured-extraction");
  assert.deepEqual(createdInput.content.components, []);
  assert.ok(createdInput.content.unknowns.includes("substrate-smiles"));
  assert.equal(completion.artifactType, "structured-extraction");
});

test("approved Retrieval Return adds Hypothesis support without new causal variables", async () => {
  const returnHash = `sha256:${"a".repeat(64)}`;
  const action = { id: "CANA-H", candidateId: "CAND-H", candidateVersionId: "CAND-H-V1", findingId: "CANF-H", runId: "RUN-1", projectId: "PRJ-1", route: "retrieve", status: "awaiting-researcher", retrievalReturn: { id: "CARR-H", actionId: "CANA-H", artifactId: "ART-R", returnHash, sourceSpanIds: ["LIT-2:p3"] }, regenerationReturn: null };
  const version = { id: "CAND-H-V1", candidateVersionId: "CAND-H-V1", candidateId: "CAND-H", version: 1, contentHash: "sha256:old", sourceSpanIds: ["LIT-1:p2"], content: { evidenceDraftArtifactId: "ART-E", statement: "Tentative signal." } };
  const current = { id: "CAND-H", artifactType: "hypothesis-draft", currentVersion: version, versions: [version] };
  const evidenceArtifact = { id: "ART-E", artifactType: "evidence-draft", version: 1, status: "approved", sourceSpanIds: ["LIT-1:p2"], content: { title: "Evidence", sourceSpanIds: ["LIT-1:p2"], sourceCitations: [{ sourceSpanId: "LIT-1:p2" }], structuredChemistry: [{ conditions: { catalysts: ["Pd"] } }], limitations: [] } };
  const retrievalArtifact = { id: "ART-R", content: { candidateAction: { actionId: action.id }, results: [{ documentId: "LIT-2", pageNumber: 3, quote: "A ligand comparison was reported." }], sourceSpans: [{ documentId: "LIT-2", documentTitle: "Paper 2", pageNumber: 3, textContent: "A ligand comparison was reported." }] } };
  let createdInput;
  let completion;
  const result = await executeRunCandidateRegenerationAction(action.id, { candidateVersionId: version.id, expectedRunStateVersion: 8, expectedRetrievalReturnHash: returnHash, reason: "Add approved source support.", idempotencyKey: "hypothesis-regenerate-1", researcherConfirmed: true }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 8 }, candidates: [current], artifacts: [evidenceArtifact, retrievalArtifact] }),
    routeGenerator: generatorRoute("source-supported-hypothesis-draft-regenerator", "source-supported-hypothesis-draft-generator-v1", "source-supported-hypothesis-draft-verifier-v1"),
    createVersion: async (_actionId, input) => { createdInput = input; return { version: { id: "CAND-H-V2" }, created: true }; },
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", route: "awaiting-researcher", status: "awaiting-researcher" } }),
    completeRegeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, regenerationReturn: { id: "CAGR-H", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(createdInput.expectedArtifactType, "hypothesis-draft");
  assert.deepEqual(createdInput.sourceSpanIds, ["LIT-1:p2", "LIT-2:p3"]);
  assert.equal(createdInput.content.retrievalSupport.causalVariableIntroduced, false);
  assert.equal(completion.artifactType, "hypothesis-draft");
});

test("approved Retrieval Return expands Proposal Sources only through a confirmed design", async () => {
  const returnHash = `sha256:${"a".repeat(64)}`;
  const action = { id: "CANA-P", candidateId: "CAND-P", candidateVersionId: "CAND-P-V1", findingId: "CANF-P", runId: "RUN-1", projectId: "PRJ-1", route: "retrieve", status: "awaiting-researcher", retrievalReturn: { id: "CARR-P", actionId: "CANA-P", artifactId: "ART-R", returnHash, sourceSpanIds: ["LIT-2:p3"] }, regenerationReturn: null };
  const version = { id: "CAND-P-V1", candidateVersionId: "CAND-P-V1", candidateId: "CAND-P", version: 1, contentHash: "sha256:old", sourceSpanIds: ["LIT-1:p2"], content: { hypothesisArtifactId: "HYP-1" } };
  const current = { id: "CAND-P", artifactType: "experiment-proposal", currentVersion: version, versions: [version] };
  const retrievalArtifact = { id: "ART-R", content: { candidateAction: { actionId: action.id }, sourceSpans: [{ documentId: "LIT-2", pageNumber: 3 }] } };
  const proposalDesign = { hypothesisId: "HYP-1", objective: "Test ligand effect.", variable: "ligand", baselineValue: "L0", testValue: "L1", fixedVariables: { temperatureC: 80 }, controls: ["matched baseline"], measurement: "yield", expectedOutcome: "increase", falsifyingOutcome: "no increase", rationale: "single-variable test", sourceSpanIds: ["LIT-1:p2", "LIT-2:p3"], safetyBoundaries: ["researcher-only"], stopConditions: ["stop"] };
  let createdInput;
  let completion;
  const result = await executeRunCandidateRegenerationAction(action.id, { candidateVersionId: version.id, expectedRunStateVersion: 8, expectedRetrievalReturnHash: returnHash, reason: "Regenerate proposal with approved support.", idempotencyKey: "proposal-regenerate-1", researcherConfirmed: true, proposalDesign }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 8, projectId: "PRJ-1" }, candidates: [current], artifacts: [retrievalArtifact] }),
    loadState: async () => ({ hypotheses: [{ id: "HYP-1", title: "Ligand effect", statement: "Ligand may improve yield.", status: "active", confidence: 0.5 }] }),
    routeGenerator: generatorRoute("source-supported-experiment-proposal-regenerator", "source-supported-experiment-proposal-generator-v1", "source-supported-experiment-proposal-verifier-v1"),
    createVersion: async (_actionId, input) => { createdInput = input; return { version: { id: "CAND-P-V2" }, created: true }; },
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", route: "awaiting-researcher", status: "awaiting-researcher" } }),
    completeRegeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, regenerationReturn: { id: "CAGR-P", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(createdInput.expectedArtifactType, "experiment-proposal");
  assert.deepEqual(createdInput.sourceSpanIds, ["LIT-1:p2", "LIT-2:p3"]);
  assert.equal(createdInput.content.retrievalSupport.automaticDesignChange, false);
  assert.equal(completion.artifactType, "experiment-proposal");
});

test("approved Retrieval Return adds Analysis support without changing the formal Result", async () => {
  const returnHash = `sha256:${"a".repeat(64)}`;
  const action = { id: "CANA-A", candidateId: "CAND-A", candidateVersionId: "CAND-A-V1", findingId: "CANF-A", runId: "RUN-1", projectId: "PRJ-1", route: "retrieve", status: "awaiting-researcher", retrievalReturn: { id: "CARR-A", actionId: "CANA-A", artifactId: "ART-R", returnHash, sourceSpanIds: ["LIT-2:p3"] }, regenerationReturn: null };
  const version = { id: "CAND-A-V1", candidateVersionId: "CAND-A-V1", candidateId: "CAND-A", version: 1, contentHash: "sha256:old", sourceSpanIds: [], content: { classification: "inconclusive" } };
  const current = { id: "CAND-A", artifactType: "result-analysis", currentVersion: version, versions: [version] };
  const proposalVersion = { id: "CAND-P-V1", contentHash: "sha256:proposal-content", content: { proposalHash: "sha256:proposal", experiment: { measurement: "isolated yield" } } };
  const proposalCandidate = { id: "CAND-P", runId: "RUN-1", projectId: "PRJ-1", artifactType: "experiment-proposal", currentVersion: proposalVersion, versions: [proposalVersion], findings: [] };
  const proposalApproval = { id: "SCA-P", runId: "RUN-1", candidateId: "CAND-P", candidateVersionId: "CAND-P-V1", approvalType: "experiment-proposal", status: "approved", researcherConfirmed: true };
  const proposalExperimentLink = { id: "APE-1", runId: "RUN-1", proposalCandidateId: "CAND-P", proposalCandidateVersionId: "CAND-P-V1", experimentId: "EXP-1", proposalHash: "sha256:proposal", executionAuthority: "researcher-only" };
  const retrievalArtifact = { id: "ART-R", content: { candidateAction: { actionId: action.id }, sourceSpans: [{ documentId: "LIT-2", pageNumber: 3 }] } };
  let createdInput;
  let completion;
  const result = await executeRunCandidateRegenerationAction(action.id, { candidateVersionId: version.id, expectedRunStateVersion: 8, expectedRetrievalReturnHash: returnHash, reason: "Add approved Analysis support.", idempotencyKey: "analysis-regenerate-1", researcherConfirmed: true }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 8, projectId: "PRJ-1" }, candidates: [current, proposalCandidate], artifacts: [retrievalArtifact], scientificCandidateApprovals: [proposalApproval], proposalExperimentLinks: [proposalExperimentLink] }),
    loadState: async () => ({ experimentResults: [{ id: "EXR-1", projectId: "PRJ-1", experimentId: "EXP-1", evidenceId: "EVD-1", reactionId: "RXN-1", summary: "The isolated yield improved as expected.", researcherConfirmed: true, immutable: true }], reactions: [{ id: "RXN-1", projectId: "PRJ-1", yieldPercent: 82, immutable: true }] }),
    routeGenerator: generatorRoute("source-supported-result-analysis-regenerator", "source-supported-result-analysis-generator-v1", "source-supported-result-analysis-verifier-v1"),
    createVersion: async (_actionId, input) => { createdInput = input; return { version: { id: "CAND-A-V2" }, created: true }; },
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", route: "awaiting-researcher", status: "awaiting-researcher" } }),
    completeRegeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, regenerationReturn: { id: "CAGR-A", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(createdInput.expectedArtifactType, "result-analysis");
  assert.deepEqual(createdInput.sourceSpanIds, ["LIT-2:p3"]);
  assert.equal(createdInput.content.observedValue, 82);
  assert.equal(createdInput.content.retrievalSupport.formalResultModified, false);
  assert.equal(createdInput.content.retrievalSupport.scientificConclusionIntroducedByRetrieval, false);
  assert.equal(completion.artifactType, "result-analysis");
});

test("Finding closure completes only its awaiting-researcher Action", async () => {
  let completed;
  const action = { id: "CANA-CORRECT", route: "awaiting-researcher", status: "awaiting-researcher", findingId: "CANF-CORRECT" };
  const result = await closeRunCandidateFinding(action.findingId, { candidateVersionId: "CAND-1-V2", reason: "Accept fresh verification.", idempotencyKey: "close-fresh", researcherConfirmed: true }, {
    getActionByFinding: async () => action,
    closeFinding: async () => ({ candidate: candidate(), created: true }),
    completeReview: async (_actionId, input) => { completed = input; return { action: { ...action, status: "completed" } }; }
  });
  assert.equal(result.action.status, "completed");
  assert.equal(completed.researcherConfirmed, true);
});

test("major revision creates an immutable Replan Return without changing Candidate state", async () => {
  const action = { id: "CANA-REPLAN", candidateId: "CAND-1", candidateVersionId: "CAND-1-V1", findingId: "CANF-REPLAN", runId: "RUN-1", projectId: "PRJ-1", route: "replan", status: "waiting-for-adapter", replanReturn: null };
  const current = candidate({ findings: [{ id: "CANF-REPLAN", candidateVersionId: "CAND-1-V1" }] });
  let createInput;
  const result = await executeRunCandidateReplanAction(action.id, { candidateVersionId: action.candidateVersionId, expectedRunStateVersion: 6, reason: "Replace the Candidate plan.", idempotencyKey: "replan-1", researcherConfirmed: true }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 6, status: "planned", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1 }, candidates: [current], workflowStages: [] }),
    getBrief: async () => ({ versions: [{ id: "BRF-1", version: 1 }] }),
    buildPlan: () => ({ planHash: "sha256:plan", stages: [] }),
    verifyPlan: () => ({ status: "passed", classification: "correct", verificationHash: "sha256:verification" }),
    createReplan: async (_actionId, input) => { createInput = input; return { action: { ...action, status: "awaiting-researcher" }, replanReturn: { id: "CARP-1", planHash: input.plan.planHash }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "awaiting-researcher");
  assert.equal(createInput.researcherConfirmed, true);
});

test("approved Replan decision returns Action to waiting-for-adapter", async () => {
  const replanReturn = { id: "CARP-1", planHash: `sha256:${"a".repeat(64)}`, verificationHash: `sha256:${"b".repeat(64)}` };
  const action = { id: "CANA-REPLAN", runId: "RUN-1", route: "replan", status: "awaiting-researcher", replanReturn };
  const result = await decideRunCandidateReplanAction(action.id, { replanReturnId: replanReturn.id, decision: "approved", expectedPlanHash: replanReturn.planHash, expectedVerificationHash: replanReturn.verificationHash, reason: "Approve replacement plan.", idempotencyKey: "replan-decision-1", researcherConfirmed: true }, {
    getAction: async () => action,
    decideReplan: async () => ({ action: { ...action, status: "waiting-for-adapter" }, replanReturn: { ...replanReturn, decision: { decision: "approved" } }, decision: { decision: "approved" }, created: true }),
    getRun: async () => ({ run: { id: "RUN-1" } })
  });
  assert.equal(result.candidateAction.status, "waiting-for-adapter");
  assert.equal(result.candidateReplanDecision.decision, "approved");
});

test("approved Replan generates a replacement Candidate and fresh review Action", async () => {
  const replanReturn = { id: "CARP-1", actionId: "CANA-REPLAN", returnHash: `sha256:${"a".repeat(64)}`, decision: { id: "CARD-1", decision: "approved", decisionHash: `sha256:${"b".repeat(64)}` } };
  const action = { id: "CANA-REPLAN", candidateId: "CAND-1", candidateVersionId: "CAND-1-V1", findingId: "CANF-1", runId: "RUN-1", route: "replan", status: "waiting-for-adapter", replanReturn, replanGenerationReturn: null };
  const current = candidate({ artifactType: "task-plan" });
  let completion;
  const result = await executeRunCandidateReplanGeneration(action.id, { candidateVersionId: action.candidateVersionId, expectedRunStateVersion: 6, replanReturnId: replanReturn.id, replanDecisionId: replanReturn.decision.id, expectedReplanReturnHash: replanReturn.returnHash, expectedReplanDecisionHash: replanReturn.decision.decisionHash, reason: "Generate replacement.", idempotencyKey: "replan-generation-1", researcherConfirmed: true }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 6, status: "planned" }, candidates: [current] }),
    buildGeneration: () => ({ content: { stages: [], dependencies: [], stopConditions: ["stop"] }, changedFields: ["stages"], generationHash: "sha256:generation" }),
    routeGenerator: generatorRoute("approved-replan-task-plan-generator", "candidate-replan-task-plan-generator-v1", "candidate-replan-task-plan-verifier-v1"),
    verifyGeneration: () => ({ status: "passed", classification: "correct", verificationHash: "sha256:verification" }),
    createVersion: async () => ({ version: { id: "CAND-1-V2" }, created: true }),
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", status: "awaiting-researcher" } }),
    completeGeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, replanGenerationReturn: { id: "CAGP-1", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(result.freshVerificationAction.status, "awaiting-researcher");
  assert.equal(completion.candidateVersionId, "CAND-1-V2");
});

test("approved Evidence Replan regenerates from the exact local Source set", async () => {
  const returnHash = `sha256:${"a".repeat(64)}`;
  const decisionHash = `sha256:${"b".repeat(64)}`;
  const version = { id: "CAND-E-V1", candidateVersionId: "CAND-E-V1", candidateId: "CAND-E", version: 1, contentHash: "sha256:parent", sourceSpanIds: ["LIT-1:p2"], content: { title: "Old", summary: "Overstated", limitations: [], sourceCitations: [{ sourceSpanId: "LIT-1:p2", quote: "Exact reported statement." }] } };
  const replanReturn = { id: "CARP-E", actionId: "CANA-E", findingId: "CANF-E", researchBriefId: "BRF-1", researchBriefVersion: 1, returnHash, planHash: "sha256:plan", decision: { id: "CARD-E", decision: "approved", decisionHash }, plan: { artifactType: "evidence-draft" } };
  const action = { id: "CANA-E", candidateId: "CAND-E", candidateVersionId: version.id, findingId: "CANF-E", runId: "RUN-1", route: "replan", status: "waiting-for-adapter", replanReturn, replanGenerationReturn: null };
  const current = { id: "CAND-E", runId: "RUN-1", projectId: "PRJ-1", artifactType: "evidence-draft", currentVersion: version, versions: [version], findings: [] };
  let createdInput;
  let completion;
  const result = await executeRunCandidateReplanGeneration(action.id, { candidateVersionId: version.id, expectedRunStateVersion: 6, replanReturnId: replanReturn.id, replanDecisionId: replanReturn.decision.id, expectedReplanReturnHash: returnHash, expectedReplanDecisionHash: decisionHash, reason: "Generate source-grounded replacement.", idempotencyKey: "evidence-replan-generation-1", researcherConfirmed: true }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 6, status: "planned", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1 }, candidates: [current] }),
    getBrief: async () => ({ versions: [{ id: "BRF-1", version: 1, title: "Evidence brief" }] }),
    readSourceSpan: async () => ({ sourceSpan: { documentId: "LIT-1", documentTitle: "Paper", pageNumber: 2, textContent: "Page text. Exact reported statement." } }),
    routeGenerator: generatorRoute("approved-replan-evidence-draft-generator", "candidate-replan-evidence-draft-generator-v1", "candidate-replan-evidence-draft-verifier-v1"),
    createVersion: async (_actionId, input) => { createdInput = input; return { version: { id: "CAND-E-V2" }, created: true }; },
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", status: "awaiting-researcher" } }),
    completeGeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, replanGenerationReturn: { id: "CAGP-E", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(createdInput.expectedArtifactType, "evidence-draft");
  assert.deepEqual(createdInput.sourceSpanIds, ["LIT-1:p2"]);
  assert.equal(completion.artifactType, "evidence-draft");
  assert.deepEqual(completion.sourceSpanIds, ["LIT-1:p2"]);
});

test("approved Structured Replan reruns deterministic extraction with explicit unknowns", async () => {
  const returnHash = `sha256:${"a".repeat(64)}`;
  const decisionHash = `sha256:${"b".repeat(64)}`;
  const version = { id: "CAND-S-V1", candidateVersionId: "CAND-S-V1", candidateId: "CAND-S", version: 1, contentHash: "sha256:parent", sourceSpanIds: ["LIT-1:p2"], content: { components: [{ role: "substrate", rawSmiles: "invented" }], conditions: [], unknowns: [], sourceCitations: [{ sourceSpanId: "LIT-1:p2", quote: "palladium catalyst was used" }] } };
  const replanReturn = { id: "CARP-S", actionId: "CANA-S", findingId: "CANF-S", researchBriefId: "BRF-1", researchBriefVersion: 1, returnHash, planHash: "sha256:plan", decision: { id: "CARD-S", decision: "approved", decisionHash }, plan: { artifactType: "structured-extraction" } };
  const action = { id: "CANA-S", candidateId: "CAND-S", candidateVersionId: version.id, findingId: "CANF-S", runId: "RUN-1", route: "replan", status: "waiting-for-adapter", replanReturn, replanGenerationReturn: null };
  const current = { id: "CAND-S", runId: "RUN-1", projectId: "PRJ-1", artifactType: "structured-extraction", currentVersion: version, versions: [version], findings: [] };
  let createdInput;
  let completion;
  const result = await executeRunCandidateReplanGeneration(action.id, { candidateVersionId: version.id, expectedRunStateVersion: 6, replanReturnId: replanReturn.id, replanDecisionId: replanReturn.decision.id, expectedReplanReturnHash: returnHash, expectedReplanDecisionHash: decisionHash, reason: "Generate structured replacement.", idempotencyKey: "structured-replan-generation-1", researcherConfirmed: true }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 6, status: "planned", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1 }, candidates: [current] }),
    getBrief: async () => ({ versions: [{ id: "BRF-1", version: 1, title: "Structured brief" }] }),
    readSourceSpan: async () => ({ sourceSpan: { documentId: "LIT-1", documentTitle: "Paper", pageNumber: 2, textContent: "The palladium catalyst was used in THF with K2CO3 at 80 C for 2 h." } }),
    routeGenerator: generatorRoute("approved-replan-structured-extraction-generator", "candidate-replan-structured-extraction-generator-v1", "candidate-replan-structured-extraction-verifier-v1"),
    createVersion: async (_actionId, input) => { createdInput = input; return { version: { id: "CAND-S-V2" }, created: true }; },
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", status: "awaiting-researcher" } }),
    completeGeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, replanGenerationReturn: { id: "CAGP-S", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(createdInput.expectedArtifactType, "structured-extraction");
  assert.deepEqual(createdInput.content.components, []);
  assert.ok(createdInput.content.unknowns.includes("substrate-smiles"));
  assert.equal(completion.artifactType, "structured-extraction");
});

test("approved Hypothesis Replan restores Evidence-bound causal uncertainty", async () => {
  const returnHash = `sha256:${"a".repeat(64)}`;
  const decisionHash = `sha256:${"b".repeat(64)}`;
  const version = { id: "CAND-H-V1", candidateVersionId: "CAND-H-V1", candidateId: "CAND-H", version: 1, contentHash: "sha256:parent", sourceSpanIds: ["LIT-1:p2"], content: { evidenceDraftArtifactId: "ART-E", statement: "Causality is proven." } };
  const replanReturn = { id: "CARP-H", actionId: "CANA-H", findingId: "CANF-H", runId: "RUN-1", researchBriefId: "BRF-1", researchBriefVersion: 1, returnHash, planHash: "sha256:plan", decision: { id: "CARD-H", decision: "approved", decisionHash }, plan: { artifactType: "hypothesis-draft" } };
  const action = { id: "CANA-H", candidateId: "CAND-H", candidateVersionId: version.id, findingId: "CANF-H", runId: "RUN-1", route: "replan", status: "waiting-for-adapter", replanReturn, replanGenerationReturn: null };
  const current = { id: "CAND-H", runId: "RUN-1", projectId: "PRJ-1", artifactType: "hypothesis-draft", currentVersion: version, versions: [version], findings: [] };
  const evidenceArtifact = { id: "ART-E", artifactType: "evidence-draft", version: 1, status: "approved", sourceSpanIds: ["LIT-1:p2"], content: { title: "Evidence", sourceSpanIds: ["LIT-1:p2"], sourceCitations: [{ sourceSpanId: "LIT-1:p2" }], structuredChemistry: [{ conditions: { catalysts: ["Pd"], reportedYieldPercent: 82 } }], limitations: ["substrate-smiles"] } };
  let createdInput;
  let completion;
  const result = await executeRunCandidateReplanGeneration(action.id, { candidateVersionId: version.id, expectedRunStateVersion: 6, replanReturnId: replanReturn.id, replanDecisionId: replanReturn.decision.id, expectedReplanReturnHash: returnHash, expectedReplanDecisionHash: decisionHash, reason: "Generate hypothesis replacement.", idempotencyKey: "hypothesis-replan-generation-1", researcherConfirmed: true }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 6, status: "planned", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1 }, candidates: [current], artifacts: [evidenceArtifact] }),
    getBrief: async () => ({ versions: [{ id: "BRF-1", version: 1, title: "Hypothesis brief" }] }),
    routeGenerator: generatorRoute("approved-replan-hypothesis-draft-generator", "candidate-replan-hypothesis-draft-generator-v1", "candidate-replan-hypothesis-draft-verifier-v1"),
    createVersion: async (_actionId, input) => { createdInput = input; return { version: { id: "CAND-H-V2" }, created: true }; },
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", status: "awaiting-researcher" } }),
    completeGeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, replanGenerationReturn: { id: "CAGP-H", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(createdInput.expectedArtifactType, "hypothesis-draft");
  assert.equal(createdInput.content.causalStatus, "not-established");
  assert.equal(createdInput.content.falsifiers.length, 2);
  assert.equal(completion.artifactType, "hypothesis-draft");
});

test("approved Experiment Proposal Replan requires a new researcher design", async () => {
  const returnHash = `sha256:${"a".repeat(64)}`;
  const decisionHash = `sha256:${"b".repeat(64)}`;
  const version = { id: "CAND-P-V1", candidateVersionId: "CAND-P-V1", candidateId: "CAND-P", version: 1, contentHash: "sha256:parent", sourceSpanIds: ["LIT-1:p2"], content: { hypothesisArtifactId: "HYP-1", objective: "Overbroad design" } };
  const replanReturn = { id: "CARP-P", actionId: "CANA-P", findingId: "CANF-P", runId: "RUN-1", researchBriefId: "BRF-1", researchBriefVersion: 1, returnHash, planHash: "sha256:plan", decision: { id: "CARD-P", decision: "approved", decisionHash }, plan: { artifactType: "experiment-proposal" } };
  const action = { id: "CANA-P", candidateId: "CAND-P", candidateVersionId: version.id, findingId: "CANF-P", runId: "RUN-1", route: "replan", status: "waiting-for-adapter", replanReturn, replanGenerationReturn: null };
  const current = { id: "CAND-P", runId: "RUN-1", projectId: "PRJ-1", artifactType: "experiment-proposal", currentVersion: version, versions: [version], findings: [] };
  const proposalDesign = { hypothesisId: "HYP-1", objective: "Test ligand effect.", variable: "ligand", baselineValue: "L0", testValue: "L1", fixedVariables: { temperatureC: 80 }, controls: ["matched baseline"], measurement: "yield", expectedOutcome: "increase", falsifyingOutcome: "no increase", rationale: "single-variable test", sourceSpanIds: ["LIT-1:p2"], safetyBoundaries: ["researcher-only"], stopConditions: ["stop after comparison"] };
  let createdInput;
  let completion;
  const result = await executeRunCandidateReplanGeneration(action.id, { candidateVersionId: version.id, expectedRunStateVersion: 6, replanReturnId: replanReturn.id, replanDecisionId: replanReturn.decision.id, expectedReplanReturnHash: returnHash, expectedReplanDecisionHash: decisionHash, reason: "Generate proposal replacement.", idempotencyKey: "proposal-replan-generation-1", researcherConfirmed: true, proposalDesign }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 6, status: "planned", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1 }, candidates: [current], artifacts: [] }),
    getBrief: async () => ({ versions: [{ id: "BRF-1", version: 1, title: "Proposal brief" }] }),
    loadState: async () => ({ hypotheses: [{ id: "HYP-1", title: "Ligand effect", statement: "Ligand L1 may improve yield.", status: "active", confidence: 0.5 }] }),
    routeGenerator: generatorRoute("approved-replan-experiment-proposal-generator", "candidate-replan-experiment-proposal-generator-v1", "candidate-replan-experiment-proposal-verifier-v1"),
    createVersion: async (_actionId, input) => { createdInput = input; return { version: { id: "CAND-P-V2" }, created: true }; },
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", status: "awaiting-researcher" } }),
    completeGeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, replanGenerationReturn: { id: "CAGP-P", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(createdInput.expectedArtifactType, "experiment-proposal");
  assert.equal(createdInput.content.executionAuthority, "researcher-only");
  assert.equal(createdInput.content.experiment.change.testValue, "L1");
  assert.equal(completion.artifactType, "experiment-proposal");
});

test("approved Result Analysis Replan reloads the authoritative Proposal and Result chain", async () => {
  const returnHash = `sha256:${"a".repeat(64)}`;
  const decisionHash = `sha256:${"b".repeat(64)}`;
  const version = { id: "CAND-A-V1", candidateVersionId: "CAND-A-V1", candidateId: "CAND-A", version: 1, contentHash: "sha256:parent", sourceSpanIds: [], content: { classification: "overbroad" } };
  const replanReturn = { id: "CARP-A", actionId: "CANA-A", findingId: "CANF-A", runId: "RUN-1", researchBriefId: "BRF-1", researchBriefVersion: 1, returnHash, planHash: "sha256:plan", decision: { id: "CARD-A", decision: "approved", decisionHash }, plan: { artifactType: "result-analysis" } };
  const action = { id: "CANA-A", candidateId: "CAND-A", candidateVersionId: version.id, findingId: "CANF-A", runId: "RUN-1", route: "replan", status: "waiting-for-adapter", replanReturn, replanGenerationReturn: null };
  const current = { id: "CAND-A", runId: "RUN-1", projectId: "PRJ-1", artifactType: "result-analysis", currentVersion: version, versions: [version], findings: [] };
  const proposalVersion = { id: "CAND-P-V1", contentHash: "sha256:proposal-content", content: { proposalHash: "sha256:proposal", experiment: { measurement: "isolated yield" } } };
  const proposalCandidate = { id: "CAND-P", runId: "RUN-1", projectId: "PRJ-1", artifactType: "experiment-proposal", currentVersion: proposalVersion, versions: [proposalVersion], findings: [] };
  const proposalApproval = { id: "SCA-P", runId: "RUN-1", candidateId: "CAND-P", candidateVersionId: "CAND-P-V1", approvalType: "experiment-proposal", status: "approved", researcherConfirmed: true };
  const proposalExperimentLink = { id: "APE-1", runId: "RUN-1", proposalCandidateId: "CAND-P", proposalCandidateVersionId: "CAND-P-V1", experimentId: "EXP-1", proposalHash: "sha256:proposal", executionAuthority: "researcher-only" };
  let createdInput;
  let completion;
  const result = await executeRunCandidateReplanGeneration(action.id, { candidateVersionId: version.id, expectedRunStateVersion: 8, replanReturnId: replanReturn.id, replanDecisionId: replanReturn.decision.id, expectedReplanReturnHash: returnHash, expectedReplanDecisionHash: decisionHash, reason: "Generate authoritative Analysis replacement.", idempotencyKey: "analysis-replan-generation-1", researcherConfirmed: true }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 8, status: "planned", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1 }, candidates: [current, proposalCandidate], artifacts: [], scientificCandidateApprovals: [proposalApproval], proposalExperimentLinks: [proposalExperimentLink] }),
    getBrief: async () => ({ versions: [{ id: "BRF-1", version: 1, title: "Analysis brief" }] }),
    loadState: async () => ({ experimentResults: [{ id: "EXR-1", projectId: "PRJ-1", experimentId: "EXP-1", evidenceId: "EVD-1", reactionId: "RXN-1", summary: "The isolated yield improved as expected.", researcherConfirmed: true, immutable: true }], reactions: [{ id: "RXN-1", projectId: "PRJ-1", yieldPercent: 82, immutable: true }] }),
    routeGenerator: generatorRoute("approved-replan-result-analysis-generator", "candidate-replan-result-analysis-generator-v1", "candidate-replan-result-analysis-verifier-v1"),
    createVersion: async (_actionId, input) => { createdInput = input; return { version: { id: "CAND-A-V2" }, created: true }; },
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", status: "awaiting-researcher" } }),
    completeGeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, replanGenerationReturn: { id: "CAGP-A", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(createdInput.expectedArtifactType, "result-analysis");
  assert.equal(createdInput.content.proposalCandidateId, "CAND-P");
  assert.equal(createdInput.content.experimentResultId, "EXR-1");
  assert.equal(createdInput.content.observedValue, 82);
  assert.equal(createdInput.content.sourceCandidateContentUsed, false);
  assert.equal(completion.artifactType, "result-analysis");
});

test("critically flawed Candidate is fully replaced and freshly verified", async () => {
  const action = { id: "CANA-CRITICAL", candidateId: "CAND-1", candidateVersionId: "CAND-1-V1", findingId: "CANF-CRITICAL", runId: "RUN-1", route: "regenerate", status: "waiting-for-adapter", criticalGenerationReturn: null };
  const current = candidate({ artifactType: "task-plan", findings: [{ id: "CANF-CRITICAL", classification: "critically-flawed" }] });
  let completion;
  const result = await executeRunCandidateCriticalGeneration(action.id, { candidateVersionId: action.candidateVersionId, expectedRunStateVersion: 7, reason: "Discard and replace.", idempotencyKey: "critical-generation-1", researcherConfirmed: true }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 7, status: "planned", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1, workflowProtocolId: "reaction-optimization-v1", workflowProtocolVersion: 2 }, candidates: [current], workflowStages: [] }),
    getBrief: async () => ({ versions: [{ id: "BRF-1", version: 1 }] }),
    buildGeneration: () => ({ content: { stages: [], dependencies: [], stopConditions: [], sourceCandidateContentUsed: false }, generationHash: "sha256:generation" }),
    routeGenerator: generatorRoute("critical-task-plan-generator", "candidate-critical-task-plan-generator-v1", "candidate-critical-task-plan-verifier-v1"),
    verifyGeneration: () => ({ status: "passed", classification: "correct", verificationHash: "sha256:verification" }),
    createVersion: async () => ({ version: { id: "CAND-1-V2" }, created: true }),
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", status: "awaiting-researcher" } }),
    completeGeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, criticalGenerationReturn: { id: "CAGC-1", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(result.freshVerificationAction.status, "awaiting-researcher");
  assert.equal(completion.discardedCandidateVersionId, "CAND-1-V1");
  assert.equal(completion.candidateVersionId, "CAND-1-V2");
});

test("critically flawed Evidence Draft is rebuilt from verified exact Source quotes", async () => {
  const action = { id: "CANA-EVIDENCE", candidateId: "CAND-E", candidateVersionId: "CAND-E-V1", findingId: "CANF-E", runId: "RUN-1", route: "regenerate", status: "waiting-for-adapter", criticalGenerationReturn: null };
  const version = { id: "CAND-E-V1", candidateVersionId: "CAND-E-V1", candidateId: "CAND-E", version: 1, contentHash: "sha256:flawed", sourceSpanIds: ["LIT-1:p2"], content: { summary: "Unsupported", sourceCitations: [{ sourceSpanId: "LIT-1:p2", quote: "Exact reported statement." }] } };
  const current = { id: "CAND-E", runId: "RUN-1", projectId: "PRJ-1", artifactType: "evidence-draft", currentVersion: version, versions: [version], findings: [{ id: "CANF-E", classification: "critically-flawed", findingHash: "sha256:finding" }] };
  let completion;
  const result = await executeRunCandidateCriticalGeneration(action.id, { candidateVersionId: version.id, expectedRunStateVersion: 7, reason: "Rebuild evidence.", idempotencyKey: "evidence-critical-1", researcherConfirmed: true }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 7, status: "planned", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1, workflowProtocolId: "reaction-optimization-v1", workflowProtocolVersion: 2 }, candidates: [current], workflowStages: [] }),
    getBrief: async () => ({ versions: [{ id: "BRF-1", version: 1, title: "Evidence brief" }] }),
    readSourceSpan: async () => ({ sourceSpan: { documentId: "LIT-1", documentTitle: "Paper", pageNumber: 2, textContent: "Page text. Exact reported statement." } }),
    routeGenerator: generatorRoute("critical-evidence-draft-generator", "candidate-critical-evidence-draft-generator-v1", "candidate-critical-evidence-draft-verifier-v1"),
    createVersion: async (_actionId, input) => ({ version: { id: "CAND-E-V2" }, created: true, input }),
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", status: "awaiting-researcher" } }),
    completeGeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, criticalGenerationReturn: { id: "CAGC-E", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(completion.artifactType, "evidence-draft");
  assert.deepEqual(completion.sourceSpanIds, ["LIT-1:p2"]);
});

test("critically flawed Structured Extraction is rebuilt by the deterministic Chemistry Extractor", async () => {
  const action = { id: "CANA-STRUCT", candidateId: "CAND-S", candidateVersionId: "CAND-S-V1", findingId: "CANF-S", runId: "RUN-1", route: "regenerate", status: "waiting-for-adapter", criticalGenerationReturn: null };
  const version = { id: "CAND-S-V1", candidateVersionId: "CAND-S-V1", candidateId: "CAND-S", version: 1, contentHash: "sha256:flawed", sourceSpanIds: ["LIT-1:p2"], content: { components: [{ role: "substrate", rawSmiles: "invented" }], conditions: [], unknowns: [], sourceCitations: [{ sourceSpanId: "LIT-1:p2", quote: "palladium catalyst was used" }] } };
  const current = { id: "CAND-S", runId: "RUN-1", projectId: "PRJ-1", artifactType: "structured-extraction", currentVersion: version, versions: [version], findings: [{ id: "CANF-S", classification: "critically-flawed", findingHash: "sha256:finding" }] };
  let createdInput;
  let completion;
  const result = await executeRunCandidateCriticalGeneration(action.id, { candidateVersionId: version.id, expectedRunStateVersion: 7, reason: "Rebuild structured extraction.", idempotencyKey: "structured-critical-1", researcherConfirmed: true }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 7, status: "planned", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1, workflowProtocolId: "reaction-optimization-v1", workflowProtocolVersion: 2 }, candidates: [current], workflowStages: [] }),
    getBrief: async () => ({ versions: [{ id: "BRF-1", version: 1, title: "Structured brief" }] }),
    readSourceSpan: async () => ({ sourceSpan: { documentId: "LIT-1", documentTitle: "Paper", pageNumber: 2, textContent: "The palladium catalyst was used in THF with K2CO3 at 80 C for 2 h." } }),
    routeGenerator: generatorRoute("critical-structured-extraction-generator", "candidate-critical-structured-extraction-generator-v1", "candidate-critical-structured-extraction-verifier-v1"),
    createVersion: async (_actionId, input) => { createdInput = input; return { version: { id: "CAND-S-V2" }, created: true }; },
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", status: "awaiting-researcher" } }),
    completeGeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, criticalGenerationReturn: { id: "CAGC-S", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(createdInput.expectedArtifactType, "structured-extraction");
  assert.deepEqual(createdInput.content.components, []);
  assert.ok(createdInput.content.unknowns.includes("substrate-smiles"));
  assert.equal(completion.artifactType, "structured-extraction");
});

test("critically flawed Hypothesis Draft is rebuilt only from approved Evidence", async () => {
  const action = { id: "CANA-H", candidateId: "CAND-H", candidateVersionId: "CAND-H-V1", findingId: "CANF-H", runId: "RUN-1", route: "regenerate", status: "waiting-for-adapter", criticalGenerationReturn: null };
  const version = { id: "CAND-H-V1", candidateVersionId: "CAND-H-V1", candidateId: "CAND-H", version: 1, contentHash: "sha256:flawed", sourceSpanIds: ["LIT-1:p2"], content: { evidenceDraftArtifactId: "ART-E", statement: "Causality is proven." } };
  const current = { id: "CAND-H", runId: "RUN-1", projectId: "PRJ-1", artifactType: "hypothesis-draft", currentVersion: version, versions: [version], findings: [{ id: "CANF-H", classification: "critically-flawed", findingHash: "sha256:finding" }] };
  const evidenceArtifact = { id: "ART-E", artifactType: "evidence-draft", version: 1, status: "approved", sourceSpanIds: ["LIT-1:p2"], content: { title: "Evidence", sourceSpanIds: ["LIT-1:p2"], sourceCitations: [{ sourceSpanId: "LIT-1:p2" }], structuredChemistry: [{ conditions: { catalysts: ["Pd"], reportedYieldPercent: 82 } }], limitations: ["substrate-smiles"] } };
  let createdInput;
  let completion;
  const result = await executeRunCandidateCriticalGeneration(action.id, { candidateVersionId: version.id, expectedRunStateVersion: 7, reason: "Rebuild hypothesis.", idempotencyKey: "hypothesis-critical-1", researcherConfirmed: true }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 7, status: "planned", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1, workflowProtocolId: "reaction-optimization-v1", workflowProtocolVersion: 2 }, candidates: [current], artifacts: [evidenceArtifact], workflowStages: [] }),
    getBrief: async () => ({ versions: [{ id: "BRF-1", version: 1, title: "Hypothesis brief" }] }),
    routeGenerator: generatorRoute("critical-hypothesis-draft-generator", "candidate-critical-hypothesis-draft-generator-v1", "candidate-critical-hypothesis-draft-verifier-v1"),
    createVersion: async (_actionId, input) => { createdInput = input; return { version: { id: "CAND-H-V2" }, created: true }; },
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", status: "awaiting-researcher" } }),
    completeGeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, criticalGenerationReturn: { id: "CAGC-H", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(createdInput.expectedArtifactType, "hypothesis-draft");
  assert.equal(createdInput.content.assertionStatus, "inferred");
  assert.equal(createdInput.content.causalStatus, "not-established");
  assert.equal(completion.artifactType, "hypothesis-draft");
});

test("critically flawed Experiment Proposal requires a researcher-confirmed replacement design", async () => {
  const action = { id: "CANA-P", candidateId: "CAND-P", candidateVersionId: "CAND-P-V1", findingId: "CANF-P", runId: "RUN-1", route: "regenerate", status: "waiting-for-adapter", criticalGenerationReturn: null };
  const version = { id: "CAND-P-V1", candidateVersionId: "CAND-P-V1", candidateId: "CAND-P", version: 1, contentHash: "sha256:flawed", sourceSpanIds: ["LIT-1:p2"], content: { hypothesisArtifactId: "HYP-1", executionAuthority: "agent-only" } };
  const current = { id: "CAND-P", runId: "RUN-1", projectId: "PRJ-1", artifactType: "experiment-proposal", currentVersion: version, versions: [version], findings: [{ id: "CANF-P", classification: "critically-flawed", findingHash: "sha256:finding" }] };
  const proposalDesign = { hypothesisId: "HYP-1", objective: "Test ligand effect on yield.", variable: "ligand", baselineValue: "L0", testValue: "L1", fixedVariables: { substrate: "S1", temperatureC: 80 }, controls: ["matched baseline"], measurement: "isolated yield", expectedOutcome: "Yield increases.", falsifyingOutcome: "Yield is unchanged or lower.", rationale: "One variable tests the active Hypothesis.", sourceSpanIds: ["LIT-1:p2"], safetyBoundaries: ["Researcher-only execution."], stopConditions: ["Stop after one comparison."] };
  let createdInput;
  let completion;
  const result = await executeRunCandidateCriticalGeneration(action.id, { candidateVersionId: version.id, expectedRunStateVersion: 7, reason: "Rebuild proposal.", idempotencyKey: "proposal-critical-1", researcherConfirmed: true, proposalDesign }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 7, status: "planned", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1, workflowProtocolId: "reaction-optimization-v1", workflowProtocolVersion: 2 }, candidates: [current], artifacts: [], workflowStages: [] }),
    getBrief: async () => ({ versions: [{ id: "BRF-1", version: 1, title: "Proposal brief" }] }),
    loadState: async () => ({ hypotheses: [{ id: "HYP-1", title: "Ligand effect", statement: "Ligand L1 may improve yield.", status: "active", confidence: 0.5 }] }),
    routeGenerator: generatorRoute("critical-experiment-proposal-generator", "candidate-critical-experiment-proposal-generator-v1", "candidate-critical-experiment-proposal-verifier-v1"),
    createVersion: async (_actionId, input) => { createdInput = input; return { version: { id: "CAND-P-V2" }, created: true }; },
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", status: "awaiting-researcher" } }),
    completeGeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, criticalGenerationReturn: { id: "CAGC-P", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(createdInput.expectedArtifactType, "experiment-proposal");
  assert.equal(createdInput.content.executionAuthority, "researcher-only");
  assert.equal(createdInput.content.experiment.change.variable, "ligand");
  assert.equal(completion.artifactType, "experiment-proposal");
});

test("critically flawed Result Analysis reloads the approved Proposal and formal Result", async () => {
  const action = { id: "CANA-A", candidateId: "CAND-A", candidateVersionId: "CAND-A-V1", findingId: "CANF-A", runId: "RUN-1", route: "regenerate", status: "waiting-for-adapter", criticalGenerationReturn: null };
  const version = { id: "CAND-A-V1", candidateVersionId: "CAND-A-V1", candidateId: "CAND-A", version: 1, contentHash: "sha256:flawed", sourceSpanIds: [], content: { proposalCandidateId: "FABRICATED", experimentResultId: "FABRICATED", observedOutcome: "Fabricated result", formalRecordWritten: true } };
  const current = { id: "CAND-A", runId: "RUN-1", projectId: "PRJ-1", artifactType: "result-analysis", currentVersion: version, versions: [version], findings: [{ id: "CANF-A", classification: "critically-flawed", findingHash: "sha256:finding" }] };
  const proposalVersion = { id: "CAND-P-V1", contentHash: "sha256:proposal-content", content: { proposalHash: "sha256:proposal", experiment: { measurement: "isolated yield" } } };
  const proposalCandidate = { id: "CAND-P", runId: "RUN-1", projectId: "PRJ-1", artifactType: "experiment-proposal", currentVersion: proposalVersion, versions: [proposalVersion], findings: [] };
  const proposalApproval = { id: "SCA-P", runId: "RUN-1", candidateId: "CAND-P", candidateVersionId: "CAND-P-V1", approvalType: "experiment-proposal", status: "approved", researcherConfirmed: true };
  const proposalExperimentLink = { id: "APE-1", runId: "RUN-1", proposalCandidateId: "CAND-P", proposalCandidateVersionId: "CAND-P-V1", experimentId: "EXP-1", proposalHash: "sha256:proposal", executionAuthority: "researcher-only" };
  let createdInput;
  let completion;
  const result = await executeRunCandidateCriticalGeneration(action.id, { candidateVersionId: version.id, expectedRunStateVersion: 8, reason: "Rebuild analysis from formal records.", idempotencyKey: "analysis-critical-1", researcherConfirmed: true }, {
    getAction: async () => action,
    getRun: async () => ({ run: { id: "RUN-1", stateVersion: 8, status: "planned", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1, workflowProtocolId: "reaction-optimization-v1", workflowProtocolVersion: 2 }, candidates: [current, proposalCandidate], artifacts: [], workflowStages: [], scientificCandidateApprovals: [proposalApproval], proposalExperimentLinks: [proposalExperimentLink] }),
    getBrief: async () => ({ versions: [{ id: "BRF-1", version: 1, title: "Analysis brief" }] }),
    loadState: async () => ({ experimentResults: [{ id: "EXR-1", projectId: "PRJ-1", experimentId: "EXP-1", evidenceId: "EVD-1", reactionId: "RXN-1", summary: "The isolated yield improved as expected.", researcherConfirmed: true, immutable: true }], reactions: [{ id: "RXN-1", projectId: "PRJ-1", yieldPercent: 82, immutable: true }] }),
    routeGenerator: generatorRoute("critical-result-analysis-generator", "candidate-critical-result-analysis-generator-v1", "candidate-critical-result-analysis-verifier-v1"),
    createVersion: async (_actionId, input) => { createdInput = input; return { version: { id: "CAND-A-V2" }, created: true }; },
    verifyCandidate: async () => ({ finding: { id: "CANF-FRESH" }, action: { id: "CANA-FRESH", status: "awaiting-researcher" } }),
    completeGeneration: async (_actionId, input) => { completion = input; return { action: { ...action, status: "completed" }, criticalGenerationReturn: { id: "CAGC-A", ...input }, created: true }; }
  });
  assert.equal(result.candidateAction.status, "completed");
  assert.equal(createdInput.expectedArtifactType, "result-analysis");
  assert.equal(createdInput.content.proposalCandidateId, "CAND-P");
  assert.equal(createdInput.content.experimentResultId, "EXR-1");
  assert.equal(createdInput.content.observedValue, 82);
  assert.equal(createdInput.content.observedOutcome.includes("Fabricated"), false);
  assert.equal(createdInput.content.sourceCandidateContentUsed, false);
  assert.equal(createdInput.content.authoritativeInputBinding.formalResultModified, false);
  assert.equal(completion.artifactType, "result-analysis");
});
