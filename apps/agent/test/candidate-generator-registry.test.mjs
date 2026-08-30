import assert from "node:assert/strict";
import test from "node:test";
import { listCandidateGeneratorDefinitions, routeCandidateGenerator } from "../src/index.mjs";

test("Candidate Generator Router selects only an exact evaluated Adapter", () => {
  const profiles = listCandidateGeneratorDefinitions();
  const routed = routeCandidateGenerator({ profiles, action: { id: "CANA-1", route: "replan" }, artifactType: "task-plan", requiredInputTypes: ["replan-return", "approved-replan-decision", "candidate-version", "finding"] });
  assert.equal(routed.status, "selected");
  assert.equal(routed.selectedProfileId, "approved-replan-task-plan-generator");
  assert.equal(routed.fallbackAllowed, false);
  const evidence = routeCandidateGenerator({ profiles, action: { id: "CANA-E", route: "regenerate" }, artifactType: "evidence-draft", requiredInputTypes: ["verified-source-spans", "finding", "candidate-version", "approved-research-brief"] });
  assert.equal(evidence.selectedProfileId, "critical-evidence-draft-generator");
  const evidenceReplan = routeCandidateGenerator({ profiles, action: { id: "CANA-ER", route: "replan" }, artifactType: "evidence-draft", requiredInputTypes: ["verified-source-spans", "replan-return", "finding", "candidate-version", "approved-research-brief", "approved-replan-decision"] });
  assert.equal(evidenceReplan.selectedProfileId, "approved-replan-evidence-draft-generator");
  const evidenceRetrieval = routeCandidateGenerator({ profiles, action: { id: "CANA-ET", route: "retrieve" }, artifactType: "evidence-draft", requiredInputTypes: ["finding", "candidate-version", "approved-retrieval-return"] });
  assert.equal(evidenceRetrieval.selectedProfileId, "source-grounded-evidence-draft-regenerator");
  const structuredCritical = routeCandidateGenerator({ profiles, action: { id: "CANA-S", route: "regenerate" }, artifactType: "structured-extraction", requiredInputTypes: ["verified-source-spans", "finding", "candidate-version", "approved-research-brief"] });
  assert.equal(structuredCritical.selectedProfileId, "critical-structured-extraction-generator");
  const structuredReplan = routeCandidateGenerator({ profiles, action: { id: "CANA-SR", route: "replan" }, artifactType: "structured-extraction", requiredInputTypes: ["verified-source-spans", "replan-return", "finding", "candidate-version", "approved-research-brief", "approved-replan-decision"] });
  assert.equal(structuredReplan.selectedProfileId, "approved-replan-structured-extraction-generator");
  const structuredRetrieval = routeCandidateGenerator({ profiles, action: { id: "CANA-ST", route: "retrieve" }, artifactType: "structured-extraction", requiredInputTypes: ["finding", "candidate-version", "approved-retrieval-return"] });
  assert.equal(structuredRetrieval.selectedProfileId, "source-grounded-structured-extraction-regenerator");
  const hypothesisCritical = routeCandidateGenerator({ profiles, action: { id: "CANA-H", route: "regenerate" }, artifactType: "hypothesis-draft", requiredInputTypes: ["finding", "candidate-version", "approved-research-brief", "approved-evidence-draft"] });
  assert.equal(hypothesisCritical.selectedProfileId, "critical-hypothesis-draft-generator");
  const hypothesisReplan = routeCandidateGenerator({ profiles, action: { id: "CANA-HR", route: "replan" }, artifactType: "hypothesis-draft", requiredInputTypes: ["replan-return", "finding", "candidate-version", "approved-research-brief", "approved-replan-decision", "approved-evidence-draft"] });
  assert.equal(hypothesisReplan.selectedProfileId, "approved-replan-hypothesis-draft-generator");
  const hypothesisRetrieval = routeCandidateGenerator({ profiles, action: { id: "CANA-HT", route: "retrieve" }, artifactType: "hypothesis-draft", requiredInputTypes: ["finding", "candidate-version", "approved-retrieval-return", "approved-evidence-draft"] });
  assert.equal(hypothesisRetrieval.selectedProfileId, "source-supported-hypothesis-draft-regenerator");
  const proposalCritical = routeCandidateGenerator({ profiles, action: { id: "CANA-P", route: "regenerate" }, artifactType: "experiment-proposal", requiredInputTypes: ["finding", "candidate-version", "approved-research-brief", "active-formal-hypothesis", "researcher-confirmed-experiment-design"] });
  assert.equal(proposalCritical.selectedProfileId, "critical-experiment-proposal-generator");
  const proposalReplan = routeCandidateGenerator({ profiles, action: { id: "CANA-PR", route: "replan" }, artifactType: "experiment-proposal", requiredInputTypes: ["replan-return", "finding", "candidate-version", "approved-research-brief", "approved-replan-decision", "active-formal-hypothesis", "researcher-confirmed-experiment-design"] });
  assert.equal(proposalReplan.selectedProfileId, "approved-replan-experiment-proposal-generator");
  const proposalRetrieval = routeCandidateGenerator({ profiles, action: { id: "CANA-PT", route: "retrieve" }, artifactType: "experiment-proposal", requiredInputTypes: ["finding", "candidate-version", "approved-retrieval-return", "active-formal-hypothesis", "researcher-confirmed-experiment-design"] });
  assert.equal(proposalRetrieval.selectedProfileId, "source-supported-experiment-proposal-regenerator");
  const resultAnalysisCritical = routeCandidateGenerator({ profiles, action: { id: "CANA-RA", route: "regenerate" }, artifactType: "result-analysis", requiredInputTypes: ["finding", "candidate-version", "approved-research-brief", "approved-experiment-proposal", "proposal-experiment-link", "researcher-confirmed-formal-result"] });
  assert.equal(resultAnalysisCritical.selectedProfileId, "critical-result-analysis-generator");
  const resultAnalysisReplan = routeCandidateGenerator({ profiles, action: { id: "CANA-RAR", route: "replan" }, artifactType: "result-analysis", requiredInputTypes: ["finding", "candidate-version", "approved-research-brief", "approved-experiment-proposal", "proposal-experiment-link", "researcher-confirmed-formal-result", "replan-return", "approved-replan-decision"] });
  assert.equal(resultAnalysisReplan.selectedProfileId, "approved-replan-result-analysis-generator");
  const resultAnalysisRetrieval = routeCandidateGenerator({ profiles, action: { id: "CANA-RAT", route: "retrieve" }, artifactType: "result-analysis", requiredInputTypes: ["finding", "candidate-version", "approved-retrieval-return", "approved-experiment-proposal", "proposal-experiment-link", "researcher-confirmed-formal-result"] });
  assert.equal(resultAnalysisRetrieval.selectedProfileId, "source-supported-result-analysis-regenerator");
});

