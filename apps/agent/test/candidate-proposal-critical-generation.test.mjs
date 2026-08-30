import assert from "node:assert/strict";
import test from "node:test";
import { buildCriticalExperimentProposalReplacement, verifyCriticalExperimentProposalReplacement } from "../src/index.mjs";

const action = { id: "CANA-1", route: "regenerate", candidateVersionId: "CAND-P-V1", findingId: "CANF-1", runId: "RUN-1" };
const candidate = { id: "CAND-P", artifactType: "experiment-proposal", currentVersion: { id: "CAND-P-V1", contentHash: "sha256:flawed", sourceSpanIds: ["LIT-1:p2"], content: { hypothesisArtifactId: "HYP-1", executionAuthority: "agent-only" } } };
const finding = { id: "CANF-1", classification: "critically-flawed", findingHash: "sha256:finding" };
const run = { id: "RUN-1", stateVersion: 4, researchBriefId: "BRF-1", researchBriefVersion: 1 };
const brief = { id: "BRF-1", version: 1 };
const formalHypothesis = { id: "HYP-1", title: "Ligand effect", statement: "Ligand L1 may improve yield.", status: "active", confidence: 0.5 };
const design = { hypothesisId: "HYP-1", objective: "Test ligand effect on yield.", variable: "ligand", baselineValue: "L0", testValue: "L1", fixedVariables: { substrate: "S1", temperatureC: 80 }, controls: ["matched L0 baseline"], measurement: "isolated yield", expectedOutcome: "Yield increases by at least 10 percentage points.", falsifyingOutcome: "Yield is unchanged or lower.", rationale: "A single-variable comparison tests the active Hypothesis.", sourceSpanIds: ["LIT-1:p2"], safetyBoundaries: ["Researcher executes outside Auto R."], stopConditions: ["Stop after one matched comparison."], researcherConfirmed: true };

test("critical Proposal replacement states what to run and why", () => {
  const generation = buildCriticalExperimentProposalReplacement({ action, candidate, finding, run, brief, formalHypothesis, design });
  assert.equal(generation.content.experiment.change.variable, "ligand");
  assert.equal(generation.content.executionAuthority, "researcher-only");
  assert.equal(generation.content.researcherDesignConfirmed, true);
  assert.equal(verifyCriticalExperimentProposalReplacement({ action, candidate, finding, run, brief, formalHypothesis, design, generation }).status, "passed");
});

test("Proposal replacement rejects execution-authority drift", () => {
  const generation = buildCriticalExperimentProposalReplacement({ action, candidate, finding, run, brief, formalHypothesis, design });
  generation.content.executionAuthority = "agent-only";
  const verification = verifyCriticalExperimentProposalReplacement({ action, candidate, finding, run, brief, formalHypothesis, design, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "PROPOSAL_AUTHORITY_OR_COMPLETENESS_INVALID"));
});

test("Proposal replacement rejects researcher-design drift", () => {
  const generation = buildCriticalExperimentProposalReplacement({ action, candidate, finding, run, brief, formalHypothesis, design });
  generation.content.experiment.change.testValue = "L2";
  const verification = verifyCriticalExperimentProposalReplacement({ action, candidate, finding, run, brief, formalHypothesis, design, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "PROPOSAL_CONTENT_INVALID"));
});
