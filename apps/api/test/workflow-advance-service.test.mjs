import assert from "node:assert/strict";
import test from "node:test";
import { getWorkflowProtocolForResearchMode } from "@auto-r/agent";
import { advanceAgentWorkflow } from "../src/services/workflow-advance-service.mjs";

function detail(mode = "reaction-discovery") {
  const protocol = getWorkflowProtocolForResearchMode(mode);
  return {
    run: {
      id: "RUN-1",
      projectId: "PRJ-1",
      researchMode: mode,
      workflowProtocolId: protocol.protocolId,
      workflowProtocolVersion: protocol.version,
      stateVersion: 1,
      status: "created"
    },
    workflowStages: protocol.workflowStages.map((stage, stageIndex) => ({
      ...stage,
      stageIndex,
      status: stageIndex === 0 ? "ready" : "pending"
    })),
    artifacts: [],
    approvals: []
  };
}

test("Workflow Advance executes exactly one Harness action and records its state boundary", async () => {
  const before = detail();
  const after = {
    ...before,
    run: { ...before.run, status: "waiting-for-researcher", stateVersion: 3 },
    workflowStages: before.workflowStages.map((stage, index) => ({
      ...stage,
      status: index === 0 ? "waiting-approval" : stage.status
    }))
  };
  let eventInput;
  const result = await advanceAgentWorkflow("RUN-1", {
    reason: "Advance one governed stage.",
    idempotencyKey: "advance-1",
    researcherConfirmed: true
  }, {
    getAdvanceByIdempotencyKey: async () => null,
    getRun: async () => before,
    planRun: async () => after,
    createAdvanceEvent: async (input) => {
      eventInput = input;
      return { event: { id: "WAE-1", ...input }, created: true };
    }
  });
  assert.equal(result.decision.action, "plan-run");
  assert.equal(result.event.outcome, "executed");
  assert.equal(eventInput.runStateVersionBefore, 1);
  assert.equal(eventInput.runStateVersionAfter, 3);
});

test("Workflow Advance never executes a researcher-input-required experiment stage", async () => {
  const current = detail("mechanism");
  current.run.status = "planned";
  current.workflowStages = current.workflowStages.map((stage, index) => ({
    ...stage,
    status: index < 4 ? "completed" : index === 4 ? "ready" : "pending"
  }));
  let executed = false;
  const result = await advanceAgentWorkflow("RUN-1", {
    reason: "Stop at experiment authority.",
    idempotencyKey: "advance-experiment",
    researcherConfirmed: true
  }, {
    getAdvanceByIdempotencyKey: async () => null,
    getRun: async () => current,
    planRun: async () => { executed = true; },
    retrieveLiterature: async () => { executed = true; },
    createEvidenceDraft: async () => { executed = true; },
    createResearchDrafts: async () => { executed = true; },
    createAdvanceEvent: async (input) => ({ event: { id: "WAE-2", ...input }, created: true })
  });
  assert.equal(result.decision.action, "researcher-input-required");
  assert.equal(result.event.outcome, "researcher-input-required");
  assert.equal(executed, false);
});
