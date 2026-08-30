import assert from "node:assert/strict";
import test from "node:test";
import { buildExperimentProposalReplanReplacement, verifyExperimentProposalReplanReplacement } from "../src/index.mjs";

const action = { id: "CANA-1", route: "replan", status: "waiting-for-adapter", candidateVersionId: "CAND-P-V1", findingId: "CANF-1" };
const candidate = { id: "CAND-P", artifactType: "experiment-proposal", currentVersion: { id: "CAND-P-V1", contentHash: "sha256:old", sourceSpanIds: ["LIT-1:p2"], content: { hypothesisArtifactId: "HYP-1", objective: "Overbroad design" } } };
const run = { id: "RUN-1" };
const brief = { id: "BRF-1", version: 1 };
const replanReturn = { id: "CARP-1", actionId: action.id, findingId: action.findingId, runId: run.id, researchBriefId: brief.id, researchBriefVersion: 1, returnHash: "sha256:return", planHash: "sha256:plan", decision: { id: "CARD-1", decision: "approved", decisionHash: "sha256:decision" }, plan: { artifactType: "experiment-proposal" } };
const formalHypothesis = { id: "HYP-1", title: "Ligand effect", statement: "Ligand L1 may improve yield.", status: "active", confidence: 0.5 };
const design = { hypothesisId: "HYP-1", objective: "Test ligand effect.", variable: "ligand", baselineValue: "L0", testValue: "L1", fixedVariables: { temperatureC: 80 }, controls: ["matched baseline"], measurement: "yield", expectedOutcome: "increase", falsifyingOutcome: "no increase", rationale: "single-variable test", sourceSpanIds: ["LIT-1:p2"], safetyBoundaries: ["researcher-only"], stopConditions: ["stop after comparison"], researcherConfirmed: true };

test("approved Proposal Replan uses a new confirmed design", () => {
  const generation = buildExperimentProposalReplanReplacement({ action, candidate, replanReturn, run, brief, formalHypothesis, design });
  assert.equal(generation.content.experiment.change.testValue, "L1");
  assert.equal(generation.content.executionAuthority, "researcher-only");
  assert.equal(verifyExperimentProposalReplanReplacement({ action, candidate, replanReturn, run, brief, formalHypothesis, design, generation }).status, "passed");
});

test("Proposal Replan Verifier rejects design drift", () => {
  const generation = buildExperimentProposalReplanReplacement({ action, candidate, replanReturn, run, brief, formalHypothesis, design });
  generation.content.experiment.change.testValue = "L2";
  const verification = verifyExperimentProposalReplanReplacement({ action, candidate, replanReturn, run, brief, formalHypothesis, design, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "PROPOSAL_REPLAN_CONTENT_INVALID"));
});

test("Proposal Replan Verifier rejects execution authority drift", () => {
  const generation = buildExperimentProposalReplanReplacement({ action, candidate, replanReturn, run, brief, formalHypothesis, design });
  generation.content.executionAuthority = "agent-only";
  const verification = verifyExperimentProposalReplanReplacement({ action, candidate, replanReturn, run, brief, formalHypothesis, design, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "PROPOSAL_REPLAN_AUTHORITY_INVALID"));
});
