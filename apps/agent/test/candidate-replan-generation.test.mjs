import assert from "node:assert/strict";
import test from "node:test";
import { buildTaskPlanCandidateReplacement, verifyTaskPlanCandidateReplacement } from "../src/index.mjs";

const action = { id: "CANA-1", route: "replan", status: "waiting-for-adapter", candidateVersionId: "CAND-1-V1" };
const candidate = { id: "CAND-1", artifactType: "task-plan", currentVersion: { id: "CAND-1-V1", content: { stages: [{ id: "old" }], dependencies: [], stopConditions: [] } } };
const replanReturn = { id: "CARP-1", actionId: "CANA-1", returnHash: "sha256:return", planHash: "sha256:plan", decision: { id: "CARD-1", decision: "approved", decisionHash: "sha256:decision" }, plan: { stages: [{ stageId: "scope", objective: "Reassess scope", roleId: "research-supervisor", outputSchema: "scope-v1" }, { stageId: "generate", objective: "Generate", roleId: "research-supervisor", outputSchema: "candidate-v1" }] } };

test("approved Replan deterministically creates a replacement Task Plan", () => {
  const generation = buildTaskPlanCandidateReplacement({ action, candidate, replanReturn });
  assert.deepEqual(generation.content.stages.map((stage) => stage.id), ["scope", "generate"]);
  assert.deepEqual(generation.content.dependencies, [{ from: "scope", to: "generate" }]);
  assert.equal(verifyTaskPlanCandidateReplacement({ action, candidate, replanReturn, generation }).status, "passed");
});

test("replacement Task Plan Verifier rejects stage drift", () => {
  const generation = buildTaskPlanCandidateReplacement({ action, candidate, replanReturn });
  generation.content.stages[0].id = "changed";
  const verification = verifyTaskPlanCandidateReplacement({ action, candidate, replanReturn, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "REPLAN_GENERATION_STAGE_INVALID"));
});
