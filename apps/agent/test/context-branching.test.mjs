import assert from "node:assert/strict";
import test from "node:test";
import { buildContextBranchReturn, buildContextBranchTask, foldContextBranchReturn } from "../src/index.mjs";

test("Context branch is single-level, scope-bound and returns a typed fold snapshot", () => {
  const task = buildContextBranchTask({ runId: "RUN-1", parentStepId: "STEP-1", parentContextManifestId: "CTX-1", branchItemId: "ITEM-1", objective: "Summarize one independent evidence cluster.", inputRefs: ["LIT:p1"], allowedSourceSpanIds: ["LIT:p1"], allowedArtifactIds: ["ART-1"], allowedMemoryIds: ["MEM-1"], maxTokens: 500 });
  const returned = buildContextBranchReturn({ task, summary: "The source reports one bounded condition.", sourceSpanIds: ["LIT:p1"], artifactIds: ["ART-1"], memoryIds: ["MEM-1"], findings: [{ code: "F1" }], unknowns: ["concentration"], tokensUsed: 120 });
  const folded = foldContextBranchReturn({ branchId: "CBR-1", branchReturn: returned, preservationContractHash: "sha256:contract" });
  assert.equal(folded.rawObservationIncluded, false);
  assert.equal(folded.summary, returned.summary);
  assert.match(folded.foldHash, /^sha256:/);
  assert.throws(() => buildContextBranchReturn({ task, summary: "escape", sourceSpanIds: ["LIT:p2"] }), (error) => error.code === "CONTEXT_BRANCH_SCOPE_EXPANSION");
  assert.throws(() => buildContextBranchTask({ runId: "RUN-1", parentStepId: "STEP-1", parentContextManifestId: "CTX-1", branchItemId: "ITEM-1", objective: "nested", depth: 2 }), (error) => error.code === "CONTEXT_BRANCH_DEPTH_EXCEEDED");
});
