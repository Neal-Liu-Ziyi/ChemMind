import assert from "node:assert/strict";
import test from "node:test";
import { decideAgentApproval } from "../src/services/agent-runtime-service.mjs";
import { decideRunScientificCandidateApproval } from "../src/services/scientific-loop-service.mjs";

const payload = {
  decision: "approved",
  reason: "Approve the exact reviewed Workflow output.",
  researcherConfirmed: true
};

test("Generic Workflow approval triggers a boundary-bound automatic Entropy Audit", async () => {
  let auditCall;
  const result = await decideAgentApproval("APR-1", payload, {
    decideApproval: async () => ({ run: { id: "RUN-1" } }),
    auditEntropy: async (runId, options) => { auditCall = { runId, options }; },
    getRun: async () => ({ run: { id: "RUN-1", status: "planned" }, entropyAudits: [] })
  });
  assert.equal(result.run.id, "RUN-1");
  assert.deepEqual(auditCall, {
    runId: "RUN-1",
    options: { boundaryType: "workflow-approval", boundaryId: "APR-1" }
  });
});

test("Scientific Workflow approval triggers the same boundary audit before returning Run detail", async () => {
  let auditCall;
  const result = await decideRunScientificCandidateApproval("SCA-1", payload, {
    decideApproval: async () => ({
      runId: "RUN-2",
      approval: { id: "SCA-1", status: "approved" }
    }),
    auditEntropy: async (runId, options) => { auditCall = { runId, options }; },
    getRun: async () => ({ run: { id: "RUN-2", status: "planned" }, entropyAudits: [] })
  });
  assert.equal(result.candidateApprovalDecision.id, "SCA-1");
  assert.deepEqual(auditCall, {
    runId: "RUN-2",
    options: { boundaryType: "workflow-approval", boundaryId: "SCA-1" }
  });
});
