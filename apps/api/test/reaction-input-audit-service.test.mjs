import assert from "node:assert/strict";
import test from "node:test";
import { auditAgentRunReactionInput } from "../src/services/reaction-input-audit-service.mjs";

const run = {
  id: "RUN-001",
  projectId: "PRJ-001",
  programId: "PRG-001",
  status: "planned",
  stateVersion: 4,
  budget: { maxTokens: 12000, maxDurationSeconds: 900 },
  proposedState: {},
  verifiedState: { planApproved: true }
};

const brief = {
  runId: "RUN-001",
  projectId: "PRJ-001",
  briefId: "BRF-001",
  briefVersion: 2,
  researchMode: "reaction-optimization",
  objective: "Audit a proposed reaction input.",
  scope: [],
  successCriteria: [],
  safetyBoundaries: ["No formal record without researcher confirmation"],
  informationCutoff: "2026-08-28T00:00:00.000Z"
};

const payload = {
  expectedRunStateVersion: 4,
  components: [
    { role: "reactant", name: "aryl bromide", smiles: "CCBr" },
    { role: "product", name: "unknown", smiles: "" }
  ],
  reason: "Check structural completeness.",
  idempotencyKey: "audit-001"
};

test("Reaction Input Audit preflight blocks an unavailable Worker without starting a Step", async () => {
  let started = false;
  await assert.rejects(auditAgentRunReactionInput("RUN-001", payload, {
    runReader: async () => ({ run }),
    workerStatusReader: async () => ({ ready: false, reason: "disabled", attestationReasons: [] }),
    sessionStore: { startDeterministicExecution: async () => { started = true; } }
  }), (error) => error.code === "PYTHON_WORKER_NOT_READY");
  assert.equal(started, false);
});

test("Reaction Input Audit creates only a verified worker-audit Review Draft", async () => {
  let startedTask;
  let completedResult;
  const sessionStore = {
    startDeterministicExecution: async (_runId, _version, task) => {
      startedTask = task;
      return { ...run, status: "waiting-for-worker", stateVersion: 5, stepId: task.stepId };
    },
    completeDeterministicExecution: async (_runId, _version, result) => {
      completedResult = result;
      return { run: { ...run, status: "waiting-for-researcher", stateVersion: 6 }, artifacts: [], approvals: [] };
    },
    failDeterministicExecution: async () => { throw new Error("failure path should not run"); }
  };
  const next = await auditAgentRunReactionInput("RUN-001", payload, {
    sessionStore,
    runReader: async () => ({ run }),
    briefReader: async () => brief,
    workerStatusReader: async () => ({ ready: true }),
    contextPersister: async (manifest) => ({ ...manifest, id: "CTX-001" }),
    workerExecutor: async (task) => ({
      result: {
        protocolVersion: "worker-protocol-v1",
        requestId: task.requestId,
        workerType: "chemistry-worker",
        workerVersion: "chemistry-worker-v1",
        outputSchema: "reaction-input-audit-v1",
        status: "limited",
        artifacts: [{
          artifactType: "reaction-input-audit",
          schemaVersion: "reaction-input-audit-v1",
          components: [
            { position: 0, role: "reactant", name: "aryl bromide", rawSmiles: "CCBr" },
            { position: 1, role: "product", name: "unknown", rawSmiles: "" }
          ],
          roleCounts: { reactant: 1, product: 1 },
          missingStructureFields: ["components.1.smiles"],
          formalRecordReady: false,
          chemistryEncodingPerformed: false
        }],
        observations: [{ kind: "input-contract-audit" }],
        uncertainties: ["One or more structural reactant/product SMILES values are missing."],
        metrics: { componentCount: 2 },
        error: null,
        requestHash: "sha256:request",
        responseHash: "sha256:response",
        executionAuthority: "none",
        databaseWriteAuthority: false,
        networkAuthority: false
      },
      invocation: {
        id: "WIN-001",
        requestId: task.requestId,
        runId: task.runId,
        stepId: task.stepId,
        status: "limited",
        isolationType: "macos-sandbox-exec"
      }
    })
  });
  assert.equal(next.run.status, "waiting-for-researcher");
  assert.equal(startedTask.executionTarget, "worker");
  assert.deepEqual(startedTask.allowedWorkerCapabilities, ["reaction-input-audit"]);
  assert.equal(completedResult.executionSource, "worker");
  assert.equal(completedResult.artifactType, "review");
  assert.equal(completedResult.approvalType, "worker-audit");
  assert.equal(completedResult.verificationReport.classification, "correct");
  assert.equal(completedResult.artifactContent.chemistryEncodingPerformed, false);
  assert.equal(completedResult.artifactContent.formalRecordWritten, false);
});
