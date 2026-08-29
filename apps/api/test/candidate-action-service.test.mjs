import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { executeRunCandidateRetrievalAction, reviseRunCandidate, verifyRunCandidate } from "../src/services/candidate-service.mjs";

const findingHash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;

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
