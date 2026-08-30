import assert from "node:assert/strict";
import test from "node:test";
import {
  assertWorkflowTransition,
  evaluateAgentDefinition,
  getWorkflowProtocolForResearchMode,
  listAgentDefinitions,
  listWorkflowProtocols
} from "../src/index.mjs";

test("initial Agent definitions are short, complete, and permission-bounded", () => {
  const definitions = listAgentDefinitions();
  assert.equal(definitions.length, 4);
  for (const definition of definitions) {
    assert.equal(definition.lint.valid, true, `${definition.roleId}: ${definition.lint.errors}`);
    assert.ok(definition.tokenEstimate < 1500, `${definition.roleId} prompt is too long`);
    assert.match(definition.contentHash, /^[a-f0-9]{64}$/);
    assert.match(definition.contractHash, /^[a-f0-9]{64}$/);
    assert.notEqual(definition.contractHash, definition.contentHash);
    assert.equal(evaluateAgentDefinition(definition).status, "passed");
  }
});

test("Prompt governance rejects duplicate, conflicting and permission-expanding definitions", () => {
  const current = listAgentDefinitions()[0];
  const duplicate = { ...current, version: 2, prompt: `${current.prompt}\n${current.prompt.split("\n").find((line) => line.startsWith("You are"))}` };
  assert.equal(evaluateAgentDefinition(duplicate, current).status, "failed");
  const conflict = { ...current, version: 2, forbiddenActions: [...current.forbiddenActions, current.allowedActions[0]] };
  assert.equal(evaluateAgentDefinition(conflict, current).gates.lintPassed, false);
  const expanded = { ...current, version: 2, allowedActions: [...current.allowedActions, "equipment:control"] };
  const evaluation = evaluateAgentDefinition(expanded, current);
  assert.equal(evaluation.status, "failed");
  assert.ok(evaluation.findings.some((item) => item.code === "ROLE_PERMISSION_EXPANSION"));
});

test("research-mode Workflows define governed stages and reject transition bypass", () => {
  for (const mode of ["reaction-optimization", "reaction-discovery", "mechanism"]) {
    const protocol = getWorkflowProtocolForResearchMode(mode);
    assert.equal(protocol.researchMode, mode);
    assert.ok(protocol.workflowStages.length >= 6);
    assert.equal(new Set(protocol.workflowStages.map((item) => item.stageId)).size, protocol.workflowStages.length);
    assert.ok(protocol.requiredArtifactTypes.includes("experiment-proposal"));
    assert.ok(protocol.requiredArtifactTypes.includes("result-analysis"));
    assert.ok(protocol.completionCriteria.length >= 4);
    assert.doesNotThrow(() => assertWorkflowTransition(protocol, "created", "planned"));
    assert.doesNotThrow(() => assertWorkflowTransition(protocol, "planned", "waiting-for-researcher"));
    assert.throws(
      () => assertWorkflowTransition(protocol, "created", "completed"),
      (error) => error.code === "ILLEGAL_WORKFLOW_TRANSITION"
    );
  }
  assert.equal(listWorkflowProtocols().filter((item) => item.researchMode === "reaction-optimization").length, 2);
  assert.deepEqual(
    getWorkflowProtocolForResearchMode("reaction-optimization").workflowStages.slice(2, 4).map((stage) => stage.outputArtifactType),
    ["structured-extraction", "hypothesis-draft"]
  );
  assert.deepEqual(
    getWorkflowProtocolForResearchMode("mechanism").workflowStages.slice(2, 4).map((stage) => stage.outputArtifactType),
    ["evidence-draft", "hypothesis-draft"]
  );
});
