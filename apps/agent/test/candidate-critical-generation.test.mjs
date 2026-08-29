import assert from "node:assert/strict";
import test from "node:test";
import { buildCriticalTaskPlanReplacement, verifyCriticalTaskPlanReplacement } from "../src/index.mjs";

const action = { id: "CANA-1", route: "regenerate", candidateVersionId: "CAND-1-V1", findingId: "CANF-1", runId: "RUN-1" };
const candidate = { id: "CAND-1", artifactType: "task-plan", currentVersion: { id: "CAND-1-V1", contentHash: "sha256:flawed", content: { unsafe: "discard" } } };
const finding = { id: "CANF-1", classification: "critically-flawed", findingHash: "sha256:finding" };
const run = { id: "RUN-1", stateVersion: 5, researchBriefId: "BRF-1", researchBriefVersion: 1, workflowProtocolId: "reaction-optimization-v1", workflowProtocolVersion: 2 };
const brief = { id: "BRF-1", version: 1, title: "Brief", objective: "Optimize yield", researchMode: "reaction-optimization", safetyBoundaries: ["No autonomous experiment"] };
const workflowStages = [{ id: "WST-1", stageId: "research-plan", primaryRole: "research-supervisor", outputArtifactType: "task-plan", verificationGate: "plan-verifier-v1", researcherApprovalRequired: true }];

test("critical replacement discards flawed Candidate content", () => {
  const generation = buildCriticalTaskPlanReplacement({ action, candidate, finding, run, brief, workflowStages });
  assert.equal(generation.sourceCandidateContentUsed, false);
  assert.equal("unsafe" in generation.content, false);
  assert.deepEqual(generation.content.stages.map((stage) => stage.id), ["research-plan"]);
  assert.equal(verifyCriticalTaskPlanReplacement({ action, candidate, finding, run, brief, workflowStages, generation }).status, "passed");
});

test("critical replacement Verifier rejects flawed-content reuse", () => {
  const generation = buildCriticalTaskPlanReplacement({ action, candidate, finding, run, brief, workflowStages });
  generation.content.sourceCandidateContentUsed = true;
  const verification = verifyCriticalTaskPlanReplacement({ action, candidate, finding, run, brief, workflowStages, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "FLAWED_CONTENT_REUSED"));
});
