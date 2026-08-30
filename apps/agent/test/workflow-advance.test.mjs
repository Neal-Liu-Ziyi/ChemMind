import assert from "node:assert/strict";
import test from "node:test";
import {
  decideWorkflowAdvance,
  defineResearchModeEvaluationCase,
  evaluateResearchModeCase,
  evaluateResearchModeSet,
  getWorkflowProtocolForResearchMode
} from "../src/index.mjs";

function snapshot(mode, scenario) {
  const protocol = getWorkflowProtocolForResearchMode(mode);
  const stages = protocol.workflowStages.map((stage, stageIndex) => ({
    ...stage,
    stageIndex,
    status: scenario === "experiment"
      ? stageIndex < 4 ? "completed" : stageIndex === 4 ? "ready" : "pending"
      : stageIndex === 0 ? "ready" : "pending"
  }));
  return {
    run: {
      id: `RUN-${mode}-${scenario}`,
      researchMode: mode,
      workflowProtocolId: protocol.protocolId,
      workflowProtocolVersion: protocol.version,
      stateVersion: 1,
      status: scenario === "experiment" ? "planned" : "created"
    },
    workflowStages: stages,
    artifacts: [],
    approvals: []
  };
}

test("Mode-aware Workflow Advance executes shared safe actions and stops at researcher authority", () => {
  for (const mode of ["reaction-optimization", "reaction-discovery", "mechanism"]) {
    assert.equal(decideWorkflowAdvance(snapshot(mode, "plan")).action, "plan-run");
    const experiment = decideWorkflowAdvance(snapshot(mode, "experiment"));
    assert.equal(experiment.action, "researcher-input-required");
    assert.equal(experiment.researcherApprovalBypass, false);
    assert.equal(experiment.formalRecordWrite, false);
  }
});

test("Mode-wide held-out Set requires two passing zero-call Cases per research direction", () => {
  const runs = [];
  for (const mode of ["reaction-optimization", "reaction-discovery", "mechanism"]) {
    for (const scenario of ["plan", "experiment"]) {
      const caseDefinition = defineResearchModeEvaluationCase({
        caseId: `CASE-${mode}-${scenario}`,
        split: "held-out",
        runSnapshot: snapshot(mode, scenario),
        expectedAction: scenario === "plan" ? "plan-run" : "researcher-input-required"
      });
      runs.push({
        id: `EVAL-${mode}-${scenario}`,
        ...evaluateResearchModeCase(caseDefinition)
      });
    }
  }
  assert.ok(runs.every((run) => run.status === "passed"));
  const set = evaluateResearchModeSet({ runs, minCasesPerMode: 2 });
  assert.equal(set.status, "passed");
  assert.deepEqual(set.modeCoverage, {
    "reaction-optimization": 2,
    "reaction-discovery": 2,
    mechanism: 2
  });
});

test("Workflow Advance creates mode-aware draft actions only after approved evidence", () => {
  const mechanism = snapshot("mechanism", "experiment");
  mechanism.run.status = "waiting-for-researcher";
  mechanism.workflowStages = mechanism.workflowStages.map((stage, index) => ({
    ...stage,
    status: index < 2 ? "completed" : index === 2 ? "ready" : "pending"
  }));
  mechanism.artifacts = [{ id: "ART-FIND", artifactType: "finding", status: "approved" }];
  assert.equal(decideWorkflowAdvance(mechanism).action, "create-evidence-draft");
  mechanism.artifacts.push({ id: "ART-EVD", artifactType: "evidence-draft", status: "approved" });
  assert.equal(decideWorkflowAdvance(mechanism).action, "create-research-drafts");
});
