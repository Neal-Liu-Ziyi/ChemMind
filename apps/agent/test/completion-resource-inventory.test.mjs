import assert from "node:assert/strict";
import test from "node:test";
import { inventoryCompletionResources } from "../src/index.mjs";

test("Completion resource inventory uses authoritative lifecycle ledgers", () => {
  const inventory = inventoryCompletionResources({
    detail: {
      run: { id: "RUN-INV-1" },
      capabilityLoads: [{ id: "LOAD-1", status: "loaded" }, { id: "LOAD-2", status: "loaded" }],
      capabilityLifecycleEvents: [{ loadId: "LOAD-2", eventType: "released" }],
      skillLoads: [{ id: "SKL-1", status: "loaded" }],
      skillLifecycleEvents: [],
      teamPlans: [{ tasks: [{ id: "TASK-1", status: "planned" }, { id: "TASK-2", status: "returned" }] }],
      steps: [{ id: "STEP-1", status: "waiting-for-tool", verifiedState: { agenticBranch: true } }],
      humanInterventions: [{ avoidable: true }]
    },
    security: { sandboxes: [{ id: "SBX-1", status: "provisioned" }], tokens: [{ tokenId: "TOK-1", status: "active" }] },
    recovery: { jobs: [{ id: "JOB-1", status: "pending" }, { id: "JOB-2", status: "completed" }] }
  });
  assert.deepEqual(inventory.counts, { activeCapabilities: 1, activeSkills: 1, activeSandboxes: 1, activeTokens: 1, activeBranches: 2, activeRecoveryJobs: 1, avoidableInterventionCount: 1 });
  assert.deepEqual(inventory.evidence.activeCapabilityIds, ["LOAD-1"]);
  assert.match(inventory.inventoryHash, /^sha256:/);
});