test("Candidate Generator Router fails closed across schema and input boundaries", () => {
  const profiles = listCandidateGeneratorDefinitions();
  const unsupported = routeCandidateGenerator({ profiles, action: { id: "CANA-2", route: "regenerate" }, artifactType: "review", requiredInputTypes: ["approved-research-brief", "candidate-version", "finding", "workflow-snapshot"] });
  assert.equal(unsupported.status, "blocked");
  assert.equal(unsupported.selectedProfileId, null);
  const wrongInputs = routeCandidateGenerator({ profiles, action: { id: "CANA-3", route: "retrieve" }, artifactType: "finding", requiredInputTypes: ["candidate-version", "finding"] });
  assert.equal(wrongInputs.status, "blocked");
});

test("V2.15 Candidate Generator coverage matrix is complete and excludes Review Artifacts", () => {
  const profiles = listCandidateGeneratorDefinitions();
  assert.equal(profiles.length, 18);
  const profileKeys = profiles.map((profile) => `${profile.artifactType}:${profile.routes.join(",")}`);
  for (const artifactType of ["evidence-draft", "structured-extraction", "hypothesis-draft", "experiment-proposal", "result-analysis"]) {
    assert.equal(profileKeys.filter((key) => key === `${artifactType}:regenerate`).length, 1);
    assert.equal(profileKeys.filter((key) => key === `${artifactType}:replan`).length, 1);
    assert.equal(profileKeys.filter((key) => key === `${artifactType}:retrieve`).length, 1);
  }
  assert.equal(profileKeys.filter((key) => key === "task-plan:regenerate").length, 1);
  assert.equal(profileKeys.filter((key) => key === "task-plan:replan").length, 1);
  assert.equal(profileKeys.filter((key) => key === "finding:retrieve").length, 1);
  assert.equal(profiles.some((profile) => profile.artifactType === "review"), false);
  assert.ok(profiles.every((profile) => profile.status === "active" && profile.trustLevel === "evaluated" && profile.evaluationStatus === "passed" && profile.modelExecution === false && profile.toolExecution === false));
});
