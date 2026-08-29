import assert from "node:assert/strict";
import test from "node:test";
import { buildCandidateReplan, verifyCandidateReplan } from "../src/index.mjs";

const action = { id: "CANA-1", route: "replan", candidateVersionId: "CAND-1-V1", findingId: "CANF-1", runId: "RUN-1", budget: { limit: 1 }, attemptNumber: 1 };
const candidate = { id: "CAND-1", artifactType: "experiment-proposal", currentVersion: { id: "CAND-1-V1", contentHash: "sha256:candidate" } };
const finding = { id: "CANF-1", candidateVersionId: "CAND-1-V1", findingHash: "sha256:finding", findings: [{ code: "SCOPE_INVALID", message: "Reassess the experimental scope." }] };
const run = { id: "RUN-1", stateVersion: 7, projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 2, workflowProtocolId: "reaction-optimization-v1", workflowProtocolVersion: 2, budget: { maxTokens: 12000, maxDurationSeconds: 900 } };
const brief = { id: "BRF-1", version: 2 };

test("Candidate Replan freezes scope and cannot expand permissions", () => {
  const plan = buildCandidateReplan({ action, candidate, finding, run, brief, workflowStages: [{ id: "WST-1", stageIndex: 0, stageId: "research-plan", status: "completed" }] });
  assert.equal(plan.stages.length, 4);
  assert.equal(plan.stages.flatMap((stage) => stage.allowedTools).length, 0);
  assert.equal(plan.invariants.currentCandidateMutable, false);
  assert.equal(verifyCandidateReplan({ action, candidate, finding, run, brief, plan }).status, "passed");
});

test("Candidate Replan Verifier rejects permission and hash drift", () => {
  const plan = buildCandidateReplan({ action, candidate, finding, run, brief });
  plan.stages[0].allowedTools = ["search-literature-v1"];
  const verification = verifyCandidateReplan({ action, candidate, finding, run, brief, plan });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "REPLAN_HASH_INVALID"));
  assert.ok(verification.findings.some((item) => item.code === "REPLAN_PERMISSION_EXPANSION"));
});
