import assert from "node:assert/strict";
import test from "node:test";
import { createRunAgenticRetrievalPlan } from "../src/services/agentic-retrieval-service.mjs";

test("Agentic Retrieval Plan binds the approved Run and persists a bounded plan", async () => {
  let input;
  const result = await createRunAgenticRetrievalPlan("RUN-AGENTIC-001", {
    agentId: "research-supervisor-001",
    roleId: "research-supervisor",
    queryText: "Which palladium ligand and solvent improve yield?",
    researchMode: "reaction-optimization",
    maxWorkers: 3,
    maxToolCalls: 8,
    maxTokens: 6000,
    maxDurationSeconds: 120,
    evidenceCoverageTarget: 1,
    allowedChannels: [],
    reason: "Create a bounded retrieval plan.",
    idempotencyKey: "agentic-plan-service-001",
    researcherConfirmed: true
  }, {
    getRun: async () => ({ run: { id: "RUN-AGENTIC-001", projectId: "PRJ-001", programId: "PRG-001", status: "planned", stateVersion: 4, verifiedState: { planApproved: true } } }),
    createPlan: async (created) => { input = created; return { plan: { id: "ARP-001", ...created }, created: true }; }
  });
  assert.equal(result.created, true);
  assert.equal(input.runId, "RUN-AGENTIC-001");
  assert.equal(input.plan.intent, "exact-conditions");
  assert.equal(input.plan.branches.length, 3);
  assert.equal(input.plan.branches.every((branch) => branch.sideEffectLevel === "read-only"), true);
});
