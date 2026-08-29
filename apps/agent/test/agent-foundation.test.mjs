import assert from "node:assert/strict";
import test from "node:test";
import {
  assertWorkflowTransition,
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
  }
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
